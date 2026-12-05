'use strict';
// Revisión cruzada sin red: ejecutar con la ruta del checkout de Claude.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.resolve(process.argv[2]);
const {sondear,informar}=require(path.join(root,'tools/estabilidad/monitor-supabase.cjs'));
const env={SUPABASE_URL:'https://example.supabase.co',SUPABASE_ANON_KEY:'public-test',HC_LIVE_URL:'https://hc-ping.com/test-live',HC_READY_URL:'https://hc-ping.com/test-ready'};
const response=(status,cuerpo)=>({status,json:async()=>cuerpo});
(async()=>{
 const missing=await sondear({env,esperar:async()=>{},fetchFn:async url=>url.includes('/health')?response(200,{}):response(404,{code:'PGRST202'})});
 assert.equal(missing.estado,'ok');assert.equal(missing.checks.readiness.estado,'no_disponible');
 console.log(JSON.stringify({finding:'M1',symptom:'readiness_missing_reports_overall_ok',actual:missing}));
 let hasSignal=false;
 const pending=informar({checks:{liveness:{estado:'ok'},readiness:{estado:'ok'}}},{env,fetchFn:async(url,init)=>{hasSignal=!!init.signal;return new Promise(()=>{});}});
 const outcome=await Promise.race([pending.then(()=>'finished'),new Promise(r=>setTimeout(()=>r('still_pending'),60))]);
 assert.equal(outcome,'still_pending');assert.equal(hasSignal,false);
 console.log(JSON.stringify({finding:'M2',symptom:'notification_has_no_deadline',outcome,hasSignal}));
 const bad=[];
 await informar({checks:{liveness:{estado:'ok'},readiness:{estado:'ok'}}},{env,fetchFn:async()=>{bad.push(503);return response(503,{})}});
 assert.equal(bad.length,2);
 console.log(JSON.stringify({finding:'M2',symptom:'both_notification_503_ignored',actual:'resolved_without_error'}));
 const script=fs.readFileSync(path.join(root,'tools/estabilidad/inspeccion-cierres-pc-solo-lectura.js'),'utf8');
 const report=await vm.runInNewContext(script,{f3Estado:{comercioId:'commerce',deviceUuid:'12345678-1111-4444-8888-0000f04ddd31'},f3LeerOutbox:async()=>[],db:{cierres:[],config:{}},console:{log(){},warn(){}}});
 assert.equal(report.dispositivo.esObjetivo,true);
 console.log(JSON.stringify({finding:'L02-note',symptom:'suffix_matches_even_though_target_is_prefix',device:report.dispositivo}));
})().catch(e=>{console.error(e);process.exitCode=1;});
