-- FIN1: escenarios con resultados esperados explícitos. Solo base sintética de Docker
-- (fin_resumen_test_20261203). Todo se revierte al final.
\set ON_ERROR_STOP on
begin;

create function pg_temp.eq(etiqueta text, obtenido anyelement, esperado anyelement) returns void
language plpgsql as $$
begin
  if obtenido is distinct from esperado then
    raise exception 'TEST_FAIL %: obtenido %, esperado %', etiqueta, obtenido, esperado;
  end if;
end $$;

create function pg_temp.huella(p uuid) returns text language sql as $$
  select md5(coalesce(string_agg(c::text, '|' order by c.fuente, c.id_origen, c.componente), '')
          || coalesce((select string_agg((to_jsonb(d) - 'calculado_at')::text, '|' order by d.dia)
                         from fin_private.diario d where d.comercio_id = p), ''))
    from fin_private.contribuciones c where c.comercio_id = p
$$;

create function pg_temp.d(p_comercio uuid, p_dia date) returns fin_private.diario language sql as $$
  select * from fin_private.diario where comercio_id = p_comercio and dia = p_dia
$$;

do $$
declare
  a uuid := 'a0000000-0000-4000-8000-000000000001'; b uuid := 'b0000000-0000-4000-8000-000000000001';
  owner_a uuid := gen_random_uuid(); emp_a uuid := gen_random_uuid(); rev_a uuid := gen_random_uuid();
  owner_b uuid := gen_random_uuid();
  caja_a uuid := gen_random_uuid(); dev_a uuid := gen_random_uuid(); ses_a uuid := gen_random_uuid(); seg_a uuid := gen_random_uuid();
  caja_b uuid := gen_random_uuid(); dev_b uuid := gen_random_uuid(); ses_b uuid := gen_random_uuid();
  cli uuid := gen_random_uuid(); cli_b uuid := gen_random_uuid();
  acc_a uuid := gen_random_uuid(); acc_b uuid := gen_random_uuid();
  v1 uuid := gen_random_uuid(); v2 uuid := gen_random_uuid(); v3 uuid := gen_random_uuid(); v4 uuid := gen_random_uuid();
  v5 uuid := gen_random_uuid(); v6 uuid := gen_random_uuid(); v7 uuid := gen_random_uuid(); v8 uuid := gen_random_uuid();
  v9 uuid := gen_random_uuid(); vb uuid := gen_random_uuid(); v10 uuid := gen_random_uuid(); v11 uuid := gen_random_uuid();
  v12 uuid := gen_random_uuid();
  k0 uuid := gen_random_uuid(); k1 uuid := gen_random_uuid(); k2 uuid := gen_random_uuid();
  p0 uuid := gen_random_uuid(); p1 uuid := gen_random_uuid(); e_sueldo uuid := gen_random_uuid();
  d1 date := '2026-11-10'; d2 date := '2026-11-11';
  r jsonb; h1 text; h2 text; n integer; x numeric; s text; vuelta jsonb; total_items integer := 0;
  cursores_antes text; claves text[] := '{}';
  hoy date; historia_antes date; marca_cotejo timestamptz;
  dd fin_private.diario;
begin
  -- ------------------------------------------------------------------ datos
  insert into auth.users(id) values (owner_a), (emp_a), (rev_a), (owner_b);
  insert into public.comercios(id, nombre, timezone, business_day_cutoff)
    values (a, 'FIN fixture A', 'America/Argentina/Buenos_Aires', '00:00'),
           (b, 'FIN fixture B', 'America/Argentina/Buenos_Aires', '00:00');
  insert into public.comercio_miembros(comercio_id, user_id, rol, activo, revoked_at) values
    (a, owner_a, 'duenio', true, null), (a, emp_a, 'empleado', true, null),
    (a, rev_a, 'duenio', false, now() - interval '1 day'), (b, owner_b, 'duenio', true, null);
  insert into public.cajas(id, comercio_id, codigo, nombre) values (caja_a, a, 'fa', 'Caja A'), (caja_b, b, 'fb', 'Caja B');
  insert into public.comercio_dispositivos(id, comercio_id, user_id, caja_id, nombre)
    values (dev_a, a, owner_a, caja_a, 'Equipo A'), (dev_b, b, owner_b, caja_b, 'Equipo B');
  insert into public.caja_sesiones(id, comercio_id, caja_id, device_id, abierta_por, opened_at_device, business_date, estado)
    values (ses_a, a, caja_a, dev_a, owner_a, '2026-11-10 08:00-03', d1, 'abierta'),
           (ses_b, b, caja_b, dev_b, owner_b, '2026-11-10 08:00-03', d1, 'abierta');
  insert into public.caja_sesion_segmentos(segment_id, comercio_id, root_session_id, opened_at_device)
    values (seg_a, a, ses_a, '2026-11-10 08:00-03');
  insert into public.clientes(id, comercio_id, legacy_id, nombre, alta_at_device)
    values (cli, a, 'cli-a', 'Cliente sintético', '2026-10-01 10:00-03'),
           (cli_b, b, 'cli-b', 'Cliente sintético B', '2026-10-01 10:00-03');

  -- Ventas A día 1
  insert into public.ventas(id, comercio_id, legacy_id, caja_sesion_id, session_segment_id, device_id, ticket_seq, ticket_ref,
      cliente_id, occurred_at_device, received_at_server, business_date, subtotal, total, forma, monto_fiado) values
    (v1, a, 'v1', ses_a, seg_a, dev_a, 1, 'A-1', cli, '2026-11-10 10:00-03', '2026-11-10 10:00:03-03', d1, 10000, 10000, 'mixto', 4000),
    (v2, a, 'v2', ses_a, seg_a, dev_a, 2, 'A-2', null, '2026-11-10 11:00-03', '2026-11-10 11:00:03-03', d1, 3000, 3000, 'efectivo', 0),
    -- recepción offline: ocurrió el día 1 a las 23:30, llegó el día 2 a las 10:00
    (v3, a, 'v3', ses_a, seg_a, dev_a, 3, 'A-3', null, '2026-11-10 23:30-03', '2026-11-11 10:00-03', d1, 1500, 1500, 'efectivo', 0),
    -- venta migrada sin segmento de turno
    (v4, a, 'v4', ses_a, null, dev_a, 4, 'A-4', null, '2026-11-10 12:00-03', '2026-11-10 12:00:03-03', d1, 800, 800, 'tarjeta', 0);
  insert into public.venta_pagos(comercio_id, venta_id, forma, monto) values
    (a, v1, 'transferencia', 6000), (a, v1, 'fiado', 4000), (a, v2, 'efectivo', 3000),
    (a, v3, 'efectivo', 1500), (a, v4, 'tarjeta', 800);
  -- Ventas A día 2
  insert into public.ventas(id, comercio_id, legacy_id, caja_sesion_id, session_segment_id, device_id, ticket_seq, ticket_ref,
      occurred_at_device, received_at_server, business_date, subtotal, total, forma) values
    (v5, a, 'v5', ses_a, seg_a, dev_a, 5, 'A-5', '2026-11-11 10:00-03', '2026-11-11 10:00:02-03', d2, 5000, 5000, 'transferencia'),
    (v6, a, 'v6', ses_a, seg_a, dev_a, 6, 'A-6', '2026-11-11 11:00-03', '2026-11-11 11:00:02-03', d2, 8000, 8000, 'mixto'),
    (v7, a, 'v7', ses_a, seg_a, dev_a, 7, 'A-7', '2026-11-11 12:00-03', '2026-11-11 12:00:02-03', d2, 2000, 2000, 'transferencia'),
    (v8, a, 'v8', ses_a, seg_a, dev_a, 8, 'A-8', '2026-11-11 13:00-03', '2026-11-11 13:00:02-03', d2, 1234.55, 1234.55, 'efectivo'),
    (v9, a, 'v9', ses_a, seg_a, dev_a, 9, 'A-9', '2026-11-11 13:05-03', '2026-11-11 13:05:02-03', d2, 0.45, 0.45, 'efectivo');
  insert into public.venta_pagos(comercio_id, venta_id, forma, monto) values
    (a, v5, 'transferencia', 5000), (a, v6, 'efectivo', 3000), (a, v6, 'transferencia', 5000),
    (a, v7, 'transferencia', 2000), (a, v8, 'efectivo', 1234.55), (a, v9, 'efectivo', 0.45);
  insert into public.venta_anulaciones(comercio_id, venta_id, motivo, anulada_por, occurred_at_device) values
    (a, v2, 'Error de carga', owner_a, '2026-11-11 09:00-03'),
    (a, v7, 'Cliente desistió', owner_a, '2026-11-11 12:10-03');
  -- Comercio B: mismo legacy_id 'v1' que A
  insert into public.ventas(id, comercio_id, legacy_id, caja_sesion_id, device_id, ticket_seq, ticket_ref,
      occurred_at_device, received_at_server, business_date, subtotal, total, forma)
    values (vb, b, 'v1', ses_b, dev_b, 1, 'B-1', '2026-11-10 10:00-03', '2026-11-10 10:00:02-03', d1, 999, 999, 'efectivo');
  insert into public.venta_pagos(comercio_id, venta_id, forma, monto) values (b, vb, 'efectivo', 999);

  -- Mercado Pago
  insert into mp_private.accounts(id, commerce, provider, data) values
    (acc_a, a, '900000001', '{}'), (acc_b, b, '900000002', '{}');
  insert into mp_private.receipts(account, payment, commerce, sale, data) values
    (acc_a, 'pay-1', a, 'v1', '{"kind":"qr","amountCents":600000,"verifiedAt":"2026-11-10T13:00:01Z"}'),
    (acc_a, 'pay-5', a, 'v5', '{"kind":"transfer","amountCents":450000,"verifiedAt":"2026-11-11T13:00:01Z"}'),
    (acc_a, 'pay-6', a, 'v6', '{"kind":"qr","amountCents":500000,"verifiedAt":"2026-11-11T14:00:01Z"}'),
    (acc_a, 'pay-7', a, 'v7', '{"kind":"transfer","amountCents":200000,"verifiedAt":"2026-11-11T15:00:01Z"}'),
    (acc_a, 'pay-9', a, 'sin-venta', '{"kind":"transfer","amountCents":250000,"verifiedAt":"2026-11-11T18:00:00Z"}'),
    (acc_b, 'pay-b1', b, 'v1', '{"kind":"qr","amountCents":600000,"verifiedAt":"2026-11-10T13:00:01Z"}'),
    (acc_b, 'pay-b6', b, 'v6', '{"kind":"qr","amountCents":500000,"verifiedAt":"2026-11-11T14:00:01Z"}');
  begin
    insert into mp_private.receipts(account, payment, commerce, sale, data)
      values (acc_a, 'pay-1-bis', a, 'v1', '{"amountCents":600000}');
    raise exception 'TEST_FAIL recibo duplicado aceptado';
  exception when unique_violation then null; end;

  -- Fiado: saldo inicial, cargo de la venta, cobros y compensación
  insert into public.fiado_cargos(id, comercio_id, cliente_id, origen_tipo, origen_id, monto, fecha_origen_device, business_date, vence_fecha) values
    (k0, a, cli, 'saldo_base', null, 500, '2026-10-11 10:00-03', '2026-10-11', '2026-10-26'),
    (k1, a, cli, 'venta', v1, 4000, '2026-11-10 10:00-03', d1, '2026-11-25'),
    (k2, a, cli, 'ajuste', null, 500, '2026-11-11 16:00-03', d2, '2026-11-26');
  insert into public.pagos_fiado(id, comercio_id, legacy_id, cliente_id, caja_sesion_id, device_id, monto, forma,
      occurred_at_device, received_at_server, business_date) values
    (p0, a, 'p0', cli, ses_a, dev_a, 500, 'efectivo', '2026-11-10 15:00-03', '2026-11-10 15:00:02-03', d1),
    (p1, a, 'p1', cli, ses_a, dev_a, 2000, 'efectivo', '2026-11-11 09:30-03', '2026-11-11 09:30:02-03', d2);
  insert into public.fiado_aplicaciones(comercio_id, cliente_id, credito_tipo, credito_id, cargo_id, monto) values
    (a, cli, 'pago', p0, k0, 500), (a, cli, 'pago', p1, k1, 2000);

  -- Egresos
  insert into public.egresos(id, comercio_id, legacy_id, caja_sesion_id, device_id, monto, forma, caja_fisica, motivo,
      occurred_at_device, received_at_server, business_date) values
    (gen_random_uuid(), a, 'e1', ses_a, dev_a, 1000, 'efectivo', 'general', 'Retiro del dueño', '2026-11-10 20:00-03', '2026-11-10 20:00:01-03', d1),
    (gen_random_uuid(), a, 'e2', ses_a, dev_a, 2000, 'transferencia', '', 'Servicios (luz, gas, internet)', '2026-11-10 14:00-03', '2026-11-10 14:00:01-03', d1),
    (gen_random_uuid(), a, 'e3', ses_a, dev_a, 300, 'efectivo', 'general', 'pan', '2026-11-10 09:00-03', '2026-11-10 09:00:01-03', d1),
    (e_sueldo, a, 'e4', ses_a, dev_a, 700, 'efectivo', 'general', 'Sueldo Ana', '2026-11-10 18:00-03', '2026-11-10 18:00:01-03', d1),
    (gen_random_uuid(), a, 'e5', ses_a, dev_a, 500, 'efectivo', 'general', 'Compensación de pago fiado', '2026-11-11 16:00-03', '2026-11-11 16:00:01-03', d2),
    (gen_random_uuid(), a, 'e6', ses_a, dev_a, 1500, 'efectivo', 'general', 'Pago a proveedor', '2026-11-11 17:00-03', '2026-11-11 17:00:01-03', d2);
  insert into public.egreso_reversiones(id, comercio_id, egreso_id, caja_sesion_id, device_id, motivo, occurred_at_device, business_date)
    values (gen_random_uuid(), a, e_sueldo, ses_a, dev_a, 'Cargado dos veces', '2026-11-10 18:05-03', d1);

  -- ------------------------------------------------- reglas puras
  perform pg_temp.eq('cat retiro', fin_private.categoria_egreso('Retiro del dueño'), 'retiro');
  perform pg_temp.eq('cat compensacion', fin_private.categoria_egreso('Compensación de pago fiado'), 'compensacion_fiado');
  perform pg_temp.eq('cat sueldo libre', fin_private.categoria_egreso('sueldo male'), 'sueldos');
  perform pg_temp.eq('cat varios', fin_private.categoria_egreso('Gastos varios'), 'varios');
  perform pg_temp.eq('cat libre', fin_private.categoria_egreso('sube mp'), 'sin_clasificar');
  perform pg_temp.eq('ts ilegible', fin_private.ts_seguro('no-es-fecha'), null::timestamptz);

  -- ------------------------------------------------- carga histórica acotada
  r := fin_private.cargar_historia(a, d1, d2);
  perform pg_temp.eq('historia dias', (r->>'dias')::integer, 2);
  perform fin_private.cargar_historia(b, d1, d2);
  perform set_config('request.jwt.claim.sub', owner_a::text, true);
  perform set_config('role', 'authenticated', true);
  r := public.fin_resumen_v1(a, d1 - 5, d2);
  perform set_config('role', 'postgres', true);
  perform pg_temp.eq('RPC historia acotada', r->'calidad'->>'historia_desde', d1::text);
  perform pg_temp.eq('RPC insuficiente antes de la historia', (r->'calidad'->>'historico_insuficiente')::boolean, true);
  perform pg_temp.eq('RPC período en curso', (r->'calidad'->>'periodo_en_curso')::boolean, false);

  dd := pg_temp.d(a, d1);
  perform pg_temp.eq('D1 tickets', dd.tickets, 3);
  perform pg_temp.eq('D1 vendido', dd.vendido, 12300::numeric);
  perform pg_temp.eq('D1 anuladas', dd.anuladas, 1);
  perform pg_temp.eq('D1 anulado', dd.anulado, 3000::numeric);
  perform pg_temp.eq('D1 fiado nuevo', dd.fiado_nuevo, 4000::numeric);
  perform pg_temp.eq('D1 efectivo', dd.cobrado_efectivo, 1500::numeric);
  perform pg_temp.eq('D1 transferencia', dd.cobrado_transferencia, 6000::numeric);
  perform pg_temp.eq('D1 tarjeta', dd.cobrado_tarjeta, 800::numeric);
  perform pg_temp.eq('D1 cobros fiado', dd.cobros_fiado, 500::numeric);
  perform pg_temp.eq('D1 compensaciones', dd.compensaciones_fiado, 0::numeric);
  perform pg_temp.eq('D1 egresos operativos (reversión excluida)', dd.egresos_operativos, 2300::numeric);
  perform pg_temp.eq('D1 sin clasificar', dd.egresos_sin_clasificar, 300::numeric);
  perform pg_temp.eq('D1 retiros', dd.retiros, 1000::numeric);
  perform pg_temp.eq('D1 verificado MP', dd.verificado_mp, 6000::numeric);
  perform pg_temp.eq('D1 manuales', dd.transferencias_manuales, 0::numeric);
  perform pg_temp.eq('D1 MP a revisar', dd.mp_a_revisar, 0);
  perform pg_temp.eq('D1 tardías', dd.ventas_tardias, 1);
  perform pg_temp.eq('D1 vendido = cobrado + fiado', dd.vendido,
    dd.cobrado_efectivo + dd.cobrado_transferencia + dd.cobrado_tarjeta + dd.cobrado_otro + dd.fiado_nuevo);

  dd := pg_temp.d(a, d2);
  perform pg_temp.eq('D2 tickets', dd.tickets, 4);
  perform pg_temp.eq('D2 vendido al centavo', dd.vendido, 14235.00::numeric);
  perform pg_temp.eq('D2 anuladas', dd.anuladas, 1);
  perform pg_temp.eq('D2 efectivo al centavo', dd.cobrado_efectivo, 4235.00::numeric);
  perform pg_temp.eq('D2 transferencia', dd.cobrado_transferencia, 10000::numeric);
  perform pg_temp.eq('D2 cobros fiado', dd.cobros_fiado, 2000::numeric);
  perform pg_temp.eq('D2 compensaciones', dd.compensaciones_fiado, 500::numeric);
  perform pg_temp.eq('D2 egresos operativos', dd.egresos_operativos, 1500::numeric);
  perform pg_temp.eq('D2 retiros', dd.retiros, 0::numeric);
  perform pg_temp.eq('D2 verificado MP', dd.verificado_mp, 5000::numeric);
  perform pg_temp.eq('D2 manuales', dd.transferencias_manuales, 5000::numeric);
  perform pg_temp.eq('D2 MP a revisar (importe, anulada, sin venta)', dd.mp_a_revisar, 3);
  perform pg_temp.eq('D2 tardías', dd.ventas_tardias, 0);

  select string_agg(componente || ':' || monto::text, ',' order by componente) into s
    from fin_private.contribuciones where comercio_id = a and metrica = 'mp_a_revisar';
  perform pg_temp.eq('motivos MP a revisar', s, 'sin_pago_coincidente:4500.00,sin_venta:2500.00,venta_anulada:2000.00');

  -- Comercio B: el recibo con su propio 'v1' no coincide (pago en efectivo) y 'v6' no existe en B.
  dd := pg_temp.d(b, d1);
  perform pg_temp.eq('B D1 vendido', dd.vendido, 999::numeric);
  perform pg_temp.eq('B D1 verificado', dd.verificado_mp, 0::numeric);
  perform pg_temp.eq('B D1 a revisar', dd.mp_a_revisar, 1);
  perform pg_temp.eq('B D2 sin venta', (pg_temp.d(b, d2)).mp_a_revisar, 1);
  perform pg_temp.eq('A no contiene filas de B', (select count(*) from fin_private.contribuciones c
     where c.comercio_id = a and c.id_origen in (vb::text, acc_b::text || ':pay-b1')), 0::bigint);

  -- ------------------------------------------------- modo comparación y cotejo
  perform pg_temp.eq('comparar A', (select count(*) from fin_private.comparar_referencia(a, d1, d2)), 0::bigint);
  perform pg_temp.eq('comparar B', (select count(*) from fin_private.comparar_referencia(b, d1, d2)), 0::bigint);
  perform pg_temp.eq('cotejo A', fin_private.cotejar(a, d1, d2)->'dias_con_diferencia', '[]'::jsonb);

  -- ------------------------------------------------- fiado a una fecha de corte
  r := fin_private.fiado_al(a, d1);
  perform pg_temp.eq('fiado D1 pendiente', (r->>'pendiente')::numeric, 4000::numeric);
  perform pg_temp.eq('fiado D1 vencido', (r->>'vencido')::numeric, 0::numeric);
  r := fin_private.fiado_al(a, d2);
  perform pg_temp.eq('fiado D2 pendiente', (r->>'pendiente')::numeric, 2500::numeric);
  r := fin_private.fiado_al(a, '2026-11-30');
  perform pg_temp.eq('fiado 30/11 vencido', (r->>'vencido')::numeric, 2500::numeric);
  perform pg_temp.eq('fiado hoy = vista', (fin_private.fiado_al(a, current_date)->>'pendiente')::numeric,
    (select sum(pendiente) from public.v_fiado_cargos_abiertos where comercio_id = a));

  -- ------------------------------------------------- idempotencia y reconstrucción
  h1 := pg_temp.huella(a);
  r := fin_private.procesar_lote(a);
  perform pg_temp.eq('lote repetido sin filas nuevas', (r->>'filas')::integer, 0);
  perform pg_temp.eq('lote repetido misma huella', pg_temp.huella(a), h1);
  delete from fin_private.contribuciones where comercio_id = a;
  delete from fin_private.diario where comercio_id = a;
  delete from fin_private.cursores where comercio_id = a;
  delete from fin_private.estado where comercio_id = a;
  n := 0;
  loop
    r := fin_private.procesar_lote(a, 2);
    n := n + 1;
    exit when not (r->>'pendiente')::boolean or n > 50;
  end loop;
  perform pg_temp.eq('incremental en lotes de 2 termina', (r->>'pendiente')::boolean, false);
  perform pg_temp.eq('reconstrucción incremental = histórica', pg_temp.huella(a), h1);

  -- ------------------------------------------------- llegadas tardías y correcciones
  insert into public.ventas(id, comercio_id, legacy_id, caja_sesion_id, session_segment_id, device_id, ticket_seq, ticket_ref,
      occurred_at_device, received_at_server, business_date, subtotal, total, forma)
    values (v10, a, 'v10', ses_a, seg_a, dev_a, 10, 'A-10', '2026-11-10 21:00-03', clock_timestamp(), d1, 700, 700, 'efectivo');
  -- clock_timestamp(): en la fixture todo comparte una transacción; así cada llegada posterior tiene marca posterior.
  insert into public.venta_pagos(comercio_id, venta_id, forma, monto, created_at) values (a, v10, 'efectivo', 700, clock_timestamp());
  insert into public.venta_anulaciones(comercio_id, venta_id, motivo, anulada_por, occurred_at_device, created_at)
    values (a, v3, 'Anulada al día siguiente', owner_a, now(), clock_timestamp());
  r := fin_private.procesar_lote(a);
  dd := pg_temp.d(a, d1);
  perform pg_temp.eq('D1 tras tardía y anulación: tickets', dd.tickets, 3);
  perform pg_temp.eq('D1 tras tardía y anulación: vendido', dd.vendido, 11500::numeric);
  perform pg_temp.eq('D1 tras tardía y anulación: anuladas', dd.anuladas, 2);
  perform pg_temp.eq('D1 tras tardía y anulación: tardías', dd.ventas_tardias, 2);
  perform pg_temp.eq('comparar tras correcciones', (select count(*) from fin_private.comparar_referencia(a, d1, d2)), 0::bigint);

  -- Hueco: una fila con marca anterior al cursor (commit fuera de orden) no la ve el lote; el cotejo sí.
  insert into public.ventas(id, comercio_id, legacy_id, caja_sesion_id, session_segment_id, device_id, ticket_seq, ticket_ref,
      occurred_at_device, received_at_server, business_date, subtotal, total, forma)
    values (v11, a, 'v11', ses_a, seg_a, dev_a, 11, 'A-11', '2026-11-11 14:00-03', '2026-11-11 14:00:01-03', d2, 100, 100, 'efectivo');
  insert into public.venta_pagos(id, comercio_id, venta_id, forma, monto, created_at)
    values (gen_random_uuid(), a, v11, 'efectivo', 100, '2026-11-11 14:00:01-03');
  r := fin_private.procesar_lote(a);
  perform pg_temp.eq('hueco no visto por el lote', (pg_temp.d(a, d2)).tickets, 4);
  perform pg_temp.eq('cotejo detecta el hueco', fin_private.cotejar(a, d1, d2)->'dias_con_diferencia', to_jsonb(array[d2]));
  perform fin_private.cotejar(a, d1, d2, true);
  perform pg_temp.eq('cotejo repara', (pg_temp.d(a, d2)).tickets, 5);
  perform pg_temp.eq('comparar tras reparar', (select count(*) from fin_private.comparar_referencia(a, d1, d2)), 0::bigint);

  -- Cotejo periódico: ventana operativa, cadencia propia y reparación atómica.
  hoy := private.business_date(a, clock_timestamp());
  -- Comercio real sin proyección inicializada: no debe crear contribuciones.
  insert into public.comercios(id, nombre, timezone, business_day_cutoff)
    values ('c1000000-0000-4000-8000-000000000001', 'FIN fixture sin historia', 'America/Argentina/Buenos_Aires', '00:00');
  perform pg_temp.eq('sin historia no inicia', fin_private.cotejo_periodico('c1000000-0000-4000-8000-000000000001')->>'estado', 'sin_cobertura');
  perform pg_temp.eq('sin historia no marca', (select count(*) from fin_private.estado_cotejo where comercio_id = 'c1000000-0000-4000-8000-000000000001'), 0::bigint);
  perform pg_temp.eq('cotejo privado authenticated', has_function_privilege('authenticated', 'fin_private.cotejo_periodico(uuid,integer)', 'EXECUTE'), false);
  perform pg_temp.eq('cotejo privado anon', has_function_privilege('anon', 'fin_private.cotejo_periodico(uuid,integer)', 'EXECUTE'), false);
  perform pg_temp.eq('estado de cotejo privado', has_table_privilege('authenticated', 'fin_private.estado_cotejo', 'SELECT'), false);
  begin
    perform fin_private.cotejo_periodico(a, 93);
    raise exception 'TEST_FAIL cotejo aceptó una ventana excesiva';
  exception when others then
    if sqlerrm <> 'FIN_VENTANA_INVALIDA' then raise; end if;
  end;

  -- Sembrar agregados huérfanos de A y B, dentro y fuera de la ventana. Ninguna fuente cambia.
  insert into fin_private.diario
    select (fin_private.diario_calc(c.comercio, c.dia)).*
    from (values (a, hoy - 2), (a, hoy - 1), (a, hoy), (b, hoy)) c(comercio, dia);
  select historia_desde into historia_antes from fin_private.estado where comercio_id = a;
  update fin_private.estado set historia_desde = hoy - 1 where comercio_id = a;
  create function pg_temp.falla_cotejo() returns trigger language plpgsql as $f$
  begin
    -- La primera fila se repara y el segundo DELETE falla.
    if old.dia = private.business_date(old.comercio_id, clock_timestamp()) then
      raise exception 'FALLA_COTEJO_SIMULADA';
    end if;
    return old;
  end $f$;
  create trigger fin_falla_cotejo before delete on fin_private.diario for each row execute function pg_temp.falla_cotejo();
  h1 := pg_temp.huella(a);
  begin
    perform fin_private.cotejo_periodico(a, 3);
    raise exception 'TEST_FAIL cotejo no falló';
  exception when others then
    if sqlerrm <> 'FALLA_COTEJO_SIMULADA' then raise; end if;
  end;
  perform pg_temp.eq('fallo conserva ambos días', pg_temp.huella(a), h1);
  perform pg_temp.eq('fallo no marca éxito', (select ultimo_cotejo_at from fin_private.estado_cotejo where comercio_id = a), null::timestamptz);
  drop trigger fin_falla_cotejo on fin_private.diario;
  r := fin_private.cotejo_periodico(a, 3);
  perform pg_temp.eq('acotar al inicio de la historia', r->>'desde', (hoy - 1)::text);
  perform pg_temp.eq('día operativo actual', r->>'hasta', hoy::text);
  perform pg_temp.eq('reparar los dos agregados', r->'dias_con_diferencia', to_jsonb(array[hoy - 1, hoy]));
  perform pg_temp.eq('excluir día anterior a historia', (select count(*) from fin_private.diario where comercio_id = a and dia = hoy - 2), 1::bigint);
  perform pg_temp.eq('aislar comercio B', (select count(*) from fin_private.diario where comercio_id = b and dia = hoy), 1::bigint);
  marca_cotejo := (r->>'ultimo_cotejo_at')::timestamptz;
  perform pg_temp.eq('segunda llamada omite trabajo', fin_private.cotejo_periodico(a, 3)->>'estado', 'vigente');
  perform pg_temp.eq('omitir conserva marca', (select ultimo_cotejo_at from fin_private.estado_cotejo where comercio_id = a), marca_cotejo);
  update fin_private.estado_cotejo set ultimo_cotejo_at = clock_timestamp() - interval '1 hour' where comercio_id = a;
  perform pg_temp.eq('nuevo intervalo sin diferencias', fin_private.cotejo_periodico(a, 3)->'dias_con_diferencia', '[]'::jsonb);
  delete from fin_private.diario where (comercio_id, dia) in ((a, hoy - 2), (b, hoy));
  update fin_private.estado set historia_desde = historia_antes where comercio_id = a;

  -- ------------------------------------------------- caída a mitad de lote
  insert into public.ventas(id, comercio_id, legacy_id, caja_sesion_id, session_segment_id, device_id, ticket_seq, ticket_ref,
      occurred_at_device, received_at_server, business_date, subtotal, total, forma)
    values (v12, a, 'v12', ses_a, seg_a, dev_a, 12, 'A-12', '2026-11-11 15:00-03', clock_timestamp(), d2, 50, 50, 'efectivo');
  insert into public.venta_pagos(comercio_id, venta_id, forma, monto, created_at) values (a, v12, 'efectivo', 50, clock_timestamp());
  h2 := pg_temp.huella(a);
  select string_agg(fuente || marca_at::text || marca_id::text, ',' order by fuente) into cursores_antes
    from fin_private.cursores where comercio_id = a;
  create function pg_temp.falla() returns trigger language plpgsql as $f$
  begin raise exception 'FALLA_SIMULADA'; end $f$;
  create trigger fin_falla before insert or update on fin_private.diario
    for each row when (new.dia = '2026-11-11') execute function pg_temp.falla();
  begin
    perform fin_private.procesar_lote(a);
    raise exception 'TEST_FAIL el lote no falló';
  exception when others then
    if sqlerrm <> 'FALLA_SIMULADA' then raise; end if;
  end;
  perform pg_temp.eq('caída: proyección intacta', pg_temp.huella(a), h2);
  perform pg_temp.eq('caída: cursores intactos', (select string_agg(fuente || marca_at::text || marca_id::text, ',' order by fuente)
    from fin_private.cursores where comercio_id = a), cursores_antes);
  perform pg_temp.eq('caída: sin pendientes a medias', (select count(*) from fin_private.dias_pendientes where comercio_id = a), 0::bigint);
  drop trigger fin_falla on fin_private.diario;
  perform fin_private.procesar_lote(a);
  perform pg_temp.eq('reintento tras caída', (pg_temp.d(a, d2)).tickets, 6);
  perform pg_temp.eq('comparar tras reintento', (select count(*) from fin_private.comparar_referencia(a, d1, d2)), 0::bigint);

  -- ------------------------------------------------- acceso
  perform set_config('request.jwt.claim.sub', owner_a::text, true);
  perform set_config('role', 'authenticated', true);
  r := public.fin_resumen_v1(a, d1, d2);
  perform set_config('role', 'postgres', true);
  perform pg_temp.eq('RPC vendido', (r->'totales'->>'vendido')::numeric, 11500 + 14235.00 + 100 + 50);
  perform pg_temp.eq('RPC cobrado', (r->'totales'->>'cobrado')::numeric,
    (1500 - 1500 + 700 + 6000 + 800 + 500) + (4235.00 + 100 + 50 + 10000 + 2000 - 500));
  perform pg_temp.eq('RPC flujo', (r->'totales'->>'flujo_operativo')::numeric,
    (r->'totales'->>'cobrado')::numeric - 3800);
  perform pg_temp.eq('RPC retiros', (r->'totales'->>'retiros')::numeric, 1000::numeric);
  perform pg_temp.eq('RPC egresos por categoría', (r->'egresos_por_categoria_medio'->>'proveedor/efectivo')::numeric, 1500::numeric);
  perform pg_temp.eq('RPC dias', jsonb_array_length(r->'dias'), 2);
  perform pg_temp.eq('RPC fiado al corte', (r->'fiado'->>'pendiente')::numeric, 2500::numeric);
  perform pg_temp.eq('RPC historia completa tras reconstrucción', r->'calidad'->>'historia_desde', '-infinity');
  perform pg_temp.eq('RPC historia completa no es insuficiente', (r->'calidad'->>'historico_insuficiente')::boolean, false);
  perform pg_temp.eq('RPC corte informado', (r->'calidad'->>'corte_at') is not null, true);
  perform pg_temp.eq('RPC sin cierres', (r->'calidad'->>'cierres_en_periodo')::integer, 0);

  -- Detalle paginado: recorre todas las contribuciones de D1 sin repetir
  vuelta := null;
  loop
    perform set_config('role', 'authenticated', true);
    r := public.fin_detalle_v1(a, d1, null, 3, vuelta->>'siguiente');
    perform set_config('role', 'postgres', true);
    total_items := total_items + jsonb_array_length(r->'items');
    claves := claves || array(select jsonb_array_elements(r->'items')->>'clave');
    exit when r->>'siguiente' is null;
    vuelta := r;
  end loop;
  perform pg_temp.eq('detalle completo', total_items::bigint,
    (select count(*) from fin_private.contribuciones where comercio_id = a and dia = d1));
  perform pg_temp.eq('detalle sin repetidos', (select count(distinct u.clave) from unnest(claves) as u(clave)), total_items::bigint);

  -- Denegaciones
  foreach s in array array['ajeno', 'empleado', 'revocado', 'sin_sesion'] loop
    begin
      perform set_config('request.jwt.claim.sub', case s when 'ajeno' then owner_b::text when 'empleado' then emp_a::text
        when 'revocado' then rev_a::text else '' end, true);
      perform set_config('role', 'authenticated', true);
      perform public.fin_resumen_v1(a, d1, d2);
      raise exception 'TEST_FAIL acceso % permitido', s;
    exception when insufficient_privilege then
      if sqlerrm not in ('FIN_ACCESO_DENEGADO', 'FIN_SIN_SESION') then raise; end if;
    end;
  end loop;
  begin
    perform set_config('request.jwt.claim.sub', owner_b::text, true);
    perform set_config('role', 'authenticated', true);
    perform public.fin_detalle_v1(a, d1);
    raise exception 'TEST_FAIL detalle ajeno permitido';
  exception when insufficient_privilege then null; end;
  begin
    perform set_config('role', 'anon', true);
    perform public.fin_resumen_v1(a, d1, d2);
    raise exception 'TEST_FAIL anon ejecutó la RPC';
  exception when insufficient_privilege then null; end;
  begin
    perform set_config('role', 'authenticated', true);
    perform count(*) from fin_private.diario;
    raise exception 'TEST_FAIL authenticated leyó la proyección';
  exception when insufficient_privilege then null; end;
  begin
    perform set_config('role', 'authenticated', true);
    perform fin_private.procesar_lote(a);
    raise exception 'TEST_FAIL authenticated procesó un lote';
  exception when insufficient_privilege then null; end;
  begin
    perform set_config('request.jwt.claim.sub', owner_a::text, true);
    perform set_config('role', 'authenticated', true);
    perform public.fin_resumen_v1(a, d1, d1 + 120);
    raise exception 'TEST_FAIL período largo aceptado';
  exception when invalid_parameter_value then null; end;
  perform set_config('role', 'postgres', true);

  raise notice 'FIN1 OK: escenarios verificados';
end $$;

rollback;
