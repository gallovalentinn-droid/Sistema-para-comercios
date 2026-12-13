// Una excepción confirmada («este texto, aunque no coincida, es este producto») vale solo para el artículo en que se aceptó.
// Complementa lector-alcance-confirmacion (Codex). Datos ficticios.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const html=fs.readFileSync(path.resolve(__dirname,'../beta/index.html'),'utf8');
const c=vm.createContext({numFactura:Number,detectarBulto:()=>1,console,setTimeout,clearTimeout,
  normalizarBusqueda:s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim()});
vm.runInContext(html.slice(html.indexOf('/* REV70_EMPAREJADOR_START */'),html.indexOf('/* REV70_MEMORIA_END */')),c);
const CUIT={estado:'valido',cuit:'27129059295'},TEXTO='AGUA NORTE SIN GAS 500 ML';
const productos=[['con','Agua Norte con gas 500 ml'],['sin','Agua Norte sin gas 500 ml'],['soda','Soda Norte 500 ml']].map(([id,nombre])=>({id,nombre,unidad:'unidad'}));
for(const fiscal of [CUIT,null]){
  const modo=fiscal?'con CUIT':'sin CUIT';
  const comercio=(proveedor='Distribuidora Ficticia')=>{
    const mem=c.rev70MemoriaVacia(),doc=(texto,codigo,extra)=>({proveedor,proveedorCuit:fiscal,items:[{producto:texto,codigo,cantidad:2,precioUnit:100,unidadesPorBulto:1,subtotal:200,revisionImporte:{status:'ok'},...extra}]});
    const pv=c.rev96ProveedorMemoria(doc(''));
    const leer=(codigo,texto=TEXTO,extra={})=>c.rev70PrepararFilas(doc(texto,codigo,extra),productos,mem)[0];
    const comprar=(codigo,id,texto=TEXTO)=>{const r=leer(codigo,texto);if(id)c.rev84ElegirProducto(r,id);assert.equal(c.rev84EstadoRevision(r).pending,false,'listo para cargar');c.rev70RecordarRevision(mem,[r],pv);return r;};
    const heredar=codigo=>c.rev70Recordar(mem,{proveedor:pv,texto:TEXTO,codigo,ref:'con',upb:1});
    return {mem,pv,leer,comprar,heredar};
  };
  const pregunta=(r,msg)=>{assert.equal(r.prodId,'',`${msg}: eligió ${r.prodId} vía ${r.via}`);assert.equal(c.rev84EstadoRevision(r).pending,true,msg);};
  const elige=(r,id,msg)=>{assert.equal(r.prodId,id,`${msg}: ${r.prodId||'preguntó por '+r.memoriaPorConfirmar}`);assert.equal(c.rev84EstadoRevision(r).pending,false,msg);};

  test(`${modo}: la excepción vale para el mismo código, escrito igual o con separadores`,()=>{
    const x=comercio();x.heredar('1045');x.comprar('1045','con');
    for(const codigo of ['1045','10-45',' 1045 '])elige(x.leer(codigo),'con',codigo);
  });
  test(`${modo}: no pasa a un código desconocido, ni a uno ausente, ni al revés`,()=>{
    const x=comercio();x.heredar('1045');x.comprar('1045','con');
    pregunta(x.leer('9988'),'otro código');pregunta(x.leer(''),'código ausente');pregunta(x.leer('prov:1045'),'código de otro origen');
    const y=comercio();y.heredar('');pregunta(y.leer(''),'sin código, primera vez');y.comprar('','con');
    elige(y.leer(''),'con','sin código, confirmado');pregunta(y.leer('1045'),'ahora trae código');
  });
  test(`${modo}: dos códigos con el mismo texto conservan cada uno su producto, en cualquier orden`,()=>{
    const x=comercio();x.heredar('1045');x.comprar('1045','con');x.comprar('9988','sin');
    for(let i=0;i<3;i++){elige(x.comprar('1045'),'con','1045, vuelta '+i);elige(x.comprar('9988'),'sin','9988, vuelta '+i);}
    elige(x.leer('5555'),'sin','otro código, con el texto asociado al producto que describe: no es una excepción');
    x.comprar('1045');pregunta(x.leer('5555'),'otro código, con el texto asociado por excepción');
  });
  test(`${modo}: una asociación normal anterior no se altera por la excepción de otro código`,()=>{
    const x=comercio();x.comprar('9988','sin');x.heredar('1045');
    pregunta(x.leer('1045'),'heredada');x.comprar('1045','con');
    elige(x.leer('9988'),'sin','el código ya confirmado usa su propio producto');
  });
  test(`${modo}: sin una excepción de por medio, código y texto de productos distintos siguen preguntando`,()=>{
    const x=comercio();x.comprar('9988','sin');c.rev70Recordar(x.mem,{proveedor:x.pv,texto:TEXTO,ref:'soda'});
    const r=x.leer('9988');pregunta(r,'código sin, texto soda');assert.equal(r.memoriaPorConfirmar,'codigo-texto');
  });
  test(`${modo}: si el código pasa a otro producto, la excepción anterior deja de valer`,()=>{
    const x=comercio();x.heredar('1045');x.comprar('1045','con');
    x.comprar('1045','sin');elige(x.leer('1045'),'sin','corregido');
    c.rev70Recordar(x.mem,{proveedor:x.pv,texto:TEXTO,codigo:'1045',ref:'soda'});
    pregunta(x.leer('1045'),'la excepción era para otro producto');
  });
  test(`${modo}: una excepción corregida no revive cuando otro código acepta la suya`,()=>{
    for(const codigo of ['','1045']){
      const x=comercio();x.heredar(codigo);x.comprar(codigo,'con');
      const r=x.leer(codigo);c.rev84ElegirProducto(r,'sin');c.rev70RecordarRevision(x.mem,[r],x.pv);elige(x.leer(codigo),'sin','corregido');
      const otro=x.leer('9988');c.rev84ElegirProducto(otro,'con');c.rev70RecordarRevision(x.mem,[otro],x.pv);
      c.rev70Recordar(x.mem,{proveedor:x.pv,texto:TEXTO,codigo:'7777',ref:'con',upb:1});
      const s=x.leer(codigo);assert.notEqual(s.prodId,'con','código «'+codigo+'»: volvió la excepción corregida');
    }
  });
  test(`${modo}: la excepción de un código no avala otra redacción en otro`,()=>{
    const x=comercio();x.heredar('1045');x.comprar('1045','con');c.rev70Recordar(x.mem,{proveedor:x.pv,texto:'AGUA CON GAS',codigo:'9988',ref:'con'});
    pregunta(x.leer('9988','AGUA NORTE S/GAS 500CC'),'9988');
  });
  test(`${modo}: no se comparte con otro proveedor ni con otro comercio`,()=>{
    const x=comercio();x.heredar('1045');x.comprar('1045','con');
    const otro=c.rev70PrepararFilas({proveedor:'Mayorista Ejemplo',proveedorCuit:null,items:[{producto:TEXTO,codigo:'1045',cantidad:1,precioUnit:1,unidadesPorBulto:1,subtotal:1,revisionImporte:{status:'ok'}}]},productos,x.mem)[0];
    pregunta(otro,'otro proveedor');
    const y=comercio();y.heredar('1045');pregunta(y.leer('1045'),'otro comercio');
  });
  test(`${modo}: la excepción no saltea la medida ni el control de stock`,()=>{
    const x=comercio();x.heredar('1045');x.comprar('1045','con');
    pregunta(x.leer('1045','AGUA NORTE SIN GAS 1500 ML'),'otra medida');
    const r=x.leer('1045',TEXTO,{unidadesPorBulto:12,packDetectado:12});
    assert.equal(r.prodId,'con');assert.equal(c.rev84EstadoRevision(r).pending,true,'la caja de 12 se confirma');
  });
  test(`${modo}: la clave entra en la tabla, y si no entra se vuelve a preguntar`,()=>{
    const x=comercio();x.heredar('1045');x.comprar('1045','con');
    const filas=Object.values(x.mem.filas),ok=filas.filter(f=>f.tx.startsWith('ok:'));
    assert.deepEqual(ok.map(f=>f.tx),['ok:cod:1045:agua norte sin gas 500 ml']);
    const codigo='9'.repeat(40),cola=' VINCULADO'.repeat(17);
    for(const largo of [TEXTO+cola,TEXTO+cola+' X']){
      c.rev70Recordar(x.mem,{proveedor:x.pv,texto:largo,codigo,ref:'con',upb:1});const r=x.leer(codigo,largo);pregunta(r,'texto largo');
      c.rev84ElegirProducto(r,'con');c.rev70RecordarRevision(x.mem,[r],x.pv);pregunta(x.leer(codigo,largo),'no se guarda recortada');
    }
    for(const f of Object.values(x.mem.filas))assert.ok(f.tx.length>=1&&f.tx.length<=220&&f.pv.length<=160&&f.ref.length<=120&&f.upb>=1&&f.usos>=1);
  });
}
