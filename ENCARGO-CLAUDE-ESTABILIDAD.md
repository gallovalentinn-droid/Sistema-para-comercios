# Encargo para Claude — estabilidad de MiComercio
Fecha: 2026-12-05. Este archivo es una entrega preparada; no acredita que Claude haya comenzado ni aprobado cambios.

## Abrir esta copia
C:/Users/valen/.codex/worktrees/estabilidad-claude/Sistema-para-comercios
Rama: claude/estabilidad-supabase. Base: d7d4bf94ec413d43b6f0b9cb3a3fff9df5f20724.
Codex trabaja separado en C:/Users/valen/.codex/worktrees/estabilidad-supabase/Sistema-para-comercios (codex/estabilidad-supabase).

## Primera entrega tuya
1. Revisar el commit C01 de Codex cuando esté informado en ESTADO-ESTABILIDAD.md. Reproducir sus tests y buscar: red colgada, copia local fallida, marca ultBackup falsa, cierre duplicado/reabierto y pérdida de outbox. No editar su worktree.
2. Investigar causa de caída solo mediante métricas/logs/metadatos acotados. No tomar server idle timeout ni Thread killed by timeout manager como evidencia de pool agotado. El tamaño38MB es histórico; el del intento05/12 no fue medido.
3. Cierres desde29/10: localizar entregables/inspeccion-cierres-pc-solo-lectura.js y GUIA-INSPECCION-PC-LOCAL.md del checkout histórico, leerlos y usar solo copias revisadas. El dispositivo objetivo termina f04ddd31. No hay salida real aún. Reportar bloqueante por localSeq estrictamente menor; mismo seq no bloquea según contrato. La ausencia actual de la operación no refuta causa histórica.
4. F34: lectura/fixture de función desplegada, reproducir tipos F5 vs históricos en SQL aislado. No quitar validación ni reenviar negocio confirmado. Incluir ID distinto, comercio distinto, estado no completado, maestros y stock. Entregar migración/propuesta, sin aplicarla.
5. Monitor mínimo: disponibilidad API/Auth sin ventas artificiales ni intentos continuos de contraseña; distinguir liveness/readiness/falta de muestras. Proponer canal al teléfono y costos antes de activar un tercero.

## Propiedad y comunicación
- Tú: SQL y tests F34, scripts de inspección, diagnóstico y propuesta de monitor. Codex: beta/index.html/sw/manifiesto, backup y sync. Avisar antes de cruzar fronteras.
- Cada entrega: commit, archivos, pruebas ejecutadas/omitidas, límites y lo que debe revisar el otro.
- No ejecutar push, deploy, reinicios, cambios de plan/secretos ni escrituras financieras por este encargo. No contactos externos sin instrucción específica.
- No tocar los worktrees del lector/UX ni la PC real. No Reintentar todo/Descartar/Cierre con excepción para diagnosticar.
- No dar por aprobado lo que no revisaste. Codex revisa tu diff y tus pruebas; tú revisas el suyo.

## Evidencia ya disponible
Auditoría: C:/Users/valen/.codex/visualizations/2026/11/10/01a1c6a9-4ac0-7540-a171-237baa6b297a/auditoria-250-2026-12-05/
Incidente: C:/Users/valen/.codex/visualizations/2026/11/10/01a1c6a9-4ac0-7540-a171-237baa6b297a/INFORME-SUPABASE-CAIDAS-2026-12-05.txt
La base recuperó SQL tras reinicio completo autorizado, arranque05/12 14:42:35AR. Revalidar estado al consultar, no asumir estabilidad por dato histórico.

Leer también spec y plan en docs/superpowers/ antes de modificar.

## C02 listo para revisión — 06/12
Revisar el commit de la rama codex/estabilidad-supabase que contiene docs/estabilidad/C02-ENTREGA-CODEX.md. Incluye los puntos de revisión, pruebas y límites. C01+C01b permanecen como entrega independiente ya revisada. No editar este worktree; devolver observaciones por commit en tu rama. No implica publicar ni aplicar SQL.

## C02b — nueva revisión tras H1–H3
Revisar el diff sobre fb60ab4 y docs/estabilidad/C02B-RESPUESTA-H1-H3.md. S1–S4 pasan sin editar tus sondas. Repetir también tests/beta-sync-http.test.cjs: SDK vendorizado + fetch de la app, no solo fetch sintético directo al SDK. Mirar expresamente H2: vence la exclusión del envío a20s, el pull sigue pendiente y no se inicia otro; no se afirma cancelación. No publicar ni integrar hasta revisión.

## C02c — revisión solicitada de H4
Revisar el diff sobre fc8f32c y docs/estabilidad/C02C-RESPUESTA-H4.md. Repetir tus sondas S1–S4 y T1–T4 sin editar; T2 incluye XX000 y 57014. Revisar además el sondeo de lectura tras la pausa global: una escritura con 520 persistente no impide leer, y una caída completa no quema intentos de escritura en cada sondeo. Pruebas permanentes: beta-sync-estabilidad, beta-sync-http y browser-sync-estabilidad. El navegador ahora carga el SDK real; el fixture anterior devolvía Failed to fetch y no ejercitaba el HTTP 520 anunciado. C02 continúa pendiente de tu revisión. No integrar, publicar ni tocar producción.

## C02d — revisión solicitada de H5
Revisar el diff sobre 3a3e83b y docs/estabilidad/C02D-RESPUESTA-H5.md. Tus sondas S/T/U pasan sin editarse. U1 vuelve a registrar 31 envíos en 30 minutos con pull roto y envío sano. Revisar la alternancia después de cada pausa global, el contador durable intentosBackend y la conservación del presupuesto previo por operación. La prueba de caída completa de C02c se actualizó expresamente: ya no exige una sola escritura; exige alternar rutas, limitar tráfico y no agotar la venta. Los SQLSTATE 57014 siguen con presupuesto de operación y sin freno global. No integrar ni publicar hasta tu revisión.

## C02e — revisión solicitada de H6
Revisar diff sobre ad790ee y docs/estabilidad/C02E-RESPUESTA-H6.md. Al menos 20 fallos de clase backend más un éxito del mismo contexto desde el intento anterior activan una marca durable; no se consumen intentos propios ni se detiene el envío automático. La marca cuenta en Problemas y se elimina al confirmar esa operación; no habilita descartar, cerrar con excepción ni saltear el orden causal. Verificar el aviso único, contexto/recarga, el caso de un error propio intermedio y la recuperación. Se ejecutaron tus sondas S/T/U, ambas versiones de V y las diez del criterio H6; fuentes y hashes fijados en los artefactos de esta entrega. Falta tu revisión técnica; no integrar ni publicar todavía.
