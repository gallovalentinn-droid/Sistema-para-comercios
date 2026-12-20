'use strict';
// REV126: lo eliminado en un equipo no vuelve por una edición de otro. Dos navegadores de "Aislamiento Uno" contra el
// Supabase de Docker. No corre en la suite: usa el mismo entorno y las mismas cuentas ficticias que
// browser-aislamiento-comercios-docker.cjs y no se detiene en el primer problema, para poder comparar versiones.
//   MC_ENTORNO=<.../entorno-local> MC_WEB_PORT=55395 node tests/browser-eliminaciones-docker.cjs
// MC_SOLO=sin_red,carrera,… corre sólo esas partes.
const fs=require('node:fs'),path=require('node:path');
const {chromium,ENTORNO,URL_APP,LOCAL,UNO,sql,comercios,ingresar,listo,turno,vaciarCola,DOS}=require('./browser-aislamiento-comercios-docker.cjs');
const SOLO=(process.env.MC_SOLO||'').split(',').filter(Boolean),activo=n=>!SOLO.length||SOLO.includes(n);
const TIPOS=['productos','clientes','combos','promociones'];
// Nombre visible de cada registro: las promociones no tienen nombre, se reconocen por el rubro al que apuntan.
const CAMPO={productos:'nombre',clientes:'nombre',combos:'nombre',promociones:'objetivo_texto'};
const LOCALES={productos:'nombre',clientes:'nombre',combos:'nombre',promociones:'objetivoId'};
// El dato que cambia en la edición.
const DATO={productos:'precio',clientes:'telefono',combos:'precio',promociones:'porcentaje'};

(async()=>{
  if(!fs.existsSync(path.join(ENTORNO,'generado/local.json')))throw new Error('Falta MC_ENTORNO');
  await comercios();
  const corrida=Date.now().toString(36),r={comprobaciones:0,problemas:[]};let n=0;
  const marca=t=>`${UNO.marca} ${t} ${corrida}-${++n}`;
  const ver=(ok,texto)=>{r.comprobaciones++;console.log((ok?'OK    ':'FALLA ')+texto);if(!ok)r.problemas.push(texto);return ok;};
  const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true}),errores=[],externas=[];
  const equipo=async()=>{
    const ctx=await browser.newContext({viewport:{width:1366,height:900},locale:'es-AR',timezoneId:'America/Argentina/Buenos_Aires',serviceWorkers:'block'});
    const x={ctx,antes:null,pedidos:[],esperas:{}};
    await ctx.route('**/*',async ruta=>{
      const q=ruta.request(),u=q.url();if(!(LOCAL.test(u)||/^(data|blob):/.test(u))){externas.push(u);return ruta.abort();}
      if(q.method()!=='OPTIONS'&&u.includes('/rest/v1/'))x.pedidos.push(q.method()+' '+new URL(u).pathname.split('/rest/v1/')[1]);
      // `antes` corre entre la consulta y la escritura: deja el servidor cambiado justo antes de que llegue el pedido.
      const a=x.antes;if(a&&a.metodo===q.method()&&a.url.test(u)){x.antes=null;try{a.hacer();}catch(e){errores.push('antes: '+e.message);}}
      return ruta.continue().catch(()=>{});
    });
    x.page=await ctx.newPage();x.page.setDefaultTimeout(40000);x.page.on('pageerror',e=>errores.push(e.message));x.page.on('dialog',d=>d.type()==='beforeunload'?d.accept():d.dismiss());
    await x.page.goto(URL_APP);await ingresar(x.page,UNO);return x;
  };
  const red=async(x,si)=>{await x.ctx.setOffline(!si);await x.page.waitForFunction(si=>enLinea===si,si);};
  const crear=(x,tipo,nombre)=>x.page.evaluate(async({tipo,nombre})=>{
    const base=db.productos.find(p=>/producto base/.test(p.nombre));
    if(tipo==='productos')db.productos.push({id:uid(),nombre,rubro:'Bebidas',unidad:'unidad',precio:100,costo:60,stock:0,stockBase:0,minimo:0,proveedor:'',ean:''});
    if(tipo==='clientes')db.clientes.push({id:uid(),nombre,tel:'100',saldo:0,alta:new Date().toISOString()});
    if(tipo==='combos')db.combos.push({id:uid(),nombre,items:[{prodId:base.id,cant:2}],precio:100,activo:true});
    if(tipo==='promociones')db.promociones.push({id:uid(),creada:new Date().toISOString(),tipo:'categoria',objetivoId:nombre,porcentaje:10,modalidad:'',desde:'',hasta:'',activa:true});
    await guardar();return true;},{tipo,nombre});
  const editar=(x,tipo,nombre,valor)=>x.page.evaluate(async({tipo,nombre,valor,c})=>{const o=db[tipo].find(y=>y[c]===nombre);if(!o)return false;
    if(tipo==='clientes')o.tel=o.telefono=String(valor);else if(tipo==='promociones')o.porcentaje=valor;else o.precio=valor;await guardar();return true;},{tipo,nombre,valor,c:LOCALES[tipo]});
  const eliminar=(x,tipo,nombre)=>x.page.evaluate(async({tipo,nombre,c})=>{db[tipo]=db[tipo].filter(y=>y[c]!==nombre);await guardar();return true;},{tipo,nombre,c:LOCALES[tipo]});
  const local=(x,tipo,nombre)=>x.page.evaluate(({tipo,nombre,c})=>db[tipo].filter(y=>y[c]===nombre).length,{tipo,nombre,c:LOCALES[tipo]});
  const enDisco=(x,tipo,nombre)=>x.page.evaluate(async({tipo,nombre,c})=>((await leerLocalIdb()).db[tipo]||[]).filter(y=>y[c]===nombre).length,{tipo,nombre,c:LOCALES[tipo]});
  const fila=(tipo,nombre,campo)=>sql(`select ${campo} from ${tipo} where comercio_id='${UNO.id}' and ${CAMPO[tipo]}='${nombre}'`);
  const vivo=(tipo,nombre)=>fila(tipo,nombre,'deleted_at is null');
  const bajar=async(x,cond,arg,ms=20000)=>{const fin=Date.now()+ms;for(;;){await x.page.evaluate(()=>f32SincronizarAhora().catch(()=>{}));if(await x.page.evaluate(cond,arg))return true;if(Date.now()>fin)return false;await x.page.waitForTimeout(400);}};
  const recibir=(x,tipo,nombre,esta=true)=>bajar(x,({tipo,nombre,c,esta})=>db[tipo].some(y=>y[c]===nombre)===esta,{tipo,nombre,c:LOCALES[tipo],esta});
  const subido=x=>x.page.waitForFunction(()=>!pendienteSubir&&!sincronizando&&!persistenciasIdbPendientes,null,{timeout:30000}).catch(()=>{});
  const reabrir=async x=>{await subido(x);await x.page.reload();await listo(x.page,UNO.id,true);};
  const cola=x=>x.page.evaluate(async()=>(await f3LeerOutbox()).filter(o=>Number(o.schemaVersion)>=4&&o.estado!=='confirmado_v4').map(o=>o.operationType+':'+o.estado+':'+(o.ultimoError||'')));
  // Al volver la red la app puede esperar hasta unos 18 s antes de reintentar: se le da tiempo.
  const unaVez=async x=>{const fin=Date.now()+30000;for(;;){await x.page.evaluate(()=>f3ProcesarOutbox({allowHidden:true}).catch(()=>{}));const q=await cola(x);if(!q.length||Date.now()>fin)return q;const m=await x.page.evaluate(()=>f3SyncEstado().hasta>Date.now()?'pausa de red':f3Procesando?'envío en curso':f32Descargando?'descarga en curso':f32HayPullPendiente()||f32HaySondeoPendiente()?'descarga pendiente':!enLinea?'sin conexión':'otro motivo');x.esperas[m]=(x.esperas[m]||0)+0.5;await x.page.waitForTimeout(500);}};
  // Cómo quedó un registro en los tres lugares, ahora y en el disco de cada equipo.
  const estado=async(a,b,tipo,nombre)=>({servidor:vivo(tipo,nombre)==='f'?'eliminado':'VIVO',uno:await local(a,tipo,nombre)+await enDisco(a,tipo,nombre),dos:await local(b,tipo,nombre)+await enDisco(b,tipo,nombre)});
  const bien=e=>e.servidor==='eliminado'&&!e.uno&&!e.dos,txt=e=>`servidor ${e.servidor}, equipo uno ${e.uno}, equipo dos ${e.dos}`;
  try{
    const a=await equipo(),b=await equipo();r.version=await a.page.evaluate(()=>MICOMERCIO_BUILD.packageEdition);console.log('Versión',r.version);
    await turno(a.page);await vaciarCola(a.page);await vaciarCola(b.page);
    const preparar=async(tipo,t)=>{const m=marca(t+' '+tipo);await crear(a,tipo,m);const q=await unaVez(a);if(q.length)ver(false,`${t}: alta de ${tipo} trabada → ${q.join(' | ')}`);if(!await recibir(b,tipo,m))ver(false,`${t}: el equipo dos no recibe el alta de ${tipo}`);return m;};

    // 1. Control: una edición normal llega a los dos equipos.
    if(activo('control'))for(const tipo of TIPOS){
      const m=await preparar(tipo,'control');await editar(a,tipo,m,25);const q=await unaVez(a),c=LOCALES[tipo];
      const llega=await bajar(b,({tipo,m,c})=>{const o=db[tipo].find(y=>y[c]===m);return !!o&&Number(tipo==='clientes'?o.tel:tipo==='promociones'?o.porcentaje:o.precio)===25;},{tipo,m,c});
      ver(!q.length&&llega&&Number(fila(tipo,m,DATO[tipo]))===25&&vivo(tipo,m)==='t',`control: la edición de ${tipo} llega al servidor y al otro equipo`);
    }

    // 2. Uno edita sin conexión, dos elimina, uno vuelve. Después se reinician los dos equipos, dos veces y en los dos órdenes.
    if(activo('sin_red'))for(const tipo of TIPOS){
      const m=await preparar(tipo,'sin red');
      await red(a,false);await eliminar(b,tipo,m);const qb=await unaVez(b);await subido(b);await a.page.waitForTimeout(50);await editar(a,tipo,m,25);
      if(qb.length||vivo(tipo,m)!=='f')ver(false,`sin red: el equipo dos no pudo eliminar ${tipo} → ${qb.join(' | ')}`);
      await red(a,true);const q=await unaVez(a);await recibir(a,tipo,m,false);await recibir(b,tipo,m,false);
      let e=await estado(a,b,tipo,m);ver(bien(e)&&!q.length,`sin red: ${tipo} editado en uno y eliminado en dos → ${txt(e)}${q.length?' → '+q.join(' | '):''}`);
      await reabrir(a);await reabrir(b);await a.page.evaluate(()=>f32SincronizarAhora().catch(()=>{}));await b.page.evaluate(()=>f32SincronizarAhora().catch(()=>{}));
      // Un cambio cualquiera en cada equipo obliga a mezclar las dos copias del usuario en la nube.
      for(const x of [b,a]){await crear(x,'clientes',marca('mezcla'));await unaVez(x);await subido(x);}
      await reabrir(b);await reabrir(a);await b.page.evaluate(()=>revisarCambiosNube());await a.page.evaluate(()=>revisarCambiosNube());
      e=await estado(a,b,tipo,m);ver(bien(e),`sin red: ${tipo} después de reiniciar los dos equipos → ${txt(e)}`);
      const copia=sql(`select count(*) from datos_kiosco d, jsonb_array_elements(d.db->'${tipo}') x where d.id='${UNO.userId}' and x->>'${LOCALES[tipo]}'='${m}'`);
      ver(copia==='0',`sin red: ${tipo} no queda en la copia del usuario en la nube (${copia})`);
    }

    // 3. Los dos sin conexión; vuelve primero el que eliminó o primero el que editó.
    if(activo('orden_vuelta'))for(const tipo of ['productos','combos'])for(const primero of ['elimina','edita']){
      const m=await preparar(tipo,'vuelta '+primero);await red(a,false);await red(b,false);await eliminar(b,tipo,m);await editar(a,tipo,m,25);
      const ida=primero==='elimina'?[b,a]:[a,b];const q=[];for(const x of ida){await red(x,true);q.push(...await unaVez(x));}
      await recibir(a,tipo,m,false);await recibir(b,tipo,m,false);const e=await estado(a,b,tipo,m);
      ver(bien(e)&&!q.length,`orden de vuelta: ${tipo}, primero el que ${primero} → ${txt(e)}${q.length?' → '+q.join(' | '):''}`);
    }

    // 4. El otro equipo elimina justo entre la consulta y la escritura.
    if(activo('carrera'))for(const tipo of TIPOS){
      const m=await preparar(tipo,'carrera');let hubo=false;
      a.antes={metodo:'PATCH',url:new RegExp('/rest/v1/'+tipo+'\\?'),hacer:()=>{hubo=true;sql(`update ${tipo} set deleted_at=clock_timestamp() where comercio_id='${UNO.id}' and ${CAMPO[tipo]}='${m}'`);}};
      await editar(a,tipo,m,25);const q=await unaVez(a);await recibir(a,tipo,m,false);await recibir(b,tipo,m,false);const e=await estado(a,b,tipo,m);
      ver(hubo&&bien(e)&&!q.length,`carrera: ${tipo} eliminado entre la consulta y la escritura → ${txt(e)}${q.length?' → '+q.join(' | '):''}${hubo?'':' (no se llegó a la carrera)'}`);
    }

    const apartar=async q=>{if(q.length)await a.page.evaluate(async()=>{const d=await abrirIdb(),tx=d.transaction(F1_OUTBOX_STORE,'readwrite'),os=tx.objectStore(F1_OUTBOX_STORE);for(const o of await idbReq(os.getAll()))if(Number(o.schemaVersion)>=4&&o.estado!=='confirmado_v4')os.delete(o.operationId);await idbTx(tx);});};
    // 5. Vender sin conexión algo que el otro equipo elimina, con y sin una edición pendiente del producto.
    if(activo('ventas')){
      const vender=(m,tipo)=>a.page.evaluate(async({m,tipo})=>{const p=db[tipo].find(x=>x.nombre===m);ticket=[];if(tipo==='combos')agregarComboAlTicket(p);else ticket=[{id:uid(),tipo:'producto',prodId:p.id,nombre:m,precio:p.precio,cant:1}];
        recibido='';clienteFiado='';if(cerrarVenta('efectivo')===false)throw new Error('VENTA_NO_CERRADA');await colaPersistenciaIdb;document.querySelectorAll('.ov').forEach(o=>o.remove());},{m,tipo});
      const venta=m=>sql(`select count(*)||'/'||coalesce(sum(i.costo_unitario),0)::float8||'/'||(select count(*) from movimientos_stock s where s.origen_tipo='venta' and s.origen_id in (select venta_id from venta_items where nombre_snapshot='${m}')) from venta_items i where i.nombre_snapshot='${m}'`);
      for(const [tipo,edita] of [['productos',false],['productos',true],['combos',true]]){
        const m=await preparar(tipo,'venta '+(edita?'y edición':'sola'));await turno(a.page);await red(a,false);await vender(m,tipo);if(edita)await editar(a,tipo,m,25);
        await eliminar(b,tipo,m);await unaVez(b);await red(a,true);const q=await unaVez(a);await recibir(a,tipo,m,false);const e=await estado(a,b,tipo,m);
        const v=venta(m),esperado=tipo==='combos'?/^1\/[\d.]+\/1$/:/^1\/60\/1$/;
        ver(bien(e)&&esperado.test(v)&&!q.length,`ventas: ${tipo} vendido sin conexión${edita?' y editado':''}, eliminado en el otro → ${txt(e)}; en el servidor ${v} (ventas/costo/movimientos)${q.length?' → '+q.join(' | '):''}`);
        const h=await a.page.evaluate(m=>db.ventas.filter(v=>JSON.stringify(v.items).includes(m)).length,m);ver(h===1,`ventas: ${tipo}: la venta sigue en el historial del equipo (${h})`);
        // Lo que quede trabado se aparta para que no cambie el resultado de lo que sigue.
        await apartar(q);
      }
    }

    // 5a. Combo vendido sin conexión cuando el otro equipo elimina uno de sus componentes.
    if(activo('ventas')){
      const m=await preparar('productos','componente'),cb=marca('combo con componente');await turno(a.page);
      await a.page.evaluate(async({m,cb})=>{const p=db.productos.find(x=>x.nombre===m),o=db.productos.find(x=>/producto base/.test(x.nombre));db.combos.push({id:uid(),nombre:cb,items:[{prodId:p.id,cant:1},{prodId:o.id,cant:1}],precio:100,activo:true});await guardar();},{m,cb});await unaVez(a);await recibir(b,'combos',cb);
      await red(a,false);await a.page.evaluate(async cb=>{ticket=[];agregarComboAlTicket(db.combos.find(x=>x.nombre===cb));recibido='';clienteFiado='';if(cerrarVenta('efectivo')===false)throw new Error('VENTA_NO_CERRADA');await colaPersistenciaIdb;document.querySelectorAll('.ov').forEach(o=>o.remove());},cb);
      await eliminar(b,'productos',m);await unaVez(b);await red(a,true);const q=await unaVez(a);
      const v=sql(`select count(*)||'/'||(select count(*) from venta_item_componentes c join venta_items i on i.id=c.venta_item_id where i.nombre_snapshot='${cb}')||'/'||(select count(*) from movimientos_stock s where s.origen_tipo='venta' and s.origen_id in (select venta_id from venta_items where nombre_snapshot='${cb}')) from venta_items where nombre_snapshot='${cb}'`);
      ver(!q.length&&v==='1/2/2'&&vivo('productos',m)==='f',`ventas: combo con un componente eliminado en el otro → en el servidor ${v} (ventas/componentes/movimientos)${q.length?' → '+q.join(' | '):''}`);await apartar(q);
    }

    // 5b. Fiado sin conexión a un cliente que el otro equipo elimina.
    if(activo('fiado')){
      const m=await preparar('clientes','fiado'),base=UNO.marca+' producto base';await turno(a.page);await red(a,false);
      await a.page.evaluate(async({m,base})=>{const p=db.productos.find(x=>x.nombre===base),cl=db.clientes.find(x=>x.nombre===m);ticket=[{id:uid(),tipo:'producto',prodId:p.id,nombre:base,precio:p.precio,cant:1}];recibido='';clienteFiado=cl.id;if(cerrarVenta('fiado')===false)throw new Error('VENTA_NO_CERRADA');await colaPersistenciaIdb;document.querySelectorAll('.ov').forEach(o=>o.remove());},{m,base});
      await eliminar(b,'clientes',m);await unaVez(b);await red(a,true);const q=await unaVez(a);
      const s=sql(`select count(*) from ventas v join clientes c on c.id=v.cliente_id where c.comercio_id='${UNO.id}' and c.nombre='${m}'`);r.fiado=`cliente ${vivo('clientes',m)==='f'?'eliminado':'activo'}, ventas en el servidor ${s}, cola ${q.join(' | ')||'vacía'}`;
      console.log('NOTA  fiado a un cliente eliminado en el otro equipo → '+r.fiado);await apartar(q);
    }

    // 5c. El equipo que editó se pone al día solo, sin pedirle que descargue.
    if(activo('solo'))for(const tipo of ['productos','clientes']){
      const m=await preparar(tipo,'solo');await red(a,false);await eliminar(b,tipo,m);await unaVez(b);await editar(a,tipo,m,25);const t0=Date.now();await red(a,true);
      const ok=await a.page.waitForFunction(({tipo,m,c})=>!db[tipo].some(y=>y[c]===m),{tipo,m,c:LOCALES[tipo]},{timeout:90000}).then(()=>true,()=>false);
      ver(ok&&vivo(tipo,m)==='f',`solo: ${tipo} desaparece del equipo que editó ${ok?'en '+Math.round((Date.now()-t0)/1000)+' s':'→ sigue a los 90 s'}`);
    }

    // 5d. El editor quedó abierto mientras el otro equipo cambia o elimina el registro.
    if(activo('editor')){
      const abrir=(tipo,m)=>a.page.evaluate(({tipo,m})=>{document.querySelectorAll('.ov').forEach(o=>o.remove());const x=db[tipo].find(y=>y.nombre===m);globalThis.__avisos=[];if(!globalThis.__aviso0){globalThis.__aviso0=aviso;aviso=function(t){globalThis.__avisos.push(String(t));return globalThis.__aviso0.apply(this,arguments);};}if(tipo==='productos')formProducto(x.id);else formCliente(x.id);},{tipo,m});
      const guardarEn=async(tipo,valor)=>{await a.page.fill(tipo==='productos'?'#f_pre':'#c_tel',String(valor));await a.page.click(tipo==='productos'?'#guardarP':'#okC');await a.page.waitForTimeout(700);return a.page.evaluate(()=>globalThis.__avisos);};
      for(const tipo of ['productos','clientes']){
        const m=await preparar(tipo,'editor');await abrir(tipo,m);await eliminar(b,tipo,m);await unaVez(b);await recibir(a,tipo,m,false);const av=await guardarEn(tipo,25);await unaVez(a);await recibir(b,tipo,m,false);const e=await estado(a,b,tipo,m);
        ver(bien(e)&&av.some(x=>/eliminado desde otro equipo/.test(x))&&!av.some(x=>/actualizado/.test(x)),`editor: ${tipo} eliminado con el editor abierto → ${txt(e)}; avisos: ${av.join(' / ')||'ninguno'}`);
        const m2=await preparar(tipo,'editor cambio');await abrir(tipo,m2);await editar(b,tipo,m2,70);await unaVez(b);await bajar(a,({tipo,m,c})=>Number(db[tipo].find(y=>y.nombre===m)?.[c])===70,{tipo,m:m2,c:tipo==='productos'?'precio':'tel'});const av2=await guardarEn(tipo,25);
          // Los dos cambiaron el mismo dato: desde r2 la app muestra los dos valores y espera la decisión.
          const aviso=await a.page.evaluate(()=>document.querySelector('.editor-conflicto')?.innerText.replace(/\s+/g,' ')||'');if(aviso)await a.page.click('[data-conflicto=mio]');await a.page.waitForTimeout(700);await unaVez(a);
        ver(Number(fila(tipo,m2,DATO[tipo]))===25&&/70/.test(aviso)&&/25/.test(aviso),`editor: ${tipo} cambiado por el otro equipo con el editor abierto: muestra los dos valores y guarda lo elegido (servidor ${fila(tipo,m2,DATO[tipo])}; aviso: ${aviso||'ninguno'})`);
      }
      await a.page.evaluate(()=>document.querySelectorAll('.ov').forEach(o=>o.remove()));
    }

    // 5e. Restaurar es una acción explícita en el servidor: vuelve a los dos equipos y se queda después de reiniciar.
    if(activo('restaurar'))for(const tipo of ['productos','clientes']){
      const m=await preparar(tipo,'restaurar');await eliminar(b,tipo,m);await unaVez(b);await recibir(a,tipo,m,false);
      sql(`update ${tipo} set deleted_at=null where comercio_id='${UNO.id}' and nombre='${m}'`);
      await recibir(a,tipo,m);await recibir(b,tipo,m);await editar(a,tipo,m,33);await unaVez(a);await bajar(b,({tipo,m,c})=>Number(db[tipo].find(y=>y.nombre===m)?.[c])===33,{tipo,m,c:tipo==='productos'?'precio':'tel'});
      for(const x of [a,b])await reabrir(x);
      const marcas=[];for(const x of [a,b])marcas.push(await x.page.evaluate(({tipo,m})=>{const r=db[tipo].find(y=>y.nombre===m);return r?(db._tombstones[tipo]||{})[r.id]?'con marca':'bien':'falta';},{tipo,m}));
      ver(vivo(tipo,m)==='t'&&marcas.every(x=>x==='bien'),`restaurar: ${tipo} reactivado en el servidor vuelve y se queda → equipo uno ${marcas[0]}, equipo dos ${marcas[1]}`);
    }

    // 5f. Los dos equipos cambian datos distintos del mismo registro: se conservan los dos, en el servidor y en cada equipo.
    const CRUCE={
      productos:{uno:"o.nombre+=' B'",editor:['#f_nom',m=>m+' B','#guardarP'],dos:'o.precio=250;o.costo=150',leer:"[o.nombre.slice(-1),o.precio,o.costo].join('|')",sql:"right(nombre,1)||'|'||precio::float||'|'||costo::float",bien:'B|250|150'},
      clientes:{uno:"o.nombre+=' B'",editor:['#c_nom',m=>m+' B','#okC'],dos:"o.tel='777'",leer:"[o.nombre.slice(-1),o.tel].join('|')",sql:"right(nombre,1)||'|'||telefono",bien:'B|777'},
      combos:{uno:'o.activo=false',dos:'o.precio=70;o.items[0].cant=3',leer:"[o.activo!==false,o.precio,o.items[0].cant].join('|')",sql:"activo||'|'||precio::float||'|'||(select sum(cantidad)::float from combo_items i where i.combo_id=combos.id)",bien:'false|70|3'},
      promociones:{uno:"o.hasta='2027-01-31'",dos:'o.porcentaje=40',leer:"[o.porcentaje,o.hasta].join('|')",sql:"porcentaje::float||'|'||hasta",bien:'40|2027-01-31'}};
    const cambiar=(x,tipo,m,js)=>x.page.evaluate(async({tipo,m,c,js})=>{const o=db[tipo].find(y=>y[c]===m||y[c]===m+' B');new Function('o',js)(o);await guardar();},{tipo,m,c:LOCALES[tipo],js});
    const leerDe=(x,tipo,m)=>x.page.evaluate(({tipo,m,c,js})=>{const o=db[tipo].find(y=>y[c]===m||y[c]===m+' B');return o?String(new Function('o','return '+js)(o)):'falta';},{tipo,m,c:LOCALES[tipo],js:CRUCE[tipo].leer});
    const comoQuedo=async(tipo,m)=>{const z=CRUCE[tipo],esp=({tipo,m,c,js,bien})=>{const o=db[tipo].find(y=>y[c]===m||y[c]===m+' B');return !!o&&String(new Function('o','return '+js)(o))===bien;},arg={tipo,m,c:LOCALES[tipo],js:z.leer,bien:z.bien};
      await bajar(a,esp,arg,12000);await bajar(b,esp,arg,12000);const v=[sql(`select ${z.sql} from ${tipo} where comercio_id='${UNO.id}' and ${CAMPO[tipo]} in ('${m}','${m} B')`),await leerDe(a,tipo,m),await leerDe(b,tipo,m)];
      await reabrir(a);await reabrir(b);v.push(await leerDe(a,tipo,m),await leerDe(b,tipo,m));return {ok:v.every(x=>x===z.bien),v:v.join(' · ')};};
    if(activo('campos'))for(const tipo of TIPOS){
      const z=CRUCE[tipo],m=await preparar(tipo,'campos');await red(a,false);await cambiar(a,tipo,m,z.uno);await cambiar(b,tipo,m,z.dos);await unaVez(b);await red(a,true);const q=await unaVez(a),e=await comoQuedo(tipo,m);
      ver(e.ok&&!q.length,`campos: ${tipo}, cada equipo cambia algo distinto y uno sin conexión → servidor, uno, dos y reiniciados: ${e.v}${q.length?' → '+q.join(' | '):''}`);
    }
    if(activo('campos'))for(const tipo of ['productos','clientes']){
      const z=CRUCE[tipo],m=await preparar(tipo,'abierto'),[sel,valor,boton]=z.editor;
      await a.page.evaluate(({tipo,m})=>{document.querySelectorAll('.ov').forEach(o=>o.remove());const x=db[tipo].find(y=>y.nombre===m);if(tipo==='productos')formProducto(x.id);else formCliente(x.id);},{tipo,m});
      await a.page.fill(sel,valor(m));await cambiar(b,tipo,m,z.dos);await unaVez(b);
      await bajar(a,({tipo,m})=>{const o=db[tipo].find(y=>y.nombre===m);return tipo==='productos'?o.precio===250:o.tel==='777';},{tipo,m});
      await a.page.click(boton);await a.page.waitForTimeout(700);const q=await unaVez(a),e=await comoQuedo(tipo,m);
      ver(e.ok&&!q.length,`campos: ${tipo}, con el editor abierto cuando llega el cambio → ${e.v}${q.length?' → '+q.join(' | '):''}`);
    }

    // 5g. Deuda que llega de otro equipo mientras se elimina al cliente.
    const fiar=(x,m)=>x.page.evaluate(async({m,base})=>{const p=db.productos.find(y=>y.nombre===base),cl=db.clientes.find(y=>y.nombre===m);ticket=[{id:uid(),tipo:'producto',prodId:p.id,nombre:base,precio:p.precio,cant:1}];recibido='';clienteFiado=cl.id;if(cerrarVenta('fiado')===false)throw new Error('VENTA_NO_CERRADA');await colaPersistenciaIdb;document.querySelectorAll('.ov').forEach(o=>o.remove());},{m,base:UNO.marca+' producto base'});
    const deuda=m=>sql(`select coalesce(sum(f.monto),0)::float from fiado_cargos f join clientes c on c.id=f.cliente_id where c.comercio_id='${UNO.id}' and c.nombre='${m}'`);
    if(activo('deuda')){
      await turno(b.page);let m=await preparar('clientes','deuda');
      await a.page.evaluate(async m=>{document.querySelectorAll('.ov').forEach(o=>o.remove());globalThis.__av=[];const base=aviso;aviso=t=>{globalThis.__av.push(String(t));return base(t);};formCliente(db.clientes.find(y=>y.nombre===m).id);document.querySelector('#delC').click();},m);
      await fiar(b,m);const qb=await unaVez(b);await bajar(a,m=>Number(db.clientes.find(y=>y.nombre===m)?.saldo)>0,m);
      await a.page.click('#okC');await a.page.waitForTimeout(700);const q=await unaVez(a),av=await a.page.evaluate(()=>globalThis.__av);
      ver(vivo('clientes',m)==='t'&&Number(deuda(m))>0&&await local(a,'clientes',m)===1&&!q.length&&!qb.length&&av.some(x=>/debe/.test(x)),`deuda: entra un fiado real con la confirmación abierta → servidor ${vivo('clientes',m)==='t'?'activo':'ELIMINADO'}, deuda ${deuda(m)}; avisos: ${av.join(' / ')}${qb.length?' → dos: '+qb.join(' | '):''}`);
      // La deuda ya está en el servidor y la eliminación, hecha sin saberlo, llega después.
      m=await preparar('clientes','deuda previa');await red(a,false);await fiar(b,m);await unaVez(b);await eliminar(a,'clientes',m);await red(a,true);const q2=await unaVez(a);await recibir(b,'clientes',m,false);
      r.deudaPrevia=`servidor ${vivo('clientes',m)==='f'?'eliminado':'activo'}, deuda ${deuda(m)}, en la lista de uno ${await local(a,'clientes',m)} y de dos ${await local(b,'clientes',m)}, cola ${q2.join(' | ')||'vacía'}`;
      console.log('NOTA  la baja llega después de la deuda → '+r.deudaPrevia);
    }

    // Un producto inexistente o de otro comercio lo frena la clave foránea (comercio_id, producto_id) al insertar la línea;
    // un componente, la validación de la función. Las dos formas cuentan como rechazo.
    const rechazo=/PRODUCTO_INVALIDO|venta_item_producto_fk/;
    // 5h. El servidor sigue rechazando lo que no corresponde y registra cada venta una sola vez.
    if(activo('servidor')){
      const m=await preparar('productos','servidor'),cb=marca('combo servidor');await turno(a.page);
      await a.page.evaluate(async({m,cb})=>{const p=db.productos.find(x=>x.nombre===m);db.combos.push({id:uid(),nombre:cb,items:[{prodId:p.id,cant:1}],precio:100,activo:true});await guardar();
        for(const t of ['producto','combo']){ticket=[];if(t==='combo')agregarComboAlTicket(db.combos.find(x=>x.nombre===cb));else ticket=[{id:uid(),tipo:'producto',prodId:p.id,nombre:m,precio:p.precio,cant:1}];recibido='';clienteFiado='';if(cerrarVenta('efectivo')===false)throw new Error('VENTA_NO_CERRADA');await colaPersistenciaIdb;document.querySelectorAll('.ov').forEach(o=>o.remove());}},{m,cb});
      await unaVez(a);await eliminar(b,'productos',m);await unaVez(b);
      const ajeno=sql(`select id from productos where comercio_id='${DOS.id}' and deleted_at is null limit 1`),propio=sql(`select id from productos where comercio_id='${UNO.id}' and nombre='${m}'`);
      const s=await a.page.evaluate(async({ajeno,propio})=>{
        const ventas=(await f3LeerOutbox()).filter(o=>o.operationType==='registrar_venta_v4'&&o.estado==='confirmado_v4').sort((x,y)=>x.localSeq-y.localSeq).slice(-2),out={};let i=0;
        const pedir=async(op,id,p)=>{const x=await sb.rpc('registrar_venta_v4',{p_operation_id:id,p_comercio_id:op.comercioId,p_payload:p});return x.error?String(x.error.message):'ok';};
        for(const op of ventas){
          const combo=op.payload.items[0].tipo==='combo',n=combo?'componente':'producto';
          const copia=pid=>{const p=structuredClone(op.payload);p.venta.id=crypto.randomUUID();p.venta.legacy_id='prueba-'+p.venta.id;p.venta.ticket_seq=Number(p.venta.ticket_seq)+100000+Date.now()%100000+(++i);for(const it of p.items){it.id=crypto.randomUUID();if(combo)it.componentes.forEach(k=>k.producto_id=pid);else it.producto_id=pid;}return p;};
          out[n+' inexistente']=await pedir(op,crypto.randomUUID(),copia(crypto.randomUUID()));out[n+' de otro comercio']=await pedir(op,crypto.randomUUID(),copia(ajeno));
          const p=copia(propio),id=crypto.randomUUID();out[n+' eliminado']=await pedir(op,id,p);out[n+' repetido']=await pedir(op,id,p);out[n+' otra operación']=await pedir(op,crypto.randomUUID(),p);out[n+' id']=p.venta.id;
        }return out;},{ajeno,propio});
      for(const n of ['producto','componente']){
        ver(rechazo.test(s[n+' inexistente'])&&rechazo.test(s[n+' de otro comercio']),`servidor: rechaza un ${n} inexistente (${s[n+' inexistente']}) y uno de otro comercio (${s[n+' de otro comercio']})`);
        const k=sql(`select (select count(*) from ventas where id='${s[n+' id']}')||'/'||(select count(*) from movimientos_stock where origen_id='${s[n+' id']}')`);
        ver(s[n+' eliminado']==='ok'&&k==='1/1',`servidor: ${n} eliminado → ${s[n+' eliminado']}; repetida: ${s[n+' repetido']}; con otra operación: ${s[n+' otra operación'].slice(0,70)}; ventas/movimientos ${k}`);
      }
    }

    // 6. Lo histórico de un producto eliminado se conserva: ventas, costos y movimientos.
    if(activo('historia')){
      const m=await preparar('productos','historia');await turno(a.page);
      await a.page.evaluate(async m=>{const p=db.productos.find(x=>x.nombre===m);p.stock=5;movimiento(p.id,'ingreso',5,m);await guardar();ticket=[{id:uid(),tipo:'producto',prodId:p.id,nombre:m,precio:p.precio,cant:2}];recibido='';clienteFiado='';cerrarVenta('efectivo');await colaPersistenciaIdb;document.querySelectorAll('.ov').forEach(o=>o.remove());},m);
      const q0=await unaVez(a),foto=()=>sql(`select (select count(*)||':'||sum(neto)::float8||':'||sum(costo_unitario)::float8 from venta_items where nombre_snapshot='${m}')||' '||(select count(*)||':'||sum(cantidad)::float8 from movimientos_stock s join productos p on p.id=s.producto_id where p.nombre='${m}' and p.comercio_id='${UNO.id}')`),antes=foto();
      await red(a,false);await eliminar(b,'productos',m);await unaVez(b);await editar(a,'productos',m,25);await red(a,true);const q=await unaVez(a);await recibir(a,'productos',m,false);
      const e=await estado(a,b,'productos',m),ventas=await a.page.evaluate(m=>db.ventas.filter(v=>JSON.stringify(v.items).includes(m)).length,m),movs=await a.page.evaluate(m=>db.movs.filter(x=>x.motivo===m).length,m);
      ver(bien(e)&&!q0.length&&!q.length&&antes==='1:200:60 2:3'&&foto()===antes&&ventas===1&&movs===1,`historia: ${txt(e)}; servidor ${antes} → ${foto()}; equipo uno ${ventas} venta, ${movs} ingreso`);
    }

    // 7. Volver a cargar algo con el mismo nombre y código después de eliminarlo es un alta nueva y legítima.
    if(activo('alta_nueva')){
      const m=await preparar('productos','alta nueva'),ean='99'+String(Date.now()).slice(-11);
      await a.page.evaluate(async({m,ean})=>{db.productos.find(x=>x.nombre===m).ean=ean;await guardar();},{m,ean});await unaVez(a);await eliminar(a,'productos',m);await unaVez(a);await recibir(b,'productos',m,false);
      await b.page.evaluate(async({m,ean})=>{db.productos.push({id:uid(),nombre:m,rubro:'Bebidas',unidad:'unidad',precio:300,costo:60,stock:0,stockBase:0,minimo:0,proveedor:'',ean});await guardar();},{m,ean});const q=await unaVez(b);await recibir(a,'productos',m,true);
      await reabrir(a);await reabrir(b);const f=sql(`select count(*)||'/'||count(*) filter (where deleted_at is null) from productos where comercio_id='${UNO.id}' and nombre='${m}'`);
      ver(!q.length&&f==='2/1'&&await local(a,'productos',m)===1&&await local(b,'productos',m)===1,`alta nueva: mismo nombre y código → filas/activas ${f}, equipo uno ${await local(a,'productos',m)}, equipo dos ${await local(b,'productos',m)}${q.length?' → '+q.join(' | '):''}`);
    }

    // 8. Pedidos a Supabase por cada operación, contados sobre las tablas de datos maestros.
    if(activo('consultas')){
      const contar=async(x,f)=>{await x.page.evaluate(()=>{f32DetenerPull();});await x.page.waitForFunction(()=>!f32Procesando&&!f3Procesando);await subido(x);x.pedidos.length=0;await f();return x.pedidos.filter(p=>!/datos_kiosco/.test(p)).join(', ');};
      r.consultas={};
      for(const tipo of TIPOS){
        const m=marca('consultas '+tipo),c=r.consultas[tipo]={};
        c.alta=await contar(a,async()=>{await crear(a,tipo,m);await unaVez(a);});
        c.edicion=await contar(a,async()=>{await editar(a,tipo,m,25);await unaVez(a);});
        sql(`update ${tipo} set deleted_at=clock_timestamp() where comercio_id='${UNO.id}' and ${CAMPO[tipo]}='${m}'`);
        c.edicion_de_eliminado=await contar(a,async()=>{await editar(a,tipo,m,30);await unaVez(a);});
        c.baja=await contar(a,async()=>{await eliminar(a,tipo,m);await unaVez(a);});
      }
    }
    r.esperasDeLaCola={uno:a.esperas,dos:b.esperas}; // segundos que la cola tardó en vaciarse, por motivo
  }catch(e){r.error=String(e&&e.stack||e).slice(0,1500);}
  finally{
    await browser.close();if(r.error||r.problemas.length||errores.length||externas.length)process.exitCode=1;
    console.log(JSON.stringify({...r,erroresDePagina:[...new Set(errores)],externasBloqueadas:externas.length},null,1));
  }
})().catch(e=>{console.error(e.message);process.exitCode=1;});
