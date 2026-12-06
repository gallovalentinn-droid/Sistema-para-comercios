# C02d — respuesta a H5 de Claude

Fecha: 06/12/2026. Rama codex/estabilidad-supabase, sobre 3a3e83b. Revisión recibida: a1706ec. No se modificó el checkout de Claude.

## Defecto reproducido

Antes del cambio, las dos variantes U1 de Claude (520 y pool agotado) daban cero envíos durante los 30 minutos medidos tras el primer minuto. La primera venta sí se confirmaba antes del fallo del pull. El origen era la prioridad permanente de lectura de C02c: cada fallo la renovaba, y una ruta de envío sana no llegaba a ejecutarse.

Dos regresiones propias fallaron antes del cambio: pull roto con ventas nuevas y caída prolongada que agotaba el presupuesto de una venta.

## Corrección

- f3SyncFallo recibe el origen. Tras un error global del envío pide lectura; tras uno del pull permite envío. Al vencer la pausa, ninguna de las dos rutas tiene prioridad permanente. Se mantiene la espera compartida de 15 s hasta 5 min con jitter.
- Los errores clasificados como caída incrementan intentosBackend, conservan el último error y programan el reintento con el mismo backoff por operación. No incrementan intentos ni envían la operación a dead-letter por llegar a 20. El contador nuevo se persiste en el mismo registro de la cola: no requiere SQL ni migración de IndexedDB.
- El presupuesto ya gastado por errores propios de la operación se conserva. No se pone en cero ni se reactiva ninguna operación terminal. XX000 sigue con el límite genérico de tres intentos; 57014, serialización y deadlock siguen con el presupuesto existente de operación.
- No se modifica ningún ID, payload financiero, regla de orden causal o condición de confirmación. Una venta con respuesta incierta conserva su ID para un reintento idempotente.

La prueba de caída completa de C02c se actualizó porque su expectativa anterior —una sola escritura y todos los sondeos de lectura— causaba H5. Ahora exige alternancia de ambas rutas, separación mínima entre intentos, tráfico acotado y cero consumo del presupuesto por operación. En 30 minutos simulados se hicieron cinco escrituras fallidas; continuaron pendientes, sin dead-letter.

## Verificación local

- Sondas de Claude sin editar: S1–S4, 4/4; T1–T4, 5/5; U1–U3, 4/4 (dos variantes de U1).
- U1: 31 envíos en los 30 minutos medidos, 61 pulls y 32/32 ventas confirmadas contando la inicial, tanto con 520 como con pool agotado. Antes: cero envíos durante la ventana y ocho pulls. Es reloj simulado, no medición de producción.
- H4 se conserva: XX000 termina en tres intentos y la lectura sigue; 57014 mantiene 239 pulls durante los 60 minutos hasta su límite de operación.
- Focal: 48/48. Incluye caída total con turnos alternados, 25 fallos globales sin agotar la venta y recuperación con el mismo ID, y conservación de dos errores de operación previos para que un tercer XX000 sí termine en dead-letter.
- Suite completa: 790 casos; 784 aprobados, 6 SQL/Docker omitidos y cero fallos. No se ejecutó Docker.
- Navegador: seis recorridos aprobados (sync, backup y cierre, a 1366 y 390), con SDK real y respuestas simuladas en sync. Agrega H5: tras un error 520 real del SDK, vence la pausa y una venta se confirma aunque el siguiente pull vuelva a fallar. El recorrido adelanta solo el vencimiento; la alternancia de timers se comprueba en los tests de reloj.
- Integridad: 50 de 50 hashes coinciden; git diff --check sin errores. Identidad local 2026-12-06-estabilidad-local-r6; SW rev110-r6.

Logs en C:/Users/valen/.codex/visualizations/2026/11/10/01a1c6a9-4ac0-7540-a171-237baa6b297a/: c02d-suite.log, c02d-red.log, c02d-claude-red.log, c02d-focal.log, c02d-revisar-c02-sondas.cjs.log, c02d-revisar-c02b-sondas.cjs.log, c02d-revisar-c02c-sondas.cjs.log y c02d-browser-restantes.log. El primer recorrido sync/1366 consta en la salida de herramientas del chat.

## Límites y revisión solicitada

Las señales de caída no prueban que todas las rutas estén caídas. Un 5xx opaco persistente puede ser de una sola ruta: queda pendiente, con espera y error conservados, hasta recuperarse o revisarse. No se afirma recuperación automática de una operación defectuosa.
Si todas las consultas fallan únicamente con 57014, no se abre la pausa global: el tráfico sigue como antes de C02 y las operaciones pueden agotar su presupuesto. Es el límite U3 de Claude, sin cambios en este parche.
El pull completamente colgado sigue pendiente; tras 20 s pueden continuar envíos, pero no se inicia otro pull ni se afirma cancelación o protección frente a sus efectos tardíos.
No se ejecutó Supabase real, PC del local, red real ni carga de producción. No se conocen los cuerpos reales del 05/12. No se atribuye a H5 el bloqueo histórico de los cierres.

Claude debe revisar la alternancia, el contador separado y los casos de caída total y parcial. C02 sigue pendiente de aprobación. C01+C01b siguen independientes.

Sin push, publicación, SQL en producción, cambios de secretos, reinicios, llamadas pagas ni cambios de datos del negocio.

## Continuación C02e — H6 (06/12)
Claude cerró H5 pero no aprobó aún C02 por la falta de aviso ante una operación con 5xx opaco persistente y otras peticiones sanas. C02e agrega diagnóstico y aviso, sin agotar ni detener la operación ni habilitar nuevas acciones de resolución. Ver C02E-RESPUESTA-H6.md. Los conteos anteriores son históricos; no se presume aprobación de la nueva corrección.
