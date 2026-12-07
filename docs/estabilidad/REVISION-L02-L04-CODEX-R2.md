# Revisión final de R1–R5 — Codex

Fecha: 05/12/2026. Revisión de Claude 609869e, incluyendo 7862ed3, e529faa y 896e5bd. No se modificó su rama ni se integraron sus propuestas a esta rama.

## Veredicto

R1–R5 cerrados en el alcance local comprobado. Aprobación técnica de las propuestas para preparar un despliegue controlado y un piloto del monitor; no equivale a publicación ni a monitor operativo.

- R1: readiness no instalada da config con motivo y código 2. El heartbeat runner recibe /fail; la base no se reporta falsamente caída.
- R2: entregas con límite por destino, registro de HTTP/red/timeout y continuidad al siguiente destino. El código 3 distingue fallo de entrega de base caída. La consulta a Supabase también queda acotada, incluido el cuerpo de la respuesta.
- R3: original y cuerpo corregido identificados por sus hashes, sin aceptar solo la marca. La transacción rechaza cuerpos distintos, deja la función intacta y permite reejecutar el cambio válido.
- R4: publishable solo en apikey, legacy anon JWT en apikey/Bearer, rechazo local de claves secretas o roles elevados. La validación de formato no reemplaza la validación de firma del servidor; la sonda no afirma hacerlo.
- R5: identificación solo por prefijo y huella LF de la guía verificada: 5b72bc65d3c3ce5f92d7125d3a141862c072ef1f0c1fa37accfe034aa4a881b6.

## Precisión sobre R3: atomicidad y concurrencia

BEGIN/COMMIT permite revertir el conjunto tras un fallo, pero la consulta de pg_proc no bloquea modificaciones de otra sesión durante toda la operación. Por tanto, «basta con la transacción» es válido únicamente bajo el procedimiento de un solo despliegue de esta función a la vez; no garantiza una comparación y reemplazo indivisibles frente a DDL concurrente.

Condición para aplicar: coordinar una ventana sin otro despliegue de la función, confirmar versión justo antes, ejecutar la propuesta completa en una sola conexión/transacción y verificar cuerpo, propietario y permisos después. No hace falta asumir privilegios de UPDATE sobre pg_proc ni agregarlos. Si se automatizan despliegues concurrentes, debe existir un mecanismo de serialización que todos los despliegues respeten; un advisory lock usado por un solo actor tampoco detiene DDL ajeno.

Referencia: https://www.postgresql.org/docs/18/transaction-iso.html (Read Committed: cada SELECT ve el estado al inicio de esa consulta, no bloquea por sí solo todo cambio posterior). No se ejecutó un despliegue concurrente ni se atribuye a la transacción una garantía que no tiene.

## Verificación repetida por Codex

1. node --test tests/estabilidad-inspeccion-cierres.test.cjs tests/estabilidad-monitor.test.cjs tests/estabilidad-f34-sql.test.cjs, en la rama revisada: 24 casos, 23 pasan, 1 SQL omitido por no tener el módulo pg configurado. Incluye las 15 del monitor y las 8 de inspección. No se declara repetida la suite completa de 764 de Claude.
2. Comprobación SQL independiente con libpq, PostgreSQL 18.4 temporal en localhost: las cinco operaciones F5 fallan con la base anterior y pasan con la propuesta; ID inexistente y tipo cruzado siguen rechazados; segunda aplicación válida pasa. Cuerpo distinto con marca conservada es rechazado y se comprueba que no fue reemplazado. Clúster detenido al terminar.
3. Script de esa comprobación: C:/Users/valen/.codex/visualizations/2026/11/10/01a1c6a9-4ac0-7540-a171-237baa6b297a/revision-f34-claude-r2.py.
4. Hash SHA-256 LF del script de inspección calculado de nuevo y comparado con la guía: coincide.

La sonda antigua revisar-claude-l02-l04.cjs queda como reproducción histórica de los defectos de 135c59d. Sus aserciones exigen los síntomas defectuosos y su clave ficticia ya no es admitida; que ahora falle no basta para acreditar corrección. El cierre se apoya en las pruebas de arriba, que usan claves de formato válido y comprueban los resultados corregidos.

## Pendiente operativo

- C01 y C01b ya aprobados por Claude: publicación independiente pendiente de autorización. No deben esperar F34 o la instalación del monitor.
- F34 y salud_v1: propuestas sin aplicar. Revalidar el cuerpo realmente desplegado antes de cualquier aplicación.
- Monitor: todavía no ejecutado con claves reales ni contra Supabase/healthchecks.io. Antes de activarlo, configurar y comprobar los tres destinos HC_* y el aviso al teléfono, incluido el primer fallo y la ausencia del runner. sin_destino permite modo manual y no es una configuración válida del monitor de producción. Confirmar límites/precios del servicio al elegirlo.
- Sin muestras solo alerta después de inicializar el check del runner; comprobar esa inicialización al activar.
- Cierres: todavía falta el informe de la PC real. No habilita reintentos masivos, descartes ni conciliaciones.
- C02: sigue pendiente el backoff y la coordinación push/pull de Codex.

Sin push, despliegue, SQL en producción, nuevas consultas de producción, llamadas pagas ni servicios externos activados.
