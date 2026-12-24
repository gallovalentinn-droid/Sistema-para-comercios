'use strict';
const assert=require('node:assert/strict');
const {openShadow,abrirTurno}=require('./browser-fixture/shadow.cjs');
const {open}=require('./browser-fixture/harness.cjs');
async function simultaneas(){
 const h=await open({boot:false,width:390});
 try{
  const url=h.page.url(),a=await h.ctx.newPage(),b=await h.ctx.newPage();
  await h.page.close();
  await Promise.all([a.goto(url),b.goto(url)]);
  for(const page of [a,b])await page.waitForFunction(()=>f132Principal||!!document.querySelector('#avisoPestana'),null,{timeout:6000});
  const estados=await Promise.all([a,b].map(p=>p.evaluate(()=>f132Principal)));
  assert.equal(estados.filter(Boolean).length,1);
  const libre=estados[0]?a:b,otra=estados[0]?b:a;
  assert.equal(await otra.locator('#avisoPestana').isVisible(),true);
  await libre.reload();await libre.waitForFunction(()=>f132Principal,null,{timeout:6000});
  assert.equal(await otra.evaluate(()=>f132Principal),false);
  await libre.close();
  await otra.addInitScript(()=>Object.defineProperty(navigator,'locks',{value:undefined}));
  await otra.reload();
  await otra.waitForSelector('#avisoPestana',{timeout:6000});
  assert.match(await otra.locator('#avisoPestana').innerText(),/No pudimos comprobar/);
  assert.equal(await otra.evaluate(()=>f132Principal),false);
  console.log('OK apertura simultánea, recarga y navegador sin bloqueo seguro');
 }finally{await h.close();}
}
async function cobrar(p){
 return p.evaluate(async()=>{
   document.querySelectorAll('.ov').forEach(o=>o.remove());
   vista='vender';ticket=[];render();seleccionarProducto(db.productos[0]);recibido='100';ticketImpreso=()=>{};
   cerrarVenta('efectivo');await esperarPersistenciaLocal();
   return db.ventas.at(-1)?.nro;
 });
}
async function cerrar(p){
 await p.evaluate(()=>{vista='caja';globalThis.__miCajaVista='cierre';render();});
 await p.fill('#contadoG','200');await p.click('#pasoCajaSiguiente');await p.click('#pasoCajaFinalizar');
 await p.click('[data-destino-caja="retirar_todo"]');await p.fill('#responsableCierreCaja','Prueba');await p.click('#cerrarCaja');await p.click('#okC');
 await p.waitForFunction(()=>db.cierres.length===1&&!f3Estado.session&&!cierreEnProceso&&!cierreConteoPendienteUX,null,{timeout:5500});
}
async function restaurar(p,state){
 await p.evaluate(async s=>{
   window.__f43ok=1;sesion=s.user;f3Estado.comercioId=s.commerce;f3Estado.deviceUuid=s.device;
   f3Estado.modo='shadow';f5ReemplazarEstado(s.lease);assertWritable=()=>({ok:true,causas:[]});
   enLinea=false;f6AsegurarProteccionDispositivo=async()=>{interfazProtegida=false;};
   await f3LeerEstadoLocal();await mostrarApp();
 },state);
}
(async()=>{
 if(process.env.PUBLIC_URL)throw Error('Solo local');
 await simultaneas();
 for(const cierre of [false,true]){
  const h=await openShadow({width:Number(process.env.WIDTH)||1366,height:900}),a=h.page;
  try{
   a.setDefaultTimeout(6000);
   await a.evaluate(()=>{db.config.moduloCigarros=false;db.config.separaCigarrillosAlCierre=false;db.config.manejaTurnos=true;db.cierres=[];db.ventas=[];f3Estado.session=null;});
   assert.ok(await abrirTurno(a,'100'));
   const state=await a.evaluate(async()=>{
    db.config.nroVenta=501;db.productos=[{id:'p',nombre:'Producto',precio:100,costo:50,stock:10,unidad:'unidad'}];
    await reemplazarIdbDesdeDb(db);await f3GuardarEstadoLocal();await esperarPersistenciaLocal();
    return {user:sesion,commerce:f3Estado.comercioId,device:f3Estado.deviceUuid,lease:f5Estado()};
   });
   const b=await h.ctx.newPage();b.setDefaultTimeout(6000);await b.goto(a.url());await b.waitForTimeout(400);
   await b.waitForSelector('#avisoPestana');
   assert.equal(await b.evaluate(()=>f132Principal||!!sesion||!document.getElementById('appWrap').hidden),false);
   await Promise.all([b.waitForNavigation(),b.click('#reintentarPestana')]);
   await b.waitForSelector('#avisoPestana');
   const n=await cobrar(a);await a.waitForTimeout(500);
   if(cierre){
    await cerrar(a);
    assert.equal(await a.evaluate(async()=>(await leerLocalIdb()).db.cierres.length),1);
   }
   assert.equal(n,501);
   assert.equal(await b.evaluate(()=>cerrarVenta('efectivo')),false);
   await a.close();
   await Promise.all([b.waitForNavigation(),b.click('#reintentarPestana')]);
   await b.waitForFunction(()=>f132Principal);
   await restaurar(b,state);
   const resultado=await b.evaluate(async()=>{const base=(await leerLocalIdb()).db;return {abierta:f3Estado.session?.estado==='abierta',ventas:base.ventas.length,cierres:base.cierres.length};});
   assert.deepEqual(resultado,{abierta:!cierre,ventas:1,cierres:Number(cierre)});
   if(cierre){
    assert.equal(await b.evaluate(()=>!!document.querySelector('#rev31Abrir,#abrirTurnoCaja')),true);
    assert.equal(await b.evaluate(()=>db.ventas.length),1);
   }else{
    assert.equal(await cobrar(b),502);
    assert.deepEqual(await b.evaluate(async()=>(await leerLocalIdb()).db.ventas.map(v=>v.nro).sort()),[501,502]);
   }
   assert.equal(h.errors.filter(e=>e.startsWith('pageerror')).length,0);
   console.log(cierre?'OK turno cerrado preservado':'OK tickets únicos y continuación tras cerrar la primera');
  }finally{await h.close();}
 }
})().catch(e=>{console.error(e.message.slice(0,165));process.exitCode=1;});