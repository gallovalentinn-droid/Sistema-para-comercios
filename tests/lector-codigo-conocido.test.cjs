// Un código conocido decide solo mientras la factura describa al producto recordado, con CUIT, sin CUIT o en la transición.
// Complementa los 27 casos de Codex (lector-codigo-confirmado). Catálogo, proveedores y facturas ficticios.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const html=fs.readFileSync(path.resolve(__dirname,'../beta/index.html'),'utf8');
const entre=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i+1);assert.ok(i>=0&&j>i,a);return html.slice(i,j);};
const c=vm.createContext({numFactura:Number,detectarBulto:()=>1,console,setTimeout,clearTimeout,
  normalizarBusqueda:s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim()});
vm.runInContext(entre('/* REV70_EMPAREJADOR_START */','/* REV70_MEMORIA_END */'),c);
vm.runInContext(entre('function claveComprobanteCompra(','function origenCompraFactura('),c);
const CUIT={estado:'valido',cuit:'27129059295'},OTRO={estado:'valido',cuit:'27958869709'};
const producto=(id,nombre,unidad='unidad')=>({id,nombre,unidad});
const MODOS={'bajo CUIT':[CUIT,'CUIT '+CUIT.cuit],'por nombre sin CUIT':[null,'Distribuidora Ficticia'],'por nombre, factura con CUIT':[CUIT,'Distribuidora Ficticia']};
// Recuerda `nombre` con el código 1045 (y los `textos` con los que ya se compró) y lee otra factura con ese código.
function leer(modo,nombre,actual,{textos=[nombre],enCatalogo=[],memoria={},item={},unidad,opciones}={}){
  const [fiscal,proveedor]=MODOS[modo],mem=c.rev70MemoriaVacia();
  for(const texto of textos)c.rev70Recordar(mem,{proveedor,codigo:'1045',texto,ref:'recordado',upb:1,...memoria});
  const copia=JSON.stringify(mem),productos=[producto('recordado',nombre,unidad),...enCatalogo.map((n,i)=>producto('otro'+i,n))];
  const doc={proveedor:'Distribuidora Ficticia',proveedorCuit:fiscal,items:[{producto:actual,codigo:'1045',cantidad:2,precioUnit:100,unidadesPorBulto:1,subtotal:200,revisionImporte:{status:'ok'},...item}]};
  const r=c.rev70PrepararFilas(doc,productos,mem,opciones)[0];
  assert.equal(JSON.stringify(mem),copia,'leer no modifica la memoria');
  return {r,mem,doc,productos,pendiente:c.rev84EstadoRevision(r).pending,ids:[...r.candidatos].map(k=>k.id)};
}
const pregunta=(x,msg)=>{assert.equal(x.r.prodId,'',`${msg}: eligió ${x.r.prodId} vía ${x.r.via}`);assert.equal(x.pendiente,true,msg);assert.ok(x.ids.includes('recordado'),msg+': muestra lo recordado');};
const elige=(x,msg)=>assert.equal(x.r.prodId,'recordado',`${msg}: preguntó por ${x.r.memoriaPorConfirmar||x.r.estado}`);

const DISTINTOS=[
  ['sabor','Gaseosa Norte Naranja 500 ml','GASEOSA NORTE POMELO 500 ML'],['tamaño','Gaseosa Norte Naranja 500 ml','GASEOSA NORTE NARANJA 1500 ML'],
  ['marca','Arroz Gallo Largo Fino 1 kg','ARROZ MOLINOS LARGO FINO 1 KG'],['atado','Cigarrillo Norte Box x20','CIGARRILLO NORTE BOX 10'],
  ['sin azúcar','Te helado Norte 500 ml','TE HELADO NORTE SIN AZUCAR 500 ML'],['con o sin gas','Agua Norte con gas 500 ml','AGUA NORTE S/GAS 500 ML'],
  ['dosis','Calmante Forte 400','CALMANTE FORTE 600'],['talle','Pañal Bebito Mx8','PAÑAL BEBITO Gx8'],['letra','Vitamina C 30 comprimidos','VITAMINA E 30 COMPRIMIDOS'],
  ['una letra','Papas Clasicas 100 g','PIPAS CLASICAS 100 G'],['variante pegada','Coca Cola 2 L','COCACOLAZERO 2 L'],['variante que falta','Coca Cola Zero 2 L','COCA COLA 2 L'],
];
const IGUALES=[
  ['idéntica','Leche Entera 1 L','Leche Entera 1 L'],['mayúsculas y unidad','Leche Entera 1 L','LECHE ENTERA 1000CC'],
  ['otro orden','Leche Entera Serranas 1 L','SERRANAS LECHE ENTERA 1LT'],['abreviada','Galletitas Chocolate Serranas','GTAS CHOC SERRANAS'],
  ['abreviada y medida','Yogur Frutilla 200 g','YOG FRUT 200GR'],
];
for(const modo of Object.keys(MODOS)){
  for(const [que,nombre,actual] of DISTINTOS)test(`${modo}: mismo código y otro dato (${que}) pregunta`,()=>{
    pregunta(leer(modo,nombre,actual),'sin la variante en el catálogo');
    pregunta(leer(modo,nombre,actual,{enCatalogo:[actual]}),'con la variante en el catálogo');
  });
  test(`${modo}: descripción idéntica, abreviada o en otro orden sigue automática`,()=>{
    for(const [que,nombre,actual] of IGUALES)elige(leer(modo,nombre,actual),que);
  });
  test(`${modo}: un texto ya confirmado vale aunque no se parezca al nombre`,()=>{
    elige(leer(modo,'Yerba suave','ARTICULO VARIOS',{textos:['ARTICULO VARIOS']}),'texto propio del proveedor');
    elige(leer(modo,'Gaseosa Norte Naranja','NARANJA NTE GASEOSITA',{textos:['NARANJA NTE GASEOSITA'],enCatalogo:['Gaseosa Norte Pomelo']}),'con otro parecido en el catálogo');
  });
  test(`${modo}: un texto guardado por error no tapa al producto que nombra por completo`,()=>{
    const x=leer(modo,'Leche Entera 1 L','LECHE DESCREMADA 1 L',{textos:['LECHE ENTERA 1 L','LECHE DESCREMADA 1 L'],enCatalogo:['Leche Descremada 1 L']});
    pregunta(x,'arrastre de la versión anterior');assert.equal(x.ids[0],'otro0');
  });
  test(`${modo}: código y texto confirmados para productos distintos preguntan`,()=>{
    const [fiscal,proveedor]=MODOS[modo],mem=c.rev70MemoriaVacia(),productos=[producto('a','Yerba suave'),producto('b','Café molido')];
    c.rev70Recordar(mem,{proveedor,codigo:'1045',texto:'UNO',ref:'a'});c.rev70Recordar(mem,{proveedor,codigo:'2000',texto:'DOS',ref:'b'});
    const r=c.rev70PrepararFilas({proveedor:'Distribuidora Ficticia',proveedorCuit:fiscal,items:[{producto:'DOS',codigo:'1045',cantidad:1,precioUnit:100,unidadesPorBulto:1,subtotal:100,revisionImporte:{status:'ok'}}]},productos,mem)[0];
    assert.equal(r.prodId,'');assert.equal(r.memoriaPorConfirmar,'codigo-texto');assert.deepEqual([...r.candidatos].map(k=>k.id),['a','b']);
  });
  test(`${modo}: una contradicción no hereda el bulto y solo guarda lo que elige la persona`,()=>{
    const x=leer(modo,'Gaseosa Norte Naranja 500 ml','GASEOSA NORTE POMELO 500 ML X6',{textos:['GASEOSA NORTE NARANJA 500 ML X6'],enCatalogo:['Gaseosa Norte Pomelo 500 ml'],
      memoria:{upb:6,modoStock:'unidad',packDetectado:6},item:{unidadesPorBulto:6,packDetectado:6}});
    pregunta(x,'pomelo');assert.equal(x.r.porBulto,1);assert.ok(!x.r.modoStock);assert.equal(x.r.cantidad,2);assert.equal(x.r.costoU,100);assert.equal(x.r.subtotal,200);
    const antes=JSON.stringify(x.mem),pv=c.rev96ProveedorMemoria(x.doc);
    c.rev70RecordarRevision(x.mem,[x.r],pv);assert.equal(JSON.stringify(x.mem),antes,'pendiente no se guarda');
    c.rev84ElegirProducto(x.r,'otro0');c.rev84ElegirStock(x.r,6);c.rev70RecordarRevision(x.mem,[x.r],pv);
    const clave=c.rev70ClaveProveedor(pv);assert.equal(x.mem.filas[clave+'|cod:1045'].ref,'otro0');
  });
  test(`${modo}: cambia la cantidad por caja, conserva el producto y vuelve a preguntar el stock`,()=>{
    for(const upb of [6,1]){
      const x=leer(modo,'Gaseosa Norte Naranja 500 ml','GASEOSA NORTE NARANJA 500 ML X12',{textos:['GASEOSA NORTE NARANJA 500 ML X6'],memoria:{upb,modoStock:upb>1?'unidad':'pack',packDetectado:6},item:{unidadesPorBulto:12,packDetectado:12}});
      elige(x,'mismo producto');c.rev86PrepararPresentacion(x.r,x.productos[0]);
      assert.equal(c.rev84EstadoRevision(x.r).pending,true,'no aplica ×12 ni ×'+upb+' sin confirmar');
    }
  });
}
test('misma caja y misma descripción conservan la decisión de stock sin preguntar',()=>{
  for(const modo of ['bajo CUIT','por nombre sin CUIT']){
    const x=leer(modo,'Gaseosa Norte Naranja 500 ml','GASEOSA NORTE NARANJA 500 ML X6',{memoria:{upb:6,modoStock:'unidad',packDetectado:6},textos:['GASEOSA NORTE NARANJA 500 ML X6'],item:{unidadesPorBulto:6,packDetectado:6}});
    elige(x,modo);assert.equal(x.r.porBulto,6);assert.equal(x.pendiente,false);
  }
});
test('en productos por kilo el peso de cada envase cambia sin ser otro producto',()=>{
  elige(leer('bajo CUIT','Queso cremoso','QUESO CREMOSO 3,85 KG',{unidad:'kg',textos:['QUESO CREMOSO 4,1 KG']}),'peso variable');
});
test('se reconoce lo que solo cambia en la escritura; con otro producto posible, se pregunta',()=>{
  const modo='bajo CUIT',ok=[['Cigarrillo Norte x20','NORTE X20'],['Lata Norte Cola 473ml','NORTE COLA 473'],['Snack Serranas Queso 40gr','SERRANAS QUESO 40GR'],
    ['Lavandina Norte Original 1L','LAVANDINA NORTE 1LT'],['Vino Norte Tinto 750 ml','VINO NORTE TTO 750'],['Dulce de Leche Serranas 400gr','DDL SERRANAS 400G'],
    ['Leche Laserranita 1L','LECHE LA SERRANITA 1LT'],['Atun al Natural Norte 120gr','ATUN NATURAL NORTE 120']];
  for(const [nombre,actual] of ok)elige(leer(modo,nombre,actual,{textos:['ALGO ANTERIOR']}),actual);
  const no=[['Lata Norte Cola 473ml','BOTELLA NORTE COLA 473'],['Lata Norte Cola 473ml','NORTE COLA 473',['Botella Norte Cola 473ml']],['Cigarrillo Norte Comun x20','NORTE X20'],
    ['Cigarrillo Norte Box x20','NORTE BOX'],['Cerveza Norte 1L','CERVEZA NORTE 1LT RET'],['Detergente Norte Concentrado Limon 300ml','DETERGENTE NORTE LIMON 300ML'],
    ['Lavandina Norte Original 1L','LAVANDINA NORTE 1LT',['Lavandina Norte Pino 1L']],['Lavandina Norte Original 1L','LAVANDINA NORTE PINO 1LT']];
  for(const [nombre,actual,enCatalogo] of no)pregunta(leer(modo,nombre,actual,{textos:['ALGO ANTERIOR'],enCatalogo}),actual);
});

const compra=(nombre,cuit)=>({tipo:'ingreso',compraFactura:c.claveComprobanteCompra(nombre,'0001-00000001',null,cuit)});
test('sin CUIT, un nombre que ya figuró con dos CUIT no decide salvo que código y descripción coincidan',()=>{
  const sinCuit=n=>({proveedor:n,proveedorCuit:null});
  assert.equal(c.proveedorConOtroCuitEnCompras(sinCuit('Estrella'),[compra('La Estrella',CUIT),compra('Estrella',OTRO)]),true);
  assert.equal(c.proveedorConOtroCuitEnCompras(sinCuit('Estrella'),[compra('La Estrella',CUIT),compra('Estrella',CUIT)]),false);
  assert.equal(c.proveedorConOtroCuitEnCompras(sinCuit('Estrella'),[compra('La Estrella',null)]),false,'sin pruebas de dos proveedores no pregunta en cada compra');
  const modo='por nombre sin CUIT',opciones={nombreAmbiguo:true};
  const x=leer(modo,'Yerba suave','ARTICULO VARIOS',{textos:['ARTICULO VARIOS'],opciones});pregunta(x,'texto genérico');assert.equal(x.r.memoriaPorConfirmar,'proveedor');
  elige(leer(modo,'Leche Entera 1 L','LECHE ENTERA 1LT',{textos:['LECHE ENTERA 1LT'],opciones}),'código, texto y producto coinciden');
});
