// Desde la raíz del candidato: node --test ruta/lector-rev115-regresion.test.cjs
// Para comparar con la base: node ruta/lector-rev115-regresion.test.cjs 623ca9e
const test=require('node:test'), assert=require('node:assert/strict'),vm=require('node:vm');
const ref=process.argv[2];
if(ref&&!/^[a-f0-9]{7,40}$/.test(ref))throw Error('Usar un hash de Git');
const html=ref?require('node:child_process').execFileSync('git',['show',ref+':beta/index.html'],{encoding:'utf8',maxBuffer:4000000}):require('node:fs').readFileSync('beta/index.html','utf8');
const c=vm.createContext({numFactura:Number,detectarBulto:()=>1,console,setTimeout,clearTimeout,normalizarBusqueda:s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim()});
function cargar(a,b){const i=html.indexOf(a),j=html.indexOf(b,i+1);assert.ok(i>=0&&j>i);vm.runInContext(html.slice(i,j),c)}
cargar('/* REV70_EMPAREJADOR_START */','/* REV70_MEMORIA_END */');
const fiscal={estado:'valido',cuit:'27129059295'};
function factura(proveedor,producto){return {proveedor,proveedorCuit:fiscal,items:[{producto,codigo:'1045',cantidad:2,precioUnit:100,unidadesPorBulto:1,subtotal:200,revisionImporte:{status:'ok'}}]}}
const producto=(id,nombre)=>({id,nombre,unidad:'unidad'});
for(const [anterior,actual] of [['Coca Cola Original 2 L','Coca Cola Zero 2 L'],['Leche Entera 1 L','Leche Descremada 1 L'],['Yogur Frutilla 200 g','Yogur Vainilla 200 g'],['Fanta Naranja 500 ml','Fanta Pomelo 500 ml']]){
 test(anterior+' → '+actual,()=>{
  const productos=[producto('anterior',anterior),producto('actual',actual)],mem=c.rev70MemoriaVacia(),doc=factura('Distribuidora Ficticia',actual);
  assert.equal(c.rev70PrepararFilas(doc,productos,mem)[0].prodId,'actual','control sin memoria');
  c.rev70Recordar(mem,{proveedor:doc.proveedor,codigo:'1045',texto:anterior,ref:'anterior',upb:1});
  const r=c.rev70PrepararFilas(doc,productos,mem)[0];
  assert.ok(r.prodId==='actual'||(!r.prodId&&c.rev84EstadoRevision(r).pending),'Producto incorrecto o sin revisión: '+r.prodId+' vía '+r.via+' pendiente='+c.rev84EstadoRevision(r).pending);
 });
}
if(html.includes('function proveedorConOtroCuitEnCompras('))test('Dos nombres distintos que la memoria normaliza igual, con CUIT diferentes',()=>{
 cargar('function claveComprobanteCompra(','function origenCompraFactura(');
 const proveedor='La Estrella',doc=factura('Estrella','ARTICULO VARIOS'),mem=c.rev70MemoriaVacia();
 const historial=[{compraFactura:c.claveComprobanteCompra(proveedor,'0001-00000001',null,{estado:'valido',cuit:'27958869709'})}];
 assert.ok(historial[0].compraFactura.cuit);
 c.rev70Recordar(mem,{proveedor,codigo:'1045',texto:'ARTICULO VARIOS',ref:'anterior',upb:1});
 const nombreAmbiguo=c.proveedorConOtroCuitEnCompras(doc,historial);
 const r=c.rev70PrepararFilas(doc,[producto('anterior','Yerba suave'),producto('otro','Café molido')],mem,{nombreAmbiguo})[0];
 assert.ok(!r.prodId&&c.rev84EstadoRevision(r).pending,'Se eligió '+r.prodId+' vía '+r.via+' con nombreAmbiguo='+nombreAmbiguo);
});
