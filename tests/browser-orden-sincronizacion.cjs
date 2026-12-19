'use strict';
// REV124 r3: lo que se recupera después de una falla de guardado no puede llegar al servidor detrás de algo posterior.
// Sin servidor: IndexedDB real, funciones reales de guardado, recuperación y envío, y un doble de Supabase que aplica
// cada pedido en el orden en que llega. La falla es un QuotaExceededError en las escrituras.
// El caso del precio ($80 → $100 fallido → $250) es el que informó Codex en la revisión de r2.
process.env.PW||='C:/Users/valen/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright';
process.env.CHROME||='C:/Program Files/Google/Chrome/Application/chrome.exe';
const assert=require('node:assert/strict');
const {openShadow}=require('./browser-fixture/shadow.cjs');

const preparar=()=>{
  if(f3Timer)clearInterval(f3Timer);f32DetenerPull();f3SyncOk();enLinea=true;f33EstadoLicencia=()=>({puedeOperar:true,online:true});
  const original=IDBDatabase.prototype.transaction,esperar=ms=>new Promise(r=>setTimeout(r,ms));
  window.T={falla:false,cortar:null,remoto:{},pedidos:[],rpcs:[],esperar};
  IDBDatabase.prototype.transaction=function(...a){if(T.falla&&a[1]==='readwrite')throw new DOMException('Prueba local','QuotaExceededError');return original.apply(this,a);};
  subirALaNube=async()=>false;
  // Doble del servidor: filas por tabla, con la misma semántica de alta, edición y borrado lógico que usa la app.
  const corte=x=>T.cortar&&T.cortar(x)?{data:null,error:{code:'40001',message:'reintentar'}}:null;
  sb.from=tabla=>{
    const filas=T.remoto[tabla]||=({}),f={};let modo='select',valor;
    const aplicar=()=>{
      const x=corte({tabla,modo,valor,id:f.id});if(x)return x;
      if(modo==='insert'){filas[valor.id]={...valor};T.pedidos.push([tabla,'alta',valor.id,valor.precio]);return {data:{id:valor.id},error:null};}
      if(modo==='update'){if(!filas[f.id])return {data:null,error:null};Object.assign(filas[f.id],valor);T.pedidos.push([tabla,valor.deleted_at?'borrado':'edicion',f.id,valor.precio]);return {data:{id:f.id},error:null};}
      if(f.ids)return {data:f.ids.filter(i=>filas[i]).map(id=>({id})),error:null};
      return {data:filas[f.id]?{...filas[f.id]}:null,error:null};
    };
    const q={select(){return q;},insert(x){modo='insert';valor=Array.isArray(x)?x[0]:x;return q;},update(x){modo='update';valor=x;return q;},delete(){modo='delete';return q;},
      eq(k,v){if(k==='id')f.id=v;return q;},in(_k,v){f.ids=v;return q;},is(){return q;},not(){return q;},async maybeSingle(){return aplicar();},async single(){return aplicar();},then(ok,mal){return Promise.resolve(aplicar()).then(ok,mal);}};
    return q;
  };
  sb.rpc=async(nombre,a)=>{
    const x=corte({rpc:nombre,a});if(x)return x;
    if(nombre==='abrir_sesion_caja_v4')return {data:{sesion_id:a.p_payload.caja_sesion_id,session_segment_id:a.p_payload.session_segment_id,stream_key:'flujo-'+a.p_payload.session_segment_id},error:null};
    if(/^registrar_(venta|movimiento)/.test(nombre))T.rpcs.push([nombre,a.p_operation_id,a.p_payload]);return {data:{ok:true},error:null};
  };
  T.enviar=async()=>{for(let i=0;i<240;i++){await f3ProcesarOutbox({allowHidden:true});await esperar(25);const q=(await f3LeerOutbox()).filter(o=>o.schemaVersion>=4&&o.estado!=='confirmado_v4');if(!q.length&&!f3Procesando&&!hayGuardadoSinConfirmar())return [];}
    return (await f3LeerOutbox()).filter(o=>o.schemaVersion>=4&&o.estado!=='confirmado_v4').map(o=>o.operationType+':'+o.estado+':'+o.ultimoError);};
  T.producto=async(nombre='Producto ficticio',precio=80)=>{const p={id:crypto.randomUUID(),nombre,precio,costo:50,stock:0,stockBase:0,unidad:'unidad'};db.productos.push(p);await guardar();const q=await T.enviar();if(q.length)throw Error('No se preparó: '+q);return p;};
  T.guardar=()=>guardar().then(()=>true,()=>false);
  T.precio=async(p,precio,falla=false)=>{T.falla=falla;p.precio=precio;const ok=await T.guardar();T.falla=false;return ok;};
  // Lo que quedó escrito en la base, leído con una conexión aparte.
  T.leer=()=>new Promise((ok,mal)=>{const r=indexedDB.open(nombreIdb());r.onerror=()=>mal(r.error);r.onsuccess=()=>{const d=r.result,tx=d.transaction(['productos','movs','ventas','outbox'],'readonly'),g=k=>tx.objectStore(k).getAll(),p=g('productos'),m=g('movs'),v=g('ventas'),o=g('outbox');
    tx.oncomplete=()=>{d.close();ok({productos:p.result,movs:m.result,ventas:v.result,ops:o.result.filter(x=>x.schemaVersion>=4)});};};});
  T.precios=id=>T.pedidos.filter(x=>x[2]===id&&x[3]!=null).map(x=>x[3]);
};
const casos={
  async 'control sin falla: 80, 100, 250'(p){
    const r=await p.evaluate(async()=>{const x=await T.producto();await T.precio(x,100);await T.precio(x,250);const q=await T.enviar();return {q,envios:T.precios(x._v4id),remoto:T.remoto.productos[x._v4id].precio,local:(await T.leer()).productos[0].precio};});
    assert.deepEqual(r,{q:[],envios:[80,100,250],remoto:250,local:250});
  },
  async 'precio fallido y edición posterior: el último precio es el último que llega'(p){
    const r=await p.evaluate(async()=>{const x=await T.producto();const a=await T.precio(x,100,true),b=await T.precio(x,250);const q=await T.enviar();return {a,b,q,envios:T.precios(x._v4id),remoto:T.remoto.productos[x._v4id].precio,local:(await T.leer()).productos[0].precio};});
    assert.deepEqual(r,{a:false,b:true,q:[],envios:[80,100,250],remoto:250,local:250});
  },
  async 'una operación nunca queda en la cola sin las anteriores'(p){
    // Se mira la base en el instante en que termina cada escritura, no el estado final.
    const r=await p.evaluate(async()=>{
      const x=await T.producto(),huecos=[];f3ProcesarOutbox=async()=>false;
      const mirar=async()=>{const s=(await T.leer()).ops.map(o=>o.localSeq).sort((a,b)=>a-b);for(let i=1;i<s.length;i++)if(s[i]>s[i-1]+1)huecos.push(s.join(','));};
      for(const [precio,falla] of [[100,true],[110,true],[120,true],[250,false],[260,true],[270,false]]){await T.precio(x,precio,falla);await mirar();}
      return {huecos,quedan:guardadosSinConfirmar.size,precios:(await T.leer()).ops.sort((a,b)=>a.localSeq-b.localSeq).map(o=>o.payload.precio)};
    });
    assert.deepEqual(r,{huecos:[],quedan:0,precios:[80,100,110,120,250,260,270]});
  },
  async 'varias fallas consecutivas, con otros productos en el medio'(p){
    const r=await p.evaluate(async()=>{const x=await T.producto('Uno'),y=await T.producto('Dos',10);await T.precio(x,100,true);await T.precio(y,20,true);await T.precio(x,150,true);await T.precio(y,30);await T.precio(x,250);const q=await T.enviar();
      return {q,x:T.precios(x._v4id),y:T.precios(y._v4id),local:(await T.leer()).productos.map(z=>z.precio).sort((a,b)=>a-b)};});
    assert.deepEqual(r,{q:[],x:[80,100,150,250],y:[10,20,30],local:[30,250]});
  },
  async 'ediciones encimadas, sin esperar a que termine cada guardado'(p){
    const r=await p.evaluate(async()=>{const x=await T.producto();T.falla=true;x.precio=100;const a=T.guardar();x.precio=150;const b=T.guardar();await a;T.falla=false;x.precio=200;const c=T.guardar();x.precio=250;const d=T.guardar();await Promise.all([b,c,d]);const q=await T.enviar();
      return {q,envios:T.precios(x._v4id),local:(await T.leer()).productos[0].precio};});
    assert.equal(r.q.length,0);assert.deepEqual(r.envios,[80,100,150,200,250]);assert.equal(r.local,250);
  },
  async 'editar con falla y después eliminar: el producto no revive'(p){
    const r=await p.evaluate(async()=>{const x=await T.producto(),id=x._v4id;await T.precio(x,100,true);db.productos=db.productos.filter(z=>z!==x);await T.guardar();const q=await T.enviar();
      return {q,pedidos:T.pedidos.filter(z=>z[2]===id).map(z=>z[1]),borrado:!!T.remoto.productos[id].deleted_at,local:(await T.leer()).productos.length};});
    assert.deepEqual(r,{q:[],pedidos:['alta','edicion','borrado'],borrado:true,local:0});
  },
  async 'eliminar con falla y seguir trabajando: se elimina una vez y no vuelve'(p){
    const r=await p.evaluate(async()=>{const x=await T.producto('Se elimina'),y=await T.producto('Sigue',10),id=x._v4id;await T.precio(x,100);T.falla=true;db.productos=db.productos.filter(z=>z!==x);await T.guardar();T.falla=false;await T.precio(y,20);const q=await T.enviar();
      return {q,pedidos:T.pedidos.filter(z=>z[2]===id).map(z=>z[1]),borrado:!!T.remoto.productos[id].deleted_at,local:(await T.leer()).productos.map(z=>z.nombre)};});
    assert.deepEqual(r,{q:[],pedidos:['alta','edicion','borrado'],borrado:true,local:['Sigue']});
  },
  async 'editar y eliminar sin conexión: el borrado siempre va después, aun si la edición se reintenta'(p){
    // La cola se lee en el orden de sus identificadores, que son al azar: se repite para que no salga bien por suerte.
    const r=await p.evaluate(async()=>{const malos=[];for(let i=0;i<12;i++){const x=await T.producto('P'+i),id=x._v4id;enLinea=false;await T.precio(x,100);db.productos=db.productos.filter(z=>z!==x);await T.guardar();enLinea=true;
      let cortes=i%2?1:0;T.cortar=z=>z.tabla==='productos'&&z.modo==='update'&&!z.valor.deleted_at&&cortes-->0;
      const q=await T.enviar();T.cortar=null;if(q.length||!T.remoto.productos[id].deleted_at)malos.push([i,q,T.pedidos.filter(z=>z[2]===id).map(z=>z[1])]);}return malos;});
    assert.deepEqual(r,[]);
  },
  async 'ventas y stock que no se guardaron llegan una vez, en orden y sin cambiar el stock dos veces'(p){
    const r=await p.evaluate(async()=>{
      const x=await T.producto('Con stock',100),s=f3AsegurarSesionLocal();s.rev31AperturaExplicita=true;
      const entra=async(n,m)=>{x.stock=Number(x.stock)+n;movimiento(x.id,'ingreso',n,m);return T.guardar();};
      const vender=async m=>{ticket=[{id:uid(),tipo:'producto',prodId:x.id,nombre:m,precio:x.precio,cant:1}];recibido='';clienteFiado='';if(cerrarVenta('efectivo')===false)throw Error('VENTA_NO_CERRADA');await colaPersistenciaIdb;};
      await entra(10,'compra 1');T.falla=true;await entra(5,'compra 2');await vender('venta 1').catch(()=>{});T.falla=false;
      document.querySelectorAll('.ov').forEach(o=>o.remove());await vender('venta 2');await entra(3,'compra 3');const q=await T.enviar(),l=await T.leer();
      const n=T.rpcs.map(([t,,a])=>t==='registrar_venta_v4'?'venta:'+a.items[0].cantidad:a.motivo);
      return {q,n,ids:new Set(T.rpcs.map(z=>z[1])).size===T.rpcs.length,stock:db.productos[0].stock,local:recalcularDerivados((await leerLocalIdb()).db).productos[0].stock,ventas:l.ventas.length,ingresos:l.movs.filter(m=>m.tipo==='ingreso').length};
    });
    assert.deepEqual(r.q,[]);assert.deepEqual(r.n,['compra 1','compra 2','venta:1','venta:1','compra 3']);assert.equal(r.ids,true);
    assert.equal(r.stock,16);assert.equal(r.local,16);assert.equal(r.ventas,2);assert.equal(r.ingresos,3);
  },
  async 'lo fallido que se recupera no arrastra una compra de factura que todavía no se guardó'(p){
    // La recuperación de un cambio viejo no puede dejar escrito el costo de una compra que después falla y se deshace.
    const r=await p.evaluate(async()=>{
      const x=await T.producto();await T.precio(x,100,true);
      const lenta=encolarPersistenciaIdb(()=>T.esperar(80)),recupera=recuperarGuardadoLocal();
      compraFacturaEnPersistencia=true;const costo=x.costo,antes=snapshotLocal;x.costo=999;const compra=T.guardar();recupera.then(()=>{T.falla=true;});
      await lenta;await recupera;const ok=await compra;T.falla=false;x.costo=costo;snapshotLocal=antes;compraFacturaEnPersistencia=false;
      const l=(await T.leer()).productos[0];return {ok,precio:l.precio,costo:l.costo};
    });
    assert.deepEqual(r,{ok:false,precio:100,costo:50});
  },
  async 'un cambio de otro equipo no pisa el que todavía no se pudo guardar'(p){
    const r=await p.evaluate(async()=>{
      const x=await T.producto(),id=x._v4id,spec=F32_MASTER_SPECS[0];await T.precio(x,100,true);
      const antes=guardadosSinConfirmar.size,fila={...T.remoto.productos[id],precio:999,updated_at_server:new Date().toISOString()};
      const decision=f32HayMaestroPendienteEn(await f32LeerOutboxEstable(),f3Estado.comercioId,id);
      const res=await f32ProcesarFilaRemota(spec,fila,{});await T.esperar(50);return {antes,decision,diferidos:res.diferidos,memoria:db.productos[0].precio,local:(await T.leer()).productos[0].precio};
    });
    assert.deepEqual(r,{antes:1,decision:true,diferidos:1,memoria:100,local:100});
  },
  async 'cerrar y volver a abrir conserva el último valor y no reenvía nada'(p){
    const r=await p.evaluate(async()=>{const x=await T.producto();await T.precio(x,100,true);await T.precio(x,250);await T.enviar();const n=T.pedidos.length;cerrarIdb();const l=await leerLocalIdb();db=l.db;snapshotLocal=deepCopy(db);cambioLocalSeq=l.localSeq;
      await T.enviar();return {reenvios:T.pedidos.length-n,local:db.productos[0].precio,remoto:T.remoto.productos[db.productos[0]._v4id].precio,seq:l.localSeq};});
    assert.equal(r.reenvios,0);assert.equal(r.local,250);assert.equal(r.remoto,250);assert.equal(r.seq,3);
  }
};
(async()=>{
  let fallas=0;const solo=process.argv[2];
  for(const [nombre,probar] of Object.entries(casos)){
    if(solo&&!nombre.includes(solo))continue;
    const h=await openShadow({width:1366,height:900}),p=h.page;p.setDefaultTimeout(30000);
    try{await p.evaluate(preparar);await probar(p);assert.deepEqual(h.errors.filter(e=>/^pageerror/.test(e)&&!/Prueba local/.test(e)),[]);console.log('ok   '+nombre);}
    catch(e){fallas++;console.log('FALLA '+nombre+'\n     '+String(e.message).split('\n').slice(0,30).join('\n     '));}
    finally{await h.close();}
  }
  console.log(fallas?`${fallas} con falla`:`${Object.keys(casos).length} escenarios correctos`);process.exitCode=fallas?1:0;
})();
