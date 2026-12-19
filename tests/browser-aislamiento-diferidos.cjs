'use strict';
// REV124: adaptación de revision-123-r3.cjs (Codex). Un proceso de cambios diferidos queda detenido, se cambia de
// comercio y después sigue. La configuración de control es el fondo de caja, para poder correrla también sobre REV118
// (copia local), donde falla: node <ruta>/browser-aislamiento-diferidos.cjs desde la carpeta de la versión a probar.
process.env.PW||='C:/Users/valen/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright';
process.env.CHROME||='C:/Program Files/Google/Chrome/Application/chrome.exe';
const {openShadow}=require(process.cwd()+'/tests/browser-fixture/shadow.cjs');
(async()=>{
 const h=await openShadow({width:1366,height:950}),p=h.page;
 try{
 p.setDefaultTimeout(5000);
 let fallos=0;
 console.log(await p.evaluate(()=>MICOMERCIO_BUILD.packageEdition));
 for(const cambiar of [false,true]){
 const r=await p.evaluate(async cambiar=>{
   f3Estado.session=null;
   const a=f3Estado.comercioId,origen=nombreIdb(),b='00000000-0000-4000-8000-00000000c0df';
   const pull=f32EstadoPull(),ts=new Date().toISOString();
   pull.diferidos.config={row:{comercio_id:a,updated_at:ts,fondo_caja:5500},cursor:{id:a,ts}};
   const id=crypto.randomUUID();
   const fila={id,comercio_id:a,nombre:'Producto de control',precio:100,unidad:'unidad',updated_at_device:ts,updated_at_server:ts};
   pull.diferidos.productos[f32DiferidoKey(F32_MASTER_SPECS.find(s=>s.coleccion==='productos'),fila)]={row:fila};
   const leer=f32LeerOutboxEstable;
   let avisar,continuar;const pausa=new Promise(r=>{avisar=r});
   f32LeerOutboxEstable=async()=>{f32LeerOutboxEstable=leer;const filas=await leer();await new Promise(res=>{continuar=res;avisar()});return filas;};
   const trabajo=f32DrenarDiferidos().catch(e=>e.message);
   await pausa;
   if(cambiar){
     // Lo mismo que deja cerrarSesion() y un ingreso posterior.
     if(typeof f3CerrarContextoDatos==='function')f3CerrarContextoDatos();
     cerrarIdb();sesion={user:{id:crypto.randomUUID()}};f3Estado.comercioId=b;f3Estado.pull=null;db.productos=[];
   }
   db.config.fondoCaja=4000;
   await f32PersistirConfigEntranteSinCursor({fondoCaja:4000},ts);
   const antes=(await leerLocalIdb()).db.config.fondoCaja;
   continuar();await trabajo;
   const local=(await leerLocalIdb()).db;
   return {otraBase:origen!==nombreIdb(),antes,visible:db.config.fondoCaja,local:local.config.fondoCaja,producto:db.productos.some(p=>p._v4id===id),productoLocal:local.productos.some(p=>p._v4id===id)};
 },cambiar);
 console.log(cambiar?'Cambio de comercio':'Control',JSON.stringify(r));
 if(r.otraBase!==cambiar||r.antes!==4000||r.visible!==(cambiar?4000:5500)||r.local!==(cambiar?4000:5500)||r.producto===cambiar||r.productoLocal===cambiar)fallos++;
 }
 if(fallos)throw Error('No se respetó el contexto de los diferidos');
 console.log('ok');
 }finally{await h.close()}
})().catch(e=>{console.log(e.name,e.message.split('\n')[0].slice(0,140));process.exitCode=1});
