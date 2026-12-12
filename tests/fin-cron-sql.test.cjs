// FIN1 con pg_cron real en el laboratorio de Docker (FIN_SQL_TEST=true). Nunca contra producción.
// Requiere el paquete de comparación instalado en fin_resumen_test_20261203 (FIN1-RESUMEN-PROYECCION.sql).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {execFile}=require('node:child_process');
const fs=require('node:fs');
const path=require('node:path');
const lab=require('../tools/fin/cron-laboratorio.cjs');
const enabled=process.env.FIN_SQL_TEST==='true';
const container='supabase_db_micomercio-prueba-local';
const database='fin_resumen_test_20261203';
const root=path.join(__dirname,'..');
const psqlArgs=db=>['exec','-i',container,'psql','-X','-q','-tA','-v','ON_ERROR_STOP=1','-U','postgres','-d',db];
function psql(query,db=database){
  return new Promise((resolve,reject)=>{
    const c=execFile('docker',psqlArgs(db),{maxBuffer:8*1024*1024},(e,out,err)=>e?reject(new Error(err||e.message)):resolve({out:out.trim(),err}));
    c.stdin.end(query);
  });
}
const sql=async(q,db)=>(await psql(q,db)).out;
const cron=q=>sql(q,'postgres');
const esperar=ms=>new Promise(r=>setTimeout(r,ms));
const sinTransaccion=(texto,fin)=>texto.split(/\r?\n/).filter(l=>l!=='begin;'&&l!==fin).join('\n');
async function hasta(descripcion,consulta,{db=database,limite=25000}={}){
  const fin=Date.now()+limite;
  for(;;){
    if(await sql(consulta,db)==='t')return;
    if(Date.now()>fin)throw new Error('Tiempo agotado esperando: '+descripcion);
    await esperar(400);
  }
}
async function conTransaccionAbierta(query,entre){
  let child,listo,error;
  const abierta=new Promise((res,rej)=>{listo=res;error=rej;});
  const terminada=new Promise(resolve=>{
    child=execFile('docker',psqlArgs(database),{timeout:60000},(err,out,stderr)=>{
      error(new Error(err?(stderr||err.message):'psql terminó antes de abrir la transacción'));resolve(err);
    });
    let stderr='';
    child.stderr.on('data',d=>{stderr+=d;if(stderr.includes('FIN_TRANSACCION_ABIERTA'))listo();});
    child.stdin.write(`begin;\n${query}\n\\warn FIN_TRANSACCION_ABIERTA\n`);
  });
  try{await abierta;await entre();child.stdin.end('commit;\n');assert.equal(await terminada,null);}
  finally{if(!child.stdin.writableEnded)child.stdin.end('rollback;\n');await terminada;}
}

test('FIN1 paquete de comparación: sin RPC públicas y pulsos privados',{skip:!enabled},async()=>{
  const nucleo=sinTransaccion(fs.readFileSync(path.join(root,'FIN1-RESUMEN-PROYECCION.sql'),'utf8'),'commit;');
  const fixture=sinTransaccion(fs.readFileSync(path.join(root,'supabase/tests/fin/cron.sql'),'utf8'),'rollback;');
  const r=await psql(`begin;
    drop function if exists public.fin_resumen_v1(uuid,date,date);
    drop function if exists public.fin_detalle_v1(uuid,date,text,integer,text);
    ${nucleo}
    ${fixture}
    rollback;`);
  assert.match(r.err,/FIN1 CRON OK/);
  assert.equal(await sql("select count(*) from public.comercios where nombre like 'FIN cron%'"),'0');
});

test('FIN1 con pg_cron real: base sintética, huecos, colisiones, timeout y pausa',{skip:!enabled,timeout:240000},async t=>{
  assert.equal(await sql("select to_regprocedure('fin_private.pulso_lote(uuid,integer)') is not null"),'t','Falta el paquete de comparación en la base sintética');
  assert.equal(await sql("select to_regprocedure('public.fin_resumen_v1(uuid,date,date)') is null"),'t','La base sintética conserva las RPC públicas');
  const C='c2000000-0000-4000-8000-0000000000a1',B='c2000000-0000-4000-8000-0000000000b1';
  const ids=p=>({dueno:'d'+p.slice(1),caja:'e'+p.slice(1),dev:'f'+p.slice(1),ses:'a'+p.slice(1)});
  const ayer=await sql("select ((now() at time zone 'America/Argentina/Buenos_Aires')::date - 1)::text");
  let seq=0;
  const venta=(comercio,monto)=>{const i=ids(comercio),id=crypto.randomUUID();seq++;return `
    insert into public.ventas(id, comercio_id, legacy_id, caja_sesion_id, device_id, ticket_seq, ticket_ref,
      occurred_at_device, received_at_server, business_date, subtotal, total, forma)
    values ('${id}','${comercio}','cron-${seq}','${i.ses}','${i.dev}',${seq},'K-${seq}','${ayer} 12:00-03',now(),'${ayer}',${monto},${monto},'efectivo');
    insert into public.venta_pagos(comercio_id, venta_id, forma, monto) values ('${comercio}','${id}','efectivo',${monto});`;};
  const alta=p=>{const i=ids(p);return `insert into auth.users(id) values ('${i.dueno}');
    insert into public.comercios(id, nombre, timezone, business_day_cutoff) values ('${p}','FIN cron real','America/Argentina/Buenos_Aires','00:00');
    insert into public.comercio_miembros(comercio_id, user_id, rol, activo) values ('${p}','${i.dueno}','duenio',true);
    insert into public.cajas(id, comercio_id, codigo, nombre) values ('${i.caja}','${p}','k','Caja');
    insert into public.comercio_dispositivos(id, comercio_id, user_id, caja_id, nombre) values ('${i.dev}','${p}','${i.dueno}','${i.caja}','Equipo');
    insert into public.caja_sesiones(id, comercio_id, caja_id, device_id, abierta_por, opened_at_device, business_date, estado)
      values ('${i.ses}','${p}','${i.caja}','${i.dev}','${i.dueno}','${ayer} 08:00-03','${ayer}','abierta');`;};
  const limpiar=()=>sql(`set session_replication_role = replica;
    drop trigger if exists fin_lab_lento on fin_private.diario; drop function if exists public.fin_lab_lento();
    delete from fin_private.trabajo_comercio where comercio_id in ('${C}','${B}');
    do $$ declare c uuid; begin foreach c in array array['${C}'::uuid,'${B}'::uuid] loop
      delete from fin_private.contribuciones where comercio_id=c; delete from fin_private.diario where comercio_id=c;
      delete from fin_private.dias_pendientes where comercio_id=c; delete from fin_private.cursores where comercio_id=c;
      delete from fin_private.estado where comercio_id=c; delete from fin_private.estado_cotejo where comercio_id=c;
      delete from fin_private.pulsos where comercio_id=c;
      delete from public.venta_pagos where comercio_id=c; delete from public.ventas where comercio_id=c;
      delete from public.caja_sesiones where comercio_id=c; delete from public.comercio_dispositivos where comercio_id=c;
      delete from public.cajas where comercio_id=c; delete from public.comercio_miembros where comercio_id=c;
      delete from public.comercios where id=c; end loop; end $$;
    delete from auth.users where id in ('${ids(C).dueno}','${ids(B).dueno}');`);
  const huella=p=>sql(`select md5(coalesce((select string_agg(c::text,'|' order by fuente,id_origen,componente) from fin_private.contribuciones c where comercio_id='${p}'),'')
      || coalesce((select string_agg((to_jsonb(d)-'calculado_at')::text,'|' order by dia) from fin_private.diario d where comercio_id='${p}'),'')
      || coalesce((select string_agg(fuente||marca_at::text||marca_id::text,'|' order by fuente) from fin_private.cursores where comercio_id='${p}'),''))`);
  const tickets=()=>sql(`select tickets from fin_private.diario where comercio_id='${C}' and dia='${ayer}'`);
  const referencia=()=>sql(`select count(*) from fin_private.comparar_referencia('${C}','${ayer}'::date - 1,'${ayer}'::date + 1)`);
  const ahora=()=>sql('select clock_timestamp()::text');
  const corridas=(desde,filtro='true')=>cron(`select count(*) from cron.job_run_details d join cron.job j using (jobid)
      where j.jobname in ('fin1-piloto-lote','fin1-piloto-cotejo') and d.start_time > '${desde}' and ${filtro}`);
  const opciones={loteCron:'2 seconds',cotejoCron:'3 seconds',tiempo:'30s'};
  const lento=s=>sql(`create or replace function public.fin_lab_lento() returns trigger language plpgsql as $f$
      begin if new.comercio_id = '${C}' then perform pg_sleep(${s}); end if; return new; end $f$;
    drop trigger if exists fin_lab_lento on fin_private.diario;
    create trigger fin_lab_lento before insert on fin_private.diario for each row execute function public.fin_lab_lento();`);
  const sinLento=()=>sql('drop trigger if exists fin_lab_lento on fin_private.diario; drop function if exists public.fin_lab_lento();');
  const nadaEnCurso=async()=>{
    const fin=Date.now()+25000;
    while(await lab.procesosEnCurso()!=='0'){if(Date.now()>fin)throw new Error('Quedó un pulso en curso');await esperar(300);}
  };

  await lab.activar(false).catch(()=>{});
  await limpiar();
  try{
    await sql(alta(C)+alta(B)+venta(C,100.01)+venta(C,200.02)+venta(B,999));
    await sql(`select fin_private.cargar_historia('${C}','${ayer}'::date - 1,'${ayer}'::date + 1);
               select fin_private.cargar_historia('${B}','${ayer}'::date - 1,'${ayer}'::date + 1);`);
    const huellaB=await huella(B);

    await t.test('registrar dos veces deja dos trabajos inactivos que apuntan a la base sintética',async()=>{
      await assert.rejects(lab.registrar(crypto.randomUUID(),opciones),/FIN_CRON_COMERCIO_SIN_INICIALIZAR/);
      await lab.registrar(C,opciones);await lab.registrar(C,opciones);
      const jobs=JSON.parse(await cron(`select json_agg(json_build_object('n',jobname,'db',database,'activo',active,'cmd',command) order by jobname)
        from cron.job where jobname like 'fin1-piloto-%'`));
      assert.deepEqual(jobs.map(j=>[j.n,j.db,j.activo]),[['fin1-piloto-cotejo',database,false],['fin1-piloto-lote',database,false]]);
      assert.ok(jobs.every(j=>j.cmd.includes(C)&&j.cmd.startsWith("set statement_timeout = '30s';")));
      assert.equal(await sql(`select string_agg(comercio_id::text,',') from fin_private.trabajo_comercio`),C);
    });

    await t.test('ambos trabajos corren en la base sintética y registran su pulso',async()=>{
      const t0=await ahora();
      await sql(venta(C,300.03));
      await lab.activar(true);
      await hasta('pulso de lote y de cotejo',`select count(distinct trabajo) = 2 from fin_private.pulsos where comercio_id='${C}' and inicio_at > '${t0}'`);
      await hasta('lote al día',`select exists (select 1 from fin_private.pulsos where comercio_id='${C}' and trabajo='lote' and estado='al_dia' and inicio_at > '${t0}')`);
      assert.equal(await corridas(t0,"d.database <> '"+database+"'"),'0');
      assert.equal(await corridas(t0,"d.status = 'failed'"),'0');
      assert.equal(await tickets(),'3');
      assert.equal(await referencia(),'0');
    });

    await t.test('hueco real por orden de commit: la tanda lo salta y el cotejo programado lo repara',async()=>{
      await conTransaccionAbierta(venta(C,400.04),async()=>{
        const t1=await ahora();
        await sql(venta(C,500.05));
        await hasta('tanda que ve la venta rápida',`select exists (select 1 from fin_private.pulsos where comercio_id='${C}' and trabajo='lote'
          and inicio_at > '${t1}' and (resultado->>'filas')::int > 0)`);
      });
      const t2=await ahora();
      await hasta('dos tandas más',`select count(*) >= 2 from fin_private.pulsos where comercio_id='${C}' and trabajo='lote' and inicio_at > '${t2}'`);
      assert.equal(await tickets(),'4','el cursor saltó la venta lenta');
      assert.notEqual(await referencia(),'0');
      const t3=await ahora();
      await sql(`delete from fin_private.estado_cotejo where comercio_id='${C}'`);
      await hasta('cotejo ejecutado',`select exists (select 1 from fin_private.pulsos where comercio_id='${C}' and trabajo='cotejo'
        and estado='ejecutado' and inicio_at > '${t3}')`);
      assert.equal(await tickets(),'5');
      assert.equal(await sql(`select vendido from fin_private.diario where comercio_id='${C}' and dia='${ayer}'`),'1500.15');
      assert.equal(await referencia(),'0');
    });

    await t.test('una carga histórica en curso deja los pulsos en ocupado sin esperar',async()=>{
      await sql(`delete from fin_private.estado_cotejo where comercio_id='${C}'`);
      let t4;
      await conTransaccionAbierta(`select fin_private.cargar_historia('${C}','${ayer}'::date - 1,'${ayer}'::date + 1);`,async()=>{
        t4=await ahora();
        await hasta('lote y cotejo ocupados',`select count(distinct trabajo) = 2 from fin_private.pulsos where comercio_id='${C}'
          and estado='ocupado' and inicio_at > '${t4}'`);
      });
      assert.equal(await sql(`select max(extract(epoch from fin_at - inicio_at)) < 0.5 from fin_private.pulsos
        where comercio_id='${C}' and estado='ocupado' and inicio_at > '${t4}'`),'t');
      assert.equal(await corridas(t4,"d.status = 'failed'"),'0');
    });

    await t.test('timeout del trabajo: falla sin progreso parcial y el siguiente pulso recupera',async()=>{
      await lab.activar(false);await nadaEnCurso();
      await lab.registrar(C,{...opciones,tiempo:'1s'});
      await lento(3);
      await sql(venta(C,6.06));
      const antes=await huella(C),t5=await ahora();
      await lab.activar(true);
      await hasta('lote vencido por statement_timeout',`select exists (select 1 from cron.job_run_details d join cron.job j using (jobid)
        where j.jobname='fin1-piloto-lote' and d.start_time > '${t5}' and d.status='failed' and d.return_message like '%statement timeout%')`,{db:'postgres'});
      await lab.activar(false);await nadaEnCurso();
      assert.equal(await huella(C),antes);
      assert.equal(await sql(`select count(*) from fin_private.pulsos where comercio_id='${C}' and trabajo='lote' and inicio_at > '${t5}'`),'0');
      await sinLento();
      await lab.registrar(C,opciones);
      const t6=await ahora();await lab.activar(true);
      await hasta('lote recuperado',`select exists (select 1 from fin_private.pulsos where comercio_id='${C}' and trabajo='lote' and estado='al_dia' and inicio_at > '${t6}')`);
      assert.equal(await tickets(),'6');
      assert.equal(await referencia(),'0');
    });

    // pg_cron 1.6: desactivar un trabajo marca 'job canceled' en job_run_details, pero el proceso
    // en la base sigue y confirma su transacción. Lo en curso se comprueba en pg_stat_activity.
    await t.test('pausa con una tanda en curso: no inicia nuevas, la en curso termina entera y la reanudación no duplica',async()=>{
      await lento(3);
      // t7 antes de la venta: la tanda que la toma empieza después y queda dentro de la ventana observada.
      const t7=await ahora();
      await sql(venta(C,7.07));
      await hasta('tanda en curso',`select exists (select 1 from pg_stat_activity where datname = current_database()
        and pid <> pg_backend_pid() and state = 'active' and query like '%pulso\\_lote%' and clock_timestamp() - query_start > interval '1 s')`);
      const respuesta=await lab.activar(false);
      assert.match(respuesta,/ejecuciones en curso: [1-9]/,'la pausa debe informar el proceso que sigue en la base');
      const pausa=await cron('select clock_timestamp()::text');
      await sql(venta(C,8.08));
      await nadaEnCurso();
      await esperar(4000);
      assert.equal(await corridas(pausa),'0','se inició una ejecución durante la pausa');
      assert.equal(await cron(`select string_agg(distinct d.return_message, ',') from cron.job_run_details d join cron.job j using (jobid)
        where j.jobname='fin1-piloto-lote' and d.start_time > '${t7}' and d.start_time < '${pausa}' and d.status <> 'succeeded'`),'job canceled');
      // Pese a 'job canceled', la tanda confirmó completa: pulso registrado y venta 7.07 proyectada.
      assert.equal(await sql(`select count(*) from fin_private.pulsos where comercio_id='${C}' and trabajo='lote' and estado='al_dia'
        and inicio_at > '${t7}' and (resultado->>'filas')::int > 0`),'1');
      assert.equal(await tickets(),'7');
      assert.equal(await sql(`select string_agg(campo || ':' || (referencia - proyeccion), ',' order by campo)
        from fin_private.comparar_referencia('${C}','${ayer}','${ayer}')`),'cobrado_ventas:8.08,tickets:1,vendido:8.08','solo falta la venta de la pausa');
      await sinLento();
      const t8=await ahora();await lab.activar(true);
      await hasta('lote tras reanudar',`select exists (select 1 from fin_private.pulsos where comercio_id='${C}' and trabajo='lote' and estado='al_dia' and inicio_at > '${t8}')`);
      assert.equal(await tickets(),'8');
      assert.equal(await sql(`select count(*) - count(distinct (fuente, id_origen, componente)) from fin_private.contribuciones where comercio_id='${C}'`),'0');
      assert.equal(await referencia(),'0');
    });

    await t.test('el segundo comercio permanece intacto',async()=>{
      assert.equal(await huella(B),huellaB);
      assert.equal(await sql(`select count(*) from fin_private.pulsos where comercio_id='${B}'`),'0');
    });
  }finally{
    await lab.activar(false).catch(()=>{});
    await nadaEnCurso().catch(()=>{});
    // Dejar los trabajos de laboratorio con la cadencia propuesta y desactivados.
    await lab.registrar(C,{}).catch(()=>{});
    await limpiar();
  }
  assert.equal(await cron(`select count(*) from cron.job where jobname like 'fin1-piloto-%' and active`),'0');
});
