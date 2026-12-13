// Asociaciones que las versiones anteriores pudieron guardar mal: un texto ya confirmado también se revisa si contradice de
// forma explícita al producto recordado, y la decisión de la persona queda guardada. Complementa lector-memoria-heredada (Codex).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const html=fs.readFileSync(path.resolve(__dirname,'../beta/index.html'),'utf8');
const c=vm.createContext({numFactura:Number,detectarBulto:()=>1,console,setTimeout,clearTimeout,
  normalizarBusqueda:s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim()});
vm.runInContext(html.slice(html.indexOf('/* REV70_EMPAREJADOR_START */'),html.indexOf('/* REV70_MEMORIA_END */')),c);
const CUIT={estado:'valido',cuit:'27129059295'};
const MODOS={'bajo CUIT':[CUIT,'CUIT '+CUIT.cuit],'por nombre sin CUIT':[null,'Distribuidora Ficticia'],'por nombre, factura con CUIT':[CUIT,'Distribuidora Ficticia']};
// Deja la memoria como la dejaba REV113: el código y los textos, bajo el producto recordado.
function armar(modo,nombre,textos,enCatalogo=[]){
  const [fiscal,proveedor]=MODOS[modo],mem=c.rev70MemoriaVacia();
  for(const texto of textos)c.rev70Recordar(mem,{proveedor,codigo:'1045',texto,ref:'recordado',upb:1});
  const productos=[{id:'recordado',nombre,unidad:'unidad'},...enCatalogo.map((n,i)=>({id:'otro'+i,nombre:n,unidad:'unidad'}))];
  const doc=texto=>({proveedor:'Distribuidora Ficticia',proveedorCuit:fiscal,items:[{producto:texto,codigo:'1045',cantidad:2,precioUnit:100,unidadesPorBulto:1,subtotal:200,revisionImporte:{status:'ok'}}]});
  const leer=texto=>{const antes=JSON.stringify(mem),r=c.rev70PrepararFilas(doc(texto),productos,mem)[0];assert.equal(JSON.stringify(mem),antes,'leer no modifica la memoria');return r;};
  const confirmar=(r,id)=>{if(id)c.rev84ElegirProducto(r,id);c.rev70RecordarRevision(mem,[r],c.rev96ProveedorMemoria(doc('x')));};
  return {mem,leer,confirmar};
}
const pregunta=(r,msg)=>{assert.equal(r.prodId,'',`${msg}: eligió ${r.prodId} vía ${r.via}`);assert.equal(c.rev84EstadoRevision(r).pending,true,msg);assert.ok([...r.candidatos].some(k=>k.id==='recordado'&&k.recordado),msg+': ofrece lo recordado');};
const elige=(r,msg)=>assert.equal(r.prodId,'recordado',`${msg}: preguntó por ${r.memoriaPorConfirmar||r.estado}`);

const CONTRARIOS=[
  ['Agua Norte con gas 500 ml','AGUA NORTE SIN GAS 500 ML'],['Agua Norte sin gas 500 ml','AGUA NORTE C/GAS 500 ML'],['Te Norte con azúcar 500 ml','TE NORTE SIN AZUCAR 500 ML'],
  ['Vitamina C 30 comprimidos','VITAMINA E 30 COMPRIMIDOS'],['Vitamina C comprimidos x30','VITAMINA E COMPRIMIDOS X30'],['Leche Entera 1 L','LECHE DESCREMADA 1 L'],
  ['Coca Cola Original 2 L','COCA COLA ZERO 2 L'],['Yogur Frutilla 200 g','YOGUR VAINILLA 200 G'],['Gaseosa Norte Naranja 500 ml','GASEOSA NORTE POMELO 500 ML'],
  ['Arroz Gallo Largo Fino 1 kg','ARROZ MOLINOS LARGO FINO 1 KG'],['Calmante Forte 400','CALMANTE FORTE 600'],['Cigarrillo Norte Box x20','CIGARRILLO NORTE BOX X10'],
  ['Pañal Bebito Mx8','PAÑAL BEBITO Gx8'],['Gaseosa Norte Naranja 500 ml','GASEOSA NORTE NARANJA 1500 ML'],['Lata Norte Cola 473 ml','BOTELLA NORTE COLA 473 ML'],['Fernet Norte 1 L','FERNET NORTE 450'],
];
const LEGITIMOS=[
  ['Yerba suave','ARTICULO VARIOS'],['Galletitas Chocolate Serranas','GTAS CHOC SERRANAS'],['Agua Norte sin gas 500 ml','AGUA NTE S/GAS 500CC'],
  ['Agua Norte 500 ml','AGUA NORTE SIN GAS 500 ML'],['Vitamina C 30 comprimidos','VIT C 30 COMP'],['Lata Norte Cola 473 ml','NORTE COLA UNLIMITED 473CC X6'],
  ['Cigarrillo Norte Box x20','NORTE BOX'],['Detergente Norte Concentrado Limon 300 ml','DET.NORTE LIMON 300ML'],['Palito bombón helado','PALITO BOMBON X30'],
  ['Gaseosa Norte Cola 2,25 L','GASEOSA NORTE COLA 2,25LT'],['Fernet Norte Forte 1 L','NORTE COLA PL*6UN'],['Queso Serrano rallado 40 g','QSO SERRANO RALL 40G'],
];
for(const modo of Object.keys(MODOS)){
  for(const [nombre,texto] of CONTRARIOS)test(`${modo}: «${texto}» guardado bajo «${nombre}» se vuelve a preguntar`,()=>{
    pregunta(armar(modo,nombre,[nombre,texto],[texto]).leer(texto),'con las dos en el catálogo');
    pregunta(armar(modo,nombre,[nombre,texto]).leer(texto),'con la correcta sin cargar');
  });
  test(`${modo}: un texto legítimo ya confirmado sigue automático`,()=>{for(const [nombre,texto] of LEGITIMOS)elige(armar(modo,nombre,[texto]).leer(texto),texto);});
  test(`${modo}: si la factura describe a otro producto cargado, se pregunta aunque la lectura dude`,()=>{
    for(const [nombre,texto,otro] of [['Coca Cola Zero 2,25 L','COCA COLA 2,25LT','Coca Cola 2,25 L'],['Gaseosa Norte Black 354 ml','GASEOSA NORTE 354','Gaseosa Norte 354 ml'],['Yerba suave','FIDEOS NORTE TIRABUZON 500','Fideos Norte Tirabuzon 500 g']]){
      pregunta(armar(modo,nombre,[texto],[otro]).leer(texto),texto);elige(armar(modo,nombre,[texto]).leer(texto),texto+' sin el otro producto: puede ser el nombre del proveedor');
    }
  });
  test(`${modo}: un texto guardado por error tampoco avala otra redacción`,()=>{
    for(const [nombre,guardado,texto] of [['Agua Norte con gas 500 ml','AGUA NORTE SIN GAS 500 ML','AGUA NORTE S/GAS 500CC'],['Vitamina C 30 comprimidos','VITAMINA E 30 COMPRIMIDOS','VIT E 30 COMP'],['Leche Entera 1 L','LECHE DESCREMADA 1 L','LECHE DESCREM 1LT']]){
      pregunta(armar(modo,nombre,[nombre,guardado]).leer(texto),texto);pregunta(armar(modo,nombre,[nombre,guardado],[guardado]).leer(texto),texto+' con la correcta cargada');
    }
  });
  test(`${modo}: corregir una vez alcanza`,()=>{
    const x=armar(modo,'Agua Norte con gas 500 ml',['AGUA NORTE CON GAS 500 ML','AGUA NORTE SIN GAS 500 ML'],['Agua Norte sin gas 500 ml']);
    const r=x.leer('AGUA NORTE SIN GAS 500 ML');pregunta(r,'primera vez');assert.equal(r.memoriaPorConfirmar,'asociacion');
    assert.deepEqual([...r.candidatos].map(k=>k.id),['otro0','recordado'],'primero lo que dice la factura');
    x.confirmar(r,'otro0');
    const otra=x.leer('AGUA NORTE SIN GAS 500 ML');assert.equal(otra.prodId,'otro0');assert.equal(c.rev84EstadoRevision(otra).pending,false);
  });
  test(`${modo}: si la persona mantiene la asociación, no se le vuelve a preguntar`,()=>{
    const x=armar(modo,'Agua Norte con gas 500 ml',['AGUA NORTE SIN GAS 500 ML'],['Agua Norte sin gas 500 ml']);
    const r=x.leer('AGUA NORTE SIN GAS 500 ML');pregunta(r,'primera vez');
    x.confirmar(r);pregunta(x.leer('AGUA NORTE SIN GAS 500 ML'),'sin elegir no queda nada revisado');
    x.confirmar(r,'recordado');const otra=x.leer('AGUA NORTE SIN GAS 500 ML');elige(otra,'decisión guardada');assert.equal(c.rev84EstadoRevision(otra).pending,false);
    pregunta(x.leer('AGUA NORTE SIN GAS 1500 ML'),'la decisión vale solo para ese texto');
  });
}
test('la decisión revisada viaja en la tabla actual, sin campos nuevos y sin confundir a versiones anteriores',()=>{
  const x=armar('bajo CUIT','Agua Norte con gas 500 ml',['AGUA NORTE SIN GAS 500 ML']),r=x.leer('AGUA NORTE SIN GAS 500 ML'),antes=Object.keys(x.mem.filas);
  x.confirmar(r,'recordado');
  const nuevas=Object.keys(x.mem.filas).filter(k=>!antes.includes(k));assert.equal(nuevas.length,1);
  const f=x.mem.filas[nuevas[0]];assert.equal(nuevas[0],`${f.pv}|${f.tx}`);assert.equal(f.tx,'ok:cod:1045:agua norte sin gas 500 ml');
  assert.ok(f.tx.length<=220&&f.ref==='recordado'&&f.upb===1&&f.usos===1&&f.pend===true);
  // Si después otro equipo cambia el producto de ese texto, la revisión anterior deja de valer.
  x.mem.filas[`${f.pv}|agua norte sin gas 500 ml`].ref='otro';x.mem.filas[`${f.pv}|cod:1045`].ref='otro';
  const q=c.rev70PrepararFilas({proveedor:'Distribuidora Ficticia',proveedorCuit:CUIT,items:[{producto:'AGUA NORTE SIN GAS 500 ML',codigo:'1045',cantidad:1,precioUnit:1,unidadesPorBulto:1,subtotal:1,revisionImporte:{status:'ok'}}]},[{id:'otro',nombre:'Soda Norte con gas 500 ml',unidad:'unidad'}],x.mem)[0];
  assert.equal(q.prodId,'');
});
test('una elección común no agrega filas de más a la memoria',()=>{
  const x=armar('bajo CUIT','Leche Entera 1 L',['LECHE ENTERA 1 L']),antes=Object.keys(x.mem.filas).length;
  x.confirmar(x.leer('LECHE ENTERA 1 L'));assert.equal(Object.keys(x.mem.filas).length,antes);
});
