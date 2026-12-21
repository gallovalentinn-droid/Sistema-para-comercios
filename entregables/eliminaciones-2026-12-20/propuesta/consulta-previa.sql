-- Consulta previa a migracion.sql. SOLO LECTURA: no cambia nada y termina con rollback.
-- Ejecutarla en producción requiere autorización. Compara la función vigente con la referencia aprobada
-- y dice qué haría la migración. Todas las columnas deberían dar "si", y "estado" debería decir "original".
begin transaction read only;
with f as (
  select p.oid, md5(replace(p.prosrc, chr(13), '')) as huella, pg_get_userbyid(p.proowner) as dueno, p.proacl::text as permisos,
         l.lanname, p.prosecdef, p.proconfig, p.provolatile, p.proparallel, p.proisstrict, p.proleakproof, p.proretset, p.prokind,
         p.prorettype = 'jsonb'::regtype as devuelve_jsonb, pg_get_function_identity_arguments(p.oid) as argumentos
    from pg_proc p join pg_language l on l.oid = p.prolang
   where p.oid = to_regprocedure('private._f5_registrar_venta_offline(text,uuid,jsonb)')
)
select
  case when not exists (select 1 from f) then 'no existe'
       when huella in ('1a88108cd4cd4a182207aad02e8de32b', '3d46c92b7ef5b4462fda6e2b60deab2a') then 'original'
       when huella in ('86168b323709e1a10736afd80fe95a37', 'c840319b895344289c4009e386f14f95') then 'ya migrada'
       else 'DISTINTA: no aplicar' end as estado,
  huella,
  case when dueno = 'postgres' then 'si' else 'NO: ' || coalesce(dueno, '-') end as dueno_aprobado,
  case when permisos = '{postgres=X/postgres,authenticated=X/postgres}' then 'si' else 'NO: ' || coalesce(permisos, 'predeterminados') end as permisos_aprobados,
  case when has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
        and not has_function_privilege('service_role', oid, 'execute') then 'si' else 'NO' end as ejecucion_efectiva,
  case when lanname = 'plpgsql' and prosecdef and proconfig = array['search_path=""'] and provolatile = 'v' and proparallel = 'u'
        and not proisstrict and not proleakproof and not proretset and prokind = 'f' and devuelve_jsonb
        and argumentos = 'p_operation_id text, p_comercio_id uuid, p_payload jsonb' then 'si' else 'NO' end as atributos_aprobados
from f
union all
select 'no existe', null, null, null, null, null where not exists (select 1 from f);
rollback;
