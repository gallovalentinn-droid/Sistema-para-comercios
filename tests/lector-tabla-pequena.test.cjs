const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {pathToFileURL}=require('node:url');
const candidate=require('node:path').resolve(__dirname,'..');
test('tabla corta en hoja larga se amplía sin seguir las líneas verticales hasta el pie',()=>{
 const html=fs.readFileSync(candidate+'/beta/index.html','utf8');const c={};vm.runInNewContext(html.slice(html.indexOf('function f83RegionFactura('),html.indexOf('async function f83SectoresFactura(')),c);
 const width=400,height=1000,data=new Uint8ClampedArray(width*height*4).fill(255);
 const ink=(x,y)=>{const i=(y*width+x)*4;data[i]=data[i+1]=data[i+2]=30;};
 for(let y=190;y<900;y++)for(const x of [100,200,300])ink(x,y);
 for(let y=200;y<400;y++)for(let x=30;x<370;x++)if(y%14<4&&x%11<7)ink(x,y);
 const r=c.f83RegionFactura({width,height,data});assert.ok(r.y<=200&&r.y>=160);assert.ok(r.y+r.height>=400&&r.y+r.height<500,JSON.stringify(r));
});
test('contrato explicita créditos negativos y el resumen de descuentos ya aplicado',async()=>{
 const m=await import(pathToFileURL(candidate+'/supabase/functions/_shared/f6-openai-invoice-reader.mjs'));
 const req=m.buildOpenAIInvoiceRequest({imageBase64:'AAAA',mediaType:'image/png'});const text=req.input[0].content.filter(c=>c.type==='input_text').map(c=>c.text).join('\n');
 assert.match(text,/descuento nunca es negativo/);assert.match(text,/resumen de descuentos ya aplicados/);
});
test('Unit.Neto se lee como precio final sin volver a descontar la misma tasa',async()=>{
 const m=await import(pathToFileURL(candidate+'/supabase/functions/_shared/f6-openai-invoice-reader.mjs'));
 const req=m.buildOpenAIInvoiceRequest({imageBase64:'AAAA',mediaType:'image/png'});const text=req.input[0].content.filter(c=>c.type==='input_text').map(c=>c.text).join('\n');
 assert.match(text,/Si hay columna Unit\. Neto/);assert.match(text,/precioUnit toma ese neto/);
 const data={proveedor:'Ejemplo',nroComprobante:'prueba',total:6849.42,descuentoGlobal:0,saldoAnterior:0,pagosACuenta:0,items:[{producto:'PLACER MANZANA1500CC',codigo:'',descripcion:'',cantidad:6,unidadesPorBulto:1,precioUnit:1141.57,descuento:0,subtotal:6849.42,impuestoFila:0,cantidadTexto:'6.000',precioUnitTexto:'1.141,57',subtotalTexto:'6.849,42'}]};
 const result=m.extractOpenAIInvoice({status:'completed',output:[{type:'message',role:'assistant',content:[{type:'output_text',text:JSON.stringify(data)}]}]},{reviewMode:true});assert.equal(result.items[0].precioUnit,1141.57);assert.equal(result.items[0].descuento,0);assert.equal(result.items[0].revisionImporte.status,'ok');
});
