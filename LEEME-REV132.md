# REV132 · Dos pestañas del mismo perfil

Rama local basada en REV130 (bceb159). No incluye el traspaso entre navegadores de REV131.

## Reproducción en REV130

En el mismo contexto de Chrome, dos pestañas recibieron el mismo turno y el contador 501. Las dos registraron una venta con ese número. En el segundo ensayo se cerró el turno en la primera pestaña y después se vendió en la segunda. IndexedDB terminó con el cierre registrado y el turno abierto a la vez.

## Comportamiento de REV132

El navegador reserva una única pestaña operativa de la beta por origen y perfil mediante Web Locks, antes del ingreso o la restauración de la sesión. La pestaña secundaria explica dónde continuar. Para cambiar de pestaña hay que terminar el cobro, esperar la confirmación del guardado, cerrar la anterior y elegir «Volver a intentar». Esta acción carga una página nueva. No se intenta tomar el control por tiempo de inactividad.

El bloqueo también alcanza la pantalla de ingreso. Si el navegador no ofrece Web Locks, se informa el problema y no se habilitan operaciones. No se necesita internet si la aplicación ya está instalada y el navegador admite el bloqueo.

La protección no abarca otros perfiles, navegadores, dispositivos ni pestañas antiguas que sigan ejecutando REV130. Antes de una eventual puesta en uso hay que terminar los cobros y actualizar todas las pestañas antiguas. No borrar datos locales. Una interrupción forzada durante una escritura pendiente no equivale a un guardado confirmado.

## Verificación local

- `node tests/browser-dos-pestanas-rev132.cjs` comprueba arranque simultáneo, recarga, falta de Web Locks, tickets consecutivos y conservación del cierre.
- `node tests/browser-transferencia-dos-pestanas.cjs` comprueba recuperación o cancelación de un cobro manual que no llegó a guardarse.
- `node tests/browser-actualizacion-version.cjs` con ANTERIOR=bceb159 comprueba la actualización desde REV130, la apertura sin red y la vuelta en el laboratorio.
- `node --test tests/*.test.cjs` con MP_SQL_TEST y PESO_SQL_TEST en true incluye las pruebas de Docker.
