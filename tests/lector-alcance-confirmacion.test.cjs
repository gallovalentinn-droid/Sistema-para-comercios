// Desde la raíz del candidato: node --test ruta/lector-alcance-confirmacion.test.cjs
// Se ejercitan las funciones del HTML. Transporte simulado en memoria, sin red.
const test=require('node:test');
const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('beta/index.html','utf8');
const c=vm.createContext({numFactura:Number,detectarBulto:()=>1,console,setTimeout,clearTimeout,normalizarBusqueda:s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim()});
vm.runInContext(html.slice(html.indexOf('/* REV70_EMPAREJADOR_START */'),html.indexOf('/* REV70_MEMORIA_END */')),c);

const texto='Agua Norte sin gas 500 ml', productos=['Agua Norte con gas 500 ml',texto].map((nombre,i)=>({id:'p'+i,nombre,unidad:'unidad'}));
for(const fiscal of [null,{estado:'valido',cuit:'27129059295'}]){
 const doc={proveedor:'Distribuidora ficticia',proveedorCuit:fiscal};
 const proveedor=c.rev96ProveedorMemoria(doc);
 function leer(codigo,memoria){return c.rev70PrepararFilas({...doc,items:[{producto:texto,codigo,cantidad:2,precioUnit:100,unidadesPorBulto:1,subtotal:200,revisionImporte:{status:'ok'}}]},productos,memoria)[0]}
 for(const escenario of ['mantener y repetir','mantener y cambiar código','corregir y repetir']){
 test((fiscal?'CUIT':'nombre')+' / '+escenario,async()=>{
 const mem=c.rev70MemoriaVacia();
 c.rev70Recordar(mem,{proveedor,texto,codigo:'1045',ref:'p0',upb:1});
 const r=leer('1045',mem);assert.equal(r.memoriaPorConfirmar,'asociacion');
 const id=escenario.startsWith('corregir')?'p1':'p0';
 c.rev84ElegirProducto(r,id);c.rev70RecordarRevision(mem,[r],proveedor);
 let local=new Map();const remote=new Map();
 c.localStorage={getItem:k=>local.get(k)||null,setItem:(k,v)=>local.set(k,v)};
 c.sesion={};c.sb={from:()=>({
 upsert:async rows=>{for(const x of rows)remote.set(JSON.stringify([x.comercio_id,x.proveedor_clave,x.texto_clave]),x);return {error:null}},
 select:()=>({eq:(k,v)=>({limit:async n=>({data:[...remote.values()].filter(x=>x[k]===v).slice(0,n),error:null})})})
 })};
 c.rev70GuardarMemoria('comercio-prueba',mem);
 assert.equal((await c.rev70SincronizarMemoria('comercio-prueba')).syncStatus,'synced');
 local=new Map(); // otro equipo
 const otro=await c.rev70SincronizarMemoria('comercio-prueba');
 assert.equal(otro.syncStatus,'synced');
 const cambia=escenario.includes('cambiar');
 const siguiente=leer(cambia?'9988':'1045',otro);
 const pendiente=c.rev84EstadoRevision(siguiente).pending;
 if(cambia)assert.ok(!siguiente.prodId&&pendiente,'Excepción de 1045 aplicada a 9988: '+JSON.stringify({prodId:siguiente.prodId,via:siguiente.via,pendiente}));
 else{assert.equal(siguiente.prodId,id);assert.equal(pendiente,false)}
 });
 }
}
