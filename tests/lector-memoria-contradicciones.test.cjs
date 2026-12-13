// Contradicciones entre lo recordado por nombre de proveedor y lo que dice la factura actual. Datos ficticios.
// Los cinco primeros escenarios son los de la revisión independiente de Codex sobre REV115 r1.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const html=fs.readFileSync(path.resolve(__dirname,'../beta/index.html'),'utf8');
const entre=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i+1);assert.ok(i>=0&&j>i,a);return html.slice(i,j);};
const c=vm.createContext({numFactura:Number,detectarBulto:()=>1,console,setTimeout,clearTimeout,
  normalizarBusqueda:s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim()});
vm.runInContext(entre('/* REV70_EMPAREJADOR_START */','/* REV70_MEMORIA_END */'),c);
vm.runInContext(entre('function claveComprobanteCompra(','function origenCompraFactura('),c);
const CUIT={estado:'valido',cuit:'27129059295'},OTRO={estado:'valido',cuit:'27958869709'};
const factura=(producto,{proveedor='Distribuidora Ficticia',codigo='1045'}={})=>({proveedor,proveedorCuit:CUIT,
  items:[{producto,codigo,cantidad:2,precioUnit:100,unidadesPorBulto:1,subtotal:200,revisionImporte:{status:'ok'}}]});
const producto=(id,nombre)=>({id,nombre,unidad:'unidad'});
// Recuerda `texto` (o el nombre) con el código 1045 y lee una factura con el mismo código y `actual` como descripción.
function leer(anterior,actual,{texto=anterior,enCatalogo=[],opciones,doc}={}){
  const mem=c.rev70MemoriaVacia();
  c.rev70Recordar(mem,{proveedor:'Distribuidora Ficticia',codigo:'1045',texto,ref:'anterior',upb:1});
  const r=c.rev70PrepararFilas(factura(actual,doc),[producto('anterior',anterior),...enCatalogo.map((n,i)=>producto('actual'+i,n))],mem,opciones)[0];
  return {r,mem,pendiente:c.rev84EstadoRevision(r).pending,ids:[...r.candidatos].map(k=>k.id)};
}
const VARIANTES=[
  ['Coca Cola Original 2 L','Coca Cola Zero 2 L'],['Leche Entera 1 L','Leche Descremada 1 L'],
  ['Yogur Frutilla 200 g','Yogur Vainilla 200 g'],['Fanta Naranja 500 ml','Fanta Pomelo 500 ml'],
  ['Cerveza Andina Rubia 473 ml','Cerveza Andina Negra 473 ml'],['Arroz Gallo Largo Fino 1 kg','Arroz Molinos Largo Fino 1 kg'],
  ['Agua Mineral con gas 500 ml','Agua Mineral sin gas 500 ml'],['Leche con lactosa 1 L','Leche sin lactosa 1 L'],
  ['Vitamina C 30 comprimidos','Vitamina E 30 comprimidos'],['Pañal Bebito Mx8','Pañal Bebito Gx8'],
  ['Papas Clasicas 100 g','Pipas Clasicas 100 g'],['Cigarrillo Norte Box 20','Cigarrillo Norte Box 10'],
  ['Calmante Forte 400','Calmante Forte 600'],['Alfajor Triple Negro','Alfajor Simple Negro'],
];
for(const [anterior,actual] of VARIANTES){
  test(`${anterior} → ${actual}: con las dos en el catálogo no se elige la anterior`,()=>{
    const {r,pendiente,ids}=leer(anterior,actual,{enCatalogo:[actual]});
    assert.equal(r.prodId,'','eligió '+r.prodId+' vía '+r.via);assert.equal(pendiente,true);
    assert.ok(ids.includes('anterior')&&ids.includes('actual0'),'ofrece las dos: '+ids);
  });
  test(`${anterior} → ${actual}: si la nueva todavía no está en el catálogo, tampoco`,()=>{
    const {r,pendiente,ids}=leer(anterior,actual);
    assert.equal(r.prodId,'','eligió '+r.prodId+' vía '+r.via);assert.equal(pendiente,true);assert.deepEqual(ids,['anterior']);
  });
}
test('una lectura inequívoca de otro producto va primero y lo recordado segundo',()=>{
  const {r,ids}=leer('Coca Cola Original 2 L','Coca Cola Zero 2 L',{enCatalogo:['Coca Cola Zero 2 L']});
  assert.equal(r.memoriaPorConfirmar,'lectura');assert.deepEqual(ids,['actual0','anterior']);
  assert.deepEqual([...r.candidatos].map(k=>!!k.recordado),[false,true]);
});
test('también se detiene si coinciden código y texto, pero la lectura actual identifica otro producto',()=>{
  const {r}=leer('Coca Cola Original 2 L','Coca Cola Zero 2 L',{texto:'Coca Cola Zero 2 L',enCatalogo:['Coca Cola Zero 2 L']});
  assert.equal(r.prodId,'');assert.equal(r.memoriaPorConfirmar,'asociacion');
});
test('si la factura deja de nombrar la variante que antes decía, se pregunta',()=>{
  for(const [nombre,actual] of [['Coca Cola Zero 2 L','COCA COLA 2LT'],['Fanta Naranja 500 ml','FANTA 500ML'],['Leche sin lactosa 1 L','LECHE 1LT']]){
    const {r,pendiente}=leer(nombre,actual);assert.equal(r.prodId,'',actual);assert.equal(pendiente,true);
  }
});
test('las abreviaturas legítimas se siguen reconociendo',()=>{
  for(const [nombre,texto,actual] of [
    ['Galletitas Chocolate Serranas','GALLETITAS CHOCOLATE SERRANAS','GTAS CHOC SERRANAS'],
    ['Vodka Estepa 750 ml','VODKA ESTEPA 750','VDKA ESTEPA 750CC'],
    ['Yogur Frutilla 200 g','YOGUR FRUTILLA 200','YOG FRUT 200GR'],
    ['Leche Entera 1 L','LECHE ENTERA','LCHE ENT 1LT'],
    ['Agua Mineral sin gas 500 ml','AGUA MINERAL SIN GAS 500ML','AGUA MIN S/GAS 500CC'],
    ['Agua Mineral sin gas 500 ml','AGUA MIN S/GAS 500CC','AGUA MINERAL SIN GAS 500ML'],
    ['Palito bombón helado','PALITO BOMBON X30','PALITO BOMBON HELADO CAJA'],
    ['Vino blanco reserva','VINO BLANCO','VINO BLANCO RES CAJA'],
  ]){const {r}=leer(nombre,actual,{texto});assert.equal(r.prodId,'anterior',`${texto} → ${actual} (${r.memoriaPorConfirmar})`);assert.equal(r.via,'nombre-anterior');}
});
test('una contradicción no se aprende sola: se guarda recién lo que elige la persona',()=>{
  const {r,mem}=leer('Leche Entera 1 L','Leche Descremada 1 L',{enCatalogo:['Leche Descremada 1 L']});
  const antes=JSON.stringify(mem),pv=c.rev96ProveedorMemoria(factura('x'));
  c.rev70RecordarRevision(mem,[r],pv);assert.equal(JSON.stringify(mem),antes);
  c.rev84ElegirProducto(r,'actual0');c.rev70RecordarRevision(mem,[r],pv);
  assert.equal(mem.filas[`cuit ${CUIT.cuit}|cod:1045`].ref,'actual0');
  assert.equal(mem.filas['distribuidora ficticia|cod:1045'].ref,'anterior','lo anterior no se toca');
});
test('lo confirmado bajo el CUIT mantiene la prioridad',()=>{
  const mem=c.rev70MemoriaVacia(),productos=[producto('a','Yerba suave'),producto('b','Café molido')];
  c.rev70Recordar(mem,{proveedor:'Distribuidora Ficticia',codigo:'1045',texto:'ARTICULO',ref:'a'});
  c.rev70Recordar(mem,{proveedor:'CUIT '+CUIT.cuit,codigo:'1045',texto:'ARTICULO',ref:'b'});
  const r=c.rev70PrepararFilas(factura('ARTICULO'),productos,mem,{nombreAmbiguo:true})[0];
  assert.equal(r.prodId,'b');assert.equal(r.via,'codigo');
});

const compra=(nombre,cuit)=>({tipo:'ingreso',compraFactura:c.claveComprobanteCompra(nombre,'0001-00000001',null,cuit)});
const compraVieja=nombre=>({tipo:'ingreso',motivo:`Compra a proveedor — ${nombre} · Comprobante 0001-00000001`});
const ambiguo=(nombre,movs)=>c.proveedorConOtroCuitEnCompras({proveedor:nombre,proveedorCuit:CUIT},movs);
test('dos nombres que la memoria normaliza igual, con CUIT diferentes, piden confirmación',()=>{
  const mem=c.rev70MemoriaVacia();c.rev70Recordar(mem,{proveedor:'La Estrella',codigo:'1045',texto:'ARTICULO VARIOS',ref:'anterior',upb:1});
  const nombreAmbiguo=ambiguo('Estrella',[compra('La Estrella',OTRO)]);assert.equal(nombreAmbiguo,true);
  const r=c.rev70PrepararFilas(factura('ARTICULO VARIOS',{proveedor:'Estrella'}),[producto('anterior','Yerba suave')],mem,{nombreAmbiguo})[0];
  assert.equal(r.prodId,'');assert.equal(r.memoriaPorConfirmar,'proveedor');assert.equal(c.rev84EstadoRevision(r).pending,true);
});
test('todo par de nombres que comparte clave de memoria se detecta en el historial',()=>{
  const nombres=['La Estrella','Estrella','El Estrella','Estrella S.A.','Estrella SRL','Estrella S.R.L.','La Estrella S.R.L.','Estrella S.A.S.','Estrella R L','Estrella e Hijos','Estrella Hnos.','Estrella y Cía.','ESTRÉLLA'];
  let pares=0;
  for(const a of nombres)for(const b of nombres)if(c.rev70ClaveProveedor(a)===c.rev70ClaveProveedor(b)){pares++;assert.equal(ambiguo(a,[compra(b,OTRO)]),true,`${a} / ${b}`);}
  assert.ok(pares>40);
  assert.equal(ambiguo('Estrella',[compra('Estrella del Sur',OTRO)]),false,'otro nombre no es el mismo proveedor');
});
test('sin CUIT en la compra anterior, un nombre escrito distinto no alcanza; el mismo nombre sí',()=>{
  assert.equal(ambiguo('Estrella',[compra('La Estrella',null)]),true);
  assert.equal(ambiguo('Estrella',[compraVieja('La Estrella')]),true,'también en compras viejas que solo tienen el motivo');
  assert.equal(ambiguo('Estrella S.A.',[compraVieja('ESTRELLA SA')]),false);
  assert.equal(ambiguo('Estrella',[compraVieja('La Estrella'),compra('La Estrella',CUIT)]),false,'ese nombre ya figuró con este mismo CUIT');
  assert.equal(ambiguo('Estrella',[compra('La Estrella',CUIT),compra('Estrella',OTRO)]),true,'otro CUIT pesa más');
  for(const movs of [null,[],[{tipo:'venta'}],[{tipo:'ingreso',motivo:'Ajuste'}]])assert.equal(ambiguo('Estrella',movs),false);
});
