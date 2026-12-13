// Ejecutar desde la raíz de la rama candidata con node --test ruta/lector-memoria-heredada.test.cjs
// Solo datos ficticios. Se usa la base de Git para reproducir la escritura histórica.
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
function cargar(html){
 const i=html.indexOf('/* REV70_EMPAREJADOR_START */'),j=html.indexOf('/* REV70_MEMORIA_END */',i);
 assert.ok(i>=0&&j>i);
 const c=vm.createContext({numFactura:Number,detectarBulto:()=>1,console,setTimeout,clearTimeout,normalizarBusqueda:s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim()});
 vm.runInContext(html.slice(i,j),c);return c;
}
const base=cargar(require('node:child_process').execFileSync('git',['show','623ca9e:beta/index.html'],{encoding:'utf8',maxBuffer:4000000}));
const nueva=cargar(require('node:fs').readFileSync('beta/index.html','utf8'));
for(const conCUIT of [true,false]) for(const [antes,ahora] of [
 ['Agua Norte con gas 500 ml','Agua Norte sin gas 500 ml'],
 ['Agua Norte sin gas 500 ml','Agua Norte con gas 500 ml'],
 ['Vitamina C 30 comprimidos','Vitamina E 30 comprimidos'],
 ['Leche Entera 1 L','Leche Descremada 1 L']
]){
 const doc={proveedor:'Distribuidora ficticia',proveedorCuit:conCUIT?{estado:'valido',cuit:'27129059295'}:null,items:[{producto:ahora,codigo:'1045',cantidad:2,precioUnit:100,unidadesPorBulto:1,subtotal:200,revisionImporte:{status:'ok'}}]};
 const productos=[antes,ahora].map((nombre,i)=>({nombre,id:'p'+i,unidad:'unidad'}));
 const proveedor=base.rev96ProveedorMemoria(doc);
 const iniciar=()=>{const m=base.rev70MemoriaVacia();base.rev70Recordar(m,{proveedor,texto:antes,codigo:'1045',ref:'p0',upb:1});return m};
 const titulo=(conCUIT?'CUIT':'nombre')+' / '+antes+' → '+ahora;
 test(titulo+' / primer cambio',()=>{
  const r=nueva.rev70PrepararFilas(doc,productos,iniciar())[0];
  assert.ok(!r.prodId&&nueva.rev84EstadoRevision(r).pending);
 });
 test(titulo+' / tras confirmar en REV113',()=>{
  const memoria=iniciar(),vieja=base.rev70PrepararFilas(doc,productos,memoria)[0];
  assert.equal(vieja.prodId,'p0');assert.equal(base.rev84EstadoRevision(vieja).pending,false);
  base.rev70RecordarRevision(memoria,[vieja],proveedor);
  assert.equal(memoria.filas[base.rev70ClaveProveedor(proveedor)+'|'+base.rev70ClaveAlias(ahora)].ref,'p0');
  const copia=JSON.stringify(memoria),r=nueva.rev70PrepararFilas(doc,productos,memoria)[0];
  assert.equal(JSON.stringify(memoria),copia);
  assert.ok(!r.prodId&&nueva.rev84EstadoRevision(r).pending,JSON.stringify({elegido:productos.find(p=>p.id===r.prodId)?.nombre,via:r.via,pendiente:nueva.rev84EstadoRevision(r).pending}));
 });
}
