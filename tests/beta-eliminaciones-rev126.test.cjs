'use strict';
// REV126: lo eliminado en un equipo no vuelve por una edición hecha en otro.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
require('./contexto-datos.cjs');
const html=fs.readFileSync(path.join(__dirname,'../beta/index.html'),'utf8').replace(/\r\n/g,'\n');
// Lo que no existía antes de REV126 se omite, para poder correr el archivo contra la versión anterior.
const NUEVAS=['f3NombreMaestro','eliminacionPrevalece','adoptarCopiaNube'];
function fuente(nombre){
  const m=new RegExp(`^([ \\t]*)(?:async )?function ${nombre}\\(.*$`,'m').exec(html);if(!m&&NUEVAS.includes(nombre))return '';assert.ok(m,nombre);
  const linea=m[0];if(linea.split('{').length===linea.split('}').length&&/\}\s*$/.test(linea))return linea;
  return html.slice(m.index,html.indexOf('\n'+m[1]+'}',m.index)+m[1].length+2);
}
const TABLAS={producto:'productos',cliente:'clientes',combo:'combos',promocion:'promociones'},FECHA='2026-12-20T10:00:00.000Z';
// Servidor simulado: filtra como PostgREST, cuenta los pedidos y deja intervenir a "otro equipo" antes de cada escritura.
function servidor(fila,{antesDeEscribir,sinPermiso,ocultar}={}){
  const filas={productos:[],clientes:[],combos:[],promociones:[],combo_items:[]},pedidos=[];
  const sb={from:tabla=>{const filtros=[];let accion='select',datos=null;
    const correr=()=>{pedidos.push(accion+' '+tabla);if(accion==='update'&&antesDeEscribir)antesDeEscribir(filas);
      let r=filas[tabla].filter(x=>filtros.every(f=>f(x)));
      if(accion==='select'&&ocultar)r=[];if(accion==='update'){if(sinPermiso)r=[];r.forEach(x=>Object.assign(x,datos));}if(accion==='insert')[].concat(datos).forEach(x=>{filas[tabla].push({...x});r.push(x);});
      if(accion==='delete')filas[tabla]=filas[tabla].filter(x=>!r.includes(x));return r;};
    const q={select:()=>q,eq:(k,v)=>(filtros.push(x=>x[k]===v),q),is:(k,v)=>(filtros.push(x=>(x[k]??null)===v),q),update:d=>(accion='update',datos=d,q),insert:d=>(accion='insert',datos=d,q),delete:()=>(accion='delete',q),
      maybeSingle:async()=>({data:correr()[0]||null,error:null}),single:async()=>({data:correr()[0]||null,error:null}),then:(ok,mal)=>Promise.resolve().then(()=>({data:correr(),error:null})).then(ok,mal)};return q;}};
  if(fila)for(const t of Object.values(TABLAS))filas[t].push({id:'r1',comercio_id:'ca',legacy_id:'l1',nombre:'Original',precio:80,deleted_at:null,updated_at_device:FECHA,updated_at_server:FECHA,...fila});
  const c=vm.createContext({sb,sesion:{user:{id:'a'}},f3Estado:{comercioId:'ca'},console,f3LeerOutbox:async()=>[],f3CodigoError:e=>String(e&&e.code||''),f3EsExcepcionManual:()=>false});
  vm.runInContext(['f3GuardarMaestroCanonico','f3NombreMaestro','f3EnviarOperacion'].map(fuente).join('\n'),c);
  return {c,filas,pedidos};
}
const op=(tipo,accion,extra={})=>{const row={id:'r1',comercio_id:'ca',legacy_id:'l1',nombre:'Editado',precio:250,updated_at_device:'2026-12-20T12:00:00.000Z',deleted_at:null,...extra};
  return {operationType:`maestro_${tipo}_${accion}_v4`,comercioId:'ca',entityId:'r1',localSeq:5,payload:accion==='delete'?{id:'r1',comercio_id:'ca',deleted_at:FECHA}:tipo==='combo'?{row,items:[]}:row};};

for(const [tipo,tabla] of Object.entries(TABLAS)){
  test(`${tabla}: una edición normal se guarda con los mismos dos pedidos de antes`,async()=>{
    const s=servidor({}),r=await s.c.f3EnviarOperacion(op(tipo,'upsert'));
    assert.equal(r.superada,undefined);assert.equal(s.filas[tabla][0].precio,250);assert.equal(s.filas[tabla][0].deleted_at,null);
    assert.deepEqual(s.pedidos.filter(x=>x.endsWith(' '+tabla)),['select '+tabla,'update '+tabla]);
  });
  test(`${tabla}: una edición pendiente no revive lo que otro equipo eliminó`,async()=>{
    const s=servidor({deleted_at:FECHA}),r=await s.c.f3EnviarOperacion(op(tipo,'upsert'));
    assert.equal(r.razon,'borrado_remoto');assert.equal(s.filas[tabla][0].deleted_at,FECHA);assert.equal(s.filas[tabla][0].precio,80);assert.deepEqual(s.pedidos,['select '+tabla],'ni escribe ni toca los componentes');
  });
  test(`${tabla}: tampoco si lo eliminan entre la consulta y la escritura`,async()=>{
    const s=servidor({},{antesDeEscribir:f=>{f[tabla][0].deleted_at=FECHA;}}),r=await s.c.f3EnviarOperacion(op(tipo,'upsert'));
    assert.equal(r.razon,'borrado_remoto');assert.equal(s.filas[tabla][0].deleted_at,FECHA);assert.equal(s.filas[tabla][0].precio,80);
  });
}
test('las ediciones que ya esperaban en la cola traen deleted_at vacío y no lo escriben',async()=>{
  const s=servidor({});let datos;const from=s.c.sb.from;s.c.sb.from=t=>{const q=from(t),u=q.update;q.update=d=>{datos=d;return u(d);};return q;};
  await s.c.f3EnviarOperacion(op('producto','upsert'));assert.ok(!('deleted_at' in datos));
});
test('cero filas por permisos no se confunde con una eliminación',async()=>{
  for(const accion of ['upsert','delete']){
    const s=servidor({},{sinPermiso:true});await assert.rejects(()=>s.c.f3EnviarOperacion(op('producto',accion)),/F3_MAESTRO_ACTUALIZACION_NO_CONFIRMADA/,accion);
    assert.equal(s.filas.productos[0].deleted_at,null);
  }
});
test('una falla de red se propaga y no se toma como eliminación',async()=>{
  const s=servidor({}),from=s.c.sb.from;s.c.sb.from=t=>{const q=from(t);const caida={data:null,error:new TypeError('Failed to fetch')};q.maybeSingle=async()=>caida;q.then=(ok,mal)=>Promise.resolve(caida).then(ok,mal);return q;};
  for(const accion of ['upsert','delete'])await assert.rejects(()=>s.c.f3EnviarOperacion(op('producto',accion)),/Failed to fetch/);
});
test('eliminar: un solo pedido, y se confirma si ya estaba eliminado o nunca llegó a subir',async()=>{
  let s=servidor({});assert.equal((await s.c.f3EnviarOperacion(op('producto','delete'))).deleted,true);assert.deepEqual(s.pedidos,['update productos']);assert.equal(s.filas.productos[0].deleted_at,FECHA);
  s=servidor({deleted_at:FECHA});assert.equal((await s.c.f3EnviarOperacion(op('producto','delete'))).deleted,true);
  s=servidor(null);assert.equal((await s.c.f3EnviarOperacion(op('producto','delete'))).deleted,true);
});
test('un alta nueva sigue entrando',async()=>{const s=servidor(null);await s.c.f3EnviarOperacion(op('producto','upsert'));assert.equal(s.filas.productos.length,1);assert.equal(s.filas.productos[0].precio,250);});

// Copia completa por usuario: la usan los comercios que todavía no pasaron a trabajar sólo con las tablas.
const TIPOS=['productos','clientes','combos','promociones'],base=()=>({...Object.fromEntries([...TIPOS,'ventas','movs'].map(k=>[k,[]])),config:{},_tombstones:{},_configSync:{},_configSyncAt:''});
function copias(){
  const c=vm.createContext({SYNC_COLECCIONES:[...TIPOS,'ventas','movs'],VACIA:base,deepCopy:x=>JSON.parse(JSON.stringify(x)),recalcularDerivados:x=>x,
    migrarFormaDb:x=>{const o={...base(),...JSON.parse(JSON.stringify(x||{}))};[...TIPOS,'ventas','movs'].forEach(k=>{o._tombstones[k]=o._tombstones[k]||{};});return o;}});
  vm.runInContext("const COLECCIONES_MAESTRAS=['productos','clientes','combos','promociones'];\n"+['fechaEntidad','eliminacionPrevalece','adoptarCopiaNube','mergeDb'].map(fuente).join('\n'),c);return c;
}
const conEdicion=k=>({...base(),[k]:[{id:'r1',nombre:'Editado',_syncAt:'2026-12-20T12:00:00.000Z'},{id:'r2',nombre:'Otro',_syncAt:FECHA}]}),eliminado=k=>({...base(),[k]:[{id:'r2',nombre:'Otro',_syncAt:FECHA}],_tombstones:{[k]:{r1:FECHA}}});
test('copia por usuario: la eliminación gana aunque la edición sea posterior, en los dos sentidos',()=>{
  const c=copias();for(const k of TIPOS)for(const [a,b] of [[conEdicion(k),eliminado(k)],[eliminado(k),conEdicion(k)]]){
    const r=c.mergeDb(a,b);assert.deepEqual(Array.from(r[k],x=>x.id),['r2'],k);assert.equal(r._tombstones[k].r1,FECHA);
  }
});
test('copia por usuario: bajar una copia vieja no devuelve lo que este equipo ya sabe eliminado',()=>{
  const c=copias();for(const k of TIPOS){
    const r=c.adoptarCopiaNube(conEdicion(k),eliminado(k));assert.deepEqual(Array.from(r[k],x=>x.id),['r2'],k);assert.equal(r._tombstones[k].r1,FECHA,'lo sigue recordando');
    assert.equal(c.adoptarCopiaNube(conEdicion(k),null)[k].length,2,'sin base local no filtra nada');
  }
});
test('copia por usuario: ventas y movimientos conservan su regla por fecha',()=>{
  const c=copias(),v={...base(),ventas:[{id:'v1',fecha:'2026-12-20T12:00:00.000Z',items:[{prodId:'r1'}]}]},b={...base(),_tombstones:{ventas:{v1:FECHA},productos:{r1:FECHA}}};
  assert.equal(c.mergeDb(v,b).ventas.length,1);assert.equal(c.adoptarCopiaNube(v,b).ventas.length,1);
});
test('un registro activo que baja del servidor deja sin efecto la eliminación recordada',()=>{
  const db={productos:[],_tombstones:{productos:{r1:FECHA}}},snapshotLocal=JSON.parse(JSON.stringify(db));
  const c=vm.createContext({db,snapshotLocal,COLECCIONES_MAESTRAS:TIPOS,clonarLocal:x=>JSON.parse(JSON.stringify(x)),recalcularDerivados:()=>{},f32CompararTimestamp:()=>1});
  vm.runInContext(['f32UpsertArray','f32DeleteArray','f32Tombstone','f32AplicarVisible'].map(fuente).join('\n'),c);
  c.f32AplicarVisible({puts:[{coleccion:'productos',valor:{id:'r1',nombre:'Activo'}}]});
  for(const x of [db,snapshotLocal]){assert.equal(x.productos.length,1);assert.deepEqual(Object.keys(x._tombstones.productos),[]);}
});
