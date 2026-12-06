# Estabilidad de Supabase y recuperación de caja — diseño acotado
Fecha: 2026-12-05. Base común: main publicado d7d4bf94ec413d43b6f0b9cb3a3fff9df5f20724 (REV110).
Autorización: el usuario pidió comenzar las correcciones en worktrees y dividirlas entre Codex y Claude, con revisión cruzada. No autoriza por este pedido publicación, cambios de plan, reinicios adicionales o escrituras de negocio.

## Objetivo
Evitar que una copia completa de la app vuelva a presionar PostgreSQL, conservar los datos durables locales y preparar una recuperación de cierres basada en evidencia, sin duplicar operaciones ni falsear éxito de sincronización.

## Decisiones ya fijadas
- Contención inicial: backupAuto guarda únicamente la copia local en IndexedDB. No inserta, actualiza ni borra snapshots remotos de ninguna tabla, aun con dueño conectado.
- Conserva el contrato booleano: true solo después de confirmar copia local; false ante fallo. ultBackup representa la copia local y no avanza si falla.
- No borra datos, cierres, backups históricos ni outbox; no reinicia cursores ni marca operaciones como sincronizadas.
- La lectura histórica de backup remoto no se elimina en esta fase. No se considera una copia externa reciente ni garantía de restauración.
- El cierre ya persiste su operación antes de respaldar. Solo espera persistencia local; deja de esperar nube. Si falla la copia, informa que el cierre se guardó pero la copia local no, sin reenviar/reabrir el cierre.
- No se promete descarga independiente del cierre local ni respaldo externo hasta diseñarlo/probarlo.
- Sin nueva dependencia ni API paga. Identidad local de build/SW/manifiesto alineados; revisión pública se decide al publicar.
- No integrar el lector experimental/Docker ni UX no publicada; trabajar sobre REV110 pública.

## División
Codex: respaldo local y mensaje de cierre (C01); después backoff/jitter y coordinación push/pull (C02). Mantiene beta/index.html, beta/sw.js, identidad/manifiesto y tests de esos cambios.
Claude: diagnóstico de host/IO y lectura acotada (L01); evidencia y recuperación de cierres (L02); F34 con pruebas SQL aisladas (L03); diseño/preparación del monitor externo mínimo (L04). No editar beta/index.html en paralelo; no aplicar SQL real.
Primero se termina C01 para revisión de Claude; las tareas independientes de diagnóstico pueden avanzar sin tocar producto.

## Worktrees
Codex: C:/Users/valen/.codex/worktrees/estabilidad-supabase/Sistema-para-comercios, rama codex/estabilidad-supabase.
Claude: C:/Users/valen/.codex/worktrees/estabilidad-claude/Sistema-para-comercios, rama claude/estabilidad-supabase.
Cada uno edita y hace commits solo en su copia. Prohibido git add -A de cambios ajenos. Integración mediante commits concretos, nunca copiar un index.html completo de una rama vieja.

## Aceptación
Pruebas que fallan antes y pasan después; copia durable con red caída y nube colgada; no llamadas remotas de backup; fallo local sin fecha de éxito falsa; cierre financiero no duplicado ni reabierto por fallo del respaldo.
Batería de referencia: 730 casos, 724 pasan y 6 SQL omitidos por no habilitar Docker. Integridad de partida falla por CRLF vs LF en la migración 20261124134951; se regenerará desde bytes canónicos sin modificar el SQL.
Revisión cruzada anota commit, observaciones, prueba y cierre. La aprobación técnica de Claude no se presume por una revisión de otro agente.

## C02 — decisión de implementación (06/12)
- Conservar backoff durable por operación y sus IDs/orden/estados terminales. Añadir pausa compartida en memoria para fallos transitorios del backend; no tratar permisos, licencia o validación como caída. Base 15 s, duplicación hasta 5 min, jitter acotado. Nuevos guardados no saltan esa pausa.
- Pull con un único timeout reprogramado al terminar; no dos intervalos compitiendo. Si coincide con push, conservar una solicitud pendiente y darle oportunidad tras el push, sin solapar descarga y envío.
- Una descarga real tiene prioridad durante un máximo de 20 s: el drain espera ese plazo o su finalización, lo que ocurra primero. Si vence, los envíos pueden continuar aunque la lectura siga pendiente; no se cancela ni se inicia otro pull. No borrar ni confirmar operaciones por ese motivo.
- Reprogramación conserva el límite temporal; online/visibilidad solicitan trabajo respetando pausa y sesión. Detener/reinicializar invalida callbacks antiguos; no mantener un timer que opere para otro usuario/comercio/dispositivo.
- Diagnostics solo contadores/razones y fechas técnicas, no payloads ni claves. No cambiar licencias, autoridad ni las funciones SQL. Los intervalos de licencia/autoridad y la vía legacy inactiva quedan fuera de este parche.
- Las operaciones con error transitorio mantienen su límite de intentos actual. No liberar cierres trabados ni estados terminales como parte de C02.

Ruling H1–H3 (06/12): preservar HTTP5xx en el transporte de REST antes del SDK; exclusión de envío acotada a20s, no cancelación de la lectura; un pull deshabilitado no retiene el drain. Ver docs/estabilidad/C02B-RESPUESTA-H1-H3.md para límites y pruebas.

Ruling H4 (06/12): distinguir el alcance del fallo. SQLSTATE 57014/40001/40P01/55P03 reintentan esa operación sin abrir la pausa global; errores genéricos como XX000 conservan el presupuesto genérico de 3 intentos. Señales de conexión/recursos/servidor no disponible y 5xx sin detalle mantienen el backoff compartido. Al vencer, una lectura elegible tiene turno antes del siguiente envío. Si falla vuelve a pausar; si se cuelga conserva el límite de 20 s de exclusión. Este cambio no recupera ni descarta cierres históricos y no demuestra la causa de la caída.

Ruling H5 (06/12): el turno tras una pausa global depende de la ruta que falló. Si falló el envío, probar lectura; si falló lectura, permitir envío antes del próximo pull. Se conserva backoff compartido y exclusión acotada a 20 s. Los errores clasificados como caída ya no consumen el límite de intentos por operación; se registran aparte en intentosBackend y mantienen reintento espaciado, mismo ID y payload. No se reinicia el presupuesto ya gastado por errores de operación, ni se reactivan terminales. Esto sustituye la prioridad incondicional de lectura de C02c y su prueba de una sola escritura durante una caída completa. Las señales 57014 siguen siendo errores de operación: no se afirma protección ante una sobrecarga que solo produzca esos errores.

Ruling H6 (06/12): no agotar ni detener una operación solo por fallos de backend. Con intentosBackend >= 20 y una petición exitosa del mismo usuario/comercio/equipo desde el intento anterior, persistir diagnóstico y avisar una vez. Registrar éxito solo después de un envío confirmado o un pull completo ok; no por resets del circuito ni respuestas tardías de otro contexto. La marca cuenta como problema visible mientras sigue activa, sobrevive a recargas y reintento manual, y se limpia al confirmarse esa operación. No modificar el conjunto de estados terminales/divergentes ni permisos de descarte o cierre con excepción. El umbral es operativo; no demuestra que el payload sea incorrecto.
