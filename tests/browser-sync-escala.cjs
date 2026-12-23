'use strict';
const {openShadow}=require('./browser-fixture/shadow.cjs');
const assert=require('node:assert/strict');
(async()=>{
 const h=await openShadow();
 try{
  const r=await h.page.evaluate(async()=>{
    f32DetenerPull();if(f3Timer)clearInterval(f3Timer);enLinea=true;
    const comercio_id=f3Estado.comercioId,device_id=crypto.randomUUID();
    const fecha=new Date().toISOString(),v=F32B_OPERATION_SPECS[0],m=F32B_OPERATION_SPECS.find(s=>s.kind==='movimiento');
    const mk=(i)=>({id:crypto.randomUUID(),device_id,comercio_id,occurred_at_device:fecha,received_at_server:fecha,forma:'efectivo',ticket_seq:i+1,total:10,tipo:'venta',cantidad:-1,producto_id:'p'});
    db.ventas=[];db.movs=[];db.productos=[{id:'local',_v4id:'p',stockBase:60000,nombre:'Producto'}];snapshotLocal=deepCopy(db);
    await reemplazarIdbDesdeDb(db);
    const tiempos=[];
    for(const [spec,n] of [[v,25000],[m,55000]]){
      const inicio=performance.now();
      for(let i=0;i<n;i+=200){
        const rows=Array.from({length:200},(_,k)=>mk(i+k));
        if(spec===m)rows.forEach((x,k)=>{x.origen_tipo='venta';x.origen_id=db.ventas[(i+k)%25000]._v4id;});
        const resultado=await f128Lote(spec,rows,{});
        if(resultado?.aplicados!==200)throw Error('lote fallido');
      }
      tiempos.push(Math.round(performance.now()-inicio));
    }
    const d=await abrirIdb();
    const cantidad=await new Promise((resolve,reject)=>{
      const tx=d.transaction(['ventas','movs'],'readonly');
      const a=tx.objectStore('ventas').count(),b=tx.objectStore('movs').count();
      tx.oncomplete=()=>resolve([a.result,b.result]);tx.onabort=reject;
    });
    return {cantidad,stock:db.productos[0].stock,tiempos};
  });
  console.log(JSON.stringify(r));assert.deepEqual(r.cantidad,[25000,55000]);assert.equal(r.stock,5000);
 }finally{await h.close();}
})().catch(e=>{console.error(e.message.slice(0,250));process.exitCode=1});
