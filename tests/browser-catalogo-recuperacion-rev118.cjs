'use strict';
// REV118 r2: la recuperación del catálogo (REV117, 5a088c8) dentro de la integración.
// Escenarios: error temporal en el recuento, error temporal en la descarga, comercio
// legítimamente vacío, consultas posteriores a la recuperación y ausencia de duplicados.
// Todo es sintético: Supabase se reemplaza dentro de la página y se cuentan las consultas.
process.env.PW||='C:/Users/valen/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright';
process.env.CHROME||='C:/Program Files/Google/Chrome/Application/chrome.exe';
const assert=require('node:assert/strict');
const {openShadow}=require('./browser-fixture/shadow.cjs');

async function escenario(width,nombre){
  const h=await openShadow({width,height:950}),p=h.page;
  try{
    const r=await p.evaluate(async(nombre)=>{
      f32DetenerPull();if(f3Timer){clearInterval(f3Timer);f3Timer=null;}
      enLinea=true;f5ManifestActual=()=>null;
      f5RefrescarProyeccion=async()=>({manifest:{id:'synthetic'},coverage:{}});
      f32PullConfig=async()=>({aplicado:0,diferido:0});
      f32bDrenarOperacionesCompleto=async()=>({aplicados:0,borrados:0});
      const total=nombre==='vacio-legitimo'?0:878;
      const rows=Array.from({length:total},(_,i)=>({id:`11111111-1111-4111-8111-${String(i+1).padStart(12,'0')}`,comercio_id:f3Estado.comercioId,
        legacy_id:`test-${i}`,nombre:`Producto de prueba ${i}`,unidad:'u',stock_base:10,precio:200,costo:100,
        updated_at_server:new Date(Date.UTC(2026,11,13,12,0,i)).toISOString(),deleted_at:null}));
      const c={recuentos:0,recuentosProductos:0,paginas:0,filasProductos:0};
      let fallarRecuento=false,fallarDescarga=false;
      f32FetchPagina=async(spec,cursor,limit)=>{
        c.paginas++;
        if(spec.tabla!=='productos')return [];
        // Falla la primera página que arranca desde el principio del catálogo (la de la recuperación).
        if(fallarDescarga&&rows.length&&f32CompararCursor(f32Cursor(rows[0],spec.ts),cursor)>0){fallarDescarga=false;throw new Error('TypeError: Failed to fetch (sintético)');}
        const page=rows.filter(row=>f32CompararCursor(f32Cursor(row,spec.ts),cursor)>0).slice(0,limit);
        c.filasProductos+=page.length;return page;
      };
      sb.from=table=>{
        c.recuentos++;if(table==='productos')c.recuentosProductos++;
        const err=table==='productos'&&fallarRecuento;
        return {select(){return this;},eq(){return this;},is(){return this;},
          then(resolve,reject){return Promise.resolve(err?{count:null,error:{message:'Failed to fetch (sintético)'}}:{count:table==='productos'?total:0,error:null}).then(resolve,reject);}};
      };
      const medir=async(fn)=>{const a={...c};let error=null;try{await fn();}catch(e){error=String(e&&e.message||e);}
        return {recuentos:c.recuentos-a.recuentos,recuentosProductos:c.recuentosProductos-a.recuentosProductos,
          paginas:c.paginas-a.paginas,filasProductos:c.filasProductos-a.filasProductos,error,
          productos:db.productos.length,pendiente:f32EstadoPull().recuperacionPendiente===true};};
      const ids=()=>{const s=new Set(db.productos.map(x=>x.id));return {visibles:db.productos.length,unicos:s.size};};

      // Estado inicial: catálogo cargado y cursor al final, como un equipo en uso.
      db.productos=rows.map(row=>f32MapMaestro(F32_MASTER_SPECS.find(s=>s.tabla==='productos'),row,{},db));
      snapshotLocal=deepCopy(db);await reemplazarIdbDesdeDb(db);
      if(rows.length)f32EstadoPull().cursores.productos=f32Cursor(rows.at(-1),'updated_at_server');
      await f32PersistirFinalizacion();
      // 135 operaciones pendientes sintéticas.
      const d=await abrirIdb(),tx=d.transaction(F1_OUTBOX_STORE,'readwrite');
      for(let i=0;i<135;i++)tx.objectStore(F1_OUTBOX_STORE).put({operationId:`pending-${i}`,schemaVersion:4,comercioId:f3Estado.comercioId,
        operationType:'registrar_venta_v4',estado:'esperando_excepcion_v4',localSeq:i+1,payload:{test:true}});
      await idbTx(tx);const antes=JSON.stringify(await f3LeerOutbox());
      const vaciar=async()=>{db.productos=[];snapshotLocal.productos=[];
        const t=d.transaction('productos','readwrite');t.objectStore('productos').clear();await idbTx(t);};
      // Simula volver a abrir la app: la revisión inicial se hace una vez por sesión.
      const reabrir=()=>{f32RevisionLocalInicialScope='';};
      const pasos=[];

      if(nombre==='transitorio-recuento'){
        await vaciar();reabrir();fallarRecuento=true;
        pasos.push({paso:'recuento falla',...await medir(()=>f32PullV4())});
        fallarRecuento=false;
        pasos.push({paso:'reintento',...await medir(()=>f32PullV4())});
      }else if(nombre==='transitorio-descarga'){
        await vaciar();reabrir();fallarDescarga=true;
        pasos.push({paso:'descarga falla',...await medir(()=>f32PullV4())});
        reabrir();// también tras recargar la página la recuperación pendiente se retoma
        pasos.push({paso:'reintento',...await medir(()=>f32PullV4())});
      }else if(nombre==='vacio-legitimo'){
        reabrir();
        for(let i=1;i<=3;i++)pasos.push({paso:`ciclo ${i}`,...await medir(()=>f32PullV4())});
        reabrir();
        pasos.push({paso:'tras reabrir',...await medir(()=>f32PullV4())});
      }else if(nombre==='recuperacion-y-ciclos'){
        await vaciar();reabrir();
        pasos.push({paso:'recupera',...await medir(()=>f32PullV4())});
        for(let i=1;i<=3;i++)pasos.push({paso:`ciclo ${i}`,...await medir(()=>f32PullV4())});
      }
      const durable=(await leerLocalIdb()).db.productos.length;
      const despues=JSON.stringify(await f3LeerOutbox());
      vista='productos';render();
      return {pasos,...ids(),durable,pendientes:(await f3LeerOutbox()).length,outboxIgual:antes===despues};
    },nombre);
    assert.deepEqual(h.errors.filter(x=>x.startsWith('pageerror:')),[]);
    return r;
  }finally{await h.close();}
}

(async()=>{
  const width=Number(process.env.WIDTH)||1366;
  const out={};
  // 1. Error temporal en el recuento: no se marca revisado y el siguiente ciclo recupera.
  {const r=await escenario(width,'transitorio-recuento');out['transitorio-recuento']=r;
    const [a,b]=r.pasos;assert.equal(a.error,null);assert.equal(a.productos,0);
    assert.equal(b.productos,878);assert.equal(b.filasProductos,878);
    assert.equal(r.unicos,878);assert.equal(r.durable,878);assert.equal(r.pendientes,135);assert.equal(r.outboxIgual,true);}
  // 2. Error temporal en la descarga: la recuperación queda pendiente y se retoma.
  {const r=await escenario(width,'transitorio-descarga');out['transitorio-descarga']=r;
    const [a,b]=r.pasos;assert.ok(a.error,'la descarga sintética debía fallar');assert.equal(a.pendiente,true);
    assert.equal(b.error,null);assert.equal(b.productos,878);assert.equal(b.pendiente,false);
    assert.equal(b.recuentos,0,'al retomar no hace falta volver a contar');
    assert.equal(r.unicos,878);assert.equal(r.durable,878);assert.equal(r.pendientes,135);assert.equal(r.outboxIgual,true);}
  // 3. Comercio vacío de verdad: un solo recuento por sesión, sin descargas repetidas.
  {const r=await escenario(width,'vacio-legitimo');out['vacio-legitimo']=r;
    const [c1,c2,c3,c4]=r.pasos;
    assert.ok(c1.recuentos>0);assert.equal(c2.recuentos,0);assert.equal(c3.recuentos,0);
    assert.equal(c4.recuentos,c1.recuentos,'al reabrir se cuenta una sola vez');
    for(const x of r.pasos){assert.equal(x.filasProductos,0);assert.equal(x.pendiente,false);assert.equal(x.error,null);}
    assert.equal(r.visibles,0);assert.equal(r.pendientes,135);assert.equal(r.outboxIgual,true);}
  // 4. Recuperación completa y ciclos posteriores: sin descargas ni recuentos repetidos.
  {const r=await escenario(width,'recuperacion-y-ciclos');out['recuperacion-y-ciclos']=r;
    const [rec,c1,c2,c3]=r.pasos;
    assert.equal(rec.productos,878);assert.equal(rec.filasProductos,878,'el catálogo se descarga una sola vez');
    // El cambio de vacío a cargado provoca a lo sumo una revisión barata (solo recuentos).
    assert.ok(c1.recuentos<=rec.recuentos);assert.equal(c2.recuentos,0);assert.equal(c3.recuentos,0);
    for(const x of [c1,c2,c3]){assert.equal(x.filasProductos,0);assert.equal(x.productos,878);}
    assert.equal(r.unicos,878);assert.equal(r.durable,878);assert.equal(r.pendientes,135);assert.equal(r.outboxIgual,true);}
  console.log(JSON.stringify({width,...out}));
})().catch(e=>{console.error(e.stack||e);process.exitCode=1;});
