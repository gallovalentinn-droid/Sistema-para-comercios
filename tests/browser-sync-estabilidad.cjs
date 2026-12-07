const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {openShadow}=require('./browser-fixture/shadow.cjs');
async function main(){
 const width=Number(process.env.WIDTH)||1366,h=await openShadow({width,height:1000}),p=h.page;
 try{
  await p.addScriptTag({content:fs.readFileSync(path.resolve(__dirname,'../beta/vendor/supabase-js-2.112.3.min.js'),'utf8')});
  await p.evaluate(()=>{globalThis.__sdk=window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY,{global:{fetch:f6FetchArranque},db:{retry:false},auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});});
  await p.evaluate(()=>{
   if(f3Timer){clearInterval(f3Timer);f3Timer=null;}f32DetenerPull();f3SyncOk();enLinea=true;
   f33EstadoLicencia=()=>({puedeOperar:true,online:true});
   globalThis.__c02={pushes:0,pulls:0,activePush:0,activePull:0,overlap:0};
   globalThis.__rows=[{operationId:'synthetic-1',schemaVersion:4,comercioId:f3Estado.comercioId,streamKey:'cash',estado:'pendiente_v4',localSeq:1}];
   globalThis.__realProcesarUna=f3ProcesarUna;globalThis.__realActualizarOutbox=f3ActualizarOutbox;globalThis.__realLeerOutbox=f3LeerOutbox;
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
   f32PullV4=async()=>{const r=await __sdk.rpc('c02_probe',{});if(r.error){globalThis.__http520code=r.error.code;throw new Error('F5_PROJECTION:'+r.error.message);};return {ok:true};};
   try{await f32SincronizarAhora();}catch(_){}finally{window.fetch=originalFetch;}
   __rows.push({operationId:'synthetic-3',schemaVersion:4,comercioId:f3Estado.comercioId,streamKey:'cash',estado:'pendiente_v4',localSeq:3});
   const before=__c02.pushes;await f3ProcesarOutbox({allowHidden:true});
   const diag=window.MiComercioF32.diagnostico();f32DetenerPull();
   return {httpCode:__http520code,overlap:__c02.overlap,pullRecovered:__c02.pulls>=2,heldOnOutage:before===__c02.pushes,pending:__rows.at(-1).estado,failures:diag.fallosTransitorios};
  });
  assert.equal(result.httpCode,'C02_HTTP_520');assert.equal(result.overlap,0);assert.equal(result.pullRecovered,true);assert.equal(result.heldOnOutage,true);assert.equal(result.pending,'pendiente_v4');assert.equal(result.failures,1);
  const h4=await p.evaluate(async()=>{
   f3SyncOk();f32ProgramarPull();
   const stubProcesarUna=f3ProcesarUna,originalFetch=window.fetch;
   f3ProcesarUna=__realProcesarUna;
   f3AsegurarSesionRemota=async()=>{};f3DependenciasDetalle=async()=>({ok:true});f3ActualizarOutbox=async()=>{};
   let code='XX000',pulls=0;
   window.fetch=async(input,init)=>String(input&&input.url||input).includes('/rest/v1/')
     ?new Response(JSON.stringify({code,message:'timeout de la operación'}),{status:500,headers:{'content-type':'application/json'}}):originalFetch(input,init);
   f3EnviarOperacion=async op=>{if(op.operationId==='healthy')return {id:'saved'};const r=await __sdk.rpc('c02_poison',{});if(r.error)throw r.error;return r.data;};
   f32PullV4=async()=>{pulls++;return {ok:true};};
   const cases=[];
   try{
    for(code of ['XX000','57014']){
     __rows=[{operationId:'poison',operationType:'registrar_venta_v4',schemaVersion:4,comercioId:f3Estado.comercioId,streamKey:'cash',estado:'pendiente_v4',localSeq:1,payload:{}},
      {operationId:'healthy',operationType:'registrar_venta_v4',schemaVersion:4,comercioId:f3Estado.comercioId,streamKey:'other-cash',estado:'pendiente_v4',localSeq:1,payload:{}}];
     const before=pulls;await f32SincronizarAhora();
     cases.push({code,error:__rows[0].ultimoError,pulled:pulls===before+1,healthy:__rows[1].estado==='confirmado_v4',poisonRetained:__rows[0].estado==='reintento_v4',paused:f3SyncPausa()});
    }
   }finally{window.fetch=originalFetch;f3ProcesarUna=stubProcesarUna;f32DetenerPull();}
   __rows=[{operationId:'synthetic-hang',schemaVersion:4,comercioId:f3Estado.comercioId,streamKey:'cash',estado:'pendiente_v4',localSeq:4}];
   return cases;
  });
  for(const c of h4){assert.equal(c.pulled,true,JSON.stringify(h4));assert.equal(c.healthy,true,c.code);assert.equal(c.poisonRetained,true,c.code);assert.equal(c.paused,false,c.code);}
  const h5=await p.evaluate(async()=>{
   f3SyncOk();f32ProgramarPull();
   const stubProcesarUna=f3ProcesarUna,originalFetch=window.fetch;
   f3ProcesarUna=__realProcesarUna;
   f3EnviarOperacion=async op=>({id:op.operationId});
   window.fetch=async(input,init)=>String(input&&input.url||input).includes('/rest/v1/rpc/c02_broken_pull')
     ?new Response('error code: 520',{status:520}):originalFetch(input,init);
   f32PullV4=async()=>{const r=await __sdk.rpc('c02_broken_pull',{});if(r.error)throw new Error('F5_PROJECTION:'+r.error.message);return {ok:true};};
   const sale=id=>({operationId:id,operationType:'registrar_venta_v4',schemaVersion:4,comercioId:f3Estado.comercioId,streamKey:'cash',estado:'pendiente_v4',localSeq:1,payload:{}});
   let paused=false,confirmed=false,code='';
   try{
    __rows=[];try{await f32SincronizarAhora();}catch(e){code=e.message;}
    paused=f3SyncPausa();__rows=[sale('sale-after-broken-pull')];
    // Avanza solo el vencimiento de la pausa; la alternancia de timers se prueba con reloj simulado.
    f3SyncEstado().hasta=Date.now()-1;
    try{await f32SincronizarAhora();}catch(_){}
    confirmed=__rows[0].estado==='confirmado_v4';
   }finally{window.fetch=originalFetch;f3ProcesarUna=stubProcesarUna;f32DetenerPull();}
   __rows=[{operationId:'synthetic-hang',schemaVersion:4,comercioId:f3Estado.comercioId,streamKey:'cash',estado:'pendiente_v4',localSeq:4}];
   return {paused,confirmed,http520:code.includes('C02_HTTP_520')};
  });
  assert.deepEqual(h5,{paused:true,confirmed:true,http520:true});
  const h6=await p.evaluate(async()=>{
   f32DetenerPull();f3SyncOk();
   const stubProcesarUna=f3ProcesarUna,stubActualizar=f3ActualizarOutbox,originalFetch=window.fetch,originalAviso=aviso;
   f3ProcesarUna=__realProcesarUna;f3ActualizarOutbox=__realActualizarOutbox;
   const notices=[];aviso=(m,t)=>notices.push({message:m,type:t});
   window.fetch=async(input,init)=>String(input&&input.url||input).includes('/rest/v1/rpc/c02_stuck')
    ?new Response('error code: 520',{status:520}):originalFetch(input,init);
   f3EnviarOperacion=async()=>{const r=await __sdk.rpc('c02_stuck',{});if(r.error)throw r.error;return r.data;};
   f32PullV4=async()=>({ok:true});
   let op={operationId:'synthetic-h6-stuck',operationType:'registrar_venta_v4',schemaVersion:4,comercioId:f3Estado.comercioId,streamKey:'cash',estado:'pendiente_v4',localSeq:1,payload:{}};
   try{
    for(let i=0;i<20;i++){
     __rows=[op];op.nextAttemptAt=null;f3SyncEstado().hasta=Date.now()-1;await f3ProcesarUna(op);
     f3SyncEstado().hasta=Date.now()-1;await f32SincronizarAhora();
     op=(await __realLeerOutbox()).find(x=>x.operationId===op.operationId);
    }
    __rows=[op];await f33UIActualizar();f33UIAbrirPanel();await f33UIRenderPanel();
    const content=document.getElementById('f33-content'),counts=f33ContarOutbox([op]);
    const marked=!!op.alertaBackend&&counts.problemas===1&&counts.pendientes===0;
    const status=document.getElementById('f33-status-text').textContent;
    const visible=content.textContent.includes('No se puede enviar')&&content.textContent.includes('se seguirá intentando');
    const canDiscard=!!content.querySelector('[data-f33-discard]');
    // Nueva lectura desde IndexedDB: la marca sobrevive, sin repetir el aviso.
    op=(await __realLeerOutbox()).find(x=>x.operationId===op.operationId);__rows=[op];
    f3SyncRed.scope='reset-context';op.nextAttemptAt=null;await f3ProcesarUna(op);
    const oneNotice=notices.filter(n=>n.type==='bad').length===1;
    f3EnviarOperacion=async()=>({id:'saved'});op.nextAttemptAt=null;f3SyncEstado().hasta=Date.now()-1;await f3ProcesarUna(op);
    __rows=[op];await f33UIActualizar();await f33UIRenderPanel();
    const recovered=op.estado==='confirmado_v4'&&!op.alertaBackend&&f33ContarOutbox([op]).problemas===0;
    return {marked,visible,status,canDiscard,oneNotice,recovered};
   }finally{window.fetch=originalFetch;aviso=originalAviso;f3ProcesarUna=stubProcesarUna;f3ActualizarOutbox=stubActualizar;f33UICerrarPanel();f32DetenerPull();
    __rows=[{operationId:'synthetic-hang',schemaVersion:4,comercioId:f3Estado.comercioId,streamKey:'cash',estado:'pendiente_v4',localSeq:4}];}
  });
  assert.equal(h6.marked,true);assert.equal(h6.visible,true);assert.match(h6.status,/1 operación para revisar/);assert.equal(h6.canDiscard,false);assert.equal(h6.oneNotice,true);assert.equal(h6.recovered,true);
  const beforeHang=await p.evaluate(()=>{
   f3SyncOk();f32PullV4=()=>new Promise(()=>{});globalThis.__hangingRead=f32SincronizarAhora();return __c02.pushes;
  });
  await p.waitForFunction(()=>f32Descargando);
  await p.evaluate(()=>f3ProcesarOutbox({allowHidden:true}));
  await p.waitForFunction(()=>window.MiComercioF32.diagnostico().esperaLecturaAgotada&&__c02.pushes>2&&__c02.activePush===0,null,{timeout:25000});
  const hanging=await p.evaluate(()=>({stillOneRead:f32Procesando&&!f32Descargando,pushes:__c02.pushes}));
  assert.equal(hanging.stillOneRead,true);assert(hanging.pushes>beforeHang);
  assert.deepEqual(h.errors.filter(x=>x.startsWith('pageerror:')),[]);
  console.log(JSON.stringify({ok:true,width,...result,http520ThroughSdk:true,poisonedOperationH4:h4,brokenPullH5:h5,stuckOperationH6:h6,hangingReadYieldsWrites:true,synthetic:true}));
 }finally{await h.close();}
}
main().catch(e=>{console.error(e.stack||e);process.exitCode=1;});
