#!/usr/bin/env node
// Medición de carga de FIN1 en la base sintética de Docker. Nunca contra producción.
// Uso: node tools/fin/medir-carga.cjs [--salida archivo.json]
// Variables: FIN_CARGA_COMERCIOS (5), FIN_CARGA_VENTAS_DIA (270), FIN_CARGA_DIAS (31).
const {execFile}=require('node:child_process');
const fs=require('node:fs');
const container='supabase_db_micomercio-prueba-local';
const database='fin_resumen_test_20261203';
const comercios=Number(process.env.FIN_CARGA_COMERCIOS||5);
const ventasDia=Number(process.env.FIN_CARGA_VENTAS_DIA||270);
const dias=Number(process.env.FIN_CARGA_DIAS||31);
const desde='2026-10-01';
const hasta=new Date(Date.parse(desde+'T00:00:00Z')+(dias-1)*86400000).toISOString().slice(0,10);
const id=n=>'f1000000-0000-4000-8000-'+String(n).padStart(12,'0');
const P=id(1),duenoP=id(101);

function psql(q){return new Promise((res,rej)=>{const c=execFile('docker',['exec','-i',container,'psql','-X','-q','-tA','-v','ON_ERROR_STOP=1','-U','postgres','-d',database],
  {maxBuffer:16*1024*1024},(e,out,err)=>e?rej(new Error(err||e.message)):res(out.trim()));c.stdin.end(q);});}
const MS=`create function pg_temp.ms(q text) returns numeric language plpgsql as $f$
  declare t timestamptz := clock_timestamp(); begin execute q; return round(extract(epoch from clock_timestamp() - t)::numeric * 1000, 1); end $f$;`;
const medir=async(q,pre='')=>{const v=Number((await psql(MS+pre+`select pg_temp.ms(${lit(q)});`)).split('\n').pop());if(!Number.isFinite(v))throw new Error('Medición inválida: '+q);return v;};
const lit=s=>"'"+String(s).replaceAll("'","''")+"'";
const mediana=a=>[...a].sort((x,y)=>x-y)[Math.floor(a.length/2)];
async function repetir(n,f){const r=[];for(let i=0;i<n;i++)r.push(await f());return {mediana:mediana(r),min:Math.min(...r),max:Math.max(...r)};}

const ids=[...Array(comercios)].map((_,i)=>i+1);
const limpiar=()=>psql(`set session_replication_role = replica;
  do $$ declare c uuid; begin
  foreach c in array array[${ids.map(i=>lit(id(i))+'::uuid').join(',')}] loop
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

const generar=()=>psql(`do $$
declare s int; c uuid; u uuid; cj uuid := gen_random_uuid(); dv uuid; ss uuid; cl uuid; acc uuid; n int := ${ventasDia*dias};
begin
for s in 1..${comercios} loop
  c := ('f1000000-0000-4000-8000-' || lpad(s::text, 12, '0'))::uuid; u := ('f1000000-0000-4000-8000-' || lpad((100+s)::text, 12, '0'))::uuid;
  cj := gen_random_uuid(); dv := gen_random_uuid(); ss := gen_random_uuid(); cl := gen_random_uuid(); acc := gen_random_uuid();
  insert into auth.users(id) values (u);
  insert into public.comercios(id, nombre, timezone, business_day_cutoff) values (c, 'FIN carga '||s, 'America/Argentina/Buenos_Aires', '00:00');
  insert into public.comercio_miembros(comercio_id, user_id, rol, activo) values (c, u, 'duenio', true);
  insert into public.cajas(id, comercio_id, codigo, nombre) values (cj, c, 'carga', 'Caja carga');
  insert into public.comercio_dispositivos(id, comercio_id, user_id, caja_id, nombre) values (dv, c, u, cj, 'Equipo carga');
  insert into public.caja_sesiones(id, comercio_id, caja_id, device_id, abierta_por, opened_at_device, business_date, estado)
    values (ss, c, cj, dv, u, '${desde} 08:00-03', '${desde}', 'abierta');
  insert into public.clientes(id, comercio_id, legacy_id, nombre, alta_at_device) values (cl, c, 'cli', 'Cliente carga', '${desde} 08:00-03');
  insert into mp_private.accounts(id, commerce, provider, data) values (acc, c, (910000000 + s)::text, '{}');
  insert into public.ventas(id, comercio_id, legacy_id, caja_sesion_id, device_id, ticket_seq, ticket_ref,
      occurred_at_device, received_at_server, business_date, subtotal, total, forma)
  select gen_random_uuid(), c, 'L'||k, ss, dv, k, 'L-'||k, ts, ts + interval '2 s',
         (ts at time zone 'America/Argentina/Buenos_Aires')::date, monto, monto, forma
    from (select k, timestamptz '${desde} 08:00-03' + ((k-1)/${ventasDia}) * interval '1 day' + ((k-1)%${ventasDia}) * interval '3 min' as ts,
                 (100 + (k*37) % 9000)::numeric(14,2) as monto, (array['efectivo','transferencia','tarjeta'])[1 + k%3] as forma
            from generate_series(1, n) k) x;
  insert into public.venta_pagos(comercio_id, venta_id, forma, monto) select c, v.id, v.forma, v.total from public.ventas v where v.comercio_id = c;
  insert into public.venta_anulaciones(comercio_id, venta_id, motivo, anulada_por, occurred_at_device)
  select c, v.id, 'carga', u, v.occurred_at_device + interval '5 min' from public.ventas v where v.comercio_id = c and v.ticket_seq % 97 = 0;
  insert into mp_private.receipts(account, payment, commerce, sale, data)
  select acc, 'P'||s||'-'||v.ticket_seq, c, v.legacy_id,
         jsonb_build_object('kind','transfer','amountCents',(v.total*100)::bigint,'verifiedAt',v.received_at_server)
    from public.ventas v where v.comercio_id = c and v.forma = 'transferencia' and v.ticket_seq % 2 = 0;
  insert into public.egresos(id, comercio_id, legacy_id, caja_sesion_id, device_id, monto, forma, caja_fisica, motivo,
      occurred_at_device, received_at_server, business_date)
  select gen_random_uuid(), c, 'E'||k, ss, dv, 500 + k, 'efectivo', 'general',
         (array['Pago a proveedor','Servicios (luz, gas, internet)','Retiro del dueño','pan','Sueldos'])[1 + k%5],
         ts, ts + interval '1 s', (ts at time zone 'America/Argentina/Buenos_Aires')::date
    from (select k, timestamptz '${desde} 09:00-03' + ((k-1)/5) * interval '1 day' + ((k-1)%5) * interval '2 h' as ts
            from generate_series(1, ${5*dias}) k) x;
  insert into public.pagos_fiado(id, comercio_id, legacy_id, cliente_id, caja_sesion_id, device_id, monto, forma,
      occurred_at_device, received_at_server, business_date)
  select gen_random_uuid(), c, 'F'||k, cl, ss, dv, 1000, 'efectivo', ts, ts + interval '1 s', (ts at time zone 'America/Argentina/Buenos_Aires')::date
    from (select k, timestamptz '${desde} 10:00-03' + ((k-1)/3) * interval '1 day' + ((k-1)%3) * interval '3 h' as ts
            from generate_series(1, ${3*dias}) k) x;
end loop;
end $$;
analyze public.ventas; analyze public.venta_pagos; analyze public.venta_anulaciones; analyze public.egresos;
analyze public.pagos_fiado; analyze mp_private.receipts;`);

const INDICES=[
  ['fin_ventas_marca_idx','public.ventas (comercio_id, received_at_server, id)'],
  ['fin_venta_pagos_marca_idx','public.venta_pagos (comercio_id, created_at, id)'],
  ['fin_venta_anulaciones_marca_idx','public.venta_anulaciones (comercio_id, created_at, id)'],
  ['fin_pagos_fiado_marca_idx','public.pagos_fiado (comercio_id, received_at_server, id)'],
  ['fin_egresos_marca_idx','public.egresos (comercio_id, received_at_server, id)'],
  ['fin_egreso_reversiones_marca_idx','public.egreso_reversiones (comercio_id, created_at, id)'],
  ['fin_pagos_fiado_dia_idx','public.pagos_fiado (comercio_id, business_date)'],
  ['fin_egresos_dia_idx','public.egresos (comercio_id, business_date)'],
];
const crearIndices=()=>psql(INDICES.map(([n,d])=>`create index if not exists ${n} on ${d};`).join('\n')+'analyze public.ventas; analyze public.venta_pagos; analyze public.egresos; analyze public.pagos_fiado;');
const borrarIndices=()=>psql(INDICES.map(([n])=>`drop index if exists public.${n};`).join('\n'));

let seqInc=10_000_000;
const incremento=k=>{const desdeSeq=seqInc;seqInc+=k;return `
  insert into public.ventas(id, comercio_id, legacy_id, caja_sesion_id, device_id, ticket_seq, ticket_ref,
      occurred_at_device, received_at_server, business_date, subtotal, total, forma)
  select gen_random_uuid(), '${P}', 'I'||k, s.id, s.device_id, k, 'I-'||k, timestamptz '${hasta} 21:00-03', now(), '${hasta}', 700, 700, 'efectivo'
    from public.caja_sesiones s, generate_series(${desdeSeq}, ${desdeSeq+k-1}) k where s.comercio_id = '${P}';
  insert into public.venta_pagos(comercio_id, venta_id, forma, monto)
  select comercio_id, id, 'efectivo', 700 from public.ventas where comercio_id = '${P}' and ticket_seq between ${desdeSeq} and ${desdeSeq+k-1};`;};

async function explicar(){
  const out={};
  for(const [fuente,consulta] of [
    ['ventas',`select t.received_at_server, t.id, t.business_date from public.ventas t where t.comercio_id = '${P}'
       and (t.received_at_server, t.id) > (select marca_at, marca_id from fin_private.cursores where comercio_id = '${P}' and fuente = 'ventas')
       order by 1, 2 limit 500`],
    ['venta_pagos',`select t.created_at, t.id from public.venta_pagos t where t.comercio_id = '${P}'
       and (t.created_at, t.id) > (select marca_at, marca_id from fin_private.cursores where comercio_id = '${P}' and fuente = 'venta_pagos')
       order by 1, 2 limit 500`],
    ['egresos',`select t.received_at_server, t.id from public.egresos t where t.comercio_id = '${P}'
       and (t.received_at_server, t.id) > (select marca_at, marca_id from fin_private.cursores where comercio_id = '${P}' and fuente = 'egresos')
       order by 1, 2 limit 500`]]){
    const plan=await psql(`explain (analyze, buffers, costs off, summary on) ${consulta}`);
    out[fuente]={plan:plan.split('\n').filter(l=>/Scan|Execution Time|Buffers: shared/.test(l)).map(l=>l.trim()).slice(0,6)};
  }
  return out;
}

async function corrida(etiqueta){
  await psql(`delete from fin_private.contribuciones where comercio_id='${P}'; delete from fin_private.diario where comercio_id='${P}';
    delete from fin_private.dias_pendientes where comercio_id='${P}'; delete from fin_private.cursores where comercio_id='${P}';
    delete from fin_private.estado where comercio_id='${P}';`);
  const r={etiqueta};
  r.cargar_historia_ms=await medir(`select fin_private.cargar_historia('${P}','${desde}','${hasta}')`);
  r.contribuciones=Number(await psql(`select count(*) from fin_private.contribuciones where comercio_id='${P}'`));
  r.lote_sin_cambios_ms=await repetir(5,()=>medir(`select fin_private.procesar_lote('${P}')`));
  r.lote_30_ventas_ms=await repetir(3,async()=>{await psql(incremento(30));return medir(`select fin_private.procesar_lote('${P}')`);});
  const sub=`select set_config('request.jwt.claim.sub', '${duenoP}', false); set role authenticated;`;
  r.resumen_30_dias_ms=await repetir(5,()=>medir(`select public.fin_resumen_v1('${P}','${desde}','${hasta}')`,sub));
  r.cotejo_3_dias_ms=await medir(`select fin_private.cotejar('${P}','${hasta}'::date - 2,'${hasta}')`);
  r.referencia_31_dias_ms=await medir(`select count(*) from fin_private.comparar_referencia('${P}','${desde}','${hasta}')`);
  r.diferencias_referencia=Number(await psql(`select count(*) from fin_private.comparar_referencia('${P}','${desde}','${hasta}')`));
  r.explain=await explicar();
  return r;
}

// Impacto en la caja: latencia de inserción de una venta sola vs. mientras corre una carga histórica.
async function impactoCaja(){
  const insertar=()=>medir(`do $i$ declare k int; begin for k in 1..50 loop
    insert into public.ventas(id, comercio_id, legacy_id, caja_sesion_id, device_id, ticket_seq, ticket_ref,
      occurred_at_device, received_at_server, business_date, subtotal, total, forma)
    select gen_random_uuid(), '${id(2)}', 'K'||gen_random_uuid(), s.id, s.device_id, 20000000 + (random()*1e9)::int, 'K-'||gen_random_uuid(),
           now(), now(), '${hasta}', 500, 500, 'efectivo' from public.caja_sesiones s where s.comercio_id = '${id(2)}';
  end loop; end $i$`);
  const sola=await repetir(3,insertar);
  await psql(`delete from fin_private.estado where comercio_id='${P}'`);
  const carga=medir(`select fin_private.cargar_historia('${P}','${desde}','${hasta}')`);
  const durante=await insertar();
  const cargaMs=await carga;
  return {ventas_por_tanda:50,tanda_sola_ms:sola,tanda_durante_carga_ms:durante,carga_concurrente_ms:cargaMs};
}

(async()=>{
  if(await psql('select current_database()')!==database)throw new Error('Base inesperada');
  const inicio=Date.now();
  await borrarIndices();await limpiar();
  const tGen=Date.now();await generar();
  const volumen=JSON.parse(await psql(`select json_build_object('ventas',(select count(*) from public.ventas where comercio_id::text like 'f1000000%'),
    'ventas_piloto',(select count(*) from public.ventas where comercio_id='${P}'),
    'recibos_mp_piloto',(select count(*) from mp_private.receipts where commerce='${P}'))`));
  const informe={base:database,comercios,ventas_por_dia:ventasDia,dias,desde,hasta,volumen,generacion_ms:Date.now()-tGen,corridas:[]};
  try{
    informe.corridas.push(await corrida('indices actuales de V4'));
    await crearIndices();
    informe.indices_candidatos=INDICES.map(([n,d])=>`create index ${n} on ${d}`);
    informe.corridas.push(await corrida('con indices candidatos'));
    informe.impacto_caja=await impactoCaja();
    informe.triggers_fin=Number(await psql(`select count(*) from pg_trigger t join pg_proc p on p.oid=t.tgfoid join pg_namespace n on n.oid=p.pronamespace where n.nspname='fin_private' and not t.tgisinternal`));
  }finally{
    await borrarIndices();await limpiar();
  }
  informe.total_ms=Date.now()-inicio;
  const json=JSON.stringify(informe,null,2);
  const i=process.argv.indexOf('--salida');if(i>0)fs.writeFileSync(process.argv[i+1],json+'\n');
  console.log(json);
})().catch(e=>{console.error(e.message);process.exit(1);});
