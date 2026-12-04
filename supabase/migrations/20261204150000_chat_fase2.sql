-- Chat, fase 2: mensagem fixada, aviso de @menção e "digitando" só para quem
-- participa da conversa.

-- 1) Mensagem fixada no topo da conversa (uma por conversa, vale para todos).
alter table public.chat_conversations
  add column if not exists pinned_message_id uuid references public.chat_messages (id) on delete set null,
  add column if not exists pinned_by uuid,
  add column if not exists pinned_message_at timestamptz;

create or replace function public.pin_chat_message(p_conversation_id uuid, p_message_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
begin
  if caller_id is null or not private.chat_is_participant(p_conversation_id, caller_id) then
    raise exception 'Conversa não encontrada ou acesso negado.' using errcode = '42501';
  end if;
  if p_message_id is not null and not exists (
    select 1
      from public.chat_messages message
     where message.id = p_message_id
       and message.conversation_id = p_conversation_id
       and message.deleted_at is null
  ) then
    raise exception 'Mensagem não encontrada nesta conversa.' using errcode = '22023';
  end if;

  update public.chat_conversations conversation
     set pinned_message_id = p_message_id,
         pinned_by = case when p_message_id is null then null else caller_id end,
         pinned_message_at = case when p_message_id is null then null else now() end
   where conversation.id = p_conversation_id;
end;
$$;

create or replace function public.get_chat_pinned_message(p_conversation_id uuid)
returns table (
  message_id uuid,
  body text,
  sender_id uuid,
  sender_name text,
  pinned_by_name text,
  pinned_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
begin
  if caller_id is null or not private.chat_is_participant(p_conversation_id, caller_id) then
    raise exception 'Conversa não encontrada ou acesso negado.' using errcode = '42501';
  end if;
  return query
    select message.id,
           message.body,
           message.sender_id,
           coalesce(nullif(btrim(sender.nickname), ''), sender.name),
           coalesce(nullif(btrim(pinner.nickname), ''), pinner.name),
           conversation.pinned_message_at
      from public.chat_conversations conversation
      join public.chat_messages message
        on message.id = conversation.pinned_message_id
       and message.deleted_at is null
      left join public.app_users sender on sender.id = message.sender_id
      left join public.app_users pinner on pinner.id = conversation.pinned_by
     where conversation.id = p_conversation_id;
end;
$$;

-- 2) Aviso de @menção no sino. Só o autor da mensagem avisa, só quem participa
-- da conversa recebe, e só nos primeiros 10 minutos depois do envio.
create or replace function public.notify_chat_mentions(p_message_id uuid, p_user_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
  caller_name text;
  target_message public.chat_messages;
  conversation_title text;
  sent integer := 0;
begin
  if caller_id is null then
    raise exception 'Sessão expirada. Entre novamente.' using errcode = '42501';
  end if;
  if coalesce(array_length(p_user_ids, 1), 0) > 20 then
    raise exception 'Menções demais em uma mensagem.' using errcode = '22023';
  end if;

  select message.* into target_message
    from public.chat_messages message
   where message.id = p_message_id
     and message.sender_id = caller_id
     and message.deleted_at is null
     and message.created_at > now() - interval '10 minutes';
  if target_message.id is null
     or not private.chat_is_participant(target_message.conversation_id, caller_id) then
    raise exception 'Mensagem não encontrada.' using errcode = '42501';
  end if;

  select coalesce(nullif(btrim(au.nickname), ''), au.name) into caller_name
    from public.app_users au
   where au.id = caller_id;
  select coalesce(nullif(btrim(conversation.title), ''), 'conversa direta') into conversation_title
    from public.chat_conversations conversation
   where conversation.id = target_message.conversation_id;

  insert into public.notifications (
    user_id, title, message, date, read, type, data_id, group_type,
    action_url, is_read, metadata, sender_id, sender_name
  )
  select distinct on (participant.user_id)
         participant.user_id::text,
         left(coalesce(caller_name, 'Alguém') || ' mencionou você no chat', 255),
         left('Em ' || conversation_title || ': "' || left(target_message.body, 200) || '"', 4000),
         now()::text,
         false,
         'chat_mention',
         target_message.conversation_id::text,
         'SYSTEM',
         null,
         false,
         jsonb_build_object(
           'conversation_id', target_message.conversation_id,
           'message_id', target_message.id
         ),
         caller_id,
         caller_name
    from public.chat_participants participant
    join public.app_users au on au.id = participant.user_id and coalesce(au.ativo, true)
   where participant.conversation_id = target_message.conversation_id
     and participant.user_id = any (p_user_ids)
     and participant.user_id <> caller_id;
  get diagnostics sent = row_count;
  return sent;
end;
$$;

revoke all on function public.pin_chat_message(uuid, uuid) from public, anon;
revoke all on function public.get_chat_pinned_message(uuid) from public, anon;
revoke all on function public.notify_chat_mentions(uuid, uuid[]) from public, anon;
grant execute on function public.pin_chat_message(uuid, uuid) to authenticated;
grant execute on function public.get_chat_pinned_message(uuid) to authenticated;
grant execute on function public.notify_chat_mentions(uuid, uuid[]) to authenticated;

-- 3) "Digitando": antes o aviso ia para a empresa toda (canal chat-typing:<empresa>),
-- revelando quem conversa com quem. Agora o canal é por conversa
-- (chat-typing:<conversa>) e só quem participa dela entra. Presença continua por empresa.
create or replace function private.chat_realtime_topic_allowed(
  p_topic text,
  p_user_id uuid,
  p_topic_prefix text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user_id = (select auth.uid())
     and private.chat_user_enabled(p_user_id)
     and private.user_organization(p_user_id) is not null
     and case p_topic_prefix
           when 'chat-presence:' then
             p_topic = p_topic_prefix || private.user_organization(p_user_id)::text
           when 'chat-typing:' then
             -- CASE garante a ordem: só converte para uuid depois de validar o formato.
             case
               when starts_with(p_topic, p_topic_prefix)
                and substr(p_topic, length(p_topic_prefix) + 1)
                    ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
               then private.chat_is_participant(
                 substr(p_topic, length(p_topic_prefix) + 1)::uuid,
                 p_user_id
               )
               else false
             end
           else false
         end;
$$;
