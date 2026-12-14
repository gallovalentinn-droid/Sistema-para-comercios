# REV116 r2: códigos, precios y stock al importar Excel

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
- Con formato de porcentaje, 50 % se importa como 0,5. Antes era 50.
- Una celda con error de Excel (`#N/A`, `#DIV/0!`) se sigue leyendo como vacía, igual que antes. En un producto nuevo, un costo con error queda en 0.

## Verificado localmente

- `tests/importar-codigos-excel.test.cjs`: 17 pruebas, 6 nuevas en r2. Las 6 fallaban antes. En la de texto y CSV, lo que fallaba era el HTML con extensión `.xls`.
- `tests/browser-importar-numeros.cjs`: la prueba de Codex, sin cambios de contenido. Fallaba en 1366, 768 y 390 px; ahora pasa en los tres.
- `tests/browser-importar-codigos-excel.cjs`: suma XLS y XLSX, columna reasignada, producto existente, celda vacía, cero y fecha. Compara la vista previa con lo guardado. Aprobado en los tres tamaños.
- Recorridos existentes de productos y presentaciones: aprobados.
- Suite completa: 935 pruebas, 929 pasan, 0 fallan, 6 omitidas por Docker.

```powershell
node --test tests/importar-codigos-excel.test.cjs
node tests/browser-importar-numeros.cjs
node tests/browser-importar-codigos-excel.cjs
```

**No probado:** archivos de comercios reales, Excel de escritorio, lector físico ni la beta pública.
## Para la integración

- **REV115:** una fusión de prueba solo choca en la identidad de build, el manifiesto y sus pruebas. El código del importador y el del lector se unen solos. REV114 no se comprobó. El número 116 se puede cambiar según el orden de publicación.
- **Productos ya cargados con `7.7909E+12`:** esta corrección no los modifica. Al volver a importar el Excel, la pantalla pide elegir a qué producto corresponde cada uno. Falta medir cuántos hay.
- **Precios y stock ya importados mal:** esta corrección no los modifica. Falta medir cuántos hay. Al volver a importar el mismo Excel se corrigen el precio y el costo, pero el stock se reemplaza por el de la planilla.
- **`0779…` y `779…`:** la importación los sigue comparando como textos distintos. Corresponde a la clave normalizada que diseña Codex.

## Reversión

Volver a REV113. No cambia datos guardados ni su estructura.
