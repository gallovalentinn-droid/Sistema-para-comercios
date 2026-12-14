'use strict';
// Importación real en pantalla: elegir el archivo, reasignar la columna, confirmar, buscar el producto y usar la plantilla.
process.env.PW||='C:/Users/valen/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright';
process.env.CHROME||='C:/Program Files/Google/Chrome/Application/chrome.exe';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),XLSX=require('../beta/vendor/xlsx-0.18.5.full.min.js');
const {openShadow}=require('./browser-fixture/shadow.cjs');
const libro=filas=>{const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(filas),'Hoja1');return XLSX.write(wb,{type:'buffer',bookType:'xlsx'});};
async function main(width){
  const h=await openShadow({width,height:width<500?844:900}),p=h.page;
  const capture=async n=>{if(process.env.UX_OUTPUT_DIR){fs.mkdirSync(process.env.UX_OUTPUT_DIR,{recursive:true});await p.screenshot({path:path.join(process.env.UX_OUTPUT_DIR,`${width}-${n}.png`)});}};
  const abrir=async(name,buffer)=>{await p.evaluate(()=>panelImportar());await p.setInputFiles('#impFile',{name,mimeType:'application/octet-stream',buffer:Buffer.from(buffer)});await p.waitForSelector('#impPreview tbody tr');};
  const filas=()=>p.locator('#impPreview tbody tr').evaluateAll(l=>l.map(r=>[r.querySelector('[data-label="Código"]').innerText.trim(),r.querySelector('[data-label="Producto"]').innerText,r.querySelector('[data-label="Qué pasa"]').innerText.trim()]));
  const importar=async()=>{await p.click('#okImp');await p.getByRole('button',{name:'Importar',exact:true}).click();await p.waitForFunction(()=>!document.querySelector('#okImp'));};
  const codigos=()=>p.evaluate(()=>db.productos.map(x=>[x.nombre,x.ean]));
  const cerrar=()=>p.evaluate(()=>cerrarModal());
  try{
    await p.evaluate(async()=>{db.productos=[{id:'viejo',nombre:'Yerba Prueba 1 kg',ean:'7.7909E+12',precio:10,costo:5,stock:3,stockBase:3,unidad:'unidad',rubro:''}];db.movs=[];db.ventas=[];await guardar();vista='productos';render();});

    // La columna «Código» es interna; el código de barras está en «Referencia», guardado como número.
    await abrir('catalogo.xlsx',libro([['Nombre','Código','Referencia','Precio de venta','Stock'],['Cola Prueba 500 ml',10,7790895000997,1500,12],['Agua Prueba 1 L',11,'07790895001000',900.5,6],['Yerba Prueba 1 kg',12,7790895002000,3000,3],['Té Prueba',13,12345678905,700,1]]));
    assert.equal((await filas())[0][0],'10');
    await p.selectOption('#imp_ean',{label:'Referencia'});
    let f=await filas();assert.deepEqual(f.map(x=>x[0]),['7790895000997','07790895001000','7790895002000','12345678905']);
    assert.match(f[3][1],/Puede faltar un cero adelante/);assert.doesNotMatch(f[0][1],/cero adelante/);
    // El producto ya cargado con el código roto no se cambia solo: hay que elegir.
    assert.equal(await p.locator('#okImp').isDisabled(),true);await capture('1-columna-reasignada');
    await p.selectOption('[data-imp-resolve="4"]','actualizar:viejo');await importar();
    assert.deepEqual(await codigos(),[['Yerba Prueba 1 kg','7790895002000'],['Cola Prueba 500 ml','7790895000997'],['Agua Prueba 1 L','07790895001000'],['Té Prueba','12345678905']]);
    assert.deepEqual(await p.evaluate(()=>db.productos.slice(1,3).map(x=>[x.precio,x.stock])),[[1500,12],[900.5,6]]);
    await p.fill('#q','7790895000997');await p.waitForFunction(()=>document.querySelectorAll('[data-producto-fila]').length===1);assert.match(await p.locator('[data-producto-fila]').innerText(),/Cola Prueba/);await p.fill('#q','');

    // CSV guardado desde Excel: el código ya perdió dígitos. Se explica y no traba las otras filas.
    await abrir('catalogo.csv','Nombre;Código de barras;Precio de venta\r\nCola Prueba 500 ml;7,79E+12;2000\r\nPan Prueba;123;300\r\n');
    f=await filas();assert.match(f[0][1],/La planilla redondeó el código \(7,79E\+12\)/);assert.equal(f[0][2],'No se importa');assert.equal(f[1][2],'Nuevo');
    const ancho=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);assert.ok(ancho<=0,'desborde '+ancho);await p.locator('#impPreview').scrollIntoViewIfNeeded();await capture('2-codigo-redondeado');
    assert.equal(await p.locator('#okImp').isDisabled(),false);await importar();assert.equal(await p.evaluate(()=>db.productos.find(x=>x.nombre.startsWith('Cola')).precio),1500);assert.equal((await codigos()).length,5);

    // Plantilla: se descarga, se abre de nuevo y sus códigos llegan enteros.
    await p.evaluate(()=>panelImportar());const [bajada]=await Promise.all([p.waitForEvent('download'),p.click('#impPlantilla')]);assert.equal(bajada.suggestedFilename(),'plantilla-productos.xlsx');
    const datos=fs.readFileSync(await bajada.path());await cerrar();await abrir('plantilla-productos.xlsx',datos);f=await filas();assert.equal(f.length,2);for(const x of f){assert.match(x[0],/^\d{13}$/);}assert.match(await p.locator('#impCuerpo').innerText(),/2 filas leídas/);await cerrar();
    // Importes y cantidades: formato de miles, columna reasignada, producto existente, celda vacía, cero y fecha.
    await p.evaluate(async()=>{db.productos=[{id:'q',nombre:'Queso Prueba',ean:'7790895003007',precio:10,costo:800,stock:9,stockBase:9,stockMin:2,stockDeseado:7,unidad:'kg',rubro:''}];db.movs=[];await guardar();render();});
    const ws=XLSX.utils.aoa_to_sheet([['Nombre','Código de barras','Precio de venta','Lista 2','Precio de costo','Stock','Stock mínimo','Stock deseado','Unidad'],['Queso Prueba','7790895003007',1500,1800,'',1.25,0,3.5,'kg'],['Jamón Prueba','7790895004004',1250000,2345.678,1200,0.25,0.5,12.75,'kg'],['Salame Prueba','7790895005001',900,950,700,46145,1,2,'kg']]);
    for(const c of ['C2','D2','C3','D3','E3'])ws[c].z='"$"\\ #,##0';for(const c of ['F2','G2','H2','F3','G3','H3'])ws[c].z='0.000';ws.F4.z='d-mmm';
    const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Hoja1');
    const importes=()=>p.locator('#impPreview tbody tr').evaluateAll(l=>l.map(r=>['Costo','Venta','Stock'].map(k=>r.querySelector(`[data-label="${k}"]`).innerText.trim())));
    for(const [tipo,ext] of [['biff8','xls'],['xlsx','xlsx']]){
      await abrir('precios.'+ext,XLSX.write(wb,{type:'buffer',bookType:tipo}));assert.deepEqual((await importes()).slice(0,2),[['—','$1.500,00','1,25'],['$1.200,00','$1.250.000,00','0,25']],ext);
      await p.selectOption('#imp_precio',{label:'Lista 2'});assert.deepEqual((await importes()).slice(0,2),[['—','$1.800,00','1,25'],['$1.200,00','$2.345,678','0,25']],ext);
      f=await filas();assert.match(f[2][1],/Stock \(celda F4\): la celda tiene una fecha/);assert.equal((await importes())[2][2],'—','una celda inválida no se muestra como cero');assert.equal(f[2][2],'No se importa');await p.locator('#impPreview').scrollIntoViewIfNeeded();await capture('3-importes-'+ext);await importar();
      assert.deepEqual(await p.evaluate(()=>db.productos.map(x=>[x.nombre,x.precio,x.costo,x.stockMin,x.stockDeseado,x.stock])),[['Queso Prueba',1800,800,0,3.5,1.25],['Jamón Prueba',2345.678,1200,0.5,12.75,0.25]],ext);
    }
    // Errores de Excel y porcentajes: se indica la celda, y la fila sana se importa aunque haya otra con nombre ambiguo.
    const we=XLSX.utils.aoa_to_sheet([['Nombre','Código de barras','Precio de venta','Precio de costo','Stock'],['Queso Prueba','999',1500,100,1],['Jamón Prueba','7790895004004',0.25,100,1],[],['Dulce Prueba','7790895006008',990,610,4]]);
    we.D2={t:'e',v:0x2A};we.C3.z='0%';const wbe=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wbe,we,'Hoja1');const antes=await p.evaluate(()=>JSON.stringify([db.productos,db.movs.length]));
    await abrir('errores.xlsx',XLSX.write(wbe,{type:'buffer',bookType:'xlsx'}));f=await filas();
    assert.match(f[0][1],/Precio de costo \(celda D2\): la celda tiene un error de Excel \(#N\/A\)/);assert.match(f[1][1],/Precio de venta \(celda C3\): la celda tiene un porcentaje \(25%\)/);assert.deepEqual(f.map(x=>x[2]),['No se importa','No se importa','Nuevo']);
    assert.deepEqual(await importes(),[['—','$1.500,00','1'],['$100,00','—','1'],['$610,00','$990,00','4']]);assert.deepEqual(await p.locator('#impPreview [data-label="Fila"]').allInnerTexts(),['2','3','5']);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)<=0);await p.locator('#impPreview').scrollIntoViewIfNeeded();await capture('4-errores');await importar();
    assert.deepEqual(await p.evaluate(()=>db.productos.slice(-1).map(x=>[x.nombre,x.precio,x.costo,x.stock])),[['Dulce Prueba',990,610,4]]);assert.equal(await p.evaluate(()=>JSON.stringify([db.productos.slice(0,-1),db.movs.length-1])),antes,'las filas frenadas no cambian nada');
    // Texto con extensión .xls: vale lo escrito, 1.500 son mil quinientos.
    await abrir('sistema.xls',Buffer.from('Nombre\tPrecio de venta\tStock\r\nPan Prueba\t1.500\t1,25\r\n'));assert.deepEqual((await importes())[0],['—','$1.500,00','1,25']);await cerrar();
    // Costo desproporcionado: avisa aunque la fila esté fuera de las primeras diez, se puede revisar sin perder la planilla y no cambia importes.
    await p.evaluate(async()=>{db.productos=[{id:'q',nombre:'Queso Prueba',ean:'500',precio:1500,costo:912375,stock:9,stockBase:9,unidad:'kg',rubro:''}];db.movs=[];await guardar();render();});
    const sanas=Array.from({length:12},(_,i)=>`Galletita ${i+1};${100+i};700;1200;650;1`),csv=['Nombre;Código de barras;Precio de costo;Precio de venta;Lista vieja;Stock',...sanas,'Dulce Prueba;300;912.375;1.500;900;4','Queso Prueba;500;;;;5','Regalo Prueba;301;900;0;;1'].join('\r\n');
    const pills=()=>p.locator('#impPreview .pill.warn').count(),numeros=()=>p.locator('#impPreview [data-label="Fila"]').allInnerTexts(),sinDesborde=async()=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)<=0);
    await abrir('costos.csv',csv);assert.equal(await pills(),2);assert.equal((await numeros()).length,12,'las diez primeras y las dos con aviso');
    assert.match(await p.locator('.imp-costos').innerText(),/Revisá el costo de 2 productos/);assert.match(await p.locator('#impResumen').innerText(),/2 con costo para revisar/);
    const textos=await p.locator('.imp-costo').allInnerTexts();assert.match(textos[0],/\$912\.375,00 es unas 608 veces el precio de venta \(\$1\.500,00\)/);assert.match(textos[1],/Esta fila no cambia ninguno de los dos/);await sinDesborde();
    await p.selectOption('#imp_costo',{label:'Lista vieja'});assert.equal(await pills(),1,'se recalcula');await p.selectOption('#imp_costo',{label:'Precio de costo'});assert.equal(await pills(),2);
    await p.click('#impVerCostos');assert.deepEqual(await numeros(),['14','15']);assert.equal(await p.evaluate(()=>document.activeElement.id),'impVerCostos');await p.locator('#impPreview').scrollIntoViewIfNeeded();await capture('5-costos');
    await p.click('#impVerCostos');assert.equal((await numeros()).length,12);
    await p.click('#okImp');assert.match(await p.locator('#ov .mod-b').innerText(),/Dulce Prueba: costo \$912\.375,00, precio \$1\.500,00 \(unas 608 veces\)/);assert.equal(await p.locator('#okC').innerText(),'Continuar igualmente');await sinDesborde();await capture('6-costos-confirmar');
    await p.getByRole('button',{name:'Revisar',exact:true}).click();assert.deepEqual(await numeros(),['14','15'],'vuelve a la misma planilla');assert.equal(await p.locator('.ov').count(),1);assert.equal(await p.evaluate(()=>db.productos.length),1);await capture('7-costos-revisar');
    await p.click('#okImp');await p.getByRole('button',{name:'Continuar igualmente',exact:true}).click();await p.waitForFunction(()=>!document.querySelector('#okImp')&&db.productos.length===15);
    assert.deepEqual(await p.evaluate(()=>['500','300','301','100'].map(e=>{const x=db.productos.find(y=>y.ean===e);return [x.costo,x.precio,x.stock];})),[[912375,1500,5],[912375,1500,4],[900,0,1],[700,1200,1]]);
    // Con el filtro puesto, una fila que espera una decisión sigue a la vista.
    await abrir('decision.csv',['Nombre;Código de barras;Precio de costo;Precio de venta','Dulce Prueba;399;912.375;1.500','Flan Prueba;398;912.375;1.500'].join('\r\n'));assert.equal(await pills(),1);await p.selectOption('[data-imp-resolve="2"]','nuevo');assert.equal(await pills(),2);
    await p.click('#impVerCostos');await p.selectOption('[data-imp-resolve="2"]','');assert.deepEqual(await numeros(),['2','3']);assert.equal(await pills(),1);assert.equal(await p.locator('#okImp').isDisabled(),true);await cerrar();
    // Sin costos para revisar no aparece nada nuevo y se puede cancelar como siempre.
    await abrir('sanos.csv',['Nombre;Código de barras;Precio de costo;Precio de venta','Té Prueba;302;99,99;1','Café Prueba;303;0;10'].join('\r\n'));assert.equal(await pills(),0);assert.equal(await p.locator('.imp-costos').count(),0);await p.click('#okImp');assert.equal(await p.locator('#okC').innerText(),'Importar');await p.getByRole('button',{name:'Cancelar',exact:true}).click();assert.equal(await p.locator('.ov').count(),0);
    assert.deepEqual(h.errors.filter(x=>x.startsWith('pageerror:')),[]);console.log('Importación aprobada a '+width+' px');
  }catch(e){await capture('fallo').catch(()=>{});throw e;}finally{await h.close();}
}
(async()=>{for(const w of [1366,768,390])await main(w);})().catch(e=>{console.error(e.stack||e);process.exitCode=1;});
