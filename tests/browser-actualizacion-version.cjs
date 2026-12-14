// Service worker real: pasar de la versión publicada a esta, abrir sin conexión y volver atrás con un número mayor.
// ANTERIOR=<commit> cambia la versión de partida (por defecto, la publicada: REV113).
'use strict';
process.env.PW||='C:/Users/valen/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright';process.env.CHROME||='C:/Program Files/Google/Chrome/Application/chrome.exe';
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process'),{chromium}=require(process.env.PW),{STUB}=require('./browser-fixture/harness.cjs');
const raiz=path.resolve(__dirname,'..'),ANTERIOR=process.env.ANTERIOR||'623ca9e';
const deGit=f=>execFileSync('git',['show',ANTERIOR+':beta/'+f],{cwd:raiz,maxBuffer:64e6,stdio:['ignore','pipe','ignore']}),deDisco=f=>fs.readFileSync(path.join(raiz,'beta',f));
const revDe=leer=>Number(String(leer('index.html')).match(/packageRevision:(\d+)/)[1]),REV_VIEJA=revDe(deGit),REV=revDe(deDisco);
// Volver atrás: el código anterior publicado con un número mayor.
const vuelta=f=>{const b=deGit(f);return f==='index.html'?Buffer.from(String(b).replace('packageRevision:'+REV_VIEJA,'packageRevision:'+(REV+1))):f==='sw.js'?Buffer.from(String(b).replace(/rev\d+(-r\d+)?'/,`rev${REV+1}'`)):b;};
(async()=>{
  let leer=deGit;const sockets=new Set(),server=http.createServer((q,res)=>{const f=decodeURIComponent(q.url.split('?')[0]).replace(/^\/beta\//,'')||'index.html';try{const cuerpo=f.includes('supabase-js')?STUB:leer(f);res.writeHead(200,{'content-type':f.endsWith('.js')?'application/javascript':'text/html; charset=utf-8','cache-control':'no-cache'});res.end(cuerpo);}catch{res.writeHead(404);res.end();}});
  server.on('connection',s=>{sockets.add(s);s.on('close',()=>sockets.delete(s));});await new Promise(r=>server.listen(0,'127.0.0.1',r));const puerto=server.address().port,url=`http://127.0.0.1:${puerto}/beta/`;
  const b=await chromium.launch({executablePath:process.env.CHROME,args:['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1']}),ctx=await b.newContext({viewport:{width:1366,height:900},locale:'es-AR'}),p=await ctx.newPage(),fallas=[];p.on('pageerror',e=>fallas.push(e.message));
  const rev=()=>p.evaluate(()=>MICOMERCIO_BUILD.packageRevision),caches_=()=>p.evaluate(()=>caches.keys()),app=()=>p.evaluate(async()=>{window.__f43ok=1;f3Estado.comercioId='00000000-0000-4000-8000-00000000c0de';f3Estado.deviceUuid='00000000-0000-4000-8000-00000000d0de';await mostrarApp();});
  const datos=()=>p.evaluate(async()=>{const c=await leerLocalIdb(),d=c?.db||c||{};return (d.productos||[]).map(x=>[x.nombre,x.ean,x.precio,x.stock]);});
  const actualizar=async(nueva)=>{
    await p.evaluate(()=>{ticket=[{id:'t',tipo:'producto',prodId:'a',nombre:'x',precio:1,cant:1}];return f62ComprobarVersion();});await p.waitForSelector('#f62VersionBanner');assert.equal(await p.locator('#f62VersionBanner button').isDisabled(),true,'no actualiza con una venta en curso');
    await p.evaluate(()=>{ticket=[];f62PintarActualizacion();});await Promise.all([p.waitForNavigation(),p.click('#f62VersionBanner button')]);await p.waitForFunction(()=>typeof MICOMERCIO_BUILD!=='undefined');assert.equal(await rev(),nueva);
    await p.waitForFunction(async n=>{const k=await caches.keys();return k.length===1&&new RegExp('rev'+n+'(-|$)').test(k[0]);},nueva,{timeout:15000});
  };
  try{
    await p.goto(url);assert.equal(await rev(),REV_VIEJA);await p.evaluate(async()=>{await navigator.serviceWorker.register('sw.js');await navigator.serviceWorker.ready;});await p.reload();await app();
    await p.evaluate(async()=>{db.productos=[{id:'a',nombre:'Yerba de prueba',ean:'0012345678905',precio:1500.5,costo:900,stock:7,unidad:'unidad'}];await guardar();await esperarPersistenciaLocal();});const antes=await datos();assert.deepEqual(antes,[['Yerba de prueba','0012345678905',1500.5,7]]);
    leer=deDisco;await actualizar(REV);assert.deepEqual(await datos(),antes);console.log(`Actualiza de REV${REV_VIEJA} a REV${REV}, borra la caché anterior y conserva los datos`);
    // Sin conexión: se corta el servidor.
    await p.reload();await new Promise(r=>{server.close(r);for(const s of sockets)s.destroy();});await p.reload();assert.equal(await rev(),REV);assert.deepEqual(await p.evaluate(()=>[typeof XLSX,typeof qrcode,typeof supabase].map(x=>x!=='undefined')),[true,true,true]);await app();assert.equal(await p.locator('#main').count(),1);assert.deepEqual(await datos(),antes);console.log('Abre sin conexión con los componentes del importador y los mismos datos');
    await new Promise(r=>server.listen(puerto,'127.0.0.1',r));
    // Un número menor no se ofrece; el mismo código con número mayor, sí.
    leer=deGit;await p.evaluate(()=>f62ComprobarVersion());assert.equal(await p.locator('#f62VersionBanner').count(),0);leer=vuelta;await p.reload();leer=deDisco;await p.goto(url);assert.equal(await rev(),REV);await app();leer=vuelta;await actualizar(REV+1);assert.deepEqual(await datos(),antes);assert.equal(await p.evaluate(()=>typeof marcarCostosAltos),'undefined','volvió el código anterior');console.log(`Vuelve atrás publicando el código anterior como REV${REV+1}, con los mismos datos`);
    assert.deepEqual(fallas,[]);
  }finally{await b.close();server.close();for(const s of sockets)s.destroy();}
})().catch(e=>{console.error(e.stack||e);process.exitCode=1;});
