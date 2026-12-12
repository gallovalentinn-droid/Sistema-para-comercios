#!/usr/bin/env node
// FIN1: medición a la cadencia real en el laboratorio de Docker. Nunca contra producción.
// Trabajos de pg_cron con la cadencia del candidato (lote */5, cotejo 2-59/5 con compuerta horaria),
// 30 días con actividad y recibos MP, y carga continua de Caja durante varias horas.
// Las fases activas y pausadas se alternan bajo la misma carga: cada ciclo de cotejo (S) cae en una
// fase activa y los trabajos se pausan entre S+31 y S+61 min, sin tocar la cadencia del cotejo.
// Se inyectan huecos reales de orden de commit en días viejos (fuera de la ventana MP) y se mide
// cuánto tardan en repararse.
//
// Uso: node tools/fin/medir-cadencia.cjs [--periodos 5] [--variante completo|tramos] [--salida archivo.json]
//      [--base-min 30] [--pausa-desde 31] [--pausa-hasta 61] [--hueco-tardio 6] [--hueco-previo 61.5]
//      [--orden pausado-primero|activo-primero] [--huella <md5 esperado>]
//      --variante tramos requiere el parche tools/fin/parches/fin1-cotejo-tramos-8addfeb.patch
//      node tools/fin/medir-cadencia.cjs --informe --salida archivo.json   (rearmar una medición cortada)
// Las tablas de fin_medicion son normales (no unlogged): sobreviven a un reinicio de Docker.
// --orden alterna el orden entre corridas: pausado-primero = P A P A … P; activo-primero = A P A P … A.
// Los pares se comparan dentro de la corrida, fases consecutivas (1,2), (3,4)…; las latencias crudas se
// exportan junto al informe (<salida>-latencias.csv) para combinar corridas después.
const fs=require('node:fs');
const lab=require('./cron-laboratorio.cjs');
const {datos,lit}=require('./datos-medicion.cjs');
const sintetica='fin_resumen_test_20261203';
const D=datos('f3000000');
const comercios=5,ventasDia=270,dias=30;
const P=D.id(1);
const otros=[2,3,4,5].map(D.id);
const q=(s,t)=>lab.psql(sintetica,s,[],t);
const esperar=ms=>new Promise(r=>setTimeout(r,ms));
const MIN=60000;

const op={periodos:5,variante:'completo',baseMin:30,pausaDesde:31,pausaHasta:61,huecoTardio:6,huecoPrevio:61.5,
  pausaOtros:0.2,pausaPiloto:15,tramo:5,salida:null,orden:'pausado-primero',huella:null};
for(let i=2;i<process.argv.length;i++){
  const a=process.argv[i],v=process.argv[i+1];
  if(a==='--informe'){op.informe=true;continue;}
  const clave={'--periodos':'periodos','--variante':'variante','--base-min':'baseMin','--pausa-desde':'pausaDesde',
    '--pausa-hasta':'pausaHasta','--hueco-tardio':'huecoTardio','--hueco-previo':'huecoPrevio','--tramo':'tramo','--salida':'salida',
    '--orden':'orden','--huella':'huella'}[a];
  if(!clave)throw new Error('Argumento inesperado: '+a);
  op[clave]=['variante','salida','orden','huella'].includes(clave)?v:Number(v);i++;
}
if(!['completo','tramos'].includes(op.variante))throw new Error('Variante inválida');
if(!['pausado-primero','activo-primero'].includes(op.orden))throw new Error('Orden inválido');

// Días viejos de los huecos (días antes de hoy), uno por tramo de 5 días y fuera de la ventana MP de 3 días.
const diasHueco=[4,27,12,17,7,22];

const PREPARAR=`drop schema if exists fin_medicion cascade;
create schema fin_medicion;
create table fin_medicion.latencia (flujo text not null, comercio_id uuid not null, inicio_at timestamptz not null, ms numeric not null);
create table fin_medicion.fases (n serial, fase text not null, desde timestamptz not null, hasta timestamptz);
create table fin_medicion.huecos (dia date not null, atras integer not null, tipo text not null, venta_id uuid not null,
  insertado_at timestamptz not null, confirmado_at timestamptz not null);
create table fin_medicion.ejecuciones (trabajo text not null, inicio timestamptz not null, fin timestamptz, estado text not null);
create sequence fin_medicion.seq start 60000000;

-- Registrar venta = una transacción confirmada con la venta y su pago, como la sincronización de Caja.
create procedure fin_medicion.flujo(p_flujo text, p_comercios uuid[], p_pausa numeric, p_segundos numeric)
language plpgsql as $$
declare v_fin timestamptz := clock_timestamp() + make_interval(secs => p_segundos::double precision);
  i integer := 0; s record; t timestamptz; v uuid; k bigint; v_ms numeric;
begin
  while clock_timestamp() < v_fin loop
    select id, device_id, comercio_id into s from public.caja_sesiones
     where comercio_id = p_comercios[1 + i % array_length(p_comercios, 1)] limit 1;
    i := i + 1; k := nextval('fin_medicion.seq'); v := gen_random_uuid();
    t := clock_timestamp();
    insert into public.ventas(id, comercio_id, legacy_id, caja_sesion_id, device_id, ticket_seq, ticket_ref,
        occurred_at_device, received_at_server, business_date, subtotal, total, forma)
      values (v, s.comercio_id, 'M'||k, s.id, s.device_id, k, 'M-'||k, clock_timestamp(), clock_timestamp(),
              (clock_timestamp() at time zone 'America/Argentina/Buenos_Aires')::date, 900, 900, 'efectivo');
    insert into public.venta_pagos(comercio_id, venta_id, forma, monto) values (s.comercio_id, v, 'efectivo', 900);
    commit;
    v_ms := round(extract(epoch from clock_timestamp() - t)::numeric * 1000, 3);
    insert into fin_medicion.latencia values (p_flujo, s.comercio_id, t, v_ms);
    commit;
    perform pg_sleep(p_pausa::double precision);
  end loop;
end $$;

-- Hueco real de orden de commit: la venta (de un día viejo) toma su marca del servidor y queda sin
-- confirmar hasta que una tanda mueve el cursor de ventas más allá de esa marca.
create procedure fin_medicion.hueco(p_comercio uuid, p_atras integer, p_tipo text)
language plpgsql as $$
declare t timestamptz; v uuid := gen_random_uuid(); k bigint := nextval('fin_medicion.seq'); s record;
  v_dia date := (clock_timestamp() at time zone 'America/Argentina/Buenos_Aires')::date - p_atras;
begin
  select id, device_id into s from public.caja_sesiones where comercio_id = p_comercio limit 1;
  t := clock_timestamp();
  insert into public.ventas(id, comercio_id, legacy_id, caja_sesion_id, device_id, ticket_seq, ticket_ref,
      occurred_at_device, received_at_server, business_date, subtotal, total, forma)
    values (v, p_comercio, 'H'||k, s.id, s.device_id, k, 'H-'||k,
            (v_dia + time '12:00') at time zone 'America/Argentina/Buenos_Aires', t, v_dia, 4321.09, 4321.09, 'efectivo');
  insert into public.venta_pagos(comercio_id, venta_id, forma, monto) values (p_comercio, v, 'efectivo', 4321.09);
  loop
    exit when (select c.marca_at from fin_private.cursores c where c.comercio_id = p_comercio and c.fuente = 'ventas') > t;
    if clock_timestamp() > t + interval '12 min' then raise exception 'FIN_MEDICION_SIN_TANDA'; end if;
    perform pg_sleep(1);
  end loop;
  commit;
  insert into fin_medicion.huecos values (v_dia, p_atras, p_tipo, v, t, clock_timestamp());
  commit;
end $$;`;

async function fase(nombre){
  await q(`update fin_medicion.fases set hasta = clock_timestamp() where hasta is null;
    insert into fin_medicion.fases (fase, desde) values (${lit(nombre)}, clock_timestamp());`);
}
const enCurso=async()=>{const fin=Date.now()+60000;while(await lab.procesosEnCurso()!=='0'&&Date.now()<fin)await esperar(500);};
const hasta=async t=>{while(Date.now()<t)await esperar(Math.min(5000,t-Date.now()));};

// Inicio de un ciclo de cotejo: el pulso que trabaja (completo) o el primer tramo de un ciclo (tramos).
async function esperarCiclo(despues,limite){
  while(Date.now()<limite){
    const r=await q(`select extract(epoch from inicio_at) * 1000 from fin_private.pulsos
      where comercio_id = ${lit(P)} and trabajo = 'cotejo' and estado = 'ejecutado'
        and coalesce((resultado->>'tramo')::integer, 1) = 1 and inicio_at > to_timestamp(${despues/1000})
      order by inicio_at limit 1`);
    if(r)return Number(r);
    await esperar(5000);
  }
  throw new Error('FIN_MEDICION_SIN_CICLO_DE_COTEJO');
}

let correr=true;const errores=[];
const flujo=(nombre,lista,pausa)=>(async()=>{
  while(correr){
    try{await q(`call fin_medicion.flujo(${lit(nombre)}, array[${lista.map(lit).join(',')}]::uuid[], ${pausa}, 45)`,120000);}
    catch(e){errores.push({flujo:nombre,at:new Date().toISOString(),error:e.message.slice(0,200)});await esperar(1000);}
  }
})();
const huecos=[];let nHueco=0;
const programarHueco=(t,tipo)=>{const atras=diasHueco[nHueco++%diasHueco.length];
  huecos.push((async()=>{await hasta(t);
    try{await q(`call fin_medicion.hueco(${lit(P)}, ${atras}, ${lit(tipo)})`,15*MIN);}
    catch(e){errores.push({hueco:atras,tipo,error:e.message.slice(0,200)});}})());};

const INFORME=`with
f as (select n, fase, desde, coalesce(hasta, 'infinity') as hasta from fin_medicion.fases),
trab as (select e.trabajo, e.inicio, coalesce(e.fin, e.inicio) as fin,
           (select p.estado from fin_private.pulsos p where p.comercio_id = ${lit(P)} and p.trabajo = e.trabajo
              and p.inicio_at between e.inicio and coalesce(e.fin, e.inicio) + interval '1 s' order by p.inicio_at limit 1) as estado_pulso
         from fin_medicion.ejecuciones e),
l as (select l.*, f.fase, f.n as fase_n,
        case when f.fase = 'pausado' then 'pausado'
             when exists (select 1 from trab where trab.trabajo = 'cotejo' and trab.estado_pulso = 'ejecutado'
                            and l.inicio_at < trab.fin and l.inicio_at + l.ms * interval '1 ms' > trab.inicio) then 'activo: coincide con cotejo'
             when exists (select 1 from trab where trab.trabajo = 'lote' and trab.estado_pulso in ('al_dia','pendiente')
                            and l.inicio_at < trab.fin and l.inicio_at + l.ms * interval '1 ms' > trab.inicio) then 'activo: coincide con lote'
             when exists (select 1 from trab where l.inicio_at < trab.fin and l.inicio_at + l.ms * interval '1 ms' > trab.inicio)
               then 'activo: coincide con pulso sin trabajo'
             else 'activo: sin pulso' end as clase
      from fin_medicion.latencia l join f on l.inicio_at >= f.desde and l.inicio_at < f.hasta),
stat as (select flujo, grupo, count(*) as n,
           percentile_disc(0.5) within group (order by ms) as p50, percentile_disc(0.95) within group (order by ms) as p95,
           percentile_disc(0.99) within group (order by ms) as p99, max(ms) as max
         from (select flujo, fase as grupo, ms from l union all select flujo, clase, ms from l where fase = 'activo'
               union all select 'todas', fase, ms from l union all select 'todas', clase, ms from l where fase = 'activo') x
         group by 1, 2),
porfase as (select fase_n, fase, min(inicio_at) as desde, count(*) as n,
              percentile_disc(0.95) within group (order by ms) as p95, percentile_disc(0.99) within group (order by ms) as p99, max(ms) as max
            from l group by 1, 2),
lag as (select l.inicio_at, (select min(p.fin_at) from fin_private.pulsos p where p.comercio_id = ${lit(P)} and p.trabajo = 'lote'
            and p.estado in ('al_dia','pendiente') and p.inicio_at > l.inicio_at + l.ms * interval '1 ms') as visto
        from l where l.flujo = 'piloto'),
lag2 as (select extract(epoch from visto - inicio_at) as s from lag
          where visto is not null and not exists (select 1 from f where f.fase = 'pausado' and f.desde > lag.inicio_at and f.desde < lag.visto)
            and exists (select 1 from f where f.fase = 'activo' and lag.inicio_at >= f.desde and lag.inicio_at < f.hasta)),
pul as (select trabajo, estado, count(*) as n, round(avg(extract(epoch from fin_at - inicio_at) * 1000)::numeric, 1) as ms_prom,
          round((percentile_disc(0.95) within group (order by extract(epoch from fin_at - inicio_at) * 1000))::numeric, 1) as ms_p95,
          round(max(extract(epoch from fin_at - inicio_at) * 1000)::numeric, 1) as ms_max
        from fin_private.pulsos where comercio_id = ${lit(P)} group by 1, 2),
cot as (select inicio_at, round((extract(epoch from fin_at - inicio_at) * 1000)::numeric, 1) as ms, resultado->'tramo' as tramo,
          resultado->'desde' as desde, resultado->'hasta' as hasta, resultado->'dias_con_diferencia' as dias_con_diferencia
        from fin_private.pulsos where comercio_id = ${lit(P)} and trabajo = 'cotejo' and estado = 'ejecutado'),
hue as (select h.dia, h.atras, h.tipo, h.confirmado_at,
          (select min(p.fin_at) from fin_private.pulsos p where p.comercio_id = ${lit(P)} and p.trabajo = 'cotejo'
             and p.inicio_at > h.confirmado_at and p.resultado->'dias_con_diferencia' @> jsonb_build_array(h.dia)) as reparado_at
        from fin_medicion.huecos h)
select json_build_object(
  'latencia_ms', (select json_agg(stat order by flujo, grupo) from stat),
  'latencia_por_fase', (select json_agg(porfase order by fase_n) from porfase),
  'atraso_lote_s', (select json_build_object('n', count(*), 'p50', round(percentile_disc(0.5) within group (order by s)::numeric, 1),
      'p95', round(percentile_disc(0.95) within group (order by s)::numeric, 1), 'max', round(max(s)::numeric, 1)) from lag2),
  'pulsos', (select json_agg(pul order by trabajo, estado) from pul),
  'cotejos', (select json_agg(cot order by inicio_at) from cot),
  'huecos', (select json_agg(json_build_object('dia', dia, 'dias_atras', atras, 'tramo', 1 + atras / 5, 'tipo', tipo,
      'confirmado_at', confirmado_at, 'reparado_at', reparado_at,
      'minutos', round((extract(epoch from reparado_at - confirmado_at) / 60)::numeric, 1)) order by confirmado_at) from hue))`;


const hoyAR=`(now() at time zone 'America/Argentina/Buenos_Aires')::date`;
const pct=(a,b)=>b?Math.round((a/b-1)*1000)/10:null;

// Análisis desde las tablas de fin_medicion, los pulsos y cron.job_run_details: sirve también
// para rearmar el informe con --informe si el proceso de medición se cortó.
async function analizar(informe){
  informe.inicio??=await q(`select min(desde) from fin_medicion.fases`);
  informe.fases=JSON.parse(await q(`select json_agg(json_build_object('n',n,'fase',fase,'desde',desde,'hasta',hasta) order by n) from fin_medicion.fases`));
  const ej=await lab.psql('postgres',`select coalesce(json_agg(json_build_object('t',case when j.jobname like '%cotejo' then 'cotejo' else 'lote' end,
      'i',d.start_time,'f',d.end_time,'e',d.status)),'[]') from cron.job_run_details d join cron.job j using (jobid)
    where j.jobname like 'fin1-piloto-%' and d.start_time >= ${lit(informe.inicio)}::timestamptz`,[],120000);
  informe.cron=JSON.parse(await lab.psql('postgres',`select json_object_agg(k, n) from (select j.jobname || ':' || d.status as k, count(*) as n
    from cron.job_run_details d join cron.job j using (jobid) where j.jobname like 'fin1-piloto-%'
      and d.start_time >= ${lit(informe.inicio)}::timestamptz group by 1) x`));
  await q(`truncate fin_medicion.ejecuciones; insert into fin_medicion.ejecuciones select x->>'t', (x->>'i')::timestamptz, (x->>'f')::timestamptz, x->>'e'
    from jsonb_array_elements(${lit(ej)}::jsonb) x`,120000);
  Object.assign(informe,JSON.parse(await q(INFORME,10*MIN)));
  // Criterio de decisión: p95 general de registrar ventas, activo contra pausado bajo la misma carga.
  const g=(flujo,grupo)=>(informe.latencia_ms||[]).find(x=>x.flujo===flujo&&x.grupo===grupo);
  const act=g('todas','activo'),pau=g('todas','pausado');
  informe.decision={p95_activo:act?.p95,p95_pausado:pau?.p95,aumento_p95_pct:pct(act?.p95,pau?.p95),
    p99_activo:act?.p99,p99_pausado:pau?.p99,limite_pct:10,
    coincide_cotejo:g('todas','activo: coincide con cotejo')??{n:0}};
  const fs_=informe.latencia_por_fase||[];
  // Pares de fases consecutivas dentro de la corrida: (1,2), (3,4)…; la fase impar final queda solo en el general.
  const orden=fs_.filter(x=>['activo','pausado'].includes(x.fase)).sort((a,b)=>a.fase_n-b.fase_n);
  informe.decision.pares=[];
  for(let i=0;i+1<orden.length;i+=2){
    const [x,y]=[orden[i],orden[i+1]];if(x.fase===y.fase)continue;
    const a=x.fase==='activo'?x:y,p=x.fase==='activo'?y:x;
    informe.decision.pares.push({activo:a.fase_n,pausado:p.fase_n,p95_activo:a.p95,p95_pausado:p.p95,aumento_pct:pct(a.p95,p.p95)});
  }
  informe.coincidentes_cotejo=JSON.parse(await q(`select coalesce(json_agg(json_build_object('cotejo', c.inicio_at, 'ms_cotejo',
      round((extract(epoch from c.fin_at - c.inicio_at) * 1000)::numeric), 'ventas', (select json_agg(l.ms order by l.inicio_at) from fin_medicion.latencia l
        where l.inicio_at < c.fin_at and l.inicio_at + l.ms * interval '1 ms' > c.inicio_at)) order by c.inicio_at), '[]')
    from fin_private.pulsos c where c.comercio_id = ${lit(P)} and c.trabajo = 'cotejo' and c.estado = 'ejecutado'
      and c.inicio_at >= ${lit(informe.inicio)}::timestamptz`));
  // Cierre: la tanda alcanza todo, un cotejo final repara lo que quedara y la referencia independiente coincide.
  for(let i=0;i<20;i++){const r=JSON.parse(await q(`select fin_private.pulso_lote(${lit(P)}, 5000)`,5*MIN));if(r.estado==='al_dia')break;}
  informe.cierre_sin_reparar=JSON.parse(await q(`select fin_private.cotejar(${lit(P)}, ${hoyAR} - ${dias-1}, ${hoyAR}, false)`,5*MIN)).dias_con_diferencia;
  if(informe.cierre_sin_reparar.length)await q(`select fin_private.cotejar(${lit(P)}, ${hoyAR} - ${dias-1}, ${hoyAR}, true)`,5*MIN);
  informe.referencia_diferencias=Number(await q(`select count(*) from fin_private.comparar_referencia(${lit(P)},
    (select min(dia) from fin_private.diario where comercio_id = ${lit(P)}), ${hoyAR})`,5*MIN));
  informe.duplicados=Number(await q(`select count(*) - count(distinct (fuente, id_origen, componente)) from fin_private.contribuciones where comercio_id = ${lit(P)}`));
  informe.volumen=JSON.parse(await q(`select json_build_object('ventas_piloto', (select count(*) from public.ventas where comercio_id = ${lit(P)}),
    'recibos_mp_piloto', (select count(*) from mp_private.receipts where commerce = ${lit(P)}),
    'ventas_flujo', (select json_object_agg(flujo, n) from (select flujo, count(*) as n from fin_medicion.latencia group by 1) x))`));
  informe.huella_sql=await q(HUELLA);
}

const HUELLA=`select md5(
  (select string_agg(pg_get_functiondef(p.oid) || coalesce(p.proacl::text, ''), E'\\n' order by p.proname, pg_get_function_identity_arguments(p.oid))
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'fin_private')
  || (select string_agg(table_name || '.' || column_name || ':' || data_type || ':' || is_nullable, ',' order by table_name, ordinal_position)
     from information_schema.columns where table_schema = 'fin_private')
  || (select string_agg(c.relname || coalesce(c.relacl::text, '') || c.relrowsecurity::text, ',' order by c.relname)
     from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'fin_private'))
  || ' funciones=' || (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'fin_private')`;

async function limpiarTodo(){
  await lab.activar(false).catch(()=>{});await enCurso().catch(()=>{});
  await lab.registrar(P,{}).catch(()=>{});
  await D.limpiar(q,comercios).catch(e=>console.error('limpieza:',e.message));
  await q('drop schema if exists fin_medicion cascade').catch(()=>{});
}

async function escribir(informe){
  informe.trabajos_finales=JSON.parse(await lab.psql('postgres',`select json_agg(json_build_object('job',jobname,'cron',schedule,'activo',active) order by jobname)
    from cron.job where jobname like 'fin1-piloto-%'`));
  const json=JSON.stringify(informe,null,2);
  if(op.salida)fs.writeFileSync(op.salida,json+'\n');
  console.log(json);
}

// Latencias crudas con su fase, para combinar corridas sin depender del laboratorio.
async function exportar(){
  if(!op.salida)return;
  const csv=await q(`copy (select l.flujo, f.n as fase_n, f.fase, l.inicio_at, l.ms from fin_medicion.latencia l
      join fin_medicion.fases f on l.inicio_at >= f.desde and (f.hasta is null or l.inicio_at < f.hasta)
      where f.fase in ('activo', 'pausado') order by l.inicio_at) to stdout with (format csv, header)`,5*MIN);
  fs.writeFileSync(op.salida.replace(/\.json$/i,'')+'-latencias.csv',csv+'\n');
}

async function main(){
  if(await q('select current_database()')!==sintetica)throw new Error('Base inesperada');
  if(op.informe){
    // Rearmar el informe de una medición cortada: pausa los trabajos, analiza lo guardado y limpia.
    await lab.activar(false).catch(()=>{});await enCurso();
    const informe={base:sintetica,variante:op.variante,rearmado:new Date().toISOString(),errores:[]};
    await analizar(informe);await escribir(informe);await exportar();await limpiarTodo();
    return;
  }
  // La variante por tramos vive en un parche aparte: sin él se mediría la pasada completa con otro nombre.
  if(op.variante==='tramos'&&(await q(`select to_regprocedure('fin_private.pulso_cotejo(uuid,integer,integer)') is not null`)!=='t'
      ||!/cotejo_tramo/.test(fs.readFileSync(require('node:path').join(__dirname,'cron-candidato.sql'),'utf8'))))
    throw new Error('La variante por tramos requiere aplicar e instalar tools/fin/parches/fin1-cotejo-tramos-8addfeb.patch');
  const informe={base:sintetica,variante:op.variante,orden:op.orden,opciones:op,comercios,ventas_por_dia:ventasDia,dias_activos:dias,
    inicio:new Date().toISOString()};
  informe.huella_sql_inicial=await q(HUELLA);
  if(op.huella&&!informe.huella_sql_inicial.startsWith(op.huella))
    throw new Error('Huella SQL inesperada: '+informe.huella_sql_inicial);
  await lab.activar(false).catch(()=>{});await enCurso();
  await D.limpiar(q,comercios);
  let flujos=[],listo=false;
  try{
    await q(PREPARAR);
    await D.generar(q,{comercios,ventasDia,dias,proveedor:930000000});
    await q(`select fin_private.cargar_historia(${lit(P)}, ${hoyAR} - ${dias-1}, ${hoyAR})`,5*MIN);
    await lab.registrar(P,op.variante==='tramos'?{cotejoTramo:op.tramo}:{});
    await q(`delete from fin_private.estado_cotejo where comercio_id = ${lit(P)}`);
    informe.trabajos=JSON.parse(await lab.psql('postgres',`select json_agg(json_build_object('job',jobname,'cron',schedule,'comando',command,'activo',active) order by jobname)
      from cron.job where jobname like 'fin1-piloto-%'`));

    flujos=[flujo('otros',otros,op.pausaOtros),flujo('piloto',[P],op.pausaPiloto)];
    // pausado-primero: P(base) A P A … P.  activo-primero: A P A … P A(base, con el ciclo siguiente adentro).
    const activoPrimero=op.orden==='activo-primero';
    if(!activoPrimero){await fase('pausado');await esperar(op.baseMin*MIN);}
    await lab.activar(true);await fase('activo');
    let S=await esperarCiclo(Date.now()-MIN,Date.now()+8*MIN);
    const ciclos=[S];
    for(let p=1;p<=op.periodos;p++){
      if(op.huecoTardio<op.pausaDesde)programarHueco(S+op.huecoTardio*MIN,'tardio');
      await hasta(S+op.pausaDesde*MIN);await lab.activar(false);await fase('pausado');
      await hasta(S+op.pausaHasta*MIN);
      if(p===op.periodos&&!activoPrimero)break;
      await lab.activar(true);await fase('activo');
      if(op.huecoPrevio>op.pausaHasta)programarHueco(S+op.huecoPrevio*MIN,'previo');
      if(p===op.periodos){await hasta(S+(op.pausaHasta+op.baseMin)*MIN);break;}
      S=await esperarCiclo(S+(op.pausaHasta-5)*MIN,S+90*MIN);ciclos.push(S);
    }
    await fase('fin');
    // Con activo-primero la última fase deja los trabajos activos: pausarlos antes del cierre y del informe.
    await lab.activar(false);
    correr=false;await Promise.all(flujos);await Promise.all(huecos);
    await enCurso();
    informe.fin=new Date().toISOString();
    informe.minutos_entre_ciclos=ciclos.slice(1).map((t,i)=>Math.round((t-ciclos[i])/600)/100);
    await analizar(informe);
    informe.errores=errores;
    await escribir(informe);await exportar();
    listo=true;
  }finally{
    correr=false;await Promise.allSettled(flujos);await Promise.allSettled(huecos);
    if(listo)await limpiarTodo();
    else{await lab.activar(false).catch(()=>{});
      console.error('Medición incompleta: datos conservados; rearmar con node tools/fin/medir-cadencia.cjs --informe --salida <archivo>');}
  }
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});