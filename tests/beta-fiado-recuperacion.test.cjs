require('./contexto-datos.cjs');
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../beta/index.html'),'utf8');
function fuente(nombre){const m=new RegExp('^(?:async )?function '+nombre+'\\(','m').exec(html);assert.ok(m,nombre);const fin=html.indexOf('\n}',m.index);return html.slice(m.index,fin+2);}
test('una respuesta de corrección perdida bloquea nuevos cobros y escrituras aunque ya no haya RPC activa',async()=>{
  const mensajes=[],c={sesion:{user:{id:'u'}},f3Estado:{comercioId:'c'},fiadoCorreccionActiva:false,localStorage:{getItem:()=>JSON.stringify({pagoLocalId:'p',operationId:'una-sola-operacion'})},aviso:m=>mensajes.push(m)};
  vm.createContext(c);
  // fiadoClaveCorreccion es una función de una línea; se declara el mismo alcance de almacenamiento.
  c.fiadoClaveCorreccion=()=> 'fiado:correccion:u:c';
  for(const n of ['fiadoHayCorreccionPendiente','validarGuardadoPendiente','guardar','formPago','f5ExigirEscritura','subirALaNube','f3ProcesarOutbox'])vm.runInContext(fuente(n),c);
  assert.equal(c.fiadoHayCorreccionPendiente(),true);assert.throws(()=>c.guardar(),/pendiente/);assert.throws(()=>c.f5ExigirEscritura(),/pendiente/);
  c.formPago('otro');assert.match(mensajes[0],/corrección pendiente/);assert.equal(await c.subirALaNube(),false);assert.equal(await c.f3ProcesarOutbox(),false);
});
// Igual que la app: completa las colecciones que falten.
const MAESTRAS=['productos','clientes','combos','promociones'],forma=x=>{const o=structuredClone(x);o._tombstones=o._tombstones||{};MAESTRAS.forEach(k=>{o[k]=o[k]||[];o._tombstones[k]=o._tombstones[k]||{};});return o;};
const COPIA=[/^const COLECCIONES_MAESTRAS=.*$/m.exec(html)[0],...['fechaEntidad','eliminacionPrevalece','adoptarCopiaNube'].map(fuente)].join('\n');
test('recuperar una corrección incorpora la configuración y los metadatos de la revisión actual',async()=>{
  const remoto={clientes:[],pagos:[],ajustesFiado:[],egresos:[],cierres:[],config:{diasPlazoFiado:60},_tombstones:{pagos:{borrado:'fecha'}},_configSyncAt:'2026-11-02',_configSync:{diasPlazoFiado:'2026-11-02'},claveAjena:{conservar:true}};
  let persistido;
  const c={cambioLocalSeq:5,pendienteSubir:false,revisionNube:10,db:{...remoto,config:{diasPlazoFiado:30}},snapshotLocal:{},ultimaNubeDb:{},SYNC_COLECCIONES:['clientes','pagos','ajustesFiado','egresos','cierres'],
    clonarLocal:x=>structuredClone(x),deepCopy:x=>structuredClone(x),migrarFormaDb:forma,obtenerNube:async()=>({db:remoto,revision:12}),f32PersistirDatoEntrante:async()=>{},f32AplicarVisible:()=>{},f32PersistirFinalizacion:async()=>{persistido=structuredClone(c.db);}};
  vm.createContext(c);vm.runInContext(COPIA+'\n'+fuente('fiadoAplicarCorreccionServidor'),c);
  await c.fiadoAplicarCorreccionServidor({legacy:{revision:11,puts:[]},legacy_current_revision:12},{payload:{}},5);
  assert.equal(c.revisionNube,12);assert.equal(c.db.config.diasPlazoFiado,60);assert.equal(persistido.config.diasPlazoFiado,60);assert.deepEqual(c.db.claveAjena,{conservar:true});assert.deepEqual(c.db._tombstones.pagos,remoto._tombstones.pagos);assert.equal(c.pendienteSubir,false);
});
test('recuperar una corrección no devuelve un cliente eliminado (REV126)',async()=>{
  const viejo={id:'c1',nombre:'Eliminado',_syncAt:'2026-12-20T12:00:00.000Z'},marca={clientes:{c1:'2026-12-20T10:00:00.000Z'}},otro={id:'c2',nombre:'Activo'};
  for(const actual of [11,12]){ // sin cambios posteriores en la copia, y con ellos
    let puts;const c={cambioLocalSeq:5,pendienteSubir:false,revisionNube:10,db:forma({clientes:[otro],config:{},_tombstones:marca}),snapshotLocal:{},ultimaNubeDb:{},SYNC_COLECCIONES:['clientes'],
      clonarLocal:x=>structuredClone(x),deepCopy:x=>structuredClone(x),migrarFormaDb:forma,obtenerNube:async()=>({db:{clientes:[viejo,otro],config:{}},revision:12}),f32PersistirDatoEntrante:async x=>{puts=x.puts;},f32AplicarVisible:()=>{},f32PersistirFinalizacion:async()=>{}};
    vm.createContext(c);vm.runInContext(COPIA+'\n'+fuente('fiadoAplicarCorreccionServidor'),c);
    await c.fiadoAplicarCorreccionServidor({legacy:{revision:11,puts:[{coleccion:'clientes',valor:viejo},{coleccion:'clientes',valor:otro}]},legacy_current_revision:actual},{payload:{}},5);
    assert.deepEqual(Array.from(puts,x=>x.valor.id),['c2']);assert.deepEqual(Array.from(c.db.clientes,x=>x.id),['c2']);assert.equal(c.db._tombstones.clientes.c1,marca.clientes.c1);
  }
});
test('la primera anulación asegura la apertura remota si el turno solo existe localmente',async()=>{
  let abierto=false;
  const q={select(){return this},eq(){return this},maybeSingle:async()=>({data:null,error:null})};
  const c={navigator:{onLine:true},sincronizando:false,f3Procesando:false,f32Procesando:false,esperarPersistenciaLocal:async()=>true,fiadoCobroPendiente:null,f3Activo:()=>false,pendienteSubir:false,f3Estado:{session:{id:'turno',estado:'abierta'}},f5SesionIds:()=>({rootId:'turno'}),sb:{from:()=>q},f3AsegurarSesionRemota:async()=>{abierto=true;}};
  vm.createContext(c);vm.runInContext(fuente('fiadoPrepararCorreccion'),c);await c.fiadoPrepararCorreccion();assert.equal(abierto,true);
});
test('pull recupera compensaciones propias faltantes y sigue omitiendo los ecos ya persistidos',()=>{
 const c={db:{ajustesFiado:[],egresos:[]},f32LocalParaRemoto:(col,row,base)=>({actual:base[col].find(x=>x._v4id===row.id)})};
 vm.createContext(c);vm.runInContext(fuente('fiadoCompensacionPropiaFaltante'),c);
 const ajuste={id:'a',metadata:{tipo:'correccion_pago_fiado'}},egreso={id:'e',nota:'Motivo [correccion:uuid]'};
 assert.equal(c.fiadoCompensacionPropiaFaltante({kind:'ajuste_fiado',coleccion:'ajustesFiado'},ajuste),true);
 assert.equal(c.fiadoCompensacionPropiaFaltante({kind:'egreso',coleccion:'egresos'},egreso),true);
 assert.equal(c.fiadoCompensacionPropiaFaltante({kind:'egreso',coleccion:'egresos'},{id:'normal',nota:'Pago proveedor'}),false);
 c.db.ajustesFiado.push({_v4id:'a'});c.db.egresos.push({_v4id:'e'});
 assert.equal(c.fiadoCompensacionPropiaFaltante({kind:'ajuste_fiado',coleccion:'ajustesFiado'},ajuste),false);
 assert.equal(c.fiadoCompensacionPropiaFaltante({kind:'egreso',coleccion:'egresos'},egreso),false);
});
