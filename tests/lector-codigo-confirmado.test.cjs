// Desde la raíz del candidato: node --test ruta/lector-codigo-confirmado.test.cjs
// Para comparar con la base: node ruta/lector-codigo-confirmado.test.cjs 623ca9e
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
const variantes=[['Coca Cola Original 2 L','Coca Cola Zero 2 L'],['Leche Entera 1 L','Leche Descremada 1 L'],['Yogur Frutilla 200 g','Yogur Vainilla 200 g'],['Fanta Naranja 500 ml','Fanta Pomelo 500 ml']];
for(const modo of ['CUIT','nombre sin CUIT','nombre anterior a CUIT']){
 function leer(antes,ahora,incluir=true){
  const doc=factura('Distribuidora ficticia',ahora);
  if(modo==='nombre sin CUIT')doc.proveedorCuit=null;
  const proveedor=modo==='CUIT'?c.rev96ProveedorMemoria(doc):doc.proveedor;
  const mem=c.rev70MemoriaVacia();
  c.rev70Recordar(mem,{proveedor,texto:antes,codigo:'1045',ref:'original',upb:1});
  const copia=JSON.stringify(mem);
  const productos=[producto('original',antes)];
  if(incluir&&antes!==ahora)productos.push(producto('otra',ahora));
  const r=c.rev70PrepararFilas(doc,productos,mem)[0];
  assert.equal(JSON.stringify(mem),copia);
  return {id:r.prodId,via:r.via,pendiente:c.rev84EstadoRevision(r).pending};
 }
 test(modo+' / control idéntico',()=>{
  const r=leer('Leche Entera 1 L','Leche Entera 1 L');
  assert.equal(r.id,'original');assert.equal(r.pendiente,false);
 });
 for(const [antes,ahora] of variantes)for(const incluir of [true,false]){
  test(modo+' / '+ahora+' / variante en catálogo '+incluir,()=>{
   const r=leer(antes,ahora,incluir);
   assert.ok(!r.id&&r.pendiente,JSON.stringify(r));
  });
 }
}
