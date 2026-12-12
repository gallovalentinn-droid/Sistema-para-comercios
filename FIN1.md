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

> Alcance: esta medición siempre usó un comercio **habilitado**. Sirve como antecedente de carga, no como evidencia de que el interruptor `habilitado` bloquee un comercio deshabilitado; eso lo cubren las pruebas y la mutación "ignorar `habilitado`".
>
> Deriva del laboratorio encontrada el 08/12: el Docker no tenía exactamente `8addfeb`. Las funciones estaban instaladas desde la versión con CRLF y `fin_private.autorizado` conservaba la mutación sin `and t.habilitado` de este control causal. Se reinstaló `8addfeb` y la huella quedó en `353cb77a… funciones=21`, igual a aplicar el archivo de `8addfeb` dentro de una transacción revertida. La prueba 1 aplica el núcleo correcto, así que los resultados de esta sección siguen valiendo.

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

## Medición a cadencia real — 08 al 10/12/2026 (`8addfeb`, solo Docker)

Herramienta: `tools/fin/medir-cadencia.cjs`. Datos sintéticos de `tools/fin/datos-medicion.cjs`.

**Carga:**
- 5 comercios con 30 días de actividad y recibos MP. El piloto tiene unas 8.700 ventas y 1.305 recibos.
- Registrar venta = venta + pago en una transacción confirmada. Hay dos flujos continuos:
  - unas 4,8 ventas por segundo en los otros 4 comercios;
  - una venta cada 15 s en el piloto.
- Los trabajos usan la cadencia del candidato: lote `*/5` y cotejo `2-59/5` con compuerta horaria.

**Diseño:**
- Las fases activas y pausadas se alternan bajo la misma carga. Cada ciclo de cotejo cae en una fase activa, y los trabajos se pausan entre S+31 y S+61 min.
- Se inyectan huecos reales de orden de commit en días viejos, fuera de la ventana MP:
  - tardío: confirmado después del cotejo;
  - previo: confirmado justo antes del cotejo.
- La huella SQL se verifica antes y después de cada corrida. La herramienta no arranca si no coincide con `8addfeb`.

**Corridas:**
- Dos corridas de 3 h 45 min con la carga idéntica y el orden invertido. Los p95 se comparan dentro de cada corrida antes de combinarlos.
  - A: `pausado-primero` (P A P A P A P);
  - B: `activo-primero` (A P A P A P A).
- Antecedentes: dos corridas de 6 h se cortaron (el equipo se suspendió el 08/12 y se apagó el 09/12). Sus tablas `unlogged` perdieron la latencia en la primera. Ahora las tablas de medición son normales y `--informe` rearma una corrida cortada.

### p95 general de Caja (criterio del plan: aumento ≤ 10 %)

| Corrida | Ventas activo / pausado | p95 activo | p95 pausado | Aumento | Pares de fases consecutivas |
|---|---|---|---|---|---|
| A (pausado primero) | 30.237 / 35.188 | 10,70 ms | 10,44 ms | **+2,5 %** | −5,0 %, +21,3 %, +100,9 % |
| B (activo primero) | 39.148 / 26.126 | 9,60 ms | 11,47 ms | **−16,3 %** | −8,9 %, −17,0 %, −2,9 % |
| Combinado | 69.385 / 61.314 | 10,16 ms | 10,89 ms | **−6,7 %** | — |
| Parcial del 09/12 (antecedente) | 14.579 / 17.391 | 11,97 ms | 11,98 ms | −0,1 % | +1,8 %, −2,8 % |

**Decisión:** las dos corridas quedan por debajo del 10 % y el combinado también. Con la cadencia propuesta no se confirma impacto en el p95 general de Caja, así que **no se justifica pasar al cotejo por tramos de 5 días**.

Lectura del ruido:
- Los pares individuales no son confiables. En Docker sobre Windows la latencia alterna, por períodos de varios minutos, entre dos regímenes:
  - rápido: cerca del 1 % de las ventas tarda más de 5 ms;
  - lento: entre el 25 % y el 60 % tarda más de 5 ms.
- El p95 de una fase de 30 min depende de cuánto tiempo pasó en el régimen lento (fases pausadas con 4,9 a 12,2 ms).
- No se ve una relación consistente entre el régimen lento y los trabajos (minutos con 15 % o más de ventas sobre 5 ms):
  - corrida A: 49 de 104 minutos activos (47 %) y 46 de 121 pausados (38 %);
  - corrida B: 44 de 135 activos (33 %) y 55 de 90 pausados (61 %).
- La causa del régimen lento no quedó identificada. Muestreo cada 15 s, solo en B:
  - no hubo autovacuum en ninguna muestra;
  - los checkpoints (cada 5 min) aparecen igual en minutos lentos y rápidos (20 contra 17);
  - la CPU del equipo promedió 6,9 % en los minutos lentos y 6,6 % en los rápidos.
- También el p50 cambia de signo entre corridas (+9 % en A, −8 % en B), compatible con deriva del entorno.
- Con este ruido, el resultado alcanza para mantener el cotejo completo como candidato, pero no para fijar el impacto con precisión ni para trasladarlo a producción.

### Ventas que coincidieron con un pulso (muestras chicas: sin conclusiones de p99)

**Con un cotejo:** 76 ventas en 7 cotejos de 1,9 a 2,5 s.
- A: 32 ventas, de 1,3 a 4,1 ms.
- B: 44 ventas:
  - 42 de 1,3 a 5,8 ms;
  - 2 de 32,6 y 51,7 ms, durante el primer cotejo (que repara el día de hoy tras `cargar_historia`) y en un minuto de régimen lento.

**Con una tanda de lote:** 53 ventas, contra unos 69.000 registros activos.
- A: 23 ventas, p50 6,8 ms y máximo 195 ms.
- B: 30 ventas, p50 13,0 ms y máximo 228 ms.
- La tanda dura unos 170 ms y FIN1 no toma locks sobre las tablas de Caja. Parece competencia por CPU o disco en el contenedor. Afecta a cerca del 0,08 % de las ventas y no mueve el p95 general.

### Huecos y atraso

| Corrida | Tardío (confirmado tras el cotejo) | Previo (confirmado antes del cotejo) |
|---|---|---|
| A | 57 y 57 min; el tercero quedó para el cierre (la corrida terminó antes del cotejo siguiente) | 2 y 2 min |
| B | 57, 57 y 57 min | 2, 2 y 2 min |
| 08/12 (cortada) | 57 y 57 min | 2 y 2 min |

- **Máximo observado: 57 min**, con los pulsos corriendo. Depende de dónde se inyectaron los huecos (confirmados unos 8 min después de un cotejo); no es una cota.
- **Espera nominal que permite la cadencia: unos 65 min**, para un hueco confirmado justo después de que un cotejo leyó ese día. La compuerta cuenta una hora desde el final del cotejo anterior y el turno siguiente cae 5 min más tarde.
  - A esa espera se puede sumar el tiempo de ejecución del cotejo (unos 2 s en esta medición) y los reintentos: cada pulso que falla, vence o devuelve `ocupado` agrega al menos otro turno de 5 min.
  - Con los trabajos pausados o el equipo apagado no hay cota.
- Los valores de 272 y 742 min de las corridas cortadas cubren los lapsos sin pulsos (equipo suspendido o apagado) y no se cuentan.
- Atraso de la tanda: p50 de unos 142 s y máximo de 300 s en las dos corridas (antes de la siguiente ranura de 5 min).
- Cada cotejo repara además el día de hoy si la tanda todavía no alcanzó las ventas recientes. Es esperable y queda en la bitácora.
- **Cierre de cada corrida:** 0 diferencias contra la referencia independiente y 0 duplicados. En A, el cotejo de cierre reparó antes el hueco que había quedado pendiente (03/12); en B no hubo nada que reparar.

### Cambio de día operativo

No cayó dentro de las corridas A y B (02:09 a 09:38). Evidencia:
- **Con carga, corrida del 07–08/12:**
  - el cotejo de las 23:02 cubrió del 08/11 al 07/12, y el de las 00:07 movió la ventana al 09/11–08/12;
  - la tanda de las 00:05 procesó 278 filas de 3 días;
  - al cierre: 0 diferencias contra la referencia, 0 días distintos en el cotejo y 0 duplicados;
  - la latencia de Caja de esa corrida se perdió por la tabla `unlogged`.
- **Sin carga, 09–10/12:** el cotejo de las 23:52 cubrió del 10/11 al 09/12 y el de las 00:57 del 11/11 al 10/12.
- No se midió la latencia de Caja durante el cruce. Si hace falta, se puede medir aparte con una corrida corta alrededor de medianoche.

### Variante por tramos de 5 días (fuera del candidato, guardada como parche)

El candidato es el cotejo completo: `FIN1-RESUMEN-PROYECCION.sql` y `tools/fin/cron-candidato.sql` son idénticos a los de `8addfeb`.

La variante está en `tools/fin/parches/fin1-cotejo-tramos-8addfeb.patch`, con su SQL, las opciones del laboratorio y sus pruebas:
- **Base:** `8addfeb91af05a898ac0db148b481bb998416f17`.
- **Aplicar:** `git apply tools/fin/parches/fin1-cotejo-tramos-8addfeb.patch`. También aplica sobre esta rama, que suma las herramientas de medición y la corrección de la prueba de pausa.
- `medir-cadencia.cjs --variante tramos` no arranca si el parche no está aplicado e instalado.
- Sobre `8addfeb` sin más, la prueba de pausa conserva la carrera que la rama corrige y puede fallar de forma intermitente.

Diseño:
- `cotejo_periodico(comercio, 30, tramo)` reparte la cobertura de 30 días en pulsos, del tramo más nuevo al más viejo.
- El avance se guarda en la misma transacción que la reparación. Ante un fallo, un timeout o una pausa, el pulso siguiente retoma el tramo pendiente.

Validación en Docker:
- `supabase/tests/fin/cron.sql` y `tests/fin-cron-sql.test.cjs` con pg_cron real: fallo, pausa y retoma, e igualdad al centavo con la pasada completa;
- 7 mutaciones detectadas;
- suite 834/834 antes de separarla;
- ya como parche aplicado a `8addfeb` (10/12): 17/17 pruebas FIN. Después Docker volvió a `8addfeb`, con la huella `353cb77a…` verificada.

No se midió a cadencia real porque el impacto de la pasada completa no lo justificó.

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
- 07/12, después de integrar `main` y agregar el disparador pg_cron: **832/832**, sin omisiones. `tools/verificar-integridad.cjs` da "Integridad correcta: 50 archivos" y los dos trabajos quedan desactivados;
- 10/12, con las herramientas de medición y la corrección de la prueba de pausa, sin la variante por tramos: **832/832**, sin omisiones, e integridad correcta.

### Verificado en el entorno público

Nada: no corresponde en esta etapa.

## Pendiente antes de producción (cada paso con autorización)

1. Disparador elegido para ensayar: pg_cron directo, con la sección 1 del plan hecha en Docker. Falta lo siguiente:
   - ~~acotar el costo del cotejo de 30 días~~: a la cadencia real (10/12) el p95 general de Caja quedó en +2,5 % y −16,3 % según el orden de las fases (−6,7 % combinado), dentro del 10 %. No hace falta repartirlo en tramos;
   - el preflight de producción en solo lectura (sección 2), con autorización aparte.

   `cron-candidato.sql` sigue fijo en la base sintética.
2. Resolver la marca de `mp_private.receipts`.
3. Validar con el dueño la clasificación de egresos y la lista de motivos libres.
4. Crear los índices con `CONCURRENTLY` y medir sobre producción en solo lectura.
5. Correr el modo comparación sobre el piloto: `cargar_historia` + `comparar_referencia` contra la conciliación de la etapa 0, sin mostrar cifras al comercio.
