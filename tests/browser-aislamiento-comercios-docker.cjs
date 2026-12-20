'use strict';
// REV124: aislamiento entre comercios con sesiones reales contra el Supabase de Docker.
// El mismo navegador pasa de "Aislamiento Uno" a "Aislamiento Dos" con Cerrar sesión y el ingreso normal,
// mientras una respuesta del primero queda retenida. Cada comercio marca todo lo suyo con su propio texto,
// así que encontrar la marca del otro en pantalla, base local, cola o servidor es contaminación.
// No corre en la suite: necesita Docker y un servidor local de la app. Las credenciales son ficticias,
// se crean la primera vez en una carpeta ignorada por git y nunca se imprimen.
//   MC_ENTORNO=<.../entorno-local> MC_WEB_PORT=55391 node tests/browser-aislamiento-comercios-docker.cjs
// No se detiene en el primer problema: informa todos, para poder comparar versiones (REV118 falla).
process.env.PW||='C:/Users/valen/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright';
process.env.CHROME||='C:/Program Files/Google/Chrome/Application/chrome.exe';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{execFileSync}=require('node:child_process');
const {chromium}=require(process.env.PW);
const PUERTO=process.env.MC_WEB_PORT||'55391',URL_APP=`http://127.0.0.1:${PUERTO}/beta/`,ENTORNO=process.env.MC_ENTORNO||'';
const LOCAL=new RegExp(`^(https?|wss?)://127\\.0\\.0\\.1:(${PUERTO}|55321)/`),CRED=path.join(ENTORNO,'generado','credenciales-aislamiento.json');
const SOLO=(process.env.MC_SOLO||'').split(',').filter(Boolean);
const UNO={nombre:'Aislamiento Uno',marca:'AisUno',fondo:5500},DOS={nombre:'Aislamiento Dos',marca:'AisDos',fondo:4000};
const sql=q=>execFileSync('docker',['exec','-i','supabase_db_micomercio-prueba-local','psql','-X','-qAt','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1'],{input:q,encoding:'utf8'}).trim();
const idDe=n=>sql(`select id from public.comercios where nombre='${n}' order by created_at limit 1;`);
const clave=()=>crypto.randomBytes(12).toString('base64url');

async function crearComercio(nombre,email){
  const l=JSON.parse(fs.readFileSync(path.join(ENTORNO,'generado/local.json'),'utf8'));
  if(!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(l.apiUrl))throw new Error('Solo contra el Supabase local');
  const password=clave(),r=await fetch(l.apiUrl+'/auth/v1/admin/users',{method:'POST',headers:{apikey:l.secretKey,authorization:'Bearer '+l.secretKey,'content-type':'application/json'},
    body:JSON.stringify({email,password,email_confirm:true,user_metadata:{nombre}})});
  const j=await r.json();if(!r.ok)throw new Error('AUTH_CREAR: '+(j.msg||j.error_code||r.status));
  sql(`insert into private.f6_alta_autorizaciones(comercio_nombre,timezone,business_day_cutoff,contacto_hash,issued_by,motivo,idempotency_key)
    select '${nombre}','America/Argentina/Buenos_Aires','05:00','${crypto.createHash('sha256').update(email).digest('hex')}',user_id,'Comercio ficticio para probar el aislamiento',gen_random_uuid()
    from private.f6_soporte_operadores order by user_id limit 1 returning id \\gset alta_
    select private._f6_provisionar_comercio(:'alta_id'::uuid,'${j.id}'::uuid,gen_random_uuid())->>'comercio_id';`);
  return {email,password,userId:j.id};
}
async function comercios(){
  const cred=fs.existsSync(CRED)?JSON.parse(fs.readFileSync(CRED,'utf8')):{nota:'Usuarios ficticios del entorno de PRUEBA LOCAL.'};
  for(const c of [UNO,DOS]){
    if(!cred[c.marca]){if(idDe(c.nombre))throw new Error(c.nombre+' existe pero faltan sus credenciales');
      cred[c.marca]=await crearComercio(c.nombre,c.marca.toLowerCase()+'@prueba.local');fs.writeFileSync(CRED,JSON.stringify(cred,null,2)+'\n');}
    Object.assign(c,cred[c.marca],{id:idDe(c.nombre)});
  }
  return cred;
}
async function onboarding(page,c){
  for(let i=0;i<12;i++){
    await page.waitForSelector('#onboardingWrap:not([hidden]) #f6Continuar,#appWrap:not([hidden])',{timeout:40000});
    if(await page.$('#appWrap:not([hidden])'))return i>0;
    if(await page.$('#f6Nombre'))await page.fill('#f6Nombre',c.nombre);
    if(await page.$('#f6CajaCodigo')){await page.fill('#f6CajaCodigo','CAJA-1');await page.fill('#f6Fondo',String(c.fondo));}
    if(await page.$('#f6Fiado')){await page.setChecked('#f6Fiado',true);await page.setChecked('#f6Cigarros',false);await page.selectOption('#f6ManejaTurnos','si');}
    if(await page.$('#f6ProductoNombre')){await page.fill('#f6ProductoNombre',c.marca+' producto base');await page.fill('#f6ProductoRubro','Bebidas');
      await page.fill('#f6ProductoCosto','900');await page.fill('#f6ProductoPrecio','1500');await page.fill('#f6ProductoStock','500');}
    const titulo=await page.textContent('#onboardingTitle');await page.click('#f6Continuar');
    await page.waitForFunction(t=>{const w=document.querySelector('#appWrap');return (w&&!w.hidden)||document.querySelector('#onboardingTitle')?.textContent!==t||!document.querySelector('#onboardingError')?.hidden;},titulo,{timeout:40000});
    const err=await page.$('#onboardingError:not([hidden])');if(err)throw new Error('ONBOARDING: '+(await err.textContent()));
  }
  throw new Error('ONBOARDING_NO_TERMINO');
}
async function listo(page,id,quieta){
  await page.waitForFunction(id=>typeof f3Activo==='function'&&f3Activo()&&f3Estado.comercioId===id,id,{timeout:40000});
  // Quieta: terminó de abrir, bajó su catálogo y no hay ninguna descarga en curso.
  if(quieta)await page.waitForFunction(()=>!/Abriendo el comercio/.test(document.querySelector('#main').textContent)&&db.productos.some(p=>/producto base/.test(p.nombre))&&!f32Descargando&&!f32HayPullPendiente()&&!f32HaySondeoPendiente(),null,{timeout:60000});
}
async function ingresar(page,c,{quieta=true}={}){
  await page.waitForSelector('#loginWrap:not([hidden])',{timeout:30000});
  if(await page.isVisible('#loginModeDueno'))await page.click('#loginModeDueno');
  await page.waitForTimeout(150); // la pantalla de ingreso pone el foco en el mail 50 ms después de abrirse
  // El Auth local admite 30 ingresos cada 5 minutos: si se agotan, se espera y se reintenta.
  for(let i=0;;i++){
    await page.fill('#loginEmail',c.email);await page.fill('#loginPass',c.password);await page.click('#btnLogin');
    await page.waitForFunction(()=>document.querySelector('#loginWrap').hidden||document.querySelector('#loginMsg .login-msg'),null,{timeout:40000});
    const msg=await page.evaluate(()=>document.querySelector('#loginWrap').hidden?'':document.querySelector('#loginMsg').textContent);
    if(!msg)break;if(!/rate limit/i.test(msg)||i>20)throw new Error('INGRESO '+c.nombre+': '+msg);
    await page.waitForTimeout(15000);await page.evaluate(()=>{document.querySelector('#loginMsg').innerHTML='';});
  }
  const alta=await onboarding(page,c);await listo(page,c.id,quieta);return alta;
}
async function ingresarEmpleado(page,e,c){
  await page.waitForSelector('#loginWrap:not([hidden])',{timeout:30000});await page.click('#loginModeEmpleado');
  await page.evaluate(async e=>{const r=await iniciarSesionEmpleado(e.codigo,e.usuario,e.clave);if(!r.ok)throw new Error('EMPLEADO: '+r.msg);await f6EntrarAplicacion();},e);
  await listo(page,c.id,true);
}
async function salir(page,{exigir=true}={}){
  const ok=await page.evaluate(()=>{document.querySelectorAll('.ov').forEach(o=>o.remove());document.querySelectorAll('dialog[open]').forEach(d=>d.close());return cerrarSesion();}).catch(()=>true);
  if(exigir)await page.waitForSelector('#loginWrap:not([hidden])',{timeout:30000});
  return ok;
}
const turno=page=>page.evaluate(async()=>{const s=f3AsegurarSesionLocal();if(!s.rev31AperturaExplicita){s.abiertoPor='Prueba';s.rev31AperturaExplicita=true;s.fondoGeneral=0;s.fondoCigarros=0;await f3GuardarEstadoLocal();}});
// Cada operación usa las funciones de la app y deja una marca única. `envio` reconoce el pedido que se retiene.
const OPERACIONES={
  producto:{envio:/rest\/v1\/productos/,cuenta:(c,m)=>`select count(*) from productos where comercio_id='${c.id}' and nombre='${m}'`,
    hacer:m=>{db.productos.push({id:uid(),nombre:m,rubro:'Bebidas',unidad:'unidad',precio:1000,costo:500,stock:0,stockBase:0,minimo:0,proveedor:'',ean:''});return guardar();}},
  cliente:{envio:/rest\/v1\/clientes/,cuenta:(c,m)=>`select count(*) from clientes where comercio_id='${c.id}' and nombre='${m}'`,
    hacer:m=>{db.clientes.push({id:uid(),nombre:m,tel:'',saldo:0,alta:new Date().toISOString()});return guardar();}},
  configuracion:{envio:/rpc\/f5_actualizar_config/,cuenta:(c,m)=>`select count(*) from comercio_configuracion where comercio_id='${c.id}' and motivos_egreso_extra::text like '%${m}%'`,
    hacer:m=>{db.config.motivosEgresoExtra=[...(db.config.motivosEgresoExtra||[]).slice(-5),m];return guardar();}},
  venta:{envio:/rpc\/registrar_venta_v4/,turno:true,cuenta:(c,m)=>`select count(*) from ventas v join venta_items i on i.venta_id=v.id where v.comercio_id='${c.id}' and i.nombre_snapshot='${m}'`,
    hacer:m=>{const p=db.productos.find(x=>/producto base/.test(x.nombre)),o=p.nombre;p.nombre=m;ticket=[{id:uid(),tipo:'producto',prodId:p.id,nombre:m,precio:p.precio,cant:1}];recibido='';clienteFiado='';
      const item=buildVentaItem;p.nombre=o;buildVentaItem=i=>({...item(i),nombre:m});try{if(cerrarVenta('efectivo')===false)throw new Error('VENTA_NO_CERRADA');}finally{buildVentaItem=item;}return colaPersistenciaIdb;}},
  fiado:{envio:/rpc\/registrar_pago_fiado_v4/,turno:true,cuenta:(c,m)=>`select count(*) from pagos_fiado where comercio_id='${c.id}' and nota='${m}'`,
    hacer:m=>{const cl=db.clientes.find(x=>/cliente base/.test(x.nombre)&&Number(x.saldo)>=100),p={id:uid(),clienteId:cl.id,monto:10,forma:'efectivo',nota:m,fecha:new Date().toISOString()};f5EstamparSesionLocal(p,f3AsegurarSesionLocal());const op=f3OperacionPagoFiado(p);db.pagos.push(p);return guardar(op);}},
  egreso:{envio:/rpc\/registrar_egreso_v4/,turno:true,cuenta:(c,m)=>`select count(*) from egresos where comercio_id='${c.id}' and nota='${m}'`,
    hacer:m=>{const e={id:uid(),monto:5,forma:'efectivo',caja:'general',motivo:'Gastos varios',nota:m,fecha:new Date().toISOString()};f5EstamparSesionLocal(e,f3AsegurarSesionLocal());db.egresos.push(e);return guardar(f3OperacionEgreso(e));}},
  compra_stock:{envio:/rpc\/registrar_movimiento_stock_v4/,turno:true,cuenta:(c,m)=>`select count(*) from movimientos_stock where comercio_id='${c.id}' and motivo='${m}'`,
    hacer:m=>{const p=db.productos.find(x=>/producto base/.test(x.nombre));p.stock=Number(p.stock)+3;movimiento(p.id,'ingreso',3,m);return guardar();}},
  cierre:{envio:/rpc\/cerrar_sesion_caja_v4/,turno:true,cuenta:(c,m)=>`select count(*) from cierres_caja where comercio_id='${c.id}' and nota='${m}'`,
    hacer:m=>{const s=f3Estado.session,t=turnoActual(f5SesionIds(s).effectiveId),esp=(Number(s.fondoGeneral)||0)+t.genEfectivo+t.cigEfectivo+t.cobEfectivo-t.egrGeneral-t.egrCigarros;
      const c={id:uid(),desde:t.desde,hasta:new Date().toISOString(),cantVentas:t.ventas.length,total:t.total,porForma:t.porForma,cigTotal:t.cigTotal,esperadoGeneral:esp,contadoGeneral:esp,diferenciaGeneral:0,
        esperadoCigarros:0,contadoCigarros:0,diferenciaCigarros:0,egrGeneral:t.egrGeneral,egrCigarros:0,cajaUnica:true,separaCigarrosAlCierre:false,apartadoCigarrillos:0,_v4cajaId:f3Estado.cajaId,traspasoConfirmado:true,
        retiroGeneral:esp,retiroCigarros:0,quedaGeneral:0,quedaCigarros:0,nota:m,costo:t.costo,responsableNombre:'Prueba',ventaIds:t.ventas.map(v=>v.id),pagoIds:t.pagos.map(p=>p.id),egresoIds:t.egresos.map(e=>e.id)};
      f5EstamparSesionLocal(c,s);const op=f3OperacionCierre(c);db.cierres.push(c);f3MarcarSesionLocalCierrePendiente(c,op,{general:0,cigarros:0});f3Estado.session=null;return guardar(op);}},
};
const hacer=(page,nombre,m)=>page.evaluate(`(async()=>{const r=await (${OPERACIONES[nombre].hacer.toString()})(${JSON.stringify(m)});document.querySelectorAll('.ov').forEach(o=>o.remove());return !!r;})()`);
// Todo lo que el comercio abierto tiene del otro: pantalla, memoria, base local, cola y servidor.
async function ajeno(page,yo,otro){
  const enPagina=await page.evaluate(async({marca,id})=>{
    const r=[],mira=(donde,x)=>{const t=typeof x==='string'?x:JSON.stringify(x)||'';if(t.includes(marca))r.push(donde);};
    mira('pantalla',document.body.innerText);mira('memoria',db);mira('estado de sincronización',f3Estado);mira('ticket',ticket);
    const local=await leerLocalIdb(),cola=await f3LeerOutbox();mira('base local',local&&local.db);mira('cola',cola);
    const n=cola.filter(o=>o.comercioId&&o.comercioId!==id).length;if(n)r.push(n+' operación(es) de otro comercio en la cola');
    const anon=await leerIdbPorNombre('MiComercio-F1-anon');if(anon&&baseTieneDatosReales(anon.db))r.push('base sin usuario con datos');
    if(Number(db.config.fondoCaja)===-1)r.push('configuración');return r;
  },{marca:otro.marca,id:yo.id});
  const tablas={productos:'nombre',clientes:'nombre',egresos:'nota',movimientos_stock:'motivo',pagos_fiado:'nota',cierres_caja:'nota'};
  for(const [t,c] of Object.entries(tablas))if(sql(`select count(*) from ${t} where comercio_id='${yo.id}' and ${c} like '%${otro.marca}%'`)!=='0')enPagina.push('servidor: '+t);
  if(sql(`select count(*) from ventas v join venta_items i on i.venta_id=v.id where v.comercio_id='${yo.id}' and i.nombre_snapshot like '%${otro.marca}%'`)!=='0')enPagina.push('servidor: ventas');
  if(sql(`select count(*) from comercio_configuracion x where comercio_id='${yo.id}' and x::text like '%${otro.marca}%'`)!=='0')enPagina.push('servidor: configuración');
  if(sql(`select count(*) from datos_kiosco where id='${yo.userId}' and db::text like '%${otro.marca}%'`)!=='0')enPagina.push('servidor: copia anterior a V4');
  return enPagina;
}
// Cola y datos del comercio que no está abierto, leídos de su propia base.
const deOtraBase=(page,userId,marca)=>page.evaluate(async({n,marca})=>{const d=await abrirIdbTemporal(n);if(!d)return null;try{const tx=d.transaction(F1_OUTBOX_STORE,'readonly');
  const all=await idbReq(tx.objectStore(F1_OUTBOX_STORE).getAll());return all.filter(o=>Number(o.schemaVersion)>=4&&JSON.stringify(o).includes(marca)).map(o=>o.estado);}finally{d.close();}},{n:'MiComercio-F1-'+userId,marca});
async function vaciarCola(page){
  const fin=Date.now()+60000;
  for(;;){
    const q=await page.evaluate(async()=>{await f3ProcesarOutbox({allowHidden:true}).catch(()=>{});return (await f3LeerOutbox()).filter(o=>Number(o.schemaVersion)>=4&&o.estado!=='confirmado_v4').map(o=>o.operationType+':'+o.estado+':'+(o.ultimoError||''));});
    if(!q.length)return [];if(Date.now()>fin)return q;await page.waitForTimeout(700);
  }
}

// Otras pruebas de Docker usan estas mismas piezas.
module.exports={chromium,ENTORNO,URL_APP,LOCAL,UNO,DOS,sql,comercios,ingresar,listo,turno,vaciarCola};
if(require.main===module)(async()=>{
  if(!fs.existsSync(path.join(ENTORNO,'generado/local.json')))throw new Error('Falta MC_ENTORNO');
  const cred=await comercios(),corrida=Date.now().toString(36),r={version:'',escenarios:[],problemas:[]};
  const ver=(ok,texto)=>{r.escenarios.push((ok?'OK   ':'FALLA ')+texto);console.log((ok?'OK    ':'FALLA ')+texto);if(!ok)r.problemas.push(texto);return ok;};
  const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true}),errores=[],externas=[];
  const contexto=async()=>{
    const ctx=await browser.newContext({viewport:{width:1366,height:900},locale:'es-AR',timezoneId:'America/Argentina/Buenos_Aires',serviceWorkers:'block'});
    ctx.reglas={retener:null,cortar:null,rechazar:null};
    await ctx.route('**/*',async x=>{
      const q=x.request(),u=q.url(),k=ctx.reglas.retener;
      if(!(LOCAL.test(u)||u.startsWith('data:')||u.startsWith('blob:'))){externas.push(u);return x.abort();}
      // Un rechazo pasajero de PostgreSQL (40001): la operación se reintenta sin frenar al resto.
      if(ctx.reglas.rechazar&&ctx.reglas.rechazar.test(u)&&q.method()!=='OPTIONS')return x.fulfill({status:409,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:'{"code":"40001","message":"could not serialize access"}'}).catch(()=>{});
      if(ctx.reglas.cortar&&ctx.reglas.cortar.test(u)&&q.method()!=='OPTIONS')return x.abort('internetdisconnected').catch(()=>{});
      if(k&&k.url.test(u)&&q.method()!=='OPTIONS'&&(q.method()==='GET')===k.descarga){
        ctx.reglas.retener=null;const resp=await x.fetch().catch(()=>null);k.llego();const modo=await k.soltar;
        return (modo==='cortar'||!resp?x.abort('connectionreset'):x.fulfill({response:resp})).catch(()=>{});
      }
      return x.continue().catch(()=>{});
    });
    ctx.retener=(url,descarga=false)=>{const k={url,descarga};k.soltar=new Promise(s=>k.suelta=s);k.enCamino=new Promise((s,n)=>{k.llego=s;setTimeout(()=>n(new Error('NO_LLEGO_EL_PEDIDO '+url)),30000);});k.enCamino.catch(()=>{});ctx.reglas.retener=k;return k;};
    const page=await ctx.newPage();page.setDefaultTimeout(40000);page.on('pageerror',e=>{if(!/Prueba local/.test(e.message))errores.push(e.message);});page.avisosSalida=0;page.on('dialog',d=>{if(d.type()!=='beforeunload')return d.dismiss();page.avisosSalida++;return d.accept();});
    await page.goto(URL_APP);return {ctx,page};
  };
  // Con recarga=false se prueba el control en memoria solo, sin la ayuda de la página nueva.
  const sinRecarga=page=>page.evaluate(()=>{if(typeof f3RecargarTrasSalir==='function')f3RecargarTrasSalir=()=>false;});
  const activo=n=>!SOLO.length||SOLO.includes(n);
  try{
    // Preparación: alta de los dos comercios (una sola vez), un cliente y la configuración que los distingue.
    for(const c of [UNO,DOS]){
      const {ctx,page}=await contexto();r.version=await page.evaluate(()=>MICOMERCIO_BUILD.packageEdition);await ingresar(page,c);
      await page.evaluate(async({marca,fondo})=>{const fin=Date.now()+8000;while(!db.clientes.some(x=>x.nombre===marca+' cliente base'&&x.saldo>=5000)&&Date.now()<fin)await new Promise(r=>setTimeout(r,250));
        if(!db.clientes.some(x=>x.nombre===marca+' cliente base'))db.clientes.push({id:uid(),nombre:marca+' cliente base',tel:'',saldo:0,alta:new Date().toISOString()});
        db.config.fondoCaja=fondo;db.config.moduloCigarros=false;await guardar();
        // Deuda suficiente para poder cobrarle al cliente en cada escenario.
        const bases=db.clientes.filter(x=>x.nombre===marca+' cliente base'),cl=bases[0];if(!bases.some(x=>Number(x.saldo||0)>=5000)){f3AsegurarSesionLocal();
          const aj={id:uid(),clienteId:cl.id,monto:50000,motivo:marca+' deuda inicial',anterior:0,nuevo:50000,fecha:new Date().toISOString(),fechaOrigen:hoy(),plazoFiadoDias:30,venceFiado:fechaMasDiasISO(new Date().toISOString(),30)};
          const op=f3OperacionAjusteFiado(aj);db.ajustesFiado.push(aj);await guardar(op);}},c);
      const q=await vaciarCola(page);if(q.length)throw new Error('PREPARACION '+c.nombre+': '+q.join(' | '));await ctx.close();
    }
    console.log('Versión',r.version);
    const {ctx,page}=await contexto();await sinRecarga(page);
    const conDeuda=p=>p.waitForFunction(()=>db.clientes.some(x=>/cliente base/.test(x.nombre)&&Number(x.saldo)>=100),null,{timeout:60000});
    await ingresar(page,UNO);await conDeuda(page);
    let n=0;const marca=(c,t)=>`${c.marca} ${t} ${corrida}-${++n}`;

    const asentar=(page,c,t)=>listo(page,c.id,true).catch(()=>ver(false,t+': '+c.nombre+' no termina de descargar sus datos'));
    // 1. Envíos: el servidor aplica el cambio de Uno, la respuesta llega con Dos abierto.
    for(const nombre of Object.keys(OPERACIONES)){
      if(!activo(nombre))continue;
      const op=OPERACIONES[nombre],m=marca(UNO,nombre);
      if(op.turno)await turno(page);
      const q0=await vaciarCola(page);if(q0.length)ver(false,`${nombre}: cola de Uno trabada antes de empezar: ${q0.join(' | ')}`);
      const k=ctx.retener(op.envio);await hacer(page,nombre,m);
      await k.enCamino;await salir(page);await ingresar(page,DOS,{quieta:false});
      k.suelta();await page.waitForTimeout(2500);await asentar(page,DOS,nombre);
      const a=await ajeno(page,DOS,UNO);ver(!a.length,`${nombre}: respuesta tardía de Uno con Dos abierto${a.length?' → '+a.join(', '):''}`);
      const fondo=await page.evaluate(()=>Number(db.config.fondoCaja));if(fondo!==DOS.fondo)ver(false,`${nombre}: fondo de caja de Dos es ${fondo}`);
      const cola=await deOtraBase(page,UNO.userId,m);ver(cola&&cola.length>0,`${nombre}: la operación sigue en la base de Uno (${(cola||[]).join(',')||'no está'})`);
      // Dos trabaja normalmente mientras tanto.
      const m2=marca(DOS,nombre);if(op.turno)await turno(page);await hacer(page,nombre,m2);const q2=await vaciarCola(page);
      ver(!q2.length&&sql(op.cuenta(DOS,m2))==='1',`${nombre}: Dos guarda y sincroniza lo suyo una vez${q2.length?' → '+q2.join(' | '):''}`);
      await salir(page);await ingresar(page,UNO);const q=await vaciarCola(page);
      ver(!q.length&&sql(op.cuenta(UNO,m))==='1',`${nombre}: al volver Uno queda una sola vez en el servidor${q.length?' → '+q.join(' | '):' ('+sql(op.cuenta(UNO,m))+')'}`);
      const b=await ajeno(page,UNO,DOS);ver(!b.length,`${nombre}: Uno no tiene nada de Dos${b.length?' → '+b.join(', '):''}`);
    }

    // 2. Descargas: otro equipo de Uno carga datos; la bajada queda retenida y llega con Dos abierto.
    if(activo('descargas')){
      const otro=await contexto();await ingresar(otro.page,UNO);await turno(otro.page);
      for(const [tabla,nombre] of [['productos','producto'],['clientes','cliente'],['comercio_configuracion','configuracion'],['ventas','venta'],['movimientos_stock','compra_stock'],['pagos_fiado','fiado'],['egresos','egreso']]){
        const m=marca(UNO,'desde otro equipo '+nombre);
        // La marca se busca en el equipo que descarga: primero se retiene y después se carga.
        await page.evaluate(()=>{f32DetenerPull();});await page.waitForFunction(()=>!f32Procesando&&!f32Descargando);
        await hacer(otro.page,nombre,m);const q=await vaciarCola(otro.page);if(q.length)ver(false,`descarga ${tabla}: ${q.join(' | ')}`);
        const k=ctx.retener(new RegExp('/rest/v1/'+tabla+'\\?'),true);
        // Puede saltearse si justo hay un envío en curso: se insiste hasta que sale el pedido y se anota por qué esperó.
        let sale=false;k.enCamino.then(()=>sale=true,()=>{});
        while(!sale){const motivo=await Promise.race([k.enCamino.then(()=>''),page.evaluate(()=>f32SincronizarAhora().then(x=>x&&x.reason||'terminó sin pedirla',e=>'ERROR '+e.message))]);if(motivo){console.log('      descarga '+tabla+' esperó: '+motivo);await page.waitForTimeout(400);}}
        await salir(page);await ingresar(page,DOS,{quieta:false});k.suelta();await page.waitForTimeout(2500);await asentar(page,DOS,'descarga '+tabla);
        const a=await ajeno(page,DOS,UNO);ver(!a.length,`descarga ${tabla}: llega con Dos abierto${a.length?' → '+a.join(', '):''}`);
        await salir(page);await ingresar(page,UNO);await page.evaluate(()=>f32SincronizarAhora().catch(()=>{}));
        const limite=Date.now()+30000;let esta=false;while(!esta&&Date.now()<limite){esta=await page.evaluate(m=>JSON.stringify(db).includes(m),m);if(!esta)await page.waitForTimeout(500);}
        ver(esta,`descarga ${tabla}: al volver, Uno recibe el dato del otro equipo`);
      }
      await otro.ctx.close();
    }

    // 3. Sin conexión: Uno vende, cobra y carga sin red; sale y entra Dos; vuelve Uno.
    if(activo('desconexion')){
      const ms={};await conDeuda(page);await turno(page);await ctx.setOffline(true);await page.waitForFunction(()=>!enLinea);
      for(const nombre of ['producto','cliente','venta','fiado','egreso','compra_stock']){ms[nombre]=marca(UNO,'sin red '+nombre);await hacer(page,nombre,ms[nombre]);}
      const sinRed=await salir(page,{exigir:false});
      r.salirSinRed=sinRed===false?'la app no deja salir sin conexión':'sale sin conexión';
      ctx.reglas.cortar=/\/rest\/v1\//;await ctx.setOffline(false);
      if(sinRed===false){await page.waitForFunction(()=>enLinea);await salir(page);}
      ctx.reglas.cortar=null;await ingresar(page,DOS,{quieta:false});await page.waitForTimeout(2500);
      const a=await ajeno(page,DOS,UNO);ver(!a.length,`desconexión: Dos no recibe nada de Uno${a.length?' → '+a.join(', '):''}`);
      for(const x in ms)ver((await deOtraBase(page,UNO.userId,ms[x]))?.length>0&&sql(OPERACIONES[x].cuenta(UNO,ms[x]))==='0',`desconexión: ${x} de Uno sigue pendiente en su base`);
      await salir(page);await ingresar(page,UNO);const q=await vaciarCola(page);
      for(const x in ms)ver(sql(OPERACIONES[x].cuenta(UNO,ms[x]))==='1',`reconexión: ${x} de Uno llega una sola vez${q.length?' → '+q.join(' | '):''}`);
    }
    // 4. La conexión se corta con la respuesta en camino y Dos ya abierto.
    if(activo('corte')){
      await turno(page);const m=marca(UNO,'corte venta'),k=ctx.retener(OPERACIONES.venta.envio);await hacer(page,'venta',m);await k.enCamino;
      await salir(page);await ingresar(page,DOS,{quieta:false});k.suelta('cortar');await page.waitForTimeout(2500);
      const a=await ajeno(page,DOS,UNO),pausa=await page.evaluate(()=>!!f3SyncPausa());
      ver(!a.length&&!pausa,`corte: la falla de Uno no frena ni ensucia a Dos${a.length?' → '+a.join(', '):pausa?' → Dos quedó en pausa':''}`);
      await salir(page);await ingresar(page,UNO);const q=await vaciarCola(page);ver(!q.length&&sql(OPERACIONES.venta.cuenta(UNO,m))==='1','corte: al volver, la venta de Uno queda una sola vez');
    }
    // 5. El mismo usuario sale y vuelve a entrar con una respuesta en camino.
    if(activo('mismo')){
      await turno(page);const m=marca(UNO,'mismo usuario'),k=ctx.retener(OPERACIONES.egreso.envio);await hacer(page,'egreso',m);await k.enCamino;
      await salir(page);await ingresar(page,UNO,{quieta:false});k.suelta();const q=await vaciarCola(page);
      ver(!q.length&&sql(OPERACIONES.egreso.cuenta(UNO,m))==='1'&&await page.evaluate(m=>db.egresos.filter(e=>e.nota===m).length===1,m),`mismo usuario: reingresa y la operación queda una vez${q.length?' → '+q.join(' | '):''}`);
    }
    // 6. Dueño y empleado del mismo comercio: cada uno con su base y su cola.
    if(activo('empleado')){
      // Problema aparte, también en REV118: la app registra el equipo con una operación que no incluye al usuario, el
      // servidor la da por repetida y rechaza a la segunda persona (F5_DEVICE_REVOKED). Se libera para probar el aislamiento.
      const liberarEquipo=()=>sql(`delete from operaciones_procesadas where comercio_id='${UNO.id}' and operation_id like 'device-register:%'`);
      if(!cred.empleado){
        const usuario='emp'+corrida,clv=clave();
        cred.empleado={usuario,clave:clv,codigo:await page.evaluate(async({usuario,clv})=>{const permisos=Object.fromEntries(F5_EMPLOYEE_PERMISSION_KEYS.map(k=>[k,true]));
          await f5MembersRequest(f5PayloadCrearEmpleado({nombre:'Empleado de prueba',usuario,clave:clv},permisos));return (await f5MembersRequest({accion:'codigo_comercio'})).comercio;},{usuario,clv})};
        fs.writeFileSync(CRED,JSON.stringify(cred,null,2)+'\n');
      }
      await turno(page);const m=marca(UNO,'dueño');const k=ctx.retener(OPERACIONES.egreso.envio);await hacer(page,'egreso',m);await k.enCamino;
      await salir(page);liberarEquipo();await ingresarEmpleado(page,cred.empleado,UNO);const emp=await page.evaluate(()=>sesion.user.id);k.suelta();await page.waitForTimeout(2000);
      ver(emp!==UNO.userId&&!(await page.evaluate(async m=>(await f3LeerOutbox()).some(o=>JSON.stringify(o).includes(m)),m)),'empleado: la operación del dueño no entra en la cola del empleado');
      // Sin turno: el servidor no deja abrir otro en un equipo donde sigue abierto el del dueño.
      const me=marca(UNO,'empleado');await hacer(page,'producto',me);const qe=await vaciarCola(page);
      ver(!qe.length&&sql(OPERACIONES.producto.cuenta(UNO,me))==='1',`empleado: lo que carga queda una vez${qe.length?' → '+qe.join(' | '):''}`);
      await salir(page);liberarEquipo();await ingresar(page,UNO);const q=await vaciarCola(page);ver(!q.length&&sql(OPERACIONES.egreso.cuenta(UNO,m))==='1','empleado: al volver el dueño, lo suyo queda una vez');
    }
    // 7. Trabajo a medio hacer: el ticket sin cobrar de Uno no aparece en Dos.
    if(activo('ticket')){
      await page.evaluate(()=>{const p=db.productos.find(x=>/producto base/.test(x.nombre));ticket=[{id:uid(),tipo:'producto',prodId:p.id,nombre:p.nombre,precio:p.precio,cant:2}];});
      await salir(page);await ingresar(page,DOS);const a=await ajeno(page,DOS,UNO);ver(!a.length,`ticket sin cobrar: no pasa a Dos${a.length?' → '+a.join(', '):''}`);
      await salir(page);await ingresar(page,UNO);
    }
    // 7b. El dispositivo deja de guardar: salir se detiene; al liberarse, se reintenta, entra Dos y vuelve Uno.
    if(activo('guardado')){
      const ms={},ops=['producto','cliente','venta','fiado','egreso','compra_stock'];await conDeuda(page);await turno(page);await vaciarCola(page);
      await page.evaluate(()=>{const o=IDBDatabase.prototype.transaction;globalThis.__falla=true;IDBDatabase.prototype.transaction=function(...a){if(globalThis.__falla&&a[1]==='readwrite')throw new DOMException('Prueba local','QuotaExceededError');return o.apply(this,a);};});
      ctx.reglas.cortar=/\/rest\/v1\//;
      for(const nombre of ops){ms[nombre]=marca(UNO,'sin guardar '+nombre);await hacer(page,nombre,ms[nombre]).catch(()=>{});}
      await page.evaluate(()=>{document.querySelectorAll('.ov').forEach(o=>o.remove());document.querySelector('#btnLogout').click();});
      await page.waitForSelector('#salidaReintentar,#loginWrap:not([hidden])',{timeout:30000});
      const sigue=await page.evaluate(ms=>!!sesion&&!!document.querySelector('#salidaReintentar')&&ms.every(m=>JSON.stringify(db).includes(m)),Object.values(ms));
      ver(sigue,'guardado fallido: no cierra la sesión, conserva los seis cambios y ofrece reintentar');
      if(sigue){await page.click('#salidaReintentar');await page.waitForFunction(()=>!f3SalidaEnCurso);ver(await page.evaluate(()=>!!sesion&&!!document.querySelector('#salidaReintentar')),'guardado fallido: reintentar mientras sigue fallando tampoco cierra');}
      await page.evaluate(()=>{globalThis.__falla=false;});if(sigue)await page.click('#salidaReintentar');
      await page.waitForSelector('#loginWrap:not([hidden])',{timeout:30000});ctx.reglas.cortar=null;await ingresar(page,DOS,{quieta:false});await asentar(page,DOS,'guardado fallido');
      const a=await ajeno(page,DOS,UNO);ver(!a.length,`guardado fallido: Dos abre sin nada de Uno${a.length?' → '+a.join(', '):''}`);
      for(const x of ops)ver((await deOtraBase(page,UNO.userId,ms[x]))?.length>0,`guardado fallido: ${x} de Uno quedó en su base`);
      const m2=marca(DOS,'producto');await hacer(page,'producto',m2);const q2=await vaciarCola(page);ver(!q2.length&&sql(OPERACIONES.producto.cuenta(DOS,m2))==='1','guardado fallido: Dos guarda y sincroniza lo suyo');
      await salir(page);await ingresar(page,UNO);const q=await vaciarCola(page);
      for(const x of ops)ver(sql(OPERACIONES[x].cuenta(UNO,ms[x]))==='1',`guardado fallido: al volver Uno, ${x} llega una sola vez (${sql(OPERACIONES[x].cuenta(UNO,ms[x]))})${q.length?' → '+q.join(' | '):''}`);
      const b=await ajeno(page,UNO,DOS);ver(!b.length,`guardado fallido: Uno no tiene nada de Dos${b.length?' → '+b.join(', '):''}`);
    }
    // 7c. Dos equipos del mismo comercio: lo que falló y se recupera no puede pisar lo posterior (revisión de r2).
    if(activo('orden')){
      const a=await contexto(),b=await contexto();await ingresar(a.page,UNO);await ingresar(b.page,UNO);await turno(a.page);await vaciarCola(a.page);
      const fallar=page=>page.evaluate(()=>{const o=IDBDatabase.prototype.transaction;globalThis.__falla=false;IDBDatabase.prototype.transaction=function(...x){if(globalThis.__falla&&x[1]==='readwrite')throw new DOMException('Prueba local','QuotaExceededError');return o.apply(this,x);};});
      await fallar(a.page);
      const crear=(nombre,precio)=>a.page.evaluate(({nombre,precio})=>{const p={id:uid(),nombre,rubro:'Bebidas',unidad:'unidad',precio,costo:50,stock:0,stockBase:0,minimo:0,proveedor:'',ean:''};db.productos.push(p);return guardar().then(()=>true);},{nombre,precio});
      const editar=(nombre,precio,falla)=>a.page.evaluate(async({nombre,precio,falla})=>{globalThis.__falla=falla;db.productos.find(p=>p.nombre===nombre).precio=precio;const ok=await guardar().then(()=>true,()=>false);globalThis.__falla=false;return ok;},{nombre,precio,falla:!!falla});
      const eliminar=nombre=>a.page.evaluate(nombre=>{db.productos=db.productos.filter(p=>p.nombre!==nombre);return guardar().then(()=>true);},nombre);
      const fila=(nombre,campo)=>sql(`select ${campo} from productos where comercio_id='${UNO.id}' and nombre='${nombre}'`);
      const precioEn=(page,nombre)=>page.evaluate(n=>db.productos.find(p=>p.nombre===n)?.precio??null,nombre);
      const bajar=async(page,cond,arg)=>{const fin=Date.now()+30000;for(;;){await page.evaluate(()=>f32SincronizarAhora().catch(()=>{}));if(await page.evaluate(cond,arg))return true;if(Date.now()>fin)return false;await page.waitForTimeout(400);}};
      const reabrir=async x=>{await x.page.waitForFunction(()=>!pendienteSubir&&!persistenciasIdbPendientes,null,{timeout:30000}).catch(()=>{});await x.page.reload();await listo(x.page,UNO.id,true);};
      const precio=marca(UNO,'orden precio');await crear(precio,80);await vaciarCola(a.page);
      ver(await bajar(b.page,n=>db.productos.find(p=>p.nombre===n)?.precio===80,precio),'orden: el segundo equipo recibe el producto a $80');
      const f1=await editar(precio,100,true),f2=await editar(precio,250),q1=await vaciarCola(a.page),srv=fila(precio,'precio::float8');
      ver(!f1&&f2&&!q1.length&&srv==='250',`orden: $80, $100 fallido, $250 → servidor ${srv}${q1.length?' → '+q1.join(' | '):''}`);
      // El segundo equipo baja hasta la última versión del servidor y se compara lo que muestra.
      await bajar(b.page,n=>db.productos.find(p=>p.nombre===n)?.precio===250,precio);const en=[await precioEn(a.page,precio),await precioEn(b.page,precio)];
      ver(en.join()==='250,250',`orden: equipo uno ${en[0]}, equipo dos ${en[1]}`);
      const varias=marca(UNO,'orden varias');await crear(varias,10);for(const n of [20,30,40])await editar(varias,n,true);await editar(varias,55);const q2=await vaciarCola(a.page);
      await bajar(b.page,n=>db.productos.find(p=>p.nombre===n)?.precio===55,varias);
      ver(!q2.length&&fila(varias,'precio::float8')==='55'&&await precioEn(b.page,varias)===55,`orden: tres fallas seguidas y una correcta → servidor ${fila(varias,'precio::float8')}, equipo dos ${await precioEn(b.page,varias)}`);
      const borrados=[];
      for(let i=0;i<6;i++){
        const m=marca(UNO,'orden borrado');borrados.push(m);await crear(m,10);await vaciarCola(a.page);await bajar(b.page,n=>db.productos.some(p=>p.nombre===n),m);
        if(i<3){await editar(m,20,true);await eliminar(m);} // edición fallida y borrado
        else{await a.ctx.setOffline(true);await a.page.waitForFunction(()=>!enLinea);await editar(m,20);await eliminar(m);await a.ctx.setOffline(false);await a.page.waitForFunction(()=>enLinea);} // las dos sin conexión
        await vaciarCola(a.page);
      }
      const vivos=borrados.filter(m=>fila(m,'deleted_at is null')!=='f');
      ver(!vivos.length,`orden: ${borrados.length-vivos.length} de ${borrados.length} productos editados y eliminados quedan eliminados en el servidor`);
      await bajar(b.page,ns=>!db.productos.some(p=>ns.includes(p.nombre)),borrados);
      const sobran=async p=>(await p.evaluate(ns=>db.productos.filter(x=>ns.includes(x.nombre)).length,borrados));
      ver(!(await sobran(a.page))&&!(await sobran(b.page)),'orden: los eliminados no aparecen en ninguno de los dos equipos');
      // Stock y venta: cada movimiento entra una vez y los dos equipos calculan lo mismo.
      const st=marca(UNO,'orden stock');await crear(st,100);await vaciarCola(a.page);
      const mover=(n,cant,falla)=>a.page.evaluate(async({n,cant,falla})=>{globalThis.__falla=falla;const p=db.productos.find(x=>x.nombre===n);p.stock=Number(p.stock)+cant;movimiento(p.id,'ingreso',cant,n+' +'+cant);const ok=await guardar().then(()=>true,()=>false);globalThis.__falla=false;return ok;},{n,cant,falla:!!falla});
      const vender=(n,falla)=>a.page.evaluate(async({n,falla})=>{globalThis.__falla=falla;const p=db.productos.find(x=>x.nombre===n);ticket=[{id:uid(),tipo:'producto',prodId:p.id,nombre:n,precio:p.precio,cant:1}];recibido='';clienteFiado='';if(cerrarVenta('efectivo')===false)throw new Error('VENTA_NO_CERRADA');await colaPersistenciaIdb;globalThis.__falla=false;document.querySelectorAll('.ov').forEach(o=>o.remove());},{n,falla:!!falla});
      await mover(st,10);await mover(st,5,true);await vender(st,true);await vender(st);await mover(st,3);const q3=await vaciarCola(a.page);
      const n=sql(`select (select count(*)||'/'||coalesce(sum(cantidad),0)::float8 from movimientos_stock m join productos p on p.id=m.producto_id where p.comercio_id='${UNO.id}' and p.nombre='${st}')||' '||(select count(*) from venta_items where nombre_snapshot='${st}')`);
      const stock=p=>p.evaluate(n=>Number(db.productos.find(x=>x.nombre===n)?.stock),st);await bajar(b.page,n=>Number(db.productos.find(x=>x.nombre===n)?.stock)===16,st);
      ver(!q3.length&&n==='5/16 2'&&await stock(a.page)===16&&await stock(b.page)===16,`orden: stock y ventas fallidos → servidor ${n} (movimientos/stock ventas), equipo uno ${await stock(a.page)}, equipo dos ${await stock(b.page)}${q3.length?' → '+q3.join(' | '):''}`);
      // Cerrar y volver a abrir los dos equipos.
      await reabrir(a);await reabrir(b);await vaciarCola(a.page);await vaciarCola(b.page);
      for(const [quien,x] of [['uno',a],['dos',b]]){
        await bajar(x.page,n=>db.productos.find(p=>p.nombre===n)?.precio===250,precio);const v=[await precioEn(x.page,precio),await precioEn(x.page,varias),await stock(x.page),await sobran(x.page)].join();
        ver(v==='250,55,16,0',`orden: después de reiniciar, equipo ${quien} tiene ${v} (precio, varias, stock, eliminados)`);
      }
      ver(fila(precio,'precio::float8')==='250'&&!borrados.some(m=>fila(m,'deleted_at is null')!=='f'),'orden: después de reiniciar, el servidor conserva $250 y los eliminados');
      await a.ctx.close();await b.ctx.close();
    }
    // 7d. Una venta espera reintento y la persona cierra la caja: el cierre no puede dejarla afuera.
    if(activo('cierre_orden')){
      const bien=[];
      for(let i=0;i<3;i++){
        await turno(page);const m0=marca(UNO,'antes'),m=marca(UNO,'venta en espera'),c=marca(UNO,'cierre');
        await hacer(page,'venta',m0);await vaciarCola(page);
        ctx.reglas.rechazar=OPERACIONES.venta.envio;await hacer(page,'venta',m);
        await page.waitForFunction(async m=>(await f3LeerOutbox()).some(o=>o.operationType==='registrar_venta_v4'&&o.estado==='reintento_v4'&&JSON.stringify(o).includes(m)),m);
        await hacer(page,'cierre',c);await page.evaluate(()=>f3ProcesarOutbox({allowHidden:true}));await page.waitForTimeout(800);
        const antes=sql(OPERACIONES.cierre.cuenta(UNO,c));ctx.reglas.rechazar=null;const q=await vaciarCola(page);
        const s=`cierre antes que la venta: ${antes==='1'?'sí':'no'}, ventas ${sql(OPERACIONES.venta.cuenta(UNO,m))}, cierres ${sql(OPERACIONES.cierre.cuenta(UNO,c))}${q.length?' → '+q.join(' | '):''}`;bien.push(s);
      }
      ver(bien.every(s=>s==='cierre antes que la venta: no, ventas 1, cierres 1'),'cierre con una venta en espera: '+[...new Set(bien)].join(' // '));
    }
    // 8. Recorrido tal como lo hace la persona, con la página nueva que abre Cerrar sesión.
    if(activo('recarga')&&await page.evaluate(()=>typeof f3RecargarTrasSalir==='function')){
      r.antesDeRecargar=await page.evaluate(()=>({guardando:persistenciasIdbPendientes,pendienteSubir}));await page.reload();await listo(page,UNO.id,true);await turno(page);await page.evaluate(()=>{globalThis.__vieja=true;});page.avisosSalida=0;
      const m=marca(UNO,'recarga venta'),k=ctx.retener(OPERACIONES.venta.envio);await hacer(page,'venta',m);await k.enCamino;
      await page.evaluate(()=>{document.querySelectorAll('.ov').forEach(o=>o.remove());document.querySelector('#btnLogout').click();});
      await page.waitForFunction(()=>!globalThis.__vieja&&document.querySelector('#loginEmail')?.offsetParent,null,{timeout:30000});
      ver(!page.avisosSalida,'recarga al salir: el navegador no pregunta si querés salir');
      await ingresar(page,DOS,{quieta:false});k.suelta();await page.waitForTimeout(2500);const a=await ajeno(page,DOS,UNO);
      ver(!a.length,`recarga al salir: Dos abre limpio${a.length?' → '+a.join(', '):''}`);
      await page.evaluate(()=>document.querySelector('#btnLogout').click());await page.waitForTimeout(1500);await ingresar(page,UNO);const q=await vaciarCola(page);
      ver(!q.length&&sql(OPERACIONES.venta.cuenta(UNO,m))==='1','recarga al salir: la venta de Uno queda una sola vez');
    }
    // 8b. El diagnóstico de sólo lectura, sobre las bases reales que dejó el recorrido.
    if(activo('diagnostico')){
      const d=await page.evaluate(c=>(0,eval)(c),fs.readFileSync(path.join(__dirname,'../tools/diagnostico-aislamiento.js'),'utf8'));
      ver(d.bases.length>=2&&!d.senales.length&&!d.errores.length,'diagnóstico: '+d.conclusion+(d.senales.length?' → '+d.senales.map(x=>x.nivel+': '+x.que).join('; '):''));
    }
    // 9. Alta de un comercio nuevo en un navegador donde ya hubo otra sesión: tiene que poder trabajar al terminar.
    // Solo si se pide con MC_SOLO=alta: cada corrida crea un comercio ficticio más en el entorno local.
    if(SOLO.includes('alta')){
      const N={nombre:'Aislamiento Alta '+corrida,marca:'AisAlta',fondo:3000};Object.assign(N,await crearComercio(N.nombre,'alta-'+corrida+'@prueba.local'));N.id=idDe(N.nombre);
      await salir(page);const alta=await ingresar(page,N,{quieta:false});await page.waitForTimeout(3000);
      const e=await page.evaluate(()=>({puede:window.MiComercioF33.estadoLicencia().puedeOperar,aviso:(document.body.innerText.match(/[^\n]*solo lectura[^\n]*/i)||[''])[0].slice(0,120)}));
      ver(alta&&e.puede&&!e.aviso,`alta: el comercio nuevo queda habilitado al terminar (licencia operable: ${e.puede}${e.aviso?', «'+e.aviso+'»':''})`);
      const m=marca(N,'producto');const err=await hacer(page,'producto',m).then(()=>'',x=>x.message.split('\n')[0]);const q=err?[err]:await vaciarCola(page);
      ver(!q.length&&sql(OPERACIONES.producto.cuenta(N,m))==='1',`alta: guarda y sincroniza un producto${q.length?' → '+q.join(' | ').slice(0,200):''}`);
      const a=await ajeno(page,N,UNO);ver(!a.length,`alta: abre sin nada de Uno${a.length?' → '+a.join(', '):''}`);
    }
  }catch(e){r.error=String(e&&e.stack||e).slice(0,1500);}
  finally{
    await browser.close();
    if(r.error||r.problemas.length||errores.length||externas.length)process.exitCode=1;
    console.log(JSON.stringify({version:r.version,comprobaciones:r.escenarios.length,problemas:r.problemas,salirSinRed:r.salirSinRed,antesDeRecargar:r.antesDeRecargar,error:r.error,erroresDePagina:[...new Set(errores)],externasBloqueadas:externas.length},null,1));
  }
})().catch(e=>{console.error(e.message);process.exitCode=1;});
