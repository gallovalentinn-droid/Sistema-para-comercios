'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../beta/index.html'),'utf8');
function contexto(){
  const ctx=vm.createContext({sb:{},sesion:{user:{id:'u'}},f3Estado:{comercioId:'a'},esDuenio:()=>true,
    f3IdentidadDatos:()=>ctx.sesion.user.id,enLinea:true,vista:'otra',document:{querySelector:()=>null}});
  vm.runInContext(html.slice(html.indexOf('let f127Historial='),html.indexOf('function htmlCierresAnteriores(')),ctx);
  return ctx;
}
test('historial sin arqueo pagina con cursor y no duplica los cierres ni las interrupciones',async()=>{
  const c=contexto(),filas=Array.from({length:201},(_,i)=>({segmento:String(i),apertura:'a'+i}));
  c.sb.rpc=async(name,p)=>{
    assert.equal(name,'historial_sin_arqueo_v1');
    if(p.p_antes===null)return {data:filas.slice(0,200)};
    assert.equal(p.p_segmento,'199');assert.equal(p.p_antes,'a199');return {data:filas.slice(200)};
  };
  const datos=await c.f127Consultar('a',()=>true);
  assert.equal(datos.length,201);
  assert.equal(c.f127Eventos([...datos,datos[0]],[{_v4sessionSegmentId:'1'}],[{segmentId:'2'}]).length,199);
});
test('una respuesta tardía no se muestra tras cambiar de comercio o sesión',async()=>{
  const c=contexto();let resolver;
  c.sb.rpc=()=>new Promise(r=>resolver=r);
  const anterior=c.f127Actual(),peticion=c.f127Cargar();
  c.f3Estado.comercioId='b';resolver({data:[{segmento:'privado'}]});await peticion;
  assert.equal(anterior.filas.length,0);assert.notEqual(c.f127Actual(),anterior);
  const actual=c.f127Actual();c.sesion.user.id='otro';assert.notEqual(c.f127Actual(),actual);
  c.esDuenio=()=>false;assert.equal(c.f127Actual(),null);
});
test('una página fallida conserva el último historial completo',async()=>{
  const c=contexto(),estado=c.f127Actual();
  estado.filas.push({segmento:'previo'});
  c.sb.rpc=async(_,p)=>p.p_antes?{error:{}}:{data:Array.from({length:200},(_,i)=>({segmento:String(i),apertura:'fecha'}))};
  await c.f127Cargar(true);assert.equal(estado.error,true);assert.equal(estado.filas[0].segmento,'previo');
});
