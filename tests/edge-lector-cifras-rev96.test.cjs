const test=require('node:test'),assert=require('node:assert/strict');
const numeros=()=>import('../supabase/functions/_shared/f6-invoice-numbers.mjs');
const lector=()=>import('../supabase/functions/_shared/f6-invoice-reader.mjs');
const fila=(o)=>({descuento:0,impuestoFila:0,...o});

test('REV96 gramática estricta: cada cifra admite solo las lecturas que su formato permite',async()=>{
  const {interpretarCifra}=await numeros();
  assert.deepEqual(interpretarCifra('8.844,43'),{estado:'leida',coma:8844.43,punto:null});
  assert.deepEqual(interpretarCifra('58662.136'),{estado:'leida',coma:null,punto:58662.136});
  assert.deepEqual(interpretarCifra('2.000'),{estado:'leida',coma:2000,punto:2});
  assert.deepEqual(interpretarCifra('11.872,00 €'),{estado:'leida',coma:11872,punto:null});
  assert.deepEqual(interpretarCifra('$ 1,234.50'),{estado:'leida',coma:null,punto:1234.5});
  assert.deepEqual(interpretarCifra('10'),{estado:'leida',coma:10,punto:10});
  assert.deepEqual(interpretarCifra('(1.500,00)'),{estado:'leida',coma:-1500,punto:null});
  assert.deepEqual(interpretarCifra('−3,5'),{estado:'leida',coma:-3.5,punto:null});
  for(const x of ['8 /21','1.2.3,4,5','1,23,456','5.00%','','  '])assert.notEqual(interpretarCifra(x).estado,'leida',x);
  assert.equal(interpretarCifra('12.34').estado,'leida'); // punto decimal válido
  assert.equal(interpretarCifra('12.34').coma,null);
  assert.equal(interpretarCifra(null).estado,'ausente');
});

test('REV96 factura con punto decimal: corrige la escala del precio y deja la cantidad 2.000 para revisar',async()=>{
  const {normalizarCifrasFilas}=await numeros();
  // Brahma: cantidad «2.000» sin evidencia propia, precios y subtotales con punto decimal y una rebaja no impresa.
  const r=normalizarCifrasFilas([
    fila({cantidad:2,precioUnit:58662136,subtotal:106710.85,cantidadTexto:'2.000',precioUnitTexto:'58662.136',subtotalTexto:'106710.85'}),
    fila({cantidad:10,precioUnit:38299.26,subtotal:350369.23,cantidadTexto:'10.000',precioUnitTexto:'38299.260',subtotalTexto:'350369.23'}),
  ]);
  assert.equal(r[0].valores.precioUnit,58662.136);
  assert.equal(r[0].evidencia.precioUnit.estado,'corregida');
  assert.equal(r[0].valores.cantidad,2,'se propone la lectura de la IA, una de las dos posibles');
  assert.equal(r[0].evidencia.cantidad.estado,'ambigua');
  assert.deepEqual(r[0].evidencia.cantidad.opciones,[2000,2]);
  assert.equal(r[0].dudosa,true);
  assert.equal(r[1].valores.precioUnit,38299.26);
  assert.deepEqual(r[1].evidencia.precioUnit,{texto:'38299.260',propuesto:38299.26,estado:'coincide'},'el original se conserva aunque coincida');
  assert.equal(r[1].dudosa,true);
});

test('REV96 factura con coma decimal y descuento por fila: todo cuadra, nada queda dudoso',async()=>{
  const {normalizarCifrasFilas}=await numeros();
  const r=normalizarCifrasFilas([
    fila({cantidad:10,precioUnit:840.88,subtotal:8408.8,cantidadTexto:'10',precioUnitTexto:'840,88',subtotalTexto:'8408,80'}),
    fila({cantidad:2,precioUnit:8844.43,descuento:884.44,subtotal:16804.42,cantidadTexto:'2',precioUnitTexto:'8844,43',subtotalTexto:'16804,42'}),
    fila({cantidad:4,precioUnit:11872,subtotal:47488,cantidadTexto:'4',precioUnitTexto:'11.872,00 €',subtotalTexto:'47.488,00 €'}),
  ]);
  r.forEach((x,i)=>{assert.equal(x.dudosa,false,`fila ${i+1}`);assert.ok(Object.values(x.evidencia).every(e=>e.estado==='coincide'),`fila ${i+1}`);});
  assert.deepEqual(r[2].evidencia.precioUnit,{texto:'11.872,00 €',propuesto:11872,estado:'coincide'});
  assert.equal(r[1].valores.subtotal,16804.42);
});

test('REV96 sin evidencia de formato, decide la cuenta de las filas que discriminan; un empate se revisa',async()=>{
  const {normalizarCifrasFilas}=await numeros();
  // Precio «1.500» ambiguo, subtotal con coma decimal: solo 2 × 1500 = 3000 cuadra. La columna toma esa convención.
  const r=normalizarCifrasFilas([
    fila({cantidad:2,precioUnit:1.5,subtotal:3000,cantidadTexto:'2',precioUnitTexto:'1.500',subtotalTexto:'3.000,00'}),
    fila({cantidad:1,precioUnit:2,subtotal:null,cantidadTexto:'1',precioUnitTexto:'2.000',subtotalTexto:null}),
  ]);
  assert.equal(r[0].valores.precioUnit,1500);assert.equal(r[0].evidencia.precioUnit.estado,'corregida');
  assert.equal(r[1].valores.precioUnit,2000,'la columna resuelta se aplica a la fila sin subtotal');
  assert.equal(r[0].dudosa,false);
  // Pero la IA leyó 2 y esta fila no tiene cuenta propia que lo descarte: se pregunta en vez de multiplicar por mil.
  assert.equal(r[1].dudosa,true);assert.deepEqual(r[1].evidencia.precioUnit.opciones,[2000,2]);
  // Formato de columna decidido por otra fila (1.5) y fila coherente con ambas escalas: tampoco se corrige solo.
  const mixta=normalizarCifrasFilas([
    fila({cantidad:1.5,precioUnit:100,subtotal:150,cantidadTexto:'1.5',precioUnitTexto:'100',subtotalTexto:'150.00'}),
    fila({cantidad:2000,precioUnit:10,subtotal:20000,cantidadTexto:'2.000',precioUnitTexto:'10',subtotalTexto:'20.000'}),
  ]);
  assert.equal(mixta[1].dudosa,true);
  assert.equal(mixta[1].evidencia.cantidad.estado,'dudosa');assert.deepEqual(mixta[1].evidencia.cantidad.opciones,[2,2000]);
  // 1 × 1.000 = 1.000 cuadra con las dos lecturas: no prueba la escala.
  const empate=normalizarCifrasFilas([fila({cantidad:1,precioUnit:1000,subtotal:1000,cantidadTexto:'1',precioUnitTexto:'1.000',subtotalTexto:'1.000'})]);
  assert.equal(empate[0].dudosa,true);
  assert.equal(empate[0].evidencia.precioUnit.estado,'ambigua');
  assert.equal(empate[0].evidencia.subtotal.estado,'ambigua');
});

test('REV96 R1: con la columna resuelta, una diferencia que no explican los separadores se revisa',async()=>{
  const {normalizarCifrasFilas}=await numeros();
  // La IA propuso 1600 para «1.500». La cuenta 2 × 1500 = 3000 decide la convención, pero 1600 → 1500 no es escala.
  const r=normalizarCifrasFilas([fila({cantidad:2,precioUnit:1600,subtotal:3000,cantidadTexto:'2',precioUnitTexto:'1.500',subtotalTexto:'3.000,00'})]);
  assert.equal(r[0].valores.precioUnit,1500,'manda la cifra impresa');
  assert.deepEqual(r[0].evidencia.precioUnit,{texto:'1.500',propuesto:1600,estado:'dudosa',opciones:[1500,1600]});
  assert.equal(r[0].dudosa,true);
  // La otra lectura de la misma cifra (1,5) sí es un error de separadores: se corrige sola.
  const sep=normalizarCifrasFilas([fila({cantidad:2,precioUnit:1.5,subtotal:3000,cantidadTexto:'2',precioUnitTexto:'1.500',subtotalTexto:'3.000,00'})]);
  assert.equal(sep[0].evidencia.precioUnit.estado,'corregida');assert.equal(sep[0].dudosa,false);
});

test('REV96 total: conserva el original, revisa lo ilegible y lo que no explican los separadores',async()=>{
  const {normalizarTotal}=await numeros();
  assert.deepEqual(normalizarTotal('100,00',100,100),{valor:100,evidencia:{texto:'100,00',propuesto:100,estado:'coincide'}});
  assert.deepEqual(normalizarTotal('1 /00',100,100),{valor:100,evidencia:{texto:'1 /00',propuesto:100,estado:'ilegible'},dudoso:true});
  assert.deepEqual(normalizarTotal('1.500,00',1600,1500),{valor:1500,evidencia:{texto:'1.500,00',propuesto:1600,estado:'dudosa',opciones:[1500,1600]},dudoso:true});
  assert.equal(normalizarTotal('11.872',11872,11872).evidencia.estado,'coincide','la suma solo elige entre las dos lecturas');
  assert.equal(normalizarTotal('1.000',1000,5000).dudoso,true,'ninguna lectura cerca de la suma: se revisa');
  assert.deepEqual(normalizarTotal('',0,100),{valor:0,evidencia:{texto:'',propuesto:0,estado:'ausente'}});
});

test('REV96 una columna con formatos contradictorios no impone ninguno',async()=>{
  const {normalizarCifrasFilas}=await numeros();
  const r=normalizarCifrasFilas([
    fila({cantidad:1,precioUnit:8844.43,subtotal:8844.43,cantidadTexto:'1',precioUnitTexto:'8.844,43',subtotalTexto:'8844,43'}),
    fila({cantidad:1,precioUnit:58.5,subtotal:58.5,cantidadTexto:'1',precioUnitTexto:'58.50',subtotalTexto:'58.50'}),
    fila({cantidad:1,precioUnit:1200,subtotal:1200,cantidadTexto:'1',precioUnitTexto:'1.200',subtotalTexto:'1200'}),
  ]);
  assert.equal(r[2].evidencia.precioUnit.estado,'ambigua');
  assert.equal(r[2].valores.precioUnit,1200);
  assert.equal(r[2].dudosa,true);
});

test('REV96 marcas manuscritas y diferencias no explicables por la escala no se aceptan en silencio',async()=>{
  const {normalizarCifrasFilas}=await numeros();
  const r=normalizarCifrasFilas([
    fila({cantidad:8,precioUnit:840.88,subtotal:6727.04,cantidadTexto:'8 /21',precioUnitTexto:'840,88',subtotalTexto:'6727,04'}),
    fila({cantidad:6,precioUnit:1120.53,subtotal:6723.18,cantidadTexto:'5',precioUnitTexto:'1120,53',subtotalTexto:'6723,18'}),
  ]);
  assert.equal(r[0].evidencia.cantidad.estado,'ilegible');assert.equal(r[0].valores.cantidad,8);assert.equal(r[0].dudosa,true);
  assert.equal(r[1].evidencia.cantidad.estado,'dudosa');assert.equal(r[1].valores.cantidad,5,'manda la cifra impresa');assert.equal(r[1].dudosa,true);
});

test('REV96 CUIT del emisor: dígito verificador, ausencia y confusión con el comprador',async()=>{
  const {cuitValido,evaluarCuitProveedor}=await numeros();
  assert.equal(cuitValido('30709953482'),true);
  assert.equal(cuitValido('30709953483'),false);
  assert.deepEqual(evaluarCuitProveedor('30-70995348-2','29379994'),{texto:'30-70995348-2',cuit:'30709953482',estado:'valido'});
  assert.equal(evaluarCuitProveedor('30-70995348-3','').estado,'invalido');
  assert.equal(evaluarCuitProveedor('29379994','').estado,'invalido');
  assert.equal(evaluarCuitProveedor('','').estado,'ausente');
  assert.equal(evaluarCuitProveedor('30-70995348-2','30709953482').estado,'dudoso');
});

test('REV96 la lectura en revisión aplica las cifras impresas, el total y el CUIT sin devolver el CUIT del comprador',async()=>{
  const {extractGeminiInvoice}=await lector();
  const factura={proveedor:'Cervecería',nroComprobante:'0002-00845264',total:538261430,totalTexto:'538261.43',descuentoGlobal:0,saldoAnterior:0,pagosACuenta:0,
    cuitProveedor:'30-70995348-2',cuitCliente:'29379994',items:[
      {producto:'CORONA OW X12 710',codigo:'',descripcion:'',cantidad:2,unidadesPorBulto:12,precioUnit:58662136,descuento:0,impuestoFila:0,subtotal:106710.85,cantidadTexto:'2.000',precioUnitTexto:'58662.136',subtotalTexto:'106710.85'},
      {producto:'BRAHMA - X12 1000RET#',codigo:'',descripcion:'',cantidad:10,unidadesPorBulto:12,precioUnit:38299.26,descuento:0,impuestoFila:0,subtotal:350369.23,cantidadTexto:'10.000',precioUnitTexto:'38299.260',subtotalTexto:'350369.23'},
      {producto:'BRAHMA CAN 4X4 710CC',codigo:'',descripcion:'',cantidad:2,unidadesPorBulto:16,precioUnit:43751.306,descuento:0,impuestoFila:0,subtotal:81181.34,cantidadTexto:'2.000',precioUnitTexto:'43751.306',subtotalTexto:'81181.34'},
    ]};
  const out=extractGeminiInvoice({status:'completed',steps:[{type:'model_output',content:[{type:'text',text:JSON.stringify(factura)}]}]},{reviewMode:true});
  assert.equal(out.total,538261.43);assert.equal(out.evidenciaTotal.estado,'corregida');
  assert.equal(out.items[0].precioUnit,58662.136);
  assert.ok(out.items.every(i=>i.cifraDudosa===true),'la cantidad 2.000 / 10.000 se confirma en la revisión');
  assert.ok(out.items.every(i=>i.revisionImporte.status==='mismatch'),'la rebaja no impresa sigue a la vista');
  assert.deepEqual(out.proveedorCuit,{texto:'30-70995348-2',cuit:'30709953482',estado:'valido'});
  assert.doesNotMatch(JSON.stringify(out),/29379994|cuitCliente/);
  // R4: el original y el número de la IA llegan también cuando coinciden con el valor usado.
  assert.deepEqual(out.items[1].evidenciaCifras.subtotal,{texto:'350369.23',propuesto:350369.23,estado:'coincide'});
  assert.deepEqual(out.evidenciaTotal,{texto:'538261.43',propuesto:538261430,estado:'corregida'});
  // Sin modo revisión no cambia nada del contrato anterior.
  const legado=extractGeminiInvoice({status:'completed',steps:[{type:'model_output',content:[{type:'text',text:JSON.stringify({...factura,total:538261.43,items:factura.items.map(i=>({...i,precioUnit:1}))})}]}]});
  assert.equal(legado.proveedorCuit,undefined);assert.equal(legado.items[0].cifraDudosa,undefined);
});

test('REV96 ambos proveedores piden las cifras tal cual y los dos CUIT por separado',async()=>{
  const {buildGeminiInvoiceRequest}=await lector();
  const {buildOpenAIInvoiceRequest}=await import('../supabase/functions/_shared/f6-openai-invoice-reader.mjs');
  const g=buildGeminiInvoiceRequest({imageBase64:'AAAA',mediaType:'image/jpeg',reviewMode:true});
  const o=buildOpenAIInvoiceRequest({imageBase64:'AAAA',mediaType:'image/jpeg'});
  for(const schema of [g.response_format.schema,o.text.format.schema]){
    for(const k of ['cantidadTexto','precioUnitTexto','subtotalTexto'])assert.ok(schema.properties.items.items.required.includes(k),k);
    for(const k of ['totalTexto','cuitProveedor','cuitCliente'])assert.ok(schema.required.includes(k),k);
  }
  assert.ok(Object.keys(o.text.format.schema.properties).every(k=>o.text.format.schema.required.includes(k)),'esquema estricto de OpenAI');
  for(const texto of [g.input[0].text,o.input[0].content[0].text]){assert.match(texto,/EXACTAMENTE como está impresa/);assert.match(texto,/Nunca pongas el del comprador como proveedor/);}
  const sinRevision=buildGeminiInvoiceRequest({imageBase64:'AAAA',mediaType:'image/jpeg'});
  assert.ok(!sinRevision.response_format.schema.required.includes('totalTexto'));
});
