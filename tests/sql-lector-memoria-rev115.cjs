// Persistencia de las excepciones del lector en PostgreSQL real, portátil y local. Sin Docker, sin red y sin datos de producción.
// REV84_PG_BIN=<carpeta con initdb y pg_ctl> REV84_PG_MODULE=<módulo pg> node tests/sql-lector-memoria-rev115.cjs
// Corre la sincronización del HTML contra la tabla, restricciones, trigger y RLS de REV71/REV84. No pasa por PostgREST.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm'),cp=require('node:child_process'),net=require('node:net'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),bin=process.env.REV84_PG_BIN,{Client}=require(process.env.REV84_PG_MODULE||'pg');
if(!bin)throw Error('Falta REV84_PG_BIN');
const leerArchivo=f=>fs.readFileSync(path.join(root,f),'utf8'),html=leerArchivo('beta/index.html');
const cmd=(n,args)=>cp.execFileSync(path.join(bin,n+(process.platform==='win32'?'.exe':'')),args,{windowsHide:true,stdio:'ignore'});
const puertoLibre=()=>new Promise(ok=>{const s=net.createServer().listen(0,'127.0.0.1',()=>{const {port}=s.address();s.close(()=>ok(port));});});
const C1='00000000-0000-4000-8000-000000000001',C2='00000000-0000-4000-8000-000000000002',DUENIO='00000000-0000-4000-8000-0000000000aa',EMPLEADO='00000000-0000-4000-8000-0000000000cc',AJENO='00000000-0000-4000-8000-0000000000bb';
const TEXTO='AGUA NORTE SIN GAS 500 ML',CUIT={estado:'valido',cuit:'27129059295'};
const productos=[['con','Agua Norte con gas 500 ml'],['sin','Agua Norte sin gas 500 ml']].map(([id,nombre])=>({id,nombre,unidad:'unidad'}));
(async()=>{
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'rev115-pg-')),data=path.join(base,'data'),port=await puertoLibre();let c,iniciado=false;
  try{
    cmd('initdb',['-D',data,'-U','postgres','-A','trust','--encoding=UTF8','--locale=C']);
    cmd('pg_ctl',['start','-D',data,'-l',path.join(base,'log'),'-o',`-h 127.0.0.1 -p ${port}`,'-w']);iniciado=true;
    c=new Client({host:'127.0.0.1',port,user:'postgres',database:'postgres'});await c.connect();
    for(const f of ['supabase/tests/rev84/fixture.sql','REV71-ALIAS-FACTURA.sql','REV84-LECTOR-MEMORIA.sql'])await c.query(leerArchivo(f));
    await c.query(`insert into public.comercio_miembros(comercio_id,user_id,rol) values($1,$2,'empleado')`,[C1,EMPLEADO]);

    // Un dispositivo: su almacenamiento local y la sesión de una persona, con el rol y la RLS de la app.
    const equipo=usuario=>{
      const disco=new Map(),como=async f=>{
        await c.query('begin');
        try{await c.query('set local role authenticated');await c.query(`select set_config('request.jwt.claim.sub',$1,true)`,[usuario]);const r=await f();await c.query('commit');return {data:r.rows,error:null};}
        catch(error){await c.query('rollback');x.ultimoError=error;return {data:null,error};}
      };
      const x=vm.createContext({numFactura:Number,detectarBulto:()=>1,console:{...console,warn(){}},setTimeout,clearTimeout,sesion:{},
        normalizarBusqueda:s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim(),
        localStorage:{getItem:k=>disco.get(k)||null,setItem:(k,v)=>disco.set(k,v)},
        sb:{from:tabla=>({
          upsert:(filas,{onConflict})=>como(()=>{const cols=Object.keys(filas[0]),claves=onConflict.split(',');
            return c.query(`insert into public.${tabla}(${cols}) select ${cols} from jsonb_populate_recordset(null::public.${tabla},$1::jsonb) on conflict(${claves}) do update set ${cols.filter(k=>!claves.includes(k)).map(k=>`${k}=excluded.${k}`)}`,[JSON.stringify(filas)]);}),
          select:cols=>({eq:(k,v)=>({limit:n=>como(()=>c.query(`select ${cols} from public.${tabla} where ${k}=$1 limit ${Number(n)}`,[v]))})})
        })}});
      vm.runInContext(html.slice(html.indexOf('/* REV70_EMPAREJADOR_START */'),html.indexOf('/* REV70_MEMORIA_END */')),x);
      return x;
    };
    const sincronizar=async(x,cid,estado='synced')=>{const m=await x.rev70SincronizarMemoria(cid);assert.equal(m.syncStatus,estado,x.ultimoError?.message);return m;};

    for(const [fiscal,cid] of [[CUIT,C1],[null,C2]]){
      const doc=(codigo,texto=TEXTO)=>({proveedor:'Distribuidora Ficticia',proveedorCuit:fiscal,items:[{producto:texto,codigo,cantidad:2,precioUnit:100,unidadesPorBulto:1,subtotal:200,revisionImporte:{status:'ok'}}]});
      const x=equipo(DUENIO),pv=x.rev96ProveedorMemoria(doc('')),leer=(mem,codigo,texto)=>x.rev70PrepararFilas(doc(codigo,texto),productos,mem)[0];
      const confirmar=async(codigo,id,texto)=>{const m=x.rev70LeerMemoria(cid),r=leer(m,codigo,texto);assert.equal(r.prodId,'','primero pregunta');x.rev84ElegirProducto(r,id);x.rev70RecordarRevision(m,[r],pv);x.rev70GuardarMemoria(cid,m);await sincronizar(x,cid);};
      const enOtroEquipo=async()=>sincronizar(equipo(DUENIO),cid);
      const heredada=x.rev70MemoriaVacia();x.rev70Recordar(heredada,{proveedor:pv,texto:TEXTO,codigo:'1045',ref:'con',upb:1});x.rev70GuardarMemoria(cid,heredada);await sincronizar(x,cid);

      await confirmar('1045','con');
      let m=await enOtroEquipo();
      assert.equal(leer(m,'1045').prodId,'con','mismo artículo, otro equipo');
      for(const codigo of ['9988',''])assert.equal(leer(m,codigo).prodId,'','otro código o ausente: '+codigo);
      await confirmar('9988','sin');m=await enOtroEquipo();
      assert.deepEqual(['1045','9988'].map(k=>leer(m,k).prodId),['con','sin'],'cada código conserva su producto');

      // El código más largo con un texto al límite entra; un carácter más no se guarda y no traba la sincronización.
      const codigo='9'.repeat(40),cod=x.rev70ClaveCodigo(codigo),relleno=largo=>{const libre=largo-`ok:${cod}:agua norte sin gas 500 ml `.length;return TEXTO+' '+'Z'.repeat(libre);};
      for(const [largo,esperado] of [[220,'con'],[221,'']]){
        const texto=relleno(largo),lm=x.rev70LeerMemoria(cid);x.rev70Recordar(lm,{proveedor:pv,texto,codigo,ref:'con',upb:1});x.rev70GuardarMemoria(cid,lm);
        await confirmar(codigo,'con',texto);assert.equal(leer(await enOtroEquipo(),codigo,texto).prodId,esperado,'clave de '+largo);
      }
      const filas=(await c.query('select texto_clave,char_length(texto_clave) largo,updated_by from public.factura_alias_producto where comercio_id=$1',[cid])).rows;
      assert.equal(Math.max(...filas.map(f=>f.largo)),220);assert.ok(filas.every(f=>f.updated_by===DUENIO));
      assert.ok(filas.some(f=>f.texto_clave==='ok:cod:1045:agua norte sin gas 500 ml'));
      await assert.rejects(c.query(`insert into public.factura_alias_producto(comercio_id,proveedor_clave,texto_clave,producto_ref) values($1,'x',repeat('a',221),'p')`,[cid]),{code:'23514'});
      if(cid===C1)assert.equal((await c.query('select count(*)::int n from public.factura_alias_producto where comercio_id=$1',[C2])).rows[0].n,0,'el otro comercio no recibe nada');
      console.log(`Excepciones ${fiscal?'con':'sin'} CUIT: guardado, otro equipo, otro código y límite de 220 aprobados`);
    }

    const total=async()=>(await c.query('select md5(string_agg(t::text,$1 order by t::text)) h from public.factura_alias_producto t',['|'])).rows[0].h,antes=await total();
    const ajeno=await sincronizar(equipo(AJENO),C1);assert.equal(Object.keys(ajeno.filas).length,0,'otra persona no ve la memoria');
    for(const usuario of [EMPLEADO,AJENO]){
      const x=equipo(usuario),m=x.rev70MemoriaVacia();m.filas['x|ok:cod:1:y']={pv:'x',tx:'ok:cod:1:y',ref:'con',upb:1,usos:1,pend:true};x.rev70GuardarMemoria(C1,m);
      await sincronizar(x,C1,'local');assert.equal(x.ultimoError.code,'42501');
    }
    assert.equal(await total(),antes,'sin permiso no se escribe nada');
    console.log('Permisos: sin acceso ajeno ni escritura sin permiso');
  }finally{
    if(c)await c.end();if(iniciado)cmd('pg_ctl',['stop','-D',data,'-m','fast','-w']);
    fs.rmSync(base,{recursive:true,force:true,maxRetries:5,retryDelay:200});
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
