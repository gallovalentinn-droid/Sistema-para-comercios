# REV117 — recuperación de catálogo vacío

14/12/2026. Corrección preparada por pedido del usuario ante un catálogo vacío en Productos y Vender y 135 operaciones para revisar.

## Evidencia y límites

El servidor conserva 878 productos activos. La cuenta mantiene su membresía de dueño y licencia activas. Sus consultas incrementales de productos devuelven HTTP200 sin novedades con un cursor posterior a la última modificación. La captura muestra catálogo vacío. No se leyó IndexedDB del equipo afectado ni los errores de sus 135 operaciones: la causa que vació ese catálogo y la causa de dichas operaciones siguen sin determinarse.

## Defectos reproducidos y corrección

- La revisión de completitud se ejecutaba una vez por usuario/comercio. Si el catálogo se vaciaba después, el mismo proceso no volvía a revisarlo. Ahora distingue catálogo vacío y cargado para repetir la revisión al cambiar de estado.
- Si el recuento fallaba, se marcaba el alcance como revisado. Ahora se vuelve a intentar en otro ciclo.
- Se reutiliza la recuperación existente: descarga con los mismos identificadores, persistencia antes de avanzar el cursor y conservación de conflictos diferidos. No cambia la cola ni ejecuta reintentos masivos.

La revisión de un comercio genuinamente vacío no se repite en todos los ciclos. No se hacen recuentos nuevos en cada ciclo de un catálogo estable. La transición tras una recuperación puede causar una comprobación adicional.

## Verificación

- Las dos regresiones nuevas fallaron antes del arreglo; pasan después. Otra prueba protege el caso de comercio realmente vacío.
- Suite completa: 921 casos, 915 aprobados, 6 omitidos por SQL/Docker, cero fallos. Una ejecución intermedia falló por una expectativa de revisión antigua y otra por restricción de localhost; se corrigió la expectativa y se repitió la suite con localhost disponible.
- Navegador, 1366 y 390: catálogo vacío tras primer pull, cursor avanzado, 135 operaciones sintéticas en revisión. Recupera 878 productos visibles y durables en IndexedDB y conserva las 135 operaciones idénticas. Se ejercitan el pull de maestros, mapeo y persistencia reales; fuente remota, autoridad y pull operativo simulados. No acredita recuperación del equipo real.
- Regresiones de sincronización, respaldo y cierre en ambos anchos aprobadas. Backend simulado y red externa bloqueada, sin ventas reales.
- Integridad: 50 archivos. REV117 y caché rev117-r1; se evita usar revisiones 114–116 reservadas por otros candidatos locales.

## Operación

Publicar permite que el equipo tome el arreglo. La recuperación real requiere que actualice la aplicación. No borrar almacenamiento ni restaurar copias sobre la cola pendiente. La corrección no resuelve ni descarta automáticamente las 135 operaciones; sus errores deben examinarse por separado. No hay migraciones, secretos ni cambios de existencias en el servidor.
