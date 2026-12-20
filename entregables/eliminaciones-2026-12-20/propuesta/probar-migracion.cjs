'use strict';
// Prueba de migracion.sql y reversion.sql en una base descartable del PostgreSQL de Docker. No toca la base de pruebas.
// Uso: node probar-migracion.cjs <contenedor> <copia de producción con _f5_registrar_venta_offline>
const {spawnSync}=require('node:child_process'),fs=require('node:fs'),path=require('node:path');
const [contenedor,copia]=process.argv.slice(2),BASE='mig126_prueba';if(!contenedor||!copia)throw new Error('Faltan el contenedor y la copia');
const psql=(sql,base=BASE)=>{const r=spawnSync('docker',['exec','-i',contenedor,'psql','-X','-q','-At','-U','postgres','-d',base,'-v','ON_ERROR_STOP=1'],{input:sql,encoding:'utf8'});return {ok:r.status===0,out:r.stdout.trim(),err:r.stderr};};
const leer=f=>fs.readFileSync(path.join(__dirname,f),'utf8'),MIG=leer('migracion.sql'),REV=leer('reversion.sql');
const original=/CREATE (?:OR REPLACE )?FUNCTION\s+"?private"?\."?_f5_registrar_venta_offline"?\([\s\S]*?AS\s+(\$\w*\$)[\s\S]*?\1\s*;/i.exec(fs.readFileSync(copia,'utf8'))[0];
const docker=psql(`select pg_get_functiondef('private._f5_registrar_venta_offline(text,uuid,jsonb)'::regprocedure)`,'postgres').out+';';
const estado=()=>psql(`select md5(pg_get_functiondef(p.oid))||' '||coalesce(p.proacl::text,'')||' '||(length(p.prosrc)-length(replace(p.prosrc,' and p.deleted_at is null','')))/25 from pg_proc p where p.proname='_f5_registrar_venta_offline'`).out;
let mal=0;const ver=(ok,t)=>{if(!ok)mal++;console.log((ok?'OK    ':'FALLA ')+t);};
const poner=def=>{const r=psql(`create schema if not exists private;drop function if exists private._f5_registrar_venta_offline(text,uuid,jsonb);\n${def}\nrevoke all on function private._f5_registrar_venta_offline(text,uuid,jsonb) from public;grant execute on function private._f5_registrar_venta_offline(text,uuid,jsonb) to authenticated;`);if(!r.ok)throw new Error(r.err);return estado();};
psql(`drop database if exists ${BASE}`,'postgres');psql(`create database ${BASE}`,'postgres');
try{
  for(const [nombre,def] of [['copia de producción',original],['Docker',docker]]){
    const inicio=poner(def);ver(inicio.endsWith(' 2'),`${nombre}: exige producto activo en dos lugares`);
    ver(psql(REV).ok&&estado()===inicio,`${nombre}: revertir sin haber aplicado no cambia nada`);
    ver(psql(MIG).ok&&estado().endsWith(' 0'),`${nombre}: aplica`);const aplicada=estado();
    ver(aplicada.split(' ')[1]===inicio.split(' ')[1],`${nombre}: conserva los permisos`);
    ver(psql(MIG).ok&&estado()===aplicada,`${nombre}: repetir no cambia nada`);
    ver(psql(REV).ok&&estado()===inicio,`${nombre}: revertir la deja idéntica a la original`);
  }
  // Cambios que conservan los conteos que miraba r1: dos fragmentos y dos PRODUCTO_INVALIDO.
  const cambio=(a,b)=>{const s=original.replace(a,b);if(s===original)throw new Error('sin cambio: '+a);return s;};
  const distintas={'otra validación de montos':cambio('v_total<0 or v_subtotal<0','v_total<0'),'un comentario agregado':cambio(/\bbegin\b/,'begin\n  -- nota'),'cliente sin control de comercio':cambio('c.id=v_cliente_id and c.comercio_id=p_comercio_id','c.id=v_cliente_id'),
    'producto sin control de comercio':cambio('p.id=v_producto_id and p.comercio_id=p_comercio_id','p.id=v_producto_id'),'sin SECURITY DEFINER':cambio('SECURITY DEFINER',''),'otro search_path':cambio(/SET search_path TO ''/,"SET search_path TO 'public'")};
  for(const [nombre,def] of Object.entries(distintas)){
    const antes=poner(def),r=psql(MIG);ver(!r.ok&&/VENTA_OFFLINE_FUNCION_DISTINTA/.test(r.err)&&estado()===antes,`rechaza y no cambia: ${nombre}`);
    const ya=def.split(' and p.deleted_at is null').join(''),a2=poner(ya),r2=psql(REV);ver(!r2.ok&&/VENTA_OFFLINE_REVERSION_DISTINTA/.test(r2.err)&&estado()===a2,`la reversión también la rechaza: ${nombre}`);
  }
}finally{psql(`drop database if exists ${BASE}`,'postgres');}
if(mal)process.exitCode=1;console.log(mal?`${mal} fallas`:'todo bien');
