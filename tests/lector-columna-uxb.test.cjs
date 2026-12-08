const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const reader = '../supabase/functions/_shared/f6-invoice-reader.mjs';

async function readRow(overrides = {}) {
  const {extractGeminiInvoice} = await import(reader);
  const item = {
    producto:'Caldo de prueba x2u', codigo:'0000123', descripcion:'',
    cantidad:2, cantidadTexto:'2', unidadCantidadTexto:'BTO',
    unidadesPorBulto:12, unidadesPorBultoTexto:'12', precioUnit:100,
    precioUnitTexto:'100,00', subtotal:2400.07, subtotalTexto:'2.400,07',
    descuento:0, impuestoFila:0, ...overrides,
  };
  const invoice = {proveedor:'', nroComprobante:'', total:0, totalTexto:'',
    descuentoGlobal:0, saldoAnterior:0, pagosACuenta:0, items:[item]};
  const response = {status:'completed', steps:[{type:'model_output',
    content:[{type:'text', text:JSON.stringify(invoice)}]}]};
  return extractGeminiInvoice(response,{reviewMode:true}).items[0];
}

test('UxB distingue contenido del envase, bultos comprados y precio por unidad', async () => {
  const row = await readRow();
  assert.equal(row.producto,'Caldo de prueba x2u');
  assert.equal(row.unidadesPorBulto,12);
  assert.equal(row.factorPrecioUnitario,12);
  assert.equal(row.bultoColumnaConfirmado,true);
  assert.equal(row.precioUnit,100);
  assert.equal(row.subtotal,2400.07);
  assert.equal(row.revisionImporte.status,'ok');
});

test('UxB conserva el precio por bulto cuando lo confirma el importe impreso', async () => {
  const row = await readRow({subtotal:200, subtotalTexto:'200,00'});
  assert.equal(row.unidadesPorBulto,12);
  assert.equal(row.factorPrecioUnitario,undefined);
  assert.equal(row.bultoColumnaConfirmado,true);
  assert.equal(row.revisionImporte.status,'ok');
});

test('UxB no confirma una celda ilegible, una cantidad en unidades ni un importe incompatible', async () => {
  for(const overrides of [{unidadesPorBultoTexto:'1?'},{unidadCantidadTexto:'UN'},
    {subtotal:1800,subtotalTexto:'1.800,00'},{cantidadTexto:'3'}]) {
    const row = await readRow(overrides);
    assert.equal(row.bultoColumnaConfirmado,undefined);
    assert.equal(row.factorPrecioUnitario,undefined);
  }
});

test('la revisión conserva el importe impreso y carga la cantidad del catálogo elegido', async () => {
  const html = fs.readFileSync(path.join(__dirname,'../beta/index.html'),'utf8');
  const context = vm.createContext({});
  vm.runInContext(html.slice(html.indexOf('/* REV70_EMPAREJADOR_START */'),html.indexOf('/* REV70_MEMORIA_END */')),context);
  const item = await readRow();
  const row = {cantidad:item.cantidad,costoU:item.precioUnit,original:item.producto,porBultoIa:item.unidadesPorBulto,
    porBulto:1,prodId:'test',descuento:0};
  context.rev84PrepararEvidencia(row,item,null,null,0);
  context.rev86AplicarStockAutomatico(row,{id:'test',nombre:'Caldo de prueba individual',unidad:'unidad'});
  assert.equal(context.rev84ControlImporte(row).status,'ok');
  const {unidades,importeCentavos,costoUnitario} = context.rev84CostoFila(row);
  assert.deepEqual([unidades,importeCentavos,costoUnitario],[24,240007,100.0029]);
});
