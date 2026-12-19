'use strict';
// REV124 r2: una base sin cuenta («-anon») no se vincula a un segundo comercio del mismo navegador.
// REV118 podía dejar ahí la configuración del comercio anterior al cerrar sesión. Uso: desde la carpeta de la versión a probar.
process.env.PW||='C:/Users/valen/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright';
process.env.CHROME||='C:/Program Files/Google/Chrome/Application/chrome.exe';
const {openShadow}=require(process.cwd()+'/tests/browser-fixture/shadow.cjs');
(async()=>{
  let fallas=0;
  for(const usadaPorOtro of [true,false]){
    const h=await openShadow({width:1366,height:900}),p=h.page;
    try{
      const r=await p.evaluate(async usadaPorOtro=>{
        const A=sesion,quitar=n=>new Promise(r=>{const x=indexedDB.deleteDatabase(n);x.onsuccess=x.onerror=x.onblocked=()=>r();});
        // Lo que quedó sin cuenta: un producto y el nombre del comercio anterior.
        cerrarIdb();sesion=null;db=VACIA();db.config.nombre='Comercio Uno';db.productos=[{id:'uno',nombre:'Producto de Uno',precio:10,stock:1,unidad:'unidad'}];
        snapshotLocal=deepCopy(db);await reemplazarIdbDesdeDb(db);cerrarIdb();
        if(!usadaPorOtro)await quitar('MiComercio-F1-'+A.user.id);
        sesion={...A,user:{id:'00000000-0000-4000-8000-0000000000bb',email:'dos@test.ar'}};db=VACIA();snapshotLocal=null;f3Estado.comercioId='00000000-0000-4000-8000-00000000c0df';
        subirALaNube=async()=>false;enLinea=false;
        await cargar();
        const anon=await leerIdbPorNombre('MiComercio-F1-anon');
        return {nombre:db.config.nombre,productos:db.productos.map(x=>x.nombre),anon:anon.db.productos.length};
      },usadaPorOtro);
      const bien=r.anon===1&&(usadaPorOtro?r.nombre!=='Comercio Uno'&&!r.productos.length:r.nombre==='Comercio Uno'&&r.productos.length===1);
      if(!bien)fallas++;console.log((bien?'ok    ':'FALLA ')+(usadaPorOtro?'navegador ya usado por otra cuenta: no se mezcla':'primera cuenta del navegador: conserva sus datos'),JSON.stringify(r));
    }finally{await h.close();}
  }
  process.exitCode=fallas?1:0;
})().catch(e=>{console.log(e.stack||e);process.exitCode=1;});
