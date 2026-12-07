# Estabilidad inicial Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Contener snapshots remotos grandes preservando datos locales y organizar revisión cruzada.
**Architecture:** Contención en backupAuto, con contrato booleano existente y separación de resultado de cierre/copia. Diagnóstico y SQL en rama independiente.
**Tech Stack:** HTML/JS existente, IndexedDB, Node test/VM, PostgreSQL/Supabase para diagnóstico de solo lectura.
**Spec:** docs/superpowers/specs/2026-12-05-estabilidad-base.md

## Global Constraints
- Base d7d4bf9, sin publicación ni SQL de producción.
- No pérdida ni limpieza de outbox/cierres/backups existentes.
- No nuevas dependencias, costos, secretos ni cargas reales.
- Actualizar identidad/SW/manifiesto de la variante local.
- Dos worktrees y revisores identificados.

## Review Focus
- Error de almacenamiento local aunque nube esté disponible.
- Copia local con nube que nunca responde.
- Empleado sin privilegio remoto que sí necesita copia local.
- Un fallo de respaldo no deshace cierre ya durable.
- Restauración histórica y cola pendientes conservadas.

### C01 — Codex: contención del respaldo y mensajes
Files: beta/index.html; beta/sw.js; integrity-manifest.json.
Tests: tests/beta-backup-contencion.test.cjs; tests/beta-auditoria-rev38.test.cjs; recorrido browser-cierre-separacion-ux.cjs.
- [x] Verificar worktree/base y batería inicial:724pasan,6omitidas,0fallos.
- [x] Agregar regresiones de ausencia de nube, copia local fallida, fecha y aislamiento de snapshot.
- [x] Observar fallos contra base.
- [x] Cambiar backupAuto a local durable y aclarar mensaje de cierre/copia.
- [x] Actualizar la antigua prueba que exigía subir snapshots.
- [x] Identidad local y regeneración de integridad sobre LF.
- [x] Pruebas focales, suite y navegador sintético.
- [x] Commit local acotado; entregar a Claude para revisión, sin push. C01/C01b aprobados en c91c6c7.

### L01–L04 — Claude: diagnóstico, cierres, F34 y monitor
- [ ] Leer ENCARGO-CLAUDE-ESTABILIDAD.md.
- [ ] Revisar C01 y devolver observaciones por commit.
- [ ] L01: correlación host/IO/OOM y consultas; no afirmar causa sin evidencia.
- [ ] L02: revisar script de PC, obtener salida del equipo real mediante usuario; no liberar/reintentar/descartar sin resultado y autorización pertinente.
- [ ] L03: reproducir F34 en PostgreSQL sintético, corregir mapeo de tipos conservando comercio/ID/completado; entregar SQL idempotente y pruebas negativas.
- [ ] L04: proponer monitor externo/readiness con aviso al teléfono; identificar canal/costo antes de activar servicio externo.
- [ ] Entregar commits independientes y evidencia para revisión Codex.

### C02 — Codex después de C01
- [x] Backoff/jitter con límite y recuperación al volver conexión/visibilidad.
- [x] Conservar exclusión push/pull y un pull pendiente; no ciclos perdidos indefinidos.
- [x] Pruebas de reloj controlado y regresiones de autoridad/reconexión.
- [ ] Revisión de Claude antes de integración/publicación.

### Integración
- [ ] Codex revisa SQL/scripts de Claude; Claude revisa UI/backup/sync de Codex.
- [ ] Integrar solo commits aprobados, resolver conflictos con revisión del diff.
- [ ] Suite SQL/Docker/navegador aislados; no usar PC del local como laboratorio.
- [ ] Preparar candidato y pedir autorización concreta para publicar y/o aplicar migraciones.

Registro C02: docs/estabilidad/C02-ENTREGA-CODEX.md. Rulings y límites incluidos; revisión de Claude pendiente.

### C02c — H4
- [x] Reproducir el defecto con pruebas nuevas antes de modificar producto.
- [x] Separar pausa global y reintento por operación; conservar SQLSTATE en errores de texto.
- [x] Probar lectura antes de reenvío tras caída, conservando backoff, scope y exclusión acotada.
- [x] Repetir sondas de Claude y suite local.
- [ ] Nueva revisión de Claude antes de integrar o publicar.
Entrega: docs/estabilidad/C02C-RESPUESTA-H4.md.

### C02d — H5
- [x] Reproducir U1 de Claude y nuevas regresiones antes del cambio.
- [x] Alternar ruta preferida tras pausa global.
- [x] Separar contador de fallos de backend del presupuesto de errores de operación.
- [x] Comprobar H4, H5, caída completa, mismo ID y recuperación.
- [x] Suite: 790 casos, 784 aprobados, 6 SQL/Docker omitidos.
- [ ] Nueva revisión de Claude antes de integrar o publicar.
Entrega: docs/estabilidad/C02D-RESPUESTA-H5.md.

### C02e — H6
- [x] Reproducir el silencio de una operación fallida con backend parcialmente sano.
- [x] Diagnóstico durable y aviso único con contexto y éxito intermedio válidos.
- [x] Integrar conteo e indicación en panel sin cambiar estados financieros.
- [x] Recuperación, recarga, reintento y permisos de resolución comprobados.
- [x] Suite final: 796 casos; 790 aprobados, 6 SQL/Docker omitidos; seis recorridos de navegador.
- [ ] Nueva revisión de Claude antes de integrar o publicar.
Entrega: docs/estabilidad/C02E-RESPUESTA-H6.md.
