-- Frete do carregamento num único padrão:
--   valor_frete_unitario = R$ por tonelada (o valor que se negocia)
--   valor_frete          = total previsto (R$/t × quantidade_total)
-- Antes, o formulário de carregamento gravava o R$/t em valor_frete e os
-- relatórios somavam esse número como se fosse o total.

-- 1. Registros antigos que só têm valor_frete: ele era o R$/t.
update public.carregamentos
   set valor_frete_unitario = valor_frete,
       valor_frete = round(valor_frete * quantidade_total, 2)
 where valor_frete is not null
   and valor_frete_unitario is null;

-- 2. O total acompanha o R$/t e a quantidade em qualquer gravação.
create or replace function private.carregamento_frete_total()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Telas antigas gravavam o R$/t em valor_frete: quando só ele muda, é o R$/t.
  if tg_op = 'INSERT' then
    if new.valor_frete_unitario is null and new.valor_frete is not null then
      new.valor_frete_unitario := new.valor_frete;
    end if;
  elsif new.valor_frete is distinct from old.valor_frete
        and new.valor_frete_unitario is not distinct from old.valor_frete_unitario then
    new.valor_frete_unitario := new.valor_frete;
  end if;

  if new.valor_frete_unitario is null then
    new.valor_frete := null;
  else
    new.valor_frete := round(new.valor_frete_unitario * coalesce(new.quantidade_total, 0), 2);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_carregamento_frete_total on public.carregamentos;
create trigger trg_carregamento_frete_total
  before insert or update of valor_frete, valor_frete_unitario, quantidade_total
  on public.carregamentos
  for each row execute function private.carregamento_frete_total();

-- 3. A proposta da transportadora é em R$/t.
create or replace function private.aprovar_cotacao_frete(p_cotacao_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user public.app_users%rowtype;
  v_cotacao public.cotacoes_frete%rowtype;
  v_carregamento public.carregamentos%rowtype;
  v_pode_aprovar boolean;
begin
  if (select auth.uid()) is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  select * into v_cotacao
    from public.cotacoes_frete
   where id = p_cotacao_id
   for update;

  if not found or coalesce(v_cotacao.arquivada, false) then
    raise exception 'quote unavailable' using errcode = 'P0002';
  end if;

  select * into v_user
    from public.app_users
   where id = (select auth.uid())
     and organization_id = v_cotacao.organization_id
     and ativo;

  v_pode_aprovar := found and (
    private.app_user_hierarchy((select auth.uid())) >= 80
    or coalesce((v_user.permissions ->> 'carregamento_aprovar_cotacao')::boolean, false)
  );

  if not v_pode_aprovar then
    raise exception 'not allowed to approve freight quote' using errcode = '42501';
  end if;

  if v_cotacao.status <> 'respondida' or v_cotacao.valor_cotado is null
     or v_cotacao.valor_cotado <= 0 then
    raise exception 'quote is not ready for approval' using errcode = '23514';
  end if;

  if v_cotacao.validade_cotacao is not null
     and v_cotacao.validade_cotacao < current_date then
    raise exception 'quote has expired' using errcode = '23514';
  end if;

  select * into v_carregamento
    from public.carregamentos
   where id = v_cotacao.carregamento_id
     and organization_id = v_cotacao.organization_id
   for update;

  if not found or v_carregamento.status not in ('cotacao_solicitada', 'cotacao_recebida') then
    raise exception 'loading is not awaiting a freight quote' using errcode = '23514';
  end if;

  update public.cotacoes_frete
     set status = case when id = v_cotacao.id then 'aprovada' else 'reprovada' end,
         atualizado_em = now()
   where carregamento_id = v_cotacao.carregamento_id
     and organization_id = v_cotacao.organization_id
     and coalesce(arquivada, false) = false
     and status in ('pendente', 'respondida');

  -- O gatilho calcula valor_frete (total) a partir do R$/t.
  update public.carregamentos
     set transportadora_id = v_cotacao.transportadora_id,
         valor_frete_unitario = v_cotacao.valor_cotado,
         status = 'aguardando_liberacao',
         atualizado_em = now()
   where id = v_carregamento.id
     and organization_id = v_carregamento.organization_id;

  return jsonb_build_object(
    'cotacao_id', v_cotacao.id,
    'carregamento_id', v_carregamento.id,
    'transportadora_id', v_cotacao.transportadora_id,
    'valor_frete_unitario', v_cotacao.valor_cotado
  );
end;
$function$;

comment on column public.cotacoes_frete.valor_cotado is 'Frete proposto em R$ por tonelada.';
comment on column public.carregamentos.valor_frete_unitario is 'Frete em R$ por tonelada.';
comment on column public.carregamentos.valor_frete is 'Frete total previsto (R$/t × quantidade_total), calculado pelo banco.';
