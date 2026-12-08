// REV96: extractores reales (OpenAI y Gemini simulados) → pantalla de revisión → factura, con red externa bloqueada.
// Cubre las observaciones R1–R4 de la revisión de 0bc4374 con documentos ficticios.
process.env.PW||='C:/Users/valen/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright';
process.env.CHROME||='C:/Program Files/Google/Chrome/Application/chrome.exe';
const path=require('node:path'),{pathToFileURL}=require('node:url'),assert=require('node:assert/strict');
const {openShadow}=require('./browser-fixture/shadow.cjs');
const row=x=>({producto:'Producto ficticio',codigo:'',descripcion:'',cantidad:1,unidadesPorBulto:1,precioUnit:100,descuento:0,impuestoFila:0,subtotal:100,...x});
const doc=(items,x={})=>({proveedor:'Proveedor ficticio',nroComprobante:'1',total:100,descuentoGlobal:0,saldoAnterior:0,pagosACuenta:0,cuitProveedor:'',cuitCliente:'',items,...x});
(async()=>{
 const mod=f=>import(pathToFileURL(path.join(__dirname,'../supabase/functions/_shared',f)).href);
 const {extractGeminiInvoice}=await mod('f6-invoice-reader.mjs');
 const {extractOpenAIInvoice}=await mod('f6-openai-invoice-reader.mjs');
 const gem=d=>extractGeminiInvoice({status:'completed',steps:[{type:'model_output',content:[{type:'text',text:JSON.stringify(d)}]}]},{reviewMode:true});
 const gpt=d=>extractOpenAIInvoice({status:'completed',output:[{type:'message',role:'assistant',content:[{type:'output_text',text:JSON.stringify(d)}]}]},{reviewMode:true});
 for(const [provider,extract] of [['openai',gpt],['gemini',gem]])for(const width of [1366,390]){
  const h=await openShadow({width}),p=h.page;
  const abrir=d=>p.evaluate(d=>{
   document.querySelectorAll('.ov').forEach(o=>o.remove());
   remito=[];productosFacturaPendientes=[];
   db.productos=[{id:'p',nombre:'Producto ficticio',unidad:'unidad',costo:100,stock:0}];
   abrirRevisionFactura(d);
  },d);
  const ctx=`${provider} ${width}`;
  try{
   // R1: la IA propuso 1600 para «1.500»; la cuenta decide 1500, pero la diferencia no es de separadores.
   const r1=extract(doc([row({cantidad:2,cantidadTexto:'2',precioUnit:1600,precioUnitTexto:'1.500',subtotal:3000,subtotalTexto:'3.000,00'})],{total:3000,totalTexto:'3.000,00'}));
   assert.equal(r1.items[0].cifraDudosa,true,ctx);
   await abrir(r1);await p.selectOption('[data-rev-prod="0"]','p');
   assert.equal(await p.locator('#okRev').isEnabled(),false,`${ctx} R1 bloquea`);
   assert.equal(await p.locator('[data-rev-cifras-aviso="0"]').isVisible(),true);
   assert.match(await p.locator('[data-rev-cifras-aviso="0"]').innerText(),/1\.600 \(leído por la IA\)/);
   await p.click('[data-rev-cifra-opcion="0:precioUnit:1600"]');
   assert.equal(await p.locator('#okRev').isEnabled(),false,`${ctx} R1: 2 × 1600 no da el subtotal impreso, la diferencia sigue a la vista`);
   assert.equal(await p.locator('[data-rev-cifras-aviso]').count(),0,'la duda de la cifra ya está decidida');
   // Cambiar de opinión: corregir el precio en su columna recalcula la cuenta sin pedir otra confirmación.
   await p.fill('[data-rev-costo="0"]','1500');await p.press('[data-rev-costo="0"]','Tab');
   assert.equal(await p.locator('#okRev').isEnabled(),true,`${ctx} R1 la corrección basta`);
   await p.click('#okRev');
   assert.deepEqual(await p.evaluate(()=>remito.map(l=>[l.cant,Number(l.costoU)])),[[2,1500]]);

   // Cifra ambigua sin evidencia: «¿Son 1.000 o 1?», se escribe otro valor a mano.
   const amb=extract(doc([row({precioUnit:1000,precioUnitTexto:'1.000',subtotal:1000,subtotalTexto:'1.000',cantidadTexto:'1'})],{total:1000,totalTexto:'1000'}));
   await abrir(amb);await p.selectOption('[data-rev-prod="0"]','p');
   assert.match(await p.locator('[data-rev-cifras-aviso="0"]').innerText(),/¿Son \$ 1\.000 o \$ 1\?/);
   await p.fill('[data-rev-cifra-valor="0:precioUnit"]','1000');await p.press('[data-rev-cifra-valor="0:precioUnit"]','Tab');
   assert.equal(await p.locator('[data-rev-cifras-aviso="0"]').count(),1,`${ctx} la duda del subtotal sigue pendiente`);
   await p.click('[data-rev-cifra-opcion="0:subtotal:1000"]');
   assert.equal(await p.locator('#okRev').isEnabled(),true);
   await p.click('#okRev');
   assert.deepEqual(await p.evaluate(()=>remito.map(l=>[l.cant,Number(l.costoU),l.totalL])),[[1,1000,'1000.00']]);

   // R2: devolución con importe ambiguo; no concilia hasta decidirlo y la conciliación usa lo decidido.
   const aj=extract(doc([
    row({cantidadTexto:'1',precioUnit:2000,precioUnitTexto:'2000',subtotal:2000,subtotalTexto:'2000'}),
    row({producto:'Devolución ficticia',cantidad:-1,cantidadTexto:'-1',precioUnit:1000,precioUnitTexto:'1.000',subtotal:-1000,subtotalTexto:'-1.000'})
   ],{total:1000,totalTexto:'1000'}));
   assert.equal(aj.items[1].cifraDudosa,true);
   await abrir(aj);await p.selectOption('[data-rev-prod="0"]','p');
   assert.equal(await p.locator('[data-rev-cifras-aviso="1"]').isVisible(),true,`${ctx} R2 el ajuste muestra la duda`);
   assert.equal(await p.locator('#okRev').isEnabled(),false,`${ctx} R2 bloquea`);
   await p.click('[data-rev-cifra-opcion="1:precioUnit:1000"]');await p.click('[data-rev-cifra-opcion="1:subtotal:-1000"]');
   assert.equal(await p.locator('#okRev').isEnabled(),true);
   await p.click('#okRev');
   assert.equal(await p.evaluate(()=>remitoHeader.ajustesTicket),-1000);
   assert.deepEqual(await p.evaluate(()=>remito.map(l=>[l.cant,Number(l.costoU)])),[[1,2000]],'la devolución no cambia stock ni costo');
   // Excluirlo también resuelve, y entonces no cuenta para conciliar.
   await abrir(aj);await p.selectOption('[data-rev-prod="0"]','p');
   await p.check('[data-rev-ajuste="1"] [data-rev-excluir="1"]');
   assert.equal(await p.locator('#okRev').isEnabled(),true);
   await p.click('#okRev');
   assert.equal(await p.evaluate(()=>remitoHeader.ajustesTicket),0);

   // R3: total ilegible con filas inequívocas: se muestra lo impreso y se confirma antes de cargar.
   const ti=extract(doc([row({cantidadTexto:'1',precioUnitTexto:'100,00',subtotalTexto:'100,00'})],{total:100,totalTexto:'1 /00'}));
   assert.equal(ti.totalDudoso,true);
   await abrir(ti);await p.selectOption('[data-rev-prod="0"]','p');
   assert.equal(await p.locator('#okRev').isEnabled(),false,`${ctx} R3 bloquea`);
   assert.match(await p.locator('#okRev').innerText(),/total/);
   assert.match(await p.locator('[data-rev-total-aviso]').innerText(),/«1 \/00»/);
   await p.fill('[data-rev-total-valor]','100,00');await p.press('[data-rev-total-valor]','Tab');
   assert.equal(await p.locator('[data-rev-total-aviso]').count(),0);
   assert.equal(await p.locator('#okRev').isEnabled(),true);
   await p.click('#okRev');
   assert.equal(await p.inputValue('#facTotal'),'100.00');

   // R4: el original llega a la revisión aunque coincida, y se puede consultar.
   const limpia=extract(doc([row({cantidadTexto:'1',precioUnitTexto:'100,00',subtotalTexto:'100,00'})],{totalTexto:'100,00'}));
   assert.equal(limpia.items[0].evidenciaCifras.precioUnit.texto,'100,00');assert.equal(limpia.evidenciaTotal.texto,'100,00');
   await abrir(limpia);await p.selectOption('[data-rev-prod="0"]','p');
   assert.equal(await p.locator('#okRev').isEnabled(),true,`${ctx} una factura sin dudas no pide confirmaciones`);
   await p.locator('[data-rev-impreso="0"] summary').click();
   assert.match(await p.locator('[data-rev-impreso="0"]').innerText(),/Precio unitario: «100,00»/);
   assert.equal(await p.evaluate(()=>revisionFactura[0].evidenciaCifras.subtotal.texto),'100,00');

   // R5: un texto que no es un número no vale cero, no resuelve la duda ni excluye la fila; se avisa junto al campo.
   const inv=extract(doc([row({cantidadTexto:'1',precioUnitTexto:'100,00',subtotalTexto:'100,00'}),row({cantidad:2,cantidadTexto:'2 /',precioUnitTexto:'100,00',subtotal:200,subtotalTexto:'200,00'})],{total:300,totalTexto:'3 /00'}));
   await abrir(inv);await p.selectOption('[data-rev-prod="0"]','p');await p.selectOption('[data-rev-prod="1"]','p');
   const fila1=()=>p.evaluate(()=>({cantidad:revisionFactura[1].cantidad,resuelta:!!revisionFactura[1].cifrasResueltas.cantidad,excluida:!!revisionFactura[1].excluida}));
   for(const [t,msg] of [['abc',/No es un número válido/],['-2',/No puede ser negativo/],['1,000.50',/No es un número válido/],['2 /',/No es un número válido/]]){
    await p.fill('[data-rev-cifra-valor="1:cantidad"]',t);await p.press('[data-rev-cifra-valor="1:cantidad"]','Tab');
    assert.match(await p.locator('[data-rev-cifra-campo="1:cantidad"] [data-rev-error]').innerText(),msg,`${ctx} R5 «${t}»`);
    assert.deepEqual(await fila1(),{cantidad:2,resuelta:false,excluida:false},`${ctx} R5 «${t}» no cambia el estado`);
    assert.equal(await p.locator('#okRev').isEnabled(),false);
   }
   assert.equal(await p.getAttribute('[data-rev-cifra-valor="1:cantidad"]','aria-invalid'),'true');
   // La edición equivalente en la columna tampoco convierte el texto en cero.
   await p.fill('[data-rev-cant="1"]','abc');await p.press('[data-rev-cant="1"]','Tab');
   assert.match(await p.locator('[data-rev-cant="1"] + [data-rev-error]').innerText(),/No es un número válido/);
   assert.deepEqual(await fila1(),{cantidad:2,resuelta:false,excluida:false},`${ctx} R5 columna`);
   await p.fill('[data-rev-total-valor]','abc');await p.press('[data-rev-total-valor]','Tab');
   assert.match(await p.locator('[data-rev-total-aviso] [data-rev-error]').innerText(),/No es un número válido/);
   assert.deepEqual(await p.evaluate(()=>[facturaIA.parsed.total,!!facturaIA.parsed.totalResuelto]),[300,false],`${ctx} R5 total`);
   // Con valores válidos se resuelve y carga las dos filas.
   await p.fill('[data-rev-cifra-valor="1:cantidad"]','2');await p.press('[data-rev-cifra-valor="1:cantidad"]','Tab');
   await p.fill('[data-rev-total-valor]','300');await p.press('[data-rev-total-valor]','Tab');
   assert.equal(await p.locator('[data-rev-error]').count(),0);
   assert.equal(await p.locator('#okRev').isEnabled(),true);
   await p.click('#okRev');
   assert.deepEqual(await p.evaluate(()=>remito.map(l=>[l.cant,l.totalL])),[[3,'300.00']]);

   // R6: descartar el subtotal ilegible es la decisión sobre esa cifra; queda confirmar el importe calculado.
   const sd=extract(doc([row({cantidadTexto:'1',precioUnitTexto:'100,00',subtotal:1000,subtotalTexto:'1 /000'})],{total:100,totalTexto:'100,00'}));
   await abrir(sd);await p.selectOption('[data-rev-prod="0"]','p');
   await p.click('[data-rev-sin-subtotal="0"]');
   assert.equal(await p.locator('[data-rev-cifras-aviso="0"]').count(),0,`${ctx} R6 la duda del subtotal quedó decidida`);
   assert.equal(await p.locator('#okRev').isEnabled(),false,'falta confirmar el importe');
   await p.check('[data-rev-confirmar="0"]');
   assert.equal(await p.locator('#okRev').isEnabled(),true,`${ctx} R6`);
   await p.click('#okRev');
   assert.deepEqual(await p.evaluate(()=>remito.map(l=>[l.cant,l.totalL])),[[1,'100.00']]);
   // Al volver a la revisión no hay que decidir otra vez.
   await p.evaluate(()=>{document.querySelectorAll('.ov').forEach(o=>o.remove());volverARevisionFactura();});
   assert.equal(await p.locator('#okRev').isEnabled(),true,`${ctx} R6 regreso`);
   assert.equal(await p.evaluate(()=>revisionFactura[0].evidenciaCifras.subtotal.texto),'1 /000');

   // R8: partiendo de una fila lista, un valor mal escrito bloquea; repintar no lo borra; volver o corregir lo resuelve.
   const lista=extract(doc([row({cantidadTexto:'1',precioUnitTexto:'100,00',subtotalTexto:'100,00'})],{totalTexto:'100,00'}));
   await abrir(lista);await p.selectOption('[data-rev-prod="0"]','p');
   assert.equal(await p.locator('#okRev').isEnabled(),true,`${ctx} R8 parte lista`);
   await p.fill('[data-rev-cant="0"]','abc');await p.press('[data-rev-cant="0"]','Tab');
   assert.equal(await p.locator('#okRev').isEnabled(),false,`${ctx} R8 bloquea con el error a la vista`);
   assert.equal(await p.inputValue('[data-rev-cant="0"]'),'abc');assert.equal(await p.getAttribute('[data-rev-cant="0"]','aria-invalid'),'true');
   // Otro control repinta la tabla: el error sigue y la carga sigue bloqueada.
   await p.fill('[data-rev-dto="0"]','0,00');await p.press('[data-rev-dto="0"]','Tab');
   assert.equal(await p.inputValue('[data-rev-cant="0"]'),'abc',`${ctx} R8 el repintado no borra lo escrito`);
   assert.match(await p.locator('[data-rev-cant="0"] + [data-rev-error]').innerText(),/No es un número válido/);
   assert.equal(await p.locator('#okRev').isEnabled(),false);
   assert.match(await p.locator('[data-rev-prod="0"]').locator('xpath=ancestor::tr').innerText(),/Corregí el valor mal escrito/);
   await p.click('[data-rev-restaurar="0:cantidad"]');
   assert.equal(await p.inputValue('[data-rev-cant="0"]'),'1');assert.equal(await p.locator('#okRev').isEnabled(),true,`${ctx} R8 volver al anterior`);
   await p.fill('[data-rev-costo="0"]','x1');await p.press('[data-rev-costo="0"]','Tab');
   assert.equal(await p.locator('#okRev').isEnabled(),false);
   await p.click('#okRev',{force:true});assert.deepEqual(await p.evaluate(()=>remito),[],'no se carga con un error a la vista');
   await p.fill('[data-rev-costo="0"]','120');await p.press('[data-rev-costo="0"]','Tab');
   assert.equal(await p.locator('[data-rev-error]').count(),0);
   await p.check('[data-rev-confirmar="0"]').catch(()=>{});
   // 1 × 120 contradice el subtotal impreso de 100: la cuenta sigue controlándose, sin pedir otra confirmación por la corrección.
   assert.equal(await p.locator('#okRev').isEnabled(),false);
   await p.fill('[data-rev-costo="0"]','100');await p.press('[data-rev-costo="0"]','Tab');
   assert.equal(await p.locator('#okRev').isEnabled(),true);
   await p.click('#okRev');
   assert.deepEqual(await p.evaluate(()=>remito.map(l=>[l.cant,l.totalL])),[[1,'100.00']]);

   // R9: saldo con descuento y pago con impuesto: la fila se controla con cantidad × precio, la misma cuenta que concilia.
   for(const [nombre,merc,extra,campo,total,arreglo] of [
    ['SALDO ANTERIOR',200,{precioUnit:500,descuento:100,subtotal:400,subtotalTexto:'400,00'},'deudaTicket',600,'[data-rev-dto="1"]'],
    ['PAGO A CUENTA',1000,{precioUnit:300,impuestoFila:30,subtotal:330,subtotalTexto:'330,00'},'pagosTicket',670,'[data-rev-impuesto="1"]']]){
    const fin=extract(doc([row({precioUnit:merc,subtotal:merc,cantidadTexto:'1',precioUnitTexto:String(merc),subtotalTexto:String(merc)}),row({producto:nombre,cantidadTexto:'1',precioUnitTexto:String(extra.precioUnit),...extra})],{total,totalTexto:String(total)}));
    await abrir(fin);await p.selectOption('[data-rev-prod="0"]','p');
    assert.equal(await p.locator('#okRev').isEnabled(),false,`${ctx} R9 ${nombre} no concilia con descuento o impuesto ignorados`);
    assert.match(await p.locator('[data-rev-evidencia="1"] summary').innerText(),/cantidad × precio/);
    await p.fill(arreglo,'0');await p.press(arreglo,'Tab');
    assert.equal(await p.locator('#okRev').isEnabled(),false,`${ctx} R9 ${nombre}: 1 × ${extra.precioUnit} no da ${extra.subtotal}`);
    await p.fill('[data-rev-costo="1"]',String(extra.subtotal));await p.press('[data-rev-costo="1"]','Tab');
    assert.equal(await p.locator('#okRev').isEnabled(),true,`${ctx} R9 ${nombre} cierra`);
    await p.click('#okRev');
    const enc=await p.evaluate(()=>remitoHeader);
    assert.equal(enc[campo],extra.subtotal,`${ctx} R9 ${nombre} concilia con lo controlado`);
    assert.equal(enc.total,merc.toFixed(2),`${ctx} R9 ${nombre} total de mercadería = productos cargados`);
    assert.deepEqual(await p.evaluate(()=>remito.map(l=>[l.cant,l.totalL])),[[1,merc.toFixed(2)]]);
    // Excluirla resuelve y deja de contarla.
    await abrir(fin);await p.selectOption('[data-rev-prod="0"]','p');await p.check('[data-rev-excluir="1"]');
    assert.equal(await p.locator('#okRev').isEnabled(),true);await p.click('#okRev');
    assert.equal(await p.evaluate(c=>remitoHeader[c],campo),0);
   }

   // R10: el impuesto de un producto admite signo (como lo entrega el servidor); descuento, cantidad y precio no.
   const imp=extract(doc([row({cantidadTexto:'1',precioUnitTexto:'100,00',impuestoFila:-20,subtotal:70,subtotalTexto:'70,00'})],{total:70,totalTexto:'70,00'}));
   assert.equal(imp.items[0].impuestoFila,-20);assert.equal(!!imp.items[0].ajuste,false);
   await abrir(imp);await p.selectOption('[data-rev-prod="0"]','p');
   assert.equal(await p.locator('#okRev').isEnabled(),false,`${ctx} R10 100 − 20 no da 70`);
   for(const [sel,valor] of [['[data-rev-dto="0"]','-10'],['[data-rev-cant="0"]','-1'],['[data-rev-costo="0"]','-100']]){
    await p.fill(sel,valor);await p.press(sel,'Tab');
    assert.match(await p.locator(`${sel} + [data-rev-error]`).innerText(),/negativ/i,`${ctx} R10 ${sel} sigue rechazando negativos`);
    assert.equal(await p.locator('#okRev').isEnabled(),false);
    await p.click(`[data-rev-restaurar]`);
   }
   await p.fill('[data-rev-impuesto="0"]','-30');await p.press('[data-rev-impuesto="0"]','Tab');
   assert.equal(await p.locator('[data-rev-error]').count(),0,`${ctx} R10 −30 es válido`);
   assert.equal(await p.locator('#okRev').isEnabled(),true,`${ctx} R10 la corrección cierra la cuenta`);
   await p.click('#okRev');
   assert.deepEqual(await p.evaluate(()=>remito.map(l=>[l.cant,l.totalL])),[[1,'70.00']],`${ctx} R10 importe final`);
   assert.equal(await p.evaluate(()=>Number(remito[0].costoU)),70,`${ctx} R10 costo resultante`);
   // En saldos y pagos un impuesto, aun negativo, sigue pendiente: la conciliación lo ignoraría.
   const impFin=extract(doc([row({precioUnit:200,subtotal:200,cantidadTexto:'1',precioUnitTexto:'200',subtotalTexto:'200'}),row({producto:'SALDO ANTERIOR',cantidadTexto:'1',precioUnitTexto:'500',precioUnit:500,impuestoFila:-50,subtotal:450,subtotalTexto:'450'})],{total:650,totalTexto:'650'}));
   await abrir(impFin);await p.selectOption('[data-rev-prod="0"]','p');
   assert.equal(await p.locator('#okRev').isEnabled(),false,`${ctx} R10 saldo con impuesto negativo sigue pendiente`);
   assert.equal(await p.evaluate(()=>rev84EstadoRevision(revisionFactura[1]).importe.status),'ajenos');
   await p.fill('[data-rev-impuesto="1"]','-60');await p.press('[data-rev-impuesto="1"]','Tab');
   assert.equal(await p.locator('#okRev').isEnabled(),false,`${ctx} R10 cambiar el signo no evita el control de deuda`);

   // R11: descartar el subtotal después de escribirlo mal limpia ese error, sin exigir «Volver a…».
   const sd2=extract(doc([row({cantidadTexto:'1',precioUnitTexto:'100,00',subtotal:1000,subtotalTexto:'1 /000'})],{total:100,totalTexto:'100,00'}));
   await abrir(sd2);await p.selectOption('[data-rev-prod="0"]','p');
   await p.fill('[data-rev-subtotal="0"]','abc');await p.press('[data-rev-subtotal="0"]','Tab');
   assert.equal(await p.getAttribute('[data-rev-subtotal="0"]','aria-invalid'),'true');
   await p.fill('[data-rev-costo="0"]','x');await p.press('[data-rev-costo="0"]','Tab');
   await p.click('[data-rev-sin-subtotal="0"]');
   assert.equal(await p.inputValue('[data-rev-subtotal="0"]'),'',`${ctx} R11 ya no muestra abc`);
   assert.deepEqual(await p.evaluate(()=>Object.keys(revisionFactura[0].erroresEdicion||{})),['precioUnit'],`${ctx} R11 los otros errores siguen`);
   await p.click('[data-rev-restaurar="0:precioUnit"]');
   await p.check('[data-rev-confirmar="0"]');
   assert.equal(await p.locator('#okRev').isEnabled(),true,`${ctx} R11 descartar + confirmar permite seguir`);
   await p.click('#okRev');
   assert.deepEqual(await p.evaluate(()=>remito.map(l=>[l.cant,l.totalL])),[[1,'100.00']]);
   await p.evaluate(()=>{document.querySelectorAll('.ov').forEach(o=>o.remove());volverARevisionFactura();});
   assert.equal(await p.locator('#okRev').isEnabled(),true,`${ctx} R11 regreso`);
   assert.equal(await p.evaluate(()=>revisionFactura[0].evidenciaCifras.subtotal.texto),'1 /000','conserva la transcripción original');

   // R7: el subtotal decidido de una fila financiera no se ignora: la cuenta tiene que cerrar antes de conciliar.
   for(const [nombre,precio,total,campo] of [['SALDO ANTERIOR',500,1100,'deudaTicket'],['PAGO A CUENTA',500,500,'pagosTicket']]){
    const merc=nombre==='SALDO ANTERIOR'?100:1000;
    const fin=extract(doc([row({precioUnit:merc,subtotal:merc,cantidadTexto:'1',precioUnitTexto:String(merc),subtotalTexto:String(merc)}),row({producto:nombre,precioUnit:precio,precioUnitTexto:'500,00',subtotal:precio,subtotalTexto:'5 /00',cantidadTexto:'1'})],{total,totalTexto:String(total)}));
    await abrir(fin);await p.selectOption('[data-rev-prod="0"]','p');
    await p.fill('[data-rev-cifra-valor="1:subtotal"]','300');await p.press('[data-rev-cifra-valor="1:subtotal"]','Tab');
    assert.equal(await p.locator('#okRev').isEnabled(),false,`${ctx} R7 ${nombre}: 1 × 500 no da 300`);
    assert.match(await p.locator('[data-rev-prod="1"]').locator('xpath=ancestor::tr').innerText(),/El importe no cuadra/);
    await p.fill('[data-rev-costo="1"]','300');await p.press('[data-rev-costo="1"]','Tab');
    assert.equal(await p.locator('#okRev').isEnabled(),true,`${ctx} R7 ${nombre} cierra`);
    await p.click('#okRev');
    const enc=await p.evaluate(()=>remitoHeader);
    assert.equal(enc[campo],300,`${ctx} R7 ${nombre} usa lo decidido`);
    assert.equal(enc.total,(nombre==='SALDO ANTERIOR'?total-300:total+300).toFixed(2));
    assert.deepEqual(await p.evaluate(()=>remito.map(l=>[l.cant,l.totalL])),[[1,merc.toFixed(2)]],'no cambia stock ni costo de la mercadería');
    // Excluirla también resuelve, y entonces no cuenta.
    await abrir(fin);await p.selectOption('[data-rev-prod="0"]','p');
    await p.check('[data-rev-excluir="1"]');
    assert.equal(await p.locator('#okRev').isEnabled(),true);
    await p.click('#okRev');
    assert.equal(await p.evaluate(c=>remitoHeader[c],campo),0,`${ctx} R7 ${nombre} excluida`);
   }

   assert.deepEqual(h.errors.filter(e=>e.startsWith('pageerror:')),[]);
   console.log(`REV96 cifras ${ctx}: ok`);
  }finally{await h.close();}
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
