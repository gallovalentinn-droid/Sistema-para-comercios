const assert = require('node:assert/strict');
const {openShadow} = require('./browser-fixture/shadow.cjs');

async function probar() {
  const {page, close} = await openShadow({width: 1366, height: 580, rol: 'empleado'});
  try {
    await page.evaluate(() => {
      db.productos = Array.from({length: 18}, (_, i) => ({
        id: 'producto-' + i, nombre: 'Alfajor de prueba ' + (i + 1) + ' 50 g',
        unidad: 'unidad', stock: 0, costo: 500, precio: 900,
      }));
      const items = Array.from({length: 42}, (_, i) => ({
        producto: db.productos[i]?.nombre || 'Artículo sin asociar ' + (i + 1),
        codigo: String(10001 + i), cantidad: 2, unidadesPorBulto: 1,
        precioUnit: 500, subtotal: 1000, revisionImporte: 'ok', bultoDesconocido: i >= 18,
      }));
      abrirRevisionFactura({nroComprobante: 'DE-PRUEBA', pagina: 1, paginas: 2,
        comprobanteParcial: true, total: null, items});
    });

    await page.getByText(/Hoja 1 de 2/).waitFor();
    await page.getByRole('button', {name: 'Por revisar 24'}).waitFor();
    const body = page.locator('.reader-v2 .mod-b');
    const list = page.locator('.reader-list');
    const footer = page.getByRole('button', {name: 'Ver resumen'});
    const last = page.locator('.reader-card').last();

    for (const [width, height] of [[1366, 580], [1366, 650], [1280, 500], [1024, 450], [390, 580]]) {
      await page.setViewportSize({width, height});
      await body.evaluate(el => el.scrollTop = 0);
      assert.equal(await list.locator('.reader-card').count(), 42);
      assert(await list.evaluate(el => el.clientHeight > 0), `La lista colapsó en ${width} × ${height}`);
      const area = await body.boundingBox();
      await page.mouse.move(area.x + area.width / 2, area.y + area.height / 2);
      await page.mouse.wheel(0, 10000);
      await page.waitForFunction(() => document.querySelector('.reader-v2 .mod-b').scrollTop > 0);
      const limits = await last.evaluate(el => ({
        end: el.getBoundingClientRect().bottom,
        edge: el.closest('.mod-b').getBoundingClientRect().bottom,
      }));
      assert(limits.end <= limits.edge + 1, `No se puede recorrer la última fila en ${width} × ${height}`);
      const button = await footer.boundingBox();
      assert(button && button.y + button.height <= height, 'El resumen sigue visible al desplazarse');
    }

    await last.getByRole('button').click();
    await page.locator('.reader-inspector:not([data-empty="true"])').waitFor({state: 'visible'});
    await page.keyboard.press('Escape');
    await page.locator('.reader-inspector:not([data-empty="true"])').waitFor({state: 'hidden'});

    await page.setViewportSize({width: 1366, height: 850});
    const box = await list.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, 800);
    await page.waitForFunction(() => document.querySelector('.reader-list').scrollTop > 0);
    assert.equal(await body.evaluate(el => el.scrollTop), 0, 'La lista conserva su scroll en escritorios altos');
  } finally {
    await close();
  }
}

probar().then(() => console.log('Lector: 5 tamaños bajos y escritorio alto verificados')).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
