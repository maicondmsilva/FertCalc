-- "Hoje" no horário de Brasília. O banco roda em UTC, então current_date vira o
-- dia seguinte a partir das 21h de Brasília: propostas e cotações "válidas até
-- hoje" eram recusadas como vencidas 3 horas antes. As funções passam a usar
-- private.hoje_brasil().

create or replace function private.hoje_brasil()
returns date
language sql
stable
set search_path = ''
as $$ select (now() at time zone 'America/Sao_Paulo')::date; $$;
grant execute on function private.hoje_brasil() to anon, authenticated;

-- Troca current_date por private.hoje_brasil() nas funções que comparam validade.
do $$
declare
  f record;
  definicao text;
begin
  for f in
    select p.oid
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where (n.nspname, p.proname) in (
             ('private', 'aprovar_cotacao_frete'),
             ('public', 'alterar_validade_proposta'),
             ('public', 'criar_proposta_precos'),
             ('public', 'link_proposta'),
             ('public', 'proposta_publica'),
             ('public', 'registrar_documento_proposta'),
             ('public', 'responder_proposta'))
  loop
    definicao := pg_get_functiondef(f.oid);
    if definicao ~* '\mcurrent_date\M' then
      execute regexp_replace(definicao, '\mcurrent_date\M', '(select private.hoje_brasil())', 'gi');
    end if;
  end loop;
end $$;
