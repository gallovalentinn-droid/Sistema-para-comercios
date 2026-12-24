const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');

const html=fs.readFileSync(path.join(__dirname,'../beta/index.html'),'utf8');
function bloque(desde,hasta){
  const inicio=html.indexOf('function '+desde+'(');
  const fin=html.indexOf('function '+hasta+'(',inicio+1);
  assert.ok(inicio>=0&&fin>inicio,[desde,hasta].join(' → '));
  return html.slice(inicio,fin);
}
const ctx=vm.createContext({});
vm.runInContext([
  bloque('normalizarBusqueda','productoCoincideFiltro'),
  bloque('rev96ProveedorMemoria','rev70ClaveProveedor'),
  bloque('claveComprobanteCompra','recordarCompraFactura'),
].join('\n'),ctx);
const {claveComprobanteCompra:clave,compraFacturaRegistrada:repetida}=ctx;
const proveedor='Limón Autoservicio Mayorista';
const compra={tipo:'ingreso',id:'mov1',motivo:'Compra a proveedor — '+proveedor+' · Comprobante 0002-00012431'};
const cuit={estado:'valido',cuit:'30712345671'};

test('se detectan las siete formas de releer un comprobante histórico',()=>{
  for(const [nombre,numero] of [
    [proveedor,'0002-00012431'],
    ['LIMON AUTOSERVICIO MAYORISTA','0002-00012431'],
    ['Limón Autoservicio  Mayorista','0002 - 00012431'],
    [proveedor+' S.A.','0002-00012431'],
    [proveedor,'2-12431'],
    [proveedor,'A 0002-00012431'],
    ['Limón Mayorista','0002-00012431'],
  ])assert.equal(repetida(clave(nombre,numero),[compra]),true,nombre+' / '+numero);
});

test('dos comprobantes distintos pueden compartir emisor, número parcial o página',()=>{
  assert.equal(repetida(clave(proveedor,'3-12431'),[compra]),false);
  assert.equal(repetida(clave(proveedor,'2-12432'),[compra]),false);
  const a={...compra,compraFactura:clave(proveedor,'A 2-12431',1)};
  assert.equal(repetida(clave(proveedor,'B 2-12431',1),[a]),false);
  assert.equal(repetida(clave(proveedor,'A 2-12431',2),[a]),false);
  assert.equal(repetida(clave('Mayorista de otro nombre','2-12431'),[compra]),false);
});

test('la identidad del movimiento prioriza el CUIT válido y conserva el respaldo sin CUIT',()=>{
  const nueva={tipo:'ingreso',motivo:'texto editable',compraFactura:clave(proveedor,'A 2-12431',null,cuit)};
  assert.equal(repetida(clave('Nombre leído de otra forma','A 0002-00012431',null,cuit),[nueva]),true);
  assert.equal(repetida(clave(proveedor,'A 0002-00012431',null,{estado:'valido',cuit:'30693450299'}),[nueva]),false);
  assert.equal(repetida(clave(proveedor,'A 2-12431',null,{estado:'valido',cuit:'30712345670'}),[nueva]),true);
});

test('el contrato V4 transmite y proyecta la identidad estructurada del comprobante',()=>{
  Object.assign(ctx,{
    f3Activo:()=>true,prod:()=>({_v4id:'producto'}),f3AsegurarV4Id:()=>{},
    f5SesionDesdeObjeto:()=>({rootSessionId:'turno',sessionSegmentId:'segmento',deviceId:'dispositivo'}),
    f3NuevaOperacion:(_nombre,payload)=>payload,
    f32LocalParaRemoto:()=>({actual:null,id:'reconstruido'}),
    f32ResolverIdLocal:()=>'producto',f32bTipoMovimientoLegacy:tipo=>tipo,
  });
  vm.runInContext(bloque('f3OperacionMovimiento','f3OperacionCierre')+'\n'+bloque('f32bMapMovimiento','f32bProductoLocalPorV4'),ctx);
  const registrado=clave(proveedor,'A 0002-00012431',1,cuit);
  const movimiento=ctx.f3OperacionMovimiento({...compra,prodId:'p',cant:2,compraFactura:registrado});
  const desdeProyeccion=ctx.f32bMapMovimiento({...movimiento,motivo:'Texto actualizado'},{});
  assert.equal(repetida(clave('Otra lectura del nombre','a 2-12431',1,cuit),[desdeProyeccion]),true);
  assert.equal(repetida(clave('Otra lectura del nombre','a 2-12431',2,cuit),[desdeProyeccion]),false);
  assert.equal(ctx.compraFacturaDesdeOrigen('legacy_mov'),null);
  assert.equal(ctx.compraFacturaDesdeOrigen('factura_compra/v1:{'),null);
});

test('el aviso de actualización reconoce al candidato desde REV111, REV112, REV113, REV117 y REV118',()=>{
  vm.runInContext(bloque('f62RevisionNueva','f62PuedeActualizar'),ctx);
  const sw=fs.readFileSync(path.join(__dirname,'../beta/sw.js'),'utf8');
  assert.equal(ctx.f62RevisionNueva(sw,111),132);
  assert.equal(ctx.f62RevisionNueva(sw,112),132);
  assert.equal(ctx.f62RevisionNueva(sw,113),132);
  assert.equal(ctx.f62RevisionNueva(sw,117),132);
  assert.equal(ctx.f62RevisionNueva(sw,118),132);
});

test('la proyección conserva la identidad canónica sin volver a quitar palabras',()=>{
  for(const [nombre,numero] of [
    ['Distribuidora SA S.A.','2-32'],
    ['Mayorista de prueba','A 00 02-00 012431'],
    ['Mayorista de prueba','Interno-202612084567'],
  ]){
    const antes=clave(nombre,numero);
    const despues=ctx.compraFacturaDesdeOrigen(ctx.origenCompraFactura(antes));
    assert.deepEqual(despues,antes);
    assert.equal(repetida(clave(nombre,numero),[{tipo:'ingreso',compraFactura:despues}]),true);
  }
});
