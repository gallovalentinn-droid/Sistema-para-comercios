'use strict';
const {openShadow}=require('./browser-fixture/shadow.cjs');
const assert=require('node:assert/strict');
(async()=>{
 const perfiles=[];
 try{
  for(const width of [1366,390]){
   const h=await openShadow({width,height:840});perfiles.push(h);
   await h.page.evaluate(empleado=>{
    f32DetenerPull();if(f3Timer)clearInterval(f3Timer);
    if(empleado){
      const s=f5Estado();s.membership={...s.membership,rol:'empleado',permisos:{caja_operar:true,resumen_ver:true}};
      f5ReemplazarEstado(s);
    }
    enLinea=true;db.ventas=[];db.cierres=[];
    window.qaImporte=125;window.qaConsultasCaja=0;
    sb.rpc=(name,args)=>{
      if(name!=='vista_comercio_v1')return Promise.resolve({error:{message:'Prueba'}});
      if(vista==='caja')window.qaConsultasCaja++;
      const filas=Array.from({length:args.p_id?1:51},(_,i)=>({id:'v'+(args.p_id?50:i),ticket_seq:i+1,forma:'efectivo',fecha:new Date().toISOString(),total:2}));
      return {abortSignal:async()=>({data:{actualizado:new Date().toISOString(),filas,vendido:window.qaImporte,ventas:51,cierres:3,anuladas:0,cobros:1,egresos:0}})};
    };
    f69Estado={comercioId:f3Estado.comercioId,items:[],loadedAt:Date.now(),error:''};
    vista='resumen';render();
   },width===390);
   const p=h.page;
   await p.locator('#ventasComercio summary').waitFor({timeout:4500});
   assert.match(await p.locator('#comercioCompartido').innerText(),/125/);
   await p.locator('#ventasComercio summary').click();
   await p.locator('[data-mas]').click();
   assert.equal(await p.evaluate(()=>f128Comun.filas.length),51);
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
   await p.evaluate(()=>{vista='caja';render()});
   if(width===390){
    assert.equal(await p.evaluate(()=>vista),'caja');
    assert.equal(await p.locator('#comercioCompartido').count(),0);
    assert.equal(await p.evaluate(()=>window.qaConsultasCaja),0);
    assert.equal(await p.evaluate(()=>f128Comun),null);
    await p.evaluate(()=>{vista='resumen';render()});
   }
   await p.locator('#ventasComercio summary').waitFor({timeout:4000});
   assert.match(await p.locator('#comercioCompartido').innerText(),/125/);
   await p.evaluate(async()=>{window.qaImporte=234;await f128Actualizar(f128Comun,true)});
   assert.match(await p.locator('#comercioCompartido').innerText(),/234/);
   await p.evaluate(async()=>{enLinea=false;await f128Actualizar(f128Comun)});
   assert.match(await p.locator('#comercioCompartido').innerText(),/Sin conexión/);
   if(width===390){
    await p.evaluate(()=>{const s=f5Estado();s.membership.permisos={caja_operar:true};f5ReemplazarEstado(s);render()});
    assert.equal(await p.locator('#comercioCompartido').count(),0);
   }else{
    assert.ok(await p.evaluate(()=>window.qaConsultasCaja)>0);
   }
   console.log(width,'vista compartida OK');
  }
  const result=await perfiles[0].page.evaluate(async()=>{
    enLinea=true;f32DetenerPull();vista='productos';f128Comun=null;
    const comercioId=f3Estado.comercioId,device_id=crypto.randomUUID(),fecha=new Date().toISOString();
    const mk=(i)=>({id:crypto.randomUUID(),comercio_id:comercioId,device_id,received_at_server:fecha,occurred_at_device:fecha,total:2,forma:'efectivo',ticket_seq:i+1});
    const spec=F32B_OPERATION_SPECS[0];
    db.ventas=[];db.movs=[];snapshotLocal=deepCopy(db);await reemplazarIdbDesdeDb(db);
    const rows=Array.from({length:200},(_,i)=>mk(i)).sort((a,b)=>a.id.localeCompare(b.id));
    f32bFetchPagina=async(s,c)=>c.id===rows.at(-1).id?[]:rows;f32bFetchExtras=async()=>({});
    const lote=await f32bPullSpec(spec);
    const d=await abrirIdb();
    const leer=()=>new Promise((resolve,reject)=>{
      const tx=d.transaction(['ventas',F1_META_STORE],'readonly');
      const n=tx.objectStore('ventas').count(),m=tx.objectStore(F1_META_STORE).get(F3_META_KEY);
      tx.oncomplete=()=>resolve([n.result,m.result.value.pull.cursores.ventas.id]);tx.onabort=reject;
    });
    const base=await leer();
    const add=IDBObjectStore.prototype.add;
    let fallo=false;
    try{
      IDBObjectStore.prototype.add=function(...args){const r=add.apply(this,args);this.transaction.abort();return r;};
      await f128Lote(spec,[mk(201),mk(202)],{});
    }catch(_){fallo=true;}finally{IDBObjectStore.prototype.add=add;}
    const final=await leer();
    const cola=[],envios=[];
    f3LeerOutbox=async()=>cola;f3ActualizarOutbox=async()=>true;f3DependenciasDetalle=async()=>({ok:true});aviso=()=>{};
    f3EnviarOperacion=async x=>{envios.push(x.localSeq);if(x.localSeq===1)throw {code:'23505',message:'duplicate key value violates unique constraint "venta_ticket_por_caja_uq"'};return {ok:true}};
    let procesar=f3ProcesarUna;
    while(procesar._f34Base||procesar._f33Base)procesar=procesar._f34Base||procesar._f33Base;
    for(const [i,seg,venta] of [[1,'a',true],[2,'a',false],[3,'b',true],[4,'b',false]]){
      const op={operationId:'op'+i,operationType:venta?'registrar_venta_v4':'cerrar_sesion_caja_v4',streamKey:'caja:a',localSeq:i,comercioId,estado:'pendiente_v4',cierrePorTurno:!venta,payload:{session_segment_id:seg,venta:venta?{id:'v'+i}:null,venta_ids:venta?[]:['v'+(i-1)]}};
      cola.push(op);await procesar(op);
    }
    return {lote:lote.aplicados,filas:db.ventas.length,base:base[0],estable:JSON.stringify(base)===JSON.stringify(final)&&base[1]===rows.at(-1).id,fallo,estados:cola.map(x=>x.estado),envios};
  });
  assert.deepEqual(result,{lote:200,filas:200,base:200,estable:true,fallo:true,estados:['esperando_excepcion_v4','esperando_excepcion_v4','confirmado_v4','confirmado_v4'],envios:[1,3,4]});
  console.log('Transacción, conflicto y cierre posterior OK');
 }finally{for(const h of perfiles)await h.close();}
})().catch(e=>{console.error(e.message.slice(0,650));process.exitCode=1});
