require('./contexto-datos.cjs');
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'../beta/index.html'),'utf8').replace(/\r\n/g,'\n');
function fn(name){const m=new RegExp(`^(?:async )?function ${name}\\(`,'m').exec(html);assert(m,name);return html.slice(m.index,html.indexOf('\n}',m.index)+2);}
function optionalBlock(start,end){const a=html.indexOf(start);return a<0?'':html.slice(a,html.indexOf(end,a));}
function harness({pushMs=0,pullMs=0,failPull=false,pullHang=false,rows=true}={}){
 let now=0,id=0,seq=0;const timers=new Map(),calls=[],events={};let activePush=0,activePull=0;
 const flush=async()=>{for(let n=0;n<60;n++)await Promise.resolve();};
 const timeout=(cb,ms=0)=>{const key=++id;timers.set(key,{cb,at:now+Math.max(0,ms),interval:0});return key;};
 const interval=(cb,ms)=>{const key=timeout(cb,ms);timers.get(key).interval=ms;return key;};
 class ClockDate extends Date{constructor(...a){super(...(a.length?a:[now]));}static now(){return now;}}
 const c={Date:ClockDate,Math:Object.assign(Object.create(Math),{random:()=>0.5}),setTimeout:timeout,clearTimeout:x=>timers.delete(x),setInterval:interval,clearInterval:x=>timers.delete(x),queueMicrotask,console:{warn(){},error(){}},
  sesion:{user:{id:'user'}},f3Estado:{comercioId:'shop',deviceUuid:'device'},f61SesionCerrada:false,enLinea:true,document:{hidden:false},navigator:{onLine:true},f3Activo:()=>true,
  f3Timer:null,f3Procesando:false,f3DrainPendiente:false,f3DrainPendienteAllowHidden:false,F3_MAX_RETRY_MS:300000,
  esperarPersistenciaLocal:async()=>{},f3LeerOutbox:async()=>rows?[{operationId:'op-'+(++seq),schemaVersion:4,comercioId:'shop',streamKey:'cash',estado:'pendiente_v4',localSeq:seq}]:[],
  f3LimpiarConfirmados:async()=>{},window:{addEventListener:(name,cb)=>{(events[name]??=[]).push(cb);}},
  f3ProcesarUna:async op=>{if(!pullHang)assert.equal(activePull,0,'push se solapó con pull');activePush++;calls.push(['push',now,op.operationId]);if(pushMs)await new Promise(r=>timeout(r,pushMs));activePush--;return true;},
  f32bInstalarCompatMulticaja:()=>{},f32PullV4:async()=>{assert.equal(activePush,0,'pull se solapó con push');activePull++;calls.push(['pull',now]);try{if(pullHang)await new Promise(()=>{});if(pullMs)await new Promise(r=>timeout(r,pullMs));if(failPull)throw {status:503,message:'unavailable'};return {ok:true};}finally{activePull--;}}
 };
 vm.createContext(c);
 const a=html.indexOf('const F32_POLL_MS='),b=html.indexOf('const f32F3InicializarBase=',a);assert(a>=0&&b>a);
 vm.runInContext(optionalBlock('/* C02: control de red','/* C02: fin control de red */')+'\n'+fn('f3ProcesarOutbox')+'\n'+fn('f3ProgramarProcesador')+'\n'+html.slice(a,b),c);
 const advance=async ms=>{const end=now+ms;await flush();let n=0;while(true){const next=[...timers].filter(([,t])=>t.at<=end).sort((a,b)=>a[1].at-b[1].at||a[0]-b[0])[0];if(!next)break;assert(++n<1000,'timer loop');now=next[1].at;if(next[1].interval)next[1].at+=next[1].interval;else timers.delete(next[0]);next[1].cb();await flush();}now=end;await flush();};
 vm.runInContext(html.split('\n').filter(line=>line.startsWith("window.addEventListener('online',()=>{if(!f3Activo()")||line.startsWith("window.addEventListener('visibilitychange',()=>{if(!document.hidden&&f3Activo()")).join('\n'),c);
 return {c,calls,timers,advance,flush,emit:name=>(events[name]||[]).forEach(cb=>cb()),eval:s=>vm.runInContext(s,c)};
}

test('timers alineados: un push de 500 ms no pierde todos los pulls',async()=>{
 const h=harness({pushMs:500});h.c.f3ProgramarProcesador();h.c.f32ProgramarPull();await h.advance(46000);
 assert(h.calls.filter(x=>x[0]==='pull').length>=2,JSON.stringify(h.calls));
});
test('un push nuevo espera a que termine la descarga y luego conserva su drain',async()=>{
 const h=harness({pullMs:2000,rows:false});h.c.f32ProgramarPull();await h.advance(15000);
 h.c.f3LeerOutbox=async()=>[{operationId:'new',schemaVersion:4,comercioId:'shop',streamKey:'cash',estado:'pendiente_v4'}];
 await h.c.f3ProcesarOutbox({allowHidden:true});assert.equal(h.calls.filter(x=>x[0]==='push').length,0);
 await h.advance(2001);assert.equal(h.calls.filter(x=>x[0]==='push').length,1);
});
test('fallos persistentes del pull espacian intentos hasta el limite sin reset por reprogramar',async()=>{
 const h=harness({failPull:true,rows:false});h.c.f32ProgramarPull();await h.advance(300000);
 const times=h.calls.filter(x=>x[0]==='pull').map(x=>x[1]);
 assert(times.length<=5,JSON.stringify(times));assert(times[2]-times[1]>=30000,JSON.stringify(times));
 const before=times.length;h.c.f32ProgramarPull();await h.advance(14999);assert.equal(h.calls.filter(x=>x[0]==='pull').length,before);
});
test('detener el pull durante una petición invalida su reprogramación tardía',async()=>{
 const h=harness({pullMs:2000,rows:false});h.c.f32ProgramarPull();await h.advance(15000);h.c.f32DetenerPull();await h.advance(100000);
 assert.equal(h.calls.filter(x=>x[0]==='pull').length,1);assert.equal(h.timers.size,0);
});
test('un callback programado para otra sesion no descarga con el usuario nuevo',async()=>{
 const h=harness({rows:false});h.c.f32ProgramarPull();h.c.sesion={user:{id:'other'}};await h.advance(16000);assert.equal(h.calls.length,0);
});
test('logout, offline y pestaña oculta no inician trabajo remoto',async()=>{
 for(const change of [c=>c.f61SesionCerrada=true,c=>c.enLinea=false,c=>c.document.hidden=true]){
  const h=harness();h.c.f32ProgramarPull();change(h.c);await h.advance(50000);assert.equal(h.calls.length,0);
 }
});
test('la pausa compartida frena guardados nuevos sin consumir intentos de la cola',async()=>{
 const h=harness();assert.equal(typeof h.c.f3SyncFallo,'function');h.c.f3SyncFallo({status:503});
 await h.c.f3ProcesarOutbox({allowHidden:true});await h.c.f3ProcesarOutbox({allowHidden:true});assert.equal(h.calls.length,0);
 await h.advance(15000);await h.c.f3ProcesarOutbox({allowHidden:true});assert.equal(h.calls.length,1);
});
test('permisos y validacion no activan pausa de caída; el éxito la libera',()=>{
 const h=harness();assert.equal(typeof h.c.f3SyncFallo,'function');
 for(const e of [{code:'42501',message:'permission denied'},{code:'23514'},{status:401},{status:403},{message:'LICENSE_INACTIVE'}])assert.equal(h.c.f3SyncFallo(e),false);
 assert.equal(h.c.f3SyncPausa(),false);h.c.f3SyncFallo({status:503});assert.equal(h.c.f3SyncPausa(),true);h.c.f3SyncOk();assert.equal(h.c.f3SyncPausa(),false);
});

test('un pull pendiente tiene turno aun con un drain adicional solicitado durante el push',async()=>{
 const h=harness({pushMs:1000});h.c.f3ProgramarProcesador();h.c.f32ProgramarPull();await h.advance(15100);
 await h.c.f3ProcesarOutbox({allowHidden:true});await h.advance(1001);
 assert.equal(h.calls[1][0],'pull',JSON.stringify(h.calls));
});
test('el backoff conserva la pausa ante señales repetidas y nunca excede cinco minutos',()=>{
 const h=harness();h.c.f3SyncFallo({code:'PGRST002'});
 const until=h.eval('f3SyncEstado().hasta');h.c.f32ProgramarPull();h.c.f32ProgramarPull();assert.equal(h.eval('f3SyncEstado().hasta'),until);
 for(const rand of [0,0.5,1]){h.c.Math.random=()=>rand;for(let i=0;i<20;i++)h.c.f3SyncFallo({status:522});assert(h.eval('f3SyncEstado().hasta-Date.now()')<=300000);}
});
test('clasificador incluye pérdida de conexión y 5xx sin tratar errores de negocio como caída',()=>{
 const h=harness();
 for(const e of [{status:520},{code:'57P01'},{code:'PGRST002'},{message:'Failed to fetch'},{message:'HTTP_503'}])assert.equal(h.c.f3SyncEsTransitorio(e),true);
 for(const e of [{code:'23505'},{message:'F5_SEGMENT_ALREADY_CLOSED'},{code:'23503'},{status:400,message:'bad request'}])assert.equal(h.c.f3SyncEsTransitorio(e),false);
});
function realOperation(h,send){
 const c=h.c;c.F3_MAX_RETRY_ATTEMPTS=20;c.F3_MAX_GENERIC_ATTEMPTS=3;c.navigator={onLine:true};c.aviso=()=>{};
 c.f3ActualizarOutbox=async()=>{};c.f3AsegurarSesionRemota=async()=>{};c.f3DependenciasDetalle=async()=>({ok:true});c.f3EnviarOperacion=send;
 c.clonarLocal=x=>JSON.parse(JSON.stringify(x));c.f3MarcarCierreConfirmado=()=>{};c.f3ReactivarDependenciasPorMaestro=async()=>{};
 for(const name of ['f3Backoff','f3CodigoError','f3MensajeError','f3EsRed','f3EsLicencia','f3EsCausalReintentable','f3EsDependencia','f3EsExcepcionManual','f3AgotarReintentos','f3MarcarRecuperacionMaestro','f3ProcesarUna'])vm.runInContext(fn(name),c);
 return {operationId:'same-id',comercioId:'shop',operationType:'registrar_venta_v4',estado:'pendiente_v4',payload:{amount:10},localSeq:7};
}
test('un 503 conserva la operación en reintento y sus IDs tras tres fallos, luego confirma una sola vez',async()=>{
 const h=harness();let count=0;const sent=[];
 const op=realOperation(h,async o=>{count++;sent.push(o.operationId);if(count<=3)throw {status:503,message:'unavailable'};return {id:'saved'};});
 for(let i=0;i<3;i++){
  assert.equal(await h.c.f3ProcesarUna(op),false);assert.equal(op.estado,'reintento_v4');
  const attempts=op.intentos;await h.c.f3ProcesarUna(op);assert.equal(op.intentos,attempts);await h.advance(300001);
 }
 assert.equal(await h.c.f3ProcesarUna(op),true);assert.equal(op.estado,'confirmado_v4');assert.equal(op.localSeq,7);
 assert.deepEqual(sent,['same-id','same-id','same-id','same-id']);assert.equal(await h.c.f3ProcesarUna(op),false);assert.equal(count,4);
});
test('errores de licencia y permiso siguen pausados o por revisar y no se liberan con éxito de red',async()=>{
 for(const [error,state] of [[{message:'LICENSE_INACTIVE'},'pausado_licencia_v4'],[{code:'42501',message:'permission denied'},'esperando_excepcion_v4']]){
  const h=harness();const op=realOperation(h,async()=>{throw error;});await h.c.f3ProcesarUna(op);assert.equal(op.estado,state);
  h.c.f3SyncOk();assert.equal(op.estado,state);assert.equal(h.c.f3SyncPausa(),false);
 }
});

test('un resultado tardío de otra sesión no cambia la pausa del usuario actual',async()=>{
 for(const success of [false,true]){
  const h=harness();let finish;
  const op=realOperation(h,()=>new Promise((resolve,reject)=>finish=()=>success?resolve({id:'saved'}):reject({status:503})));
  const pending=h.c.f3ProcesarUna(op);await h.flush();h.c.sesion={user:{id:'other'}};
  if(success)h.c.f3SyncFallo({status:503});
  const before=h.eval('f3SyncEstado().hasta');finish();await pending;
  assert.equal(h.eval('f3SyncEstado().hasta'),before);
 }
});

test('online y visibilidad recuperan trabajo respetando la pausa vigente y la sesión',async()=>{
 const h=harness({rows:false});h.c.f32ProgramarPull();h.c.f3SyncFallo({status:503});
 h.c.enLinea=false;h.c.document.hidden=true;await h.advance(1000);
 h.c.enLinea=true;h.emit('online');h.c.document.hidden=false;h.emit('visibilitychange');
 await h.advance(13999);assert.equal(h.calls.length,0);await h.advance(1);assert.equal(h.calls.filter(x=>x[0]==='pull').length,1);
 h.c.f61SesionCerrada=true;h.emit('online');h.emit('visibilitychange');await h.advance(50000);assert.equal(h.calls.length,1);
});
test('reinicializar durante un pull no deja que su finalización cambie el timer nuevo',async()=>{
 const h=harness({rows:false,pullMs:2000});h.c.f32ProgramarPull();await h.advance(16000);h.c.f32ProgramarPull();
 await h.advance(14999);assert.equal(h.calls.length,1);await h.advance(1);assert.equal(h.calls.length,2);
});

test('un pull pendiente no retiene el drain permitido en segundo plano o con ajuste local pendiente',async()=>{
 for(const hide of [true,false]){
  const h=harness({pushMs:500});h.c.f3ProgramarProcesador();h.c.f32ProgramarPull();await h.advance(15100);
  if(hide)h.c.document.hidden=true;else h.c.stockAjustePendienteUX={prodId:'pending'};
  await h.c.f3ProcesarOutbox({allowHidden:true});await h.advance(901);
  assert(h.calls.filter(x=>x[0]==='push').length>=2,JSON.stringify(h.calls));
  assert.equal(h.calls.filter(x=>x[0]==='pull').length,0);
 }
});

test('H1: errores legacy de Cloudflare y proyección sin campos frenan el sondeo',async()=>{
 const h=harness();for(const e of [{message:'error code: 520'},new Error('F5_PROJECTION:Could not query the database for the schema cache. Retrying.'),new Error('F5_PROJECTION:')])assert.equal(h.c.f3SyncEsTransitorio(e),true);
});
test('H2: lectura que no termina cede el envío tras un máximo sin iniciar otro pull',async()=>{
 const h=harness({pullHang:true});h.c.f3ProgramarProcesador();h.c.f32ProgramarPull();await h.advance(15010);
 const before=h.calls.filter(x=>x[0]==='push').length;await h.advance(600000);
 assert(h.calls.filter(x=>x[0]==='push').length>before,JSON.stringify(h.calls));
 assert.equal(h.calls.filter(x=>x[0]==='pull').length,1);assert.equal(h.eval('f32Procesando'),true);assert.equal(h.eval('f32Descargando'),false);
});
test('H3: una solicitud manual con timer apagado no retiene nuevos envíos',async()=>{
 const h=harness({pushMs:1000});h.c.f3ProgramarProcesador();const pending=h.c.f3ProcesarOutbox({allowHidden:true});await h.flush();
 assert.equal((await h.c.f32SincronizarAhora()).reason,'push-running');await h.advance(1001);await pending;
 const before=h.calls.filter(x=>x[0]==='push').length;await h.advance(300000);assert(h.calls.filter(x=>x[0]==='push').length>before);
});

test('H4: los SQLSTATE de una operación no pausan el dispositivo; deterministas vuelven a tres intentos',()=>{
 const h=harness();
 for(const code of ['57014','40001','40P01','55P03']){
  const e={code,status:500,message:'C02_HTTP_500: timeout'};
  assert.equal(h.c.f3SyncEsTransitorio(e),true,code);
  assert.equal(h.c.f3SyncEsTransitorio(e,{soloCaida:true}),false,code);
  assert.equal(h.c.f3SyncFallo(e),false,code);
 }
 for(const code of ['XX000','P0002','P0004','54001','55000','25P02','2D000','38000','39000','3B001']){
  const e={code,status:500,message:'C02_HTTP_500: timeout'};
  assert.equal(h.c.f3SyncEsTransitorio(e),false,code);assert.equal(h.c.f3SyncFallo(e),false,code);
 }
 assert.equal(h.c.f3SyncPausa(),false);
});
for(const code of ['XX000','57014'])test('H4: una operación persistente '+code+' no detiene un pull sano ni otra caja',async()=>{
 const h=harness();let attempts=0;
 const op=realOperation(h,async o=>{if(o.operationId==='healthy')return {id:'saved'};attempts++;throw {code,status:500,message:'C02_HTTP_500: canceling statement due to statement timeout'};});
 Object.assign(op,{schemaVersion:4,streamKey:'cash'});
 const other={...op,operationId:'healthy',streamKey:'other-cash',estado:'pendiente_v4'};
 h.c.f3LeerOutbox=async()=>[op,other];h.c.f3ProgramarProcesador();h.c.f32ProgramarPull();await h.advance(60000);
 assert.equal(other.estado,'confirmado_v4');assert(h.calls.filter(x=>x[0]==='pull').length>=2);
 if(code==='XX000'){assert.equal(attempts,3);assert.equal(op.estado,'dead_letter_v4');}
 await h.advance(3540000);assert(h.calls.filter(x=>x[0]==='pull').length>=60);
});
test('H4: un gateway roto en una ruta permite sondear un pull sano antes de reintentar esa ruta',async()=>{
 const h=harness();let writes=0;
 const op=realOperation(h,async()=>{writes++;throw {status:520,message:'C02_HTTP_520'};});Object.assign(op,{schemaVersion:4,streamKey:'cash'});
 h.c.f3LeerOutbox=async()=>[op];h.c.f3ProgramarProcesador();h.c.f32ProgramarPull();await h.advance(300000);
 assert(h.calls.filter(x=>x[0]==='pull').length>=5,JSON.stringify(h.calls));assert(writes>1);
});
test('H4/H5: backend totalmente caído alterna rutas con backoff sin agotar ventas',async()=>{
 const h=harness({failPull:true});let writes=0;
 const op=realOperation(h,async()=>{writes++;h.calls.push(['push',h.eval('Date.now()')]);throw {status:520,message:'C02_HTTP_520'};});Object.assign(op,{schemaVersion:4,streamKey:'cash'});
 h.c.f3LeerOutbox=async()=>[op];h.c.f3ProgramarProcesador();h.c.f32ProgramarPull();await h.advance(1800000);
 assert(writes>=2);assert.equal(Number(op.intentos)||0,0);assert.equal(op.intentosBackend,writes);assert.equal(op.estado,'reintento_v4');
 assert(h.calls.length<=15,JSON.stringify(h.calls));
 for(let i=1;i<h.calls.length;i++){assert.notEqual(h.calls[i][0],h.calls[i-1][0]);assert(h.calls[i][1]-h.calls[i-1][1]>=15000);}
});


test('H4: un sondeo colgado conserva el límite de veinte segundos para los envíos',async()=>{
 const h=harness({pullHang:true});h.c.f3SyncFallo({status:503});
 h.c.f3ProgramarProcesador();h.c.f32ProgramarPull();await h.advance(60000);
 assert.equal(h.calls.filter(x=>x[0]==='pull').length,1);
 assert(h.calls.some(x=>x[0]==='push'));assert.equal(h.eval('f32Descargando'),false);
});


test('H5: pull roto y ventas sanas mantienen envíos con la pestaña visible',async()=>{
 for(const pool of [false,true]){
  const h=harness();const ops=[];
  realOperation(h,async op=>{h.calls.push(['push',h.eval('Date.now()'),op.operationId]);return {id:op.operationId};});
  h.c.f3LeerOutbox=async()=>{while(ops.length<=Math.floor(h.eval('Date.now()')/60000))ops.push({operationId:'sale-'+ops.length,operationType:'registrar_venta_v4',schemaVersion:4,comercioId:'shop',streamKey:'cash',estado:'pendiente_v4',localSeq:ops.length,payload:{}});return ops;};
  h.c.f32PullV4=async()=>{h.calls.push(['pull',h.eval('Date.now()')]);throw pool?{code:'PGRST003',status:504,message:'Timed out acquiring connection from connection pool.'}:{status:520,message:'C02_HTTP_520'};};
  h.c.f3ProgramarProcesador();h.c.f32ProgramarPull();await h.advance(1800000);
  assert(ops.filter(x=>x.estado==='confirmado_v4').length>=10,JSON.stringify(h.calls));
  assert(h.calls.filter(x=>x[0]==='pull').length>1);
 }
});

test('H5: más de veinte fallos de backend no agotan la venta y luego confirman el mismo ID',async()=>{
 const h=harness();let writes=0,fail=true;const ids=[];
 const op=realOperation(h,async o=>{writes++;ids.push(o.operationId);if(fail)throw {status:520,message:'C02_HTTP_520'};return {id:'saved'};});
 op.intentos=2;
 for(let i=0;i<25;i++){await h.c.f3ProcesarUna(op);await h.advance(400000);}
 assert.equal(writes,25);assert.equal(op.estado,'reintento_v4');assert.equal(op.intentos,2);
 assert.equal(op.intentosBackend,25);fail=false;await h.c.f3ProcesarUna(op);
 assert.equal(op.estado,'confirmado_v4');assert.equal(new Set(ids).size,1);assert.equal(op.intentos,2);
});


test('H5: una caída no borra el presupuesto ya gastado por errores de operación',async()=>{
 const h=harness();let error={status:503,message:'unavailable'};
 const op=realOperation(h,async()=>{throw error;});op.intentos=2;
 await h.c.f3ProcesarUna(op);assert.equal(op.intentos,2);assert.equal(op.intentosBackend,1);
 await h.advance(400000);error={code:'XX000',status:500,message:'internal error'};
 await h.c.f3ProcesarUna(op);assert.equal(op.intentos,3);assert.equal(op.estado,'dead_letter_v4');
});


function problemHelpers(h){
 h.c.F33_DISCARDED_STATE='descartada_f33';h.c.F33_PROBLEM_STATES=new Set(['dead_letter_v4','esperando_excepcion_v4','bloqueada_v4']);
 for(const name of ['f33EsProblema','f33ContarOutbox'])vm.runInContext(fn(name),h.c);
}
test('H6: ruta rota con lecturas sanas avisa una vez y queda visible sin detener reintentos',async()=>{
 const h=harness();let fail=true;const notices=[],saved=[];
 let op=realOperation(h,async()=>{if(fail)throw {status:520,message:'C02_HTTP_520'};return {id:'saved'};});
 h.c.aviso=(...a)=>notices.push(a);h.c.f3ActualizarOutbox=async o=>saved.push(JSON.parse(JSON.stringify(o)));problemHelpers(h);
 for(let i=0;i<23;i++){
  await h.c.f3ProcesarUna(op);op=JSON.parse(JSON.stringify(saved.at(-1)));
  h.c.f3SyncOk({peticion:true});await h.advance(400000);
 }
 assert.equal(notices.length,1);assert(op.alertaBackend);assert.equal(op.estado,'reintento_v4');assert.equal(Number(op.intentos)||0,0);
 assert.equal(h.c.f33EsProblema(op),true);assert.equal(h.c.f33ContarOutbox([op]).problemas,1);assert.equal(h.c.f33ContarOutbox([op]).pendientes,0);
 fail=false;await h.c.f3ProcesarUna(op);assert.equal(op.estado,'confirmado_v4');assert.equal(h.c.f33EsProblema(op),false);assert.equal(op.alertaBackend,undefined);assert.equal(notices.length,1);
});
test('H6: muchos fallos sin nuevas lecturas sanas no señalan una operación aislada',async()=>{
 const h=harness(),notices=[];const op=realOperation(h,async()=>{throw {status:520,message:'C02_HTTP_520'};});h.c.aviso=m=>notices.push(m);
 h.c.f3SyncOk({peticion:true});
 for(let i=0;i<25;i++){await h.c.f3ProcesarUna(op);await h.advance(400000);}
 assert.equal(op.estado,'reintento_v4');assert.equal(op.alertaBackend,undefined);assert.equal(notices.length,0);
});
test('H6: sin éxito reciente no alerta; una alerta persistida sigue visible al reintentar',async()=>{
 const h=harness(),notices=[];let op=realOperation(h,async()=>{throw {status:520,message:'C02_HTTP_520'};});h.c.aviso=m=>notices.push(m);
 for(let i=0;i<4;i++){await h.c.f3ProcesarUna(op);h.c.f3SyncOk({peticion:true});await h.advance(400000);}
 await h.c.f3ProcesarUna(op);await h.advance(400000);await h.c.f3ProcesarUna(op);
 assert.equal(op.alertaBackend,undefined);assert(op.observacionBackend);
 op.alertaBackend={desde:'2026-12-06T00:00:00.000Z'};problemHelpers(h);
 assert.equal(h.c.f33EsProblema({...op,estado:'pendiente_v4'}),true);assert.equal(h.c.f33ContarOutbox([{...op,estado:'esperando_dependencia_v4'}]).problemas,1);assert.equal(h.c.f33EsProblema({...op,estado:'confirmado_v4'}),false);
});

test('H6: cambiar de sesión no reutiliza evidencia de otro contexto',async()=>{
 const h=harness();const op=realOperation(h,async()=>{throw {status:520,message:'C02_HTTP_520'};});
 for(let i=0;i<4;i++){await h.c.f3ProcesarUna(op);h.c.f3SyncOk({peticion:true});await h.advance(400000);}
 h.c.sesion={user:{id:'new-session'}};h.c.f3SyncOk({peticion:true});await h.c.f3ProcesarUna(op);
 assert(op.observacionBackend);assert.equal(op.alertaBackend,undefined);
 problemHelpers(h);assert.equal(h.c.f33EsProblema({estado:'reintento_v4'}),false);
});

test('H6: el umbral acumulado sobrevive a recargar y exige un éxito reciente',async()=>{
 const h=harness();let op=realOperation(h,async()=>{throw {status:520,message:'C02_HTTP_520'};});
 for(let i=0;i<19;i++){await h.c.f3ProcesarUna(op);await h.advance(400000);}
 op=JSON.parse(JSON.stringify(op));h.eval('f3SyncRed.scope="reiniciar"');
 await h.c.f3ProcesarUna(op);assert.equal(op.intentosBackend,20);assert.equal(op.alertaBackend,undefined);
 await h.advance(400000);h.c.f3SyncOk({peticion:true});await h.c.f3ProcesarUna(op);
 assert.equal(op.intentosBackend,21);assert(op.alertaBackend);
});

test('H6: un error propio intermedio impide reutilizar el éxito previo como evidencia reciente',async()=>{
 const h=harness();let error={code:'XX000',status:500,message:'internal error'};
 const op=realOperation(h,async()=>{throw error;});op.intentosBackend=19;
 h.c.f3SyncOk({peticion:true});await h.c.f3ProcesarUna(op);await h.advance(400000);
 error={status:520,message:'C02_HTTP_520'};await h.c.f3ProcesarUna(op);
 assert.equal(op.intentosBackend,20);assert.equal(op.intentos,1);assert.equal(op.alertaBackend,undefined);
});
