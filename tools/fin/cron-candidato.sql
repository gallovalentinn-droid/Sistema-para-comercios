-- FIN1: registro de los trabajos de laboratorio en pg_cron. SOLO Docker local.
-- Se ejecuta en la base `postgres` (donde vive pg_cron) y los trabajos corren en la base sintética
-- fin_resumen_test_20261203 mediante cron.schedule_in_database. Volver a ejecutarlo actualiza
-- los mismos dos trabajos por nombre; no los duplica.
--
--   psql -d postgres -v comercio=<uuid> [-v activo=false] [-v lote_cron='*/5 * * * *']
--        [-v cotejo_cron='2-59/5 * * * *'] [-v tiempo=240s]
--
-- La autorización del comercio (fin_private.trabajo_comercio) se registra en la base sintética;
-- tools/fin/cron-laboratorio.cjs hace las dos cosas y verifica la inicialización.
\set ON_ERROR_STOP on
\if :{?comercio}
\else
  do $$ begin raise exception 'FIN_CRON_FALTA_COMERCIO'; end $$;
\endif
\if :{?activo}
\else
  \set activo false
\endif
\if :{?lote_cron}
\else
  \set lote_cron '*/5 * * * *'
\endif
\if :{?cotejo_cron}
\else
  \set cotejo_cron '2-59/5 * * * *'
\endif
\if :{?tiempo}
\else
  \set tiempo 240s
\endif

select current_database() = 'postgres' as fin_en_postgres \gset
\if :fin_en_postgres
\else
  do $$ begin raise exception 'FIN_CRON_BASE_INCORRECTA'; end $$;
\endif

create extension if not exists pg_cron;

select cron.schedule_in_database('fin1-piloto-lote', :'lote_cron',
  format('set statement_timeout = %L; select fin_private.pulso_lote(%L::uuid, 500);', :'tiempo', (:'comercio')::uuid),
  'fin_resumen_test_20261203', null, :activo) as lote_job;

select cron.schedule_in_database('fin1-piloto-cotejo', :'cotejo_cron',
  format('set statement_timeout = %L; select fin_private.pulso_cotejo(%L::uuid, 30);', :'tiempo', (:'comercio')::uuid),
  'fin_resumen_test_20261203', null, :activo) as cotejo_job;

select jobname, schedule, database, username, active, command
  from cron.job where jobname in ('fin1-piloto-lote', 'fin1-piloto-cotejo') order by jobname;
