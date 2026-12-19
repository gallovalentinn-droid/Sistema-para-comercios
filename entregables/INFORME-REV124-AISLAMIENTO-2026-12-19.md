# Aislamiento entre comercios en la sincronización (REV124, candidata)

Fecha: 19/12/2026. Rama `claude/aislamiento-sesion`, sobre REV118 publicada (`0b0cba5`). Local, sin subir.
No se publicó nada, no se tocó producción y no se empezó la etapa 3.

## Resultado

- **REV118, la versión publicada, tiene el problema.** Si en el mismo navegador se cierra la sesión de un comercio y se abre otra, lo que el primero tenía en curso puede terminar en la pantalla, la base local y la cola del segundo.
- **La corrección lo evita en todos los recorridos probados:** productos, clientes, configuración, ventas, fiado, egresos, stock y cierres de caja; también las descargas, sin conexión, con cortes y entre dueño y empleado.
- **En el servidor no se mezcló nada**, ni siquiera con REV118.
- **No agrega consultas** con la app quieta, al guardar ni al recargar. Suma una consulta liviana de licencia cada vez que se vuelve a ingresar.

## Cuándo ocurre en REV118

Hace falta cambiar de cuenta en el mismo navegador sin recargar la página, con algo todavía en curso. Un equipo que usa siempre la misma cuenta no está expuesto. No se miró ningún equipo ni dato real: no se sabe si le pasó a algún comercio.

## Causa

La app elige la base local según la sesión abierta **en el momento de escribir**, y los datos en memoria son compartidos. Un proceso que empezó con el comercio A y sigue después de una espera trabaja sobre lo que haya abierto entonces, que puede ser B.

## Diagnóstico de la versión publicada

La prueba de Codex se adaptó para REV118, que no tiene ganancia por rubro: usa el fondo de caja (A 5.500, B 4.000).

| Prueba | REV123 r3 | REV118 | REV124 |
|---|---|---|---|
| Configuración de A aplicada en B | Sí (55 en vez de 40) | Sí (5.500 en vez de 4.000) | No |
| Producto de A en pantalla y base local de B | Sí | Sí | No |

En REV123 r3 se corrió la prueba original de Codex, sin cambios; en las otras dos, la adaptada.

Con dos comercios ficticios, sesiones reales y el Supabase de Docker, en REV118 además se vio:

- Operaciones de A copiadas a la cola de B. Se acumulan: 1, 2, 3… hasta 9 en la corrida más larga.
- La configuración de A, al enviarse desde la cola de B, es rechazada por el servidor (`ROLE_REQUIRED`) y queda reintentando.
- En algunas corridas, B abre con el fondo de caja en 0 y sin sus productos.
- Datos guardados en una base "sin usuario" después de salir.
- La operación del dueño aparece en la cola del empleado que ingresa después.
- Una descarga de A que llega tarde queda en la pantalla y en la base local de B. Fallaron las siete tablas probadas, pero como lo mezclado queda guardado, solo la primera (productos) se puede atribuir con certeza.

Las operaciones de A no se perdieron: al volver a ingresar, cada una quedó una sola vez en el servidor.

## Corrección

**1. Control de contexto.** Cada proceso recuerda el usuario, el comercio y el período de sesión en que empezó. Después de cada espera lo vuelve a comprobar; si cambió, se detiene antes de tocar pantalla, base local, cola o servidor. Son 326 esperas controladas en los módulos de sincronización, cola, configuración, licencia, permisos, copia en la nube, lectura de facturas y fotos. Además:

- Un guardado en espera queda atado a la base de quien lo pidió.
- Una fila diferida que pertenece a otro comercio se descarta.
- Cerrar sesión espera los guardados en curso, invalida los procesos anteriores y vacía la memoria, incluido el ticket sin cobrar.
- Las operaciones pendientes quedan en la base de su dueño y siguen cuando vuelve.
- Si otra pestaña ingresa con otro usuario, esta deja de sincronizar.

**2. Página nueva al cerrar sesión.** La app se recarga al salir. Es una segunda barrera; las pruebas de aislamiento se hicieron con la recarga desactivada para comprobar que la primera alcanza sola. Sin conexión y sin la app instalada en el equipo no se recarga, porque no habría qué abrir.

Una prueba automática falla si alguien agrega una espera sin control en estas funciones.

## Alta en "solo lectura" (P1)

Se reprodujo en REV118: si en esa página hubo otra sesión, el alta de un comercio nuevo se traba en el paso 1 de 7 con "Modo solo lectura". En un navegador limpio funciona. La causa es estado que dejaba la sesión anterior (`F43_CONTEXT_NOT_READY`), así que **el aislamiento lo resuelve sin otro cambio**.

## Consultas a Supabase

Mismo recorrido en las dos versiones, repetido tres veces:

| Momento | REV118 | REV124 |
|---|---:|---:|
| Primer ingreso | 79 | 79 |
| 90 segundos quieta (una medición) | 126 | 126 |
| Salir | 1 | 1 |
| Ingreso del otro comercio | 78 | 79 |
| Volver al primero | 60 | 61 |
| Recargar la página | 58 | 58 |

Un egreso dio lo mismo en ambas en cada corrida. La consulta de más es `obtener_licencia_v4`: al recargarse la página, reingresar equivale a un primer ingreso.

## Pruebas

| Prueba sobre REV124 | Resultado |
|---|---|
| Suite completa | 1.244: 1.238 bien, 0 fallas, 6 omitidas (las mismas que en REV118) |
| Integridad de archivos | Correcta, 50 archivos |
| Dos comercios en Docker, recorrido completo | 77 de 77 comprobaciones |
| Alta de un comercio nuevo después de otra sesión | 3 de 3 |
| Diferidos (prueba de Codex adaptada) | Pasa |
| Estabilidad de sincronización en navegador | Pasa |

El recorrido en Docker retiene la respuesta del servidor, cambia de comercio y recién entonces la suelta. Cubre ocho tipos de operación, siete descargas, seis operaciones sin conexión, un corte con la respuesta en camino, el reingreso del mismo usuario, dueño y empleado, el ticket sin cobrar y la recarga al salir. En cada paso busca datos del otro comercio en pantalla, memoria, base local, cola y servidor.

La app no permite cerrar sesión sin conexión; eso ya era así.

## Compatibilidad con REV123

Rama `claude/aislamiento-sobre-rev123`, que combina REV123 r3 (`fe21797`, intacta) con esta corrección, como edición 125. Los tres archivos originales de Codex (`revision-123`, `-r2` y `-r3`) pasan **sin modificarlos**. La suite da 1.309 pruebas: 1.297 bien, 0 fallas, 12 omitidas. El recorrido con dos comercios en Docker no se repitió en esta rama combinada.

## Qué se verificó y dónde

- **En código:** todas las esperas de los módulos afectados.
- **Localmente:** suite, pruebas de navegador y recorrido con sesiones reales en Docker.
- **En el entorno público:** solo que el archivo de `micomercio.ar/beta` es idéntico al REV118 analizado (misma huella SHA-256). El problema no se reprodujo en la beta pública.

## Límites y pendientes

1. **No limpia equipos ya afectados.** Un equipo que haya mezclado datos con REV118 los conserva. Propongo un diagnóstico de solo lectura que avise si hay filas u operaciones de otro comercio, antes de decidir cualquier limpieza.
2. **Otro problema, anterior y sin corregir: dueño y empleado en la misma computadora.** En Docker, la segunda persona del mismo comercio que ingresa en ese navegador ve "No pudimos abrir el comercio" (`F5_DEVICE_REVOKED`), en REV118 y en REV124. La app registra el equipo con una operación que no incluye al usuario; el servidor la da por repetida y no lo reasigna. Falta confirmar si producción tiene la misma función. Para probar el aislamiento dueño/empleado se liberó ese registro en la base ficticia.
3. **Siete pruebas de navegador del lector de facturas fallan igual en REV118.** No las causó este cambio y no se tocaron. El barrido de pruebas de navegador no se completó: quedaron sin correr las que siguen a `browser-lector-revision-rev84`.
4. Sigue pendiente permitir reparar porcentajes de ganancia dañados (P1).

## Propuesta

1. Revisión de Codex de las dos ramas.
2. Con su aprobación y la autorización del dueño del proyecto, publicar REV124 sola, antes que la ganancia por rubro: corrige un problema que ya está publicado y no necesita cambios en la base.
3. Después, repetir el cambio de comercio en la beta pública con cuentas de prueba.
4. Recién entonces, seguir con REV123 sobre esta base y la etapa 3.

La vuelta atrás es republicar el código de REV118 con un número de edición mayor. No hay datos que revertir.

## Cómo repetir las pruebas

```powershell
node --test tests/beta-aislamiento-comercios-rev124.test.cjs
```
```powershell
node tests/browser-aislamiento-diferidos.cjs
```

Con Docker y la app servida localmente (`MC_ENTORNO` y `MC_WEB_PORT`): `tests/browser-aislamiento-comercios-docker.cjs` y `tests/browser-aislamiento-consultas-docker.cjs`. Con `MC_SOLO=alta` se prueba el alta, que crea un comercio ficticio nuevo en cada corrida.
