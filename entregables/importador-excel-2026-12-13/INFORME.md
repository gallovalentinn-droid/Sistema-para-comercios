# REV116: códigos de barras al importar Excel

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
- **Sin cambios:** la lectura de precios, costos, stock, vencimientos y demás columnas.

## Verificado localmente

- Pruebas nuevas: 11 en `tests/importar-codigos-excel.test.cjs`. Antes fallaban 9.
- Pantalla: `tests/browser-importar-codigos-excel.cjs` a 1366, 768 y 390 px. Elige el archivo, reasigna la columna, confirma, busca el producto y vuelve a abrir la plantilla descargada. Falla con el código publicado y pasa con este.
- Recorridos existentes de productos y presentaciones: aprobados.
- Suite completa: 929 pruebas, 923 pasan, 0 fallan, 6 omitidas por Docker.

```powershell
node --test tests/importar-codigos-excel.test.cjs
node tests/browser-importar-codigos-excel.cjs
```

**No probado:** archivos de comercios reales, Excel de escritorio, lector físico ni la beta pública.

## Hallazgo grave sin corregir: precios y stock

La misma lectura afecta a los números. Como se pidió mantener la interpretación de precios, **no lo cambié**. Medido con la biblioteca incluida y la función real `numImportacion`:

| Celda de Excel | Formato | Se importa como |
|---|---|---|
| 1500 | Miles sin decimales (`1.500` en pantalla) | **1,5** |
| 1500 | `$` con miles, sin decimales | **1,5** |
| 1250000 | Miles sin decimales | Número inválido |
| 1,25 | Tres decimales (kilos) | **1250** |
| 0,25 | Tres decimales (kilos) | **250** |
| 1500 | General, o con dos decimales | 1500 |

La corrección sería leer el número guardado en la celda para costo, precio y stock, y dejar igual los textos y el CSV.

## Para la integración

- **REV115:** una fusión de prueba solo choca en la identidad de build, el manifiesto y sus pruebas. El código del importador y el del lector se unen solos. REV114 no se comprobó. El número 116 se puede cambiar según el orden de publicación.
- **Productos ya cargados con `7.7909E+12`:** esta corrección no los modifica. Al volver a importar el Excel, la pantalla pide elegir a qué producto corresponde cada uno. Falta medir cuántos hay.
- **`0779…` y `779…`:** la importación los sigue comparando como textos distintos. Corresponde a la clave normalizada que diseña Codex.

## Reversión

Volver a REV113. No cambia datos guardados ni su estructura.
