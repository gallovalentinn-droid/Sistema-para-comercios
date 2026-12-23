'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),vm=require('node:vm');
const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../beta/index.html'),'utf8');
function fn(name){
 const a=html.indexOf('function '+name+'(');assert.ok(a>=0);
 return (html.slice(a-6,a)==='async '?'async ':'')+html.slice(a,html.indexOf('\n}',a)+2);
}
function contexto(extra={}){
 const ctx=vm.createContext({f33Num:Number,...extra});
 for(const n of ['f33MismaCorrienteAnterior','f128TicketEnConflicto','f33PuedeReintentar','f62ResumenSync','f128Relacion'])vm.runInContext(fn(n),ctx);
 return ctx;
}
const cierre={comercioId:'c',streamKey:'caja',cierrePorTurno:true,localSeq:4,payload:{session_segment_id:'b',venta_ids:['v']}};
const previa={comercioId:'c',streamKey:'caja',localSeq:1,payload:{session_segment_id:'a',venta:{id:'x'}}};
test('sólo un turno anterior identificado e independiente deja pasar el cierre',()=>{
 const {f33MismaCorrienteAnterior:bloquea}=contexto();
 assert.equal(bloquea(previa,cierre),false);
 assert.equal(bloquea({...previa,payload:{}},cierre),true);
 assert.equal(bloquea({...previa,payload:{session_segment_id:'b'}},cierre),true);
 assert.equal(bloquea({...previa,payload:{session_segment_id:'a',venta:{id:'v'}}},cierre),true);
 assert.equal(bloquea({...previa,session:{sessionSegmentId:'b'}},cierre),true);
 assert.equal(bloquea({...previa,payload:{session_segment_id:'a',id:'c1'}},{...cierre,session:{aperturaCierreId:'c1'}}),true);
 assert.equal(bloquea(previa,{...cierre,cierrePorTurno:false}),true);
 assert.equal(bloquea({...previa,comercioId:'otro'},cierre),false);
 assert.equal(bloquea({...previa,streamKey:'anterior',payload:{session_segment_id:'b'}},cierre),true);
});
test('el reintento en masa no reenvía tickets en conflicto ni confunde otros errores',()=>{
 const {f33PuedeReintentar:probar}=contexto();
 const op={operationType:'registrar_venta_v4',estado:'dead_letter_v4',ultimoError:'23505 venta_ticket_por_caja_uq'};
 assert.equal(probar(op).ok,false);
 assert.equal(probar({...op,ultimoError:'23505 otra causa'}).ok,true);
});
test('sin cola de envío también se advierte una descarga incompleta',()=>{
 const {f62ResumenSync:indicador}=contexto(),base={sesionActiva:true,enLinea:true,counts:{}};
 for(const campo of ['descargando','incompleta'])assert.equal(indicador({...base,[campo]:true}).tono,'warn');
 assert.equal(indicador({...base,descargando:true,counts:{problemas:1}}).tono,'bad');
});
test('se descargan todos los vínculos de cierre aunque superen mil filas',async()=>{
 const filas=Array.from({length:8418},(_,id)=>({id}));
 const q={select(){return this},eq(){return this},in(){return this},order(){return this},range(a,b){return {data:filas.slice(a,b+1)}}};
 const c=contexto({sb:{from:()=>q},f3Guardia:()=>x=>x,f3Estado:{comercioId:'c'},f5ManifestActual:()=>null,f5ProjectionSelect:()=>'*'});
 const datos=await c.f128Relacion('cierre_ventas','cierre_id',['c1'],'venta_id');
 assert.equal(datos.length,8418);assert.equal(new Set(datos.map(x=>x.id)).size,8418);
});
