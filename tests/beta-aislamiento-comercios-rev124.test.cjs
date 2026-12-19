'use strict';
// REV124: un proceso empezado con un comercio no puede leer, mostrar ni guardar con otro abierto.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'../beta/index.html'),'utf8').replace(/\r\n/g,'\n');
const {bloque}=require('./contexto-datos.cjs');
function fuente(nombre){
  const m=new RegExp(`^([ \\t]*)(?:async )?function ${nombre}\\(.*$`,'m').exec(html);assert.ok(m,nombre);
  const linea=m[0];if(linea.split('{').length===linea.split('}').length&&/\}\s*$/.test(linea))return linea;
  return html.slice(m.index,html.indexOf('\n'+m[1]+'}',m.index)+m[1].length+2);
}
const tick=()=>new Promise(r=>setImmediate(r));
const cerrado=e=>e.code==='F3_CONTEXTO_CERRADO';
const contexto=(extra={})=>vm.createContext({sesion:{user:{id:'a'}},f3Estado:{comercioId:'ca'},console:{error(){},warn(){}},...extra});

// Todo lo que sincroniza, baja, sube o escribe en la base local.
const PROTEGIDAS=['f5ValidarCoberturaServidor','f5RefrescarProyeccion','f3LeerEstadoLocal','f3GuardarEstadoLocal','f3DescubrirContextoV4','f3RegistrarDispositivoRemoto','f3AsegurarSesionRemota',
  'f5ActualizarConfigRemota','f3DependenciasDetalle','f3HayMaestroPendientePara','f3ReactivarDependenciasPorMaestro','f3GuardarMaestroCanonico','f3EnviarOperacion','f3ActualizarOutbox','f3LeerOutbox',
  'f3LimpiarConfirmados','f3ProcesarUna','f3ProcesarOutbox','f3PrepararMaestrosShadow','f3Inicializar','f3ReintentarDeadLetters','leerLocalIdb','reemplazarIdbDesdeDb','persistirMetaIdb','persistirCambiosIdb',
  'confirmarOutboxHasta','guardarBackupLocalIdb','leerLocalF1','adoptarOrigenAnonParaSesion','obtenerNube','obtenerRevisionNube','guardarAtomico','cargar','revisarCambiosNube',
  'f32PersistirDatoEntrante','f32PersistirConfigEntranteSinCursor','f32PersistirFinalizacion','f32LeerOutbox','f32LeerOutboxEstable','f32FetchPagina','f32FetchComboItems','f32GuardarFilaDiferida',
  'f32ProcesarFilaRemota','f32PullSpec','f32GuardarConfigDiferida','f32ProcesarConfigRemota','f32PullConfig','f32DrenarDiferidos','f32PullMaestrosV4','f32bFetchPagina','f32bFetchVentaExtras',
  'f32bFetchCierreExtras','f32bAvanzarOmitida','f32bGuardarAnulacionDiferida','f32bGuardarCierreAjusteDiferido','f32bProcesarFila','f32bDrenarDiferidos','f32bPullSpec','f32PullOperacionesV4',
  'f32bHayMasMaestrosRemotos','f32bDrenarMaestrosAntesOperaciones','f32bDrenarOperacionesCompleto','f32RecuperarCursoresSiFaltanDatos','f32PullV4','f33ReactivarPausadasLicencia','f33ReactivarCierresListos',
  'f33ReintentarTodo','f33ReintentarOperacion','f33DescartarOperacion','f33CerrarConExcepcion','f34Marcar','f34CompararOperacion','f5EmitirOReutilizarLease','fiadoPrepararCorreccion',
  'fiadoAplicarCorreccionServidor','f5GuardarNombreComercioRemoto','obtenerBackupAuto','f52ConsultarTraspasoCaja','subirFotoProducto','rev84RevisarRespuesta','leerFacturaFoto','f43LoadLocalOnly',
  'recuperarGuardadoLocal','f5Inicializar','f6EntrarAplicacion','f6ResolverEntrada','f42PrepararF3ParaPull'];
test('cada espera de los procesos de datos vuelve a comprobar el contexto',()=>{
  for(const n of PROTEGIDAS){
    const f=fuente(n).replace(/\/\/.*$/gm,'');
    assert.match(f,/const vig=f3Guardia\((?:false)?\)/,n+' fija el contexto al empezar');
    const sueltas=f.match(/(?<!vig\()\bawait\b[^;]{0,60}/g)||[];assert.deepEqual(sueltas,[],n+' tiene una espera sin control');
    assert.ok(f.indexOf('f3Guardia(')<f.indexOf('await '),n+' lo fija antes de la primera espera');
  }
});
test('solo f3AbrirSesion y la renovación del token asignan una sesión',()=>{
  const permitidas=[fuente('f3AbrirSesion')];
  const asignaciones=[...html.matchAll(/(?<![\w.$]|const |let )sesion=(?!=|null\b)[^;]+;/g)].map(m=>m[0]).filter(x=>!permitidas.some(p=>p.includes(x)));
  assert.deepEqual(asignaciones,['sesion=nuevaSesion;']);
});

test('una respuesta tardía se descarta si cambió el usuario, el comercio o la sesión',async()=>{
  for(const cambio of ["sesion={user:{id:'b'}}","f3Estado.comercioId='cb'","f3Estado={comercioId:'ca'};f3EpocaDatos++","sesion=null"]){
    const c=contexto(),vig=c.f3Guardia();assert.equal(vig(7),7);vm.runInContext(cambio,c);
    assert.throws(()=>vig(7),cerrado,cambio);assert.equal(vig.vigente(),false);
  }
  const c=contexto(),vig=c.f3Guardia(false);c.f3Estado.comercioId='otro';assert.equal(vig(1),1,'mientras se elige el comercio solo importa la sesión');
  vm.runInContext('f3EpocaDatos++',c);assert.equal(vig.mismaSesion(),false,'el mismo usuario que reingresa es otra sesión');
});

test('una fila de otro comercio no se aplica aunque esté guardada como diferida',()=>{
  const c=contexto();assert.equal(c.f32FilaAjena({comercio_id:'cb'}),true);assert.equal(c.f32FilaAjena({comercio_id:'ca'}),false);assert.equal(c.f32FilaAjena({}),false);
  assert.throws(()=>c.f32ExigirFilaPropia({comercio_id:'cb'}),cerrado);c.f32ExigirFilaPropia({comercio_id:'ca'});
});

function base(){
  const c=contexto({setTimeout,clearTimeout,faltaGuardadoCompleto:false,guardadosSinConfirmar:new Set(),guardadosEnEspera:new Set(),descargasIdbPendientes:0,persistenciasIdbPendientes:0,colaPersistenciaIdb:Promise.resolve(),falloGuardadoLocal:false,errores:0,marcarPersistenciaOk(){},marcarPersistenciaError(){c.errores++;}});
  vm.runInContext(['hayGuardadoSinConfirmar','encolarPersistenciaIdb','esperarPersistenciaLocal','confirmarGuardadoLocal'].map(fuente).join('\n'),c);return c;
}
test('un guardado en espera no se escribe en la base del usuario siguiente',async()=>{
  const c=base(),escrito=[];let seguir;
  const uno=c.encolarPersistenciaIdb(()=>new Promise(r=>{seguir=r;})).then(()=>escrito.push('uno'));
  const dos=c.encolarPersistenciaIdb(async()=>{escrito.push('en la base de '+c.sesion.user.id);});
  await tick();c.sesion={user:{id:'b'}};seguir();await uno;await assert.rejects(dos,cerrado);
  assert.deepEqual(escrito,['uno']);assert.equal(c.errores,0,'no se informa como falla del dispositivo');assert.equal(c.persistenciasIdbPendientes,0);
  assert.equal(await c.encolarPersistenciaIdb(async()=>'b guarda'),'b guarda','el usuario siguiente sigue guardando');
});
test('cerrar sesión espera los guardados del comercio antes de cambiar',async()=>{
  const c=base(),orden=[];c.f3CerrarContextoDatos=()=>{orden.push('cierra');c.sesion=null;};
  vm.runInContext(fuente('f3CerrarSesionDatos')+'\n'+fuente('f3AbrirSesion'),c);c.f61LimpiarAvisoSesion=()=>{};
  let seguir;c.encolarPersistenciaIdb(()=>new Promise(r=>{seguir=r;})).then(()=>{orden.push('guardó 1');return c.encolarPersistenciaIdb(async()=>orden.push('guardó 2'));});
  const fin=c.f3AbrirSesion({user:{id:'b'}});await tick();assert.deepEqual(orden,[]);seguir();await fin;
  assert.deepEqual(orden,['guardó 1','guardó 2','cierra']);assert.equal(c.sesion.user.id,'b');
  orden.length=0;await c.f3AbrirSesion({user:{id:'b'},access_token:'nuevo'});assert.deepEqual(orden,[],'renovar la misma sesión no cierra nada');
  c.sesion=null;await c.f3AbrirSesion({user:{id:'c'}});assert.deepEqual(orden,['cierra'],'tras un ingreso fallido también empieza limpio');
});
// r2: la salida voluntaria exige que todo haya quedado guardado; la obligada lo intenta y cierra igual.
function salida({falla=false,recupera=()=>true}={}){
  const c=base(),hecho=[];c.f3CerrarContextoDatos=()=>{hecho.push('cierra');c.sesion=null;vm.runInContext('f3EpocaDatos++',c);};
  c.falloGuardadoLocal=falla;c.recuperarGuardadoLocal=async()=>{hecho.push('reintenta');if(!recupera())throw new Error('lleno');c.falloGuardadoLocal=false;};
  Object.assign(c,{f61SesionCerrada:false,f61CerrarAuthLocal:async()=>{hecho.push('auth');return {};},f3PantallaSalida(){},f3SalidaSinGuardar:()=>{hecho.push('ofrece reintentar');return false;},
    f61LimpiarAvisoSesion(){},mostrarLogin:()=>hecho.push('ingreso'),f3RecargarTrasSalir:()=>hecho.push('recarga'),aviso(){}});
  vm.runInContext('let f3SalidaEnCurso=false;\n'+fuente('f3CerrarSesionDatos')+'\n'+fuente('cerrarSesion'),c);return {c,hecho};
}
test('un guardado fallido detiene la salida voluntaria y no la obligada',async()=>{
  let x=salida();assert.equal(await x.c.cerrarSesion(),true);assert.deepEqual(x.hecho,['auth','cierra','ingreso','recarga']);
  x=salida({falla:true});assert.equal(await x.c.cerrarSesion(),true);assert.deepEqual(x.hecho,['reintenta','auth','cierra','ingreso','recarga'],'si el reintento guarda, sale');
  x=salida({falla:true,recupera:()=>false});assert.equal(await x.c.cerrarSesion({type:'click'}),false);assert.deepEqual(x.hecho,['reintenta','ofrece reintentar']);assert.equal(x.c.sesion.user.id,'a');
  assert.equal(await x.c.cerrarSesion({perder:true}),false,'perder los cambios exige una sesión anulada');
  x=salida({falla:true,recupera:()=>false});x.c.f61SesionCerrada=true;assert.equal(await x.c.cerrarSesion({perder:true}),true);
  x=salida({falla:true,recupera:()=>false});assert.equal(await x.c.f3CerrarSesionDatos(),false,'informa que no quedó guardado');assert.deepEqual(x.hecho,['reintenta','cierra']);
});
test('un guardado que no termina no deja la salida esperando para siempre',async()=>{
  const {c}=salida();c.encolarPersistenciaIdb(()=>new Promise(()=>{}));assert.equal(await c.confirmarGuardadoLocal(30),false);
});
test('una descarga larga no impide cerrar la sesión, un cambio propio sí la detiene',async()=>{
  const c=base();let baja=true,n=0;const bajar=(async()=>{while(baja){n++;await c.encolarPersistenciaIdb(tick,{descarga:true});}})();
  let seguir,listo=false;c.encolarPersistenciaIdb(()=>new Promise(r=>{seguir=r;}));const fin=c.confirmarGuardadoLocal(5000).then(r=>{listo=true;return r;});
  for(let i=0;i<20;i++)await tick();assert.equal(listo,false,'espera lo propio');seguir();assert.equal(await fin,true,'sin esperar a que termine la descarga');
  const antes=n;for(let i=0;i<500;i++)await tick();assert.ok(n>antes);baja=false;await bajar;assert.equal(c.descargasIdbPendientes,0);assert.equal(c.persistenciasIdbPendientes,0);
});
test('los guardados fallidos se anotan salvo la compra que se deshace',async()=>{
  const c=base();let falla=true;const intento=async()=>{if(falla)throw new Error('lleno');return true;};
  Object.assign(c,{db:{},reemplazarIdbDesdeDb:intento,persistirCambiosIdb:intento,persistirMetaIdb:async()=>true});vm.runInContext(fuente('guardarLocal'),c);
  const uno={hayCambios:true},compra={hayCambios:true,esCompraFactura:true};
  await assert.rejects(c.guardarLocal(uno));await assert.rejects(c.guardarLocal(compra));assert.deepEqual([...c.guardadosSinConfirmar],[uno]);
  await assert.rejects(c.guardarLocal(null,{full:true}));assert.equal(c.faltaGuardadoCompleto,true);c.falloGuardadoLocal=false;assert.equal(c.hayGuardadoSinConfirmar(),true,'un guardado posterior correcto no lo oculta');
  falla=false;await c.guardarLocal(uno);await c.guardarLocal(null,{full:true});assert.equal(c.hayGuardadoSinConfirmar(),false);
  falla=true;assert.equal(await c.guardarLocal(uno),true,'lo ya guardado no se escribe otra vez');
});
// r3: una operación no puede quedar en la cola, ni salir, antes que las anteriores que esperan recuperarse.
function baseEscritura(){
  const c=base(),tablas={productos:new Map(),movs:new Map(),outbox:new Map(),meta:new Map()},clave={productos:'id',movs:'id',outbox:'operationId',meta:'key'};let falla=false;
  Object.assign(c,{db:{productos:[],movs:[]},sb:{},pendienteSubir:false,SYNC_COLECCIONES:['productos','movs'],F1_META_STORE:'meta',F1_OUTBOX_STORE:'outbox',F1_SCHEMA_VERSION:1,F1_PAYLOAD_VERSION:1,
    clonarLocal:x=>JSON.parse(JSON.stringify(x)),estadoMetaIdb:()=>({}),f3PersistirEstadoEnTx(){},compraFacturaRegistrada:()=>false,persistirMetaIdb:async()=>true,cerrarIdb(){},reemplazarIdbDesdeDb:async()=>true,
    idbReq:async x=>x,idbTx:async tx=>{tx.hacer.forEach(h=>h());},
    abrirIdb:async()=>({transaction(){if(falla)throw new Error('lleno');const tx={hacer:[],objectStore:n=>({put:v=>tx.hacer.push(()=>tablas[n].set(v[clave[n]],v)),delete:id=>tx.hacer.push(()=>tablas[n].delete(id)),clear:()=>tx.hacer.push(()=>tablas[n].clear()),getAll:()=>[...tablas[n].values()],getAllKeys:()=>[...tablas[n].keys()]})};return tx;}})});
  vm.runInContext(['persistirCambiosIdb','operacionesDeCambios','recuperarGuardadoLocal','guardarLocal'].map(fuente).join('\n'),c);
  let seq=0;const cambio=(puts,deletes=[],extra={})=>{seq++;return {hayCambios:true,operationId:'v3-'+seq,localSeq:seq,puts:puts.map(valor=>({coleccion:'productos',valor:{...valor}})),deletes:deletes.map(id=>({coleccion:'productos',id})),v4Operations:[{operationId:'v4-'+seq,schemaVersion:4,localSeq:seq}],...extra};};
  return {c,cambio,fallar:x=>{falla=x;},fila:id=>tablas.productos.get(id),seqs:()=>[...tablas.outbox.values()].filter(o=>o.schemaVersion===4).map(o=>o.localSeq),outbox:tablas.outbox};
}
test('lo que falló se escribe junto con el guardado siguiente, nunca detrás',async()=>{
  const x=baseEscritura(),p={id:'p',precio:80};x.c.db.productos=[p];await x.c.guardarLocal(x.cambio([p]));
  x.fallar(true);for(const n of [100,110]){p.precio=n;await assert.rejects(x.c.guardarLocal(x.cambio([p])));}
  assert.deepEqual(x.seqs(),[1]);x.fallar(false);p.precio=250;await x.c.guardarLocal(x.cambio([p]));
  assert.deepEqual(x.seqs(),[1,2,3,4],'sin huecos en el mismo instante en que entra la última');assert.equal(x.fila('p').precio,250);assert.equal(x.c.guardadosSinConfirmar.size,0);assert.equal(x.c.pendienteSubir,true);
  // También si lo siguiente es reescribir la base completa, y sin devolver a pendiente lo ya confirmado.
  x.fallar(true);p.precio=300;const tarde=x.cambio([p]);await assert.rejects(x.c.guardarLocal(tarde));x.fallar(false);await x.c.guardarLocal(null,{full:true});assert.deepEqual(x.seqs(),[1,2,3,4,5]);
  x.outbox.get('v4-5').estado='confirmado_v4';x.c.guardadosSinConfirmar.add(tarde);await x.c.recuperarGuardadoLocal();assert.equal(x.outbox.get('v4-5').estado,'confirmado_v4');
});
test('si lo anterior sigue sin poder guardarse, lo nuevo tampoco entra solo',async()=>{
  const x=baseEscritura(),p={id:'p',precio:100};x.c.db.productos=[p];x.fallar(true);await assert.rejects(x.c.guardarLocal(x.cambio([p])));await assert.rejects(x.c.guardarLocal(x.cambio([p])));
  assert.deepEqual(x.seqs(),[]);assert.equal(x.c.guardadosSinConfirmar.size,2);x.fallar(false);await x.c.recuperarGuardadoLocal();assert.deepEqual(x.seqs(),[1,2]);
});
test('al recuperar una edición de algo ya eliminado no se lo vuelve a guardar',async()=>{
  const x=baseEscritura(),p={id:'p',precio:100};x.c.db.productos=[p];x.fallar(true);await assert.rejects(x.c.guardarLocal(x.cambio([p])));
  x.fallar(false);x.c.db.productos=[];await x.c.guardarLocal(x.cambio([],['p']));assert.equal(x.fila('p'),undefined);assert.deepEqual(x.seqs(),[1,2]);
});
test('la recuperación no adelanta datos de un guardado que todavía espera su turno',async()=>{
  const x=baseEscritura(),p={id:'p',precio:100,costo:50};x.c.db.productos=[p];x.fallar(true);await assert.rejects(x.c.guardarLocal(x.cambio([p])));x.fallar(false);
  const recupera=x.c.recuperarGuardadoLocal();p.costo=999;const compra=x.c.guardarLocal(x.cambio([p],[],{esCompraFactura:true}));recupera.then(()=>x.fallar(true));await recupera;await assert.rejects(compra);
  assert.equal(x.fila('p').costo,50,'el costo de la compra que falló no queda escrito');assert.deepEqual(x.seqs(),[1]);
});
test('la edición y el borrado de un mismo registro salen en orden aunque la cola los entregue al revés',async()=>{
  for(const espera of [false,true]){
    const op=(operationType,localSeq,extra={})=>({operationType,localSeq,schemaVersion:4,estado:'pendiente_v4',comercioId:'ca',entityId:'p',streamKey:'maestro:'+operationType+':p',operationId:operationType,...extra}),enviadas=[];
    const cola=[op('maestro_producto_delete_v4',3),op('maestro_producto_upsert_v4',2,espera?{nextAttemptAt:new Date(Date.now()+60000).toISOString()}:{}),op('maestro_cliente_upsert_v4',4,{entityId:'c',streamKey:'otro'}),op('registrar_venta_v4',5,{entityId:undefined,streamKey:'caja:1'})];
    const c=contexto({document:{hidden:false},enLinea:true,f61SesionCerrada:false,f3Procesando:false,f3DrainPendiente:false,f3DrainPendienteAllowHidden:false,f3Activo:()=>true,f3SyncPausa:()=>false,f3SyncScope:()=>'x',esperarPersistenciaLocal:async()=>true,
      f3LeerOutbox:async()=>cola,f3LimpiarConfirmados:async()=>true,f3ProcesarUna:async o=>{enviadas.push(o.operationType);return true;},queueMicrotask});
    vm.runInContext(fuente('f3ProcesarOutbox'),c);await c.f3ProcesarOutbox();
    assert.deepEqual(enviadas,[...(espera?[]:['maestro_producto_upsert_v4','maestro_producto_delete_v4']),'maestro_cliente_upsert_v4','registrar_venta_v4'],espera?'el borrado espera a la edición; lo demás sigue':'');
  }
});
test('una base que termina de abrirse tarde no queda como la actual',async()=>{
  const pedidos=[],c=contexto({tieneIndexedDB:true,f1Idb:null,f1IdbNombre:'',F1_IDB_VERSION:1,indexedDB:{open:n=>{const r={result:{nombre:n,cerrada:false,close(){this.cerrada=true;}}};pedidos.push(r);return r;}}});
  vm.runInContext("const nombreIdb=()=>'db-'+(sesion?sesion.user.id:'anon');\n"+fuente('cerrarIdb')+'\n'+fuente('abrirIdb'),c);
  const a=c.abrirIdb();c.sesion={user:{id:'b'}};const b=c.abrirIdb();
  pedidos[1].onsuccess();assert.equal((await b).nombre,'db-b');pedidos[0].onsuccess();await assert.rejects(a,cerrado);
  assert.equal(pedidos[0].result.cerrada,true);assert.equal((await c.abrirIdb()).nombre,'db-b');assert.equal(pedidos.length,2);
  c.f1Idb=null;const x=c.abrirIdb(),y=c.abrirIdb();pedidos[2].onsuccess();pedidos[3].onsuccess();assert.equal(await x,await y,'dos aperturas juntas comparten una base');
});

test('cerrar el contexto no deja nada del comercio anterior en memoria',()=>{
  const llamadas=[],c=vm.createContext({falloGuardadoLocal:true,faltaGuardadoCompleto:true,avisoFalloGuardadoMostrado:true,guardadosSinConfirmar:new Set([{}]),guardadosEnEspera:new Set([{}]),sesion:{user:{id:'a'}},db:{productos:[1]},f3Estado:{comercioId:'ca',pull:{diferidos:{config:{}}}},snapshotLocal:{},ultimaNubeDb:{},revisionNube:9,cambioLocalSeq:4,pendienteSubir:true,ultimaSync:'x',
    tGuardar:1,f3Timer:2,f5AuthorityTimer:3,f3ContextoServidorVerificado:true,f3OpsPendientesEnGuardar:[1],f3DrainPendiente:true,f3DrainPendienteAllowHidden:true,f32RevisionLocalInicialScope:'a',f32RecuperacionReplay:true,
    f3Procesando:true,f32Procesando:true,f32Descargando:true,f32EsperaLecturaAgotada:true,sincronizando:true,guardando:true,f33ProcesandoLicencia:true,f5AuthorityBusy:true,f34Escaneando:true,
    ticket:[1],clienteFiado:'c',recibido:'9',pagoMixto:[1],ventaEnProceso:true,fiadoCobroPendiente:{},fiadoAvisoCobro:{},fiadoCorreccionActiva:true,cierreConteoPendienteUX:{},cierreEnProceso:true,
    stockAjustePendienteUX:{},stockAjusteAvisoUX:{},facturaIA:{},revisionFactura:[1],compraFacturaEnPersistencia:true,compraFacturaCajaAntes:{},f5GestionEmpleados:{items:[1]},
    clearTimeout:x=>llamadas.push(x),clearInterval:x=>llamadas.push(x),f32DetenerPull:()=>llamadas.push('pull'),cerrarIdb:()=>llamadas.push('idb'),VACIA:()=>({productos:[]}),f3EstadoInicial:()=>({comercioId:null}),
    window:{MiComercioF43:{olvidarContexto:()=>llamadas.push('f43')}}});
  vm.runInContext(fuente('f3CerrarContextoDatos'),c);const antes=c.f3ContextoDatos();c.f3CerrarContextoDatos();
  assert.notEqual(c.f3ContextoDatos(),antes);assert.deepEqual(llamadas,[1,2,3,'pull','f43','idb']);
  for(const n of ['sesion','snapshotLocal','ultimaNubeDb','ultimaSync','tGuardar','f3Timer','f5AuthorityTimer','fiadoCobroPendiente','fiadoAvisoCobro','cierreConteoPendienteUX','stockAjustePendienteUX','stockAjusteAvisoUX','facturaIA','compraFacturaCajaAntes'])assert.equal(c[n],null,n);
  for(const n of ['pendienteSubir','f3ContextoServidorVerificado','f3DrainPendiente','f3DrainPendienteAllowHidden','f32RecuperacionReplay','f3Procesando','f32Procesando','f32Descargando','f32EsperaLecturaAgotada','sincronizando','guardando','f33ProcesandoLicencia','f5AuthorityBusy','f34Escaneando','ventaEnProceso','fiadoCorreccionActiva','cierreEnProceso','compraFacturaEnPersistencia','falloGuardadoLocal','faltaGuardadoCompleto','avisoFalloGuardadoMostrado'])assert.equal(c[n],false,n);
  assert.equal(c.guardadosEnEspera.size,0);assert.equal(c.guardadosSinConfirmar.size,0,'quien ingresa después no recibe los guardados fallidos');
  for(const n of ['ticket','pagoMixto','revisionFactura','f3OpsPendientesEnGuardar'])assert.equal(c[n].length,0,n);
  assert.equal(c.db.productos.length+c.f5GestionEmpleados.items.length+c.revisionNube+c.cambioLocalSeq,0);assert.equal(c.f3Estado.comercioId,null);
});

test('la subida anterior a V4 no toca al comercio siguiente',async()=>{
  for(const falla of [false,true]){
    let soltar;const escrito=[],c=contexto({sb:{},enLinea:true,f61SesionCerrada:false,compraFacturaEnPersistencia:false,db:{de:'a'},revisionNube:3,cambioLocalSeq:1,pendienteSubir:true,sincronizando:false,guardando:false,ultimaNubeDb:null,snapshotLocal:null,ultimaSync:null,
      esperarPersistenciaLocal:async()=>true,pintarFoot(){},guardarAtomico:()=>new Promise((r,n)=>{soltar=()=>falla?n(new Error('revision conflict')):r(4);}),
      confirmarOutboxHasta:async()=>escrito.push('cola'),guardarLocal:async()=>escrito.push('local'),obtenerNube:async()=>({db:{de:'a'},revision:8}),migrarFormaDb:x=>x,mezclarBases:()=>({de:'mezcla'}),aviso:t=>escrito.push(t),render(){},deepCopy:x=>x,setTimeout:()=>escrito.push('reintento'),clearTimeout(){},tGuardar:null});
    vm.runInContext(fuente('subirALaNube'),c);const p=c.subirALaNube();for(let i=0;i<5;i++)await tick();
    vm.runInContext("f3EpocaDatos++;sesion={user:{id:'b'}};f3Estado={comercioId:'cb'};db={de:'b'};revisionNube=20;sincronizando=true",c);
    soltar();assert.equal(await p,false);assert.equal(c.revisionNube,20);assert.equal(c.db.de,'b');assert.deepEqual(escrito,[]);assert.equal(c.sincronizando,true,'no apaga la subida del comercio abierto');
  }
});

test('si otra pestaña ingresa con otro usuario, esta deja de sincronizar',async()=>{
  const a=html.indexOf('let f61SesionCerrada='),b=html.indexOf('let revisionNube=0;',a);let evento;
  const c=contexto({queueMicrotask,sb:{auth:{onAuthStateChange:f=>{evento=f;}}},pintarFoot(){}});vm.runInContext(html.slice(a,b)+';this.cerrada=()=>f61SesionCerrada;',c);
  evento('TOKEN_REFRESHED',{user:{id:'a'},access_token:'n'});assert.equal(c.cerrada(),false);assert.equal(c.sesion.access_token,'n');
  evento('SIGNED_IN',{user:{id:'b'}});assert.equal(c.cerrada(),true);assert.equal(c.sesion.user.id,'a','los datos en pantalla siguen siendo de su dueño');
});

assert.ok(bloque.includes('f3Guardia'));
