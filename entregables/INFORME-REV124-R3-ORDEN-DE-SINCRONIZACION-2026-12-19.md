# REV124 r3 y REV125 r3: orden de sincronización

Fecha: 19/12/2026. Responde a la revisión de Codex de r2 y completa el [informe r2](INFORME-REV124-R2-CIERRE-DE-SESION-2026-12-19.md).
Todo es local: no se publicó, no se tocó producción y no se empezó la etapa 3.

| Rama | Edición | Base |
|---|---|---|
| `claude/aislamiento-sesion` | `rev124-aislamiento-r3` | REV118 publicada (`0b0cba5`) |
| `claude/aislamiento-sobre-rev123` | `rev125-ganancia-aislamiento-r3` | REV123 r3 (`fe21797`) |

El cambio en `beta/index.html` es idéntico en las dos ramas, salvo la edición.

## Resultado

- **El precio definitivo es $250 en los dos equipos y en PostgreSQL**, también después de reiniciar.
- **El fallo era más grave que en la simulación.** Con r2 y PostgreSQL real, el equipo que había puesto $250 bajaba después el $100 del servidor. Los dos equipos quedaban en $100.
- **Ese desorden era propio de r2.** REV118 publicada termina en $250, porque nunca envía el cambio que falló.
- **Cerrar sesión durante una descarga larga mostraba una falla inexistente.** Era un error de r2. Quedó corregido.
- **Apareció otro problema que sí está en REV118 publicada:** un producto editado y después eliminado puede volver a aparecer. Alcanza con hacerlo sin conexión. Quedó corregido.

## 1. Escenario con dos equipos en Docker

Dos navegadores con sesión real del mismo comercio ficticio. Se leyó el valor guardado en PostgreSQL y el que muestra cada equipo.

| Escenario | REV118 | REV124 r2 | r3 |
|---|---|---|---|
| $80, $100 fallido, $250: servidor | $250 | **$100** | $250 |
| Precio en equipo uno y equipo dos | $250 y $250 | **$100 y $100** | $250 y $250 |
| Tres fallas seguidas y una edición correcta a $55 | $55 | $55 | $55 |
| Productos editados y eliminados que quedan eliminados | **5 de 6** | **1 de 6** | 6 de 6 |
| Stock esperado 16, con un ingreso y una venta sin guardar | **12 en el servidor** | 16 | 16 |
| Todo lo anterior después de reiniciar los dos equipos | Igual | Igual | Correcto |

El caso de tres fallas salió bien en r2 por el momento en que coincidieron las escrituras. En la prueba de navegador, la misma situación dejaba huecos en la cola.

De los seis productos, tres se editaron con falla de guardado y tres sin conexión. En REV118 el resultado depende de identificadores al azar, así que la cantidad cambia entre corridas.

## 2. Causa y corrección

**Orden después de una falla.** La operación fallida quedaba en memoria y la siguiente entraba sola en la base. El envío ordena bien lo que encuentra, pero no podía ver que faltaba una anterior.

`persistirCambiosIdb()` escribe ahora **en una misma transacción** el cambio nuevo y todo lo que había fallado antes, con sus operaciones. En la cola no puede haber una operación sin las anteriores, así que cualquier envío queda cubierto: inmediato, por reintento, por reconexión o manual. No hay demoras fijas, y la cola de escritura no se espera a sí misma.

- Si lo anterior sigue sin poder guardarse, lo nuevo tampoco entra solo: quedan los dos anotados.
- Cada operación conserva su identificador y entra una sola vez. Una ya confirmada no vuelve a quedar pendiente.
- Al recuperar se guarda el valor actual del registro, salvo que lo haya cambiado un guardado que todavía espera su turno. Así, una compra de factura que después falla y se deshace no deja su costo escrito.

**Editar y eliminar.** Las dos operaciones del mismo producto iban por flujos distintos y sin orden entre sí. Como la edición lleva `deleted_at` vacío, si llegaba última revivía el producto. `f3ProcesarOutbox()` ordena ahora por registro, sin importar si es alta, edición o borrado. Vale para productos, clientes, combos y promociones, y también para lo que ya estaba en la cola antes de actualizar.

**Descarga desde otro equipo.** Un cambio sin guardar no figuraba como pendiente, y una descarga lo pisaba en pantalla. Ahora cuenta como cambio propio pendiente.

**Cierre de sesión durante una descarga.** Al repetir el recorrido de Docker, r2 y r3 mostraban «No pudimos guardar los últimos cambios» sin que faltara guardar nada. La espera se rendía a las 50 vueltas, unos 30 milisegundos, si el historial se seguía descargando. Apareció porque el comercio de prueba ya tiene más datos; en uno real con historial sería habitual. Ahora se esperan los cambios propios, hasta 20 segundos. La descarga no se espera: se corta y retoma después desde donde quedó.

**Cierre de caja.** Se comprobó que no se adelante a una venta que espera reintento. Ya funcionaba y no se tocó.

## 3. Pruebas

| Prueba | REV124 r3 | REV125 r3 |
|---|---|---|
| Suite completa | 1.253: 1.247 bien, 0 fallas, 6 omitidas | 1.318: 1.306 bien, 0 fallas, 12 omitidas |
| Integridad | Correcta, 50 archivos | Correcta, 50 archivos |
| Docker, recorrido completo con dos comercios y dos equipos | 106 de 106 | 106 de 106 |
| Codex: `revision-124-orden`, con falla y control | Pasa | Pasa |
| Codex: cierre, guardado en curso y vuelta atrás | Pasan | Pasan |
| Codex: `revision-123`, `-r2`, `-r3` | No corresponde | Pasan |
| Orden de sincronización, en navegador | 12 de 12 | 12 de 12 |
| Cierre con guardado fallido y durante una descarga | 12 de 12 | 12 de 12 |
| Otras 18 de navegador: aislamiento, diagnóstico, actualización, caja, fiado, configuración, combos, compras y catálogo | Pasan | Pasan |

Las pruebas de Codex se corrieron sin modificarlas. Las nuevas fallaban antes del cambio: 9 de las 12 de navegador y 7 de las 11 comprobaciones nuevas de Docker.

**Pruebas nuevas:** `tests/browser-orden-sincronizacion.cjs`, los escenarios `orden` y `cierre_orden` de `tests/browser-aislamiento-comercios-docker.cjs` un caso en `tests/browser-cierre-sesion-guardado.cjs` y seis en la suite.

**Dónde se verificó:** en código y localmente, con PostgreSQL de Docker. **Nada se verificó en el entorno público.**

**No se repitió:** la medición de consultas a Supabase, las pruebas de Docker de la ganancia en el servidor que la suite omite, y el resto del barrido de navegador.

## 4. Límites y pendientes

1. **Lo que ya pasó no se repara.** Si en un comercio real revivió un producto eliminado, sigue así hasta que alguien lo elimine de nuevo.
2. **Dos equipos que editan el mismo producto** siguen con la regla anterior: gana lo último que llega al servidor. Por lectura del código, una edición hecha sin conexión puede revivir un producto que otro equipo eliminó mientras tanto. No se probó ni se cambió.
3. **Recargar o cerrar el navegador** con cambios sin guardar los pierde, después del aviso. Se pierden el dato y su operación juntos.
4. Siguen abiertos: dueño y empleado en la misma PC, la reparación de porcentajes dañados y la etapa 3.
5. Una vuelta atrás real necesita un número libre mayor que 125.

## Cómo repetirlas

```powershell
node tests/browser-orden-sincronizacion.cjs
```

Con Docker y la app servida localmente (`MC_ENTORNO` y `MC_WEB_PORT`), `tests/browser-aislamiento-comercios-docker.cjs` con `MC_SOLO=orden,cierre_orden`.
