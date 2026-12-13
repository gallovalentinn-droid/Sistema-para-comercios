# REV115 (candidato): escaneo y memoria por CUIT en el lector de facturas

Segunda entrega (r2), para revisión independiente. **No está publicado.** No hubo push, migraciones, escrituras en producción ni llamadas a IA.

- Rama: `claude/lector-ean-cuit`
- Base: `623ca9e1196d646cc6b8a50207210cd087282aa5` (REV113), igual a `origin/main` al 2026-12-13
- Identidad: `packageRevision: 115`, edición `2026-12-13-rev115-lector-ean-cuit-r2`, caché `…rev115-r2`

| Commit | Contenido |
|---|---|
| `1439aaf` | Corrección 1: escaneo |
| `b4107bd` | Corrección 2: memoria por CUIT |
| `2713372` | Identidad, service worker, manifiesto y pruebas con el número de revisión |
| `4037f46` | Informe de la primera entrega |
| `b79f592` | Segunda entrega: pruebas, antes de corregir |
| `bca35d6` | R1: contradicciones entre variantes |
| `b03cb76` | R2: proveedores con la misma clave |
| `46057f6` | Identidad r2, service worker y manifiesto |

El manifiesto queda alineado solo en los commits de identidad: los intermedios no se publican sueltos.

Se usó 115 porque 114 está reservado por el candidato de identidad de maestros, que parte de la misma base. El que se publique segundo debe rehacerse sobre el otro y regenerar el manifiesto.

## Segunda entrega: respuesta a la revisión de Codex

El escaneo no se tocó: su código y el del emparejador son idénticos a los ya revisados.

### R1. Variantes

Confirmado: las cinco pruebas de Codex fallaban sobre `4037f46` y ahora pasan.

Se eliminó `rev115DescripcionCompatible` y su umbral. Lo recordado por nombre se elige solo si se cumple todo esto:

1. La lectura actual, hecha sin la memoria, no identifica con seguridad otro producto.
2. Todo lo que dice la factura está en el nombre del producto o en un texto con el que ya se compró.
3. La factura nombra por completo al producto o a uno de esos textos. «COCA COLA 2LT» no alcanza para elegir «Coca Cola Zero 2 L».
4. Medidas, números, talles y unidades por paquete no se contradicen.

Las reglas 2 a 4 funcionan aunque la variante nueva no esté en el catálogo. También se comparan datos que el emparejador descarta como ruido: «sin azúcar», «con gas» y la letra de «Vitamina C».

Se aceptan plurales y abreviaturas («GTAS CHOC», «LCHE ENT», «S/GAS»). Una letra cambiada, como PAPAS y PIPAS, no confirma.

Si algo no coincide, la fila queda pendiente y nada se guarda bajo el CUIT hasta confirmar la compra. La pantalla dice «Encontramos una diferencia», ofrece las opciones, marca «Lo que se cargó antes» y agrega «Buscar otro producto».

### R2. Proveedores

`proveedorConOtroCuitEnCompras` ahora agrupa los nombres con `rev70ClaveProveedor`, la misma clave con la que se recuperan las asociaciones. Pide confirmación si en las compras ese grupo figura:

- con otro CUIT; o
- sin CUIT y escrito de otra forma, salvo que ese nombre ya haya figurado con el CUIT actual.

También lee las compras viejas que solo guardan el comprobante en el motivo. Para eso se extrajo `comprobanteDeCompra`, que ahora usa además el control de facturas duplicadas, con el mismo comportamiento.

Lo confirmado bajo el CUIT conserva la prioridad.

### Medición de R1

Se recordó cada producto con un código y se leyó una factura con ese mismo código y otra descripción, con los 94 nombres y 95 textos de `evaluacion-emparejador-REV77`:

| | Primera entrega | Segunda entrega |
|---|---:|---:|
| Pares de nombres mal elegidos (17.484 lecturas) | 98 | 0 |
| Combinaciones de producto y texto de factura mal elegidas | 128 | 0 |
| Textos correctos reconocidos sin preguntar | 94 de 95 | 67 de 95 |

El costo son 28 preguntas más sobre 95. Es el caso menos favorable: la memoria solo conocía el nombre del producto. Si el texto de la factura se repite, coincide exacto y no pregunta por la descripción.

### Encontrado, no corregido: el mismo problema con lo ya guardado bajo el CUIT

Si un código ya está confirmado bajo el CUIT y el proveedor lo reutiliza para otra variante, el lector elige la anterior sin preguntar. Pasa en los cuatro pares de Codex, y también en las facturas sin CUIT cuando el código está guardado por nombre. **Ya ocurre en la base `623ca9e`**; esta rama no lo agrega. No se cambió porque el pedido era mantener esa prioridad.

## Corrección 1: escaneo

**Causa.** El buscador de la revisión comparaba con `p.codigo` y `p.codigoBarras`, que no existen: el catálogo guarda `ean`. Además sumaba puntos a las sugerencias de la IA sin mirar lo escrito. Resultado reproducido en la pantalla: se escaneaba el código de un producto y aparecía otro.

| Entrada | Ahora |
|---|---|
| Código exacto | Muestra solo a su dueño; Enter lo elige |
| Código repetido | Muestra todos; Enter no decide |
| Código archivado | Lo informa y no ofrece crear otro |
| Código desconocido (8 a 14 dígitos) | Lo informa y ofrece «Crear producto con el código …» |
| Código corto propio, p. ej. `225` | Primero el exacto, después los nombres |
| Texto | Búsqueda por nombre |

- Compara texto exacto, con los ceros iniciales.
- El código del proveedor nunca se copia como código de barras.
- El producto nuevo tiene un campo «Código de barras (opcional)», visible y editable. Bloquea un código ya usado por otro producto, uno archivado u otra fila nueva, y se vuelve a controlar al confirmar.
- Si el dígito de control no cierra, avisa sin bloquear, porque hay códigos propios.
- El borrador conserva el código.

**Cambio menor en la búsqueda por nombre:** una sugerencia de la IA ya no aparece si lo escrito no coincide con su nombre. Entre las que coinciden sigue teniendo prioridad.

## Corrección 2: memoria por CUIT

**Causa.** Con CUIT válido, la memoria se buscaba solo bajo esa clave. Lo guardado antes por nombre dejaba de encontrarse por código.

**Orden:** 1) CUIT; 2) nombre anterior **exacto**; 3) otros proveedores, igual que antes.

Lo recuperado por nombre nunca hereda el bulto: si se contaba por caja, se vuelve a confirmar. Si antes se cargaba el pack completo, no pasa solo a unidades.

No elige y pide confirmación, con las opciones a la vista, cuando:

| Motivo | Situación |
|---|---|
| `proveedor` | Las compras cargadas muestran que puede ser otro proveedor (ver R2) |
| `codigo-texto` | Código y descripción apuntan a productos distintos |
| `lectura` | La factura identifica con seguridad otro producto |
| `descripcion` | Código conocido con una descripción que no coincide por completo |
| `presentacion` | Código conocido con otra medida, número o paquete |
| `codigo-distinto` | Descripción conocida que antes tenía otro código |
| `otro-proveedor` | Solo coincide el texto y otro proveedor lo usa para otro producto |

Al confirmar la compra se guarda bajo el CUIT, como ya ocurría. No se migra, modifica ni borra ninguna asociación anterior.

## Resultados

**Verificado localmente**

- Suite completa: 979 pruebas, 973 pasan, 0 fallan, 6 omitidas.
- Navegador a 1366, 768 y 390 px: `browser-lector-escaneo-ean.cjs` y `browser-lector-memoria-cuit.cjs` pasan. El segundo ahora recorre el cambio de variante y «La Estrella» / «Estrella».
- Otros diez recorridos de navegador, del lector y de pantallas relacionadas, pasan.
- `lector-rev115-regresion` es el archivo de Codex sin cambios. `lector-memoria-contradicciones` agrega 37 casos: 35 fallaban antes de corregir. Los otros dos controlan que se mantengan las abreviaturas y la prioridad del CUIT.
- El bloque del emparejador es idéntico al de la base, así que su precisión no cambia.

**Ocho pruebas de navegador fallan, también en la base.** Buscan controles de la tabla que el rediseño ocultó: `auditoria-r3-rev84`, `auditoria-rev84`, `bultos-codigos`, `cifras-rev96`, `costos-rev84`, `presentacion-rev86`, `recuperacion`, `revision-rev84`. Se repitieron en ambas versiones con esa tabla visible: cinco pasan completas, y `cifras-rev96`, `costos-rev84` y `recuperacion` se cortan en el mismo punto en las dos. No se corrigieron.

**Pruebas existentes modificadas**

- `lector-memoria-nombre-anterior`: la medida contradictoria ahora se informa con el motivo `presentacion`; la fila sigue pendiente.
- Siete archivos: número de revisión 113 → 115.
- `beta-lector-emparejador-rev70`: la expresión que fija la llamada admite un argumento más.
- `beta-compras-navigation` y `beta-lector-finanzas-rev80`: su entorno simulado incorpora las funciones nuevas.

**No probado**

- Seis pruebas SQL que necesitan Docker, que estaba apagado. Esta entrega no toca SQL.
- Lector de códigos físico y teléfono real: se simularon teclado y tamaño de pantalla.
- Beta pública: corresponde después de publicar.
- Facturas reales con IA.

## Riesgos y límites

1. **CUIT ilegible después de guardar por CUIT.** Si la próxima foto no permite leerlo, lo guardado solo bajo el CUIT no se encuentra por código. Ya ocurría y no se amplió el alcance.
2. **Proveedores distintos con la misma clave.** Se detectan solo si hay compras cargadas que lo muestren. La memoria no guarda el nombre original, así que sin ese antecedente deciden el código y la descripción.
3. **Más confirmaciones al principio.** Es deliberado; ver la medición de R1. Cada confirmación queda guardada bajo el CUIT.
4. **Ceros iniciales.** Un mismo código guardado con 12 y con 13 dígitos se trata como dos códigos.
5. **Lectores que terminan con Tab.** Muestran el resultado, pero no lo eligen; se necesita Enter.
6. **Carga manual sin IA.** Su buscador es otro y no se modificó.

## Para revisar con más atención

- `rev115ContradiceDescripcion` y `rev115Rasgos`: qué cuenta como diferencia.
- `proveedorConOtroCuitEnCompras`: el criterio para compras anteriores sin CUIT.
- `comprobanteDeCompra`: lo comparte el control de facturas duplicadas.
- `rev86AplicarStockAutomatico`: la salida temprana por `bultoAnterior`.
- `catalogSearch`, dentro de `revisionFacturaUX`.

## Reversión

- **Antes de publicar:** no integrar la rama.
- **Solo el escaneo:** `git revert 1439aaf`.
- **Solo la memoria:** `git revert --no-commit b03cb76 bca35d6 b79f592 b4107bd`.
- Después de cualquiera de las dos, `node tools/actualizar-integridad.cjs`. Se probaron por separado: sin conflictos y con las pruebas del lector aprobadas.
- **Ya publicado:** publicar la reversión con un número de revisión mayor, para que los equipos actualicen la caché.
- No hay datos que revertir. Lo confirmado mientras tanto queda guardado con el formato de siempre.
