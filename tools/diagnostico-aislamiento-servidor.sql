-- MiComercio: comercios que comparten registros en el servidor. EXCLUSIVAMENTE DE LECTURA.
-- legacy_id lo genera al azar el dispositivo que carga el registro: el mismo valor en dos comercios indica
-- que un dispositivo subió a uno datos del otro. Sólo devuelve identificadores internos y cantidades.
-- Correrlo en producción requiere autorización expresa. Termina con ROLLBACK.
begin transaction read only;
set local statement_timeout='30s';
with registros as (
  select 'productos' as tabla,comercio_id,legacy_id from public.productos
  union all select 'clientes',comercio_id,legacy_id from public.clientes
  union all select 'ventas',comercio_id,legacy_id from public.ventas
  union all select 'movimientos_stock',comercio_id,legacy_id from public.movimientos_stock
  union all select 'pagos_fiado',comercio_id,legacy_id from public.pagos_fiado
  union all select 'cierres_caja',comercio_id,legacy_id from public.cierres_caja
  union all select 'combos',comercio_id,legacy_id from public.combos
  union all select 'egresos',comercio_id,legacy_id from public.egresos
  union all select 'ajustes_fiado',comercio_id,legacy_id from public.ajustes_fiado
  union all select 'promociones',comercio_id,legacy_id from public.promociones
), repetidos as (
  select tabla,legacy_id,array_agg(distinct comercio_id order by comercio_id) as comercios
  from registros where coalesce(legacy_id,'')<>'' group by tabla,legacy_id having count(distinct comercio_id)>1
)
select tabla,comercios,count(*) as registros_compartidos from repetidos group by tabla,comercios order by registros_compartidos desc,tabla;
rollback;
