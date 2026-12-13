// Asociaciones guardadas por nombre que se recuperan cuando la factura trae CUIT: recorrido completo en la pantalla.
// Sin backend ni IA: el arnés bloquea toda red externa. Catálogo y facturas ficticios.
process.env.PW||='C:/Users/valen/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright';
process.env.CHROME||='C:/Program Files/Google/Chrome/Application/chrome.exe';
const assert=require('node:assert/strict');
const {openShadow}=require('./browser-fixture/shadow.cjs');
const CUIT='27129059295',OTRO='27958869709';
const item=(producto,codigo)=>({producto,codigo,cantidad:2,unidadesPorBulto:1,precioUnit:600,subtotal:1200,descuento:0,impuestoFila:0,revisionImporte:{status:'ok'}});
const doc=(nro,producto,codigo,proveedor='Distribuidora Ficticia',cuit=CUIT)=>({proveedor,proveedorCuit:{estado:'valido',cuit},nroComprobante:'0001-'+nro,total:1200,items:[item(producto,codigo)]});

async function probar(width){
  const h=await openShadow({width,height:850}),p=h.page;
  const abrir=d=>p.evaluate(d=>{document.querySelectorAll('.ov').forEach(o=>o.remove());remito=[];productosFacturaPendientes=[];abrirRevisionFactura(d);},d);
  const fila=()=>p.evaluate(()=>{const r=revisionFactura[0];return {prodId:r.prodId,via:r.via,motivo:r.memoriaPorConfirmar,pendiente:!!rev84EstadoRevision(r).pending};});
  const filasMemoria=()=>p.evaluate(()=>Object.fromEntries(Object.entries(rev70LeerMemoria(f3Estado.comercioId).filas).map(([k,f])=>[k,[f.ref,f.upb]])));
  const confirmarCompra=async()=>{await p.click('#okRev');const n=await p.evaluate(()=>db.movs.length);await p.click('#okIng');await p.waitForFunction(n=>db.movs.length>n&&!document.querySelector('#okIng'),n);};
  try{
    await p.evaluate(()=>{
      db.productos=[{id:'vino',nombre:'Vino blanco reserva'},{id:'yerba',nombre:'Yerba suave'}].map(x=>({ean:'',unidad:'unidad',stock:0,costo:100,precio:900,...x}));
      db.movs=[];guardar=()=>Promise.resolve(true);rev70SincronizarMemoria=async()=>null;
      movimiento=(prodId,tipo,cant,motivo,ref,extra)=>{db.movs.push({prodId,tipo,cant,motivo,ref,...extra});};
      const mem=rev70MemoriaVacia();
      rev70Recordar(mem,{proveedor:'Distribuidora Ficticia',texto:'VINO BLANCO',codigo:'1045',ref:'vino',upb:6,modoStock:'manual'});
      rev70Recordar(mem,{proveedor:'Distribuidora Ficticia',texto:'ARTICULO VARIOS',codigo:'2000',ref:'yerba'});
      rev70GuardarMemoria(f3Estado.comercioId,mem);
    });
    const anteriores=await filasMemoria();

    // 1 · Mismo código, texto distinto: recupera el producto y pregunta de nuevo el bulto.
    await abrir(doc('00000001','VINO BLANCO RES CAJA','1045'));
    assert.deepEqual(await fila(),{prodId:'vino',via:'nombre-anterior',motivo:'',pendiente:true});
    assert.equal(await p.locator('#okRev').isEnabled(),false,'no hereda 6 unidades sin confirmación');
    await p.evaluate(()=>{const r=revisionFactura[0];r.stockEditado=true;rev84ElegirStock(r,6);pintarRevision(document.querySelector('#ov'));});
    await confirmarCompra();
    assert.equal(await p.evaluate(()=>db.productos[0].stock),12);
    const despues=await filasMemoria();
    assert.deepEqual(despues[`cuit ${CUIT}|cod:1045`],['vino',6]);
    for(const [k,v] of Object.entries(anteriores))assert.deepEqual(despues[k],v,'la asociación anterior queda igual');

    // 2 · La siguiente factura ya se resuelve por CUIT, aunque el nombre se lea distinto.
    await abrir(doc('00000002','VINO BLANCO RES CAJA','1045','Distrib. Ficticia'));
    assert.equal((await fila()).via,'codigo');

    // 3 · Código de un producto y descripción de otro: la pantalla muestra los dos y espera la decisión.
    await abrir(doc('00000003','ARTICULO VARIOS','1045','Distribuidora Ficticia',OTRO));
    assert.deepEqual(await fila(),{prodId:'',via:'',motivo:'proveedor',pendiente:true},'el mismo nombre ya compró con otro CUIT');
    await p.evaluate(()=>{db.movs=[];});
    await abrir(doc('00000004','ARTICULO VARIOS','1045','Distribuidora Ficticia',OTRO));
    assert.equal((await fila()).motivo,'codigo-texto');
    await p.click('[data-ux-edit="0"]');
    const caja=p.locator('#readerEdit0 .reader-remembered');
    assert.match(await caja.innerText(),/El código y la descripción corresponden a productos distintos/);
    assert.deepEqual(await caja.locator('button').allInnerTexts(),['Vino blanco reserva','Yerba suave']);
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'sin desborde horizontal');
    await caja.getByRole('button',{name:'Yerba suave'}).click();
    assert.equal((await fila()).prodId,'yerba');
    assert.deepEqual(h.errors.filter(m=>m.startsWith('pageerror')),[]);
    console.log(`Memoria por CUIT aprobada a ${width} px`);
  }finally{await h.close();}
}
(async()=>{for(const width of [1366,768,390])await probar(width);})().catch(e=>{console.error(e);process.exitCode=1;});
