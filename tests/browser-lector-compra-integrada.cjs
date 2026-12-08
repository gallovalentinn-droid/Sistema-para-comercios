const assert=require('node:assert/strict');
const {openShadow}=require('./browser-fixture/shadow.cjs');

const comprobante={proveedor:'Distribuidor de prueba',nroComprobante:'0001-00876543',total:1000,
  items:[{producto:'Gaseosa de prueba',codigo:'PR-1',cantidad:2,unidadesPorBulto:1,precioUnit:500,subtotal:1000,descuento:0,impuestoFila:0}]};

async function probar(width){
  const h=await openShadow({width,height:850});
  const p=h.page;
  try{
    await p.evaluate(data=>{
      db.productos=[{id:'p1',ean:'',nombre:'Gaseosa de prueba',unidad:'unidad',stock:0,costo:500,precio:900}];
      db.movs=[];
      window.invoiceSaves=0;
      window.invoiceMemory=[];
      window.invoiceMovimientoReal=movimiento;
      guardar=()=>{if(stockAjustePendienteUX)throw new Error('Ajuste pendiente');invoiceSaves++;return Promise.resolve(true);};
      movimiento=(prodId,tipo,cant,motivo,ref,extra)=>{db.movs.push({prodId,tipo,cant,motivo,ref,...extra});};
      rev70GuardarMemoria=(comercio,memoria)=>{invoiceMemory.push(structuredClone(memoria));};
      rev70SincronizarMemoria=async()=>null;
      window.openFixtureInvoice=(cambios={})=>{
        abrirRevisionFactura({...data,...cambios});
        rev84ElegirProducto(revisionFactura[0],'p1');
        pintarRevision(document.querySelector('#ov'));
      };
      openFixtureInvoice();
    },comprobante);
    await p.getByRole('heading',{name:'Revisá tu factura'}).waitFor();
    await p.click('[data-ux-edit="0"]');
    await p.click('.reader-panel-done');
    await p.click('#okRev');
    await p.getByRole('heading',{name:'Resumen de la compra'}).waitFor();
    assert.equal(await p.evaluate(()=>invoiceMemory.length),0,'Abrir el resumen no guarda asociaciones');
    await p.click('#volverRevFac');
    await p.click('#okRev');
    await p.evaluate(()=>stockAjustePendienteUX={pendiente:true});
    await p.click('#okIng');
    await p.click('#okIng');
    assert.deepEqual(await p.evaluate(()=>[db.productos[0].stock,db.movs.length,invoiceSaves]),[0,0,0],'El ajuste pendiente no deja cambios de una compra fallida');
    await p.evaluate(()=>stockAjustePendienteUX=null);
    await p.click('#okIng');
    await p.waitForFunction(()=>invoiceSaves===1&&invoiceMemory.length===1);
    assert.deepEqual(await p.evaluate(()=>[db.productos[0].stock,db.movs.length,db.movs[0].compraFactura?.comprobante?.numero]),[2,1,'876543']);
    const vencido=await p.evaluate(data=>{
      const key='mc:lector:borrador:v1:'+f3Estado.comercioId+':'+sesion.user.id+':de-prueba-vencido';
      localStorage.setItem(key,JSON.stringify({version:1,at:Date.now()-8*86400000,parsed:data,rows:[{}]}));
      panelIngreso();
      return localStorage.getItem(key);
    },comprobante);
    assert.equal(vencido,null,'Los borradores vencidos se eliminan al abrir el lector');
    assert.equal(await p.locator('[data-ux-resume-draft]').count(),0,'La factura confirmada ya no ofrece su borrador');
    await p.evaluate(()=>openFixtureInvoice({proveedor:'Distribuidor de prueba S.A.',nroComprobante:'A 1-876543'}));
    await p.click('#okRev');
    await p.click('#okIng');
    await p.getByText(/ya se registró/i).waitFor();
    assert.deepEqual(await p.evaluate(()=>[db.productos[0].stock,db.movs.length,invoiceSaves]),[2,1,1]);

    await p.evaluate(()=>{
      panelIngreso();
      abrirRevisionFactura({proveedor:'Distribuidor de prueba',nroComprobante:'0001-00999999',total:1000,items:[
        {producto:'Nuevo de prueba',codigo:'PR-2',cantidad:2,unidadesPorBulto:1,precioUnit:500,subtotal:1000,descuento:0,impuestoFila:0},
      ]});
      rev84ElegirProducto(revisionFactura[0],'__nuevo__');
      Object.assign(revisionFactura[0],{unidadNueva:'unidad',precioVentaNuevo:'900'});
      pintarRevision(document.querySelector('#ov'));
      const final=guardar;
      guardar=()=>{
        guardar=final;
        return Promise.reject(new Error('Fallo local simulado'));
      };
    });
    await p.click('#okRev');
    assert.deepEqual(await p.evaluate(()=>[db.productos.length,invoiceMemory.length]),[1,1]);
    await p.click('#okIng');
    await p.getByRole('button',{name:'Reintentar guardado'}).waitFor();
    assert.deepEqual(await p.evaluate(()=>[db.productos.length,db.movs.length,invoiceMemory.length]),[1,1,1]);
    await p.getByRole('button',{name:'Reintentar guardado'}).click();
    await p.waitForFunction(()=>invoiceSaves===2&&invoiceMemory.length===2);
    assert.deepEqual(await p.evaluate(()=>[db.productos.length,db.productos.at(-1).stock,db.movs.length]),[2,2,2]);
    assert.equal(await p.evaluate(()=>Object.values(invoiceMemory.at(-1).filas).at(-1)?.ref===rev70RefProducto(db.productos.at(-1))),true);

    const paginas=await p.evaluate(()=>{
      const mov={id:'local123',_v4id:'remote456',tipo:'ingreso',motivo:'Compra a proveedor — Distribuidor · Comprobante N-1 · Página 1 (2 × 6u)'};
      const reversion={tipo:'ajuste',motivo:'Anulación de un ingreso cargado por error · Ingreso anulado: remote456'};
      return [compraFacturaRegistrada(claveComprobanteCompra('Distribuidor','N-1',1),[mov]),
        compraFacturaRegistrada(claveComprobanteCompra('Distribuidor','N-1',2),[mov]),
        compraFacturaRegistrada(claveComprobanteCompra('Distribuidor','N-1'),[mov]),
        compraFacturaRegistrada(claveComprobanteCompra('Distribuidor','N-1',1),[{...mov,anulado:true}]),
        compraFacturaRegistrada(claveComprobanteCompra('Distribuidor','N-1',1),[mov,reversion]),
        paginaComprobanteCompra({pagina:1}),paginaComprobanteCompra({pagina:1,paginas:1})];
    });
    assert.deepEqual(paginas,[true,false,true,false,false,1,null]);

    await p.evaluate(()=>{
      panelIngreso();
      openFixtureInvoice({nroComprobante:'0001-duplicado-otra-pestaña'});
      f3Estado.session=null;
      f3Estado.fondoCeroProximoTurno=true;
      f3Estado.fondoCeroProximoTurnoCajaId=f3Estado.cajaId;
      f3Estado.fondoProximoTurnoGeneral=325;
      f3Estado.fondoProximoTurnoCigarros=17;
      movimiento=invoiceMovimientoReal;
      guardar=()=>new Promise((_,reject)=>{window.rechazarCompra=()=>reject(new Error('COMPRA_FACTURA_DUPLICADA'));});
    });
    await p.click('#okRev');
    await p.click('#okIng');
    assert.deepEqual(await p.evaluate(async()=>{
      await f3GuardarEstadoLocal();
      const dbLocal=await abrirIdb();
      const tx=dbLocal.transaction(F1_META_STORE,'readonly');
      const {value}=await idbReq(tx.objectStore(F1_META_STORE).get(F3_META_KEY));
      rechazarCompra();
      return [value.session,value.fondoCeroProximoTurno,value.fondoProximoTurnoGeneral,value.fondoProximoTurnoCigarros];
    }),[null,true,325,17]);
    await p.getByText(/ya se registró/i).waitFor();
    assert.deepEqual(await p.evaluate(()=>[
      db.productos[0].stock,db.movs.length,f3Estado.session,
      f3Estado.fondoCeroProximoTurno,f3Estado.fondoProximoTurnoGeneral,f3Estado.fondoProximoTurnoCigarros,
    ]),[2,2,null,true,325,17]);

    const persistidos=await p.evaluate(async()=>{
      const variantes=[['Distribuidor atómico','0001-00000001'],['Distribuidor atómico S.A.','A 1-1']];
      const cambios=([nombre,numero],ix)=>{
        const id='i-'+ix,compraFactura=claveComprobanteCompra(nombre,numero);
        const motivo='Compra a proveedor — '+nombre+' · Comprobante '+numero;
        return {hayCambios:true,compraFactura,operationId:id,localSeq:1,
          fecha:new Date().toISOString(),puts:[{coleccion:'movs',valor:{id,tipo:'ingreso',motivo,compraFactura,cant:2}}],deletes:[]};
      };
      const respuestas=await Promise.allSettled(variantes.map((v,i)=>persistirCambiosIdb(cambios(v,i))));
      const dbIdb=await abrirIdb();
      const tx=dbIdb.transaction('movs','readonly');
      const movs=await idbReq(tx.objectStore('movs').getAll());
      return [respuestas.filter(r=>r.status==='fulfilled').length,respuestas.find(r=>r.status==='rejected')?.reason?.message,movs.filter(m=>m.id==='i-0'||m.id==='i-1').length];
    });
    assert.deepEqual(persistidos,[1,'COMPRA_FACTURA_DUPLICADA',1]);
    assert.deepEqual(h.errors.filter(message=>message.startsWith('pageerror')),[]);
    console.log(`Compra integrada aprobada a ${width} px`);
  }finally{await h.close();}
}
(async()=>{for(const width of [1366,768,390])await probar(width);})().catch(err=>{console.error(err);process.exitCode=1;});
