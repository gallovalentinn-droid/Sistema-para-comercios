// Un código ya confirmado que la factura contradice: con CUIT y sin CUIT, hasta confirmar la compra.
// Sin backend ni IA: el arnés bloquea toda red externa. Catálogo y facturas ficticios.
process.env.PW||='C:/Users/valen/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright';
process.env.CHROME||='C:/Program Files/Google/Chrome/Application/chrome.exe';
const assert=require('node:assert/strict'),path=require('node:path');
const {openShadow}=require('./browser-fixture/shadow.cjs');
const CUIT='27129059295',EAN='7790001000019';

async function probar(width,fiscal){
  const h=await openShadow({width,height:850}),p=h.page;let nro=0;
  const pv=fiscal?'CUIT '+CUIT:'Distribuidora Ficticia',clave=(fiscal?'cuit '+CUIT:'distribuidora ficticia')+'|cod:';
  const abrir=(producto,codigo,extra={})=>p.evaluate(d=>{document.querySelectorAll('.ov').forEach(o=>o.remove());remito=[];productosFacturaPendientes=[];abrirRevisionFactura(d);},
    {proveedor:'Distribuidora Ficticia',proveedorCuit:fiscal?{estado:'valido',cuit:CUIT}:null,nroComprobante:'0001-0000000'+(++nro),total:1200,
     items:[{producto,codigo,cantidad:2,unidadesPorBulto:1,precioUnit:600,subtotal:1200,descuento:0,impuestoFila:0,revisionImporte:{status:'ok'},...extra}]});
  const fila=()=>p.evaluate(()=>{const r=revisionFactura[0];return {prodId:r.prodId,motivo:r.memoriaPorConfirmar,pendiente:!!rev84EstadoRevision(r).pending};});
  const ref=codigo=>p.evaluate(k=>rev70LeerMemoria(f3Estado.comercioId).filas[k]?.ref,clave+codigo);
  const prod=id=>p.evaluate(id=>{const x=db.productos.find(x=>x.id===id);return {stock:x.stock,costo:x.costo};},id);
  const caja=p.locator('#readerEdit0 .reader-remembered');
  const confirmar=async()=>{
    const listo=p.locator('.reader-panel-done');if(await listo.isVisible())await listo.click();
    await p.click('#okRev');const n=await p.evaluate(()=>db.movs.length);await p.click('#okIng');
    await p.waitForFunction(n=>db.movs.length>n&&!document.querySelector('#okIng'),n);
  };
  try{
    await p.evaluate(({pv,EAN})=>{
      db.productos=[{id:'entera',nombre:'Leche Entera 1 L'},{id:'descremada',nombre:'Leche Descremada 1 L',ean:EAN},{id:'naranja',nombre:'Gaseosa Norte Naranja 500 ml'}].map(x=>({ean:'',unidad:'unidad',stock:0,costo:100,precio:900,...x}));
      db.movs=[];guardar=()=>Promise.resolve(true);rev70SincronizarMemoria=async()=>null;
      movimiento=(prodId,tipo,cant,motivo,ref,extra)=>{db.movs.push({prodId,tipo,cant,motivo,ref,...extra});};
      const mem=rev70MemoriaVacia();
      rev70Recordar(mem,{proveedor:pv,texto:'LECHE ENTERA 1 L',codigo:'3000',ref:'entera'});
      rev70Recordar(mem,{proveedor:pv,texto:'GASEOSA NORTE NARANJA 500 ML X6',codigo:'5000',ref:'naranja',upb:6,modoStock:'unidad',packDetectado:6});
      rev70GuardarMemoria(f3Estado.comercioId,mem);
    },{pv,EAN});

    // 1 · Misma descripción y abreviatura: sigue automático.
    for(const texto of ['LECHE ENTERA 1 L','LCHE ENT 1LT']){await abrir(texto,'3000');assert.deepEqual(await fila(),{prodId:'entera',motivo:'',pendiente:false},texto);}

    // 2 · El código trae otra variante: no elige, muestra las dos y el escaneo resuelve.
    await abrir('LECHE DESCREMADA 1 L','3000');
    assert.deepEqual(await fila(),{prodId:'',motivo:'lectura',pendiente:true});
    assert.equal(await p.locator('#okRev').isEnabled(),false);
    await p.click('[data-ux-edit="0"]');
    assert.deepEqual(await caja.locator('button').evaluateAll(bs=>bs.map(b=>b.firstChild.textContent)),['Leche Descremada 1 L','Leche Entera 1 L','Buscar otro producto']);
    await caja.getByRole('button',{name:'Buscar otro producto'}).click();
    await p.keyboard.type(EAN);await p.keyboard.press('Enter');
    assert.equal((await fila()).prodId,'descremada','el escaneo elige el producto');
    assert.equal(await ref('3000'),'entera','la asociación no cambia antes de confirmar');
    await confirmar();
    assert.deepEqual(await prod('descremada'),{stock:2,costo:600});assert.deepEqual(await prod('entera'),{stock:0,costo:100});
    assert.equal(await ref('3000'),'descremada');
    await abrir('LECHE DESCREMADA 1 L','3000');assert.deepEqual(await fila(),{prodId:'descremada',motivo:'',pendiente:false},'confirmado una vez, no vuelve a preguntar');

    // 3 · Variante que todavía no está en el catálogo: muestra lo recordado y permite crearla.
    await abrir('LECHE CHOCOLATADA 1 L','3000');
    assert.deepEqual(await fila(),{prodId:'',motivo:'descripcion',pendiente:true});
    await p.click('[data-ux-edit="0"]');
    assert.equal(await caja.getByRole('button',{name:'Leche Descremada 1 L'}).isVisible(),true);
    const crear=p.locator('#readerEdit0 .reader-create-product');
    assert.equal(await crear.isVisible(),true);await crear.click();
    assert.equal((await fila()).prodId,'__nuevo__');

    // 4 · Misma caja: conserva la decisión. Otra cantidad por caja: conserva el producto y pregunta cómo contarla.
    await abrir('GASEOSA NORTE NARANJA 500 ML X6','5000',{unidadesPorBulto:6,packDetectado:6});
    assert.deepEqual(await fila(),{prodId:'naranja',motivo:'',pendiente:false});assert.equal(await p.evaluate(()=>revisionFactura[0].porBulto),6);
    await abrir('GASEOSA NORTE NARANJA 500 ML X12','5000',{unidadesPorBulto:12,packDetectado:12});
    assert.deepEqual(await fila(),{prodId:'naranja',motivo:'',pendiente:true});
    assert.equal(await p.locator('#okRev').isEnabled(),false);
    await p.click('[data-ux-edit="0"]');
    if(process.env.CAPTURAS)await p.screenshot({path:path.join(process.env.CAPTURAS,`caja-${width}.png`)});
    await p.locator('#readerEdit0 .reader-stock-option').filter({hasText:'24'}).first().click();
    await confirmar();
    assert.deepEqual(await prod('naranja'),{stock:24,costo:50},'2 cajas de 12 a $1.200');

    // 5 · Memoria que dejó mal una versión anterior: se corrige una vez, o se mantiene, y no se vuelve a preguntar.
    await p.evaluate(pv=>{
      db.productos.push(...[{id:'con',nombre:'Agua Norte con gas 500 ml'},{id:'sin',nombre:'Agua Norte sin gas 500 ml'}].map(x=>({ean:'',unidad:'unidad',stock:0,costo:100,precio:900,...x})));
      const mem=rev70LeerMemoria(f3Estado.comercioId);
      for(const codigo of ['7000','7001'])for(const texto of ['AGUA NORTE CON GAS 500 ML','AGUA NORTE SIN GAS 500 ML'])rev70Recordar(mem,{proveedor:pv,texto,codigo,ref:'con'});
      rev70GuardarMemoria(f3Estado.comercioId,mem);
    },pv);
    const heredada=async(codigo,elegir)=>{
      await abrir('AGUA NORTE SIN GAS 500 ML',codigo);
      assert.deepEqual(await fila(),{prodId:'',motivo:'asociacion',pendiente:true});
      assert.equal(await p.locator('#okRev').isEnabled(),false);
      await p.click('[data-ux-edit="0"]');
      assert.match(await caja.innerText(),/Revisemos una asociación anterior[\s\S]*Tu elección se recordará/);
      assert.deepEqual(await caja.locator('button').evaluateAll(bs=>bs.map(b=>b.innerText.replace(/\s*\n\s*/g,' | '))),['Agua Norte sin gas 500 ml','Agua Norte con gas 500 ml | Lo que se cargó antes','Buscar otro producto']);
      assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      if(process.env.CAPTURAS)await p.screenshot({path:path.join(process.env.CAPTURAS,`asociacion-${width}.png`)});
      await caja.getByRole('button',{name:elegir}).click();await confirmar();
      await abrir('AGUA NORTE SIN GAS 500 ML',codigo);
      return fila();
    };
    const movimientos=await p.evaluate(()=>JSON.stringify(db.movs));
    assert.deepEqual(await heredada('7000','Agua Norte con gas 500 ml'),{prodId:'con',motivo:'',pendiente:false},'la mantuvo a propósito');
    // La excepción es de ese artículo: otro código, o ninguno, se vuelve a preguntar.
    for(const codigo of ['9988','']){
      await abrir('AGUA NORTE SIN GAS 500 ML',codigo);
      assert.deepEqual(await fila(),{prodId:'',motivo:'asociacion',pendiente:true},'código «'+codigo+'»');
      assert.equal(await p.locator('#okRev').isEnabled(),false);
    }
    assert.deepEqual(await heredada('7001','Agua Norte sin gas 500 ml'),{prodId:'sin',motivo:'',pendiente:false},'la corrigió');
    await abrir('AGUA NORTE SIN GAS 500 ML','7000');
    assert.deepEqual(await fila(),{prodId:'con',motivo:'',pendiente:false},'cada código conserva su producto');
    assert.deepEqual([await prod('con'),await prod('sin')],[{stock:2,costo:600},{stock:2,costo:600}]);
    assert.ok((await p.evaluate(()=>JSON.stringify(db.movs))).startsWith(movimientos.slice(0,-1)),'las compras anteriores no cambian');
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'sin desborde horizontal');
    assert.deepEqual(h.errors.filter(m=>m.startsWith('pageerror')),[]);
    console.log(`Código conocido ${fiscal?'con':'sin'} CUIT aprobado a ${width} px`);
  }finally{await h.close();}
}
(async()=>{for(const width of [1366,768,390])for(const fiscal of [true,false])await probar(width,fiscal);})().catch(e=>{console.error(e);process.exitCode=1;});
