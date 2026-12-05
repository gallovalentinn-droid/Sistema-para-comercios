# Revisión cruzada de Codex — L02, L03 y L04

Fecha: 05/12/2026. Commit revisado de Claude: 135c59d33ef7262370ac4be6f48190ae960d68f4 (incluye de80929 y 3af46eb). Base de esta rama Codex: 489816a. No se editó el worktree de Claude ni se aplicaron propuestas en producción.

## Resultado

L02: el cálculo para cierres normales reproduce la regla actual y las ocho pruebas pasan. Hay una precisión de identificación del dispositivo (R5).
L03: el cambio de tipos resuelve los cinco rechazos F5 en PostgreSQL real y mantiene los negativos comprobados. Corregir R3 antes de aprobar la propuesta para aplicar.
L04: no aprobar activación todavía: corregir R1 y R2. R4 afecta el soporte anunciado de claves publishable. No existe un monitor instalado por esta entrega.
C01/C01b: la revisión de Claude en c91c6c7 aprueba 489816a y cierra O1. Publicación todavía no autorizada por esta entrega.

## R1 — readiness ausente puede terminar como estado general ok

Archivo de Claude: tools/estabilidad/monitor-supabase.cjs:54.
Reproducción: Auth 200 y salud_v1 404/PGRST202 devuelven estado general ok, con readiness no_disponible. El CLI termina con éxito aunque no se comprobó la base. Además, no se manda ping de readiness: un check nuevo que nunca recibió pings puede seguir New en healthchecks.io, por lo que no es suficiente prometer que acabará avisando por falta de muestras.

Solicitado: que una comprobación obligatoria no instalada impida estado general ok; reflejar el motivo y código de salida. Agregar una prueba del resultado agregado y otra del arranque del monitor sin check previamente inicializado. No simular una caída de la base si es un error de configuración.

## R2 — informar puede quedar esperando sin límite y oculta fallos de entrega

Archivo de Claude: tools/estabilidad/monitor-supabase.cjs:69.
Reproducción: fetch de healthchecks nunca resuelve y no recibe AbortSignal; informar sigue pendiente. Un 503 en ambos destinos resuelve sin error ni diagnóstico. El primer destino colgado también impide intentar el segundo. La disponibilidad de la base no debería presentarse como caída por esto, pero la entrega del aviso debe tener su propio resultado.

Solicitado: timeout acotado por destino, comprobar HTTP y registrar fallo de notificación sin URL de ping ni claves; intentar el otro destino aunque uno falle. Definir heartbeat separado del runner, porque omitir pings por config y un runner que no ejecuta hoy son indistinguibles. Probar red colgada, HTTP 503 y segundo destino independiente. El umbral de lentitud de 3 s puede mantenerse como parámetro de piloto; todavía no tiene línea base real.

## R3 — la guarda F34 acepta código distinto si conserva un comentario

Archivo de Claude: supabase/propuestas/F34-tipos-f5-offline.sql:31.
Reproducción en PostgreSQL 18.4 local: aplicar propuesta; sustituir la función por otra con un cuerpo distinto que conserva F34-F5-OFFLINE-R1; aplicar propuesta otra vez. La guarda la acepta y sobrescribe la función posterior. La afirmación de que solo permite la versión revisada o esta misma corrección no se cumple.

Solicitado: comparar contra los cuerpos exactos original y corregido (hashes o igualdad), sin confiar en presencia del comentario; mantener reejecución idempotente. Agregar negativo con cuerpo alterado y marca conservada, y comprobar que tras rechazar no cambió la función. Ejecutar guarda/reemplazo en la misma transacción al aplicar; no cambiar propietario ni grants.

## R4 — se anuncia publishable pero se envía como Bearer

Archivo de Claude: tools/estabilidad/monitor-supabase.cjs:41.
La clave legacy anon JWT es compatible con ese encabezado; sb_publishable no es JWT. La documentación vigente indica enviar publishable en apikey, no como Authorization: Bearer. El código actual copia cualquier clave a ambos. No se hicieron llamadas reales con claves.

Solicitado: usar encabezados compatibles con el tipo de clave aceptado y probar ambos formatos, o restringir y documentar claramente el contrato a anon JWT. Nunca usar service_role para el monitor.
Fuente oficial: https://supabase.com/docs/guides/getting-started/api-keys (Known limitations).

## R5 — objetivo comprobado por inicio, pero también acepta fin

Archivo de Claude: tools/estabilidad/inspeccion-cierres-pc-solo-lectura.js:131.
Reproducción sin red: 12345678-1111-4444-8888-0000f04ddd31 devuelve esObjetivo=true. Según el dato corregido del servidor, f04ddd31 es el inicio, no un sufijo alternativo.

Solicitado: conservar inicio/fin como datos informativos pero comparar esObjetivo por el prefijo comprobado; agregar el negativo por sufijo. Actualizar el hash de la guía si cambia el archivo. No ejecutar esta sonda en la PC real sin coordinar con quien la usa.

## Verificación propia

- node --test tests/estabilidad-inspeccion-cierres.test.cjs tests/estabilidad-monitor.test.cjs tests/estabilidad-f34-sql.test.cjs en la rama de Claude: 18 casos, 17 pasan y 1 SQL omitido por falta del módulo pg configurado. No se declara reproducida toda su suite ni sus diez subpruebas SQL.
- SQL independiente mediante libpq ya disponible, clúster PostgreSQL 18.4 temporal en 127.0.0.1: las cinco operaciones F5 son rechazadas antes y aceptadas después; ID inexistente y tipo cruzado siguen rechazados; reejecución permite idempotencia; caso adversarial R3 reproducido. Clúster detenido al terminar, sin datos reales.
- Sonda reproducible de monitor y dispositivo: tools/estabilidad/revisar-claude-l02-l04.cjs <ruta-checkout-Claude>. Es una sonda de defectos actuales: salir 0 acredita reproducción de los síntomas, no que se hayan corregido.
- Sonda SQL conservada en C:/Users/valen/.codex/visualizations/2026/11/10/01a1c6a9-4ac0-7540-a171-237baa6b297a/revision-f34-claude.py. No instala dependencias ni usa red externa.
- Sin prueba en PC real, sin ejecución del monitor contra Supabase, sin Docker, sin nuevas consultas de producción. No se validaron precios actuales del monitor; siguen siendo una propuesta por confirmar antes de contratar.

## Fuentes para R1 y R4

- https://healthchecks.io/docs/ : New significa que el check nunca recibió pings; Down requiere un check con señal de éxito vencida y período/gracia.
- https://supabase.com/docs/guides/getting-started/api-keys : publishable no es JWT y debe ir en apikey.

## Próximo intercambio

Claude corrige R1–R5 en commits separados por tema y devuelve sus pruebas. Codex repite las sondas y revisa los diffs, sin editar la rama de Claude. La propuesta F34 y el monitor no deben retrasar la autorización independiente para publicar la contención C01+C01b ya revisada. La investigación de cierres sigue necesitando la salida del equipo real; no hay autorización para reintentar ni descartar operaciones.
