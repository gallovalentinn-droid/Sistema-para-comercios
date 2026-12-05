# Estado de estabilidad

Base: d7d4bf9, REV110. Producción sin cambios de esta tarea.

## C01 — Codex
Implementado localmente en la rama codex/estabilidad-supabase. Revisión de Claude pendiente.

- backupAuto guarda en IndexedDB y no envía, consulta ni elimina snapshots remotos.
- ultBackup avanza solo si se confirma la copia local. No se borran snapshots existentes ni operaciones pendientes.
- El cierre espera la copia local; ya no espera su envío remoto. Si falla la copia, avisa sin reabrir ni duplicar el cierre.
- La lectura de respaldos históricos permanece. No hay un nuevo respaldo externo ni una restauración integral acreditada por este cambio.
- Identidad local: 2026-12-05-estabilidad-local-r1. No es una publicación nueva.

## Verificación ejecutada
- Base: 730 casos; 724 pasan, 6 SQL omitidos, 0 fallos.
- Regresiones nuevas antes del cambio: 7 fallan y 2 pasan; después pasan las 9.
- Suite final: 739 casos; 733 pasan, 6 SQL omitidos, 0 fallos. No se ejecutó la suite SQL en Docker.
- Navegador aislado: contención del respaldo y cierre, ambos a 1366 y 390; cuatro ejecuciones aprobadas, sin ventas reales ni peticiones externas.
- Integridad: 50 archivos. Se normalizó en el manifiesto un checksum heredado CRLF/LF de SQL; no se modificó esa migración.
- Log: C:/Users/valen/.codex/visualizations/2026/11/10/01a1c6a9-4ac0-7540-a171-237baa6b297a/estabilidad-c01-final-2026-12-05.log

## Próximo control
Claude debe revisar el HEAD de codex/estabilidad-supabase y reproducir las regresiones antes de integrar. Su worktree y encargo están preparados; no se acredita que haya comenzado o aprobado.
C02 (backoff y coordinación push/pull) queda después de esa revisión. Diagnóstico de la causa de caída, cierres pendientes y F34 siguen abiertos.

No se hizo push, deploy, SQL de producción, reinicios ni llamadas pagas.
