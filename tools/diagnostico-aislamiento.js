/* MiComercio: diagnóstico de mezcla de comercios en un dispositivo. EXCLUSIVAMENTE DE LECTURA.
   Uso: abrir la beta en el navegador de ese dispositivo, F12 > Consola, pegar este archivo completo y Enter.
   - Sólo abre las bases que ya existen, con transacciones 'readonly'. No crea, corrige ni borra nada.
   - No usa la red y no envía el resultado: queda en la consola para copiarlo a mano.
   - No muestra nombres, correos, importes, claves ni tokens. Cada cuenta y cada comercio se ven como un código corto.
   Que no encuentre señales no demuestra que el dispositivo esté limpio: ver "alcance" en el resultado. */
(async()=>{
  'use strict';
  const PREFIJO='MiComercio-F1-',SIN_CUENTA=PREFIJO+'anon';
  const COLECCIONES=['productos','clientes','ventas','movs','pagos','cierres','combos','egresos','ajustesFiado','promociones'];
  const TERMINADAS=['confirmado_v3','confirmado_v4','descartada_v4'];
  // Los identificadores de prueba comparten el comienzo: se muestran las dos puntas.
  const corto=id=>{const t=String(id||'').replace(/-/g,'');return t.length>12?t.slice(0,4)+'…'+t.slice(-4):t;};
  const pedir=r=>new Promise((ok,mal)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>mal(r.error);});
  const abrir=nombre=>new Promise((ok,mal)=>{
    const r=indexedDB.open(nombre);
    r.onupgradeneeded=()=>r.transaction.abort(); // desapareció entre el listado y la apertura: no se crea
    r.onsuccess=()=>{r.result.onversionchange=()=>r.result.close();ok(r.result);};
    r.onerror=()=>mal(r.error);r.onblocked=()=>mal(new Error('BASE_OCUPADA'));
  });
  async function leer(nombre){
    const d=await abrir(nombre);
    try{
      const stores=[...COLECCIONES,'meta','outbox'].filter(s=>d.objectStoreNames.contains(s));
      if(!stores.includes('meta'))return null;
      const tx=d.transaction(stores,'readonly'),filas={};
      const [estado,f3]=await Promise.all([pedir(tx.objectStore('meta').get('state')),pedir(tx.objectStore('meta').get('f3-state')),
        ...stores.filter(s=>s!=='meta').map(s=>pedir(tx.objectStore(s).getAll()).then(x=>{filas[s]=x;}))]);
      return {nombre,filas,estado:estado?.value||{},f3:f3?.value||{}};
    }finally{d.close();}
  }
  if(typeof indexedDB.databases!=='function'){console.warn('Este navegador no permite listar las bases. Hacerlo desde Chrome o Edge actualizado.');return null;}
  const nombres=(await indexedDB.databases()).map(b=>b.name||'').filter(n=>n.startsWith(PREFIJO)),bases=[],errores=[];
  for(const n of nombres){
    try{const b=await leer(n);if(b)bases.push(b);}
    catch(e){errores.push({cuenta:n===SIN_CUENTA?'sin cuenta':corto(n.slice(PREFIJO.length)),error:String(e&&e.name||e)});}
  }
  const senales=[],agregar=(nivel,base,que,cantidad,otro)=>senales.push({nivel,cuenta:base.cuenta,comercio:base.comercio,que,cantidad,...(otro?{otraCuenta:otro.cuenta,otroComercio:otro.comercio}:{})});
  for(const b of bases){
    b.sinCuenta=b.nombre===SIN_CUENTA;
    b.cuenta=b.sinCuenta?'sin cuenta':corto(b.nombre.slice(PREFIJO.length));
    b.propio=String(b.f3.comercioId||'');b.comercio=corto(b.propio)||'sin identificar';
    b.ids=new Set(COLECCIONES.flatMap(c=>(b.filas[c]||[]).flatMap(x=>[x.id,x._v4id].filter(Boolean).map(id=>c+':'+id))));
    b.registros=COLECCIONES.reduce((n,c)=>n+(b.filas[c]||[]).length,0);
    const ops=b.filas.outbox||[],ajeno=id=>!!(id&&b.propio&&String(id)!==b.propio);
    b.pendientes=ops.filter(o=>!TERMINADAS.includes(o.estado)).length;
    if(b.sinCuenta){if(b.registros)agregar('revisar',b,'hay registros guardados sin cuenta',b.registros);continue;}
    const enCola=ops.filter(o=>ajeno(o.comercioId)||ajeno(o.payload?.comercio_id)||ajeno(o.payload?.p_comercio_id)).length;
    if(enCola)agregar('mezcla',b,'operaciones de otro comercio en la cola',enCola);
    const enEspera=Object.entries(b.f3.pull?.diferidos||{}).flatMap(([k,v])=>k==='config'?(v?[v]:[]):Object.values(v||{})).filter(x=>ajeno(x?.row?.comercio_id)).length;
    if(enEspera)agregar('mezcla',b,'cambios de otro comercio esperando aplicarse',enEspera);
    const marcados=COLECCIONES.reduce((n,c)=>n+(b.filas[c]||[]).filter(x=>ajeno(x.comercio_id)||ajeno(x.comercioId)).length,0);
    if(marcados)agregar('mezcla',b,'registros con el identificador de otro comercio',marcados);
  }
  // Cada registro tiene un identificador al azar: el mismo en dos comercios indica que se copió de uno al otro.
  for(let i=0;i<bases.length;i++)for(let j=i+1;j<bases.length;j++){
    const a=bases[i],b=bases[j],conCuenta=!a.sinCuenta&&!b.sinCuenta;
    if(conCuenta&&a.propio&&a.propio===b.propio)continue; // dueño y empleado del mismo comercio
    const porTipo=COLECCIONES.map(c=>[c,(a.filas[c]||[]).filter(x=>[x.id,x._v4id].some(id=>id&&b.ids.has(c+':'+id))).length]).filter(x=>x[1]);
    if(porTipo.length)agregar(conCuenta&&a.propio&&b.propio?'mezcla':'revisar',a,'los mismos registros en dos bases: '+porTipo.map(x=>x.join(' ')).join(', '),porTipo.reduce((n,x)=>n+x[1],0),b);
    const nombre=x=>String(x.estado.config?.nombre||'').trim().toLowerCase();
    if(conCuenta&&nombre(a)&&nombre(a)===nombre(b)&&nombre(a)!=='mi comercio')agregar('revisar',a,'el mismo nombre de comercio en dos comercios distintos',1,b);
  }
  const conCuenta=bases.filter(b=>!b.sinCuenta),comercios=new Set(conCuenta.map(b=>b.propio).filter(Boolean));
  const resultado={
    herramienta:'diagnostico-aislamiento 1',fecha:new Date().toISOString(),
    version:typeof MICOMERCIO_BUILD!=='undefined'?MICOMERCIO_BUILD.packageEdition:'sin identificar',
    conclusion:senales.some(s=>s.nivel==='mezcla')?'hay mezcla: no borrar los datos del navegador hasta revisarlo'
      :errores.length?'incompleto: no se pudieron leer todas las bases'
      :senales.length?'hay algo para revisar a mano'
      :!bases.length?'no hay datos de MiComercio en este navegador'
      :comercios.size>1?'se usó con más de un comercio y no se encontraron señales'
      :'un solo comercio en este navegador: no hay con qué comparar',
    bases:bases.map(b=>({cuenta:b.cuenta,comercio:b.comercio,registros:b.registros,operacionesPendientes:b.pendientes,...Object.fromEntries(COLECCIONES.filter(c=>(b.filas[c]||[]).length).map(c=>[c,b.filas[c].length]))})),
    senales,errores,
    alcance:[
      'Compara sólo las bases que siguen en este navegador. Si la del otro comercio ya no está, su mezcla no se puede ver desde acá.',
      'No revisa lo que ya subió al servidor: para eso está tools/diagnostico-aislamiento-servidor.sql.',
      'No distingue un precio o una configuración que otro comercio haya pisado si el registro conserva su propio identificador.'
    ]
  };
  console.log('Diagnóstico de mezcla de comercios (sólo lectura): '+resultado.conclusion);
  if(resultado.bases.length)console.table(resultado.bases);
  if(senales.length)console.table(senales);
  console.log(JSON.stringify(resultado,null,1));
  return resultado;
})();
