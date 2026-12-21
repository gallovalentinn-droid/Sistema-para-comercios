# Fiados de clientes eliminados: diseño para implementar aparte

Fecha: 20/12/2026 · Versión 3, con los ajustes de las revisiones de Codex a REV126 r2 · Estado: **diseño, no programado**.

Se entrega en una rama propia, con sus propias migraciones, separada de REV126. La base se coordina con la futura integración de costos por rubro (REV125).

## Objetivo

Que ninguna deuda desaparezca de la vista del comerciante, sin importar en qué orden se sincronicen los equipos.

## Reglas aceptadas

1. Un cliente eliminado sin deuda sigue eliminado y no aparece en ninguna parte.
2. Un cliente eliminado con deuda pendiente aparece en Fiado como «Cliente eliminado», con su nombre y su saldo.
3. Un fiado hecho antes de la eliminación y todavía sin sincronizar se registra una sola vez.
4. Se pueden cobrar pagos parciales y totales, y corregir pagos, conservando el historial.
5. No se puede fiar de nuevo a un cliente eliminado.
6. Para reactivarlo hace falta una acción explícita. Nada lo reactiva solo.
7. Se conserva el historial de operaciones.

La deuda se vincula siempre por id y dentro del mismo comercio. Nunca se une por nombre ni por teléfono.

## Qué pasa hoy (verificado localmente en Docker, «Aislamiento Uno», 20/12/2026)

| Caso | Resultado hoy |
|---|---|
| Equipo uno fía sin conexión; equipo dos elimina al cliente; vuelve la red | El servidor rechaza la venta con `CLIENTE_INVALIDO` y la venta queda esperando en la cola del equipo. |
| El fiado llega al servidor y después llega la eliminación, hecha sin conexión desde el otro equipo | El servidor acepta la eliminación. La deuda queda en `fiado_cargos`, pero el cliente desaparece de los dos equipos: **deuda invisible**. |
| Entra un fiado mientras la confirmación de eliminar está abierta | REV126 r2 lo resuelve del lado de la app: vuelve a leer al cliente y no lo elimina. |

## Servidor

Hoy rechazan con `CLIENTE_INVALIDO` (`c.deleted_at is null`) estas funciones:

- `private._registrar_venta_v4`
- `private._f5_registrar_venta_offline`
- `private._f5_registrar_pago_fiado_offline`
- `private._corregir_pago_fiado_v1`

### 1. Coordinación dentro de la base (ajuste de Codex 3)

Toda operación que crea un cargo, un pago o una corrección empieza bloqueando la fila del cliente:

```sql
select ... from clientes where id = $1 and comercio_id = $2 for update
```

La eliminación es un `UPDATE` de esa misma fila, así que las dos operaciones quedan en fila: nunca corren a la vez sobre el mismo cliente.

Un disparador `BEFORE UPDATE OF deleted_at ON clientes` rechaza la eliminación (`CLIENTE_CON_DEUDA`) si el cliente tiene saldo abierto. Mira el saldo con una consulta nueva, que ve lo confirmado por la otra transacción después de esperar el bloqueo.

Resultado en cada orden:

- **Primero el cargo:** la eliminación espera, ve la deuda y se rechaza. La app vuelve a mostrar al cliente.
- **Primero la eliminación:** el cargo espera y ve al cliente eliminado. Se decide con la regla siguiente. Si se acepta, el cliente queda «eliminado con deuda» y sigue visible.

### 2. Qué fiado se acepta para un cliente eliminado (ajuste de Codex 2)

No alcanza con el reloj del equipo. Cada venta offline ya trae una autorización (`lease_id`), y el servidor fija sus límites: `issued_at` y `valid_until`. Además, `created_at` tiene que caer dentro de esa ventana; si no, `F5_CREATED_AT_OUTSIDE_LEASE`.

| Situación | Decisión |
|---|---|
| Toda la ventana de la autorización (`issued_at` a `valid_until`) es anterior a `deleted_at`, y `created_at` está dentro de ella | Se acepta. La venta ocurrió antes de la baja, sin depender del reloj del equipo. |
| La ventana empieza antes de `deleted_at` y termina después | Fecha dudosa: que la autorización sea anterior no prueba que la venta lo sea, y `created_at` sale del reloj del equipo. Queda `pendiente_de_decision`, con la fecha que informó el equipo, para que el comerciante la acepte o la rechace. No se incorpora sola, pero tampoco desaparece de la vista. (Ajuste de Codex.) |
| La autorización se emitió después de `deleted_at` | El equipo estuvo en línea después de la baja y debió recibirla. La venta queda `pendiente_de_decision`, con el mecanismo que ya usa `_f5_validar_envelope`. No se pierde, no se duplica (misma `operation_id`) y no queda trabada: aparece para conciliar a la vista del comerciante. |
| Venta en línea sin autorización offline a un cliente eliminado | Se rechaza con `CLIENTE_INVALIDO`. La app ya no lo ofrece. |
| Cliente de otro comercio | Se rechaza, igual que hoy. |

### 3. Pagos y correcciones (ajuste de Codex 4)

- Un pago a un cliente eliminado se acepta mientras tenga saldo abierto. Un pago que supere el saldo se rechaza igual que hoy.
- La corrección de un pago (`_corregir_pago_fiado_v1`) no exige saldo abierto. Exige que el pago corregido sea de ese cliente y de ese comercio, y la autorización de siempre. Así se puede corregir un pago que había dejado el saldo en cero. Si la corrección vuelve a abrir deuda, el cliente reaparece como «Cliente eliminado».
- El historial se conserva: las correcciones son registros nuevos, no se borra nada.

### 4. Reactivar con una operación propia (ajuste de Codex 1)

Una edición común no puede reactivar: desde REV126, `f3GuardarMaestroCanonico` da por superada una edición sobre una fila eliminada y nunca quita `deleted_at`. Eso queda como está, para que una edición vieja no reviva nada.

Se agrega `reactivar_cliente_v1(p_operation_id, p_comercio_id, p_cliente_id, p_deleted_at_visto)`:

- Exige el permiso de editar clientes del comercio y es idempotente por `p_operation_id`.
- Sólo reactiva si `deleted_at` sigue siendo `p_deleted_at_visto`, es decir, la misma baja que vio quien reactiva. Si después hubo otra baja, devuelve «superada» y no la deshace. Un reintento viejo tampoco.
- Queda registrada en el historial.

Igual que en REV126, cada función se cambia sólo si su definición, su dueño y sus permisos coinciden con los aprobados, y tiene su reversión.

## App (`beta/index.html`)

- **Eliminación recibida** (`eliminacionPrevalece`, `f32AplicarVisible`). Si el cliente tiene saldo, se conserva con `eliminadoAt` en lugar de borrarlo.
- **Elegir cliente** (los `<select>` de cobro, `elegirClienteParaFiado`, la búsqueda). Excluyen a los clientes con `eliminadoAt`.
- **Fiado** (`vFiado`, `tablaClientes`, `ledgerFiadoCliente`, el contador de deudores). Muestran nombre, «Cliente eliminado» y saldo. Permiten cobrar y corregir. Al saldar, el cliente desaparece.
- **Rechazo `CLIENTE_CON_DEUDA`.** La app restaura al cliente y avisa que tiene deuda.
- **Ventas `pendiente_de_decision`.** Se muestran en la conciliación con el cliente y el monto.
- **Reactivar.** Botón en la ficha de un eliminado con deuda. Pide confirmación y encola `reactivar_cliente_v1` con la `deleted_at` que se está viendo.
- **Cierre de caja y conciliación** (`f34…`). Incluyen estos pagos como cualquier otro.

## Pruebas necesarias (Docker, dos equipos de «Aislamiento Uno», «Aislamiento Dos» como control)

1. Fiado sin conexión y eliminación en el otro equipo, en los dos órdenes de llegada. Una sola venta, y la deuda visible en los dos equipos, también después de reiniciar.
2. **Dos transacciones realmente simultáneas** (dos conexiones a PostgreSQL, una retenida con un bloqueo de prueba): cargo contra eliminación. Además, las dos secuencias. La deuda nunca queda invisible.
3. Relojes adelantados y atrasados, `created_at` fuera de la autorización, autorización emitida antes y después de la baja, ventana que abarca la baja (queda para conciliar), autorización vencida y revocada. Cada caso se acepta, queda para conciliar o se rechaza según la tabla. Nunca se duplica.
4. La misma operación enviada dos veces, y la misma venta con otra operación.
5. Pago parcial, pago total y corrección de un pago que había dejado saldo cero, desde cada equipo. El historial se conserva.
6. Intentar fiar de nuevo: el cliente no aparece en la lista y el servidor también lo rechaza.
7. Reactivar: funciona una vez. Un reintento viejo no deshace una baja posterior, y ninguna edición común reactiva.
8. Un cliente de «Aislamiento Dos» con el mismo nombre y teléfono no se mezcla.
9. Cierre de caja y conciliación en los dos equipos.
10. Migraciones aplicadas a definiciones, dueños y permisos alterados: se detienen sin cambiar nada.

## Orden de entrega

Primero el servidor y después la app. Cada paso en producción necesita su propia autorización.
