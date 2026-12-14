// REV118: la identidad de maestros (REV114) junto con el importador (REV116) y la memoria de facturas (REV115).
// Nube simulada con las mismas restricciones de producción: clave por id y (comercio, legacy_id) única si no es nula.
'use strict';
process.env.PW||='C:/Users/valen/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright';process.env.CHROME||='C:/Program Files/Google/Chrome/Application/chrome.exe';
const assert=require('node:assert/strict'),XLSX=require('../beta/vendor/xlsx-0.18.5.full.min.js'),{openShadow}=require('./browser-fixture/shadow.cjs');
const COLA='11111111-1111-4111-8111-111111111111',VINO='22222222-2222-4222-8222-222222222222',ANA='33333333-3333-4333-8333-333333333333';
const libro=filas=>{const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(filas),'Hoja1');return Buffer.from(XLSX.write(wb,{type:'buffer',bookType:'xlsx'}));};
function nube({COLA,VINO,ANA}){
  const cid=f3Estado.comercioId,t='2026-12-01T10:00:00.000Z',base={comercio_id:cid,updated_at_device:t,updated_at_server:t,deleted_at:null};
  const T=globalThis.__nube={
    productos:[{...base,id:COLA,legacy_id:null,ean:'7790895000997',nombre:'Cola Prueba Lima 500 ml',rubro:'Bebidas',costo:900,precio:1500,unidad:'unidad'},
      {...base,id:VINO,legacy_id:'p-vino',ean:'0012345678905',nombre:'Vino Prueba 750 ml',rubro:'Bebidas',costo:3200,precio:5000,unidad:'unidad'}],
    clientes:[{...base,id:ANA,legacy_id:null,nombre:'Cliente Prueba',telefono:'1'}],factura_alias_producto:[]};
  const choque=(tabla,f,yo)=>{const r=T[tabla];if(tabla==='factura_alias_producto')return null;
    if(r.some(x=>x!==yo&&x.id===f.id))return {code:'23505',message:`duplicate key value violates unique constraint "${tabla}_pkey"`};
    if(f.legacy_id!=null&&r.some(x=>x!==yo&&x.comercio_id===f.comercio_id&&x.legacy_id===f.legacy_id))return {code:'23505',message:`duplicate key value violates unique constraint "${tabla}_comercio_id_legacy_id_key"`};return null;};
  sb.from=tabla=>{const filtros=[];let accion='select',datos=null,clave=[],uno='';
    const ejecutar=()=>{const r=T[tabla]||(T[tabla]=[]),ok=x=>filtros.every(f=>f(x));let out=[];
      if(accion==='select')out=r.filter(ok);
      if(accion==='update'){out=r.filter(ok);for(const x of out)Object.assign(x,datos,{updated_at_server:new Date().toISOString()});}
      if(accion==='delete'){out=r.filter(ok);T[tabla]=r.filter(x=>!ok(x));}
      if(accion==='insert'||accion==='upsert')for(const f of [].concat(datos)){const ya=accion==='upsert'?r.find(x=>clave.every(k=>x[k]!=null&&x[k]===f[k])):null,e=choque(tabla,f,ya);if(e)return {data:null,error:e};if(ya){Object.assign(ya,f);out.push(ya);}else{r.push({...f});out.push(f);}}
      out=JSON.parse(JSON.stringify(out));
      if(uno==='single'&&out.length!==1)return {data:null,error:{code:'PGRST116',message:'single'}};
      return {data:uno?out[0]||null:out,error:null};};
    const q={select:()=>q,limit:()=>q,order:()=>q,eq:(k,v)=>(filtros.push(x=>x[k]===v),q),is:(k,v)=>(filtros.push(x=>(x[k]??null)===v),q),in:(k,v)=>(filtros.push(x=>v.includes(x[k])),q),
      update:d=>(accion='update',datos=d,q),insert:d=>(accion='insert',datos=d,q),upsert:(d,o={})=>(accion='upsert',datos=d,clave=(o.onConflict||'id').split(','),q),delete:()=>(accion='delete',q),
      maybeSingle:()=>(uno='maybe',q),single:()=>(uno='single',q),then:(ok,mal)=>Promise.resolve().then(ejecutar).then(ok,mal)};return q;};
  // Bajada con las funciones reales de la app, como en un dispositivo que sincronizó.
  globalThis.__bajar=async()=>{f3SuprimirMaestrosAuto++;try{db.productos=T.productos.map(r=>f32MapProducto(r));db.clientes=T.clientes.map(r=>f32MapCliente(r));await guardar();await esperarPersistenciaLocal();}finally{f3SuprimirMaestrosAuto--;}};
  globalThis.__hechas=new Set();
  globalThis.__subir=async()=>{await esperarPersistenciaLocal();const r=[];
    for(const op of (await f3LeerOutbox()).filter(o=>/^maestro_(producto|cliente)_upsert/.test(o.operationType)&&!__hechas.has(o.operationId)).sort((a,b)=>a.localSeq-b.localSeq)){
      __hechas.add(op.operationId);try{await f3EnviarOperacion(op);r.push('ok');}catch(e){r.push((e.code||'')+' '+e.message);}}
    return r;};
}
async function probar(width){
  const h=await openShadow({width,height:width<500?844:900}),p=h.page;
  try{
    await p.evaluate(nube,{COLA,VINO,ANA});
    await p.evaluate(async()=>{db.productos=[];db.clientes=[];db.movs=[];db.ventas=[];await __bajar();});
    const cid=await p.evaluate(()=>f3Estado.comercioId),tabla=t=>p.evaluate(x=>__nube[x],t);
    // 1. Importar una lista que actualiza un producto nacido en la nube, otro nacido en un equipo y agrega uno nuevo.
    await p.evaluate(()=>{vista='productos';render();panelImportar();});
    await p.setInputFiles('#impFile',{name:'lista.xlsx',mimeType:'application/octet-stream',buffer:libro([['Nombre','Código de barras','Precio de venta','Precio de costo','Stock'],['Cola Prueba Lima 500 ml',7790895000997,1800,1100,10],['Vino Prueba 750 ml','0012345678905',5600,3500,10],['Fideo Prueba 500 g',7790895002000,600,400,3]])});
    await p.waitForSelector('#impPreview tbody tr');await p.click('#okImp');await p.getByRole('button',{name:'Importar',exact:true}).click();
    await p.waitForFunction(()=>db.productos.length===3&&!document.querySelector('#okImp'));
    const envios=await p.evaluate(()=>__subir());assert.ok(envios.length>=3,'la importación encola los tres productos');assert.deepEqual([...new Set(envios)],['ok'],'todos los productos importados llegan a la nube');
    let r=await tabla('productos');assert.equal(r.length,3,'sin duplicados');
    const de=id=>r.find(x=>x.id===id);
    assert.deepEqual([de(COLA).precio,de(COLA).costo,de(COLA).legacy_id,de(COLA).ean],[1800,1100,null,'7790895000997']);
    assert.deepEqual([de(VINO).precio,de(VINO).legacy_id,de(VINO).ean],[5600,'p-vino','0012345678905']);
    assert.ok(r.every(x=>x.comercio_id===cid));
    // 2. Cliente nacido en la nube: la edición cae en su misma fila.
    await p.evaluate(async()=>{db.clientes[0].tel='1155550000';db.clientes[0]._syncAt=new Date().toISOString();await guardar();});
    assert.deepEqual([...new Set(await p.evaluate(()=>__subir()))],['ok']);
    const clientes=await tabla('clientes');assert.deepEqual([clientes.length,clientes[0].id,clientes[0].telefono,clientes[0].legacy_id],[1,ANA,'1155550000',null]);
    // 3. Factura: se vincula a mano el producto de la nube y la memoria sube con la identidad canónica.
    const abrir=n=>p.evaluate(n=>{document.querySelectorAll('.ov').forEach(o=>o.remove());remito=[];productosFacturaPendientes=[];abrirRevisionFactura({proveedor:'Distribuidora Prueba',proveedorCuit:{estado:'valido',cuit:'30712345671'},nroComprobante:'0001-'+n,total:1000,items:[{producto:'COLA PRUEBA LIMA 500',codigo:'Z9',cantidad:2,unidadesPorBulto:1,precioUnit:500,subtotal:1000,descuento:0,impuestoFila:0,revisionImporte:{status:'ok'}}]});},n);
    await abrir('00000010');await p.evaluate(v=>{rev84ElegirProducto(revisionFactura[0],db.productos.find(x=>x._v4id===v).id);pintarRevision(document.querySelector('#ov'));},COLA);
    await p.waitForFunction(()=>!document.querySelector('#okRev')?.disabled);await p.click('#okRev');await p.click('#okIng');await p.waitForFunction(v=>db.productos.find(x=>x._v4id===v).stock===12,COLA);await p.waitForFunction(()=>!document.querySelector('#okIng'));await p.waitForTimeout(400);
    assert.ok((await p.evaluate(()=>__subir())).every(x=>x==='ok'),'el costo de la compra también llega');
    await p.evaluate(c=>{enLinea=true;return rev70SincronizarMemoria(c);},cid);
    const alias=await tabla('factura_alias_producto');assert.ok(alias.length>0);assert.ok(alias.every(a=>a.producto_ref===COLA),'la memoria guarda el id de la nube');
    // 4. Otro dispositivo: baja todo de cero y reconoce la misma factura y el mismo código de barras.
    const otro=await p.evaluate(async({cid,COLA})=>{localStorage.removeItem(REV70_ALIAS_LS+cid);db.productos=[];db.clientes=[];await __bajar();await rev70SincronizarMemoria(cid);return db.productos.map(x=>[x._v4id,x.ean,x.precio]).sort();},{cid,COLA});
    assert.equal(otro.length,3);assert.deepEqual(otro.find(x=>x[0]===COLA),[COLA,'7790895000997',1800]);
    await abrir('00000020');assert.equal(await p.evaluate(()=>db.productos.find(x=>x.id===revisionFactura[0].prodId)?._v4id),COLA,'reconoce la segunda compra en el otro dispositivo');
    r=await tabla('productos');assert.equal(r.length,3);assert.deepEqual(h.errors.filter(x=>x.startsWith('pageerror:')),[]);
    console.log(`Identidad, importación y facturas aprobadas a ${width} px`);
  }finally{await h.close();}
}
(async()=>{for(const w of [1366,390])await probar(w);})().catch(e=>{console.error(e.stack||e);process.exitCode=1;});
