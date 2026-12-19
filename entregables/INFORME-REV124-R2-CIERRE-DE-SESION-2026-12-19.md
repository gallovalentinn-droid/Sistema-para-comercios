# REV124 r2 y REV125 r2: cerrar sesión sin perder datos

Fecha: 19/12/2026. Responde a la revisión de Codex de REV124 r1 y completa el [informe de aislamiento](INFORME-REV124-AISLAMIENTO-2026-12-19.md).
Todo es local: no se publicó, no se tocó producción, no se limpió ningún equipo y no se empezó la etapa 3.

| Rama | Edición | Base |
|---|---|---|
| `claude/aislamiento-sesion` | `rev124-aislamiento-r2` | REV118 publicada (`0b0cba5`) |
| `claude/aislamiento-sobre-rev123` | `rev125-ganancia-aislamiento-r2` | REV123 r3 (`fe21797`) |

La corrección es la misma en las dos ramas.

## Resultado

- **Si el dispositivo no pudo guardar, la sesión no se cierra.** Los cambios y sus operaciones siguen en pantalla y se puede reintentar. Las dos pruebas de Codex fallaban antes del cambio y ahora pasan sin modificarlas, en las dos ramas.
- **El guardado que se recupera no duplica.** En Docker, seis operaciones sin guardar de un comercio llegaron una sola vez al servidor después de pasar por otro comercio y volver.
- **REV118 pierde esos datos.** En el mismo recorrido, las seis operaciones desaparecieron al cerrar sesión.
- **Apareció otra vía de mezcla entre comercios, que r1 no cubría.** Quedó corregida.
- **El diagnóstico de equipos está listo** y es sólo de lectura. No se corrió en ningún equipo ni base reales.

## 1. Cierre de sesión

`cerrarSesion()` ignoraba el resultado del guardado local. Ahora:

1. Bloquea la pantalla, el teclado y el lector, para que no entre nada nuevo durante la espera.
2. Espera todas las escrituras en curso, incluidas las que se encolan al terminar otra.
3. Si alguna falló, la reintenta una vez.
4. Cierra la sesión sólo con todo guardado, y lo vuelve a comprobar después de que responde el servidor.

Si no se pudo guardar, aparece "No pudimos guardar los últimos cambios", con **Reintentar y salir**, **Seguir acá** y, para el dueño, **Descargar copia**. Si una escritura no termina en 20 segundos se trata igual que una falla.

**Un guardado posterior correcto ocultaba el fallido.** El indicador de error se apagaba con el siguiente guardado bueno, aunque el anterior no estuviera escrito. Ahora cada guardado fallido queda anotado con sus operaciones hasta confirmarse, y la app también lo recupera sola cuando el dispositivo vuelve a guardar. Al recuperar:

- guarda el valor actual de cada registro, no el del intento viejo;
- agrega cada operación sólo si no está ya en la cola;
- no recupera una compra de factura fallida, porque esa compra ya se deshace en pantalla.

El botón "Actualizar" a una versión nueva usa la misma comprobación, porque recargar perdía lo mismo.

## 2. Sesiones revocadas

| Caso | Qué hace |
|---|---|
| La persona cierra sesión | No sale hasta que esté todo guardado |
| La sesión fue anulada por el servidor y la persona pide salir | Igual, pero además ofrece "Salir sin guardar", con una segunda confirmación |
| Licencia desactivada o ingreso de otro usuario | Reintenta una vez y cierra igual, para no dejar a un comercio dentro de otro |

En el último caso, si el dispositivo sigue sin guardar, esos cambios se pierden. Con la licencia desactivada, el ingreso lo avisa.

## 3. Otra vía de mezcla: la base sin cuenta

La app vincula al primer ingreso los datos que se hayan cargado sin cuenta en ese navegador. REV118 podía dejar ahí datos de un comercio cuando una descarga terminaba después de cerrar sesión; se vio en la prueba local y en Docker. **El siguiente comercio que ingresaba por primera vez en ese equipo los recibía como propios y pendientes de subir.** REV124 r1 ya no llena esa base, pero seguía vinculando la que REV118 hubiera dejado.

Ahora sólo se vincula si el navegador no se usó con otra cuenta. Esa base no se borra.

## 4. Prueba de reversión

`browser-actualizacion-version.cjs` buscaba una función que REV118 ya tenía. Ahora compara la edición con la del commit de origen y parte de REV118. Se usa el mismo archivo en las dos ramas, e incluye una corrección que sólo tenía la combinada: la comprobación de la caché anterior no esperaba su resultado.

El número siguiente que usa la prueba es sólo local. **Para una vuelta atrás real hay que reservar un número libre mayor que todos los distribuidos**: si se publica REV124, ni 124 ni 125 sirven, porque 125 ya es la combinada.

## 5. Diagnóstico de equipos

| Herramienta | Qué mira | Cómo se usa |
|---|---|---|
| `tools/diagnostico-aislamiento.js` | Las bases que quedaron en un navegador | Se pega en la consola de la beta en ese equipo |
| `tools/diagnostico-aislamiento-servidor.sql` | Registros que comparten dos comercios en el servidor | Consulta de sólo lectura; en producción necesita autorización expresa |

**La del equipo** distingue "mezcla" (operaciones, cambios en espera o registros de otro comercio) de "revisar" (datos sin cuenta o nombres repetidos). No escribe, no usa la red y no muestra nombres, correos ni importes. Dueño y empleado del mismo comercio no se informan como mezcla.

Se probó comparando las bases antes y después, y sobre una mezcla real producida con REV118 en Docker, que detectó. Con REV124 y REV125, después del recorrido completo, no encontró señales.

**La del servidor** se probó en la base local: sin cruces, y detecta uno fabricado a propósito dentro de una transacción que se deshizo.

**Límites:**

- Que no haya señales no prueba que el equipo esté limpio. Si la base del otro comercio ya no está, no hay con qué comparar.
- No detecta un precio o una configuración pisados en un registro que conserva su propio identificador.
- Abrir la beta en el equipo, antes de correrlo, puede sincronizar como cualquier uso normal. Conviene abrirla sin conexión si ya está instalada.

## 6. Pruebas

| Prueba | REV124 r2 | REV125 r2 |
|---|---|---|
| Suite completa | 1.247: 1.241 bien, 0 fallas, 6 omitidas | 1.312: 1.300 bien, 0 fallas, 12 omitidas |
| Integridad | Correcta, 50 archivos | Correcta, 50 archivos |
| Dos comercios en Docker, recorrido completo | 95 de 95 | 95 de 95 |
| Codex: cierre, guardado en curso y vuelta atrás | Pasan | Pasan |
| Codex: `revision-123`, `-r2`, `-r3` | No corresponde | Pasan |
| Cierre con guardado fallido, en navegador | 11 de 11 | 11 de 11 |
| Base sin cuenta, diferidos, diagnóstico, actualización y estabilidad | Pasan | Pasan |
| Otras siete de caja, fiado e identidad | Pasan | Pasan |
| Alta de un comercio nuevo después de otra sesión | 3 de 3 | No se repitió |

Las pruebas de Codex se corrieron sin modificarlas. El recorrido en Docker suma A→B→A con guardado fallido, que no se había probado en la rama combinada en r1.

**Dónde se verificó:** en código y localmente. **Nada se verificó en el entorno público.**

**No se repitió:**

- La medición de consultas a Supabase. Este cambio no agrega pedidos al servidor.
- Las seis pruebas de Docker de la ganancia en el servidor, que la suite omite. Ese código no cambió.
- El barrido de las demás pruebas de navegador, que ya había quedado incompleto en r1.

## 7. Pendiente

1. **Dueño y empleado en la misma PC** (P1): sigue sin corregir, como trabajo aparte. Las pruebas de Docker lo esquivan liberando el registro del equipo.
2. **Porcentajes de ganancia dañados** (P1): todavía no se pueden reparar.
3. **Etapa 3**: no empezada.

Si la rama combinada se publica más adelante, su número tiene que seguir siendo mayor que el de cualquier reversión.

## Cómo repetirlas

```powershell
node tests/browser-cierre-sesion-guardado.cjs
```
```powershell
node tests/browser-diagnostico-aislamiento.cjs
```
```powershell
node tests/browser-actualizacion-version.cjs
```

Con Docker y la app servida localmente (`MC_ENTORNO` y `MC_WEB_PORT`), `tests/browser-aislamiento-comercios-docker.cjs`. Con `MC_SOLO=guardado,diagnostico` corre sólo lo nuevo.
