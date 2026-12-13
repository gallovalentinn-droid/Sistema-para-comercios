# REV115 (candidato): escaneo y memoria por CUIT en el lector de facturas

Quinta entrega (r5), para revisión independiente. **No está publicado.** No hubo push, migraciones, escrituras en producción ni llamadas a IA.

- Rama: `claude/lector-ean-cuit`
- Base: `623ca9e1196d646cc6b8a50207210cd087282aa5` (REV113), igual a `origin/main` al 2026-12-13
- Identidad: `packageRevision: 115`, edición `2026-12-13-rev115-lector-ean-cuit-r5`, caché `…rev115-r5`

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
| `0f02915` | Informe de la segunda entrega |
| `0aa918d` | Tercera entrega: pruebas, antes de corregir |
| `bb93acc` | R3: códigos ya confirmados |
| `8d5e232` | R4: escrituras equivalentes |
| `abc7ab1` | Identidad r3, service worker y manifiesto |
| `b6f659a` | Informe de la tercera entrega |
| `42d63b8` | Cuarta entrega: pruebas, antes de corregir |
| `48449c7` | R5: asociaciones heredadas |
| `3e02773` | Identidad r4, service worker y manifiesto |
| `784b3b0` | Informe de la cuarta entrega |
| `409b398` | Quinta entrega: pruebas, antes de corregir |
| `a38ef8f` | R6: alcance de las excepciones |
| `c94e6f0` | Identidad r5, service worker y manifiesto |

El manifiesto queda alineado solo en los commits de identidad: los intermedios no se publican sueltos.

Se usó 115 porque 114 está reservado por el candidato de identidad de maestros, que parte de la misma base. El que se publique segundo debe rehacerse sobre el otro y regenerar el manifiesto.

## Quinta entrega

### R6. Alcance de las excepciones confirmadas

Una excepción es la decisión de mantener un producto aunque la factura diga otra cosa. Confirmado: 2 de las 6 pruebas de Codex fallaban sobre `784b3b0` y ahora pasan las 6. No se agregaron reglas de reconocimiento.

**Causa.** La fila era `ok:<texto>`, sin el código. Valía para cualquier artículo del proveedor con esa descripción.

**Ahora** la fila es `ok:<código>:<texto>`, dentro del mismo comercio y proveedor, y guarda el producto. Ejemplo: `ok:cod:1045:agua norte sin gas 500 ml`. Si la factura no trae código, queda `ok::<texto>`.

| Situación | Resultado |
|---|---|
| Mismo código, texto y producto | Automático |
| Mismo texto, código desconocido | Pregunta |
| Mismo texto, otro código ya confirmado | Usa el producto de ese código si la factura lo describe, o si tiene su propia excepción |
| Había código y ahora no, o al revés | Pregunta |
| Otra medida, o cambia la cantidad por caja | Pregunta por el producto o por el stock, como antes |
| El código pasa a otro producto | La excepción anterior no vale |
| Otro proveedor u otro comercio | No se comparte |

Al limitar el alcance aparecieron dos casos más, también corregidos:

1. **Dos códigos con el mismo texto.** La memoria guarda un solo producto por texto, así que 1045 y 9988 se habrían pisado y preguntado en cada compra. Ahora cada código conserva el suyo. Solo se aplica si hay una excepción de por medio: en el resto, código y texto de productos distintos siguen preguntando.
2. **Excepción corregida que revivía.** Sin código en la factura, una excepción ya corregida volvía a valer si después otro código aceptaba la misma. Al corregir, ahora se reemplaza.

**Límites de la tabla.** La clave admite 220 caracteres. Si no entra, no se recorta, para no confundir dos artículos: se vuelve a preguntar en cada compra y la sincronización sigue funcionando. El código ocupa hasta 40 caracteres, así que solo afecta a descripciones muy largas.

Las filas `ok:<texto>` de r4 no se usan. Esa versión nunca se publicó.

### Guardado en PostgreSQL

Docker estaba apagado. Se usó un PostgreSQL 18.4 portátil y local, con `tests/sql-lector-memoria-rev115.cjs`. Ejecuta la sincronización del HTML contra la tabla, las restricciones, el trigger y los permisos de `REV71-ALIAS-FACTURA.sql` y `REV84-LECTOR-MEMORIA.sql`. Con y sin CUIT:

- La excepción se guarda y otro equipo la recupera. Otro código, o ninguno, pregunta.
- Dos códigos con el mismo texto conservan cada uno su producto.
- Una clave de 220 caracteres entra. Una de 221 la rechaza la base, y la app no la envía.
- El otro comercio no recibe nada. Una persona ajena no lee, y sin permiso no se escribe.

La misma prueba falla con r4. No pasa por la API de Supabase ni por su versión de PostgreSQL: eso sigue sin validar.

### Medición de R6

Las mediciones de R3 y R5 se repitieron y dan igual que en r4, incluidos los 95 de 95 textos confirmados y los 82 de 95 nuevos.

## Cuarta entrega

### R5. Asociaciones heredadas incorrectas

Confirmado: 6 de las 16 pruebas de Codex fallaban sobre `b6f659a` y ahora pasan las 16. El escaneo y el bloque del emparejador no cambiaron.

**Causa.** Un texto idéntico ya confirmado decidía solo, salvo que el emparejador reconociera otro producto con certeza. Entre «con gas» y «sin gas» el emparejador duda, porque descarta esas palabras.

**Ahora** un texto confirmado que no describe al producto recordado se vuelve a preguntar si:

1. lo contradice de forma explícita: los dos textos informan el mismo dato con valores distintos; o
2. corresponde a otro producto del catálogo, porque la lectura lo reconoce o porque la factura lo describe por completo aunque la lectura dude.

| Contradicción explícita | Ejemplo |
|---|---|
| Con / sin | Con gas y sin gas; con azúcar y sin azúcar |
| Letra o talle | Vitamina C y E; pañal M y G |
| Número o paquete | 400 y 600; x20 y x10 |
| Envase | Lata y botella |
| Una sola palabra cambiada | Entera y descremada; Original y Zero; sabores y marcas |

Las medidas distintas ya se preguntaban. Ahora también se muestra lo recordado.

Si un texto solo abrevia, omite o agrega, se sigue eligiendo solo: «ARTICULO VARIOS», «SPEED UNL 473 X6».

**La decisión se recuerda.** Si la persona corrige, la asociación cambia al confirmar la compra. Si mantiene el producto anterior, se guarda una fila más en la misma tabla y no se le vuelve a preguntar por ese artículo (alcance corregido en R6). No hace falta migración: respeta las restricciones actuales, y las versiones anteriores ignoran esa fila. Deja de valer si el texto pasa a otro producto.

**Segundo camino corregido.** Un texto guardado por error también servía para avalar otra redacción: «AGUA NORTE S/GAS 500CC» se aceptaba como «con gas» porque antes se había guardado «SIN GAS 500 ML». Esos textos ya no cuentan como evidencia.

No se borra ni se migra memoria, y las compras anteriores no se tocan.

### Medición de R5

Se dejó que REV113 eligiera y guardara mal, y se leyó esa memoria con cada versión. Son 12.211 combinaciones de producto y texto ajeno, con los mismos datos de `evaluacion-emparejador-REV77`. Da igual con y sin CUIT.

| | REV113 | r3 | r4 |
|---|---:|---:|---:|
| Error heredado que sigue, con el producto correcto cargado | 12.211 | 1.860 | 100 |
| De esos, entre productos parecidos | 143 de 143 | 22 de 143 | 1 de 143 |
| Error heredado que sigue, sin el producto correcto cargado | 12.211 | 12.211 | 8.378 |
| De esos, entre productos parecidos | 143 de 143 | 143 de 143 | 69 de 143 |
| Textos legítimos ya confirmados, automáticos | 95 de 95 | 95 de 95 | 95 de 95 |
| Descripciones correctas nuevas, automáticas | 95 de 95 | 82 de 95 | 82 de 95 |

No hubo pérdida de reconocimiento frente a r3. El cruce de R3 se repitió y sigue en 0 elecciones equivocadas.

**Lo que no se puede detectar.** Si el producto correcto no está cargado y los textos difieren en varias palabras, un error heredado es igual a un nombre propio del proveedor. «FERNANDO COLA» guardado como «Fernando Forte» es legítimo en las pruebas existentes; «FIDEOS LUCHETTI TIRABUZON» guardado como «Fideos Matarazzo Tallarin» no lo sería. Cargar el producto correcto permite detectar casi todos.

## Tercera entrega

El escaneo y el bloque del emparejador no cambiaron.

### R3. Códigos ya confirmados

Hay una sola regla para los tres caminos: código confirmado bajo el CUIT, código guardado por nombre en facturas sin CUIT y transición de nombre a CUIT.

**Un código conocido decide solo mientras la factura describa al producto recordado.**

| Situación | Resultado |
|---|---|
| Mismo código y texto ya confirmado | Automático |
| Abreviatura, otro orden o unidad equivalente | Automático |
| Otro sabor, marca, tamaño, talle, dosis o atado | Pregunta |
| Variante que todavía no está en el catálogo | Pregunta; se puede buscar, escanear o crear |
| Código y texto confirmados para productos distintos | Pregunta |
| Otra cantidad por caja | Conserva el producto y pregunta cómo contar el stock |

Al preguntar no se hereda el bulto, y la asociación cambia recién al confirmar la compra. Las compras anteriores no se tocan.

Decisiones para revisar:

1. **Texto guardado por error.** Reemplazado por R5 en la cuarta entrega.
2. **Cantidad por caja.** Antes, si cambiaba de 6 a 12, el stock podía calcularse solo aunque la persona contara por pack. Ahora se confirma. En la segunda entrega, además, se perdía el producto elegido.
3. **Productos por kilo.** El peso de cada envase puede variar sin que se pregunte por el producto.
4. **Facturas sin CUIT.** Si ese nombre ya compró con dos CUIT distintos, deben coincidir código, texto y producto.
5. **Palabras pegadas.** La segunda entrega aceptaba «COCACOLAZERO» como abreviatura de «Coca». Se cerró antes de ampliar el reconocimiento.

### R4. Los 28 casos que preguntaban

Se recuperaron 15 y quedan 13. En 24 de los 28, la lectura hecha sin la memoria llegaba por su cuenta al mismo producto.

| Causa | Casos | Recuperados | Qué se hizo |
|---|---:|---:|---|
| Envase o rubro que el catálogo agrega: «Lata», «Botella», «Cigarrillo», «Snack» | 7 | 7 | Se puede omitir si la lectura sin memoria coincide |
| Variante básica omitida: «Original», «Clásico» | 4 | 4 | Igual. «CHEETOS QUESO» omitía además «Snack» |
| Abreviatura o escritura: TTO, DDL, LA SERENISIMA, «al» | 4 | 4 | Equivalencias exactas |
| Abreviatura ambigua: CC, L.FINO, V.MANAOS | 3 | 0 | Una inicial puede ser otra palabra; el tercero agrega «S/GAS», que el catálogo no dice |
| Palabra comercial de más o de menos: UNLIMITED (2), PREMIUM, CELESTE, ULTRA REFINADA, CONCENTRADO, APERITIVO | 7 | 0 | Pueden separar productos |
| Información insuficiente: falta «70gr» o «x20» | 2 | 0 | El dato puede cambiar el producto |
| Ambigüedad real: RET (retornable) | 1 | 0 | Puede ser otra presentación |


Ninguno de los 28 era por orden ni por unidades equivalentes: eso ya se reconocía. Los que quedan preguntan una vez; después de confirmar, el mismo texto es automático.

### Comparación de versiones

Se recordó cada producto con un código y se leyó otra descripción con ese código, usando los 94 nombres y 95 textos de `evaluacion-emparejador-REV77`. «Mal elegidas» son combinaciones distintas.

| | REV113 | r2 | r3 |
|---|---:|---:|---:|
| **Código bajo CUIT, o por nombre sin CUIT** (dan igual) | | | |
| Pares de nombres mal elegidos | 5.394 | 5.394 | 0 |
| Textos de otro producto mal elegidos | 6.817 | 6.817 | 0 |
| Descripciones correctas automáticas | 95 de 95 | 95 de 95 | 82 de 95 |
| **Transición de nombre a CUIT** | | | |
| Pares de nombres mal elegidos | 3 | 0 | 0 |
| Textos de otro producto mal elegidos | 3 | 0 | 0 |
| Descripciones correctas automáticas | 91 de 95 | 67 de 95 | 82 de 95 |
| **Texto ya confirmado, en los tres caminos** | 95 de 95 | 95 de 95 | 95 de 95 |

Los 95 de 95 anteriores no eran precisión: el código elegía siempre, sin mirar la descripción. El cruce es exhaustivo y artificial, así que esas cantidades no representan la frecuencia real de errores.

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
| `asociacion` | Texto ya confirmado que contradice al producto recordado o corresponde a otro (ver R5) |
| `presentacion` | Código conocido con otra medida, número o paquete |
| `codigo-distinto` | Descripción conocida que antes tenía otro código |
| `otro-proveedor` | Solo coincide el texto y otro proveedor lo usa para otro producto |

Al confirmar la compra se guarda bajo el CUIT, como ya ocurría. No se migra, modifica ni borra ninguna asociación anterior.

## Resultados

**Verificado localmente**

- Suite completa: 1.173 pruebas, 1.167 pasan, 0 fallan, 6 omitidas.
- Pruebas de Codex, con los archivos sin cambios: 6 de 6 en `lector-alcance-confirmacion` (en r4 fallaban 2), 16 de 16 en `lector-memoria-heredada`, 27 de 27 en `lector-codigo-confirmado` y 5 de 5 en `lector-rev115-regresion`.
- `lector-alcance-excepcion` agrega 22 casos; 12 fallaban antes de corregir.
- Guardado de las excepciones en PostgreSQL local (ver R6).
- `lector-asociacion-heredada` agrega 65 casos; 61 fallaban antes de corregir.
- `lector-codigo-conocido` agrega 58 casos; 35 fallaban antes de corregir.
- Navegador a 1366, 768 y 390 px: pasan el escaneo, la memoria por CUIT y el recorrido nuevo `browser-lector-codigo-conocido.cjs`. Este último se hace con y sin CUIT, hasta confirmar la compra, y controla stock, costo, cantidad por caja, escaneo, alta desde la diferencia y asociaciones heredadas, tanto corregidas como mantenidas, y con otro código o sin código.
- Otros diez recorridos de navegador, del lector y de pantallas relacionadas, pasan.
- El bloque del emparejador es idéntico al de la base, así que su precisión no cambia.

**Ocho pruebas de navegador fallan, también en la base.** Buscan controles de la tabla que el rediseño ocultó: `auditoria-r3-rev84`, `auditoria-rev84`, `bultos-codigos`, `cifras-rev96`, `costos-rev84`, `presentacion-rev86`, `recuperacion`, `revision-rev84`. Se repitieron en ambas versiones con esa tabla visible: cinco pasan completas, y `cifras-rev96`, `costos-rev84` y `recuperacion` se cortan en la misma línea en las dos. No se corrigieron.

**Pruebas existentes modificadas**

- `lector-asociacion-heredada` (propia, de r4): la clave esperada ahora incluye el código.
- `lector-memoria-contradicciones`: un caso espera el motivo `asociacion` en lugar de `lectura`.
- `beta-lector-emparejador-rev70`, `lector-memoria-nombre-anterior` y `lector-tamano-variable`: un caso en cada una daba por bueno un código con cualquier descripción, o esperaba el aviso anterior. Ahora exigen que pregunte y ofrezca lo recordado.
- `lector-memoria-nombre-anterior`: la medida contradictoria ahora se informa con el motivo `presentacion`; la fila sigue pendiente.
- Siete archivos: número de revisión 113 → 115.
- `beta-lector-emparejador-rev70`: la expresión que fija la llamada admite un argumento más.
- `beta-compras-navigation` y `beta-lector-finanzas-rev80`: su entorno simulado incorpora las funciones nuevas.

**No probado**

- Seis pruebas SQL que necesitan Docker, que estaba apagado. Esta entrega no cambia SQL.
- Lector de códigos físico y teléfono real: se simularon teclado y tamaño de pantalla.
- Excepciones contra Supabase: se probaron en PostgreSQL local.
- Beta pública: corresponde después de publicar.
- Facturas reales con IA.

## Riesgos y límites

1. **CUIT ilegible después de guardar por CUIT.** Si la próxima foto no permite leerlo, lo guardado solo bajo el CUIT no se encuentra por código. Ya ocurría y no se amplió el alcance.
2. **Proveedores distintos con la misma clave.** Se detectan solo si hay compras cargadas que lo muestren. La memoria no guarda el nombre original, así que sin ese antecedente deciden el código y la descripción.
3. **Más confirmaciones al principio.** Ahora también con códigos que antes decidían siempre. Cada una se responde una vez por texto y proveedor.
   - Si el proveedor imprime en la descripción un dato que cambia en cada factura, como un lote o un vencimiento, preguntará cada vez. No se midió con facturas reales.
4. **Errores heredados que no se detectan.** Ver «Lo que no se puede detectar», en la cuarta entrega.
5. **Medidas distintas.** Si la persona mantiene un producto cuya medida no coincide con la factura, se le pregunta en cada compra, como en REV113.
6. **Ceros iniciales.** Un mismo código guardado con 12 y con 13 dígitos se trata como dos códigos.
7. **Lectores que terminan con Tab.** Muestran el resultado, pero no lo eligen; se necesita Enter.
8. **Carga manual sin IA.** Su buscador es otro y no se modificó.

## Para revisar con más atención

- `rev115ContradiccionExplicita`: qué contradice a un texto ya confirmado.
- `rev115ClaveRevisado` y `rev70RecordarRevision`: alcance y guardado de cada excepción.
- `rev70BuscarEnMemoria`: cuándo decide el código si el texto apunta a otro producto.
- `REV115_OMISIBLES`: la lista de palabras que se pueden omitir.
- `rev115ContradiceDescripcion` y `rev115Rasgos`: qué cuenta como diferencia.
- `proveedorConOtroCuitEnCompras`: el criterio para compras anteriores sin CUIT.
- `comprobanteDeCompra`: lo comparte el control de facturas duplicadas.
- `rev86AplicarStockAutomatico`: la salida temprana por `bultoAnterior`, ahora también si cambia la cantidad por caja.
- `catalogSearch`, dentro de `revisionFacturaUX`.

## Reversión

- **Antes de publicar:** no integrar la rama.
- **Solo el escaneo:** `git revert 1439aaf`.
- **Solo la quinta entrega:** `git revert --no-commit a38ef8f 409b398`. Vuelve el problema de R6.
- **Cuarta y quinta:** `git revert --no-commit a38ef8f 409b398 48449c7 42d63b8`. Las filas `ok:` que se hayan guardado quedan sin uso.
- **Toda la memoria:** `git revert --no-commit a38ef8f 409b398 48449c7 42d63b8 8d5e232 bb93acc 0aa918d b03cb76 bca35d6 b79f592 b4107bd`.
- Después de cualquiera de las cuatro, `node tools/actualizar-integridad.cjs`. Se probaron por separado: sin conflictos y con las pruebas del lector aprobadas.
- **Ya publicado:** publicar la reversión con un número de revisión mayor, para que los equipos actualicen la caché.
- No hay datos que revertir. Lo confirmado mientras tanto queda guardado en la tabla de siempre.
