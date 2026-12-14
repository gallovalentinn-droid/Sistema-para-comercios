// REV118: el importador (REV116) y el lector de facturas (REV115) juntos. Un producto importado se encuentra al escanearlo y al volver a comprarlo.
'use strict';
process.env.PW||='C:/Users/valen/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright';process.env.CHROME||='C:/Program Files/Google/Chrome/Application/chrome.exe';
const assert=require('node:assert/strict'),XLSX=require('../beta/vendor/xlsx-0.18.5.full.min.js'),{openShadow}=require('./browser-fixture/shadow.cjs');
const FILAS=[['Nombre','Código de barras','Precio de venta','Precio de costo','Stock'],['Cola Prueba Lima 500 ml',7790895000997,1500.5,900.25,12],['Vino Prueba 750 ml','0012345678905',5000,3200,6],['Fideo Prueba 500 g',7790895002000,600,600000,3]];
const archivo=tipo=>{if(tipo==='csv')return Buffer.from(FILAS.map(f=>f.map(c=>typeof c==='number'?String(c).replace('.',','):c).join(';')).join('\r\n'));const ws=XLSX.utils.aoa_to_sheet(FILAS),wb=XLSX.utils.book_new();for(const c of ['C2','D2'])ws[c].z='#,##0';XLSX.utils.book_append_sheet(wb,ws,'Hoja1');return Buffer.from(XLSX.write(wb,{type:'buffer',bookType:tipo==='xls'?'biff8':'xlsx'}));};
const renglon=(producto,codigo,codigoBarras='')=>({producto,codigo,codigoBarras,cantidad:2,unidadesPorBulto:1,precioUnit:500,subtotal:1000,descuento:0,impuestoFila:0,revisionImporte:{status:'ok'}});
async function probar(width,tipo){
  const h=await openShadow({width,height:width<500?844:900}),p=h.page;
  try{
    await p.evaluate(async()=>{db.productos=[];db.movs=[];db.ventas=[];await guardar();rev70SincronizarMemoria=async()=>null;vista='productos';render();panelImportar();});
    await p.setInputFiles('#impFile',{name:'catalogo.'+tipo,mimeType:'application/octet-stream',buffer:archivo(tipo)});await p.waitForSelector('#impPreview tbody tr');
    assert.match(await p.locator('.imp-costos').innerText(),/Revisá el costo de un producto/);await p.click('#okImp');assert.match(await p.locator('#ov').innerText(),/100 veces el precio de venta o más/);
    await p.getByRole('button',{name:'Continuar igualmente',exact:true}).click();await p.waitForFunction(()=>db.productos.length===3&&!document.querySelector('#okImp'));
    assert.deepEqual(await p.evaluate(()=>db.productos.map(x=>[x.ean,x.precio,x.costo,x.stock])),[['7790895000997',1500.5,900.25,12],['0012345678905',5000,3200,6],['7790895002000',600,600000,3]],tipo);
    const id=n=>p.evaluate(x=>db.productos.find(y=>y.nombre.startsWith(x)).id,n),cola=await id('Cola'),vino=await id('Vino');
    const abrir=(nro,items,cuit)=>p.evaluate(d=>{document.querySelectorAll('.ov').forEach(o=>o.remove());remito=[];productosFacturaPendientes=[];abrirRevisionFactura(d);},{proveedor:'Distribuidora Prueba',...(cuit?{proveedorCuit:{estado:'valido',cuit}}:{}),nroComprobante:'0001-'+nro,total:1000*items.length,items});
    const fila=i=>p.evaluate(x=>revisionFactura[x].prodId||'',i);
    // Escaneo: los ceros importados se respetan y Enter elige al dueño del código.
    await abrir('00000001',[renglon('RENGLON ILEGIBLE','A1')]);await p.click('[data-ux-edit="0"]');await p.locator('#readerProductSearch0').focus();await p.keyboard.type('0012345678905');await p.keyboard.press('Enter');await p.waitForTimeout(80);assert.equal(await fila(0),vino);
    // Memoria: se guarda al confirmar una compra y vuelve a servir, con y sin CUIT.
    const CUIT='30712345671';
    for(const [n,cuit] of [['00000010',null],['00000020',CUIT]]){
      await p.evaluate(({cola,cuit,n})=>{abrirRevisionFactura({proveedor:'Distribuidora Prueba',...(cuit?{proveedorCuit:{estado:'valido',cuit}}:{}),nroComprobante:'0001-'+n,total:1000,items:[{producto:'COLA PRUEBA LIMA 500',codigo:'Z9',cantidad:2,unidadesPorBulto:1,precioUnit:500,subtotal:1000,descuento:0,impuestoFila:0,revisionImporte:{status:'ok'}}]});rev84ElegirProducto(revisionFactura[0],cola);pintarRevision(document.querySelector('#ov'));},{cola,cuit,n});
      await p.waitForFunction(()=>!document.querySelector('#okRev')?.disabled);await p.click('#okRev');const stock=await p.evaluate(i=>db.productos.find(x=>x.id===i).stock,cola);await p.click('#okIng');await p.waitForFunction(({i,s})=>db.productos.find(x=>x.id===i).stock===s+2,{i:cola,s:stock});await p.waitForFunction(()=>!document.querySelector('#okIng'));await p.waitForTimeout(400); // la compra termina de guardar y cierra su ventana
      await abrir(n.replace('0','1'),[renglon('COLA PRUEBA LIMA 500','Z9')],cuit);assert.equal(await fila(0),cola,'reconoce la segunda compra '+(cuit?'con':'sin')+' CUIT');
      // Mismo código de artículo con otra variante: pregunta.
      await abrir(n.replace('0','2'),[renglon('COLA PRUEBA NARANJA 500','Z9')],cuit);assert.equal(await p.locator('#okRev').isEnabled(),false,'otra variante no se carga sola');
    }
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(h.errors.filter(x=>x.startsWith('pageerror:')),[]);console.log(`Integración aprobada: ${tipo} a ${width} px`);
  }finally{await h.close();}
}
(async()=>{for(const [w,t] of [[1366,'xlsx'],[1366,'xls'],[390,'csv']])await probar(w,t);})().catch(e=>{console.error(e.stack||e);process.exitCode=1;});
