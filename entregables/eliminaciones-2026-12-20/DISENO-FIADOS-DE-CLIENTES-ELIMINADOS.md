# Fiados de clientes eliminados: diseño para implementar aparte

Fecha: 20/12/2026 · Rama: `claude/eliminaciones-entre-dispositivos` · Estado: **diseño, no programado**.

Este trabajo sigue a REV126 r2. Ni r2 ni este documento cambian cómo se registra un fiado a un cliente eliminado.

## Reglas aceptadas

1. Un cliente eliminado sin deuda sigue eliminado y no aparece en ninguna parte.
2. Un cliente eliminado con deuda pendiente aparece en Fiado como «Cliente eliminado», con su saldo.
3. Un fiado hecho antes de la eliminación y todavía sin sincronizar se registra una sola vez.
4. Se pueden cobrar pagos parciales y totales de esa deuda.
5. No se puede fiar de nuevo a un cliente eliminado.
6. Para reactivarlo hace falta una acción explícita. Nada lo reactiva solo.
7. El historial de operaciones se conserva.

Además: la deuda se vincula siempre por id y dentro del mismo comercio. Nunca se une por nombre ni por teléfono.

## Qué pasa hoy (verificado localmente en Docker, «Aislamiento Uno», 20/12/2026)

| Caso | Resultado hoy |
|---|---|
| Equipo uno fía sin conexión; equipo dos elimina al cliente; vuelve la red | El servidor rechaza la venta con `CLIENTE_INVALIDO`. La app lo trata como una dependencia pendiente (`f3EsDependencia`) y la venta queda en la cola del equipo. |
| El fiado llega al servidor y después llega la eliminación, hecha sin conexión desde el otro equipo | El servidor acepta la eliminación. La deuda queda en el servidor (`fiado_cargos`), pero el cliente desaparece de los dos equipos: **deuda invisible**. |
| Entra un fiado real mientras la confirmación de eliminar está abierta (REV126 r2) | La app vuelve a leer al cliente, ve la deuda y no elimina. Antes de r2 se eliminaba. |

r2 cierra el tercer caso del lado de la app. Los dos primeros necesitan este trabajo, con un cambio en el servidor.

## Servidor

**Funciones que hoy rechazan con `CLIENTE_INVALIDO`** (todas comprueban `c.deleted_at is null`):

- `private._registrar_venta_v4`
- `private._f5_registrar_venta_offline`
- `private._f5_registrar_pago_fiado_offline`
- `private._corregir_pago_fiado_v1`

**Propuesta:**

1. **Venta fiada.** Las dos funciones de venta aceptan un cliente eliminado del mismo comercio cuando la venta se hizo antes de la eliminación (`fecha_origen_device <= deleted_at`) y llega con autorización offline. Una venta nueva a un cliente eliminado se sigue rechazando con `CLIENTE_INVALIDO`. La idempotencia por `operation_id` no cambia: la misma operación devuelve el resultado anterior y no duplica.
2. **Pagos y correcciones.** `_f5_registrar_pago_fiado_offline` y `_corregir_pago_fiado_v1` aceptan un cliente eliminado del mismo comercio mientras tenga saldo abierto (`v_fiado_cargos_abiertos`). Un pago que supera el saldo se rechaza igual que hoy.
3. **Eliminar con deuda.** Un disparador `BEFORE UPDATE OF deleted_at ON clientes` rechaza poner `deleted_at` si el cliente tiene saldo abierto (`CLIENTE_CON_DEUDA`). Esto cierra la deuda invisible sin depender de qué equipo eliminó primero.
4. **Reactivar.** Volver `deleted_at` a `null` sigue siendo un `UPDATE` normal, pedido sólo por la acción explícita de la app.

El control de comercio no cambia: el cliente tiene que pertenecer a `p_comercio_id` en todos los casos. Igual que la migración de productos, cada función se cambia sólo si su definición coincide con una conocida, comparada completa antes y después, con su reversión.

## App (`beta/index.html`)

- **Eliminación recibida** (`eliminacionPrevalece`, `f32AplicarVisible`). Si el cliente tiene saldo local, se conserva con `eliminadoAt` en lugar de borrarlo.
- **Elección de cliente** (los `<select>` de cobro, `elegirClienteParaFiado`, la búsqueda). Excluyen a los clientes con `eliminadoAt`, así no se les puede fiar de nuevo.
- **Fiado** (`vFiado`, `tablaClientes`, `ledgerFiadoCliente`, el contador de deudores). Muestran a los eliminados con deuda con la etiqueta «Cliente eliminado» y permiten registrar pagos. Cuando el saldo llega a cero, desaparecen.
- **Rechazo `CLIENTE_CON_DEUDA`.** La app vuelve a mostrar al cliente y avisa que tiene deuda.
- **Reactivar.** Botón en la ficha de un eliminado con deuda. Pide confirmación y encola un `maestro_cliente_upsert_v4` con `deleted_at` vacío.
- **Cierre de caja y conciliación** (`f34…`). Cuentan los pagos de estos clientes igual que los de cualquier otro.

## Pruebas necesarias (Docker, dos equipos de «Aislamiento Uno», con «Aislamiento Dos» como control)

1. Fiado sin conexión, eliminación en el otro equipo, vuelve la red, en los dos órdenes de llegada. Una sola venta, deuda visible en los dos equipos y después de reiniciar.
2. La misma operación enviada dos veces, y la misma venta con otra operación. No duplica.
3. Pago parcial, pago total y corrección de pago desde cada equipo. Al saldar, el cliente desaparece de los dos.
4. Intentar fiar de nuevo: el cliente no aparece en la lista y el servidor también lo rechaza.
5. Eliminación de un cliente con deuda que llega al servidor después de la deuda: se rechaza y el cliente vuelve a aparecer.
6. Reactivación explícita: el cliente vuelve a la lista de los dos equipos. Ninguna otra acción lo reactiva.
7. Un cliente de «Aislamiento Dos» con el mismo nombre y teléfono no se mezcla.
8. Cierre de caja y conciliación en los dos equipos, con los pagos incluidos.
9. Migración y reversión aplicadas a definiciones alteradas: se rechazan sin cambiar nada.

## Orden de entrega

Como la migración de productos: primero el servidor, después la app. Cada paso en producción necesita su propia autorización.
