# REV118: identidad de maestros (REV114), lector de facturas (REV115) e importador de Excel (REV116)

Las tres quedaron unidas en una sola versión. **No se publicó nada.**

- Rama: `claude/integracion-rev115-rev116`, local.
- Une `9f05f8a` (REV114), `b7cdd7d` (REV115 r5) y `67952de` (REV116 r4). No incluye REV117 ni el catálogo maestro.
- Número **118**, porque 114 a 117 ya los usan otras versiones candidatas.

## Base publicada y REV114

| Versión | Estado |
|---|---|
| Publicada | REV113, `623ca9e`. Confirmado en el entorno público el 14/12 |
| REV114 (`9f05f8a`) | Revisada y apta, sin publicar. **Ahora incluida** en `322911a` |

**Procedencia de REV114, comprobada antes de unir:**

- Sale del paquete privado entregado, con su huella SHA-256 correcta.
- Es un único commit sobre REV113 (`623ca9e`), con 11 archivos.
- El volcado de esquema antiguo no está en la rama ni en su historial. Lo busqué por contenido y por nombre.

**Por qué es necesaria:** sin REV114, importar un Excel sobre un producto creado en otro equipo falla al sincronizar (`23505 productos_pkey`). Lo reprodujo la prueba nueva contra la integración anterior (`7d4d937`). Con REV114 pasa.

**Identidad de productos y clientes** (`browser-identidad-rev118.cjs`, 1366 y 390 px, con una nube simulada que rechaza duplicados):

- Importar un Excel sobre un producto que nació en la nube lo actualiza, sin duplicarlo.
- Editar un cliente sincronizado conserva su identidad.
- Una compra por factura y su memoria apuntan al producto correcto.
- Un segundo equipo ve lo mismo.

Los criterios propios de REV114 también pasan contra PostgreSQL local: 85 de 86, con 1 omitida.

## Conflictos resueltos

Todos los conflictos fueron de identidad de versión. Cada lado conserva exactamente sus líneas y no hay funciones duplicadas. La app, el service worker, el manifiesto y las pruebas quedaron en REV118.

## Las nueve verificaciones

Todo **verificado localmente**, con datos inventados.

| # | Punto | Resultado |
|---|---|---|
| 1 | Escaneo EAN | Pasa a 1366 y 390 px. Un producto importado con ceros adelante se encuentra al escanearlo |
| 2 | Memoria de facturas | La segunda compra se reconoce con y sin CUIT. También contra un PostgreSQL local: guardado, otro equipo y permisos |
| 3 | Contradicciones | El mismo código con otra variante no se carga solo: pregunta |
| 4 | XLS, XLSX y CSV | Los tres formatos dan los mismos productos |
| 5 | Precios, costos y cantidades | Llegan exactos, con decimales y formato de miles |
| 6 | Costos desproporcionados | Avisa en la vista previa y antes de importar |
| 7 | Sin conexión y caché | Ver abajo |
| 8 | Suite y navegador | Suite: 1.231 pruebas, 1.225 pasan, 0 fallan, 6 omitidas por Docker. Navegador, repetido con REV114: 130 corridas, 114 pasan; las 16 que fallan son las mismas que en REV113 |
| 9 | Volver atrás | Probado, ver abajo |

**Actualización y sin conexión**, con el service worker real:

- REV113 ofrece REV118, no actualiza durante una venta, borra la caché anterior y conserva los datos.
- Con el servidor apagado, la app abre con el importador disponible y los mismos datos.

**Recorridos de navegador:** 8 recorridos viejos del lector fallan a 1366 y 390 px. Fallan los mismos 8 en la versión publicada, porque buscan controles que el rediseño ocultó. Los recorridos nuevos del lector cubren la pantalla actual. Esos 8 hay que actualizarlos o retirarlos.

## Cómo volver atrás

No hay datos que restaurar ni migraciones. Las versiones anteriores ignoran las excepciones nuevas de la memoria.

- **Antes de publicar:** descartar la rama.
- **Después de publicar:** sacar el código de REV113 con número **119** o mayor. La prueba lo hizo: los equipos actualizan y conservan los datos. Un número menor no se ofrece.

## No verificado

Beta pública, celular físico, facturas reales con IA y sincronización con Supabase. Al publicar hay que repetir allí el escaneo, una importación y una segunda compra.

## Repetir las pruebas

```powershell
node tests/browser-integracion-rev118.cjs
```

```powershell
node tests/browser-actualizacion-version.cjs
```
