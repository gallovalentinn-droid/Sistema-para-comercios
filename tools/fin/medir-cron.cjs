#!/usr/bin/env node
// FIN1: medición de los pulsos programados en el laboratorio de Docker. Nunca contra producción.
// 30 días con actividad que terminan hoy, recibos MP dentro de la ventana de 3 días, atraso acumulado
// y latencia de registrar ventas con los trabajos de pg_cron activos y pausados.
// Uso: node tools/fin/medir-cron.cjs [--salida archivo.json]
// Variables: FIN_CARGA_COMERCIOS (5), FIN_CARGA_VENTAS_DIA (270), FIN_LATENCIA_VENTAS (400).
const fs=require('node:fs');
const lab=require('./cron-laboratorio.cjs');
const sintetica='fin_resumen_test_20261203';
const comercios=Number(process.env.FIN_CARGA_COMERCIOS||5);
const ventasDia=Number(process.env.FIN_CARGA_VENTAS_DIA||270);
const muestras=Number(process.env.FIN_LATENCIA_VENTAS||400);
const dias=30;
const id=n=>'f2000000-0000-4000-8000-'+String(n).padStart(12,'0');
const P=id(1);
const q=s=>lab.psql(sintetica,s);
const esperar=ms=>new Promise(r=>setTimeout(r,ms));
const MS=`create function pg_temp.ms(q text) returns numeric language plpgsql as $f$
  declare t timestamptz := clock_timestamp(); r jsonb; begin execute q into r; perform set_config('fin.r', coalesce(r::text,''), false);
  return round(extract(epoch from clock_timestamp() - t)::numeric * 1000, 1); end $f$;`;
async function medir(sql){const out=(await q(MS+`select pg_temp.ms(${lit(sql)}); select current_setting('fin.r');`)).split('\n');
  return {ms:Number(out[0]),r:out[1]?JSON.parse(out[1]):null};}
const lit=s=>"'"+String(s).replaceAll("'","''")+"'";
const est=a=>{const s=[...a].sort((x,y)=>x-y),p=k=>s[Math.min(s.length-1,Math.floor(k*s.length))];
  return {n:s.length,p50:p(0.5),p95:p(0.95),p99:p(0.99),max:s[s.length-1]};};
const ids=[...Array(comercios)].map((_,i)=>i+1);

const limpiar=()=>q(`set session_replication_role = replica;
  do $$ declare c uuid; begin
  foreach c in array array[${ids.map(i=>lit(id(i))+'::uuid').join(',')}] loop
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
  delete from auth.users where id in (${ids.map(i=>lit(id(100+i))).join(',')});`);

// Días operativos hoy-29..hoy; los de hoy llegan hasta la hora actual.
const generar=()=>q(`do $$
declare s int; c uuid; u uuid; cj uuid; dv uuid; ss uuid; cl uuid; acc uuid;
  hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date; d0 date := hoy - ${dias-1};
begin
for s in 1..${comercios} loop
  c := ('f2000000-0000-4000-8000-' || lpad(s::text, 12, '0'))::uuid; u := ('f2000000-0000-4000-8000-' || lpad((100+s)::text, 12, '0'))::uuid;
  cj := gen_random_uuid(); dv := gen_random_uuid(); ss := gen_random_uuid(); cl := gen_random_uuid(); acc := gen_random_uuid();
  insert into auth.users(id) values (u);
  insert into public.comercios(id, nombre, timezone, business_day_cutoff) values (c, 'FIN medicion '||s, 'America/Argentina/Buenos_Aires', '00:00');
  insert into public.comercio_miembros(comercio_id, user_id, rol, activo) values (c, u, 'duenio', true);
  insert into public.cajas(id, comercio_id, codigo, nombre) values (cj, c, 'med', 'Caja medicion');
  insert into public.comercio_dispositivos(id, comercio_id, user_id, caja_id, nombre) values (dv, c, u, cj, 'Equipo medicion');
  insert into public.caja_sesiones(id, comercio_id, caja_id, device_id, abierta_por, opened_at_device, business_date, estado)
    values (ss, c, cj, dv, u, d0 + time '08:00', d0, 'abierta');
  insert into public.clientes(id, comercio_id, legacy_id, nombre, alta_at_device) values (cl, c, 'cli', 'Cliente medicion', d0 + time '08:00');
  insert into mp_private.accounts(id, commerce, provider, data) values (acc, c, (920000000 + s)::text, '{}');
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

let seq=50_000_000;
const nuevas=k=>{const a=seq;seq+=k;return `
  insert into public.ventas(id, comercio_id, legacy_id, caja_sesion_id, device_id, ticket_seq, ticket_ref,
      occurred_at_device, received_at_server, business_date, subtotal, total, forma)
  select gen_random_uuid(), '${P}', 'N'||k, s.id, s.device_id, k, 'N-'||k, now(), now(),
         (now() at time zone 'America/Argentina/Buenos_Aires')::date, 700, 700, 'efectivo'
    from public.caja_sesiones s, generate_series(${a}, ${a+k-1}) k where s.comercio_id = '${P}';
  insert into public.venta_pagos(comercio_id, venta_id, forma, monto)
  select comercio_id, id, 'efectivo', 700 from public.ventas where comercio_id = '${P}' and ticket_seq between ${a} and ${a+k-1};`;};

// Registrar venta = una transacción confirmada con la venta y su pago, como la sincronización de Caja.
async function latenciaCaja(etiqueta){
  const a=seq;seq+=muestras;
  const out=await q(`create temp table lat (ms numeric);
    do $d$ declare k int; t timestamptz; v uuid; s record; begin
      select id, device_id into s from public.caja_sesiones where comercio_id = '${P}';
      for k in ${a}..${a+muestras-1} loop
        t := clock_timestamp(); v := gen_random_uuid();
        insert into public.ventas(id, comercio_id, legacy_id, caja_sesion_id, device_id, ticket_seq, ticket_ref,
            occurred_at_device, received_at_server, business_date, subtotal, total, forma)
          values (v, '${P}', 'C'||k, s.id, s.device_id, k, 'C-'||k, now(), clock_timestamp(),
                  (now() at time zone 'America/Argentina/Buenos_Aires')::date, 900, 900, 'efectivo');
        insert into public.venta_pagos(comercio_id, venta_id, forma, monto) values ('${P}', v, 'efectivo', 900);
        commit;
        insert into lat values (round(extract(epoch from clock_timestamp() - t)::numeric * 1000, 3));
        perform pg_sleep(0.02);
      end loop; commit; end $d$;
    select string_agg(ms::text, ',') from lat;`);
  return {etiqueta,...est(out.split('\n').pop().split(',').map(Number))};
}

async function main(){
  if(await q('select current_database()')!==sintetica)throw new Error('Base inesperada');
  const informe={base:sintetica,comercios,ventas_por_dia:ventasDia,dias_activos:dias,muestras_latencia:muestras};
  await lab.activar(false).catch(()=>{});
  await limpiar();
  try{
    let t=Date.now();await generar();informe.generacion_ms=Date.now()-t;
    informe.volumen=JSON.parse(await q(`select json_build_object('ventas_total',(select count(*) from public.ventas where comercio_id::text like 'f2000000%'),
      'ventas_piloto',(select count(*) from public.ventas where comercio_id='${P}'),
      'recibos_mp_piloto',(select count(*) from mp_private.receipts where commerce='${P}'),
      'recibos_mp_ultimos_3_dias',(select count(*) from mp_private.receipts r join public.ventas v on v.comercio_id=r.commerce and v.legacy_id=r.sale
         where r.commerce='${P}' and v.business_date >= (now() at time zone 'America/Argentina/Buenos_Aires')::date - 2),
      'ventas_hoy',(select count(*) from public.ventas where comercio_id='${P}' and business_date=(now() at time zone 'America/Argentina/Buenos_Aires')::date))`));
    informe.cargar_historia_30_dias_ms=(await medir(`select fin_private.cargar_historia('${P}', (now() at time zone 'America/Argentina/Buenos_Aires')::date - ${dias-1}, (now() at time zone 'America/Argentina/Buenos_Aires')::date)`)).ms;
    await q(`insert into fin_private.trabajo_comercio (comercio_id, habilitado) values ('${P}', true)
      on conflict (comercio_id) do update set habilitado = true; delete from fin_private.trabajo_comercio where comercio_id <> '${P}';`);

    // Tandas: sin cambios (solo ventana MP con recibos) y con 30 ventas nuevas.
    const sinCambios=[];for(let i=0;i<5;i++)sinCambios.push((await medir(`select fin_private.pulso_lote('${P}')`)).ms);
    informe.pulso_lote_sin_cambios_ms=est(sinCambios);
    const con30=[];for(let i=0;i<5;i++){await q(nuevas(30));con30.push((await medir(`select fin_private.pulso_lote('${P}')`)).ms);}
    informe.pulso_lote_30_ventas_ms=est(con30);

    // Atraso acumulado: unas 4,5 jornadas de ventas llegan juntas; tandas de 500 por fuente.
    await q(nuevas(1200));
    const atraso=[];
    for(let i=0;i<20;i++){const m=await medir(`select fin_private.pulso_lote('${P}')`);atraso.push({ms:m.ms,filas:m.r.filas,estado:m.r.estado});if(m.r.estado==='al_dia')break;}
    informe.atraso_1200_ventas={pulsos:atraso.length,detalle:atraso};

    // Cotejo de 30 días: sin diferencias y con un día alterado.
    const cotejo=[];
    for(let i=0;i<3;i++){await q(`delete from fin_private.estado_cotejo where comercio_id='${P}'`);
      const m=await medir(`select fin_private.pulso_cotejo('${P}', 30)`);cotejo.push({ms:m.ms,estado:m.r.estado,dias_revisados:m.r.dias_revisados,reparados:m.r.dias_con_diferencia.length});}
    informe.pulso_cotejo_30_dias=cotejo;
    await q(`delete from fin_private.estado_cotejo where comercio_id='${P}';
      update fin_private.diario set vendido = vendido + 1 where comercio_id='${P}' and dia = (now() at time zone 'America/Argentina/Buenos_Aires')::date - 10;`);
    const rep=await medir(`select fin_private.pulso_cotejo('${P}', 30)`);
    informe.pulso_cotejo_con_reparacion={ms:rep.ms,dias_con_diferencia:rep.r.dias_con_diferencia};
    informe.pulso_cotejo_vigente_ms=(await medir(`select fin_private.pulso_cotejo('${P}', 30)`)).ms;
    informe.referencia_30_dias=Number(await q(`select count(*) from fin_private.comparar_referencia('${P}', (now() at time zone 'America/Argentina/Buenos_Aires')::date - ${dias-1}, (now() at time zone 'America/Argentina/Buenos_Aires')::date)`));

    // Latencia de Caja: pausado, activo con cadencia de estrés, pausado otra vez.
    // Activo = lote cada 2 s y cotejo cada 3 s que trabaja de verdad (se borra su marca de una hora):
    // cota superior, unas 100 veces más frecuente que la cadencia propuesta de 5 minutos.
    await lab.registrar(P,{loteCron:'2 seconds',cotejoCron:'3 seconds',tiempo:'240s'});
    informe.latencia_caja_ms=[await latenciaCaja('pausado (antes)')];
    const inicioActivo=await q('select clock_timestamp()::text');
    await lab.activar(true);
    let forzar=true;
    const forzador=(async()=>{while(forzar){await q(`delete from fin_private.estado_cotejo where comercio_id='${P}'`).catch(()=>{});await esperar(2500);}})();
    try{informe.latencia_caja_ms.push(await latenciaCaja('activo (estrés: lote 2 s, cotejo 3 s)'));}
    finally{forzar=false;await forzador;await lab.activar(false);}
    const fin=Date.now()+30000;while(await lab.procesosEnCurso()!=='0'&&Date.now()<fin)await esperar(300);
    informe.pulsos_durante_activo=JSON.parse(await q(`select coalesce(json_agg(x),'[]') from (select trabajo, estado, count(*) as n,
        round(avg(extract(epoch from fin_at - inicio_at))::numeric * 1000, 1) as ms_prom, round(max(extract(epoch from fin_at - inicio_at))::numeric * 1000, 1) as ms_max
      from fin_private.pulsos where comercio_id='${P}' and inicio_at > '${inicioActivo}' group by 1, 2 order by 1, 2) x`));
    informe.cron_fallidos_durante_activo=Number(await lab.psql('postgres',`select count(*) from cron.job_run_details d join cron.job j using (jobid)
      where j.jobname like 'fin1-piloto-%' and d.start_time > '${inicioActivo}' and d.status = 'failed'`));
    informe.latencia_caja_ms.push(await latenciaCaja('pausado (después)'));
    await q(`select fin_private.pulso_lote('${P}', 5000)`);
    informe.referencia_final=Number(await q(`select count(*) from fin_private.comparar_referencia('${P}', (now() at time zone 'America/Argentina/Buenos_Aires')::date - ${dias-1}, (now() at time zone 'America/Argentina/Buenos_Aires')::date)`));
    informe.duplicados=Number(await q(`select count(*) - count(distinct (fuente, id_origen, componente)) from fin_private.contribuciones where comercio_id='${P}'`));
    // Dejar los trabajos con la cadencia propuesta y desactivados.
    await lab.registrar(P,{});
  }finally{
    await lab.activar(false).catch(()=>{});
    await limpiar();
  }
  informe.trabajos_finales=JSON.parse(await lab.psql('postgres',`select json_agg(json_build_object('job',jobname,'cron',schedule,'base',database,'activo',active) order by jobname)
    from cron.job where jobname like 'fin1-piloto-%'`));
  const json=JSON.stringify(informe,null,2);
  const i=process.argv.indexOf('--salida');if(i>0)fs.writeFileSync(process.argv[i+1],json+'\n');
  console.log(json);
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
