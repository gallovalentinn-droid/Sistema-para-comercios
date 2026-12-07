# Plan de implementación del disparador de FIN1

**Objetivo.** Ejecutar las tandas y el cotejo de FIN1 para un solo comercio, en modo comparación, con carga medible y una pausa independiente de Caja.

**Arquitectura propuesta.** Supabase Cron (`pg_cron`) ejecuta dos trabajos SQL privados y escalonados. PostgreSQL conserva los bloqueos y las transacciones de FIN1. La interfaz del comercio sigue fuera de esta etapa.

**Base.** El plan fintech del 3 de diciembre y `FIN1.md`. Al redactar este plan, el worktree estaba limpio en `3c531bf`. La referencia local `origin/main` tenía nueve commits adicionales. Hay que actualizar la comparación de versiones antes de integrar. [Supabase Cron](https://supabase.com/docs/guides/cron)

## Decisión para ensayar

| Trabajo | Cadencia inicial en Docker | Comportamiento |
| --- | --- | --- |
| Tanda incremental | Minutos 0, 5, 10 y siguientes | Una llamada a `procesar_lote(uuid, 500)` por pulso. El límite se aplica por fuente. Si devuelve `pendiente`, el siguiente pulso retoma el cursor. |
| Cotejo y reparación | Minutos 2, 7, 12 y siguientes | Una llamada a `cotejo_periodico(uuid, 30)` por pulso. La base permite un cotejo efectivo por hora desde el último éxito. Si devuelve `ocupado`, el próximo pulso reintenta. |

Las cadencias y el tamaño de tanda son hipótesis de laboratorio. Con el mínimo actual de una hora entre éxitos y pulsos de cinco minutos, un hueco puede quedar pendiente durante aproximadamente 65 minutos en condiciones normales, incluso más con bloqueos o errores. Medir por separado el atraso incremental y el de reparación. Si el objetivo de 60 minutos debe incluir también los huecos, ensayar un intervalo efectivo menor antes de activar el trabajo. Los días efectivos fuera de la ventana requieren cotejo manual acotado.

Cron directo permite invocar las funciones privadas y consultar el historial de ejecuciones en la base. Una Edge Function programada añade una llamada HTTP y autenticación. Abrir Resumen como disparador vincularía el procesamiento a visitas del dueño. [Cron directo](https://supabase.com/docs/guides/cron) · [Programar Edge Functions](https://supabase.com/docs/guides/functions/schedule-functions)

## 1. Preparar y medir en Docker con autorización para ejecutar el plan

- [ ] Comparar `3c531bf` con una referencia actualizada de `main`. Verificar el contrato de las fuentes, los permisos y el manifiesto. Registrar por separado el hash preexistente de la migración de presentaciones.
- [ ] Preparar `tools/fin/cron-candidato.sql` para la base sintética y `supabase/tests/fin/cron.sql` para su verificación. Usar los nombres `fin1-piloto-lote` y `fin1-piloto-cotejo`. Acotar cada trabajo a un único comercio autorizado, inicializado y explícito. Conservar el bloqueo por comercio, con un tiempo de espera y un tiempo máximo de ejecución menores que el período de cinco minutos. Evaluar el rol de ejecución de Cron y limitar sus permisos al trabajo privado. Probar que el dueño, `anon` y `authenticated` carecen de acceso a las cifras en modo comparación. El SQL candidato actual otorga ejecución de las RPC públicas a `authenticated`, por lo que el paquete de comparación deberá excluir esas RPC o mantenerlas revocadas.
- [ ] Probar en Docker una tanda llena que avance en el pulso siguiente, un hueco real por orden de commit, una colisión con la carga histórica, fallos y timeout sin progreso parcial, una pausa con trabajo en curso y una reanudación sin duplicados. Comprobar que volver a registrar los trabajos no los duplica y que un segundo comercio permanece intacto.
- [ ] Medir tandas y cotejo de **30 días con actividad**, con volumen de piloto, atraso acumulado y recibos MP dentro de la ventana. Comparar la latencia p95 de registrar ventas con los trabajos activos y pausados bajo carga equivalente. Registrar filas procesadas, `pendiente`, días reparados, duración, errores y último éxito. Correr la suite con `FIN_SQL_TEST`, `MP_SQL_TEST` y `PESO_SQL_TEST`.

## 2. Preflight de producción en solo lectura con autorización separada

- [ ] Verificar por catálogo la disponibilidad de `pg_cron`, rol efectivo, trabajos existentes, índices y marcadores de servidor. Consultar únicamente agregados acotados sobre el comercio piloto. Medir por separado la demora entre el dispositivo y el servidor, y la distancia entre día efectivo y recepción. El p99 histórico de 30 horas descrito en etapa 0 mide recepción y no mide el hueco por orden de commit.
- [ ] Confirmar si el recálculo de tres días para recibos MP cubre los casos medidos. Si falta cobertura, mantenerla indicada como pendiente y resolver la marca del servidor antes de promover esa métrica. Definir con el dueño las categorías de egresos y conservar «Sin clasificar» cuando falte evidencia. Confirmar qué índices hacen falta antes de presentar su SQL por separado. Contrastar importes de ventas y fiado con la etapa 0. Los días sin cierres sincronizados no certifican el arqueo.

## 3. Comparación en producción con autorizaciones de instalación y activación

- [ ] Presentar el SQL exacto, el alcance, los permisos y el procedimiento de pausa. Si hacen falta índices, presentar la creación concurrente como operación separada. Con autorización de instalación, aplicar los objetos privados, validar permisos y dejar los trabajos inactivos.
- [ ] Con autorización para escribir la proyección privada, cargar 30 días del único comercio piloto y cotejar la referencia independiente con la conciliación de etapa 0. Exigir coincidencia al centavo en casos controlados, cero duplicados y cero acceso cruzado. Documentar diferencias operativas y fuentes pendientes.
- [ ] Con autorización de activación, habilitar ambos trabajos. Revisar historial de Cron y marcas de FIN1. Usar como objetivos del plan original 95 % de cortes dentro de 60 minutos desde la recepción en servidor y aumento de la latencia p95 de registrar venta de hasta 10 % bajo carga comparable. Medir los huecos por separado y registrar la muestra. Pausar ambos trabajos ante diferencias monetarias sin explicar, acceso indebido o degradación de Caja. Verificar que no se inician nuevas ejecuciones y comprobar por separado si queda alguna en curso antes de intervenir sobre ella. [Activar, pausar y revisar trabajos](https://supabase.com/docs/guides/cron/quickstart)

La exposición de cifras en Resumen corresponde a etapa 2 y requiere una decisión posterior. Este documento registra una propuesta. La rama conserva el código de `3c531bf` y la producción queda fuera del alcance de la planificación.
