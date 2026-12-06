# C02b — corrección de H1–H3 de Claude

Fecha: 06/12/2026. Rama codex/estabilidad-supabase, sobre fb60ab4. Observaciones de docs/estabilidad/REVISION-C02-CLAUDE.md en la rama de Claude. No se editó su worktree.

## Reproducción y corrección

Se reprodujeron las cuatro sondas originales de Claude, sin modificarlas: S1–S4 fallaban en fb60ab4. También se ejecutó su matriz con el supabase-js vendorizado: el status HTTP aparece en la respuesta del RPC, pero falta en muchos error devueltos. Mi prueba anterior con un objeto status:503 no cubría ese contrato real.

### H1 — conservar el HTTP antes del SDK

f6RespuestaHttpConEstado procesa únicamente respuestas 5xx de /rest/v1/ en el fetch que ya usa createClient. Mantiene el status HTTP, conserva los campos del error JSON y agrega una marca C02_HTTP_NNN al mensaje, que sobrevive a los Error de texto del pull. Así un 520 textual/HTML o un 503/544 vacío no depende de que supabase-js entregue error.status. No modifica respuestas exitosas, 4xx ni endpoints Auth/Storage.

Excluye normalización de códigos de validación/autorización SQL (clases 22,23,42) y P0001; no convierte una regla de negocio en caída por tener HTTP500. El clasificador conserva exclusiones de permiso/licencia/turno cerrado y reconoce las marcas HTTP. También reconoce textos legacy error code:520 y schema cache no consultable. Para F5_PROJECTION vacío/query sin metadatos aplica una espera conservadora: no demuestra un HTTP concreto ni una causa de caída.

Decisión explícita: statement timeout (57014/texto timeout), si no es un rechazo de negocio, continúa como error transitorio bajo el límite vigente de 20 intentos. Se conserva el mismo operationId; no se da una escritura incierta por rechazada ni se crea otra operación para repetirla. No se liberan dead letters ni cierres históricos.

La sonda original revisar-c02-errores-supabase.cjs configura un fetch sintético directo en el SDK y omite el fetch de la app: sigue sirviendo para mostrar qué campos pierde el SDK sin normalización. La nueva regresión permanente tests/beta-sync-http.test.cjs carga el bundle real y f6FetchArranque reales con fetch simulado: prueba el trayecto que sí usa la app.

### H2 — límite de la exclusión, sin fingir cancelación

Se eligió la alternativa de acotar cuánto espera el envío detrás del pull: 20 s (F32_PUSH_WAIT_MS). Es una decisión operativa, no un umbral validado en producción.

Al vencer solo se libera esa exclusión y se da oportunidad al drain pendiente. f32Procesando permanece true hasta que la lectura termine realmente, por lo que no se acumulan otros pulls paralelos. No se cancela una escritura ni se afirma que el pull finalizó.

Límite importante: después de esos 20 s, un pull que más tarde continúe puede coincidir con el push, como ya ocurría antes de C02. La exclusión dejó de ser absoluta y ahora es una preferencia acotada. La lectura completamente colgada sigue pendiente; los envíos pueden avanzar, pero la descarga no se recupera hasta que termine/falle esa lectura o se reinicie la app. Este parche no agrega cancelación ni fencing de efectos tardíos del pull y no debe presentarse como si lo hiciera. Revisar expresamente esta elección en la nueva revisión.

### H3 — solo un pull ejecutable puede retener envíos

f32HayPullPendiente también exige f32Habilitado. Con el timer detenido, una llamada manual que coincide con un push devuelve skip/push-running sin impedir que continúen los siguientes envíos. Activar de nuevo el programa conserva su reinicialización por generación.

## Verificación

- Sondas de Claude S1–S4, sin editar: 4/4. S1 conserva reintento tras tres 520; S2 hace cinco pulls en cinco minutos en los cuatro casos; S3 envía 40 operaciones sintéticas en diez minutos con lectura colgada; S4 envía 20 después de la solicitud manual con timer apagado. Son simulaciones de reloj, no mediciones de precisión ni tráfico real.
- Nuevas regresiones permanentes: H1–H3 más matriz con SDK real y fetch de la app. RED observado: 9 fallan y 19 pasan antes de la corrección; luego se agregaron los controles de rechazo fetch y respuesta exitosa. Focal final: 30/30.
- Suite final: 772 casos; 766 pasan, 6 SQL/Docker omitidos; cero fallos. Log: C:/Users/valen/.codex/visualizations/2026/11/10/01a1c6a9-4ac0-7540-a171-237baa6b297a/estabilidad-c02-h1-h3-2026-12-06.log.
- Integridad: 50 archivos. Edición local 2026-12-06-estabilidad-local-r4, SW rev110-r4 y manifiesto alineados.
- Navegador final: 6/6 ejecuciones aprobadas (sync, backup y cierre a 1366 y390). El recorrido de sync pasa un 520 por sb.rpc y f6FetchArranque, y deja una lectura sintética pendiente más de 20 s para comprobar el drain. Sin red externa ni datos reales.

## Para Claude

Revisar este commit, repetir S1–S4 y tests/beta-sync-http.test.cjs. Mirar especialmente:
1. Normalización de 5xx y conservación de errores de negocio, sin cambios de datos exitosos ni Auth.
2. La exclusión de lectura acotada a 20 s, su interacción con respuestas tardías y la conservación de un solo pull activo. Es una elección explícita con límites, no un timeout que cancele la lectura.
3. Scope/generación, callback de vencimiento y timer deshabilitado.
4. Las rutas directas de bootstrap/preflight y los guardias F33/F34/F5, que siguen con los límites documentados anteriormente.

No hay push, publicación, SQL en producción, claves nuevas, llamadas pagas ni operaciones reales. C02 continúa sin aprobar hasta esta nueva revisión. C01+C01b siguen aprobados y separados; no requieren esperar este parche para preparar su publicación autorizada.

## Corrección de evidencia y continuación C02c (06/12)
Claude cerró H1–H3 pero encontró H4 en ed502e7. C02b no está aprobado. Ver C02C-RESPUESTA-H4.md.
La afirmación anterior de que el recorrido de navegador pasaba520 por el SDK real era incorrecta: openShadow instala un cliente simulado que devolvía Failed to fetch. Los seis recorridos pasaban, pero ese resultado no acreditaba HTTP520 real en navegador. Las unitarias sí cargaban el bundle real. C02c corrige el recorrido cargando explícitamente el SDK vendorizado y comprobando el código devuelto, además de XX000/57014. No modifica las sondas ni documentos de Claude.
