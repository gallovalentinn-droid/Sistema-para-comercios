-- Reversión de migracion.sql: la venta offline vuelve a exigir que el producto no esté eliminado.
-- No toca ventas ya registradas. Con la misma comprobación completa, dueño y permisos, antes y después.
begin;
set local lock_timeout = '5s';
do $revertir$
declare
  v_firma constant regprocedure := 'private._f5_registrar_venta_offline(text,uuid,jsonb)'::regprocedure;
  -- Huella md5 del cuerpo completo, sin los retornos de carro. Cada par es (exige producto activo, no lo exige).
  c_exige constant text[] := array[
    '1a88108cd4cd4a182207aad02e8de32b',  -- producción, copia del 7/10/2026
    '3d46c92b7ef5b4462fda6e2b60deab2a']; -- Docker, con el costo estimado de la etapa 1
  c_acepta constant text[] := array[
    '86168b323709e1a10736afd80fe95a37',
    'c840319b895344289c4009e386f14f95'];
  c_cond constant text := ' and p.deleted_at is null';
  v_huella text;
  v_par integer;
  v_permisos text;
  v_dueno text;
  -- Referencia aprobada (auditoría de producción del 7/10/2026, igual en Docker): dueño postgres y
  -- ejecución sólo para authenticated; ni PUBLIC, ni anon, ni service_role. No se cambian permisos.
  c_dueno constant text := 'postgres';
  c_permisos constant text := '{postgres=X/postgres,authenticated=X/postgres}';
begin
  -- Además del cuerpo: tipo, lenguaje, SECURITY DEFINER, search_path y demás atributos.
  select md5(replace(p.prosrc, chr(13), '')), p.proacl::text, pg_get_userbyid(p.proowner) into v_huella, v_permisos, v_dueno
    from pg_proc p join pg_language l on l.oid = p.prolang
   where p.oid = v_firma and l.lanname = 'plpgsql' and p.prorettype = 'jsonb'::regtype and p.prokind = 'f'
     and p.prosecdef and p.proconfig = array['search_path=""'] and p.provolatile = 'v' and p.proparallel = 'u'
     and not p.proisstrict and not p.proleakproof and not p.proretset
     and pg_get_function_identity_arguments(p.oid) = 'p_operation_id text, p_comercio_id uuid, p_payload jsonb';
  -- Antes que nada, también cuando ya estaba hecha: dueño y permisos tienen que ser los aprobados.
  if v_huella is not null and (v_dueno is distinct from c_dueno or v_permisos is distinct from c_permisos
      or has_function_privilege('anon', v_firma, 'execute') or has_function_privilege('service_role', v_firma, 'execute')
      or not has_function_privilege('authenticated', v_firma, 'execute')) then
    raise exception 'VENTA_OFFLINE_PERMISOS_DISTINTOS' using errcode = '55000',
      detail = format('dueño %s, permisos %s', v_dueno, coalesce(v_permisos, 'predeterminados (PUBLIC puede ejecutar)')),
      hint = 'Revisar dueño y permisos antes de seguir. Esta migración no los cambia.';
  end if;
  if v_huella = any (c_exige) then return; end if; -- ya estaba revertida
  v_par := array_position(c_acepta, v_huella);
  if v_par is null then
    raise exception 'VENTA_OFFLINE_REVERSION_DISTINTA' using errcode = '55000',
      hint = 'La función no es la que dejó migracion.sql. Comparar su definición antes de seguir.';
  end if;
  -- Los dos controles del producto son los únicos con este texto; la huella final lo comprueba.
  execute replace(pg_get_functiondef(v_firma), 'and p.comercio_id=p_comercio_id', 'and p.comercio_id=p_comercio_id' || c_cond);
  if not exists (select 1 from pg_proc p where p.oid = v_firma and md5(replace(p.prosrc, chr(13), '')) = c_exige[v_par]
      and p.prosecdef and p.proconfig = array['search_path=""'] and p.proacl::text = c_permisos and pg_get_userbyid(p.proowner) = c_dueno) then
    raise exception 'VENTA_OFFLINE_RESULTADO_DISTINTO' using errcode = '55000';
  end if;
end;
$revertir$;
commit;
