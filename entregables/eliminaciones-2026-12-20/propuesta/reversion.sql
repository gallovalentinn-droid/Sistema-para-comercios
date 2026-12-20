-- Reversión de migracion.sql: la venta offline vuelve a exigir que el producto no esté eliminado.
-- No toca ventas ya registradas. Con la misma comprobación completa antes y después.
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
begin
  -- Además del cuerpo: tipo, lenguaje, SECURITY DEFINER, search_path y demás atributos.
  select md5(replace(p.prosrc, chr(13), '')), p.proacl::text into v_huella, v_permisos
    from pg_proc p join pg_language l on l.oid = p.prolang
   where p.oid = v_firma and l.lanname = 'plpgsql' and p.prorettype = 'jsonb'::regtype and p.prokind = 'f'
     and p.prosecdef and p.proconfig = array['search_path=""'] and p.provolatile = 'v' and p.proparallel = 'u'
     and not p.proisstrict and not p.proleakproof and not p.proretset
     and pg_get_function_identity_arguments(p.oid) = 'p_operation_id text, p_comercio_id uuid, p_payload jsonb';
  if v_huella = any (c_exige) then return; end if; -- ya estaba revertida
  v_par := array_position(c_acepta, v_huella);
  if v_par is null then
    raise exception 'VENTA_OFFLINE_REVERSION_DISTINTA' using errcode = '55000',
      hint = 'La función no es la que dejó migracion.sql. Comparar su definición antes de seguir.';
  end if;
  -- Los dos controles del producto son los únicos con este texto; la huella final lo comprueba.
  execute replace(pg_get_functiondef(v_firma), 'and p.comercio_id=p_comercio_id', 'and p.comercio_id=p_comercio_id' || c_cond);
  if not exists (select 1 from pg_proc p where p.oid = v_firma and md5(replace(p.prosrc, chr(13), '')) = c_exige[v_par]
      and p.prosecdef and p.proconfig = array['search_path=""'] and p.proacl::text is not distinct from v_permisos) then
    raise exception 'VENTA_OFFLINE_RESULTADO_DISTINTO' using errcode = '55000';
  end if;
end;
$revertir$;
commit;
