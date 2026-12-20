-- PROPUESTA. Aplicada solo en Docker; producción necesita autorización aparte.
-- Una venta ya cobrada sin conexión entra aunque otro equipo haya eliminado el producto mientras tanto.
-- Hoy private._f5_registrar_venta_offline la rechaza con PRODUCTO_INVALIDO y queda trabada en el equipo.
-- El producto sigue teniendo que existir y ser del comercio. No se reactiva, no cambian tablas ni datos,
-- y la misma venta sin autorización offline (private._registrar_venta_v4) ya se acepta así.
-- No cambia la validación del cliente: un fiado a un cliente eliminado se sigue rechazando.
-- Se puede ejecutar dos veces. Si la función no es la esperada, se detiene sin cambiar nada.
begin;
set local lock_timeout = '5s';
do $aplicar$
declare
  v_firma constant text := 'private._f5_registrar_venta_offline(text,uuid,jsonb)';
  v_cond constant text := ' and p.deleted_at is null';
  v_def text := pg_get_functiondef(v_firma::regprocedure);
  v_veces integer := (length(v_def) - length(replace(v_def, v_cond, ''))) / length(v_cond);
begin
  if v_veces = 0 and position('PRODUCTO_INVALIDO' in v_def) > 0 and position('p.deleted_at' in v_def) = 0 then
    return; -- ya estaba aplicada
  end if;
  -- Dos controles: el producto del renglón y cada componente de un combo.
  if v_veces <> 2 or (length(v_def) - length(replace(v_def, 'PRODUCTO_INVALIDO', ''))) / length('PRODUCTO_INVALIDO') <> 2 then
    raise exception 'VENTA_OFFLINE_FUNCION_DISTINTA' using errcode = '55000';
  end if;
  execute replace(v_def, v_cond, '');
end;
$aplicar$;
commit;