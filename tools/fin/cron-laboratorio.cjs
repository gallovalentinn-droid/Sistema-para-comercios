#!/usr/bin/env node
// FIN1: trabajos de pg_cron en el laboratorio de Docker. El destino queda fijo:
// contenedor supabase_db_micomercio-prueba-local, trabajos en `postgres`, ejecución en la base sintética.
//
//   node tools/fin/cron-laboratorio.cjs registrar <uuid> [--activo] [--lote-cron "..."] [--cotejo-cron "..."]
//   node tools/fin/cron-laboratorio.cjs pausar | reanudar | estado | quitar
const {execFile}=require('node:child_process');
const fs=require('node:fs');
const path=require('node:path');
const container='supabase_db_micomercio-prueba-local';
const sintetica='fin_resumen_test_20261203';
const nombres=['fin1-piloto-lote','fin1-piloto-cotejo'];
const uuid=/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

function psql(db,query,vars=[],timeout=60000){
  return new Promise((resolve,reject)=>{
    const args=['exec','-i',container,'psql','-X','-q','-tA','-v','ON_ERROR_STOP=1','-U','postgres','-d',db];
    for(const [k,v] of vars)args.push('-v',`${k}=${v}`);
    const c=execFile('docker',args,{maxBuffer:16*1024*1024,timeout},(e,out,err)=>e?reject(new Error((err||e.message).trim())):resolve(out.trim()));
    c.stdin.end(query);
  });
}
const lit=s=>"'"+String(s).replaceAll("'","''")+"'";
const enLista=nombres.map(lit).join(',');

async function registrar(comercio,opciones){
  if(!uuid.test(comercio??''))throw new Error('Uso: registrar <uuid-comercio-sintético> [--activo] [--lote-cron ...] [--cotejo-cron ...]');
  const inicial=await psql(sintetica,`select count(*) from fin_private.estado where comercio_id = ${lit(comercio)}::uuid and historia_desde is not null`);
  if(inicial!=='1')throw new Error('FIN_CRON_COMERCIO_SIN_INICIALIZAR: cargar la historia del comercio sintético antes de registrar');
  await psql(sintetica,`begin;
    delete from fin_private.trabajo_comercio where comercio_id <> ${lit(comercio)}::uuid;
    insert into fin_private.trabajo_comercio (comercio_id, habilitado) values (${lit(comercio)}::uuid, true)
      on conflict (comercio_id) do update set habilitado = true;
    commit;`);
  const vars=[['comercio',comercio],['activo',opciones.activo?'true':'false']];
  if(opciones.loteCron)vars.push(['lote_cron',opciones.loteCron]);
  if(opciones.cotejoCron)vars.push(['cotejo_cron',opciones.cotejoCron]);
  if(opciones.tiempo)vars.push(['tiempo',opciones.tiempo]);
  return psql('postgres',fs.readFileSync(path.join(__dirname,'cron-candidato.sql'),'utf8'),vars);
}

// pg_cron 1.6 marca 'job canceled' al desactivar un trabajo con una ejecución en curso, pero el
// proceso en la base puede seguir y confirmar: lo en curso se mide en pg_stat_activity, no en job_run_details.
const procesosEnCurso=()=>psql(sintetica,`select count(*) from pg_stat_activity
  where datname = current_database() and pid <> pg_backend_pid() and state <> 'idle' and query like '%fin_private.pulso\\_%'`);
async function activar(activo){
  const n=await psql('postgres',`select count(cron.alter_job(jobid, active := ${activo})) from cron.job where jobname in (${enLista})`);
  return `trabajos ${activo?'reanudados':'pausados'}: ${n}; ejecuciones en curso: ${await procesosEnCurso()}`;
}

async function estado(){
  const jobs=await psql('postgres',`select coalesce(json_agg(json_build_object('job',jobname,'activo',active,'cron',schedule,'base',database,
      'ultimas',(select coalesce(json_agg(x order by x.inicio desc),'[]') from (select d.status as estado, d.start_time as inicio,
        d.end_time as fin, left(d.return_message, 200) as mensaje from cron.job_run_details d where d.jobid = j.jobid
        order by d.start_time desc limit 3) x)) order by jobname),'[]')
    from cron.job j where jobname in (${enLista})`);
  const pulsos=await psql(sintetica,`select coalesce(json_agg(x order by x.trabajo),'[]') from (
      select distinct on (trabajo) trabajo, estado, inicio_at, round(extract(epoch from fin_at - inicio_at)::numeric * 1000, 1) as ms, resultado
        from fin_private.pulsos order by trabajo, id desc) x`);
  return JSON.stringify({trabajos:JSON.parse(jobs),ultimos_pulsos:JSON.parse(pulsos)},null,2);
}

async function main(){
  const [orden,...resto]=process.argv.slice(2);
  const opciones={};let comercio;
  for(let i=0;i<resto.length;i++){
    const a=resto[i];
    if(a==='--activo')opciones.activo=true;
    else if(a==='--lote-cron')opciones.loteCron=resto[++i];
    else if(a==='--cotejo-cron')opciones.cotejoCron=resto[++i];
    else if(a==='--tiempo')opciones.tiempo=resto[++i];
    else if(!comercio)comercio=a;
    else throw new Error('Argumento inesperado: '+a);
  }
  if(orden==='registrar')return registrar(comercio,opciones);
  if(orden==='pausar')return activar(false);
  if(orden==='reanudar')return activar(true);
  if(orden==='estado')return estado();
  if(orden==='quitar')return psql('postgres',`select count(cron.unschedule(jobid)) from cron.job where jobname in (${enLista})`);
  throw new Error('Uso: node tools/fin/cron-laboratorio.cjs registrar <uuid> [--activo] | pausar | reanudar | estado | quitar');
}

if(require.main===module)main().then(r=>{if(r)console.log(r);}).catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={registrar,activar,estado,psql,nombres,procesosEnCurso};
