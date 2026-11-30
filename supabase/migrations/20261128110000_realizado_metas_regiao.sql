-- Realizado das metas por região: toneladas de precificações fechadas e
-- aprovadas no mês, somadas no banco para que a meta mostre a região inteira
-- (o vendedor só enxerga as próprias precificações). Devolve só as regiões que
-- o usuário pode ver; não expõe precificações nem valores individuais.

create or replace function public.realizado_metas_regiao(p_ano integer, p_mes integer)
returns table (region_id uuid, toneladas numeric)
language sql
stable
security definer
set search_path = ''
as $$
  with base as (
    select pr.region_id,
           (pr.date::timestamptz at time zone 'America/Sao_Paulo') as quando,
           case
             when jsonb_typeof(pr.calculations) = 'array' and jsonb_array_length(pr.calculations) > 0
               then (select coalesce(sum((c -> 'factors' ->> 'totalTons')::numeric), 0)
                       from jsonb_array_elements(pr.calculations) c
                      where (c -> 'factors' ->> 'totalTons') ~ '^-?[0-9]+(\.[0-9]+)?$')
             when (pr.factors ->> 'totalTons') ~ '^-?[0-9]+(\.[0-9]+)?$'
               then (pr.factors ->> 'totalTons')::numeric
             else 0
           end as toneladas
      from public.pricing_records pr
     where pr.organization_id = (select public.get_current_organization_id())
       and pr.region_id is not null
       and pr.status = 'Fechada'
       and pr.approval_status = 'Aprovada'
       and pr.date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}'
       and (private.regiao_do_usuario(pr.region_id)
            or private.current_user_has_permission('pricing_viewAllRegions'))
  )
  select b.region_id, round(sum(b.toneladas), 3)
    from base b
   where extract(year from b.quando) = p_ano and extract(month from b.quando) = p_mes
   group by b.region_id;
$$;
revoke all on function public.realizado_metas_regiao(integer, integer) from public, anon;
grant execute on function public.realizado_metas_regiao(integer, integer) to authenticated;
