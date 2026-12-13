// Memoria guardada por nombre cuando ahora la factura trae un CUIT válido. Datos ficticios.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const html=fs.readFileSync(path.resolve(__dirname,'../beta/index.html'),'utf8');
const entre=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b));
function contexto(){
  const c=vm.createContext({console,setTimeout,clearTimeout,numFactura:Number,detectarBulto:()=>1,localStorage:{getItem:()=>null},
    normalizarBusqueda:s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim()});
  vm.runInContext(entre('/* REV70_EMPAREJADOR_START */','/* REV70_MEMORIA_END */'),c);return c;
}
const CUIT={estado:'valido',cuit:'27129059295'},OTRO={estado:'valido',cuit:'27958869709'};
const doc=(producto,codigo='1045',extra={})=>({proveedor:'Distribuidora Ficticia',proveedorCuit:CUIT,items:[{producto,codigo,cantidad:2,precioUnit:14000,unidadesPorBulto:1,subtotal:28000,revisionImporte:{status:'ok'},...extra}]});
const palito={id:'palito',nombre:'Palito bombón helado',unidad:'unidad'},yerba={id:'yerba',nombre:'Yerba suave',unidad:'unidad'};
const catalogo=[palito,yerba];
function preparar(guardados,factura,{productos=catalogo,opciones}={}){
  const c=contexto(),mem=c.rev70MemoriaVacia();
  for(const g of guardados)c.rev70Recordar(mem,{proveedor:'Distribuidora Ficticia',upb:1,...g});
  const antes=JSON.stringify(mem),r=c.rev70PrepararFilas(factura,productos,mem,opciones)[0];
  assert.equal(JSON.stringify(mem),antes,'leer la memoria no la modifica');
  return {c,mem,r,ids:[...r.candidatos].map(k=>k.id)};
}
const GUARDADO={texto:'PALITO BOMBON X30',codigo:'1045',ref:'palito',upb:30,modoStock:'manual'};

test('recupera por código la asociación guardada por nombre aunque el texto cambie, sin heredar el bulto',()=>{
  const {c,r}=preparar([GUARDADO],doc('PALITO BOMBON HELADO CAJA'));
  assert.equal(r.prodId,'palito');assert.equal(r.origen,'memoria');assert.equal(r.via,'nombre-anterior');
  assert.equal(r.porBulto,1);
  assert.equal(c.rev84EstadoRevision(r).stock,true,'la cantidad por bulto se vuelve a confirmar');
});
test('código y texto coincidentes recuperan el producto sin pedir nada si se contaba de a una unidad',()=>{
  const {c,r}=preparar([{texto:'PALITO BOMBON',codigo:'1045',ref:'palito'}],doc('PALITO BOMBON'));
  assert.equal(r.prodId,'palito');assert.equal(r.via,'nombre-anterior');assert.equal(c.rev84EstadoRevision(r).pending,false);
});
test('al confirmar se guarda bajo el CUIT, gana desde entonces y lo anterior queda igual',()=>{
  const {c,mem,r}=preparar([GUARDADO],doc('PALITO BOMBON HELADO CAJA'));
  const viejas=JSON.stringify(Object.entries(mem.filas));
  c.rev84ElegirStock(r,30);c.rev70RecordarRevision(mem,[r],c.rev96ProveedorMemoria(doc('x')));
  assert.equal(JSON.stringify(Object.entries(mem.filas).filter(([k])=>!k.startsWith('cuit '))),viejas);
  const otra=c.rev70PrepararFilas({...doc('PALITO BOMBON HELADO CAJA'),proveedor:'Nombre mal leído'},catalogo,mem)[0];
  assert.equal(otra.via,'codigo');assert.equal(otra.prodId,'palito');
});
test('la asociación por CUIT tiene prioridad sobre la anterior por nombre',()=>{
  const c=contexto(),mem=c.rev70MemoriaVacia();
  c.rev70Recordar(mem,{proveedor:'Distribuidora Ficticia',texto:'ARTICULO 1',codigo:'1045',ref:'yerba'});
  c.rev70Recordar(mem,{proveedor:'CUIT '+CUIT.cuit,texto:'ARTICULO 1',codigo:'1045',ref:'palito'});
  const r=c.rev70PrepararFilas(doc('ARTICULO 1'),catalogo,mem)[0];
  assert.equal(r.prodId,'palito');assert.equal(r.via,'codigo');
});
test('un nombre parecido no es el mismo proveedor',()=>{
  const {r}=preparar([GUARDADO],{...doc('ARTICULO ILEGIBLE'),proveedor:'Distribuidora Ficticia Norte'});
  assert.equal(r.prodId,'');assert.equal(r.origen,'');assert.equal(r.memoriaPorConfirmar,'');
});
test('código y texto que apuntan a productos distintos piden confirmación',()=>{
  const {c,r,ids}=preparar([{codigo:'1045',ref:'palito'},{texto:'ARTICULO VARIOS',ref:'yerba'}],doc('ARTICULO VARIOS'));
  assert.equal(r.prodId,'');assert.equal(r.memoriaPorConfirmar,'codigo-texto');
  assert.deepEqual([...ids].slice(0,2),['palito','yerba']);assert.equal(c.rev84EstadoRevision(r).pending,true);
});
test('mismo código con una descripción ajena pide confirmación',()=>{
  const {r,ids}=preparar([GUARDADO],doc('LAVANDINA CONCENTRADA'));
  assert.equal(r.prodId,'');assert.equal(r.memoriaPorConfirmar,'descripcion');assert.equal(ids[0],'palito');
});
test('mismo texto con un código que antes era otro pide confirmación',()=>{
  const {r}=preparar([{texto:'PALITO BOMBON',codigo:'1045',ref:'palito'}],doc('PALITO BOMBON','2050'));
  assert.equal(r.prodId,'');assert.equal(r.memoriaPorConfirmar,'codigo-distinto');
});
test('si solo coincide el texto y otro proveedor lo usa para otro producto, pide confirmación',()=>{
  const {r}=preparar([{texto:'ARTICULO VARIOS',ref:'palito'},{proveedor:'Otro Proveedor',texto:'ARTICULO VARIOS',ref:'yerba'}],doc('ARTICULO VARIOS',''));
  assert.equal(r.prodId,'');assert.equal(r.memoriaPorConfirmar,'otro-proveedor');
});
test('si las compras muestran el mismo nombre con otro CUIT, pide confirmación y no elige',()=>{
  const {r,ids}=preparar([GUARDADO],doc('PALITO BOMBON X30'),{opciones:{nombreAmbiguo:true}});
  assert.equal(r.prodId,'');assert.equal(r.memoriaPorConfirmar,'proveedor');assert.equal(ids[0],'palito');
});
test('las medidas contradictorias siguen descartando el recuerdo',()=>{
  const gaseosa={id:'gas',nombre:'Gaseosa Cola 500 ml',unidad:'unidad'};
  const {r}=preparar([{texto:'GASEOSA COLA',codigo:'1045',ref:'gas'}],doc('GASEOSA COLA 1500 ML'),{productos:[gaseosa]});
  assert.equal(r.prodId,'');assert.equal(r.memoriaPorConfirmar,'presentacion');assert.equal(r.candidatos[0].otroTamano,true);
});
test('una opción recordada de otro tamaño se ofrece avisando que es otra presentación',()=>{
  const gaseosa={id:'gas',nombre:'Gaseosa Cola 500 ml',unidad:'unidad'};
  const {r}=preparar([{texto:'GASEOSA COLA',codigo:'1045',ref:'gas'}],doc('GASEOSA COLA 1500 ML'),{productos:[gaseosa],opciones:{nombreAmbiguo:true}});
  assert.equal(r.prodId,'');assert.equal(r.candidatos[0].id,'gas');assert.equal(r.candidatos[0].otroTamano,true);
});
test('una forma de contar anterior distinta de la automática vuelve a preguntar',()=>{
  const {c,r}=preparar([{texto:'PALITO BOMBON X 6 UNI',codigo:'1045',ref:'palito',upb:1,modoStock:'pack',packDetectado:6}],doc('PALITO BOMBON X 6 UNI','1045',{unidadesPorBulto:6,packDetectado:6}));
  assert.equal(r.prodId,'palito');
  c.rev86PrepararPresentacion(r,palito);
  assert.equal(c.rev84EstadoRevision(r).stock,true,'antes se cargaba el pack completo: no pasa solo a 6 unidades');
});
test('sin CUIT válido el código guardado por nombre decide si la descripción es compatible',()=>{
  const {r}=preparar([GUARDADO],{...doc('PALITO BOMBON HELADO'),proveedorCuit:null});
  assert.equal(r.via,'codigo');assert.equal(r.prodId,'palito');assert.equal(r.porBulto,1);
  const {r:ajeno,ids}=preparar([GUARDADO],{...doc('OTRO TEXTO'),proveedorCuit:null});
  assert.equal(ajeno.prodId,'');assert.equal(ajeno.memoriaPorConfirmar,'descripcion');assert.deepEqual(ids,['palito']);
});
test('el historial de compras dice con qué CUIT figuró un nombre',()=>{
  const c=contexto();
  vm.runInContext(entre('function claveComprobanteCompra(','function origenCompraFactura('),c);
  const mov=(nombre,cuit)=>({tipo:'ingreso',compraFactura:c.claveComprobanteCompra(nombre,'0001-00000001',null,cuit)});
  const movs=[mov('Distribuidora Ficticia S.A.',CUIT),mov('Distribuidora Ficticia Norte',OTRO),mov('Distribuidora Ficticia',null),{tipo:'venta'}];
  const ambiguo=movimientos=>c.proveedorConOtroCuitEnCompras({proveedor:'DISTRIBUIDORA FICTICIA',proveedorCuit:CUIT},movimientos);
  assert.equal(ambiguo(movs),false);
  assert.equal(ambiguo([...movs,mov('Distribuidora Ficticia SRL',OTRO)]),true);
  assert.equal(ambiguo(null),false);
});
