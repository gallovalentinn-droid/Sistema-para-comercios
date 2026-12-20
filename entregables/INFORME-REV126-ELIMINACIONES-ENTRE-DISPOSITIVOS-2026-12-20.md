# REV126 r1: lo eliminado en un equipo no vuelve por una edición de otro

Fecha: 20/12/2026. Rama `claude/eliminaciones-entre-dispositivos`, creada desde REV124 publicada (`4f57b7b`).
Todo es local: no se publicó, no se tocó producción y no se empezó la etapa 3. REV125 sigue reservada para costos por rubro.

## Resultado

- **La eliminación prevalece** en productos, clientes, combos y promociones. Los dos equipos y PostgreSQL terminan iguales, también después de reiniciar.
- **Cubre la eliminación que ocurre entre la consulta y la escritura.**
- **Las consultas no aumentan** en el uso normal, y bajan al editar algo ya eliminado.
- **Antes de publicar REV126 hace falta un cambio en el servidor.** Hoy rechaza una venta hecha sin conexión si otro equipo eliminó el producto después. Ese error ya existe en REV124; REV126 sola lo haría aparecer en un caso más. La propuesta está escrita y probada solo en Docker.
- **Queda una decisión del dueño:** qué hacer con un fiado a un cliente que otro equipo eliminó.

## 1. Escenario con dos equipos en Docker

Dos navegadores con sesión real del mismo comercio ficticio («Aislamiento Uno») y PostgreSQL. Mismo archivo de prueba en las tres columnas.

| Escenario | REV124 | REV126, servidor actual | REV126, con la propuesta |
|---|---|---|---|
| Editado sin conexión en uno y eliminado en otro, 4 tipos | **Reviven los 4** | Eliminados | Eliminados |
| Lo mismo después de reiniciar los dos | **Reviven los 4** | Eliminados | Eliminados |
| Vuelve primero el que eliminó (productos y combos) | **Reviven** | Eliminados | Eliminados |
| Vuelve primero el que editó (productos y combos) | Eliminados | Eliminados | Eliminados |
| Eliminado entre la consulta y la escritura, 4 tipos | **Reviven los 4** | Eliminados | Eliminados |
| Producto vendido sin conexión y eliminado en otro | **Venta rechazada** | **Venta rechazada** | Venta, costo y stock correctos |
| Producto vendido y además editado | Entra, pero **revive** | **Venta rechazada** | Entra y sigue eliminado |
| Combo vendido, con un componente eliminado en otro | **Venta rechazada** | **Venta rechazada** | Venta, componentes y stock correctos |
| Editor abierto cuando otro equipo elimina | Dice **«actualizado»** y no guarda | Avisa que fue eliminado | Avisa que fue eliminado |
| Editor abierto cuando otro equipo cambia el registro | Dice **«actualizado»** y el cambio se pierde | Se guarda | Se guarda |
| Ventas, costos y movimientos anteriores | Sin cambios | Sin cambios | Sin cambios |
| Comprobaciones correctas | 14 de 41 | 38 de 41 | 41 de 41 |

Los controles pasan en todas: edición normal en los cuatro tipos, y alta nueva con el mismo nombre y código que algo eliminado.

En REV124 el error del editor abierto no estaba identificado. Se encontró leyendo el código y lo confirmó la prueba, en productos y clientes. En promociones se corrigió igual, pero no tiene una prueba propia en el navegador. Combos ya lo detectaba; solo cambió el mensaje.

## 2. Causa y corrección

Toda edición viajaba con `deleted_at` vacío, así que al llegar al servidor borraba la marca de eliminación. La protección que existía valía solo para operaciones recuperadas.

**Edición** (`f3GuardarMaestroCanonico`)
- Si el registro leído está eliminado, no se escribe. La operación termina como superada y se avisa: «X» fue eliminado desde otro equipo.
- `deleted_at` ya no viaja. Vale también para las ediciones que esperaban en la cola antes de actualizar.
- La escritura exige que el registro siga activo. Si no cambia ninguna fila, se vuelve a leer **una vez** para saber por qué.

**Cero filas no significa eliminado**
- Si el registro sigue activo, es un error de confirmación (`F3_MAESTRO_ACTUALIZACION_NO_CONFIRMADA`), no una eliminación. Cubre la falta de permisos.
- Una falla de red se propaga como falla de red.
- La baja tenía el mismo defecto: con cero filas se daba por confirmada. Ahora solo se confirma si el registro no existe o ya estaba eliminado.
- No se agregaron reintentos. Los dos casos usan los límites que ya existían.

**Copia completa por usuario.** Es un segundo camino por el que un eliminado podía volver. La eliminación gana ahora sin importar la fecha, en las tres situaciones: al combinar copias, al bajar la copia de la nube y al recuperar una corrección de fiado. Ventas y movimientos conservan su regla por fecha.

**Restauración.** La app no ofrece restaurar con la sincronización activa, y no se agregó. Si se reactiva un registro en el servidor, vuelve a los dos equipos y se queda después de reiniciar. Probado en productos y clientes.

**Verificación posterior.** Una edición superada se registra como no comparable, para que no figure como divergencia.

## 3. Propuesta de servidor

`eliminaciones-2026-12-20/propuesta/migracion.sql` y `reversion.sql`. **Aplicada solo en Docker y ya revertida.**

`_f5_registrar_venta_offline` exige que el producto vendido y cada componente no estén eliminados. Por eso una venta ya cobrada queda sin subir. Según el código de la app, además impide cerrar la caja.

La propuesta quita esa exigencia en los dos lugares. El producto todavía tiene que existir y ser del comercio. No cambia tablas, datos ni permisos, y no reactiva el producto.

- Aplicar, repetir, revertir y revertir sin haber aplicado: correcto. La función vuelve a ser idéntica a la original.
- Se detiene sin cambiar nada si la función no es la esperada. El texto coincide con la copia de producción del 7/10; no se consultó la actual.

**Orden necesario:** primero esta migración y después la app. Al revés, una venta seguida de una edición, que hoy entra porque el producto revive, quedaría trabada.

## 4. Consultas a Supabase

| Acción | REV124 | REV126 |
|---|---|---|
| Alta, edición normal y baja, 4 tipos | Igual | Igual |
| Editar un producto, cliente o promoción ya eliminado | 4 pedidos | **2** |
| Editar un combo ya eliminado | 8 pedidos | **2** |
| Eliminado entre la consulta y la escritura | – | 1 lectura más |
| Baja que no encuentra el registro | – | 1 lectura más |

Incluye la verificación posterior. Las dos lecturas adicionales ocurren solo en esos casos y una vez por intento. Esas dos filas salen del código y de las pruebas unitarias, no del conteo en Docker.

## 5. Pruebas

| Prueba | Resultado |
|---|---|
| Suite completa | 1.275: 1.269 bien, 0 fallas, 6 omitidas |
| Integridad | Correcta, 50 archivos |
| Codex: `revision-124-r3-borrado-remoto`, sin modificar | Pasan los tres modos. En REV124 fallaban dos |
| Aislamiento, cierre de sesión y sincronización de REV124 en Docker | 106 de 106, con el servidor original |
| Codex: orden, cierre, guardado en curso y vuelta atrás | Pasan |
| Otras 20 de navegador: orden, cierre, aislamiento, caja, fiado, combos, compras y catálogo | Pasan |

`beta-eliminaciones-rev126.test.cjs` tiene 21 pruebas. Contra REV124 fallan 14: en 13 el fallo corresponde a la conducta anterior; la 20 falla solo porque llama a una función que no existía.

En el Docker de REV124, las dos comprobaciones de restauración fallan porque queda la marca vieja en el equipo. El registro sí vuelve.

## 6. Qué no resuelve

- **Fiado a un cliente eliminado en otro equipo.** El servidor rechaza la venta (`CLIENTE_INVALIDO`) y queda sin subir, igual que en REV124. Aceptarla sin más dejaría una deuda de un cliente que no figura en ninguna lista.
- **Equipos con versiones anteriores.** Pueden seguir reviviendo registros hasta que se actualicen.
- **Lo que ya revivió.** No se modifica ningún dato anterior. Hay que eliminarlo de nuevo.
- **Cambio deliberado:** si un equipo restaura una copia sin sesión y después inicia sesión, una eliminación hecha en la nube prevalece.

## 7. Alcance de la verificación

- **En código y pruebas unitarias:** la copia completa por usuario. Los comercios de Docker no la usan.
- **Localmente, con dos navegadores y PostgreSQL:** todo lo de la sección 1.
- **En el entorno público:** nada. No se publicó.

## Decisiones pendientes

1. Autorizar la migración en producción, antes de REV126.
2. Fiado a un cliente eliminado. Recomiendo aceptar la venta y mostrar al cliente con su deuda, marcado como eliminado. Requiere un cambio aparte en el servidor y en la app.
