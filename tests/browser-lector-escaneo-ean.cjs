// Escaneo dentro de la revisión de facturas: el lector de códigos escribe como un teclado y termina con Enter.
// Sin backend ni IA: el arnés bloquea toda red externa. Catálogo y factura ficticios.
process.env.PW||='C:/Users/valen/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright';
process.env.CHROME||='C:/Program Files/Google/Chrome/Application/chrome.exe';
const assert=require('node:assert/strict');
const {openShadow}=require('./browser-fixture/shadow.cjs');

const item=(producto,codigo)=>({producto,codigo,cantidad:2,unidadesPorBulto:1,precioUnit:500,subtotal:1000,descuento:0,impuestoFila:0,revisionImporte:{status:'ok'}});
const doc=(nro,items)=>({proveedor:'Distribuidor de prueba',nroComprobante:'0001-'+nro,total:1000*items.length,items});
const CERO='0012345678905',DUPLICADO='7790001000019',ARCHIVADO='7790001000026',NUEVO='7790001000033';

async function probar(width){
  const h=await openShadow({width,height:850}),p=h.page;
  const abrir=(nro,items)=>p.evaluate(d=>{
    document.querySelectorAll('.ov').forEach(o=>o.remove());remito=[];productosFacturaPendientes=[];
    db.productos=structuredClone(window.catalogoPrueba);abrirRevisionFactura(d);
    // Lo que el emparejador hubiera sugerido para ese renglón: nunca es el resultado de un código escaneado.
    revisionFactura.forEach(r=>{r.prodId='';r.origen='';r.candidatos=[{id:'ia',nombre:'Alfajor sugerido'}];});
    pintarRevision(document.querySelector('#ov'));
  },doc(nro,items));
  const buscador=ix=>p.locator('#readerProductSearch'+ix);
  const escanear=async(ix,codigo)=>{await buscador(ix).focus();await p.keyboard.type(codigo);await p.keyboard.press('Enter');await p.waitForTimeout(60);};
  const opciones=ix=>p.locator(`#readerCatalogResults${ix} [role=option]`).evaluateAll(bs=>bs.map(b=>b.firstChild.textContent));
  const fila=ix=>p.evaluate(i=>({prodId:revisionFactura[i].prodId,ean:revisionFactura[i].eanNuevo||''}),ix);
  const listo=()=>p.locator('#okRev').isEnabled();
  try{
    await p.evaluate(c=>{
      window.catalogoPrueba=[
        {id:'cero',ean:c.CERO,nombre:'Vino tinto de prueba'},{id:'sincero',ean:'12345678905',nombre:'Vino blanco de prueba'},
        {id:'ia',ean:'7790001000040',nombre:'Alfajor sugerido'},{id:'dup1',ean:c.DUPLICADO,nombre:'Galletita original'},
        {id:'dup2',ean:c.DUPLICADO,nombre:'Galletita repetida'},{id:'arch',ean:c.ARCHIVADO,nombre:'Yerba archivada',archivadoAt:'2026-01-01T00:00:00.000Z'},
        {id:'corto',ean:'225',nombre:'Pan casero'},{id:'medida',ean:'',nombre:'Gaseosa 225 cola'},{id:'prov',ean:'',nombre:'Fideos guiseros'}
      ].map(x=>({unidad:'unidad',stock:0,costo:500,precio:900,...x}));
      db.movs=[];guardar=()=>Promise.resolve(true);rev70SincronizarMemoria=async()=>null;
    },{CERO,DUPLICADO,ARCHIVADO});

    // 1 · Código exacto: Enter elige ese producto, con sus ceros iniciales, aunque la IA haya sugerido otro.
    await abrir('00000001',[item('RENGLON ILEGIBLE','1045')]);
    await p.click('[data-ux-edit="0"]');
    await buscador(0).focus();await p.keyboard.type(CERO);
    assert.deepEqual(await opciones(0),['Vino tinto de prueba'],'solo aparece el dueño del código');
    await p.keyboard.press('Enter');await p.waitForTimeout(60);
    assert.deepEqual(await fila(0),{prodId:'cero',ean:''});

    // 2 · Código desconocido: no aparece la sugerencia de la IA; se ofrece crear y el código queda a la vista.
    await abrir('00000002',[item('PRODUCTO JAMAS CARGADO','1045')]);
    await p.click('[data-ux-edit="0"]');
    await escanear(0,NUEVO);
    assert.deepEqual(await fila(0),{prodId:'',ean:''},'Enter sobre un código desconocido no elige ni crea');
    assert.deepEqual(await opciones(0),[]);
    assert.match(await p.locator('#readerCatalogResults0').innerText(),new RegExp(NUEVO));
    // Un segundo escaneo reemplaza al anterior en vez de pegarse a continuación.
    await p.keyboard.type(NUEVO);assert.equal(await buscador(0).inputValue(),NUEVO);
    await p.getByRole('button',{name:'Crear producto con el código '+NUEVO}).click();
    assert.deepEqual(await fila(0),{prodId:'__nuevo__',ean:NUEVO});
    assert.equal(await p.locator('[data-rev-ean-nuevo="0"]').inputValue(),NUEVO,'el código se confirma a la vista');
    await p.selectOption('[data-rev-unidad="0"]','unidad');
    await p.fill('[data-rev-precio-venta="0"]','900');await p.dispatchEvent('[data-rev-precio-venta="0"]','change');
    await p.click('.reader-panel-done');await p.click('#okRev');
    assert.deepEqual(await p.evaluate(()=>productosFacturaPendientes.map(x=>x.ean)),[NUEVO]);
    await p.click('#okIng');await p.waitForFunction(()=>db.productos.some(x=>x.nombre==='PRODUCTO JAMAS CARGADO'));
    assert.equal(await p.evaluate(()=>db.productos.find(x=>x.nombre==='PRODUCTO JAMAS CARGADO').ean),NUEVO);

    // 3 · Código repetido en el catálogo: se muestran los dos y Enter no decide.
    await abrir('00000003',[item('GALLETITA','1045')]);
    await p.click('[data-ux-edit="0"]');
    await escanear(0,DUPLICADO);
    assert.deepEqual(await opciones(0),['Galletita original','Galletita repetida']);
    assert.equal((await fila(0)).prodId,'');
    await p.keyboard.press('ArrowDown');await p.keyboard.press('ArrowDown');await p.keyboard.press('Enter');await p.waitForTimeout(60);
    assert.equal((await fila(0)).prodId,'dup2','con flechas la elección es de la persona');

    // 4 · Código de un producto archivado: se avisa y no se ofrece crear un repetido.
    await abrir('00000004',[item('YERBA','1045')]);
    await p.click('[data-ux-edit="0"]');
    await escanear(0,ARCHIVADO);
    assert.match(await p.locator('#readerCatalogResults0').innerText(),/Yerba archivada.*archivado/s);
    assert.equal(await p.locator('#readerEdit0 .reader-create-product').isVisible(),false);
    assert.equal((await fila(0)).prodId,'');

    // 5 · El código del proveedor nunca se toma como código de barras.
    await abrir('00000005',[item('PRODUCTO SIN BARRAS','7790001000057')]);
    await p.click('[data-ux-edit="0"]');
    await p.getByRole('button',{name:'+ Crear este producto'}).click();
    assert.equal(await p.locator('[data-rev-ean-nuevo="0"]').inputValue(),'');
    // Escribir el código de otro producto existente o archivado bloquea y permite usar el existente.
    const escribir=async v=>{await p.fill('[data-rev-ean-nuevo="0"]',v);await p.dispatchEvent('[data-rev-ean-nuevo="0"]','change');};
    await p.selectOption('[data-rev-unidad="0"]','unidad');
    await p.fill('[data-rev-precio-venta="0"]','900');await p.dispatchEvent('[data-rev-precio-venta="0"]','change');
    assert.equal(await listo(),true,'el código de barras es opcional');
    await escribir(ARCHIVADO);
    assert.equal(await listo(),false);
    assert.match(await p.locator('[data-rev-ean-error="0"]').innerText(),/Yerba archivada.*archivado/s);
    await escribir(CERO);
    assert.equal(await listo(),false);
    await p.click('[data-rev-ean-usar="0"]');
    assert.deepEqual(await fila(0),{prodId:'cero',ean:''});

    // 6 · Dos renglones nuevos de la misma factura no pueden quedarse con el mismo código.
    await abrir('00000006',[item('NUEVO UNO','1'),item('NUEVO DOS','2')]);
    await p.evaluate(c=>{revisionFactura.forEach(r=>{rev84ElegirProducto(r,'__nuevo__');Object.assign(r,{unidadNueva:'unidad',precioVentaNuevo:'900',eanNuevo:c});});pintarRevision(document.querySelector('#ov'));},NUEVO);
    assert.equal(await listo(),false);
    await p.evaluate(()=>{revisionFactura[1].eanNuevo='';pintarRevision(document.querySelector('#ov'));});
    assert.equal(await listo(),true);

    // 7 · El borrador conserva el código confirmado.
    await p.evaluate(()=>{const ov=document.querySelector('#ov');ov.querySelector('[data-ux-save-draft]').click();delete revisionFactura[0].eanNuevo;ov.querySelector('[data-ux-restore-draft]').click();});
    assert.equal((await fila(0)).ean,NUEVO);

    // 8 · La búsqueda por nombre sigue igual y un número corto también busca por nombre.
    await abrir('00000008',[item('RENGLON ILEGIBLE','1045')]);
    await p.click('[data-ux-edit="0"]');
    await buscador(0).fill('fideos');
    assert.deepEqual(await opciones(0),['Fideos guiseros']);
    await buscador(0).fill('225');
    assert.deepEqual(await opciones(0),['Pan casero','Gaseosa 225 cola'],'primero el código exacto, después los nombres');
    // Un producto que llegó de otra caja después de pintar la pantalla no se reemplaza por uno de nombre parecido.
    await p.evaluate(()=>{db.productos.find(x=>x.id==='corto').ean='';db.productos.push({id:'tarde',ean:'225',nombre:'Recién llegado',unidad:'unidad',stock:0,costo:1,precio:1});});
    await buscador(0).fill('');await buscador(0).fill('225');await p.keyboard.press('Enter');await p.waitForTimeout(60);
    assert.equal((await fila(0)).prodId,'');
    await buscador(0).fill('zzzz');
    assert.deepEqual(await opciones(0),[],'la sugerencia de la IA no responde a cualquier texto');
    await buscador(0).fill('alfajor');
    assert.deepEqual(await opciones(0),['Alfajor sugerido']);

    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'sin desborde horizontal');
    assert.deepEqual(h.errors.filter(m=>m.startsWith('pageerror')),[]);
    console.log(`Escaneo en la revisión aprobado a ${width} px`);
  }finally{await h.close();}
}
(async()=>{for(const width of [1366,768,390])await probar(width);})().catch(e=>{console.error(e);process.exitCode=1;});
