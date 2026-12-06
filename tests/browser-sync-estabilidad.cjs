const assert=require('node:assert/strict');
const {openShadow}=require('./browser-fixture/shadow.cjs');
async function main(){
 const width=Number(process.env.WIDTH)||1366,h=await openShadow({width,height:1000}),p=h.page;
 try{
  await p.evaluate(()=>{
   if(f3Timer){clearInterval(f3Timer);f3Timer=null;}f32DetenerPull();f3SyncOk();enLinea=true;
   f33EstadoLicencia=()=>({puedeOperar:true,online:true});
   globalThis.__c02={pushes:0,pulls:0,activePush:0,activePull:0,overlap:0};
   globalThis.__rows=[{operationId:'synthetic-1',schemaVersion:4,comercioId:f3Estado.comercioId,streamKey:'cash',estado:'pendiente_v4',localSeq:1}];
   f3LeerOutbox=async()=>__rows;f3LimpiarConfirmados=async()=>{};
   f3ProcesarUna=async op=>{if(__c02.activePull)__c02.overlap++;__c02.activePush++;__c02.pushes++;await new Promise(r=>setTimeout(r,250));op.estado='confirmado_v4';__c02.activePush--;return true;};
   f32PullV4=async()=>{if(__c02.activePush)__c02.overlap++;__c02.pulls++;return {ok:true};};
   f32ProgramarPull();globalThis.__pushing=f3ProcesarOutbox({allowHidden:true});
  });
  await p.waitForFunction(()=>__c02.activePush===1);
  const skipped=await p.evaluate(()=>f32SincronizarAhora());assert.equal(skipped.reason,'push-running');
  await p.waitForFunction(()=>__c02.pulls===1);
  await p.evaluate(()=>{
   f32PullV4=async()=>{if(__c02.activePush)__c02.overlap++;__c02.activePull++;__c02.pulls++;await new Promise(r=>globalThis.__releasePull=r);__c02.activePull--;return {ok:true};};
   globalThis.__pulling=f32SincronizarAhora();
  });
  await p.waitForFunction(()=>__c02.activePull===1);
  const blocked=await p.evaluate(async()=>{
   __rows.push({operationId:'synthetic-2',schemaVersion:4,comercioId:f3Estado.comercioId,streamKey:'cash',estado:'pendiente_v4',localSeq:2});
   await f3ProcesarOutbox({allowHidden:true});return __c02.pushes;
  });assert.equal(blocked,1);
  await p.evaluate(()=>__releasePull());await p.waitForFunction(()=>__c02.pushes===2&&__c02.activePush===0);
  const result=await p.evaluate(async()=>{
   const originalFetch=window.fetch;f6TerminarArranque();
   window.fetch=async(input,init)=>String(input&&input.url||input).includes('/rest/v1/rpc/c02_probe')
     ? new Response('error code: 520',{status:520,headers:{'content-type':'text/plain'}}):originalFetch(input,init);
   f32PullV4=async()=>{const r=await sb.rpc('c02_probe',{});if(r.error)throw new Error('F5_PROJECTION:'+r.error.message);return {ok:true};};
   try{await f32SincronizarAhora();}catch(_){}finally{window.fetch=originalFetch;}
   __rows.push({operationId:'synthetic-3',schemaVersion:4,comercioId:f3Estado.comercioId,streamKey:'cash',estado:'pendiente_v4',localSeq:3});
   const before=__c02.pushes;await f3ProcesarOutbox({allowHidden:true});
   const diag=window.MiComercioF32.diagnostico();f32DetenerPull();
   return {overlap:__c02.overlap,pullRecovered:__c02.pulls>=2,heldOnOutage:before===__c02.pushes,pending:__rows.at(-1).estado,failures:diag.fallosTransitorios};
  });
  assert.equal(result.overlap,0);assert.equal(result.pullRecovered,true);assert.equal(result.heldOnOutage,true);assert.equal(result.pending,'pendiente_v4');assert.equal(result.failures,1);
  const beforeHang=await p.evaluate(()=>{
   f3SyncOk();f32PullV4=()=>new Promise(()=>{});globalThis.__hangingRead=f32SincronizarAhora();return __c02.pushes;
  });
  await p.waitForFunction(()=>f32Descargando);
  await p.evaluate(()=>f3ProcesarOutbox({allowHidden:true}));
  await p.waitForFunction(()=>window.MiComercioF32.diagnostico().esperaLecturaAgotada&&__c02.pushes>2&&__c02.activePush===0,null,{timeout:25000});
  const hanging=await p.evaluate(()=>({stillOneRead:f32Procesando&&!f32Descargando,pushes:__c02.pushes}));
  assert.equal(hanging.stillOneRead,true);assert(hanging.pushes>beforeHang);
  assert.deepEqual(h.errors.filter(x=>x.startsWith('pageerror:')),[]);
  console.log(JSON.stringify({ok:true,width,...result,http520ThroughSdk:true,hangingReadYieldsWrites:true,synthetic:true}));
 }finally{await h.close();}
}
main().catch(e=>{console.error(e.stack||e);process.exitCode=1;});
