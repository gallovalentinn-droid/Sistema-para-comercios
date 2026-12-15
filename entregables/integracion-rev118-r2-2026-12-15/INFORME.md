# REV118 r2: integración con la recuperación del catálogo (REV117 publicada)

REV118 ahora contiene la REV117 publicada. **No se publicó nada, no se aplicaron migraciones y no se consultó producción.**

- Rama: `claude/integracion-rev115-rev116`, local.
- Unión: `14ec43c`, con padres `38741cf` (REV118 anterior) y `5a088c8` (REV117 publicada, recuperación del catálogo).
- Contiene: REV114 (`9f05f8a`), REV115 r5 (`b7cdd7d`), REV116 r4 (`67952de`) y `5a088c8`. Lo comprobé con `git merge-base --is-ancestor 5a088c8 HEAD`.
- No contiene: el margen parcial (`35fbc81`), la caja de cigarrillos (`e4f39ac`) ni el catálogo maestro.
- Identidad: revisión **118**, edición `2026-12-15-rev118-integracion-r2`, caché `micomercio-beta-6.0.0-f6-rc2-rev118-r2`. La edición y la caché son nuevas, para no confundir esta candidata con la anterior.

## Conflictos

Los diez conflictos eran solo de versión: la app, el service worker, el manifiesto y siete pruebas de identidad. Los resolví a favor de REV118. El resto de `5a088c8` entró sin cambios:

- el arreglo de `f32PullV4` (el alcance de la revisión distingue catálogo vacío de cargado, y solo se marca revisado si la revisión terminó);
- sus dos pruebas (`beta-v4-local-recovery.test.cjs` y `browser-catalogo-recuperacion.cjs`);
- su documento `docs/estabilidad/REV117-RECUPERACION-CATALOGO.md`.

La prueba del aviso de actualización ahora también exige que un equipo con REV117 vea REV118. El manifiesto de integridad está regenerado y verificado: 50 archivos.

## Pruebas obligatorias

Todo **verificado localmente**, con datos inventados.

| Punto | Resultado |
|---|---|
| Suite completa | 1.234 pruebas: 1.228 pasan, 0 fallan, 6 omitidas (necesitan Docker) |
| SQL local de REV114 (identidad de maestros) | 86 criterios: 85 pasan, 1 omitido, igual que antes de esta unión |
| SQL local del lector | Memoria por CUIT 1/1, REV84 1/1, cupo concurrente 1/1 |
| 878 productos y 135 operaciones pendientes | Se recuperan los 878, visibles y guardados. Las 135 operaciones quedan idénticas. A 1366 y 390 px |
| Error temporal de conexión | Pasa. Ver abajo |
| Comercio vacío de verdad | Pasa, sin descargas repetidas. Ver abajo |
| Productos creados en otro equipo e importados | Pasa (`browser-identidad-rev118`): se actualizan, sin duplicarse |
| Identidad de productos y clientes | Pasa, con una nube simulada que rechaza duplicados |
| Lector, memoria por CUIT y escaneo EAN | Pasan (`browser-lector-memoria-cuit`, `browser-lector-escaneo-ean`, `browser-lector-codigo-conocido`, `browser-integracion-rev118`) |
| XLS, XLSX y CSV | Pasan (`browser-importar-codigos-excel`, `browser-importar-numeros`, suite) |
| Actualización desde REV113 (`623ca9e`) | Ofrece REV118, borra la caché anterior y conserva los datos |
| Actualización desde la REV117 publicada (`5a088c8`) | Igual que desde REV113 |
| Sin conexión | Con el servidor apagado, la app abre con el importador y los mismos datos, partiendo de las dos versiones |
| Reversión | Publicar el código anterior con un número mayor actualiza los equipos y conserva los datos, partiendo de las dos versiones |

### Recuperación del catálogo, escenario por escenario

Prueba nueva: `tests/browser-catalogo-recuperacion-rev118.cjs`. Reemplaza Supabase dentro de la página y cuenta cada consulta. En los cuatro escenarios hay 135 operaciones pendientes sintéticas, y al final siguen idénticas.

- **Error temporal en el recuento.** El ciclo con error no rompe nada y no marca el catálogo como revisado. El ciclo siguiente lo recupera: 878 productos.
- **Error temporal en la descarga.** El ciclo falla y la recuperación queda marcada como pendiente, también en el almacenamiento local. Al reintentar, aun después de reabrir la app, se retoma sin volver a contar y descarga los 878 productos una sola vez.
- **Comercio vacío de verdad.** Hace un recuento en el primer ciclo (4 consultas livianas, sin traer filas) y ninguno en los siguientes. Al reabrir la app cuenta una vez más. Nunca descarga el catálogo.
- **Recuperación y ciclos siguientes.** Descarga los 878 productos una sola vez. El ciclo siguiente hace un único recuento liviano, porque el catálogo pasó de vacío a cargado. Después, ninguno.

En todos los casos quedan 878 identificadores distintos, sin duplicados, y los mismos 878 en el almacenamiento local.

Las 8 consultas de páginas que aparecen en cada ciclo son la sincronización normal de las tablas maestras, que existía antes y no trae filas si no hay cambios.

**Comparación con la versión publicada:** corrí la misma prueba sobre `5a088c8`. La salida es idéntica, consulta por consulta. La integración no cambia el comportamiento de la recuperación.

### Movimientos

La recuperación de ventas reaplica las operaciones con sus mismos identificadores, así que no duplica importes ni stock. Lo cubren las pruebas de `beta-v4-local-recovery.test.cjs` que vienen de versiones anteriores, que siguen pasando; las de esta unión no tocaron esa lógica.

## Navegador comparado con la versión publicada

Corrí todos los recorridos de navegador a 1366 y 390 px sobre la candidata y sobre `5a088c8`.

| | Corridas | Pasan | Fallan |
|---|---|---|---|
| Publicada (`5a088c8`) | 116 | 100 | 16 |
| Candidata (`14ec43c`) | 134 | 118 | 16 |

- **Las 16 fallas son exactamente las mismas en las dos:** 8 recorridos viejos del lector (`browser-lector-auditoria-rev84`, `-auditoria-r3-rev84`, `-bultos-codigos`, `-cifras-rev96`, `-costos-rev84`, `-presentacion-rev86`, `-recuperacion`, `-revision-rev84`), en los dos tamaños. Buscan controles que el rediseño ocultó. Hay que actualizarlos o retirarlos.
- Ningún recorrido que pasa en la publicada falla en la candidata.
- Los 9 recorridos que existen solo en la candidata pasan en los dos tamaños (18 corridas).

## Procedimiento de reversión

Esta versión no trae migraciones ni cambia datos guardados. Volver atrás es solo cambiar el código.

**Antes de publicar:** no hacer nada. La rama es local y `origin/main` sigue en `5a088c8`.

**Después de publicar, si hay que volver:**

1. Volver al código de **`5a088c8`**, no al de REV113. REV113 no tiene la recuperación del catálogo.
2. Cambiarle el número por uno **mayor que el de cualquier versión publicada o candidata**. Hoy el 119 lo usa la candidata de la caja de cigarrillos, así que la vuelta atrás debería ser **120** o mayor. Un número menor no se ofrece a los equipos.
3. Cambiar juntos `packageRevision` y `packageEdition` en `beta/index.html`, la caché en `beta/sw.js`, el manifiesto (`node tools/actualizar-integridad.cjs`) y las pruebas de identidad.
4. Correr la suite y `browser-actualizacion-version.cjs`, y publicar.

La prueba hace este camino con el número siguiente: desde REV118, los equipos reciben el código de `5a088c8` publicado con otro número y conservan los datos. Las excepciones de la memoria de facturas que guardó REV118 quedan sin uso en la versión anterior, que no las lee.

## No verificado

- La beta pública: esta versión no está publicada.
- La computadora real del comercio afectado y sus 135 operaciones reales.
- Un celular físico.
- Supabase real y la lectura de facturas con IA real.

Al publicar hay que repetir allí la recuperación, un escaneo, una importación y una segunda compra por factura.

## Repetir las pruebas

```powershell
node --test --test-reporter=tap tests/*.test.cjs
```

```powershell
node tests/browser-catalogo-recuperacion-rev118.cjs
```

```powershell
$env:ANTERIOR='5a088c8'; node tests/browser-actualizacion-version.cjs
```
