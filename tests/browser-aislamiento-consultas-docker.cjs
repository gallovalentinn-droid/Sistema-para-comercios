'use strict';
// REV124: cuenta los pedidos a Supabase en un mismo recorrido, para comparar dos versiones de la app.
// Usa los comercios ficticios de browser-aislamiento-comercios-docker.cjs, que tiene que haberse corrido antes.
//   MC_ENTORNO=<.../entorno-local> MC_PUERTOS=55392,55391 node tests/browser-aislamiento-consultas-docker.cjs
process.env.PW||='C:/Users/valen/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright';
process.env.CHROME||='C:/Program Files/Google/Chrome/Application/chrome.exe';
const fs=require('node:fs'),path=require('node:path'),{chromium}=require(process.env.PW);
const cred=JSON.parse(fs.readFileSync(path.join(process.env.MC_ENTORNO||'','generado/credenciales-aislamiento.json'),'utf8')),QUIETO=Number(process.env.MC_QUIETO||90000);
async function medir(puerto){
  const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true}),r={fases:{}};
  try{
    const ctx=await browser.newContext({viewport:{width:1366,height:900},locale:'es-AR',serviceWorkers:'block'}),page=await ctx.newPage();page.setDefaultTimeout(60000);
    let fase='';page.on('request',q=>{const u=new URL(q.url());if(q.method()==='OPTIONS'||u.port!=='55321')return;const f=r.fases[fase]||={total:0,por:{}},k=q.method()+' '+u.pathname.replace(/^\/(rest|auth|functions)\/v1\//,'$1 ');f.total++;f.por[k]=(f.por[k]||0)+1;});
    const quieta=()=>page.waitForFunction(()=>typeof f3Activo==='function'&&f3Activo()&&!f32Descargando&&!f32HayPullPendiente()&&!f32HaySondeoPendiente()&&!f3Procesando);
    const entrar=async c=>{await page.waitForSelector('#loginEmail',{state:'visible'});await page.fill('#loginEmail',c.email);await page.fill('#loginPass',c.password);await page.click('#btnLogin');await page.waitForSelector('#appWrap:not([hidden])');await quieta();await page.waitForTimeout(4000);};
    const salir=async()=>{await page.evaluate(()=>{document.querySelectorAll('.ov').forEach(o=>o.remove());void cerrarSesion();});await page.waitForTimeout(2500);};
    const egreso=()=>page.evaluate(async()=>{f3AsegurarSesionLocal();const e={id:uid(),monto:1,forma:'efectivo',caja:'general',motivo:'Gastos varios',nota:'medición',fecha:new Date().toISOString()};f5EstamparSesionLocal(e,f3AsegurarSesionLocal());db.egresos.push(e);await guardar(f3OperacionEgreso(e));});
    await page.goto(`http://127.0.0.1:${puerto}/beta/`);r.version=await page.evaluate(()=>MICOMERCIO_BUILD.packageEdition);
    fase='primer ingreso';await entrar(cred.AisUno);
    fase='quieta '+QUIETO/1000+' s';await page.waitForTimeout(QUIETO);
    fase='un egreso';await egreso();await page.waitForTimeout(6000);
    fase='salir';await salir();
    fase='ingreso del otro comercio';await entrar(cred.AisDos);
    fase='salir otra vez';await salir();
    fase='volver al primero';await entrar(cred.AisUno);
    fase='recargar la página';await page.reload();await page.waitForSelector('#appWrap:not([hidden])');await quieta();await page.waitForTimeout(4000);
  }finally{await browser.close();}
  return r;
}
(async()=>{
  const todas=[];for(const p of (process.env.MC_PUERTOS||'55392,55391').split(','))todas.push(await medir(p));
  for(const f of new Set(todas.flatMap(t=>Object.keys(t.fases))))console.log(f.padEnd(28),todas.map(t=>String(t.fases[f]?.total||0).padStart(5)).join(' '));
  console.log('versiones',todas.map(t=>t.version).join(' | '));
  if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(todas,null,1));
})().catch(e=>{console.error(e.message);process.exitCode=1;});