-- FIN1 modo comparación: paquete sin RPC públicas y pulsos programados.
-- Solo base sintética de Docker (fin_resumen_test_20261203), después de aplicar
-- FIN1-RESUMEN-PROYECCION.sql en la misma transacción. Todo se revierte al final.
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
  select md5(coalesce((select string_agg(c::text, '|' order by c.fuente, c.id_origen, c.componente)
                         from fin_private.contribuciones c where c.comercio_id = p), '')
          || coalesce((select string_agg((to_jsonb(d) - 'calculado_at')::text, '|' order by d.dia)
                         from fin_private.diario d where d.comercio_id = p), '')
          || coalesce((select string_agg(k.fuente || k.marca_at::text || k.marca_id::text, '|' order by k.fuente)
                         from fin_private.cursores k where k.comercio_id = p), ''))
$$;

create function pg_temp.denegado(p_rol text, p_sub uuid, p_sql text) returns boolean
language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_sub::text, ''), true);
  execute 'set local role ' || p_rol;
  begin
    execute p_sql;
  exception when insufficient_privilege or undefined_function then
    execute 'reset role';
    return true;
  end;
  execute 'reset role';
  return false;
end $$;

do $$
declare
  a uuid := 'a1000000-0000-4000-8000-000000000001'; b uuid := 'b1000000-0000-4000-8000-000000000001';
  dueno_a uuid := gen_random_uuid(); dueno_b uuid := gen_random_uuid();
  caja_a uuid := gen_random_uuid(); dev_a uuid := gen_random_uuid(); ses_a uuid := gen_random_uuid();
  caja_b uuid := gen_random_uuid(); dev_b uuid := gen_random_uuid(); ses_b uuid := gen_random_uuid();
  hoy date; ayer date; r jsonb; h text; hb text; k integer; s text;
begin
  -- ------------------------------------------------ paquete de comparación sin RPC públicas
  perform pg_temp.eq('sin fin_resumen_v1', to_regprocedure('public.fin_resumen_v1(uuid,date,date)'), null::regprocedure);
  perform pg_temp.eq('sin fin_detalle_v1', to_regprocedure('public.fin_detalle_v1(uuid,date,text,integer,text)'), null::regprocedure);
  perform pg_temp.eq('sin RPC fin en public',
    (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname like 'fin\_%'), 0::bigint);
  perform pg_temp.eq('ninguna función fin_private ejecutable por authenticated',
    (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'fin_private' and (has_function_privilege('authenticated', p.oid, 'EXECUTE')
                                           or has_function_privilege('anon', p.oid, 'EXECUTE'))), 0::bigint);
  perform pg_temp.eq('ninguna tabla fin_private legible por authenticated',
    (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'fin_private' and c.relkind = 'r'
        and (has_table_privilege('authenticated', c.oid, 'SELECT') or has_table_privilege('anon', c.oid, 'SELECT'))), 0::bigint);
  perform pg_temp.eq('RLS en todas las tablas fin_private',
    (select bool_and(c.relrowsecurity) from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'fin_private' and c.relkind = 'r'), true);

  -- ------------------------------------------------------------------ datos
  insert into auth.users(id) values (dueno_a), (dueno_b);
  insert into public.comercios(id, nombre, timezone, business_day_cutoff)
    values (a, 'FIN cron A', 'America/Argentina/Buenos_Aires', '00:00'),
           (b, 'FIN cron B', 'America/Argentina/Buenos_Aires', '00:00');
  hoy := private.business_date(a, clock_timestamp()); ayer := hoy - 1;
  insert into public.comercio_miembros(comercio_id, user_id, rol, activo) values (a, dueno_a, 'duenio', true), (b, dueno_b, 'duenio', true);
  insert into public.cajas(id, comercio_id, codigo, nombre) values (caja_a, a, 'ca', 'Caja A'), (caja_b, b, 'cb', 'Caja B');
  insert into public.comercio_dispositivos(id, comercio_id, user_id, caja_id, nombre)
    values (dev_a, a, dueno_a, caja_a, 'Equipo A'), (dev_b, b, dueno_b, caja_b, 'Equipo B');
  insert into public.caja_sesiones(id, comercio_id, caja_id, device_id, abierta_por, opened_at_device, business_date, estado)
    values (ses_a, a, caja_a, dev_a, dueno_a, ayer::timestamp + interval '8 h', ayer, 'abierta'),
           (ses_b, b, caja_b, dev_b, dueno_b, ayer::timestamp + interval '8 h', ayer, 'abierta');
  for k in 1..5 loop
    insert into public.ventas(id, comercio_id, legacy_id, caja_sesion_id, device_id, ticket_seq, ticket_ref,
        occurred_at_device, received_at_server, business_date, subtotal, total, forma)
      values (gen_random_uuid(), a, 'ca' || k, ses_a, dev_a, k, 'CA-' || k, ayer::timestamp + interval '10 h',
              clock_timestamp(), ayer, 100 * k + 0.01, 100 * k + 0.01, 'efectivo');
  end loop;
  insert into public.ventas(id, comercio_id, legacy_id, caja_sesion_id, device_id, ticket_seq, ticket_ref,
      occurred_at_device, received_at_server, business_date, subtotal, total, forma)
    values (gen_random_uuid(), b, 'cb1', ses_b, dev_b, 1, 'CB-1', ayer::timestamp + interval '10 h', clock_timestamp(), ayer, 999, 999, 'efectivo');
  insert into public.venta_pagos(comercio_id, venta_id, forma, monto)
    select comercio_id, id, 'efectivo', total from public.ventas where comercio_id in (a, b);

  -- B tiene su proyección propia; no debe cambiar por los pulsos de A.
  perform fin_private.cargar_historia(b, ayer - 2, hoy);
  hb := pg_temp.huella(b);

  -- ------------------------------------------------------------ autorización y cobertura
  perform pg_temp.eq('sin autorización', fin_private.pulso_lote(a)->>'estado', 'no_autorizado');
  perform pg_temp.eq('cotejo sin autorización', fin_private.pulso_cotejo(a)->>'estado', 'no_autorizado');
  perform pg_temp.eq('sin autorización no proyecta', (select count(*) from fin_private.contribuciones where comercio_id = a), 0::bigint);
  insert into fin_private.trabajo_comercio (comercio_id, habilitado) values (a, true);
  begin
    insert into fin_private.trabajo_comercio (comercio_id, habilitado) values (b, true);
    raise exception 'TEST_FAIL se autorizó un segundo comercio';
  exception when unique_violation then null;
  end;
  perform pg_temp.eq('autorizado sin historia', fin_private.pulso_lote(a)->>'estado', 'sin_cobertura');
  perform pg_temp.eq('sin historia no proyecta', (select count(*) from fin_private.contribuciones where comercio_id = a), 0::bigint);
  perform pg_temp.eq('cotejo sin historia', fin_private.pulso_cotejo(a)->>'estado', 'sin_cobertura');

  -- Inicializar A con historia acotada; después, ventas nuevas para las tandas.
  perform fin_private.cargar_historia(a, ayer - 2, hoy);
  perform pg_temp.eq('historia inicial', (select tickets from fin_private.diario where comercio_id = a and dia = ayer), 5);
  for k in 6..10 loop
    insert into public.ventas(id, comercio_id, legacy_id, caja_sesion_id, device_id, ticket_seq, ticket_ref,
        occurred_at_device, received_at_server, business_date, subtotal, total, forma)
      values (gen_random_uuid(), a, 'ca' || k, ses_a, dev_a, k, 'CA-' || k, ayer::timestamp + interval '11 h',
              clock_timestamp(), ayer, 50, 50, 'efectivo');
  end loop;
  insert into public.venta_pagos(comercio_id, venta_id, forma, monto)
    select comercio_id, id, 'efectivo', total from public.ventas v where comercio_id = a and ticket_seq > 5;

  -- ------------------------------------------------------- tanda llena y pulso siguiente
  r := fin_private.pulso_lote(a, 2);
  perform pg_temp.eq('tanda llena', r->>'estado', 'pendiente');
  -- El día marcado se recalcula entero desde las fuentes; el cursor solo avanza el límite.
  perform pg_temp.eq('tanda llena recalcula el día', (select tickets from fin_private.diario where comercio_id = a and dia = ayer), 10);
  perform pg_temp.eq('tanda llena avanza el cursor hasta el límite',
    (select count(*) from public.ventas v join fin_private.cursores k on k.comercio_id = v.comercio_id and k.fuente = 'ventas'
      where v.comercio_id = a and (v.received_at_server, v.id) > (k.marca_at, k.marca_id)), 3::bigint);
  r := fin_private.pulso_lote(a, 2);
  perform pg_temp.eq('segundo pulso sigue', r->>'estado', 'pendiente');
  r := fin_private.pulso_lote(a, 2);
  perform pg_temp.eq('tercer pulso al día', r->>'estado', 'al_dia');
  perform pg_temp.eq('todas las ventas', (select tickets from fin_private.diario where comercio_id = a and dia = ayer), 10);
  perform pg_temp.eq('importe exacto', (select vendido from fin_private.diario where comercio_id = a and dia = ayer), 1750.05);
  perform pg_temp.eq('referencia sin diferencias', (select count(*) from fin_private.comparar_referencia(a, ayer - 2, hoy)), 0::bigint);
  perform pg_temp.eq('bitácora de lotes', (select array_agg(estado order by id) from fin_private.pulsos where comercio_id = a and trabajo = 'lote'),
    array['no_autorizado', 'sin_cobertura', 'pendiente', 'pendiente', 'al_dia']);
  perform pg_temp.eq('sin duplicados',
    (select count(*) - count(distinct (fuente, id_origen, componente)) from fin_private.contribuciones where comercio_id = a), 0::bigint);

  -- ------------------------------------------------------- fallo sin progreso parcial
  insert into public.ventas(id, comercio_id, legacy_id, caja_sesion_id, device_id, ticket_seq, ticket_ref,
      occurred_at_device, received_at_server, business_date, subtotal, total, forma)
    values (gen_random_uuid(), a, 'ca11', ses_a, dev_a, 11, 'CA-11', ayer::timestamp + interval '12 h', clock_timestamp(), ayer, 7, 7, 'efectivo');
  create function pg_temp.falla_pulso() returns trigger language plpgsql as $f$
  begin raise exception 'FALLA_PULSO_SIMULADA'; end $f$;
  create trigger fin_falla_pulso before insert or update on fin_private.diario for each row execute function pg_temp.falla_pulso();
  h := pg_temp.huella(a);
  k := (select count(*) from fin_private.pulsos where comercio_id = a);
  begin
    perform fin_private.pulso_lote(a);
    raise exception 'TEST_FAIL el pulso no falló';
  exception when others then
    if sqlerrm <> 'FALLA_PULSO_SIMULADA' then raise; end if;
  end;
  perform pg_temp.eq('fallo sin progreso', pg_temp.huella(a), h);
  perform pg_temp.eq('fallo sin bitácora', (select count(*) from fin_private.pulsos where comercio_id = a), k::bigint);
  drop trigger fin_falla_pulso on fin_private.diario;
  perform pg_temp.eq('reintento recupera', fin_private.pulso_lote(a)->>'estado', 'al_dia');
  perform pg_temp.eq('reintento cuenta la venta', (select tickets from fin_private.diario where comercio_id = a and dia = ayer), 11);

  -- ------------------------------------------------------------ pausa interna
  update fin_private.trabajo_comercio set habilitado = false where comercio_id = a;
  insert into public.ventas(id, comercio_id, legacy_id, caja_sesion_id, device_id, ticket_seq, ticket_ref,
      occurred_at_device, received_at_server, business_date, subtotal, total, forma)
    values (gen_random_uuid(), a, 'ca12', ses_a, dev_a, 12, 'CA-12', ayer::timestamp + interval '13 h', clock_timestamp(), ayer, 3, 3, 'efectivo');
  h := pg_temp.huella(a);
  perform pg_temp.eq('pausado', fin_private.pulso_lote(a)->>'estado', 'no_autorizado');
  perform pg_temp.eq('pausa sin progreso', pg_temp.huella(a), h);
  update fin_private.trabajo_comercio set habilitado = true where comercio_id = a;
  perform pg_temp.eq('reanudado', fin_private.pulso_lote(a)->>'estado', 'al_dia');
  perform pg_temp.eq('reanudación cuenta la venta', (select tickets from fin_private.diario where comercio_id = a and dia = ayer), 12);

  -- ------------------------------------------------------------ cotejo programado
  update fin_private.diario set vendido = vendido + 1 where comercio_id = a and dia = ayer;  -- agregado alterado
  r := fin_private.pulso_cotejo(a);
  perform pg_temp.eq('cotejo ejecutado', r->>'estado', 'ejecutado');
  perform pg_temp.eq('cotejo repara', r->'dias_con_diferencia', to_jsonb(array[ayer]));
  perform pg_temp.eq('cotejo acota historia', r->>'desde', (ayer - 2)::text);
  perform pg_temp.eq('cotejo vigente', fin_private.pulso_cotejo(a)->>'estado', 'vigente');
  perform pg_temp.eq('referencia tras cotejo', (select count(*) from fin_private.comparar_referencia(a, ayer - 2, hoy)), 0::bigint);

  -- ------------------------------------------------------------ aislamiento
  perform pg_temp.eq('comercio B intacto', pg_temp.huella(b), hb);
  perform pg_temp.eq('pulsos solo de A', (select count(*) from fin_private.pulsos where comercio_id = b), 0::bigint);

  -- ------------------------------------------------------------ acceso
  foreach s in array array[
      'select * from fin_private.diario',
      'select * from fin_private.pulsos',
      'select * from fin_private.trabajo_comercio',
      'select fin_private.pulso_lote(''' || a || ''')',
      'select fin_private.pulso_cotejo(''' || a || ''')',
      'select fin_private.procesar_lote(''' || a || ''')',
      'select public.fin_resumen_v1(''' || a || ''', current_date - 30, current_date)',
      'select public.fin_detalle_v1(''' || a || ''', current_date)'] loop
    perform pg_temp.eq('dueño autenticado: ' || s, pg_temp.denegado('authenticated', dueno_a, s), true);
    perform pg_temp.eq('anon: ' || s, pg_temp.denegado('anon', null, s), true);
  end loop;

  raise notice 'FIN1 CRON OK: paquete de comparación y pulsos verificados';
end $$;

rollback;
