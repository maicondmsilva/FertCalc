-- Aprovar proposta de frete também quando o carregamento já está aguardando
-- liberação, liberado ou em carregamento (a tela deixa pedir cotação nessas
-- situações, mas o banco só aceitava "cotação solicitada/recebida").
-- Nesses casos a aprovação grava transportadora e R$/t e mantém a situação.
-- Mensagens de erro em português, para a tela mostrar o motivo.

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
    raise exception 'Sessão expirada. Entre novamente.' using errcode = '42501';
  end if;

  select * into v_cotacao
    from public.cotacoes_frete
   where id = p_cotacao_id
   for update;

  if not found or coalesce(v_cotacao.arquivada, false) then
    raise exception 'Cotação não encontrada ou arquivada.' using errcode = 'P0002';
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
    raise exception 'Sem permissão para aprovar cotações de frete.' using errcode = '42501';
  end if;

  if v_cotacao.status <> 'respondida' or v_cotacao.valor_cotado is null
     or v_cotacao.valor_cotado <= 0 then
    raise exception 'A proposta ainda não foi respondida com valor.' using errcode = '23514';
  end if;

  if v_cotacao.validade_cotacao is not null
     and v_cotacao.validade_cotacao < current_date then
    raise exception 'A proposta está vencida (válida até %).',
      to_char(v_cotacao.validade_cotacao, 'DD/MM/YYYY') using errcode = '23514';
  end if;

  select * into v_carregamento
    from public.carregamentos
   where id = v_cotacao.carregamento_id
     and organization_id = v_cotacao.organization_id
   for update;

  if not found or v_carregamento.status in ('carregado', 'cancelado') then
    raise exception 'O carregamento já foi concluído ou cancelado.' using errcode = '23514';
  end if;

  update public.cotacoes_frete
     set status = case when id = v_cotacao.id then 'aprovada' else 'reprovada' end,
         atualizado_em = now()
   where carregamento_id = v_cotacao.carregamento_id
     and organization_id = v_cotacao.organization_id
     and coalesce(arquivada, false) = false
     and status in ('pendente', 'respondida');

  -- Antes da liberação a carga passa a aguardar liberação; depois, a situação
  -- fica como está. O gatilho recalcula o total (R$/t × toneladas).
  update public.carregamentos
     set transportadora_id = v_cotacao.transportadora_id,
         valor_frete_unitario = v_cotacao.valor_cotado,
         status = case
           when status in ('aguardando_cotacao', 'cotacao_solicitada', 'cotacao_recebida')
             then 'aguardando_liberacao'
           else status
         end,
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
