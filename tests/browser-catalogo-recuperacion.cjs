'use strict';
process.env.PW||='C:/Users/valen/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright';
process.env.CHROME||='C:/Program Files/Google/Chrome/Application/chrome.exe';
const assert=require('node:assert/strict');
const {openShadow}=require('./browser-fixture/shadow.cjs');
(async()=>{
  const width=Number(process.env.WIDTH)||1366,h=await openShadow({width,height:950}),p=h.page;
  try{
    const result=await p.evaluate(async()=>{
      f32DetenerPull();if(f3Timer){clearInterval(f3Timer);f3Timer=null;}
      enLinea=true;f5ManifestActual=()=>null;
      f5RefrescarProyeccion=async()=>({manifest:{id:'synthetic'},coverage:{}});
      f32PullConfig=async()=>({aplicado:0,diferido:0});
      f32bDrenarOperacionesCompleto=async()=>({aplicados:0,borrados:0});
      const rows=Array.from({length:878},(_,i)=>({id:`11111111-1111-4111-8111-${String(i+1).padStart(12,'0')}`,comercio_id:f3Estado.comercioId,
        legacy_id:`test-${i}`,nombre:`Producto de prueba ${i}`,unidad:'u',stock_base:10,precio:200,costo:100,
        updated_at_server:new Date(Date.UTC(2026,11,13,12,0,i)).toISOString(),deleted_at:null}));
      f32FetchPagina=async(spec,cursor,limit)=>spec.tabla==='productos'?rows.filter(row=>f32CompararCursor(f32Cursor(row,spec.ts),cursor)>0).slice(0,limit):[];
      sb.from=table=>({select(){return this;},eq(){return this;},is(){return this;},then(resolve,reject){return Promise.resolve({count:table==='productos'?878:0,error:null}).then(resolve,reject);}});
      db.productos=rows.map(row=>f32MapMaestro(F32_MASTER_SPECS.find(s=>s.tabla==='productos'),row,{},db));
      snapshotLocal=deepCopy(db);await reemplazarIdbDesdeDb(db);
      f32EstadoPull().cursores.productos=f32Cursor(rows.at(-1),'updated_at_server');
      await f32PullV4();
      const d=await abrirIdb(),tx=d.transaction(F1_OUTBOX_STORE,'readwrite');
      for(let i=0;i<135;i++)tx.objectStore(F1_OUTBOX_STORE).put({operationId:`pending-${i}`,schemaVersion:4,comercioId:f3Estado.comercioId,
        operationType:'registrar_venta_v4',estado:'esperando_excepcion_v4',localSeq:i+1,payload:{test:true}});
      await idbTx(tx);const before=JSON.stringify(await f3LeerOutbox());
      // Reproducir catálogo vacío con metadata/cursor que siguen avanzados.
      db.productos=[];snapshotLocal.productos=[];
      const clear=d.transaction('productos','readwrite');clear.objectStore('productos').clear();await idbTx(clear);
      vista='productos';render();const emptyBefore=document.getElementById('main').innerText.includes('Todavía no cargaste');
      await f32PullV4();
      const durable=await leerLocalIdb(),after=JSON.stringify(await f3LeerOutbox());
      vista='productos';render();
      return {emptyBefore,visible:db.productos.length,durable:durable.db.productos.length,
        pending:(await f3LeerOutbox()).length,outboxUnchanged:before===after,
        emptyAfter:document.getElementById('main').innerText.includes('Todavía no cargaste')};
    });
    assert.equal(result.emptyBefore,true);assert.equal(result.visible,878);assert.equal(result.durable,878);
    assert.equal(result.pending,135);assert.equal(result.outboxUnchanged,true);assert.equal(result.emptyAfter,false);
    assert.deepEqual(h.errors.filter(x=>x.startsWith('pageerror:')),[]);
    console.log(JSON.stringify({width,...result}));
  }finally{await h.close();}
})().catch(e=>{console.error(e.stack||e);process.exitCode=1;});
