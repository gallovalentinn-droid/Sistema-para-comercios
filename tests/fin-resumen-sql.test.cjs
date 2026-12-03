// FIN1: proyección del resumen financiero. Solo corre contra la base sintética de Docker
// (FIN_SQL_TEST=true); nunca contra producción.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {execFile}=require('node:child_process');
const fs=require('node:fs');
const path=require('node:path');
const enabled=process.env.FIN_SQL_TEST==='true';
const container='supabase_db_micomercio-prueba-local';
const database='fin_resumen_test_20261203';
const root=path.join(__dirname,'..');

function psql(query){
  return new Promise((resolve,reject)=>{
    const child=execFile('docker',['exec','-i',container,'psql','-X','-q','-tA','-v','ON_ERROR_STOP=1','-U','postgres','-d',database],
      {maxBuffer:8*1024*1024},(e,out,err)=>e?reject(new Error(err||e.message)):resolve({out:out.trim(),err}));
    child.stdin.end(query);
  });
}
const sql=async q=>(await psql(q)).out;
const sinTransaccion=(texto,fin)=>texto.split(/\r?\n/).filter(l=>l!=='begin;'&&l!==fin).join('\n');
const fin1=()=>sinTransaccion(fs.readFileSync(path.join(root,'FIN1-RESUMEN-PROYECCION.sql'),'utf8'),'commit;');
const fixture=()=>sinTransaccion(fs.readFileSync(path.join(root,'supabase/tests/fin/resumen.sql'),'utf8'),'rollback;');
const enRollback=cuerpo=>'begin;\n'+cuerpo+'\nrollback;\n';
const esperar=ms=>new Promise(r=>setTimeout(r,ms));

test('FIN1 en base sintética',{skip:!enabled},async t=>{
  assert.equal(await sql("select current_database()"),database);
  assert.equal(await sql("select to_regprocedure('fin_private.procesar_lote(uuid,integer)') is not null"),'t','Falta FIN1 en la base sintética');

  await t.test('la candidata FIN1 actual y todos los escenarios esperados pasan, sin dejar datos',async()=>{
    const r=await psql(enRollback(fin1()+'\n'+fixture()));
    assert.match(r.err,/FIN1 OK: escenarios verificados/);
    assert.equal(await sql("select count(*) from public.comercios where nombre like 'FIN fixture%'"),'0');
  });

  await t.test('control causal: ignorar anulaciones hace fallar la fixture',async()=>{
    const mutada=fin1().replace("when v.anulada then 'anulada'","when false then 'anulada'");
    assert.notEqual(mutada,fin1(),'La mutación no se aplicó');
    await assert.rejects(psql(enRollback(mutada+'\n'+fixture())),/TEST_FAIL/);
  });

  // Escenarios con transacciones reales y confirmadas: un comercio propio que se borra al final.
  const C='c0000000-0000-4000-8000-0000000000f1',dueno='c0000000-0000-4000-8000-0000000000f2',caja='c0000000-0000-4000-8000-0000000000f3',
    dev='c0000000-0000-4000-8000-0000000000f4',ses='c0000000-0000-4000-8000-0000000000f5',dia='2026-11-20';
  let seq=0;
  const venta=(monto,marca='now()')=>{const id=crypto.randomUUID();seq++;return `
    insert into public.ventas(id, comercio_id, legacy_id, caja_sesion_id, device_id, ticket_seq, ticket_ref,
      occurred_at_device, received_at_server, business_date, subtotal, total, forma)
    values ('${id}', '${C}', 'conc-${seq}', '${ses}', '${dev}', ${seq}, 'C-${seq}', '${dia} 12:00-03', ${marca}, '${dia}', ${monto}, ${monto}, 'efectivo');
    insert into public.venta_pagos(comercio_id, venta_id, forma, monto) values ('${C}', '${id}', 'efectivo', ${monto});`;};
  const limpiar=()=>sql(`set session_replication_role = replica;
    delete from fin_private.contribuciones where comercio_id='${C}'; delete from fin_private.diario where comercio_id='${C}';
    delete from fin_private.dias_pendientes where comercio_id='${C}'; delete from fin_private.cursores where comercio_id='${C}';
    delete from fin_private.estado where comercio_id='${C}';
    delete from public.venta_pagos where comercio_id='${C}'; delete from public.ventas where comercio_id='${C}';
    delete from public.caja_sesiones where comercio_id='${C}'; delete from public.comercio_dispositivos where comercio_id='${C}';
    delete from public.cajas where comercio_id='${C}'; delete from public.comercio_miembros where comercio_id='${C}';
    delete from public.comercios where id='${C}'; delete from auth.users where id='${dueno}';`);
  const referencia=()=>sql(`select count(*) from fin_private.comparar_referencia('${C}','${dia}','${dia}')`);
  const tickets=()=>sql(`select tickets from fin_private.diario where comercio_id='${C}' and dia='${dia}'`);
  await limpiar();
  try{
    await sql(`insert into auth.users(id) values ('${dueno}');
      insert into public.comercios(id, nombre, timezone, business_day_cutoff) values ('${C}','FIN concurrencia','America/Argentina/Buenos_Aires','00:00');
      insert into public.comercio_miembros(comercio_id, user_id, rol, activo) values ('${C}','${dueno}','duenio',true);
      insert into public.cajas(id, comercio_id, codigo, nombre) values ('${caja}','${C}','fc','Caja C');
      insert into public.comercio_dispositivos(id, comercio_id, user_id, caja_id, nombre) values ('${dev}','${C}','${dueno}','${caja}','Equipo C');
      insert into public.caja_sesiones(id, comercio_id, caja_id, device_id, abierta_por, opened_at_device, business_date, estado)
        values ('${ses}','${C}','${caja}','${dev}','${dueno}','${dia} 08:00-03','${dia}','abierta');
      ${venta(1000)}`);
    await sql(`select fin_private.procesar_lote('${C}')`);
    assert.equal(await tickets(),'1');

    await t.test('dos lotes simultáneos se serializan por comercio y el resultado coincide con la referencia',async()=>{
      await sql(venta(2000)+venta(3000));
      const inicio=Date.now();
      const primero=psql(`begin; select fin_private.procesar_lote('${C}', 1); select pg_sleep(1.5); commit;`);
      await esperar(400);
      const t0=Date.now();
      const segundo=await psql(`select fin_private.procesar_lote('${C}', 1)`);
      const espera=Date.now()-t0;
      await primero;
      assert.ok(espera>=700,'el segundo lote no esperó el bloqueo ('+espera+' ms)');
      assert.ok(Date.now()-inicio<10000);
      assert.match(segundo.out,/"filas"/);
      while(JSON.parse(await sql(`select fin_private.procesar_lote('${C}', 1)`)).pendiente);
      assert.equal(await tickets(),'3');
      assert.equal(await referencia(),'0');
      assert.equal(await sql(`select count(*) - count(distinct (fuente, id_origen, componente)) from fin_private.contribuciones where comercio_id='${C}'`),'0');
    });

    await t.test('hueco real por orden de commit: el lote lo pierde, el cotejo lo detecta y lo repara',async()=>{
      // La transacción lenta toma su marca (now()) antes que una venta confirmada después.
      const lenta=psql(`begin; ${venta(400)} select pg_sleep(1.5); commit;`);
      await esperar(400);
      await sql(venta(500));
      await sql(`select fin_private.procesar_lote('${C}')`);
      await lenta;
      await sql(`select fin_private.procesar_lote('${C}')`);
      assert.equal(await tickets(),'4','se esperaba que el cursor saltara la venta lenta');
      assert.notEqual(await referencia(),'0');
      const cotejo=JSON.parse(await sql(`select fin_private.cotejar('${C}','${dia}','${dia}', true)`));
      assert.deepEqual(cotejo.dias_con_diferencia,[dia]);
      assert.equal(await tickets(),'5');
      assert.equal(await referencia(),'0');
      assert.deepEqual(JSON.parse(await sql(`select fin_private.cotejar('${C}','${dia}','${dia}')`)).dias_con_diferencia,[]);
    });
  }finally{
    await limpiar();
  }
  assert.equal(await sql(`select count(*) from public.ventas where comercio_id='${C}'`),'0');
});
