# REV116 r4: códigos, precios y stock al importar Excel

Candidato para revisión independiente. **No se publicó nada, no hay migraciones y no se tocó producción.**

- Rama: `claude/importador-excel`, local
- Base: `623ca9e` (REV113, lo publicado). No incluye REV114, REV115 ni el catálogo maestro.
- El lector de facturas no cambió.

## El problema

Excel suele guardar los códigos de barras como número. El importador leía el texto que muestra la celda, y 7790895000997 llegaba como `7.7909E+12`. Se aceptaba sin avisar. Reproducido en la pantalla de importación con el código publicado.

## Qué cambió

| En la columna elegida como código | Antes | Ahora |
|---|---|---|
| Número 7790895000997 | `7.7909E+12` | `7790895000997` |
| Número con formato de miles o decimales | `7,790,895,000,997` | `7790895000997` |
| Texto con cero adelante | Se conserva | Se conserva |
| Número con formato `00000000000000` | `07790895000997` | `07790895000997` |
| Texto `7,79E+12` (CSV guardado desde Excel) | Se aceptaba | No se importa y se explica |
| Número de 16 dígitos o más | Se aceptaba | No se importa: Excel solo guarda 15 |
| CSV con `7790895000997,00` | Con los decimales | `7790895000997` |

- **Reasignar columnas:** funciona con cualquier columna que se elija después. Al volver a la anterior se lee como antes.
- **Ceros perdidos:** no se agregan. Si a un código de 9 a 11 dígitos parece faltarle un cero, la vista previa sugiere compararlo con el envase. No bloquea. Es una pista: un código interno puede dar ese aviso por casualidad.
- **Filas con código perdido:** no piden otras decisiones ni traban las demás.
- **Códigos internos:** `ART-15`, `12E5` o `1E10` se leen igual.
- **Plantilla:** ahora es un Excel, con códigos de 13 dígitos y la columna en formato Texto hasta la fila 1.000. Antes era un CSV que, al abrirlo y guardarlo con Excel, perdía los códigos.
- **Sin cambios:** vencimientos, nombres, rubros y proveedores.

## r2: precios, costos y cantidades

El importador leía los números con el formato de la celda. Excel entrega 1500 con miles como `1,500` y la app lo tomaba como 1,5. El valor equivocado llegaba al producto guardado. Reproducido en pantalla con la prueba de Codex.

| Celda numérica | Antes | Ahora |
|---|---|---|
| 1500 con miles o con `$` | 1,5 | 1500 |
| 1250000 con miles | Número inválido | 1250000 |
| 1,25 con tres decimales | 1250 | 1,25 |
| 0 que el formato muestra como guion | Número inválido | 0 |
| −1500 con formato contable `(1,500)` | 1,5 | No se importa: negativo |
| Fecha en una columna de números | Un número cualquiera | No se importa y se explica |

- Vale para costo, precio, stock, stock mínimo y stock deseado, en XLS y XLSX, con cualquier columna que se elija.
- Una celda vacía no pisa datos. Un cero escrito sí se importa.
- El CSV y las celdas de texto se interpretan igual que antes.
- **Texto o HTML con extensión `.xls`:** vale lo que está escrito. En el HTML, `1.500` se importaba como 1,5 y el código de barras se redondeaba. El texto se leía bien y se sigue leyendo bien.
- **Vista previa:** muestra el valor exacto que se guarda, con coma decimal. Una celda inválida aparece como `—`.

**A tener en cuenta**

- Se guarda el valor original de la celda, no el que muestra. Si una fórmula da 1234,5678 y Excel muestra 1.234,57, se guarda 1234,5678 y la vista previa lo muestra completo.
- El servidor guarda el precio de venta con dos decimales (el costo, con cuatro). Después de sincronizar, ese 1234,5678 queda en 1234,57. Ya pasaba al cargar un precio a mano. No se cambió.

## r3: errores de Excel y porcentajes

| En costo, precio o cantidades | Antes (r2) | Ahora |
|---|---|---|
| Error de Excel (`#N/A`, `#DIV/0!`, `#VALUE!`, `#REF!` y los demás) | Se leía como vacío | No se importa |
| Porcentaje (25 %) | 0,25 | No se importa |
| `25%` escrito como texto o en CSV | 25 | No se importa |
| `#¡DIV/0!` escrito en un CSV | **0** | No se importa |

- **Mensaje:** dice la fila, la celda y qué hacer. Ejemplo: «Precio de costo (celda D2): la celda tiene un error de Excel (#N/A). Corregí la fórmula o escribí el número».
- **Número de fila:** ahora es el de la planilla. Antes quedaba corrido si había filas vacías.
- **Las demás filas continúan.** Una fila con un número inválido y un nombre ambiguo trababa toda la importación, porque pedía una decisión que no la arreglaba. Ya no la pide.
- **Cero, vacío y error** siguen siendo tres casos distintos: se importa, no pisa datos y no se importa.
- **Fuera de alcance:** un error de Excel en la columna del código o del nombre se sigue leyendo como vacío.

## r4: aviso de costo desproporcionado

Si el costo que va a quedar guardado es 100 veces el precio de venta o más, la importación avisa. **No frena la fila ni cambia importes.**

- **Dónde avisa:** en un resumen arriba de la vista previa, en cada fila y antes de confirmar. Muestra costo, precio y cuántas veces lo supera.
- **Filas después de la décima:** siempre aparecen. «Ver solo esas filas» deja a la vista las que tienen aviso y las que esperan una decisión.
- **Al confirmar:** «Revisar» vuelve a la misma planilla, con las columnas y decisiones elegidas. «Continuar igualmente» importa los valores como están.
- **Qué compara:** los valores finales. Si la celda está vacía usa lo que el producto ya tiene, y lo aclara. Si dos filas actualizan el mismo producto, vale el resultado de la última.
- **Formatos:** XLSX, XLS, CSV, TSV y texto o HTML con extensión `.xls`.
- **No avisa** con precio cero, sin costo o en filas que no se importan. En una fila que pide una decisión, avisa después de elegir.
- **Se recalcula** al cambiar columnas o decisiones.

| Costo y precio | Veces | Aviso |
|---|---:|---|
| $9.999 y $100 | 99,99 | No |
| $10.000 y $100 | 100 | Sí |
| $10.100 y $100 | 101 | Sí |
| $110 y $1,10 | 100 | Sí. La división directa da 99,99999999999999 |

**Límites**

- Un error menor, como el costo de una caja cargado como unitario, no llega a 100 veces y no se avisa.
- El aviso está solo en la importación. Editar un producto o cargar una compra no avisan.

## Verificado localmente

- `tests/importar-codigos-excel.test.cjs`: 28 pruebas: 11 de r1, 6 de r2, 5 de r3 y 6 de r4. Las de r2 y r3 fallaban antes de cada corrección. De las de r4 fallaban 5; la otra controla los casos que no deben avisar.
- `tests/importar-celdas-excel.test.cjs`: las 30 pruebas de Codex, sin cambios de contenido. Fallaban 18; ahora pasan las 30.
- 600 planillas armadas al azar, con filas vacías y errores: las 2.745 filas coinciden con su número, nombre y precio. No quedó como prueba del repositorio.
- 3.000 actualizaciones al azar, con celdas vacías y decimales: el aviso coincide siempre con el cálculo directo. No quedó como prueba del repositorio.
- Marcar los avisos de 50.000 filas suma menos de un segundo.
- 50.000 filas en XLSX: 4,2 s de lectura y análisis en esta computadora.
- `tests/browser-importar-numeros.cjs`: la prueba de Codex, sin cambios de contenido. Fallaba en 1366, 768 y 390 px; ahora pasa en los tres.
- `tests/browser-importar-codigos-excel.cjs`: suma XLS y XLSX, columna reasignada, producto existente, celda vacía, cero, fecha, error, porcentaje y aviso de costo, con revisar y continuar. Compara la vista previa con lo guardado. Aprobado en los tres tamaños.
- Recorridos existentes de productos y presentaciones: aprobados.
- Suite completa: 976 pruebas, 970 pasan, 0 fallan, 6 omitidas por Docker. No incluye pruebas que Codex tenga fuera del repositorio.

```powershell
node --test tests/importar-codigos-excel.test.cjs tests/importar-celdas-excel.test.cjs
node tests/browser-importar-numeros.cjs
node tests/browser-importar-codigos-excel.cjs
```

**No probado:** archivos de comercios reales, Excel de escritorio, lector físico ni la beta pública.

## Para la integración

- **REV115:** una fusión de prueba solo choca en la identidad de build, el manifiesto y sus pruebas. El código del importador y el del lector se unen solos. REV114 no se comprobó. El número 116 se puede cambiar según el orden de publicación.
- **Productos ya cargados con `7.7909E+12`:** esta corrección no los modifica. Al volver a importar el Excel, la pantalla pide elegir a qué producto corresponde cada uno. La cantidad se midió aparte.
- **Precios y stock ya importados mal:** esta corrección no los modifica. La cantidad se midió aparte. Al volver a importar el mismo Excel se corrigen el precio y el costo, pero el stock se reemplaza por el de la planilla.
- **`0779…` y `779…`:** la importación los sigue comparando como textos distintos. Corresponde a la clave normalizada que diseña Codex.

## Reversión

Volver a REV113. No cambia datos guardados ni su estructura.
