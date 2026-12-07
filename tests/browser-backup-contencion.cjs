'use strict';
// Solo navegador aislado con arnés: datos sintéticos y red externa bloqueada.
const assert=require('node:assert/strict');
const {openShadow,abrirTurno}=require('./browser-fixture/shadow.cjs');
async function main(){
 const width=Number(process.env.WIDTH)||1366;
 const h=await openShadow({width,height:width<600?1000:1100}),p=h.page;
 try{
  await p.evaluate(()=>{
   db.config.moduloCigarros=false;db.config.separaCigarrillosAlCierre=false;db.config.manejaTurnos=true;
   db.cierres=[];db.ventas=[];db.egresos=[];db.pagos=[];f3Estado.session=null;
   globalThis.__remoteBackupCalls=0;globalThis.__originalLocalBackup=guardarBackupLocalIdb;
   const from=sb.from.bind(sb);sb.from=table=>{
    if(table==='backups_comercio_v4'||table==='backups_kiosco'){globalThis.__remoteBackupCalls++;throw Error('REMOTE_BACKUP_FORBIDDEN');}
    return from(table);
   };
   guardarBackupLocalIdb=async()=>false;
  });
  assert.equal(await abrirTurno(p,'0','0','QA'),true);
  await p.evaluate(()=>{vista='caja';globalThis.__miCajaVista='cierre';render();});
  await p.fill('#contadoG','0');await p.click('#pasoCajaSiguiente');await p.click('#pasoCajaFinalizar');
  await p.click('[data-destino-caja="retirar_todo"]');await p.fill('#responsableCierreCaja','QA');
  await p.click('#cerrarCaja');await p.click('#okC');
  await p.waitForFunction(()=>db.cierres.length===1&&f3Estado.session===null&&document.body.innerText.includes('No se pudo guardar la copia local'));
  const failed=await p.evaluate(async()=>{
   const ops=await f3LeerOutbox();return {closings:db.cierres.length,session:f3Estado.session,
    closeOps:ops.filter(o=>o.operationType==='cerrar_sesion_caja_v4').length,remote:__remoteBackupCalls,
    copyWasReportedSaved:document.body.innerText.includes('Caja cerrada y copia guardada en este dispositivo')};
  });
  assert.equal(failed.closings,1);assert.equal(failed.session,null);assert.equal(failed.closeOps,1);
  assert.equal(failed.remote,0);assert.equal(failed.copyWasReportedSaved,false);
  const restored=await p.evaluate(async()=>{
   guardarBackupLocalIdb=__originalLocalBackup;
   const ok=await backupAuto(),copy=await leerBackupLocalIdb(),ops=await f3LeerOutbox();
   return {ok,snapshotClosings:copy.db.cierres.length,closings:db.cierres.length,
    closeOps:ops.filter(o=>o.operationType==='cerrar_sesion_caja_v4').length,remote:__remoteBackupCalls};
  });
  assert.deepEqual(restored,{ok:true,snapshotClosings:1,closings:1,closeOps:1,remote:0});
  assert.deepEqual(h.errors.filter(x=>x.startsWith('pageerror:')),[]);
  console.log(JSON.stringify({ok:true,width,failedLocalCopyDoesNotReopenOrDuplicate:true,localCopyReadBack:true,remoteBackupCalls:0}));
 }finally{await h.close();}
}
main().catch(e=>{console.error(e.stack||e);process.exitCode=1;});
