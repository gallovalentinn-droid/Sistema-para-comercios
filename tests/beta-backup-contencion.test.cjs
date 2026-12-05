const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'../beta/index.html'),'utf8').replace(/\r\n/g,'\n');
function section(start,end){const a=html.indexOf(start),b=html.indexOf(end,a);assert(a>=0&&b>a);return html.slice(a,b);}
function harness({online=true,admin=true,write=async()=>true}={}){
 const events=[],copies=[],notices=[];
 const data={config:{ultBackup:'previous'},productos:[{id:'p',stock:7}],cierres:[{id:'c'}]};
 const q={insert:async()=>{events.push('remote-insert');return {error:null};},select(){events.push('remote-select');return this;},eq(){return this;},order(){return this;},range:async()=>({data:[]})};
 const ctx={db:data,sb:{from:()=>q},sesion:{user:{id:'owner'}},f3Estado:{comercioId:'commerce'},enLinea:online,
  f3RolServidorAdmin:()=>admin,deepCopy:x=>JSON.parse(JSON.stringify(x)),
  guardarBackupLocalIdb:async copy=>{events.push('local-start');copies.push(copy);const r=await write(copy);events.push('local-finish');return r;},
  guardar:()=>events.push('metadata'),console:{error:()=>{},warn:()=>{}},aviso:(...x)=>notices.push(x)};
 vm.createContext(ctx);vm.runInContext(section('function backupCloudScope(){','function descargarBackup(){')+'\nthis.backup=backupAuto;',ctx);
 return {ctx,data,events,copies,notices};
}
test('respaldo conectado guarda local sin insertar ni consultar snapshots remotos',async()=>{
 const h=harness();assert.equal(await h.ctx.backup(),true);
 assert.deepEqual(h.events,['local-start','local-finish','metadata']);
 assert.equal(h.copies[0].db.config.ultBackup,'previous');assert.notEqual(h.data.config.ultBackup,'previous');
});
test('la fecha de copia no cambia hasta terminar la escritura local',async()=>{
 let done;const h=harness({write:()=>new Promise(r=>done=r)});let finished=false;
 const pending=h.ctx.backup().then(x=>{finished=true;return x;});
 await Promise.resolve();await Promise.resolve();
 assert.equal(h.data.config.ultBackup,'previous');assert.equal(finished,false);
 assert.equal(h.events.some(x=>x.startsWith('remote')),false);
 done(true);assert.equal(await pending,true);
});
test('un fallo local no se convierte en éxito por disponer de nube',async()=>{
 const h=harness({write:async()=>false});assert.equal(await h.ctx.backup(),false);
 assert.equal(h.data.config.ultBackup,'previous');assert.deepEqual(h.events,['local-start','local-finish']);
});
test('un error de almacenamiento local conserva la fecha y no intenta nube',async()=>{
 const h=harness({write:async()=>{throw Error('storage unavailable');}});
 assert.equal(await h.ctx.backup(),false);assert.equal(h.data.config.ultBackup,'previous');
 assert.equal(h.events.some(x=>x.startsWith('remote')),false);
});
test('empleado y equipo offline conservan su copia local',async()=>{
 for(const config of [{admin:false},{online:false}]){
  const h=harness(config);assert.equal(await h.ctx.backup(),true);
  assert.deepEqual(h.events,['local-start','local-finish','metadata']);
 }
});
test('la copia es un snapshot independiente y conserva cierres y productos',async()=>{
 const h=harness();await h.ctx.backup();h.data.productos[0].stock=9;
 assert.equal(h.copies[0].db.productos[0].stock,7);assert.equal(h.copies[0].db.cierres[0].id,'c');
 assert.equal(h.data.cierres[0].id,'c');
});
function closureNotice(copyOk,reopen){
 const notices=[],ctx={copiaLocalOk:copyOk,rev31ReabrirTrasCierre:reopen,vista:'caja',render:()=>{},aviso:(...v)=>notices.push(v)};
 vm.createContext(ctx);
 vm.runInContext(section('const reabrir=rev31ReabrirTrasCierre;','cierreRecienteParaCompartir=nuevoCierre;'),ctx);
 return {notices,ctx};
}
test('cierre informa copia local confirmada, sin prometer respaldo remoto',()=>{
 const {notices}=closureNotice(true,false);
 assert.match(notices[0][0],/este dispositivo/);assert.equal(notices[0][1],'ok');
});
test('cierre durable con copia fallida avisa y conserva la salida del turno',()=>{
 for(const reopen of [true,false]){
  const {notices,ctx}=closureNotice(false,reopen);
  assert.match(notices[0][0],/Caja cerrada/);assert.match(notices[0][0],/No se pudo guardar la copia local/);
  assert.equal(notices[0][1],'warn');assert.equal(ctx.__miCajaVista,'turno');
 }
});
test('el aviso de cierre usa el resultado real de la copia local',()=>{
 assert.ok(/await f3GuardarEstadoLocal\(\);const copiaLocalOk=await backupAuto\(\);/.test(html),'el cierre debe usar el resultado local real');
});

test('si falla clonar la base devuelve false sin modificar fecha ni iniciar copia',async()=>{
 const h=harness();h.ctx.deepCopy=()=>{throw Error('clone failed');};
 assert.equal(await h.ctx.backup(),false);
 assert.equal(h.data.config.ultBackup,'previous');assert.deepEqual(h.events,[]);
});

for(const asyncFailure of [false,true])test(`copia confirmada conserva éxito aunque guardar metadatos ${asyncFailure?'rechace':'lance'}`,async()=>{
 const h=harness();h.ctx.guardar=asyncFailure
  ? ()=>Promise.reject(Error('metadata failed'))
  : ()=>{throw Error('metadata failed');};
 assert.equal(await h.ctx.backup(),true);
 assert.notEqual(h.data.config.ultBackup,'previous');
 assert.deepEqual(h.events,['local-start','local-finish']);assert.equal(h.copies.length,1);
 const {notices}=closureNotice(true,false);
 assert.match(notices[0][0],/Caja cerrada y copia guardada/);
});
