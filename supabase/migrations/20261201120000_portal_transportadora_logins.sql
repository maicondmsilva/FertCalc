-- Portal da transportadora, parte 2:
--  * logins do portal geridos no Carregamento por quem tem a permissão
--    transportadoras_logins (sem precisar ser admin);
--  * portal com destino, produto e situação completa das cotações;
--  * avisos: transportadora recebe cotação nova e aprovação; quem pediu
--    recebe a resposta;
--  * marca da empresa para a tela pública de login.

create or replace function private.pode_gerenciar_logins_transportadora()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
     and (private.app_user_hierarchy((select auth.uid())) >= 80
          or private.current_user_has_permission('transportadoras_logins'));
$$;
revoke all on function private.pode_gerenciar_logins_transportadora() from public, anon;
grant execute on function private.pode_gerenciar_logins_transportadora() to authenticated;

create or replace function public.pode_gerenciar_logins_transportadora()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select private.pode_gerenciar_logins_transportadora(); $$;
revoke all on function public.pode_gerenciar_logins_transportadora() from public, anon;
grant execute on function public.pode_gerenciar_logins_transportadora() to authenticated;

-- Logins do portal (todas as transportadoras com p_transportadora_id nulo).
create or replace function public.listar_logins_transportadora(p_transportadora_id uuid default null)
returns table (
  user_id uuid,
  transportadora_id uuid,
  nome text,
  email text,
  usuario text,
  liberado boolean,
  criado_em timestamptz,
  ultimo_acesso timestamptz,
  criado_por_nome text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.pode_gerenciar_logins_transportadora() then
    raise exception 'Sem permissão para ver os logins das transportadoras.' using errcode = '42501';
  end if;
  return query
    select au.id, tu.transportadora_id, au.name::text, au.email::text, nullif(au.nickname, '')::text,
           au.ativo, tu.criado_em, u.last_sign_in_at, cp.name::text
      from public.transportadora_usuarios tu
      join public.app_users au on au.id = tu.user_id and au.role = 'transportadora'
      left join auth.users u on u.id = au.id
      left join public.app_users cp on cp.id = tu.criado_por
     where tu.organization_id = (select public.get_current_organization_id())
       and tu.ativo
       and (p_transportadora_id is null or tu.transportadora_id = p_transportadora_id)
     order by au.name;
end;
$$;
revoke all on function public.listar_logins_transportadora(uuid) from public, anon;
grant execute on function public.listar_logins_transportadora(uuid) to authenticated;

-- Bloquear, liberar ou remover um login do portal.
create or replace function public.alterar_login_transportadora(p_user_id uuid, p_acao text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid := (select public.get_current_organization_id());
begin
  if not private.pode_gerenciar_logins_transportadora() then
    raise exception 'Sem permissão para alterar logins das transportadoras.' using errcode = '42501';
  end if;
  if p_acao not in ('bloquear', 'liberar', 'remover') then
    raise exception 'Ação inválida.' using errcode = '22023';
  end if;
  perform 1 from public.app_users
   where id = p_user_id and organization_id = v_org and role = 'transportadora';
  if not found then
    raise exception 'Login de transportadora não encontrado.' using errcode = 'P0002';
  end if;

  update public.app_users
     set ativo = (p_acao = 'liberar')
   where id = p_user_id;
  if p_acao = 'remover' then
    update public.transportadora_usuarios
       set ativo = false, atualizado_em = now()
     where user_id = p_user_id and organization_id = v_org;
  end if;
end;
$$;
revoke all on function public.alterar_login_transportadora(uuid, text) from public, anon;
grant execute on function public.alterar_login_transportadora(uuid, text) to authenticated;

-- Portal: cotações da transportadora logada, com destino e produto (sem cliente).
drop function if exists public.get_portal_transportadora_cotacoes();
create function public.get_portal_transportadora_cotacoes()
returns table (
  id uuid,
  carregamento_id uuid,
  numero_carregamento text,
  tipo_frete text,
  quantidade_total numeric,
  data_prevista_carregamento date,
  local_carregamento text,
  cidade_origem text,
  estado_origem text,
  produto text,
  destino_fazenda text,
  destino_endereco text,
  destino_cidade text,
  destino_estado text,
  destino_mapa text,
  valor_cotado numeric,
  prazo_dias integer,
  validade_cotacao date,
  status text,
  observacoes text,
  criado_em timestamptz,
  atualizado_em timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select q.id, q.carregamento_id, c.numero_carregamento::text, c.tipo_frete::text,
         c.quantidade_total, c.data_prevista_carregamento::date,
         l.nome::text, l.cidade::text, l.estado::text,
         coalesce(nullif(pv.produto_nome, ''), nullif(c.produto_linha, ''))::text,
         coalesce(nullif(c.fazenda, ''), nullif(pv.local_entrega, ''))::text,
         coalesce(nullif(c.endereco_entrega, ''), nullif(pv.endereco_entrega, ''))::text,
         nullif(pv.cidade_entrega, '')::text,
         nullif(pv.estado_entrega, '')::text,
         coalesce(nullif(c.maps_url, ''), nullif(pv.maps_url, ''))::text,
         q.valor_cotado, q.prazo_dias, q.validade_cotacao,
         q.status::text, q.observacoes, q.criado_em, q.atualizado_em
    from public.cotacoes_frete q
    join public.carregamentos c on c.id = q.carregamento_id and c.organization_id = q.organization_id
    left join public.locais_carregamento l on l.id = c.local_carregamento_id
    left join public.pedidos_venda pv on pv.id = c.pedido_venda_id
   where (select auth.uid()) is not null
     and q.transportadora_id = (select private.current_transportadora_id())
     and not coalesce(q.arquivada, false)
   order by case when q.status = 'pendente' then 0 else 1 end, q.criado_em desc;
$$;
revoke all on function public.get_portal_transportadora_cotacoes() from public, anon;
grant execute on function public.get_portal_transportadora_cotacoes() to authenticated;

-- Avisos das cotações de frete.
create or replace function private.avisar_cotacao_frete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_numero text;
  v_tons numeric;
  v_transp text;
begin
  select numero_carregamento, quantidade_total into v_numero, v_tons
    from public.carregamentos where id = new.carregamento_id;
  select nome into v_transp from public.transportadoras where id = new.transportadora_id;

  -- Cotação nova: logins liberados da transportadora.
  if tg_op = 'INSERT' and new.transportadora_id is not null and new.status = 'pendente' then
    insert into public.notifications (
      user_id, title, message, date, read, is_read, type, data_id, group_type, action_url, metadata)
    select au.id::text, 'Nova cotação de frete',
           format('Carga %s · %s t. Envie sua proposta em R$ por tonelada.',
                  v_numero, trim(to_char(v_tons, 'FM999G999G990D0'))),
           now()::text, false, false, 'COTACAO_TRANSPORTADORA', new.id::text, 'COTACOES',
           '/transportadora', jsonb_build_object('cotacaoId', new.id)
      from public.transportadora_usuarios tu
      join public.app_users au on au.id = tu.user_id and au.ativo and au.role = 'transportadora'
     where tu.transportadora_id = new.transportadora_id and tu.ativo;
  end if;

  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    -- Resposta da transportadora: avisa quem pediu.
    if new.status in ('respondida', 'recusada') and new.solicitado_por is not null then
      insert into public.notifications (
        user_id, title, message, date, read, is_read, type, data_id, group_type, action_url, metadata)
      values (
        new.solicitado_por::text,
        case when new.status = 'respondida' then 'Proposta de frete recebida' else 'Cotação recusada' end,
        case when new.status = 'respondida'
             then format('%s respondeu a carga %s: R$ %s/t.', coalesce(v_transp, 'A transportadora'), v_numero,
                         trim(to_char(new.valor_cotado, 'FM999G999G990D00')))
             else format('%s recusou a cotação da carga %s.', coalesce(v_transp, 'A transportadora'), v_numero) end,
        now()::text, false, false, 'COTACAO_FRETE_RESPOSTA', new.carregamento_id::text, 'COTACOES',
        '/carregamento_visao_geral', jsonb_build_object('cotacaoId', new.id, 'carregamentoId', new.carregamento_id));
    end if;
    -- Proposta aprovada: avisa a transportadora.
    if new.status = 'aprovada' and new.transportadora_id is not null then
      insert into public.notifications (
        user_id, title, message, date, read, is_read, type, data_id, group_type, action_url, metadata)
      select au.id::text, 'Proposta aprovada',
             format('Sua proposta para a carga %s foi aprovada.', v_numero),
             now()::text, false, false, 'COTACAO_TRANSPORTADORA', new.id::text, 'COTACOES',
             '/transportadora', jsonb_build_object('cotacaoId', new.id)
        from public.transportadora_usuarios tu
        join public.app_users au on au.id = tu.user_id and au.ativo and au.role = 'transportadora'
       where tu.transportadora_id = new.transportadora_id and tu.ativo;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_avisar_cotacao_frete on public.cotacoes_frete;
create trigger trg_avisar_cotacao_frete
  after insert or update of status on public.cotacoes_frete
  for each row execute function private.avisar_cotacao_frete();

-- Marca da empresa (logo e nome da Personalização) para a tela pública de login.
create or replace function public.marca_empresa_publica()
returns table (company_name text, company_logo text, show_company_name boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select s.company_name, s.company_logo, coalesce(s.show_company_name, true)
    from public.app_settings s
   order by s.updated_at desc nulls last
   limit 1;
$$;
revoke all on function public.marca_empresa_publica() from public;
grant execute on function public.marca_empresa_publica() to anon, authenticated;
