# REV115 (candidato): escaneo y memoria por CUIT en el lector de facturas

Para revisión independiente. **No está publicado.** No hubo push, migraciones, escrituras en producción ni llamadas a IA.

- Rama: `claude/lector-ean-cuit`
- Base: `623ca9e1196d646cc6b8a50207210cd087282aa5` (REV113), igual a `origin/main` al 2026-12-13
- Identidad: `packageRevision: 115`, edición `2026-12-13-rev115-lector-ean-cuit-r1`, caché `…rev115-r1`

| Commit | Contenido |
|---|---|
| `1439aaf` | Corrección 1: escaneo |
| `b4107bd` | Corrección 2: memoria por CUIT |
| `2713372` | Identidad, service worker, manifiesto y pruebas con el número de revisión |

El manifiesto se regenera recién en el tercero: los dos primeros no se publican sueltos.

Se usó 115 porque 114 está reservado por el candidato de identidad de maestros, que parte de la misma base. El que se publique segundo debe rehacerse sobre el otro y regenerar el manifiesto.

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
| `proveedor` | Las compras cargadas muestran ese nombre con otro CUIT |
| `codigo-texto` | Código y descripción apuntan a productos distintos |
| `descripcion` | Código conocido con una descripción ajena |
| `codigo-distinto` | Descripción conocida que antes tenía otro código |
| `otro-proveedor` | Solo coincide el texto y otro proveedor lo usa para otro producto |

Al confirmar la compra se guarda bajo el CUIT, como ya ocurría. No se migra, modifica ni borra ninguna asociación anterior.

## Resultados

**Verificado localmente**

- Suite completa: 937 pruebas, 931 pasan, 0 fallan, 6 omitidas.
- Navegador a 1366, 768 y 390 px, con teclado y Enter: `browser-lector-escaneo-ean.cjs` y `browser-lector-memoria-cuit.cjs` pasan.
- Las pruebas nuevas se corrieron primero contra el código sin corregir: la del escaneo falló y, en la memoria por nombre, fallaron 11 de 14.
- El bloque del emparejador es idéntico al de la base, así que su precisión no cambia.

**Ocho pruebas de navegador fallan, también en la base.** Buscan controles de la tabla que el rediseño ocultó: `auditoria-r3-rev84`, `auditoria-rev84`, `bultos-codigos`, `cifras-rev96`, `costos-rev84`, `presentacion-rev86`, `recuperacion`, `revision-rev84`. Se repitieron en ambas versiones con esa tabla visible: cinco pasan completas, y `cifras-rev96`, `costos-rev84` y `recuperacion` se cortan en el mismo punto en las dos. No se corrigieron.

**Pruebas existentes modificadas**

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
2. **Mismo nombre con dos CUIT.** Se detecta solo si las compras cargadas en el equipo ya guardaron el otro CUIT. Sin ese antecedente decide la coincidencia de código y descripción.
3. **Más confirmaciones al principio.** Algunas filas que antes se elegían solas por texto ahora preguntan una vez si el código cambió.
4. **Ceros iniciales.** Un mismo código guardado con 12 y con 13 dígitos se trata como dos códigos.
5. **Lectores que terminan con Tab.** Muestran el resultado, pero no lo eligen; se necesita Enter.
6. **Carga manual sin IA.** Su buscador es otro y no se modificó.

## Para revisar con más atención

- `rev115BuscarPorNombreAnterior` y `rev115DescripcionCompatible`: el umbral de «la mitad de las palabras» es una decisión mía.
- `rev86AplicarStockAutomatico`: la salida temprana por `bultoAnterior`.
- `catalogSearch`, dentro de `revisionFacturaUX`.

## Reversión

- **Antes de publicar:** no integrar la rama.
- **Una sola corrección:** `git revert b4107bd` o `git revert 1439aaf`, y después `node tools/actualizar-integridad.cjs`. Se probó cada una por separado: sin conflictos y con las pruebas del lector aprobadas.
- **Ya publicado:** publicar la reversión con un número de revisión mayor, para que los equipos actualicen la caché.
- No hay datos que revertir. Lo confirmado mientras tanto queda guardado con el formato de siempre.
