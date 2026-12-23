'use strict';
const assert=require('node:assert/strict');
const {openShadow}=require('./browser-fixture/shadow.cjs');
(async()=>{
  for(const width of [1366,390]){
    const h=await openShadow({width,height:840});
    try{
      const p=h.page;
      await p.evaluate(()=>{
        f32DetenerPull();
        f69Estado={comercioId:f3Estado.comercioId,items:[],loadedAt:Date.now(),error:''};
        const data=Array.from({length:156},(_,i)=>({
          segmento:'turno-'+i,apertura:new Date(Date.UTC(2026,11,23,12-i*8)).toISOString(),
          vigente_posible:i===0,ventas:3,anuladas:1,vendido:4567,egresos:120,cobros_brutos:80
        }));
        sb.rpc=async name=>name==='historial_sin_arqueo_v1'?{data}:{error:{message:'simulado'}};
        db.cierres=[];enLinea=true;vista='caja';render();
      });
      const filas=p.locator('details[data-segmento]');
      await filas.first().waitFor({state:'attached',timeout:5000});
      assert.equal(await filas.count(),156);
      assert.match(await p.locator('.cash-history-card').innerText(),/Posible turno activo/);
      await filas.nth(1).locator('summary').click();
      assert.match(await filas.nth(1).innerText(),/Cobros de fiado antes de ajustes/);
      assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
      await p.evaluate(async()=>{sb.rpc=async()=>({error:{message:'simulado'}});await f127Cargar(true);});
      assert.equal(await filas.count(),156);
      assert.match(await p.locator('.cash-history-card').innerText(),/No se pudieron actualizar/);
      await p.evaluate(()=>{db.cierres.push({id:'c',_v4sessionSegmentId:'turno-1',hasta:new Date().toISOString(),cantVentas:3,total:4567});render();});
      assert.equal(await filas.count(),155);
      assert.equal(await p.locator('[data-vt="c"]').count(),1);
      assert.equal(await p.evaluate(()=>db.cierres.length),1);
      console.log(width,'OK');
    }finally{await h.close();}
  }
})().catch(e=>{console.error(e.message);process.exitCode=1;});
