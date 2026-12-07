# FIN1 — Proyección del resumen financiero (etapa 1, modo comparación)

Fecha: 03/12/2026. Rama `claude/fintech-proyeccion`. **No aplicado a producción, no publicado, sin cambios en la beta.**
Ningún número se muestra al comercio.

## Qué es

- `FIN1-RESUMEN-PROYECCION.sql` es el **paquete de comparación**: esquema `fin_private` sin ninguna RPC pública, con:
  - contribuciones por día con clave `(comercio, fuente, id_origen, componente)`;
  - un agregado diario;
  - cursores keyset por fuente;
  - un cotejo acotado;
  - una referencia independiente para el modo comparación;
  - pulsos programados.
- `FIN1-RPC-RESUMEN.sql` (etapa 2, no se instala en comparación): dos RPC exclusivas del dueño, `fin_resumen_v1` (máximo 92 días) y `fin_detalle_v1` (paginado). La fixture `supabase/tests/fin/resumen.sql` carga ambos archivos para probar el acceso.
- No agrega triggers a las tablas de la caja. El cálculo corre por lotes (`procesar_lote`) y nunca está en el camino de una venta.
- Los importes son `numeric` exacto al centavo. Las cantidades quedan en decimal (venta por peso).
- El diccionario de métricas `fin-dic-v1` es el de la etapa 0, en `entregables/fintech-etapa0-2026-12-03/`.

## Cotejo periódico en laboratorio — 07/12/2026

`fin_private.cotejo_periodico(comercio, ventana)` revisa por defecto 30 días operativos, incluido el actual. Admite de 1 a 92 días y respeta el inicio de la historia cargada. Compara contribuciones y agregados con las fuentes y recalcula los días que difieren. Una transacción que confirma después de que el cursor pasó su marca se recupera tras un cotejo exitoso si su día efectivo sigue en la ventana. Para una corrección anterior a la ventana, se conserva el cotejo manual por rango explícito.

Cada comercio tiene su propia marca de último éxito. Se comparte el bloqueo de `procesar_lote` y `cargar_historia`. Si el comercio está ocupado, el disparador puede reintentar en el siguiente pulso. Los días reparados y la marca se confirman juntos. Si falla la reparación, la próxima llamada puede reintentar. Los cursores incrementales y el corte publicado por el lote conservan su significado.

El disparador de laboratorio `tools/fin/cotejo-local.cjs` está limitado al contenedor `supabase_db_micomercio-prueba-local` y a la base `fin_resumen_test_20261203`. Requiere una instalación autorizada del candidato en esa base y el UUID de un comercio sintético con proyección inicializada. Con el candidato disponible, se inicia en primer plano mediante `node tools/fin/cotejo-local.cjs <uuid-comercio-sintético>` y se detiene con Ctrl+C. Pulsa al iniciar y un minuto después de cada respuesta. La base limita el trabajo efectivo a una vez por hora después del último éxito. Para un solo pulso de 30 días se puede pasar `30 --una-vez` después del UUID.

La regresión mantiene abierta la primera transacción mientras confirma una segunda y procesa el lote. Comprueba que el cursor saltó la primera, que el cotejo recupera el ticket y el importe exacto, y que la referencia independiente queda sin diferencias. Las pruebas cubren además un lote activo, aislamiento entre comercios, permisos, límites de ventana y cobertura, repetición dentro y fuera de la hora y fallo al reparar el segundo día. El candidato se ejercita bajo `ROLLBACK` en el laboratorio.

Controles causales del cotejo periódico, 07/12: 5 mutaciones y las 5 hacen fallar la fixture:

- quitar la cadencia de una hora;
- ignorar el inicio de la historia;
- ampliar la ventana máxima;
- no exigir la historia inicializada;
- no reparar.

El caso "sin historia" usa un comercio real sin proyección, no un UUID inexistente. Con un UUID inexistente la mutación solo se detectaba por accidente.

Verificación local del 07/12/2026. **757/757 pruebas Node**, sin omisiones, con `FIN_SQL_TEST`, `MP_SQL_TEST` y `PESO_SQL_TEST`. El verificador del manifiesto detectó un hash preexistente distinto en `supabase/migrations/20261124134951_presentaciones_mismo_peso.sql`. El archivo coincide byte por byte con `HEAD`. Sin instalación persistente del candidato ni verificación pública en esta etapa.

## Disparador pg_cron en laboratorio — 07/12/2026 (sección 1 del plan del disparador)

Plan: `docs/superpowers/plans/2026-12-07-fin1-disparador-produccion.md`. Todo en Docker: sin producción, sin push.

**Integración con `main`:** merge local de `origin/main` (merge `9ab341e`). No hubo conflictos. Los 9 commits de `main` no tocan SQL ni migraciones, así que el contrato de las fuentes no cambió. `tools/verificar-integridad.cjs` da "Integridad correcta: 50 archivos": `main` ya traía corregido el hash de la migración de presentaciones (`8778aad5…`).

**Instalación en la base sintética:**
- Se instaló el paquete de comparación en `fin_resumen_test_20261203` de forma persistente.
- Se quitaron de esa base las RPC públicas que habían quedado del 03/12.
- `pg_cron` 1.6.4 se activó en la base `postgres` del contenedor.

**Piezas nuevas:**
- **Autorización:** `fin_private.trabajo_comercio` admite **un único comercio**. La fila autoriza el comercio y funciona también como pausa interna (`habilitado`).
- **`fin_private.pulso_lote(comercio, 500)`:** intenta el mismo bloqueo por comercio con `pg_try_advisory_xact_lock`. Devuelve uno de estos estados: `ocupado` (sin esperar), `no_autorizado`, `sin_cobertura` (sin historia cargada), `pendiente` o `al_dia`.
- **`fin_private.pulso_cotejo(comercio, 30)`:** envuelve `cotejo_periodico` con la misma autorización.
- **Bitácora:** cada pulso confirmado queda en `fin_private.pulsos`. Un pulso que falla o vence se revierte y no deja fila; su error queda en `cron.job_run_details`.
- **`tools/fin/cron-candidato.sql`:** registra `fin1-piloto-lote` (`*/5 * * * *`) y `fin1-piloto-cotejo` (`2-59/5 * * * *`) desde `postgres` con `cron.schedule_in_database(..., 'fin_resumen_test_20261203')`.
  - Cada comando fija `set statement_timeout = '240s'`. Comprobé que ese límite corta una tanda que sí consiguió el bloqueo.
  - Volver a registrarlos actualiza los mismos dos trabajos y no los duplica.
  - En Supabase el rol `postgres` no es superusuario, así que el trabajo queda a nombre del rol que lo registra. Pasar `'postgres'` como usuario explícito falla con `must be superuser`.
- **`tools/fin/cron-laboratorio.cjs`:** `registrar <uuid> [--activo]`, `pausar`, `reanudar`, `estado`, `quitar`. Solo registra un comercio sintético ya inicializado.

**Hallazgo sobre la pausa:**
- Desactivar un trabajo con `cron.alter_job(active := false)` mientras corre hace que `cron.job_run_details` marque esa ejecución como `failed: job canceled`.
- **Pero el proceso en la base sigue y confirma la tanda completa:** el pulso quedó `al_dia` después de la "cancelación".
- El estado de pg_cron no sirve para saber si algo sigue en curso. `cron-laboratorio.cjs` lo mide en `pg_stat_activity` de la base sintética.
- Las transacciones siguen siendo atómicas: una tanda termina entera o no deja nada.

**Pruebas (verificado localmente):**
- `supabase/tests/fin/cron.sql`, el paquete sin RPC públicas, comprueba:
  - no hay funciones `fin_*` en `public`;
  - ninguna función de `fin_private` es ejecutable, ni ninguna tabla legible, por `authenticated` o `anon`;
  - todas las tablas tienen RLS;
  - un dueño autenticado y `anon` son rechazados al leer `diario`, `pulsos` y `trabajo_comercio`, al ejecutar `pulso_lote`, `pulso_cotejo` y `procesar_lote`, y al llamar `fin_resumen_v1` y `fin_detalle_v1`;
  - además: un solo comercio autorizado, tanda llena que sigue en el pulso siguiente, fallo sin progreso parcial y sin bitácora, pausa interna, cotejo programado y segundo comercio intacto.
- `tests/fin-cron-sql.test.cjs`, con pg_cron real (cadencia de 2 y 3 segundos) y transacciones confirmadas:
  - registrar dos veces deja dos trabajos inactivos en la base sintética;
  - ambos trabajos corren en `fin_resumen_test_20261203` sin fallas;
  - hueco real por orden de commit: la tanda lo salta y el cotejo programado lo repara al centavo ($1.500,15);
  - con una carga histórica en curso, ambos pulsos devuelven `ocupado` en menos de 0,5 s;
  - un `statement_timeout` de 1 s falla sin progreso parcial y el pulso siguiente recupera;
  - pausa con una tanda en curso: no se inicia ninguna ejecución nueva, la que estaba en curso termina entera y la reanudación no duplica;
  - un segundo comercio queda intacto.
- **Controles causales de los pulsos.** Hicieron fallar la fixture estas 5 mutaciones:
  - ignorar la autorización;
  - ignorar `habilitado`;
  - quitar la exigencia de historia;
  - no informar `pendiente`;
  - abrir permisos a `authenticated`.

  La mutación de la restricción `unico` no se pudo probar así: la tabla ya existe y `create table if not exists` no la recrea.

**Medición** (`tools/fin/medir-cron.cjs`; Docker local, orden de magnitud):

Volumen: 5 comercios, 30 días con actividad que terminan hoy y 40.325 ventas. El piloto tiene 8.065 ventas, 1.344 recibos MP (129 en los últimos 3 días) y 235 ventas de hoy.

| Medición | Resultado |
|---|---|
| `cargar_historia` 30 días | 1,85 s |
| Pulso de lote sin cambios (ventana MP con recibos) | p50 195 ms |
| Pulso de lote con 30 ventas nuevas | p50 181 ms, máx. 277 ms |
| Atraso de 1.200 ventas, tandas de 500 por fuente | 3 pulsos: 224, 238 y 299 ms |
| Pulso de cotejo, 30 días efectivos | 2,1–2,35 s |
| Pulso de cotejo que repara un día alterado | 2,29 s; repara exactamente ese día |
| Pulso de cotejo vigente (menos de una hora) | 2,8 ms |
| Referencia independiente, 30 días | 0 diferencias; 0 duplicados |

Latencia de registrar una venta (venta + pago, una transacción confirmada; 400 muestras por condición):

| Condición | p50 | p95 | p99 |
|---|---|---|---|
| Pausado (antes) | 1,70 ms | 2,83 ms | 6,7 ms |
| Activo, estrés: lote cada 2 s, cotejo de 30 días cada 3 s | 1,76 ms | **5,83 ms** | **75 ms** |
| Pausado (después) | 1,59 ms | 2,43 ms | 3,3 ms |

Lectura:
- **Con estrés, la latencia de Caja se resiente.** La cadencia de estrés es unas 100 veces la propuesta, y el p95 se duplica mientras corre un cotejo de 30 días: compite por CPU en el contenedor local. Esto no cumple el objetivo del plan de "+10 % p95" con la cadencia de estrés.
- **Con la cadencia propuesta, la exposición es chica.** Un lote de unos 0,2 s cada 5 minutos y un cotejo de unos 2,3 s por hora ocupan cerca del 0,1 % del tiempo. Esa condición no se midió en esta corrida: requiere una ventana larga.
- **Antes de activar en el piloto, conviene acotar el costo del cotejo.** Opciones: una ventana menor por pulso, un cotejo repartido en tramos o ejecutarlo fuera del horario de venta.
- **La ventana MP ya pesa.** Con recibos en los últimos 3 días, el lote sin cambios pasó de unos 90–115 ms a unos 195 ms. La marca del servidor en `mp_private.receipts` sigue pendiente.
- **Durante la corrida con estrés**, 2 pulsos de lote dieron `ocupado` (1,6 ms) por coincidir con el cotejo. La única falla de pg_cron fue el `job canceled` de la pausa final.

**Estado final del laboratorio:**
- Los trabajos `fin1-piloto-lote` (`*/5 * * * *`) y `fin1-piloto-cotejo` (`2-59/5 * * * *`) quedan registrados en `postgres`, con base `fin_resumen_test_20261203` y **desactivados**.
- Los datos de prueba se borraron, así que no queda ningún comercio autorizado. Para volver a usarlos: `node tools/fin/cron-laboratorio.cjs registrar <uuid-inicializado>`.

## Verificación

### Verificado localmente (Docker, base sintética `fin_resumen_test_20261203`)

Ver `supabase/tests/fin/resumen.sql` y `tests/fin-resumen-sql.test.cjs`, con `FIN_SQL_TEST=true`.

| Escenario del plan | Resultado |
|---|---|
| Pago mixto + fiado | Cobrado por medio y fiado nuevo separados |
| Pago de fiado al día siguiente | Cuenta en el día del cobro, no en el de la venta; el fiado pendiente al corte se fecha por el crédito |
| Anulación y compensación en otro turno | La venta anulada sale de vendido y cobrado; la compensación no es flujo operativo |
| QR registrado y verificado | `verificado_mp` solo si coinciden la venta (por `legacy_id`) y el importe al centavo |
| Ingreso MP sin venta | `mp_a_revisar` (`sin_venta`), nunca como venta |
| Recepción offline fuera del día | Cuenta en su `business_date` y se informa como venta tardía |
| Reintento concurrente | Dos lotes simultáneos se serializan con un advisory lock por comercio; no hay duplicados y coinciden con la referencia (transacciones reales confirmadas) |
| Corte a mitad de lote | Si el lote falla no se escribe nada y el reintento da el mismo resultado |
| Venta migrada sin turno | Se cuenta igual. En V4 no hay venta sin `caja_sesion_id`, así que se modela con `session_segment_id` nulo |
| Costo faltante | El margen se declara `no_disponible` y no se estima |
| Dos comercios | El mismo `legacy_id` en A y B no se cruza; los recibos MP se filtran por comercio |
| Usuario revocado | Acceso denegado, igual que para un empleado, otro dueño, sin sesión o `anon`. `authenticated` no lee `fin_private` |

Otros resultados:

- **Idempotencia:** reconstruir desde cero en lotes de 2 da la misma huella (md5 de contribuciones + diario).
- **Controles causales:** se aplicaron 8 mutaciones de FIN1 y cada una hizo fallar la fixture. Las mutaciones:
  - ignorar anulaciones;
  - desactivar el retiro;
  - invertir la reversión de egresos;
  - no comparar el importe de MP;
  - no filtrar recibos por comercio;
  - aceptar cualquier rol;
  - aceptar miembros revocados;
  - no fechar las aplicaciones de fiado.

  Una de ellas quedó fija en la prueba de Node.
- **Hueco por orden de commit (real, no simulado):** una transacción lenta toma su marca antes que otra que confirma primero.
  - El lote pierde esa venta: es la limitación conocida de los cursores keyset.
  - `cotejar(..., reparar => true)` la detecta y la repara, y después la referencia coincide.
  - El disparador de laboratorio llama al cotejo privado con la ventana operativa descrita arriba.

### Medición de carga (local, `tools/fin/medir-carga.cjs`)

Volumen:

- 5 comercios × 8.370 ventas en 31 días, 41.850 ventas en total.
- El comercio medido es del tamaño del piloto: 270 ventas por día, 1.395 recibos MP y 5 egresos por día.

Son tiempos en Docker local y varían entre corridas. Sirven como orden de magnitud.

| Medición | Índices actuales V4 | Con índices candidatos |
|---|---|---|
| `cargar_historia` 31 días | 1,5–2,0 s | 1,6–1,9 s |
| Lote sin cambios | ~115 ms | ~86 ms |
| Lote con 30 ventas nuevas | ~140–160 ms | ~140–180 ms |
| `fin_resumen_v1` 30 días | ~10 ms | ~9 ms |
| `cotejar` 3 días | 0,2–0,3 s | ~0,2 s |
| Referencia independiente 31 días | ~0,47 s, 0 diferencias | ~0,44 s, 0 diferencias |

Lectura:

- El costo fijo de cada lote es la ventana MP: se recalculan 3 días porque `mp_private.receipts` no tiene marca del servidor.
  - En la medición esa ventana estaba vacía.
  - Con ventas del día dentro de la ventana, el costo se parece al de `cotejar` 3 días: unos 0,2–0,3 s por lote.
  - **Propuesta:** agregar `created_at` a `mp_private.receipts`, o recalcular solo los días de recibos nuevos.
- Sin índices, el keyset de `venta_pagos` es un seq scan de toda la tabla, de todos los comercios. Hoy son unos 5 ms y crece con la base.
- Índices candidatos, a confirmar contra producción antes de crearlos (`CREATE INDEX CONCURRENTLY`, fuera de transacción):
  - `(comercio_id, received_at_server, id)` en `ventas`, `pagos_fiado` y `egresos`;
  - `(comercio_id, created_at, id)` en `venta_pagos`, `venta_anulaciones` y `egreso_reversiones`;
  - `(comercio_id, business_date)` en `pagos_fiado` y `egresos`.
- **Impacto en la caja:**
  - Una tanda de 50 ventas tardó unos 15 ms sola y unos 18 ms mientras corría una carga histórica completa en paralelo.
  - FIN1 no tiene triggers sobre tablas de negocio (0 en total).
  - El lock es advisory, con clave propia, y nunca toma locks sobre las tablas de la caja.

### Suite completa

`node --test --test-concurrency=1 tests/*.test.cjs` con `FIN_SQL_TEST`, `MP_SQL_TEST` y `PESO_SQL_TEST`:

- 03/12: 756 pruebas, 0 fallas (las 3 de peso se corrieron aparte);
- 07/12, con el cotejo periódico: 757/757, sin omisiones;
- 07/12, después de integrar `main` y agregar el disparador pg_cron: **832/832**, sin omisiones. `tools/verificar-integridad.cjs` da "Integridad correcta: 50 archivos" y los dos trabajos quedan desactivados.

### Verificado en el entorno público

Nada: no corresponde en esta etapa.

## Pendiente antes de producción (cada paso con autorización)

1. Disparador elegido para ensayar: pg_cron directo, con la sección 1 del plan hecha en Docker. Falta lo siguiente:
   - acotar el costo del cotejo de 30 días, que tarda unos 2,3 s y bajo estrés duplica el p95 de Caja;
   - el preflight de producción en solo lectura (sección 2).

   `cron-candidato.sql` sigue fijo en la base sintética.
2. Resolver la marca de `mp_private.receipts`.
3. Validar con el dueño la clasificación de egresos y la lista de motivos libres.
4. Crear los índices con `CONCURRENTLY` y medir sobre producción en solo lectura.
5. Correr el modo comparación sobre el piloto: `cargar_historia` + `comparar_referencia` contra la conciliación de la etapa 0, sin mostrar cifras al comercio.
