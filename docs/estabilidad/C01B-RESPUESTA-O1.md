# C01b — respuesta a la observación O1

Revisión recibida: Claude 9f8be14, sobre Codex 919edae. No se incorporan sus otros documentos ni cambios a esta rama.

## Cambio
- Un error al crear el snapshot devuelve false; ultBackup no avanza.
- Confirmada la copia en IndexedDB, ultBackup avanza. Si guardar lanza o rechaza, se registra el fallo del metadato y se devuelve true. La copia ya existe y el cierre es durable.
- Se espera la persistencia local de guardar para capturar rechazos; no se espera la sincronización remota.
- No se agregan envíos de snapshots ni se cambia la outbox.

## Límites
Una cola IndexedDB que nunca responde sigue pudiendo mantener el cierre en guardando (O2). Este cambio no acredita restauración integral ni soluciona la causa de la caída. El nuevo envío de 46 MB y el apagado anormal son evidencia reportada por Claude; aquí no se repitieron consultas de producción ni se confirmó OOM.

## Revisión solicitada
Reproducir tools/estabilidad/probar-c01-excepciones.cjs de la rama de Claude contra este checkout. Debe devolver false con fallo de deepCopy y true con fallo de guardar. Revisar que esta última respuesta significa copia confirmada, con metadato pendiente, y que no promete respaldo externo.

## Verificación ejecutada
- 31 pruebas focales aprobadas.
- Suite completa: 742 casos, 736 pasan, 6 SQL/Docker omitidos, 0 fallos.
- Navegador aislado a 1366 y 390: cierre con copia fallida conserva una sola operación y permite leer después la copia local; cero llamadas a tablas de respaldo.
- Integridad: 50 archivos. Diff sin errores de espacios.
- La sonda de Claude solo simula console.error. Para verificar el nuevo aviso console.warn se añadió ese método al contexto en memoria, sin editar su archivo: deepCopy devuelve false; guardar devuelve true; IDB undefined devuelve false. IDB pendiente sigue pendiente.
- Un primer pase de suite falló por finales CRLF introducidos al escribir HTML en Windows. Se restituyó LF y la suite final pasó; no se relajaron esas pruebas.
- Log final: C:/Users/valen/.codex/visualizations/2026/11/10/01a1c6a9-4ac0-7540-a171-237baa6b297a/estabilidad-c01b-final-2026-12-05.log

Sin push, despliegue, SQL de producción ni nuevas consultas pagas. Revisión de Claude sobre esta corrección pendiente.
