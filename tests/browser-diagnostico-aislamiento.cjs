'use strict';
// El diagnóstico de dispositivos encuentra las mezclas, no acusa un uso normal y no escribe nada.
process.env.PW||='C:/Users/valen/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright';
process.env.CHROME||='C:/Program Files/Google/Chrome/Application/chrome.exe';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {openShadow}=require('./browser-fixture/shadow.cjs');
const herramienta=fs.readFileSync(path.join(__dirname,'../tools/diagnostico-aislamiento.js'),'utf8');
const A='00000000-0000-4000-8000-00000000c0de',B='00000000-0000-4000-8000-00000000c0df';
(async()=>{
  const h=await openShadow({}),p=h.page;
  try{
    await p.evaluate(()=>{
      // Nada de la aplicación escribe mientras se arman y comparan las bases.
      if(f3Timer)clearInterval(f3Timer);f32DetenerPull();clearTimeout(tGuardar);
      // Escribe una base completa como la dejaría la aplicación.
      window.armar=async(usuario,comercio,{productos=[],ops=[],diferidos=null,nombre='Mi Comercio'}={})=>{
        cerrarIdb();sesion=usuario==='anon'?null:{user:{id:usuario,email:usuario+'@privado.test'}};f3Estado=f3EstadoInicial();f3Estado.comercioId=comercio;
        if(diferidos)f32EstadoPull().diferidos.productos=diferidos;
        db=VACIA();db.config.nombre=nombre;db.productos=productos;await reemplazarIdbDesdeDb(db);await f3GuardarEstadoLocal();
        const d=await abrirIdb(),tx=d.transaction('outbox','readwrite');ops.forEach(o=>tx.objectStore('outbox').put(o));await idbTx(tx);cerrarIdb();
      };
      window.vaciar=async()=>{cerrarIdb();for(const b of await indexedDB.databases())await new Promise(r=>{const x=indexedDB.deleteDatabase(b.name);x.onsuccess=x.onerror=()=>r();});};
      window.foto=async()=>{
        const r=[];
        for(const b of (await indexedDB.databases()).sort((x,y)=>x.name<y.name?-1:1)){
          const d=await new Promise(ok=>{const x=indexedDB.open(b.name);x.onsuccess=()=>ok(x.result);}),n=[...d.objectStoreNames],tx=d.transaction(n,'readonly');
          r.push([b.name,d.version,await Promise.all(n.map(s=>idbReq(tx.objectStore(s).getAll())))]);d.close();
        }
        return JSON.stringify([r,Object.entries(localStorage).sort()]);
      };
    });
    const prod=(id,nombre='Nombre privado')=>({id,nombre,precio:12345,stock:1,unidad:'unidad'});
    const correr=async bases=>{
      await p.evaluate(async bases=>{await vaciar();for(const b of bases)await armar(...b);},bases);
      const antes=await p.evaluate(()=>foto());
      const r=await p.evaluate(async codigo=>{
        // Cualquier escritura, borrado o pedido de red durante el diagnóstico es una falla.
        const malas=[],restaurar=[],vigilar=(objeto,metodo,mala)=>{const o=objeto[metodo];objeto[metodo]=function(...a){if(mala(a))malas.push(metodo+' '+a[1]);return o.apply(this,a);};restaurar.push(()=>{objeto[metodo]=o;});};
        vigilar(IDBDatabase.prototype,'transaction',a=>a[1]!=='readonly');vigilar(IDBFactory.prototype,'deleteDatabase',()=>true);vigilar(window,'fetch',()=>true);
        for(const k of ['setItem','removeItem','clear'])vigilar(Storage.prototype,k,()=>true);
        try{return {...await (0,eval)(codigo),malas};}finally{restaurar.forEach(f=>f());}
      },herramienta);
      assert.deepEqual(r.malas,[]);assert.equal(await p.evaluate(()=>foto()),antes,'las bases quedan idénticas');
      assert.doesNotMatch(JSON.stringify(r),/privad|12345|@/i,'no muestra datos del comercio');return r;
    };
    const niveles=r=>r.senales.map(s=>s.nivel+': '+s.que);
    let r=await correr([['u1',A,{productos:[prod('a1')]}]]);assert.deepEqual(r.senales,[]);assert.match(r.conclusion,/un solo comercio/);
    r=await correr([['u1',A,{productos:[prod('a1')],nombre:'Uno privado'}],['u2',B,{productos:[prod('b1')],nombre:'Dos privado'}]]);assert.deepEqual(r.senales,[]);assert.match(r.conclusion,/más de un comercio/);assert.notEqual(r.bases[0].comercio,r.bases[1].comercio);
    r=await correr([['u1',A,{productos:[prod('a1')],nombre:'Uno privado'}],['u2',A,{productos:[prod('a1')],nombre:'Uno privado'}]]);assert.deepEqual(r.senales,[],'dueño y empleado comparten los datos');
    console.log('ok   uso normal: sin señales');
    r=await correr([['u1',A,{productos:[prod('a1'),prod('a2')]}],['u2',B,{productos:[prod('a1'),prod('b1')]}]]);
    assert.deepEqual(niveles(r),['mezcla: los mismos registros en dos bases: productos 1']);assert.match(r.conclusion,/hay mezcla: no borrar/);
    r=await correr([['u1',A,{productos:[{...prod('x1'),_v4id:'v4-1'}]}],['u2',B,{productos:[{...prod('x2'),_v4id:'v4-1'}]}]]);assert.equal(r.senales[0]?.nivel,'mezcla','el mismo registro con otro identificador local');
    console.log('ok   el mismo registro en dos comercios');
    r=await correr([['u2',B,{ops:[{operationId:'o1',comercioId:A,estado:'pendiente_v4'},{operationId:'o2',comercioId:B,estado:'pendiente_v4'},{operationId:'o3',comercioId:B,estado:'confirmado_v4'}],
      diferidos:{x:{row:{id:'x',comercio_id:A,nombre:'Nombre privado'}},y:{row:{id:'y',comercio_id:B}}}}]]);
    assert.deepEqual(r.senales.map(s=>[s.nivel,s.que,s.cantidad]),[['mezcla','operaciones de otro comercio en la cola',1],['mezcla','cambios de otro comercio esperando aplicarse',1]]);assert.equal(r.bases[0].operacionesPendientes,2);
    console.log('ok   cola y cambios en espera de otro comercio');
    r=await correr([['anon','',{productos:[prod('a1')]}],['u1',A,{productos:[prod('a1')],nombre:'Igual privado'}],['u2',B,{productos:[prod('b1')],nombre:'Igual privado'}]]);
    assert.deepEqual(niveles(r).sort(),['revisar: el mismo nombre de comercio en dos comercios distintos','revisar: hay registros guardados sin cuenta','revisar: los mismos registros en dos bases: productos 1']);assert.match(r.conclusion,/revisar a mano/);
    console.log('ok   base sin cuenta y nombre repetido: para revisar, no como mezcla');
    r=await correr([]);assert.deepEqual(r.bases,[]);assert.match(r.conclusion,/no hay datos/);assert.equal(await p.evaluate(async()=>(await indexedDB.databases()).length),0,'no crea bases');
    console.log('ok   navegador sin datos: no crea nada');
  }finally{await h.close();}
})().catch(e=>{console.log('FALLA',String(e.message).slice(0,900));process.exitCode=1;});
