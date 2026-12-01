-- Portal da transportadora: "Minhas cargas" — cargas aprovadas para a
-- transportadora logada, com o que foi liberado, carregado e o que falta, e as
-- viagens (execuções). Sem dados do cliente e sem CPF do motorista.

create or replace function public.get_portal_transportadora_cargas()
returns table (
  id uuid,
  numero_carregamento text,
  status text,
  tipo_frete text,
  quantidade_total numeric,
  quantidade_liberada numeric,
  quantidade_carregada numeric,
  quantidade_cancelada numeric,
  data_prevista_carregamento date,
  data_real_carregamento date,
  valor_frete_unitario numeric,
  produto text,
  local_carregamento text,
  cidade_origem text,
  estado_origem text,
  destino_fazenda text,
  destino_endereco text,
  destino_cidade text,
  destino_estado text,
  destino_mapa text,
  execucoes jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.numero_carregamento::text, c.status::text, c.tipo_frete::text,
         c.quantidade_total, c.quantidade_liberada, c.quantidade_carregada,
         coalesce(c.quantidade_cancelada, 0),
         c.data_prevista_carregamento::date, c.data_real_carregamento::date,
         c.valor_frete_unitario,
         coalesce(nullif(pv.produto_nome, ''), nullif(c.produto_linha, ''))::text,
         l.nome::text, l.cidade::text, l.estado::text,
         coalesce(nullif(c.fazenda, ''), nullif(pv.local_entrega, ''))::text,
         coalesce(nullif(c.endereco_entrega, ''), nullif(pv.endereco_entrega, ''))::text,
         nullif(pv.cidade_entrega, '')::text,
         nullif(pv.estado_entrega, '')::text,
         coalesce(nullif(c.maps_url, ''), nullif(pv.maps_url, ''))::text,
         coalesce((
           select jsonb_agg(jsonb_build_object(
                    'id', e.id,
                    'status', e.status,
                    'placa', e.placa_veiculo,
                    'placa_carreta', e.placa_carreta,
                    'motorista', e.motorista_nome,
                    'quantidade_agendada', e.quantidade_agendada,
                    'quantidade_carregada', e.quantidade_carregada,
                    'data_agendamento', e.data_agendamento,
                    'data_inicio', e.data_inicio_carregamento,
                    'data_conclusao', e.data_conclusao_carregamento)
                  order by coalesce(e.data_agendamento, e.criado_em))
             from public.carregamento_execucoes e
            where e.carregamento_id = c.id
              and e.organization_id = c.organization_id
              and e.status <> 'cancelado'), '[]'::jsonb)
    from public.carregamentos c
    left join public.locais_carregamento l on l.id = c.local_carregamento_id
    left join public.pedidos_venda pv on pv.id = c.pedido_venda_id
   where (select auth.uid()) is not null
     and c.transportadora_id = (select private.current_transportadora_id())
     and c.status <> 'cancelado'
   order by case when c.status = 'carregado' then 1 else 0 end,
            c.data_prevista_carregamento nulls last, c.criado_em desc;
$$;
revoke all on function public.get_portal_transportadora_cargas() from public, anon;
grant execute on function public.get_portal_transportadora_cargas() to authenticated;
