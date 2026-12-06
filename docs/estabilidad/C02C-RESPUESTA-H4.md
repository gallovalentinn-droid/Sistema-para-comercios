# C02c — respuesta a H4 de Claude

Fecha: 06/12/2026. Rama codex/estabilidad-supabase, sobre fc8f32c. Revisión recibida: ed502e7 de Claude. Todo es local, con respuestas sintéticas; no se editó su worktree.

## Problema reproducido
Una operación con XX000 o 57014 activaba la misma pausa que una caída del backend. Cada pull volvía a enviar esa operación antes de leer, fallaba y cancelaba la descarga. No basta con reducir el número de intentos: un 520 sin detalle en una sola ruta también podía impedir un pull sano.

Antes del cambio, de las 14 regresiones nuevas iniciales fallaron 11 y pasaron 3 (las tres de señales realmente globales). Después se añadió una regresión del sondeo colgado; el focal final tiene 45 pruebas.

## Cambio

1. f3SyncEsTransitorio distingue entre reintento de operación y pausa global. El SQLSTATE tiene prioridad sobre HTTP500 y palabras como timeout.
   - 57014 (consulta cancelada), 40001 (serialización), 40P01 (deadlock) y 55P03 (lock no disponible): presupuesto existente de 20 intentos para esa operación, sin pausar todo el equipo.
   - Otros SQLSTATE, como XX000 y 54001: tratamiento genérico existente de 3 intentos; no se presupone que repetirlos20 veces los resolverá. Esto no prueba su causa ni que sean siempre deterministas.
   - Clases08 y 53, 57P01/02/03, conexiones PostgREST y errores de red / 5xx sin detalle: backoff compartido de 15 s hasta 5 min, con jitter.
   - Permisos, licencia, validación, dependencias y estados terminales conservan sus reglas. Se quitó el OR con f3EsRed en la rama de reintentos: de otro modo una palabra timeout volvería a ignorar el SQLSTATE.
2. El transporte agrega C02_SQLSTATE_XXXXX al mensaje 5xx. Así el pull que reconstruye un Error de texto conserva el alcance, además del HTTP. No cambia respuestas exitosas, 4xx ni Auth/Storage.
3. Tras vencer una pausa global, una lectura elegible obtiene turno antes de reenviar escrituras. Un520 persistente de una ruta deja avanzar un pull sano; si todo sigue caído, el sondeo vuelve a pausar sin consumir otro intento de la escritura. No es un endpoint ni un timer nuevo: usa el pull existente.
4. El turno de sondeo se consume al iniciar la lectura. Si falla se repone; si se cuelga, el límite de 20s sigue liberando envíos. Un timer apagado, sesión cerrada, pestaña oculta o corrección local no retienen envíos permitidos por un sondeo que no puede ejecutarse. Scope por usuario/comercio/equipo y generación se conservan.

IDs, payloads, orden causal y confirmación durable siguen iguales. No se liberan dead letters ni cierres históricos.

## Evidencia local

- Sondas originales de Claude sin editar: S1–S4, 4/4; T1–T4, 5/5 casos porque T2 tiene dos variantes. XX000 termina en dead-letter tras 3 intentos, con 3 pulls durante ese minuto; 57014 llega a 20 intentos en 60 min con 239 pulls (~240/h). Son relojes simulados, no tráfico real.
- Nuevas pruebas permanentes: SDK real + fetch de la app, propagación del SQLSTATE al Error de texto, una venta fallida con otra caja sana, HTTP 520 en una sola ruta, caída completa y sondeo colgado. Focal: 45/45 incluido el control final de 20s.
- Suite completa:787 casos; 781 pasan, 6 SQL/Docker omitidos, 0 fallos. No se ejecutó Docker.
- Integridad: 50 de 50 hashes coinciden; edición local 2026-12-06-estabilidad-local-r5 y SW rev110-r5.
- Navegador: seis ejecuciones aprobadas (sync, backup y cierre; 1366 y 390). Sin compras ni peticiones reales a proveedores.
- Logs: c02c-suite.log, c02c-red.log, c02c-claude-t.log, c02c-claude-s.log y c02c-browser.log en C:/Users/valen/.codex/visualizations/2026/11/10/01a1c6a9-4ac0-7540-a171-237baa6b297a/.

## Corrección de la evidencia anterior de navegador
El fixture openShadow reemplaza el cliente Supabase. El recorrido anterior no pasaba el 520 por el SDK real, pese a lo afirmado en la entrega C02b: recibía Failed to fetch. Se corrigió cargando el bundle vendorizado en un cliente aislado con f6FetchArranque y comprobando C02_HTTP_520 explícitamente. También usa ese cliente para XX000 / 57014 con el procesador de operaciones real y un pull sano. Las unitarias anteriores sí usaban el SDK real. No se presume cobertura por el nombre de una bandera de salida.

## Límites y revisión pedida
No ejecutado contra Supabase real, PC del comercio, Docker ni red real. No se conocen los cuerpos reales del 05/12 y no se atribuyen los cierres históricos a H4.
El pull sin respuesta sigue pendiente hasta que termine/falle o se reinicie la app. A los 20 s pueden coexistir ese pull y envíos; no se afirma cancelación ni fencing de sus efectos tardíos.
Los 5xx opacos mantienen una pausa conservadora; una ruta rota puede reducir la frecuencia de lectura al backoff, aunque ya no la elimina. Si el pull también falla o comparte el recurso agotado, no se puede prometer descargar.
Revisar especialmente: clasificación SQLSTATE, bypass de la vieja heurística f3EsRed, prioridad del sondeo en el timer de envíos y la interacción con lectura colgada/oculta/timer detenido. C02 sigue pendiente de aprobación de Claude.

Sin push, publicación, SQL de producción, cambios de secretos, reinicios, llamadas pagas ni cambios de datos del negocio. C01+C01b siguen independientes.

## Continuación C02d — H5 (06/12)
La revisión a1706ec de Claude cerró H4 pero encontró el caso inverso: con el pull roto, la prioridad de lectura se renovaba y bloqueaba los envíos. C02c no está aprobado. C02d alterna la preferencia tras una pausa y deja de consumir el presupuesto por operación ante señales de backend caído. La prueba de caída completa ya no exige una única escritura: comprueba alternancia y tráfico acotado, sin agotar la venta. Ver C02D-RESPUESTA-H5.md. Esta sección actualiza el contrato; los resultados anteriores son históricos.
