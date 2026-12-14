// Desde la raíz de la rama: node ruta/browser-importar-numeros.cjs
// Catálogo sintético. Solo el servidor local del arnés. Requiere Playwright y Chrome.
const path=require('node:path'),assert=require('node:assert/strict');
process.env.PW||='C:/Users/valen/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright';
process.env.CHROME||='C:/Program Files/Google/Chrome/Application/chrome.exe';
const root=process.cwd(),{openShadow}=require(path.join(root,'tests/browser-fixture/shadow.cjs')),X=require(path.join(root,'beta/vendor/xlsx-0.18.5.full.min.js'));
async function verificar(width){
 const h=await openShadow({width,height:900}),p=h.page;
 try{
 const ws=X.utils.aoa_to_sheet([['Nombre','Código de barras','Precio de venta','Precio de costo','Stock','Stock mínimo','Stock deseado','Unidad'],
 ['Queso control','07790895000997',1500,1200,1.25,0.25,3.5,'kg'],
 ['Queso formato','07790895001000',1500,1200,1.25,0.25,3.5,'kg']]);
 for(const k of ['C3','D3'])ws[k].z='#,##0';
 for(const k of ['E3','F3','G3'])ws[k].z='0.000';
 const wb=X.utils.book_new();X.utils.book_append_sheet(wb,ws,'Prueba');
 const buffer=X.write(wb,{type:'buffer',bookType:'xlsx'});
 await p.evaluate(async()=>{db.productos=[];db.ventas=[];db.movs=[];await guardar();vista='productos';render();panelImportar()});
 await p.setInputFiles('#impFile',{name:'sintetico.xlsx',mimeType:'application/octet-stream',buffer:Buffer.from(buffer)});
 await p.waitForSelector('#impPreview tbody tr');
 const vista=await p.locator('#impPreview tbody tr').evaluateAll(rs=>rs.map(r=>['Venta','Costo','Stock'].map(k=>r.querySelector('[data-label="'+k+'"]').innerText.trim())));
 await p.click('#okImp');await p.getByRole('button',{name:'Importar',exact:true}).click();await p.waitForFunction(()=>!document.querySelector('#okImp'));
 const guardado=await p.evaluate(()=>db.productos.map(x=>[x.precio,x.costo,x.stock,x.stockMin,x.stockDeseado]));
 console.log(JSON.stringify({width,vista,guardado}));
 assert.deepEqual(guardado,[[1500,1200,1.25,0.25,3.5],[1500,1200,1.25,0.25,3.5]]);
 assert.deepEqual(vista[0],vista[1]);assert.deepEqual(h.errors.filter(x=>x.startsWith('pageerror:')),[]);
 }finally{await h.close()}
}
(async()=>{for(const width of [1366,768,390])try{await verificar(width)}catch(e){console.error(e.message.slice(0,250));process.exitCode=1}})();

