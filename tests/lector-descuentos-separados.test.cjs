const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),vm=require('node:vm'),fs=require('node:fs');
const base=path.resolve(__dirname,'..');
const source={total:78399.93,items:[{cantidad:8,precioUnit:2300,descuento:0,descuentoFila:0,subtotal:18400},{cantidad:12,precioUnit:2999.99,descuento:5999.91,descuentoFila:5999.91,subtotal:35999.88},{cantidad:12,precioUnit:2799.99,descuento:3599.92,descuentoFila:3599.92,subtotal:33599.88}]};
test('descuentos separados conservan subtotal impreso y concilian el costo neto',async()=>{
 const m=await import('file:///'+base+'/supabase/functions/_shared/f6-invoice-review.mjs');
 const doc=structuredClone(source);m.markGrossInvoiceSubtotals(doc.items,doc);
 assert.deepEqual(doc.items.map(i=>!!i.subtotalEsBruto),[false,true,true]);
 assert.deepEqual(doc.items.map(i=>i.subtotal),[18400,35999.88,33599.88]);
 const h=fs.readFileSync(path.join(base,'beta/index.html'),'utf8');const c=vm.createContext({console,setTimeout,clearTimeout});vm.runInContext(h.slice(h.indexOf('/* REV70_EMPAREJADOR_START */'),h.indexOf('/* REV70_MEMORIA_END */')),c);
 const rows=doc.items.map(i=>({...i,_rev84:true,costoU:i.precioUnit,porBulto:1,descuento:i.descuentoFila}));
 assert.deepEqual(rows.map(r=>c.rev84ControlImporte(r).status),['ok','ok','ok']);
 assert.deepEqual(rows.map(r=>c.rev84CostoFila(r).importeCentavos),[1840000,2999997,2999996]);
 rows[1].subtotal=null;assert.ok(Math.abs(c.rev84ControlImporte(rows[1]).expected-29999.97)<.001);assert.equal(c.rev84CostoFila(rows[1]).importeCentavos,2999997);
});
test('un total contradictorio no habilita descuento automático',async()=>{const m=await import('file:///'+base+'/supabase/functions/_shared/f6-invoice-review.mjs');const doc=structuredClone(source);m.markGrossInvoiceSubtotals(doc.items,{...doc,total:80000});assert.ok(doc.items.every(i=>!i.subtotalEsBruto));});
test('redondeo unitario válido conserva el subtotal bruto impreso',async()=>{const m=await import('file:///'+base+'/supabase/functions/_shared/f6-invoice-review.mjs');const rows=[{cantidad:12,precioUnit:33.33,subtotal:400,descuento:40,descuentoFila:40}];m.markGrossInvoiceSubtotals(rows,{total:360});assert.equal(rows[0].subtotalEsBruto,true);assert.equal(rows[0].revisionImporte.status,'ok');});
test('subtotal que ya incluye descuento no se descuenta otra vez',async()=>{const m=await import('file:///'+base+'/supabase/functions/_shared/f6-invoice-review.mjs');const rows=[{cantidad:2,precioUnit:100,descuento:20,descuentoFila:20,subtotal:180,impuestoFila:0}];m.markGrossInvoiceSubtotals(rows,{total:180});assert.ok(!rows[0].subtotalEsBruto);});
test('el descuento resumido en el pie no vuelve a reducir renglones netos',async()=>{
 const {extractGeminiInvoice}=await import('../supabase/functions/_shared/f6-invoice-reader.mjs');
 const item={producto:'Bebida de prueba',codigo:'',descripcion:'',cantidad:8,cantidadTexto:'8',unidadesPorBulto:1,
  precioUnit:12,precioUnitTexto:'12,00',subtotal:96,subtotalTexto:'96,00',descuento:0,impuestoFila:0};
 const doc={proveedor:'',nroComprobante:'',saldoAnterior:0,pagosACuenta:0,total:96.02,totalTexto:'96,02',descuentoGlobal:4,items:[item]};
 const read=changes=>extractGeminiInvoice({status:'completed',steps:[{type:'model_output',content:[
  {type:'text',text:JSON.stringify({...doc,...changes})}]}]},{reviewMode:true});
 const repeated=read({});
 assert.equal(repeated.descuentoGlobal,0);
 assert.equal(repeated.descuentoPieYaAplicado,4);
 assert.equal(repeated.items[0].descuentoGlobalAsignado,0);
 assert.equal(read({total:92,totalTexto:'92,00'}).descuentoGlobal,4);
 assert.equal(read({total:96,totalTexto:''}).descuentoGlobal,4);
 const marked=read({total:106,totalTexto:'106,00',encabezadoPrecioNetoTexto:'Unit. Neto',encabezadoDescuentosPieTexto:'DESCUENTOS APLICADOS'});
 assert.equal(marked.descuentoGlobal,0);
 assert.equal(marked.descuentoPieYaAplicado,4);
 assert.equal(read({total:92,totalTexto:'92,00',encabezadoPrecioNetoTexto:'Unit. Neto',encabezadoDescuentosPieTexto:'DESCUENTOS APLICADOS'}).descuentoGlobal,4);
 const copy={total:92,totalTexto:'92,00',encabezadoPrecioNetoTexto:'Unit. Neto',encabezadoDescuentosPieTexto:'DESCUENTOS APLICADOS'};
 const residual=read({...copy,descuentoPieTexto:'-$ 14,00'});
 assert.equal(residual.descuentoGlobal,0);
 assert.equal(residual.descuentoPieYaAplicado,14);
 assert.equal(residual.descuentoGlobalDudoso,true);
 const separate=read({...copy,descuentoPieTexto:'-$ 14,00',descuentoAdicionalTexto:'4,00'});
 assert.equal(separate.descuentoGlobal,4);
 assert.equal(separate.descuentoPieYaAplicado,14);
 assert.equal(separate.descuentoGlobalDudoso,undefined);
 assert.equal(read({...copy,descuentoPieTexto:'-$ 4,00'}).descuentoGlobal,4);
 assert.equal(read({...copy,total:96,totalTexto:'',descuentoPieTexto:'4,00'}).descuentoGlobal,0);
 assert.equal(read({...copy,total:96,totalTexto:'96,00',descuentoGlobal:0.01,descuentoPieTexto:'0,01'}).descuentoGlobal,0);
 assert.equal(read({total:0,totalTexto:'0,00',pagosACuenta:92,descuentoGlobal:0,descuentoAdicionalTexto:'4,00'}).descuentoGlobal,4);
 assert.equal(read({total:96,totalTexto:'96,00',descuentoGlobal:0,descuentoAdicionalTexto:'4,00'}).descuentoGlobal,0);
 const ambiguous=read({...copy,total:1000,totalTexto:'1.000',descuentoGlobal:999,descuentoPieTexto:'999,00',items:[{...item,
  cantidad:1,cantidadTexto:'1',precioUnit:1000,precioUnitTexto:'1.000,00',subtotal:1000,subtotalTexto:'1.000,00'}]});
 assert.equal(ambiguous.total,1000);
 assert.equal(ambiguous.totalDudoso,true);
 assert.equal(ambiguous.descuentoGlobal,0);
 const deduction=read({total:9000,totalTexto:'9.000,00',descuentoGlobal:0,descuentoAdicionalTexto:'-$ 1.000',items:[{...item,
  cantidad:1,cantidadTexto:'1',precioUnit:10000,precioUnitTexto:'10.000,00',subtotal:10000,subtotalTexto:'10.000,00'}]});
 assert.equal(deduction.descuentoGlobal,1000);
});
test('fragmento X47*473ML no es prueba de un pack de 47',async()=>{const m=await import('file:///'+base+'/supabase/functions/_shared/f6-invoice-review.mjs');assert.equal(m.invoicePackEvidence('DR.LEMON VODKA LATA X47*473ML').count,null);assert.equal(m.invoicePackEvidence('CARAMELOS X47 UNI').count,47);});
test('una hoja de una factura conserva promociones visibles sin repartir el descuento del documento entero',async()=>{
 const {extractGeminiInvoice}=await import('../supabase/functions/_shared/f6-invoice-reader.mjs');
 const item={producto:'Producto de prueba',codigo:'',descripcion:'',cantidad:2,cantidadTexto:'2',
  unidadesPorBulto:1,precioUnit:100,precioUnitTexto:'100,00',subtotal:200,subtotalTexto:'200,00',impuestoFila:0,descuento:0};
 const promo={...item,producto:'Promoción de prueba 10%',precioUnit:-10,precioUnitTexto:'-10,00',subtotal:-20,subtotalTexto:'-20,00'};
 const doc={proveedor:'',nroComprobante:'',paginaTexto:'Hoja:4',total:1250,totalTexto:'1.250,00',
  saldoAnterior:0,pagosACuenta:0,descuentoGlobal:60,items:[item,promo]};
 const parsed=extractGeminiInvoice({status:'completed',steps:[{type:'model_output',content:[{type:'text',text:JSON.stringify(doc)}]}]},{reviewMode:true});
 assert.equal(parsed.pagina,4);
 assert.equal(parsed.comprobanteParcial,true);
 assert.equal(parsed.total,1250);
 assert.equal(parsed.descuentoGlobal,0);
 assert.equal(parsed.descuentoGeneralDocumento,60);
 assert.equal(parsed.items[0].descuentoGlobalAsignado,0);
 assert.equal(parsed.items[1].ajuste,true);
 assert.equal(parsed.items[1].subtotal,-20);
 for(const paginaTexto of ['Folio: 4','Página Nº 1 de 4']){
  const partial={...doc,paginaTexto};
  const response={status:'completed',steps:[{type:'model_output',content:[{type:'text',text:JSON.stringify(partial)}]}]};
  const view=extractGeminiInvoice(response,{reviewMode:true});
  assert.equal(view.comprobanteParcial,true,paginaTexto);
  assert.equal(view.items[0].descuentoGlobalAsignado,0,paginaTexto);
 }
});
test('pack multiplicado por volumen conserva unidades y medida',async()=>{
 const m=await import('file:///'+base+'/supabase/functions/_shared/f6-invoice-review.mjs');assert.equal(m.invoicePackEvidence('CERVEZA LATA 6X473ml').count,6);assert.equal(m.invoicePackEvidence('CAJA 12X1L').count,12);
 const h=fs.readFileSync(path.join(base,'beta/index.html'),'utf8'),c=vm.createContext({console,setTimeout,clearTimeout});vm.runInContext(h.slice(h.indexOf('/* REV70_EMPAREJADOR_START */'),h.indexOf('/* REV70_MEMORIA_END */')),c);
 assert.equal(c.rev86PackTexto('CERVEZA LATA 6X473ml').count,6);const tk=c.rev70Tokens('CERVEZA ISENBECK LATA 6X473ml');assert.equal(tk.packs[0],6);assert.equal(tk.numeros.length,0);assert.equal(c.rev70Presentacion('6X473ml').valor,473);
});
test('la revisión pide confirmar la rebaja dudosa y permite un cero escrito',()=>{
 const html=fs.readFileSync(path.join(base,'beta/index.html'),'utf8');
 const context=vm.createContext({num:Number,numFactura:Number});
 vm.runInContext(html.slice(html.indexOf('/* REV70_EMPAREJADOR_START */'),html.indexOf('/* REV70_MEMORIA_END */')),context);
 const doc={descuentoGlobal:0,descuentoGlobalDudoso:true};
 assert.equal(context.rev84PuedeCargar([],doc).ok,false);
 assert.equal(context.rev84ResolverDescuentoGeneral(doc,[],'abc').ok,false);
 assert.equal(context.rev84PuedeCargar([],doc).ok,false);
 assert.equal(context.rev84ResolverDescuentoGeneral(doc,[],'0').ok,true);
 assert.equal(context.rev84PuedeCargar([],doc).ok,true);
 assert.equal(context.rev78CuentaTicket({total:1250,comprobanteParcial:true},[]).totalMercaderia,0);
});
