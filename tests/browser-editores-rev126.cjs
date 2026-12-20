'use strict';
// REV126 r2: un editor abierto no pisa lo que otro equipo cambió mientras tanto, y un cliente con deuda no se elimina.
// Amplía revision-126-editores.cjs (Codex). La deuda llega como una venta fiada: el saldo se deriva de las ventas,
// así que un saldo puesto a mano en el registro vuelve a 0 en el siguiente cálculo.
process.env.PW||='C:/Users/valen/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright';process.env.CHROME||='C:/Program Files/Google/Chrome/Application/chrome.exe';
const {openShadow}=require('./browser-fixture/shadow.cjs');
const CASOS=process.env.MC_SOLO?process.env.MC_SOLO.split(','):null;
(async()=>{
  const h=await openShadow({width:1366,height:940}),p=h.page;let mal=0,n=0;
  const ver=(ok,t)=>{n++;if(!ok)mal++;console.log((ok?'OK    ':'FALLA ')+t);};
  try{
    await p.evaluate(()=>{
      if(f3Timer)clearInterval(f3Timer);f32DetenerPull();enLinea=false;f3ProcesarOutbox=async()=>false;
      globalThis.T={avisos:[]};aviso=t=>T.avisos.push(String(t));
      T.espera=ms=>new Promise(r=>setTimeout(r,ms));
      T.crear=async(k,x)=>{x={id:crypto.randomUUID(),...x};db[k].push(x);f3AsegurarIdsMaestrosLocales();marcarCambiosSync();await guardarLocal(null,{full:true});return x.id;};
      // Lo que llega de otro equipo: el registro actual con esos campos cambiados.
      T.llega=(k,id,cambio)=>f32AplicarVisible({puts:[{coleccion:k,valor:{...clonarLocal(db[k].find(x=>x.id===id)),...cambio}}]});
      T.fiado=(id,total)=>f32AplicarVisible({puts:[{coleccion:'ventas',valor:{id:crypto.randomUUID(),fecha:new Date().toISOString(),forma:'fiado',clienteId:id,total,items:[],pagos:[]}}]});
      T.poner=(sel,v)=>{const c=document.querySelector(sel);c.value=v;c.dispatchEvent(new Event('input',{bubbles:true}));c.dispatchEvent(new Event('change',{bubbles:true}));};
      T.tocar=async sel=>{document.querySelector(sel).click();await T.espera(250);await esperarPersistenciaLocal();};
      T.ops=async id=>{const v4=id&&Object.values(db).flat().find(x=>x&&x.id===id)?._v4id;return (await f3LeerOutbox()).filter(o=>String(o.operationType).startsWith('maestro_')&&(o.entityId===v4||o.payload?.legacy_id===id));};
      T.disco=async(k,id)=>{const d=await abrirIdb(),tx=d.transaction(k,'readonly');return await idbReq(tx.objectStore(k).get(id));};
      T.conflicto=()=>document.querySelector('.editor-conflicto')?.innerText.replace(/\s+/g,' ')||'';
      T.limpiar=()=>{cerrarModal();T.avisos=[];};
    });
    const correr=async(nombre,f,arg)=>{if(CASOS&&!CASOS.some(c=>nombre.startsWith(c)))return null;await p.evaluate(()=>T.limpiar());return p.evaluate(f,arg);};
    const PROD=`{nombre:'Original',rubro:'Almacén',precio:80,costo:50,stock:3,unidad:'unidad',stockMin:0,stockDeseado:0}`;
    const producto=(nombre,llega,poner,despues='')=>correr(nombre,new Function(`return (async()=>{const id=await T.crear('productos',${PROD});formProducto(id);await T.espera(150);
      ${poner.map(([s,v])=>`T.poner('${s}','${v}');`).join('')}${llega?`T.llega('productos',id,${llega});`:''}
      await T.tocar('#guardarP');${despues}
      const x=prod(id),d=await T.disco('productos',id),o=(await T.ops(id)).at(-1);return {nombre:x.nombre,precio:x.precio,costo:x.costo,disco:[d.nombre,d.precio,d.costo],campos:o?.campos,abierto:!!document.querySelector('#guardarP'),conflicto:T.conflicto(),avisos:T.avisos};})()`));
    const N='Yerba Suave 500 g';let r;
    r=await producto('producto control',null,[['#f_nom',N]]);
    if(r)ver(r.nombre===N&&r.precio===80&&r.costo===50&&String(r.campos)==='nombre',`producto: sin descarga, cambia sólo el nombre → ${JSON.stringify(r)}`);
    r=await producto('producto otro campo','{precio:250,costo:150}',[['#f_nom',N]]);
    if(r)ver(r.nombre===N&&r.precio===250&&r.costo===150&&String(r.disco)===`${N},250,150`&&String(r.campos)==='nombre',`producto: nombre propio, precio y costo ajenos → ${JSON.stringify(r)}`);
    r=await producto('producto nada','{precio:250,costo:150}',[]);
    if(r)ver(r.precio===250&&r.costo===150&&r.campos===undefined,`producto: guardar sin tocar nada no escribe → ${JSON.stringify(r)}`);
    r=await producto('producto mismo campo','{precio:250,costo:150}',[['#f_nom',N],['#f_pre','300']]);
    if(r)ver(r.abierto&&r.nombre==='Original'&&r.precio===250&&/250,00/.test(r.conflicto)&&/300,00/.test(r.conflicto)&&!/Costo/.test(r.conflicto),`producto: mismo precio en los dos, muestra ambos y no guarda → ${JSON.stringify(r)}`);
    r=await producto('producto conflicto mio','{precio:250,costo:150}',[['#f_nom',N],['#f_pre','300']],`await T.tocar('[data-conflicto=mio]');`);
    if(r)ver(!r.abierto&&r.nombre===N&&r.precio===300&&r.costo===150,`producto: «Guardar lo mío» → ${JSON.stringify(r)}`);
    r=await producto('producto conflicto otro','{precio:250,costo:150}',[['#f_nom',N],['#f_pre','300']],`await T.tocar('[data-conflicto=otro]');`);
    if(r)ver(!r.abierto&&r.nombre===N&&r.precio===250&&r.costo===150,`producto: «Dejar lo del otro equipo» conserva el resto de mi edición → ${JSON.stringify(r)}`);
    r=await producto('producto conflicto vuelve','{precio:250}',[['#f_pre','300']],`T.llega('productos',id,{precio:270});await T.tocar('[data-conflicto=mio]');`);
    if(r)ver(r.abierto&&r.precio===270&&/270,00/.test(r.conflicto),`producto: si cambia otra vez antes de decidir, vuelve a preguntar → ${JSON.stringify(r)}`);
    r=await producto('producto mismo valor','{precio:300}',[['#f_pre','300']]);
    if(r)ver(!r.abierto&&r.precio===300,`producto: los dos pusieron el mismo precio, no pregunta → ${JSON.stringify(r)}`);
    r=await correr('producto forma',async()=>{const id=await T.crear('productos',{nombre:'Queso Original',rubro:'Fiambres',precio:80,costo:50,stock:3,unidad:'unidad',stockMin:0,stockDeseado:0});formProducto(id);await T.espera(150);
      document.querySelector('[data-un=kg]').click();T.poner('#f_pre','900');T.llega('productos',id,{precio:250});await T.tocar('#guardarP');return {precio:prod(id).precio,unidad:prod(id).unidad,conflicto:T.conflicto()};});
    if(r)ver(r.precio===250&&r.unidad==='unidad'&&/por peso/.test(r.conflicto),`producto: pasar a peso y precio ajeno se deciden juntos → ${JSON.stringify(r)}`);
    r=await correr('producto suelto',async()=>{const a=await T.crear('productos',{nombre:'Atado Original',rubro:'Cigarrillos',precio:2000,costo:1000,stock:3,unidad:'unidad',stockMin:0,stockDeseado:0}),id=await T.crear('productos',{nombre:'Suelto Original',rubro:'Cigarrillos',precio:150,costo:50,stock:3,unidad:'unidad',stockMin:0,stockDeseado:0,origenId:a,porAtado:20});
      formProducto(id);await T.espera(150);T.poner('#f_nom','Suelto Nuevo');T.llega('productos',id,{precio:180});await T.tocar('#guardarP');const x=prod(id),o=(await T.ops(id)).at(-1);return {nombre:x.nombre,precio:x.precio,costo:x.costo,porAtado:x.porAtado,campos:o.campos,conflicto:T.conflicto()};});
    if(r)ver(r.nombre==='Suelto Nuevo'&&r.precio===180&&r.costo===50&&r.porAtado===20&&String(r.campos)==='nombre',`producto suelto: nombre propio y precio ajeno → ${JSON.stringify(r)}`);

    const cliente=(nombre,cuerpo)=>correr(nombre,new Function(`return (async()=>{const id=await T.crear('clientes',{nombre:'Original',tel:'11111111',saldo:0,alta:new Date().toISOString()});formCliente(id);await T.espera(150);${cuerpo}
      const x=cli(id),o=await T.ops(id);return {existe:!!x,nombre:x?.nombre,tel:x?.tel,saldo:x?.saldo,campos:o.at(-1)?.campos,bajas:o.filter(y=>/delete/.test(y.operationType)).length,todas:(await f3LeerOutbox()).filter(y=>/cliente_delete/.test(y.operationType)).length,conflicto:T.conflicto(),avisos:T.avisos};})()`));
    r=await cliente('cliente otro campo',`T.poner('#c_nom','${N}');T.llega('clientes',id,{tel:'22222222'});await T.tocar('#okC');`);
    if(r)ver(r.nombre===N&&r.tel==='22222222'&&String(r.campos)==='nombre',`cliente: nombre propio, teléfono ajeno → ${JSON.stringify(r)}`);
    r=await cliente('cliente mismo campo',`T.poner('#c_tel','33333333');T.llega('clientes',id,{tel:'22222222'});await T.tocar('#okC');`);
    if(r)ver(r.tel==='22222222'&&/22222222/.test(r.conflicto)&&/33333333/.test(r.conflicto),`cliente: mismo teléfono en los dos, pregunta → ${JSON.stringify(r)}`);
    let bajas=await p.evaluate(async()=>(await f3LeerOutbox()).filter(y=>/cliente_delete/.test(y.operationType)).length);
    r=await cliente('baja editor',`T.fiado(id,500);await T.tocar('#delC');if(document.querySelector('.mod-h h3')?.textContent==='Eliminar cliente')await T.tocar('#okC');`);
    if(r)ver(r.existe&&r.saldo===500&&r.todas===bajas&&r.avisos.some(x=>/debe/.test(x)),`baja: entra un fiado con el editor abierto → ${JSON.stringify(r)}`);
    bajas=await p.evaluate(async()=>(await f3LeerOutbox()).filter(y=>/cliente_delete/.test(y.operationType)).length);
    r=await cliente('baja reemplazo',`T.llega('clientes',id,{tel:'22222222'});T.fiado(id,500);await T.tocar('#delC');if(document.querySelector('.mod-h h3')?.textContent==='Eliminar cliente')await T.tocar('#okC');`);
    if(r)ver(r.existe&&r.saldo===500&&r.todas===bajas&&r.avisos.some(x=>/debe/.test(x)),`baja: además llega el registro del cliente con el editor abierto → ${JSON.stringify(r)}`);
    r=await cliente('baja confirmar',`await T.tocar('#delC');T.fiado(id,500);await T.tocar('#okC');`);
    if(r)ver(r.existe&&r.saldo===500&&r.todas===bajas&&r.avisos.some(x=>/500,00/.test(x)),`baja: entra un fiado con la confirmación abierta → ${JSON.stringify(r)}`);
    bajas=await p.evaluate(async()=>(await f3LeerOutbox()).filter(y=>/cliente_delete/.test(y.operationType)).length);
    r=await cliente('baja control',`await T.tocar('#delC');await T.tocar('#okC');`);
    if(r)ver(!r.existe&&r.todas===bajas+1,`baja: sin deuda se elimina → ${JSON.stringify(r)}`);

    const promo=(nombre,cuerpo)=>correr(nombre,new Function(`return (async()=>{const pid=await T.crear('productos',${PROD});const id=await T.crear('promociones',{nombre:'10% en Original',tipo:'producto',objetivoId:pid,modalidad:'',porcentaje:10,desde:'',hasta:'',activa:true});
      formPromocion(id);await T.espera(150);${cuerpo}const x=db.promociones.find(y=>y.id===id),o=(await T.ops(id)).at(-1);return {pct:x.porcentaje,desde:x.desde,hasta:x.hasta,activa:x.activa,nombre:x.nombre,campos:o?.campos,conflicto:T.conflicto()};})()`));
    r=await promo('promocion otro campo',`T.poner('#pr_hasta','2027-01-31');T.llega('promociones',id,{porcentaje:25,nombre:'25% en Original',activa:false});await T.tocar('#okPromo');`);
    if(r)ver(r.pct===25&&r.hasta==='2027-01-31'&&r.activa===false&&r.nombre==='25% en Original'&&[...r.campos].sort().join()==='desde,hasta',`promoción: fecha propia, porcentaje y pausa ajenos → ${JSON.stringify(r)}`);
    r=await promo('promocion mismo campo',`T.poner('#pr_pct','30');T.llega('promociones',id,{porcentaje:25});await T.tocar('#okPromo');`);
    if(r)ver(r.pct===25&&/25%/.test(r.conflicto)&&/30%/.test(r.conflicto),`promoción: mismo porcentaje en los dos, pregunta → ${JSON.stringify(r)}`);
    r=await promo('promocion fechas',`T.poner('#pr_hasta','2027-01-31');T.llega('promociones',id,{desde:'2027-03-01'});await T.tocar('#okPromo');`);
    if(r)ver(r.desde==='2027-03-01'&&r.hasta===''&&!!r.conflicto,`promoción: fechas que juntas serían inválidas se deciden juntas → ${JSON.stringify(r)}`);

    const combo=(nombre,cuerpo)=>correr(nombre,new Function(`return (async()=>{const a=await T.crear('productos',${PROD}),b=await T.crear('productos',${PROD}),id=await T.crear('combos',{nombre:'Combo Original',items:[{prodId:a,cant:1},{prodId:b,cant:1}],precio:100,activo:true});
      formCombo(id);await T.espera(150);${cuerpo}const x=db.combos.find(y=>y.id===id),o=(await T.ops(id)).at(-1);return {nombre:x.nombre,precio:x.precio,cant:x.items.map(i=>i.cant).join(),activo:x.activo,campos:o?.campos,conflicto:T.conflicto()};})()`));
    r=await combo('combo otro campo',`T.poner('#cb_nom','Combo Nuevo');T.llega('combos',id,{precio:120,activo:false,items:[{prodId:a,cant:2},{prodId:b,cant:1}]});await T.tocar('#guardarCombo');`);
    if(r)ver(r.nombre==='Combo Nuevo'&&r.precio===120&&r.cant==='2,1'&&r.activo===false&&String(r.campos)==='nombre',`combo: nombre propio, precio y componentes ajenos → ${JSON.stringify(r)}`);
    r=await combo('combo precio',`T.poner('#cb_precio','110');T.llega('combos',id,{items:[{prodId:a,cant:2},{prodId:b,cant:1}]});await T.tocar('#guardarCombo');`);
    if(r)ver(r.precio===100&&r.cant==='2,1'&&/Incluye/.test(r.conflicto),`combo: precio propio con componentes ajenos, pregunta → ${JSON.stringify(r)}`);
    r=await combo('combo control',`T.poner('#cb_precio','110');await T.tocar('#guardarCombo');`);
    if(r)ver(r.precio===110&&String(r.campos)==='precio',`combo: sin descarga → ${JSON.stringify(r)}`);
    r=await correr('producto en combo',async()=>{const x={nombre:'Original',rubro:'Almacén',precio:80,costo:50,stock:3,unidad:'unidad',stockMin:0,stockDeseado:0},a=await T.crear('productos',x),b=await T.crear('productos',x);formProducto(a);await T.espera(150);await T.tocar('#borrar');
      f32AplicarVisible({puts:[{coleccion:'combos',valor:{id:crypto.randomUUID(),nombre:'Llegó recién',items:[{prodId:a,cant:1},{prodId:b,cant:1}],precio:100,activo:true}}]});await T.tocar('#okC');return {existe:!!prod(a),avisos:T.avisos};});
    if(r)ver(r.existe,`producto: no se elimina si mientras tanto llegó un combo que lo usa → ${JSON.stringify(r)}`);
  }finally{await h.close();}
  console.log(`${n-mal} de ${n}`);if(mal||!n)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;});
