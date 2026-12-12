// FIN1: datos sintéticos compartidos por las herramientas de medición del laboratorio de Docker.
// Comercios con 30 días de actividad que terminan hoy, recibos MP, anulaciones, egresos y cobros de fiado.
// Los identificadores llevan un prefijo propio de cada herramienta: limpiar() solo toca ese prefijo.
const lit=s=>"'"+String(s).replaceAll("'","''")+"'";

function datos(prefijo){
  if(!/^[\da-f]{8}$/.test(prefijo))throw new Error('Prefijo inválido');
  const id=n=>`${prefijo}-0000-4000-8000-`+String(n).padStart(12,'0');
  const ids=n=>[...Array(n)].map((_,i)=>i+1);

  const limpiar=(q,comercios)=>q(`set session_replication_role = replica;
  do $$ declare c uuid; begin
  foreach c in array array[${ids(comercios).map(i=>lit(id(i))+'::uuid').join(',')}] loop
    delete from fin_private.trabajo_comercio where comercio_id=c; delete from fin_private.pulsos where comercio_id=c;
    delete from fin_private.estado_cotejo where comercio_id=c;
    delete from fin_private.contribuciones where comercio_id=c; delete from fin_private.diario where comercio_id=c;
    delete from fin_private.dias_pendientes where comercio_id=c; delete from fin_private.cursores where comercio_id=c;
    delete from fin_private.estado where comercio_id=c;
    delete from mp_private.receipts where commerce=c; delete from mp_private.accounts where commerce=c;
    delete from public.egresos where comercio_id=c; delete from public.pagos_fiado where comercio_id=c;
    delete from public.venta_anulaciones where comercio_id=c; delete from public.venta_pagos where comercio_id=c;
    delete from public.ventas where comercio_id=c; delete from public.clientes where comercio_id=c;
    delete from public.caja_sesiones where comercio_id=c; delete from public.comercio_dispositivos where comercio_id=c;
    delete from public.cajas where comercio_id=c; delete from public.comercio_miembros where comercio_id=c;
    delete from public.comercios where id=c;
  end loop; end $$;
  delete from auth.users where id in (${ids(comercios).map(i=>lit(id(100+i))).join(',')});`);

  // Días operativos hoy-(dias-1)..hoy; los de hoy llegan hasta la hora actual.
  const generar=(q,{comercios,ventasDia,dias,proveedor})=>q(`do $$
declare s int; c uuid; u uuid; cj uuid; dv uuid; ss uuid; cl uuid; acc uuid;
  hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date; d0 date := hoy - ${dias-1};
begin
for s in 1..${comercios} loop
  c := ('${prefijo}-0000-4000-8000-' || lpad(s::text, 12, '0'))::uuid; u := ('${prefijo}-0000-4000-8000-' || lpad((100+s)::text, 12, '0'))::uuid;
  cj := gen_random_uuid(); dv := gen_random_uuid(); ss := gen_random_uuid(); cl := gen_random_uuid(); acc := gen_random_uuid();
  insert into auth.users(id) values (u);
  insert into public.comercios(id, nombre, timezone, business_day_cutoff) values (c, 'FIN medicion '||s, 'America/Argentina/Buenos_Aires', '00:00');
  insert into public.comercio_miembros(comercio_id, user_id, rol, activo) values (c, u, 'duenio', true);
  insert into public.cajas(id, comercio_id, codigo, nombre) values (cj, c, 'med', 'Caja medicion');
  insert into public.comercio_dispositivos(id, comercio_id, user_id, caja_id, nombre) values (dv, c, u, cj, 'Equipo medicion');
  insert into public.caja_sesiones(id, comercio_id, caja_id, device_id, abierta_por, opened_at_device, business_date, estado)
    values (ss, c, cj, dv, u, d0 + time '08:00', d0, 'abierta');
  insert into public.clientes(id, comercio_id, legacy_id, nombre, alta_at_device) values (cl, c, 'cli', 'Cliente medicion', d0 + time '08:00');
  insert into mp_private.accounts(id, commerce, provider, data) values (acc, c, (${proveedor} + s)::text, '{}');
  insert into public.ventas(id, comercio_id, legacy_id, caja_sesion_id, device_id, ticket_seq, ticket_ref,
      occurred_at_device, received_at_server, business_date, subtotal, total, forma)
  select gen_random_uuid(), c, 'L'||k, ss, dv, k, 'L-'||k, ts, ts + interval '2 s', (ts at time zone 'America/Argentina/Buenos_Aires')::date, monto, monto, forma
    from (select k, ((d0 + ((k-1)/${ventasDia}))::timestamp + time '08:00' + ((k-1)%${ventasDia}) * interval '3 min') at time zone 'America/Argentina/Buenos_Aires' as ts,
                 (100 + (k*37) % 9000)::numeric(14,2) as monto, (array['efectivo','transferencia','tarjeta'])[1 + k%3] as forma
            from generate_series(1, ${ventasDia*dias}) k) x
   where ts < now() - interval '5 min';
  insert into public.venta_pagos(comercio_id, venta_id, forma, monto) select c, v.id, v.forma, v.total from public.ventas v where v.comercio_id = c;
  insert into public.venta_anulaciones(comercio_id, venta_id, motivo, anulada_por, occurred_at_device)
  select c, v.id, 'medicion', u, v.occurred_at_device + interval '5 min' from public.ventas v where v.comercio_id = c and v.ticket_seq % 97 = 0;
  insert into mp_private.receipts(account, payment, commerce, sale, data)
  select acc, 'Q'||s||'-'||v.ticket_seq, c, v.legacy_id,
         jsonb_build_object('kind','transfer','amountCents',(v.total*100)::bigint,'verifiedAt',v.received_at_server)
    from public.ventas v where v.comercio_id = c and v.forma = 'transferencia' and v.ticket_seq % 2 = 0;
  insert into public.egresos(id, comercio_id, legacy_id, caja_sesion_id, device_id, monto, forma, caja_fisica, motivo,
      occurred_at_device, received_at_server, business_date)
  select gen_random_uuid(), c, 'E'||k, ss, dv, 500 + k, 'efectivo', 'general',
         (array['Pago a proveedor','Servicios (luz, gas, internet)','Retiro del dueño','pan','Sueldos'])[1 + k%5],
         ts, ts + interval '1 s', (ts at time zone 'America/Argentina/Buenos_Aires')::date
    from (select k, ((d0 + ((k-1)/5))::timestamp + time '09:00' + ((k-1)%5) * interval '2 h') at time zone 'America/Argentina/Buenos_Aires' as ts
            from generate_series(1, ${5*dias}) k) x where ts < now() - interval '5 min';
  insert into public.pagos_fiado(id, comercio_id, legacy_id, cliente_id, caja_sesion_id, device_id, monto, forma,
      occurred_at_device, received_at_server, business_date)
  select gen_random_uuid(), c, 'F'||k, cl, ss, dv, 1000, 'efectivo', ts, ts + interval '1 s', (ts at time zone 'America/Argentina/Buenos_Aires')::date
    from (select k, ((d0 + ((k-1)/3))::timestamp + time '10:00' + ((k-1)%3) * interval '3 h') at time zone 'America/Argentina/Buenos_Aires' as ts
            from generate_series(1, ${3*dias}) k) x where ts < now() - interval '5 min';
end loop;
end $$;
analyze public.ventas; analyze public.venta_pagos; analyze public.venta_anulaciones; analyze public.egresos;
analyze public.pagos_fiado; analyze mp_private.receipts;`);

  return {id,limpiar,generar};
}

const est=a=>{const s=[...a].sort((x,y)=>x-y),p=k=>s[Math.min(s.length-1,Math.floor(k*s.length))];
  return {n:s.length,p50:p(0.5),p95:p(0.95),p99:p(0.99),max:s[s.length-1]};};

module.exports={datos,lit,est};
