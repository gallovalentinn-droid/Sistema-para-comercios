const assert=require('node:assert/strict');
const {openShadow}=require('./browser-fixture/shadow.cjs');
(async()=>{
 const h=await openShadow({width:Number(process.env.WIDTH)||1366});
 const p=h.page;
 try{
  await p.evaluate(()=>{
   db.config.moduloCigarros=false;db.config.separaCigarrillosAlCierre=false;db.cierres=[];db.pagos=[];db.egresos=[];
   f3Estado.session=null;
   const s=f3AsegurarSesionLocal();s.fondoGeneral=100;s.fondoCigarros=0;s.rev31AperturaExplicita=true;
   const desde=new Date(Date.now()-3600000).toISOString();
   const anterior=f3Uuid(),actual=s.id;
   db.ventas=Array.from({length:54},(_,i)=>{
    const v={id:uid(),_v4id:f3Uuid(),nro:i+1,fecha:i===53?s.openedAtDevice:desde,total:100,forma:i<12?'transferencia':'efectivo',items:[]};
    if(i===53){v.forma='mixto';v.pagos=[{forma:'efectivo',monto:80},{forma:'transferencia',monto:20}];}
    f5EstamparSesionLocal(v,i===53?s:{...s,id:anterior,sessionSegmentId:anterior,rootSessionId:anterior});
    return v;
   });
   window.par={anterior,actual,desde,fondo:100,compatible:true,ventas:db.ventas.map(v=>({id:v._v4id,segmento:f5SessionKey(v),total:v.total,forma:v.forma,fecha:v.fecha,pagos:v.pagos?.slice().reverse()||[{forma:v.forma,monto:v.total}]}))};
   const original=sb.rpc.bind(sb);
   sb.rpc=async(n,a)=>n==='continuidad_caja_v1'?{data:structuredClone(par)}:original(n,a);
   window.confirm=()=>true;enLinea=true;vista='caja';render();
  });
  await p.waitForSelector('#cambiarContinuidad',{timeout:5000});
  const contar=()=>p.evaluate(()=>turnoActual(par.actual).ventas.length);
  assert.equal(await contar(),1);
  assert.equal(await p.evaluate(()=>{
    const nombre=F3_DEVICE_UUID_KEY_PREFIX+f3Estado.comercioId;
    localStorage.removeItem(nombre);
    const id=f3DeviceUuid(f3Estado.comercioId,f3Estado.deviceUuid);
    return id===f3Estado.deviceUuid&&f3DeviceUuid(f3Estado.comercioId,f3Uuid())===id;
  }),true);
  assert.equal(await p.evaluate(()=>{
    const s=f3Estado.session,h=f88HuellaArqueo(s,turnoActual(par.actual));
    db.cierres.push({id:'otro',ventaIds:[db.ventas.at(-1).id]});
    const r=f88ValidarArqueoActual(s,h);db.cierres.pop();return r.includes('otro cierre');
  }),true);
  assert.equal(await p.evaluate(()=>f130Verificar(f3Estado.session,{...par,ventas:par.ventas.slice(1)})),false);
  assert.equal(await p.evaluate(()=>{const d=structuredClone(par);d.ventas.at(-1).pagos.reverse();d.ventas.at(-1).pagos[0].monto=50;d.ventas.at(-1).pagos[1].monto=50;return f130Verificar(f3Estado.session,d)}),false);
  await p.click('#cambiarContinuidad');await p.waitForFunction(()=>document.querySelector('#cambiarContinuidad')?.innerText==='Separar turnos');
  assert.equal(await contar(),54);
  assert.equal(await p.evaluate(async()=>{await f3LeerEstadoLocal();return f3Estado.session.continuidad?.anterior===par.anterior}),true);
  await p.evaluate(()=>render());
  await p.click('#cambiarContinuidad');await p.waitForFunction(()=>document.querySelector('#cambiarContinuidad')?.innerText==='Reunir para el arqueo');
  assert.equal(await contar(),1);
  await p.click('#cambiarContinuidad');await p.waitForFunction(()=>document.querySelector('#cambiarContinuidad')?.innerText==='Separar turnos');
  await p.evaluate(()=>{globalThis.__miCajaVista='cierre';render();});
  await p.fill('#contadoG','4280');await p.click('#pasoCajaSiguiente');await p.click('#pasoCajaFinalizar');
  await p.click('[data-destino-caja="retirar_todo"]');await p.fill('#responsableCierreCaja','Prueba');await p.click('#cerrarCaja');
  await p.evaluate(()=>{par.compatible=false;});await p.click('#okC');
  await p.waitForFunction(()=>!cierreEnProceso);
  assert.equal(await p.evaluate(()=>db.cierres.length),0);
  await p.evaluate(()=>{par.compatible=true;});await p.click('#cerrarCaja');await p.click('#okC');
  await p.waitForFunction(()=>db.cierres.length===1&&!f3Estado.session,null,{timeout:5000});
  assert.deepEqual(await p.evaluate(()=>{const c=db.cierres[0];return [c.cantVentas,c.total,c.esperadoGeneral,new Set(c.ventaIds).size,db.ventas.filter(v=>f5SessionKey(v)===par.anterior).length]}),[54,5400,4280,54,53]);
  console.log('OK revisión, persistencia, separación, cambios concurrentes y cierre con un fondo');
 }finally{await h.close();}
})().catch(e=>{console.error(e.message.slice(0,300));process.exitCode=1;});
