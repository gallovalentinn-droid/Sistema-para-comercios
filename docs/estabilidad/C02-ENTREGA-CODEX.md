# C02 — control de reintentos y coordinación de sincronización

Documento histórico de fb60ab4, no aprobado por Claude. La respuesta vigente a H1–H3 está en C02B-RESPUESTA-H1-H3.md; incluye el límite de 20 s a la exclusión y el trayecto HTTP real del SDK.

Fecha: 06/12/2026. Rama codex/estabilidad-supabase, sobre 9e44fb0. Trabajo local autorizado, separado de la rama de Claude. Revisión de Claude pendiente.

## Diagnóstico reproducido

Dos intervalos de 15 s coincidían: mientras el push seguía activo, el pull devolvía skip sin retener la solicitud. Con un push de 500 ms por ciclo y reloj controlado, no se ejecutó ningún pull en 46 s. Además, un push nuevo podía empezar durante un pull. La operación individual ya tenía backoff con jitter, pero el pull fallido se repetía cada 15 s y nuevos envíos de otros streams podían seguir probando el backend.

## Cambio

- Pausa de backend compartida en memoria por usuario/comercio/dispositivo. Fallos transitorios de red, 5xx o conexión a Postgres aumentan la espera: base 15 s, duplicación y variación aleatoria, tope 5 min. Nuevos guardados respetan esa pausa y no consumen intentos mientras esperan.
- La espera durable por operación sigue existiendo. Un 503 queda en el camino de error transitorio con el límite vigente de 20 intentos, en vez de caer como error genérico a los tres. No se resetean intentos ni se liberan estados terminales.
- Un solo timeout de pull, reprogramado tras terminar. Cuando encuentra push activo conserva una solicitud pendiente y obtiene su turno al terminar el envío, antes de otro lote.
- Mientras se descarga, nuevos drains quedan pendientes. Después se reanudan sin crear operaciones nuevas ni cambiar IDs, payloads, orden causal o cursores.
- Online y visibilidad solicitan trabajo respetando la pausa. Detener/reinicializar invalida callbacks viejos; respuestas tardías de otra sesión no alteran la pausa de la cuenta actual.
- Diagnóstico acotado en MiComercioF32.diagnostico(): contadores, motivo fijo, instante de próximo intento y estado del pull. No incluye claves, IDs de usuarios ni contenido de operaciones.
- Edición local 2026-12-06-estabilidad-local-r3; revisión pública permanece 110. SW rev110-r3 y manifiesto alineados. No es una publicación.

## Decisiones y límites

Ruling: prioridad del pull solo cuando puede ejecutarse — si la pestaña está oculta o un ajuste local impide descargar, no debe retener un drain permitido en segundo plano — de lo contrario se introduce un bloqueo nuevo. Se reprodujo ese borde con una regresión antes de corregirlo.

Ruling: mantener el intervalo local de comprobación de outbox — la pausa se revisa antes de leer o enviar — cambiar también su temporizador no es necesario para cortar las peticiones remotas.

Ruling: no modificar licencia, lease ni autorización — los guardias F33/F5 siguen mandando. Sus sondeos de 5 min y las solicitudes de contexto al volver online quedan fuera de C02. No se promete eliminar todo tráfico durante una caída.

La pausa compartida vive en la pestaña: recargar la reinicia; no es un límite de servidor ni coordinación entre equipos. nextAttemptAt de cada operación sigue durable. No hay timeout nuevo para una petición remota ya colgada: C02 espera que termine o falle; no declara cancelada una escritura que podría haber llegado al servidor. La copia/cola IndexedDB sin respuesta (O2) también queda fuera.

La exclusión se aplica al coordinador normal f32SincronizarAhora y al procesador de outbox. La API de bajo nivel MiComercioF32.pull, usada por bootstrap/preflight explícitos, conserva su contrato; revisar especialmente que esas rutas no se crucen con el sondeo normal. No se dio por recuperada una sesión ni se reintentaron cierres históricos.

## Pruebas

- RED contra C01b: siete fallos y un caso ya protegido entre los ocho iniciales. Los fallos mostraron pulls perdidos, solapamiento, sondeo cada 15 s y callbacks de otra sesión. El primer intento del arnés necesitó completar el stub de instalación de compatibilidad antes de obtener esos fallos funcionales.
- Regresiones adicionales: resultado tardío de otra sesión y drain permitido en segundo plano; observadas fallando antes de sus correcciones.
- tests/beta-sync-estabilidad.test.cjs: 17 casos de reloj controlado. Incluye límites/jitter, reconexión, visibilidad, reinicialización, causalidad, clasificación de errores y reintento con el mismo ID.
- Se actualizaron dos arneses de tests/beta-rev43-product-sync.test.cjs para cargar el control real: mantienen sus aserciones de orden y aislamiento de cajas.
- Navegador nuevo: tests/browser-sync-estabilidad.cjs, respuestas sintéticas, red externa bloqueada. Comprueba pull retenido y recuperado, cero solapamiento y operación pendiente conservada durante un 503.

Verificación final:
- Suite completa: 759 casos, 753 pasan, 6 SQL/Docker omitidos, 0 fallos.
- Seis ejecuciones de navegador: sincronización, contención de backup y separación de cierre a 1366 y 390. Todas aprobadas.
- Integridad: 50 archivos. Diff sin errores de espacios.
- Log: C:/Users/valen/.codex/visualizations/2026/11/10/01a1c6a9-4ac0-7540-a171-237baa6b297a/estabilidad-c02-2026-12-06.log.
No se ejecutó SQL/Docker ni se hicieron ventas, compras o llamadas de IA reales.

## Entrega para Claude

Revisar el commit C02 completo y reproducir la suite y los recorridos. Prioridades:
1. No inanición de lecturas ni escrituras; push permitido con pestaña oculta y con pull no ejecutable.
2. Cambio de usuario/comercio/dispositivo mientras una promesa sigue activa; generación del timer, modo detenido y reprogramación.
3. Códigos transitorios y errores que no deben activar la pausa. El éxito de una operación actual puede liberar la pausa compartida; los errores de autoridad no quedan habilitados por ello.
4. ID/nextAttemptAt/orden y estados terminales intactos; límites de intentos y operación incierta no duplicada al reintentar con su ID.
5. Interacción de wrappers F33/F34/F42/F5 y llamadas directas de bootstrap/preflight a pull.

No integrar ni publicar C02 hasta esa revisión. C01+C01b pueden tratarse por separado: ya fueron revisados por Claude y la contención del respaldo sigue siendo la prioridad de publicación.

## Entrega documental de Claude

Se comprobó el diff de 3fe84ee: solo documentos y dos líneas de comentario fuera del cuerpo SQL. Incorpora correctamente el límite de concurrencia y los tres HC_* obligatorios. No cambia el contrato aprobado de F34 ni el monitor. No se aplicó esa propuesta.
