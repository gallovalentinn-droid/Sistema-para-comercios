-- Reversión de migracion.sql: la venta offline vuelve a exigir que el producto no esté eliminado.
-- No toca ventas ya registradas.
begin;
set local lock_timeout = '5s';
do $revertir$
declare
  v_firma constant text := 'private._f5_registrar_venta_offline(text,uuid,jsonb)';
  v_def text := pg_get_functiondef(v_firma::regprocedure);
  v_item constant text := 'where p.id=v_producto_id and p.comercio_id=p_comercio_id';
  v_comp constant text := 'and p.comercio_id=p_comercio_id';
  v_nueva text;
begin
  if position('p.deleted_at is null' in v_def) > 0 then return; end if; -- ya estaba revertida
  -- El control del renglón contiene al del componente: son dos apariciones del segundo y una del primero.
  if (length(v_def) - length(replace(v_def, v_comp, ''))) / length(v_comp) <> 2 or position(v_item in v_def) = 0 then
    raise exception 'VENTA_OFFLINE_REVERSION_DISTINTA' using errcode = '55000';
  end if;
  v_nueva := replace(v_def, v_comp, v_comp || ' and p.deleted_at is null');
  execute v_nueva;
end;
$revertir$;
commit;