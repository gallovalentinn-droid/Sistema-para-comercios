'use strict';
// REV124 r2: cerrar la sesión no puede perder lo que este dispositivo no llegó a guardar.
// Sin servidor: sesión simulada e IndexedDB real. La falla es un QuotaExceededError en las escrituras.
process.env.PW||='C:/Users/valen/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright';
process.env.CHROME||='C:/Program Files/Google/Chrome/Application/chrome.exe';
const assert=require('node:assert/strict');
const {openShadow}=require('./browser-fixture/shadow.cjs');

// Corre en la página: deja a mano una falla de guardado que se puede prender y apagar.
const preparar=()=>{
  const original=IDBDatabase.prototype.transaction;
  window.T={falla:false,auth:0,recargas:0,bases:[]};
  IDBDatabase.prototype.transaction=function(...a){
    if(T.falla&&a[1]==='readwrite')throw new DOMException('Prueba local','QuotaExceededError');
    return original.apply(this,a);
  };
  f61CerrarAuthLocal=async()=>{T.auth++;if(T.enAuth)await T.enAuth();return {};};
  f3RecargarTrasSalir=()=>{T.recargas++;};
  // No se sube nada: las operaciones tienen que quedar a la vista en la cola.
  subirALaNube=async()=>false;f3ProcesarOutbox=async()=>false;
  T.sesion=sesion;T.base=nombreIdb();T.estado=clonarLocal(f3Estado);
  T.crear=(nombre,precio=100)=>{const p={id:crypto.randomUUID(),nombre,precio,costo:50,stock:1,unidad:'unidad'};db.productos.push(p);return guardar().then(()=>true,()=>false);};
  T.estadoActual=()=>({abierta:!!sesion,ingreso:!$('#loginWrap').hidden,auth:T.auth,recargas:T.recargas,titulo:$('#salidaTitulo')?.textContent||'',botones:$$('#salidaOv button').map(b=>b.id),
    inerte:$('#appWrap').inert,enMemoria:db.productos.map(p=>p.nombre)});
  // Lo que quedó escrito en la base del comercio, leído sin pasar por la aplicación.
  T.leer=()=>new Promise((ok,mal)=>{const r=indexedDB.open(T.base);r.onerror=()=>mal(r.error);r.onsuccess=()=>{const d=r.result,tx=d.transaction(['productos','outbox'],'readonly'),p=tx.objectStore('productos').getAll(),o=tx.objectStore('outbox').getAll();
    tx.oncomplete=()=>{d.close();ok({productos:p.result.map(x=>[x.nombre,x.precio]),ops:o.result.map(x=>({id:x.operationId,tipo:x.operationType,estado:x.estado,entidad:x.entityId,puts:(x.payload?.puts||[]).map(y=>y.valor.nombre)}))});};};});
};
const textoV3=(ops,nombre)=>ops.filter(o=>o.tipo==='v3_change_set'&&o.puts.includes(nombre)).length;
const casos={
  async 'guardado fallido: conserva todo, ofrece reintentar y al reintentar recupera sin duplicar'(p){
    const r=await p.evaluate(async()=>{
      await T.crear('Guardado antes');T.antes=(await T.leer()).ops.length;
      T.falla=true;const guardo=await T.crear('No llegó a guardarse');
      const salio=await cerrarSesion();return {guardo,salio,...T.estadoActual()};
    });
    assert.equal(r.guardo,false);assert.equal(r.salio,false);assert.equal(r.abierta,true);assert.equal(r.ingreso,false);assert.equal(r.auth,0);assert.equal(r.recargas,0);
    assert.ok(r.enMemoria.includes('No llegó a guardarse'));assert.match(r.titulo,/No pudimos guardar/);assert.deepEqual(r.botones,['salidaCopia','salidaSeguir','salidaReintentar'],'sin salida que pierda datos');assert.equal(r.inerte,true);
    // Reintentar mientras sigue fallando tampoco cierra.
    await p.click('#salidaReintentar');await p.waitForFunction(()=>!f3SalidaEnCurso);
    let e=await p.evaluate(()=>T.estadoActual());assert.equal(e.abierta,true);assert.equal(e.auth,0);assert.match(e.titulo,/No pudimos guardar/);
    await p.evaluate(()=>{T.falla=false;});await p.click('#salidaReintentar');await p.waitForFunction(()=>T.recargas===1);
    e=await p.evaluate(()=>T.estadoActual());assert.equal(e.abierta,false);assert.equal(e.ingreso,true);assert.equal(e.auth,1);assert.equal(e.inerte,false);assert.equal(e.titulo,'');
    const l=await p.evaluate(()=>T.leer());
    assert.deepEqual(l.productos.map(x=>x[0]).sort(),['Guardado antes','No llegó a guardarse']);
    assert.equal(textoV3(l.ops,'No llegó a guardarse'),1);assert.equal(l.ops.filter(o=>o.tipo==='maestro_producto_upsert_v4').length,2,'una operación por producto');
    assert.equal(new Set(l.ops.map(o=>o.id)).size,l.ops.length);
    // Reingreso: la aplicación vuelve a leer lo mismo.
    assert.deepEqual(await p.evaluate(async()=>{sesion=T.sesion;return (await leerLocalIdb()).db.productos.map(x=>x.nombre).sort();}),['Guardado antes','No llegó a guardarse']);
  },
  async 'un guardado posterior correcto no oculta el que falló, y se guarda el último valor'(p){
    const r=await p.evaluate(async()=>{
      T.falla=true;await T.crear('Precio editado',100);T.falla=false;
      const x=db.productos.find(y=>y.nombre==='Precio editado');x.precio=250;await guardar();
      const salio=await cerrarSesion();return {salio,...await T.leer()};
    });
    assert.equal(r.salio,true);assert.deepEqual(r.productos,[['Precio editado',250]]);
    assert.equal(r.ops.filter(o=>o.tipo==='v3_change_set').length,2,'las dos operaciones, una vez cada una');assert.equal(r.ops.filter(o=>o.tipo==='maestro_producto_upsert_v4').length,2);
  },
  async 'sin cerrar sesión, lo que falló se recupera solo cuando el dispositivo vuelve a guardar'(p){
    const r=await p.evaluate(async()=>{
      T.falla=true;await T.crear('Primero');T.falla=false;await T.crear('Segundo');
      for(let i=0;i<40&&hayGuardadoSinConfirmar();i++)await new Promise(s=>setTimeout(s,50));
      return {quedan:guardadosSinConfirmar.size,abierta:!!sesion,...await T.leer()};
    });
    assert.equal(r.quedan,0);assert.equal(r.abierta,true);assert.deepEqual(r.productos.map(x=>x[0]).sort(),['Primero','Segundo']);assert.equal(textoV3(r.ops,'Primero'),1);
  },
  async 'cerrar con una escritura en curso la espera, y si falla no sale'(p){
    const r=await p.evaluate(async()=>{
      // Una escritura lenta adelante y el producto detrás, todavía en la cola cuando se pide salir.
      const lenta=()=>encolarPersistenciaIdb(()=>new Promise(s=>setTimeout(()=>s(true),400)));
      lenta();const uno=T.crear('En curso');setTimeout(()=>{T.falla=true;},100);
      const pendientes=persistenciasIdbPendientes,salio=await cerrarSesion(),guardo=await uno,e=T.estadoActual();
      T.falla=false;f3PantallaSalida(null);
      lenta();T.crear('En curso dos');const bien=await cerrarSesion();
      return {pendientes,salio,guardo,e,bien,...await T.leer()};
    });
    assert.ok(r.pendientes>=2);assert.equal(r.salio,false);assert.equal(r.guardo,false);assert.equal(r.e.auth,0);assert.ok(r.e.enMemoria.includes('En curso'));
    assert.equal(r.bien,true);assert.deepEqual(r.productos.map(x=>x[0]).sort(),['En curso','En curso dos']);assert.equal(textoV3(r.ops,'En curso'),1);assert.equal(textoV3(r.ops,'En curso dos'),1);
  },
  async 'una escritura que empieza mientras responde el servidor también se confirma'(p){
    const r=await p.evaluate(async()=>{
      T.enAuth=async()=>{T.enAuth=null;T.falla=true;await T.crear('Durante el cierre');};
      const salio=await cerrarSesion(),e=T.estadoActual();T.falla=false;
      $('#salidaReintentar').click();for(let i=0;i<40&&!T.recargas;i++)await new Promise(s=>setTimeout(s,50));
      return {salio,e,recargas:T.recargas,...await T.leer()};
    });
    assert.equal(r.salio,false);assert.equal(r.e.abierta,true);assert.equal(r.e.recargas,0);assert.ok(r.e.enMemoria.includes('Durante el cierre'));assert.equal(r.recargas,1);assert.deepEqual(r.productos.map(x=>x[0]),['Durante el cierre']);
  },
  async 'durante la espera no se puede cargar nada nuevo'(p){
    await p.evaluate(()=>{vista='vender';render();encolarPersistenciaIdb(()=>new Promise(s=>{T.seguir=()=>s(true);}));T.fin=cerrarSesion();T.atajos=0;document.addEventListener('keydown',()=>T.atajos++);});
    await p.keyboard.press('F2');await p.keyboard.type('779');
    const e=await p.evaluate(async()=>{const otra=await cerrarSesion();return {otra,atajos:T.atajos,titulo:$('#salidaTitulo').textContent,inerte:$('#appWrap').inert,scan:$('#scan')?.value||''};});
    assert.deepEqual(e,{otra:false,atajos:0,titulo:'Cerrando sesión',inerte:true,scan:''});
    assert.equal(await p.evaluate(async()=>{T.seguir();return await T.fin;}),true);
  },
  async 'seguir acá devuelve la pantalla con los datos y la cola'(p){
    await p.evaluate(async()=>{T.falla=true;await T.crear('Sigue en pantalla');await cerrarSesion();});
    await p.keyboard.press('Escape');
    const e=await p.evaluate(()=>({...T.estadoActual(),cola:guardadosSinConfirmar.size}));
    assert.equal(e.abierta,true);assert.equal(e.inerte,false);assert.equal(e.titulo,'');assert.equal(e.cola,1);assert.ok(e.enMemoria.includes('Sigue en pantalla'));
  },
  async 'sesión anulada: primero intenta guardar y deja salir sólo con confirmación'(p){
    const r=await p.evaluate(async()=>{f61SesionCerrada=true;T.falla=true;await T.crear('Sesión anulada');const salio=await cerrarSesion();return {salio,...T.estadoActual()};});
    assert.equal(r.salio,false);assert.equal(r.abierta,true);assert.ok(r.botones.includes('salidaPerder'));
    await p.click('#salidaPerder');assert.equal(await p.evaluate(()=>document.activeElement.id),'salidaVolver');
    await p.click('#salidaVolver');assert.equal(await p.evaluate(()=>!!sesion&&!!$('#salidaReintentar')),true);
    await p.click('#salidaPerder');await p.click('#salidaConfirmar');await p.waitForFunction(()=>T.recargas===1);
    const e=await p.evaluate(()=>({...T.estadoActual(),cola:guardadosSinConfirmar.size,fallo:falloGuardadoLocal}));
    assert.equal(e.abierta,false);assert.equal(e.ingreso,true);assert.deepEqual(e.enMemoria,[]);assert.equal(e.cola,0);assert.equal(e.fallo,false,'quien ingresa después no hereda la falla');
  },
  async 'el cierre obligado no queda trabado aunque el dispositivo no guarde'(p){
    const r=await p.evaluate(async()=>{
      await T.crear('De A');T.falla=true;await T.crear('De A sin guardar');
      await f3AbrirSesion({user:{id:'00000000-0000-4000-8000-0000000000bb',email:'otro@test.ar'}});T.falla=false;
      const b={base:nombreIdb(),productos:db.productos.length,fallo:hayGuardadoSinConfirmar()};
      f3Estado.comercioId='00000000-0000-4000-8000-00000000c0df';await T.crear('De B');
      return {b,propios:(await leerLocalIdb()).db.productos.map(x=>x.nombre),a:(await T.leer()).productos.map(x=>x[0]),baseA:T.base};
    });
    assert.notEqual(r.b.base,r.baseA);assert.equal(r.b.productos,0);assert.equal(r.b.fallo,false);assert.deepEqual(r.propios,['De B']);assert.deepEqual(r.a,['De A'],'nada de A pasa a B ni al revés');
  },
  async 'cerrar mientras baja el historial no muestra una falla que no existe'(p){
    const r=await p.evaluate(async()=>{
      let n=0,sigue=true;const bajar=(async()=>{while(sigue){n++;await f32PersistirDatoEntrante({puts:[{coleccion:'clientes',valor:{id:'c'+n,nombre:'Cliente '+n}}]});}})().catch(e=>e.message);
      while(n<20)await new Promise(s=>setTimeout(s,5));T.crear('Durante la descarga');const salio=await cerrarSesion();sigue=salio;const fin=await bajar;return {salio,fin,recargas:T.recargas,titulo:T.estadoActual().titulo,...await T.leer()};
    });
    assert.equal(r.salio,true);assert.equal(r.titulo,'');assert.equal(r.recargas,1);assert.equal(r.fin,'F3_CONTEXTO_CERRADO','la descarga se corta al cerrar');assert.deepEqual(r.productos.map(x=>x[0]),['Durante la descarga']);assert.equal(textoV3(r.ops,'Durante la descarga'),1);
  },
  async 'una compra de factura que falla se deshace y no se recupera'(p){
    const r=await p.evaluate(async()=>{
      await T.crear('Base');compraFacturaEnPersistencia=true;T.falla=true;await T.crear('De la compra');
      db.productos=db.productos.filter(x=>x.nombre!=='De la compra');compraFacturaEnPersistencia=false;T.falla=false;
      const cola=guardadosSinConfirmar.size,salio=await cerrarSesion();return {cola,salio,...await T.leer()};
    });
    assert.equal(r.cola,0);assert.equal(r.salio,true);assert.deepEqual(r.productos.map(x=>x[0]),['Base']);assert.equal(textoV3(r.ops,'De la compra'),0);
  },
  async 'reintentar desde la propia pantalla después de recuperado no repite ni pisa'(p){
    const r=await p.evaluate(async()=>{
      T.falla=true;const x={id:crypto.randomUUID(),nombre:'Con reintento propio',precio:10,costo:5,stock:1,unidad:'unidad'};db.productos.push(x);const tarea=guardar();await tarea.catch(()=>{});
      T.falla=false;x.precio=99;await guardar();await confirmarGuardadoLocal();
      // La operación ya se confirmó en el servidor: el reintento tardío no la devuelve a pendiente.
      const d=await abrirIdb(),tx=d.transaction('outbox','readwrite'),os=tx.objectStore('outbox');(await idbReq(os.getAll())).forEach(o=>{o.estado='confirmado_v4';os.put(o);});await idbTx(tx);
      await tarea.reintentar();return T.leer();
    });
    assert.deepEqual(r.productos,[['Con reintento propio',99]]);assert.ok(r.ops.length>=4);assert.ok(r.ops.every(o=>o.estado==='confirmado_v4'));
  }
};
(async()=>{
  let fallas=0;
  for(const [nombre,probar] of Object.entries(casos)){
    const h=await openShadow({width:1366,height:900}),p=h.page;p.setDefaultTimeout(8000);
    try{await p.evaluate(preparar);await probar(p);assert.deepEqual(h.errors.filter(e=>/^pageerror/.test(e)&&!/Prueba local/.test(e)),[]);console.log('ok   '+nombre);}
    catch(e){fallas++;console.log('FALLA '+nombre+'\n     '+String(e.message).split('\n').slice(0,12).join('\n     '));}
    finally{await h.close();}
  }
  console.log(fallas?`${fallas} con falla`:`${Object.keys(casos).length} escenarios correctos`);process.exitCode=fallas?1:0;
})();
