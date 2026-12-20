# REV126 r2: eliminaciones entre dispositivos

Fecha: 20/12/2026 · Rama: `claude/eliminaciones-entre-dispositivos` (sobre r1 0434642) · Edición `2026-12-20-rev126-eliminaciones-r2`, caché `…rev126-r2`.

**Todo local.** No se publicó nada. No se aplicó ninguna migración en producción ni se tocaron dispositivos reales. La etapa 3 no empezó.

## 1. Qué corrige

### Guardar sólo lo que la persona cambió

**Problema de r1 (Codex).** Al guardar, el formulario volcaba sus valores viejos sobre el registro actual. Si otro equipo había cambiado el precio mientras el editor estaba abierto, ese precio se perdía.

**Problema de envío, también presente en REV124.** Cada operación de maestro mandaba la fila completa. Así, un cambio de nombre hecho sin conexión devolvía al servidor el precio viejo, aunque no hubiera ningún formulario abierto.

**Editores** (producto, cliente, promoción y combo):

- Guardan una copia del registro al abrirse.
- Al guardar, comparan tres versiones normalizadas: la del inicio, la actual y la de la pantalla. Aplican sobre el registro actual sólo los datos que la persona cambió.
- Los datos que dependen entre sí se deciden juntos:
  - **Producto:** la forma de venta (unidad u origen) junto con atado, tamaños, costo y precio. El costo de un suelto se recalcula desde su atado.
  - **Promoción:** tipo, alcance, modalidad y porcentaje van juntos, y las dos fechas también.
  - **Combo:** el precio va junto con los componentes.
- Si los dos equipos cambiaron el mismo dato con valores distintos, el editor no guarda. Muestra un aviso con el valor del otro equipo y el de la pantalla, y dos botones: «Dejar lo del otro equipo» y «Guardar lo mío». La decisión vale sólo para esos valores: si llega otro cambio antes de decidir, vuelve a preguntar.
- Si el registro fue eliminado, se mantiene el bloqueo de r1.
- En el producto, la foto se sube primero y los cambios se calculan después. Así, lo que llegue durante la subida no se pisa.

**Envío:**

- Cada edición registra qué columnas cambió (`op.campos`). El `UPDATE` manda sólo esas columnas más `updated_at_device`.
- Un alta sigue mandando la fila completa.
- Las operaciones ya encoladas por versiones anteriores, sin `campos`, se comportan como antes.
- Un combo sólo reescribe `combo_items` si cambiaron sus componentes.
- La verificación posterior compara sólo las columnas enviadas, así no marca como divergencia lo que cambió el otro equipo.
- Una operación recuperada sólo queda reemplazada por una propia posterior si esa operación cubre todas sus columnas. Si no, manda las que faltan.

### Deuda antes de eliminar un cliente

La app vuelve a leer al cliente por id en dos momentos: al tocar Eliminar y al confirmar. Si ya no está, o si debe plata, cancela, explica el motivo («No podés eliminar a X: debe $…») y no encola la eliminación.

Al eliminar un producto, también vuelve a comprobar si mientras tanto llegó un combo que lo usa.

### Migración del servidor (propuesta, sólo Docker)

- Ahora compara el cuerpo completo de la función (md5, sin retornos de carro) contra huellas conocidas: la copia de producción del 7/10 y Docker con la etapa 1.
- Además comprueba el tipo, el lenguaje, `SECURITY DEFINER`, el `search_path`, los demás atributos y los permisos, antes y después de cambiarla.
- Ante cualquier diferencia se detiene sin cambiar nada. La reversión hace lo mismo.
- `probar-migracion.cjs` la prueba en una base descartable. Seis variantes alteradas que conservan los conteos que miraba r1 son rechazadas por la migración y también por la reversión.

## 2. Resultados

| Prueba | REV124 (publicada) | r1 | r2 |
|---|---|---|---|
| `browser-editores-rev126.cjs` (22 casos nuevos, sin red) | 1/8 de los comparables | 1/8 | **22/22** |
| Codex `revision-126-editores.cjs` | 2/6 | 2/6 | 4/6 (ver nota) |
| Eliminaciones Docker, servidor original | 16/52 | — | 47/52 (las 5 que faltan son rechazos de venta del servidor) |
| Eliminaciones Docker, con la propuesta | — | — | **52/52** |
| Nuevos en Docker: campos distintos, deuda, servidor (r1 contra r2) | — | 1/11 | 11/11 con la propuesta |
| Aislamiento entre comercios Docker | — | — | 106/106 |
| Navegador (28 pruebas, incluidas las de Codex 124) | — | — | 28/28 |
| Suite | — | — | 1.269 pasan, 0 fallan, 6 omitidas (1.275) |
| Integridad | — | — | correcta, 50 archivos |
| Migración en base descartable | — | — | 24/24 |

**Nota sobre la prueba de Codex.** Sus modos de eliminación ponen `saldo:500` directo en el registro del cliente. La app recalcula `saldo` a partir de las ventas, los pagos y el saldo inicial (`saldoBase`), así que ese saldo vuelve a 0 antes del clic y la prueba no puede ver la deuda.

Con la deuda como saldo inicial (la misma prueba cambiando `{saldo:500}` por `{saldo:500,saldoBase:500}`), r2 bloquea los dos modos y r1 elimina en los dos. En Docker, con un fiado real que llega con la confirmación abierta, r2 no elimina y r1 sí. Sugiero usar esa variante.

**Probado en Docker con dos equipos de «Aislamiento Uno»:**

- **Datos distintos cambiados por cada equipo, con uno sin conexión:**
  - producto: nombre contra precio y costo;
  - cliente: nombre contra teléfono;
  - combo: pausa contra precio y componentes;
  - promoción: fecha contra porcentaje.

  Los dos cambios se conservan en el servidor, en los dos equipos y después de reiniciarlos.
- **Mismo caso con el editor abierto** (producto y cliente): también se conservan los dos.
- **El mismo dato cambiado con el editor abierto:** aparece el aviso con los dos valores y se guarda lo elegido.

**Servidor con la propuesta:**

| Caso | Resultado |
|---|---|
| Producto o componente eliminado | Se acepta una vez |
| La misma operación repetida | Devuelve `ok` sin duplicar |
| La misma venta con otra operación | La rechaza la clave única |
| Producto o componente inexistente, o de «Aislamiento Dos» | Se rechaza |

En el último caso, un producto se rechaza por la clave foránea `(comercio_id, producto_id)` y un componente con `PRODUCTO_INVALIDO`.

La función de Docker quedó como estaba (huella `b2afdc0e…`).

### Consultas a Supabase

Medidas con el mismo recorrido en REV124 y r2:

- Alta, edición y baja de productos, clientes y promociones: igual cantidad.
- Edición de un combo sin tocar sus componentes: de 8 a 6 consultas.
- Edición de algo ya eliminado: de 4 a 2 (combos, de 8 a 2), igual que en r1.
- La comprobación de deuda y la de los editores son locales y no consultan al servidor.

## 3. Lo que sigue igual

- Si los dos equipos cambian **el mismo dato** sin conexión y sin editor abierto, gana el último en llegar al servidor. No hay aviso porque ninguno de los dos estaba mirando el registro.
- La copia por usuario (`datos_kiosco`) sigue combinándose por registro completo. Ese camino está desactivado en los comercios de Docker y sólo lo cubren las pruebas unitarias.
- **Fiados de clientes eliminados.** Una venta fiada sin conexión a un cliente eliminado en el otro equipo sigue esperando en la cola con `CLIENTE_INVALIDO`. Si la eliminación llega al servidor después de la deuda, la deuda queda invisible en los dos equipos (verificado en Docker). Las reglas aceptadas están diseñadas en `eliminaciones-2026-12-20/DISENO-FIADOS-DE-CLIENTES-ELIMINADOS.md`. **No están programadas.**
- Los equipos con versiones anteriores pueden revivir registros hasta que se actualicen.

## 4. Orden de entrega cuando se apruebe

1. Migración del servidor, con su propia autorización.
2. La app.
3. Los fiados de clientes eliminados, como trabajo aparte.

## Verificación

- **Verificado en código:** sí.
- **Verificado localmente:** suite, navegador y Docker.
- **Verificado en el entorno público:** no corresponde, porque no se publicó.
