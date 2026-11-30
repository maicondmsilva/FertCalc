-- Metas por região (toneladas fechadas e aprovadas no mês).
--  • goals.region_id: a meta passa a ser da região; user_id fica como quem criou.
--  • Uma meta por região/mês (não conta as reprovadas).
--  • Quem vê: admin/master, quem tem a região, "ver todas as regiões" e as
--    metas antigas pela regra de antes.
--  • Criar: admin ou "Metas — criar para outros" nas suas regiões (pendente,
--    salvo quem também aprova). Aprovar/alterar: "Metas — aprovar e alterar"
--    nas suas regiões, nunca a própria. Excluir: "Metas — excluir" nas suas
--    regiões, ou quem criou enquanto pendente.

alter table public.goals
  add column if not exists region_id uuid references public.regions (id);
create index if not exists goals_region_idx on public.goals (region_id, year, month);
create unique index if not exists goals_regiao_mes_unico
  on public.goals (organization_id, region_id, year, month)
  where region_id is not null and coalesce(status, 'Pendente') <> 'Reprovada';

create or replace function private.regiao_do_usuario(p_region_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_region_id is not null
     and (private.app_user_hierarchy((select auth.uid())) >= 80
          or p_region_id = any (private.current_user_region_ids()));
$$;
revoke all on function private.regiao_do_usuario(uuid) from public, anon;
grant execute on function private.regiao_do_usuario(uuid) to authenticated;

drop policy if exists goals_select on public.goals;
create policy goals_select on public.goals for select to authenticated
  using (
    organization_id = (select public.get_current_organization_id())
    and (
      private.app_user_hierarchy((select auth.uid())) >= 80
      or (region_id is not null and private.regiao_do_usuario(region_id))
      or (region_id is not null and private.current_user_has_permission('pricing_viewAllRegions'))
      or (region_id is null and private.can_access_user_data(user_id))
    )
  );

drop policy if exists goals_insert on public.goals;
create policy goals_insert on public.goals for insert to authenticated
  with check (
    organization_id = (select public.get_current_organization_id())
    and region_id is not null
    and user_id = ((select auth.uid()))::text
    and (
      private.app_user_hierarchy((select auth.uid())) >= 80
      or (
        private.current_user_has_permission('goals_create')
        and private.regiao_do_usuario(region_id)
        and (coalesce(status, 'Pendente') = 'Pendente'
             or private.current_user_has_permission('goals_edit'))
      )
    )
  );

drop policy if exists goals_update on public.goals;
create policy goals_update on public.goals for update to authenticated
  using (
    organization_id = (select public.get_current_organization_id())
    and (
      private.app_user_hierarchy((select auth.uid())) >= 80
      or (
        region_id is not null
        and private.current_user_has_permission('goals_edit')
        and private.regiao_do_usuario(region_id)
        and user_id <> ((select auth.uid()))::text
      )
    )
  )
  with check (
    organization_id = (select public.get_current_organization_id())
    and (
      private.app_user_hierarchy((select auth.uid())) >= 80
      or (
        region_id is not null
        and private.current_user_has_permission('goals_edit')
        and private.regiao_do_usuario(region_id)
        and user_id <> ((select auth.uid()))::text
      )
    )
  );

drop policy if exists goals_delete on public.goals;
create policy goals_delete on public.goals for delete to authenticated
  using (
    organization_id = (select public.get_current_organization_id())
    and (
      private.app_user_hierarchy((select auth.uid())) >= 80
      or (user_id = ((select auth.uid()))::text and status = 'Pendente')
      or (
        region_id is not null
        and private.current_user_has_permission('goals_delete')
        and private.regiao_do_usuario(region_id)
      )
    )
  );
