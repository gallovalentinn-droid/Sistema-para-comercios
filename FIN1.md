# FIN1 — Proyección del resumen financiero (etapa 1, modo comparación)

Fecha: 03/12/2026. Rama `claude/fintech-proyeccion`. **No aplicado a producción, no publicado, sin cambios en la beta.**
Ningún número se muestra al comercio: las RPC existen solo en la base sintética de Docker.

## Qué es

- `FIN1-RESUMEN-PROYECCION.sql`: esquema `fin_private` con:
  - contribuciones por día con clave `(comercio, fuente, id_origen, componente)`;
  - un agregado diario;
  - cursores keyset por fuente;
  - un cotejo acotado;
  - una referencia independiente para el modo comparación.
- Dos RPC exclusivas del dueño: `fin_resumen_v1` (máximo 92 días) y `fin_detalle_v1` (paginado).
- No agrega triggers a las tablas de la caja. El cálculo corre por lotes (`procesar_lote`) y nunca está en el camino de una venta.
- Los importes son `numeric` exacto al centavo. Las cantidades quedan en decimal (venta por peso).
- El diccionario de métricas `fin-dic-v1` es el de la etapa 0, en `entregables/fintech-etapa0-2026-12-03/`.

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
  - **Consecuencia para producción:** el mecanismo tiene que incluir un cotejo periódico de los últimos días, o un margen de seguridad en el cursor.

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

`node --test --test-concurrency=1 tests/*.test.cjs` con `FIN_SQL_TEST`, `MP_SQL_TEST` y `PESO_SQL_TEST`: 756 pruebas, 0 fallas. Las 3 de peso se corrieron aparte con su compuerta.

### Verificado en el entorno público

Nada: no corresponde en esta etapa.

## Pendiente antes de producción (cada paso con autorización)

1. Elegir el mecanismo que dispara los lotes: cron en la base, Edge Function programada o al abrir el resumen. Debe incluir el cotejo periódico.
2. Resolver la marca de `mp_private.receipts`.
3. Validar con el dueño la clasificación de egresos y la lista de motivos libres.
4. Crear los índices con `CONCURRENTLY` y medir sobre producción en solo lectura.
5. Correr el modo comparación sobre el piloto: `cargar_historia` + `comparar_referencia` contra la conciliación de la etapa 0, sin mostrar cifras al comercio.
