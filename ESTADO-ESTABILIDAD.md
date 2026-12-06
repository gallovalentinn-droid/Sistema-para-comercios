# Estado de estabilidad

Base: d7d4bf9, REV110. Producción sin cambios de esta tarea.

## C01 — Codex
Implementado localmente en la rama codex/estabilidad-supabase. Claude aprobó el alcance de 919edae en su revisión 9f8be14; la corrección O1 posterior requiere revisión nueva.

- backupAuto guarda en IndexedDB y no envía, consulta ni elimina snapshots remotos.
- ultBackup avanza solo si se confirma la copia local. No se borran snapshots existentes ni operaciones pendientes.
- El cierre espera la copia local; ya no espera su envío remoto. Si falla la copia, avisa sin reabrir ni duplicar el cierre.
- La lectura de respaldos históricos permanece. No hay un nuevo respaldo externo ni una restauración integral acreditada por este cambio.
- Identidad local: 2026-12-05-estabilidad-local-r2. No es una publicación nueva.

## Verificación ejecutada
- Base: 730 casos; 724 pasan, 6 SQL omitidos, 0 fallos.
- Regresiones nuevas antes del cambio: 7 fallan y 2 pasan; después pasan las 9.
- Suite final: 739 casos; 733 pasan, 6 SQL omitidos, 0 fallos. No se ejecutó la suite SQL en Docker.
- Navegador aislado: contención del respaldo y cierre, ambos a 1366 y 390; cuatro ejecuciones aprobadas, sin ventas reales ni peticiones externas.
- Integridad: 50 archivos. Se normalizó en el manifiesto un checksum heredado CRLF/LF de SQL; no se modificó esa migración.
- Log: C:/Users/valen/.codex/visualizations/2026/11/10/01a1c6a9-4ac0-7540-a171-237baa6b297a/estabilidad-c01-final-2026-12-05.log

## Próximo control
Claude revisó C01 en su commit 9f8be14. Ahora debe revisar la corrección O1 del HEAD de codex/estabilidad-supabase antes de integrar.
C02 (backoff y coordinación push/pull) queda después de esa revisión. Diagnóstico de la causa de caída, cierres pendientes y F34 siguen abiertos.

No se hizo push, deploy, SQL de producción, reinicios ni llamadas pagas.

## C01b — observación O1 de Claude
Reproducida con su sonda y tres regresiones nuevas: deepCopy lanza, guardar lanza y guardar rechaza asincrónicamente. Antes del cambio, dos regresiones fallaban y la tercera generaba un rechazo no manejado.

La creación del snapshot queda protegida: ante error devuelve false y conserva la fecha. Tras confirmar la copia, un fallo síncrono o asíncrono de guardar se registra como metadato pendiente y devuelve true, porque la copia sí existe. No vuelve a pedir el cierre por un error del respaldo. La escritura de IndexedDB sin respuesta sigue fuera de este alcance (O2).

Las cifras de C01 anteriores son históricas; la verificación de C01b se registra en docs/estabilidad/C01B-RESPUESTA-O1.md.

## Revisión cruzada L02–L04 (05/12)
Claude aprobó C01b (489816a) en c91c6c7. Codex revisó su entrega 135c59d: ver docs/estabilidad/REVISION-L02-L04-CODEX.md. Cálculo de cierres y corrección de tipos F34 comprobados en el alcance documentado; se devuelven R1–R5 sobre monitor, guarda SQL e identificación del equipo. No se integraron ni aplicaron las propuestas. La publicación de C01+C01b sigue pendiente de autorización; no se mezcló con F34/monitor.

## Cierre de revisión R1–R5
Revisado Claude 609869e: puntos cerrados en local; ver docs/estabilidad/REVISION-L02-L04-CODEX-R2.md. Aprobación técnica de propuestas para despliegue controlado, no activación. F34 requiere un solo despliegue a la vez; la transacción no serializa DDL concurrente. Verificación propia: 23 pruebas pasan, una SQL omitida, y comprobación SQL independiente en PostgreSQL 18.4. Sin producción. C02 sigue pendiente.

## C02 implementado — 06/12
Control de backoff compartido, pull retenido y coordinación push/pull en local. Ver docs/estabilidad/C02-ENTREGA-CODEX.md. Resultado final: 759 casos, 753 pasan, 6 SQL/Docker omitidos; seis recorridos de navegador aprobados; integridad 50. Edición local r3. Revisión de Claude pendiente antes de integrar C02; C01+C01b ya aprobados siguen siendo publicables por separado con autorización. No hubo publicación, SQL ni otras modificaciones de producción. La entrega documental 3fe84ee de Claude fue contrastada: solo documentación/comentarios.

## C02b — respuesta H1–H3, 06/12
fb60ab4 no fue aprobado por Claude. Se reprodujeron sus cuatro sondas fallando y se corrigieron H1–H3 en local. Ver docs/estabilidad/C02B-RESPUESTA-H1-H3.md. Ahora S1–S4 pasan; suite772:766pasan,6SQL/Dockeromitidos; seis recorridos de navegador aprobados; integridad50. SDK real en pruebas con HTTP520/522/503/544 sintéticos. Edición local r4. H2 limita a20s la exclusión del envío, no cancela un pull: después puede coexistir con push, con un solo pull pendiente. Esa elección y el diff requieren nueva revisión de Claude. Sin publicación ni cambios de producción.

## C02c — H4, 06/12 (pendiente de revisión de Claude)
Claude cerró H1–H3 pero no aprobó C02b (fc8f32c): H4 reproducido. Se separan reintentos por operación de la pausa compartida y, tras una caída, se da turno a una lectura antes de reenviar escrituras. Así una ruta rota no monopoliza la recuperación. Ver docs/estabilidad/C02C-RESPUESTA-H4.md. Edición local r5, sin producción. Suite: 787 casos, 781 pasan, 6 SQL/Docker omitidos. La prueba de navegador anterior usaba el SDK simulado del fixture; se corrigió para cargar el bundle real y comprobar HTTP 520 y SQLSTATE. Los resultados históricos de C02b no acreditaban ese trayecto en navegador.

Verificación final: seis recorridos de navegador aprobados a 1366 y 390; SDK real con respuestas simuladas. Integridad: 50 de 50 hashes. C02c requiere revisión de Claude.

## C02d — H5, 06/12 (pendiente de revisión de Claude)
Claude aprobó la corrección H4 de C02c, pero encontró H5 (revisión a1706ec): una lectura fallida impedía enviar ventas. Se reprodujo antes del cambio. Tras una pausa global, el turno siguiente corresponde a la otra ruta: un fallo del pull cede al envío y uno del envío a la lectura. Los fallos de backend se registran en intentosBackend y ya no gastan el presupuesto de errores de la operación; siguen guardados ID, error y próxima fecha de reintento. Sin liberar operaciones históricas.
Ver docs/estabilidad/C02D-RESPUESTA-H5.md. Edición local r6. Suite: 790 casos, 784 aprobados y 6 SQL/Docker omitidos. Focal: 48/48. Sondas de Claude: S 4/4, T 5/5 y U 4/4. C02 sigue sin aprobación de integración o publicación. Producción sin cambios.

Verificación final C02d: seis recorridos de navegador aprobados a 1366 y 390; integridad 50 de 50 y diff sin errores. Revisión de Claude pendiente.

## C02e — H6, 06/12 (pendiente de revisión de Claude)
Se agrega diagnóstico persistente para una operación con al menos 20 fallos de backend y un éxito válido del mismo contexto desde su intento anterior. Un aviso al entrar, indicador «para revisar» y detalle en el panel; sigue reintentable y con el mismo ID. No se cambia F33_PROBLEM_STATES ni se habilitan descarte, cierre con excepción o adelantamientos por esa marca. Se limpia al confirmar esa operación.
Ver docs/estabilidad/C02E-RESPUESTA-H6.md. Edición local r7. Suite final: 796 casos, 790 aprobados, 6 SQL/Docker omitidos. Seis recorridos de navegador aprobados a 1366 y 390, con SDK real y respuestas simuladas. Revisión de Claude pendiente; sin publicación ni cambios de producción.
