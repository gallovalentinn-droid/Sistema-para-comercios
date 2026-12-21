-- PROPUESTA. Aplicada solo en Docker; producción necesita autorización aparte.
-- Una venta ya cobrada sin conexión entra aunque otro equipo haya eliminado el producto mientras tanto.
-- Hoy private._f5_registrar_venta_offline la rechaza con PRODUCTO_INVALIDO y queda trabada en el equipo.
-- El producto sigue teniendo que existir y ser del comercio. No se reactiva, no cambian tablas, datos ni permisos,
-- y la misma venta sin autorización offline (private._registrar_venta_v4) ya se acepta así.
-- No cambia la validación del cliente: un fiado a un cliente eliminado se sigue rechazando.
-- Solo actúa sobre una definición conocida, comparada completa, con el dueño y los permisos aprobados. Ante cualquier diferencia se detiene sin cambiar nada.
-- Se puede ejecutar dos veces.
begin;
set local lock_timeout = '5s';
do $aplicar$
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
  if v_huella = any (c_acepta) then return; end if; -- ya estaba aplicada
  v_par := array_position(c_exige, v_huella);
  if v_par is null then
    raise exception 'VENTA_OFFLINE_FUNCION_DISTINTA' using errcode = '55000',
      hint = 'La función no es ninguna de las revisadas. Comparar su definición antes de seguir.';
  end if;
  execute replace(pg_get_functiondef(v_firma), c_cond, '');
  if not exists (select 1 from pg_proc p where p.oid = v_firma and md5(replace(p.prosrc, chr(13), '')) = c_acepta[v_par]
      and p.prosecdef and p.proconfig = array['search_path=""'] and p.proacl::text = c_permisos and pg_get_userbyid(p.proowner) = c_dueno) then
    raise exception 'VENTA_OFFLINE_RESULTADO_DISTINTO' using errcode = '55000';
  end if;
end;
$aplicar$;
commit;
