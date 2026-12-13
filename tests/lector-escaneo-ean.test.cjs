const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const html=fs.readFileSync(path.resolve(__dirname,'../beta/index.html'),'utf8');
function contexto(){
  const a=html.indexOf('/* REV115_ESCANEO_START */'),b=html.indexOf('/* REV115_ESCANEO_END */');
  assert.ok(a>0&&b>a,'falta el bloque de escaneo');
  const c=vm.createContext({});vm.runInContext(html.slice(a,b),c);return c;
}
const productos=[
  {id:'a',nombre:'A',ean:'0012345678905'},{id:'b',nombre:'B',ean:'12345678905'},
  {id:'c',nombre:'C',ean:'7790001000019'},{id:'d',nombre:'D',ean:' 7790001000019 '},
  {id:'e',nombre:'E',ean:'7790001000026',archivadoAt:'2026-01-01'},
  {id:'f',nombre:'F',ean:'7790001000033'},{id:'g',nombre:'G',ean:'7790001000033',archivadoAt:'2026-01-01'},
  {id:'h',nombre:'H',ean:'',codigo:'7790001000040'},{id:'i',nombre:'I',ean:'12'},
];
const buscar=t=>{const r=contexto().rev115BuscarCodigo(t,productos);return [r.tipo,...r.productos.map(p=>p.id)];};

test('el código exacto encuentra al producto por ean y conserva los ceros iniciales',()=>{
  assert.deepEqual(buscar('0012345678905'),['exacto','a']);
  assert.deepEqual(buscar('12345678905'),['exacto','b']);
  assert.deepEqual(buscar(' 0012345678905 '),['exacto','a']);
  assert.deepEqual(buscar('012345678905'),['desconocido'],'otra cantidad de ceros es otro código');
  assert.deepEqual(buscar('12'),['exacto','i'],'un código corto propio también vale si es exacto');
});
test('distingue repetido, archivado, desconocido y texto',()=>{
  assert.deepEqual(buscar('7790001000019'),['repetido','c','d']);
  assert.deepEqual(buscar('7790001000026'),['archivado','e']);
  assert.deepEqual(buscar('7790001000033'),['exacto','f'],'el archivado no compite con el activo');
  assert.deepEqual(buscar('7790001000040'),['desconocido'],'un código de proveedor no es un código de barras');
  for(const t of ['','  ','coca 225','225','vino'])assert.deepEqual(buscar(t),['texto']);
});
test('el código del producto nuevo no puede repetir uno existente, archivado o de otra fila',()=>{
  const c=contexto(),nuevo=(ean,extra={})=>({prodId:'__nuevo__',eanNuevo:ean,cantidad:1,...extra});
  const errores=filas=>{c.rev115ControlarCodigosNuevos(filas,productos);return filas.map(r=>r.eanNuevoError||'');};
  assert.deepEqual(errores([nuevo('7790001000057'),nuevo('')]),['','']);
  assert.match(errores([nuevo('0012345678905')])[0],/«A»/);
  assert.match(errores([nuevo('7790001000026')])[0],/«E».*archivado/);
  const dos=errores([nuevo('7790001000057'),nuevo('7790001000057')]);assert.ok(dos[0]&&dos[1]);
  assert.deepEqual(errores([nuevo('7790001000057'),nuevo('7790001000057',{excluida:true})]),['',''],'una fila excluida no ocupa el código');
  const cambio=nuevo('0012345678905',{prodId:'a',eanNuevoError:'viejo'});assert.deepEqual(errores([cambio]),['']);
});
test('avisa si un código leído a medias no tiene un dígito de control válido',()=>{
  const c=contexto();
  for(const v of ['0012345678905','7790001000019','012345678905','12345670'])assert.equal(c.rev115CodigoIncompleto(v),false,v);
  for(const v of ['7790001000017','77900010000','1234567890'])assert.equal(c.rev115CodigoIncompleto(v),true,v);
});
