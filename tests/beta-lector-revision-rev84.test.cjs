const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function context(){const html=fs.readFileSync('beta/index.html','utf8'),c={};const block=html.match(/\/\/ REV84_REVISION_INICIO([\s\S]*?)\/\/ REV84_REVISION_FIN/);if(block)vm.runInNewContext(block[1],c);return c;}
const row=(extra={})=>({_rev84:true,cantidad:2,costoU:5000,descuento:0,impuestoFila:0,subtotal:10000,descuentoGlobalAsignado:0,packDetectado:8,prodId:'p',porBulto:1,...extra});
test('REV84 pack pendiente bloquea; elecciones dan stock y costo correctos',()=>{
 const c=context();assert.equal(typeof c.rev84PuedeCargar,'function');const r=row();assert.equal(c.rev84PuedeCargar([r]).ok,false);
 c.rev84ElegirStock(r,1);assert.equal(c.rev84CostoFila(r).unidades,2);assert.equal(c.rev84CostoFila(r).costoUnitario,5000);
 c.rev84ElegirStock(r,8);assert.equal(c.rev84CostoFila(r).unidades,16);assert.equal(c.rev84CostoFila(r).costoUnitario,625);assert.equal(c.rev84PuedeCargar([r]).ok,true);
 const s=row({cantidad:5,costoU:3000,subtotal:15000,packDetectado:12});c.rev84ElegirStock(s,12);assert.equal(c.rev84CostoFila(s).unidades,60);assert.equal(c.rev84CostoFila(s).costoUnitario,250);
});
test('REV84 costo incluye impuesto y conserva centavos sin deriva por costo unitario',()=>{
 const c=context();assert.equal(typeof c.rev84CostoFila,'function');const r=row({costoU:100,impuestoFila:42,subtotal:242});c.rev84ElegirStock(r,8);
 assert.equal(c.rev84CostoFila(r).costoUnitario,15.125);assert.equal(c.rev84CostoFila(r).importeCentavos,24200);
 const n=row({cantidad:3,costoU:1,subtotal:3,packDetectado:7});c.rev84ElegirStock(n,7);assert.equal(c.rev84CostoFila(n).costoUnitario,.1429);assert.equal(c.rev84CostoFila(n).importeCentavos,300);
});
test('REV84 recalcula discordancia y confirmación ausente, excluir resuelve y producto nuevo vuelve a preguntar',()=>{
 const c=context();assert.equal(typeof c.rev84EstadoRevision,'function');const r=row({subtotal:9999});c.rev84ElegirStock(r,8);assert.equal(c.rev84PuedeCargar([r]).ok,false);
 r.subtotal=10000;assert.equal(c.rev84PuedeCargar([r]).ok,true);r.costoU=1;assert.equal(c.rev84PuedeCargar([r]).ok,false);r.excluida=true;assert.equal(c.rev84PuedeCargar([r]).ok,true);
 const missing=row({subtotal:null});c.rev84ElegirStock(missing,8);assert.equal(c.rev84PuedeCargar([missing]).ok,false);missing.importeConfirmado=true;assert.equal(c.rev84PuedeCargar([missing]).ok,true);
 missing.prodId='otro';assert.equal(c.rev84PuedeCargar([missing]).ok,false);
});
test('REV84 otra cantidad queda explícita y los límites manuales no se aceptan a ciegas',()=>{
 const c=context();assert.equal(typeof c.rev84ElegirStock,'function');const r=row();c.rev84ElegirStock(r,2);assert.equal(r.modoStock,'manual');assert.equal(c.rev84CostoFila(r).unidades,4);
 for(const n of [0,-1,1.5,1001,NaN])assert.equal(c.rev84ElegirStock(r,n),false);
});
test('REV84 corrección recalcula descuento general en centavos y bloquea reparto imposible',()=>{
 const c=context(),rows=[row({cantidad:1,costoU:10,subtotal:10,packDetectado:null,descuentoGlobalAsignado:50,descuentoGlobalTotal:100}),row({cantidad:1,costoU:100,subtotal:100,packDetectado:null,descuentoGlobalAsignado:50,descuentoGlobalTotal:100})];
 assert.equal(c.rev84PuedeCargar(rows).ok,true);assert.equal(rows.reduce((s,r)=>s+c.rev84CostoFila(r).importeCentavos,0),1000);
 rows[0].descuentoGlobalTotal=120;rows[1].descuentoGlobalTotal=120;assert.equal(c.rev84PuedeCargar(rows).ok,false);
});
test('REV84 presentación ambigua requiere decisión',()=>{
 const c=context();assert.equal(c.rev84PuedeCargar([row({packDetectado:null,packAmbiguo:true})]).ok,false);
});
test('H-06 pack de una unidad no bloquea por una elección equivalente',()=>{
 const c=context(),r=row({packDetectado:1});assert.equal(c.rev84PuedeCargar([r]).ok,true);assert.equal(c.rev84CostoFila(r).unidades,2);
});
test('H-05 administración ve respaldo/registro pendiente; empleados y diagnósticos crudos no',()=>{
 const c=context(),data={iaFallbackUsed:true,iaFallbackDiagnostic:{provider:'openai',providerCategory:'BILLING_REQUIRED',providerStatus:429,message:'PRIVATE SECRET',requestId:'00000000-0000-4000-8000-000000000001'}};
 assert.equal(typeof c.rev84AvisoAdmin,'function');
 const html=c.rev84AvisoAdmin(data,'duenio');assert.match(html,/Gemini/);assert.match(html,/saldo/i);assert.match(html,/00000000-0000-4000-8000-000000000001/);assert.doesNotMatch(html,/PRIVATE SECRET/);
 assert.equal(c.rev84AvisoAdmin(data,'empleado'),'');assert.match(c.rev84AvisoAdmin({iaAccountingStatus:'pending'},'admin'),/registro/i);
 assert.doesNotMatch(c.rev84AvisoAdmin({iaFallbackUsed:true,iaFallbackDiagnostic:{providerCategory:'<script>PRIVATE SECRET</script>',requestId:'<img>'}},'admin'),/PRIVATE|<script>|<img>/);
});
test('REV84 avisos explican memoria no disponible o solo local',()=>{
 const c=context();
 assert.equal(typeof c.rev84AvisoMemoria,'function');assert.match(c.rev84AvisoMemoria({decisionAvailable:false}),/no.*record|volver.*eleg/i);
 assert.match(c.rev84AvisoMemoria({syncStatus:'local'}),/dispositivo|local/i);
});
test('REV84 reintento explica consumo mensual del modo anterior aun si falla',()=>{
 const c=context();assert.equal(typeof c.rev84AvisoReintento,'function');assert.match(c.rev84AvisoReintento({_rev84QuotaMode:'legacy-rev83'}),/lectura mensual.*falla|falla.*lectura mensual/i);
});
test('REV84 memoria sin columnas conserva producto pero pregunta otra vez y no reaplica la elección de caché',async()=>{
 const html=fs.readFileSync('beta/index.html','utf8'),store=new Map(),sent=[];
 const missing={code:'PGRST204',message:'modo_stock column missing'};
 const table={upsert:async payload=>{sent.push(payload);return payload[0].modo_stock!==undefined?{error:missing}:{error:null}},select:fields=>({eq:()=>({limit:async()=>fields.includes('modo_stock')?{error:missing}:{data:[{proveedor_clave:'proveedor',texto_clave:'x8u',producto_ref:'p',unidades_por_bulto:8,usos:1}],error:null}})})};
 const c={console:{warn(){}},setTimeout,clearTimeout,localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)},numFactura:Number,detectarBulto:()=>1,sb:{from:()=>table},sesion:{},navigator:{onLine:true}};
 vm.createContext(c);vm.runInContext(html.slice(html.indexOf('/* REV70_EMPAREJADOR_START */'),html.indexOf('/* REV70_MEMORIA_END */')),c);
 const mem=c.rev70MemoriaVacia();c.rev70Recordar(mem,{proveedor:'Proveedor',texto:'X8U',ref:'p',upb:8,modoStock:'unidad',packDetectado:8});c.rev70GuardarMemoria('c',mem);
 const synced=await c.rev70SincronizarMemoria('c');assert.equal(synced.decisionAvailable,false);assert.equal(synced.filas['proveedor|x8u'].modoStock,undefined);
 const r=c.rev70PrepararFilas({proveedor:'Proveedor',items:[{producto:'X8U',cantidad:2,precioUnit:100,unidadesPorBulto:8,subtotal:200,impuestoFila:0,revisionImporte:{status:'ok'},packDetectado:8}]},[{id:'p',nombre:'Producto'}],synced)[0];
 assert.equal(r.prodId,'p');assert.equal(r.modoStock,undefined);assert.equal(c.rev84PuedeCargar([r]).ok,false);
 assert.equal(sent.length,2);assert.equal(sent[1][0].modo_stock,undefined);
});
test('REV84 reutiliza decisión propia, permite corregirla y pregunta ante otro proveedor/producto/pack o memoria vieja',()=>{
 const html=fs.readFileSync('beta/index.html','utf8'),c={numFactura:Number,detectarBulto:()=>1,localStorage:{getItem:()=>null,setItem(){}},navigator:{onLine:false}};
 vm.createContext(c);vm.runInContext(html.slice(html.indexOf('/* REV70_EMPAREJADOR_START */'),html.indexOf('/* REV70_MEMORIA_END */')),c);
 const mem=c.rev70MemoriaVacia(),products=[{id:'p',nombre:'Pañales X8U'},{id:'q',nombre:'Otro producto'}];
 const prepare=(proveedor='Proveedor',packDetectado=8)=>c.rev70PrepararFilas({proveedor,items:[{producto:'Pañales X8U',codigo:'001',cantidad:2,precioUnit:100,unidadesPorBulto:8,subtotal:200,impuestoFila:0,revisionImporte:{status:'ok'},packDetectado}]},products,mem)[0];
 c.rev70Recordar(mem,{proveedor:'Proveedor',texto:'Pañales X8U',codigo:'001',ref:'p',upb:8,modoStock:'unidad',packDetectado:8});
 let r=prepare();assert.equal(r.modoStock,'unidad');assert.equal(c.rev84PuedeCargar([r]).ok,true);
 c.rev70Recordar(mem,{proveedor:'Proveedor',texto:'Pañales X8U',codigo:'001',ref:'p',upb:2,modoStock:'manual',packDetectado:8});
 r=prepare();assert.equal(r.modoStock,'manual');assert.equal(r.porBulto,2);assert.equal(c.rev84CostoFila(r).unidades,4);
 for(const r of [prepare('Otro proveedor'),prepare('Proveedor',12)])assert.equal(c.rev84PuedeCargar([r]).ok,false);
 r=prepare();r.prodId='q';assert.equal(c.rev84PuedeCargar([r]).ok,false);
 c.rev70Recordar(mem,{proveedor:'Proveedor',texto:'Pañales X8U',codigo:'001',ref:'p',upb:8});r=prepare();assert.equal(c.rev84PuedeCargar([r]).ok,false);
});

function rev96Context(){
 const html=fs.readFileSync('beta/index.html','utf8');
 const c={esc:s=>String(s??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch])),$m:n=>'$'+Number(n).toFixed(2),numFactura:v=>typeof v==='number'?v:Number(v)||0};
 // El parser de uso general de la aplicación (num/numCantidad) es el mismo que usa la pantalla.
 const parser=html.match(/function numeroArgentino[\s\S]*?\nconst numCantidad=[^\n]*\n/)[0];
 vm.runInNewContext(parser+html.match(/\/\/ REV84_REVISION_INICIO([\s\S]*?)\/\/ REV84_REVISION_FIN/)[1],c);
 return c;
}
const brahma=()=>({_rev84:true,cantidad:2,costoU:58662.136,descuento:0,impuestoFila:0,subtotal:117324.27,descuentoGlobalAsignado:0,packDetectado:null,prodId:'p',porBulto:1,cifrasResueltas:{},
 cifraDudosa:true,evidenciaCifras:{cantidad:{texto:'2.000',propuesto:2,estado:'ambigua',opciones:[2000,2]},precioUnit:{texto:'58662.136',propuesto:58662136,estado:'corregida'},subtotal:{texto:'117324.27',propuesto:117324.27,estado:'coincide'}}});

test('REV96 una cifra ambigua se resuelve eligiendo una opción, sin casilla adicional',()=>{
 const c=rev96Context(),r=brahma();
 assert.equal(c.rev84PuedeCargar([r]).ok,false);assert.equal(c.rev84EstadoRevision(r).cifras,true);
 const aviso=c.rev96AvisoCifras(r,0);
 assert.match(aviso,/«2\.000», que puede leerse de dos formas\. ¿Son 2\.000 o 2\?/);
 assert.match(aviso,/data-rev-cifra-opcion="0:cantidad:2000"/);assert.match(aviso,/data-rev-cifra-opcion="0:cantidad:2"/);
 assert.match(aviso,/→ 2 u · \$58662\.14 c\/u/,'cada opción muestra su efecto en unidades y costo');
 assert.match(aviso,/data-rev-cifra-valor="0:cantidad"/,'siempre se puede escribir otro valor');
 assert.doesNotMatch(aviso,/type="checkbox"/,'elegir resuelve: no hay casilla que confirme lo mismo');
 assert.doesNotMatch(aviso,/58662\.136/,'una corrección de separadores no se presenta como duda');
 assert.equal(c.rev96FijarCifra(r,'cantidad',2),true);
 assert.equal(r.cantidad,2);assert.equal(c.rev84PuedeCargar([r]).ok,true);assert.equal(c.rev96AvisoCifras(r,0),'');
 // El detalle conserva lo impreso para consultarlo.
 const detalle=c.rev96DetalleImpreso(r,0);assert.match(detalle,/«2\.000»/);assert.match(detalle,/«58662\.136» \(la IA había leído 58\.662\.136\)/);assert.match(detalle,/«117324\.27»/);
 assert.match(c.rev96AvisoCifras({...brahma(),evidenciaCifras:{cantidad:{texto:'<b>8 /21',propuesto:8,estado:'ilegible'}}},1),/&lt;b&gt;8 \/21/,'el texto leído se escapa');
});

test('REV96 R1: una discrepancia ajena a los separadores bloquea hasta elegir y transfiere lo elegido',()=>{
 const c=rev96Context();
 const r={...brahma(),cantidad:2,costoU:1500,subtotal:3000,evidenciaCifras:{cantidad:{texto:'2',propuesto:2,estado:'coincide'},precioUnit:{texto:'1.500',propuesto:1600,estado:'dudosa',opciones:[1500,1600]},subtotal:{texto:'3.000,00',propuesto:3000,estado:'coincide'}}};
 assert.equal(c.rev84PuedeCargar([r]).ok,false);
 const aviso=c.rev96AvisoCifras(r,0);assert.match(aviso,/no coincide con lo que leyó la IA/);assert.match(aviso,/1\.500 \(impreso\)/);assert.match(aviso,/1\.600 \(leído por la IA\)/);
 c.rev96FijarCifra(r,'precioUnit',1500);assert.equal(c.rev84PuedeCargar([r]).ok,true);assert.equal(c.rev84CostoFila(r).costoUnitario,1500);
 // Corregir el campo a mano también resuelve esa duda (y la cuenta vuelve a controlarse).
 const m={...r,cifrasResueltas:{}};c.rev96Marcar(m,'precioUnit');assert.equal(c.rev84PuedeCargar([m]).ok,true);
});

test('REV96 R2: ajustes, filas en cero y financieras con cifras dudosas se deciden o se excluyen',()=>{
 const c=rev96Context();
 const ajuste={_rev84:true,ajuste:true,ajusteCentavos:-100000,cantidad:-1,costoU:1000,descuento:0,impuestoFila:0,subtotal:-1000,cifraDudosa:true,cifrasResueltas:{},
  evidenciaCifras:{precioUnit:{texto:'1.000',propuesto:1000,estado:'ambigua',opciones:[1000,1]},subtotal:{texto:'-1.000',propuesto:-1000,estado:'ambigua',opciones:[-1000,-1]}}};
 assert.equal(c.rev84PuedeCargar([ajuste]).ok,false,'el importe incierto no concilia en silencio');
 c.rev96FijarCifra(ajuste,'precioUnit',1);c.rev96FijarCifra(ajuste,'subtotal',-1);
 assert.equal(c.rev84PuedeCargar([ajuste]).ok,true);assert.equal(ajuste.ajusteCentavos,-100,'la conciliación usa el valor corregido');
 // Escribir un valor positivo en un importe negativo conserva el signo.
 const otro={...ajuste,cifrasResueltas:{},subtotal:-1000};c.rev96FijarCifra(otro,'subtotal',250);assert.equal(otro.subtotal,-250);assert.equal(otro.ajusteCentavos,-25000);
 const excluido={...ajuste,cifrasResueltas:{},excluida:true};assert.equal(c.rev84PuedeCargar([excluido]).ok,true,'excluir el ajuste lo resuelve');
 const cero={_rev84:true,cantidad:0,costoU:100,subtotal:null,cifraDudosa:true,cifrasResueltas:{},evidenciaCifras:{cantidad:{texto:'0 /',propuesto:0,estado:'ilegible'}}};
 assert.equal(c.rev84PuedeCargar([cero]).ok,false,'una cantidad cero dudosa no se omite en silencio');
 cero.excluida=true;assert.equal(c.rev84PuedeCargar([cero]).ok,true);
 const flete={_rev84:true,cantidad:1,costoU:500,subtotal:500,noMercaderia:true,prodId:'',cifraDudosa:true,cifrasResueltas:{},evidenciaCifras:{precioUnit:{texto:'5OO',propuesto:500,estado:'ilegible'}}};
 assert.equal(c.rev84PuedeCargar([flete]).ok,false);c.rev96FijarCifra(flete,'precioUnit',500);assert.equal(c.rev84PuedeCargar([flete]).ok,true);
});

test('REV96 R3: un total dudoso muestra lo impreso y bloquea hasta confirmarlo',()=>{
 const c=rev96Context(),fila={...brahma(),cifraDudosa:false,evidenciaCifras:null};
 const parsed={total:100,totalDudoso:true,evidenciaTotal:{texto:'1 /00',propuesto:100,estado:'ilegible'}};
 const p=c.rev84PuedeCargar([fila],parsed);assert.equal(p.ok,false);assert.equal(p.total,true);assert.equal(p.pendingCount,0);
 const aviso=c.rev96AvisoTotal(parsed);assert.match(aviso,/«1 \/00», que no se lee con claridad/);assert.match(aviso,/data-rev-total-opcion="100"/);assert.match(aviso,/data-rev-total-valor/);
 assert.match(aviso,/no confirma el total impreso/);
 assert.equal(c.rev96FijarTotal(parsed,120),true);assert.equal(parsed.total,120);assert.equal(c.rev84PuedeCargar([fila],parsed).ok,true);assert.equal(c.rev96AvisoTotal(parsed),'');
 const ambiguo={total:1,totalDudoso:true,evidenciaTotal:{texto:'1.000',propuesto:1,estado:'ambigua',opciones:[1000,1]}};
 assert.match(c.rev96AvisoTotal(ambiguo),/data-rev-total-opcion="1000"[\s\S]*data-rev-total-opcion="1"/);
 assert.equal(c.rev84PuedeCargar([fila],{total:100,evidenciaTotal:{texto:'100,00',estado:'coincide'}}).ok,true,'un total legible no pide nada');
 assert.equal(c.rev96FijarTotal(parsed,-5),false);
});

test('REV96 la revisión conecta avisos, decisiones y total en la pantalla',()=>{
 const html=fs.readFileSync('beta/index.html','utf8');
 assert.match(html,/cifraDudosa:it\.cifraDudosa===true,evidenciaCifras:[^\n]*cifrasResueltas:\{\}/);
 assert.match(html,/No tener en cuenta este ajuste<\/label>\$\{rev96AvisoCifras\(r,ix\)\}/,'el ajuste muestra sus dudas');
 assert.match(html,/\$\{rev96AvisoCifras\(r,ix\)\}\$\{rev96AvisoPeso\(r,ix\)\}\$\{rev96DetalleImpreso\(r,ix\)\}/);
 assert.match(html,/c\.innerHTML=`\$\{rev96AvisoTotal\(parsedRev\)\}/);
 assert.match(html,/const puede=rev84PuedeCargar\(revisionFactura,parsed\);/);
 for(const sel of ['data-rev-cifra-opcion','data-rev-cifra-valor','data-rev-cifra-ok','data-rev-total-opcion','data-rev-total-valor'])assert.match(html,new RegExp(`\\$\\$\\('\\[${sel}\\]',c\\)`),sel);
 assert.match(html,/l\.importeConfirmado=false;rev96Marcar\(l,'cantidad'\);/);
 assert.match(html,/r\.importeConfirmado=false;rev96Marcar\(r,'subtotal'\);/);
 assert.match(html,/columna\(i,r,'precioUnit',\{\},v=>\{r\.importeConfirmado=false;rev96Marcar\(r,'precioUnit'\);r\.costoU=v;\}\)/);
 // R5: los campos «Otro valor»/«Otro total» validan antes de cambiar el estado.
 for(const sel of ['dataset\\.revCifraValor','\\[data-rev-total-valor\\]'])assert.match(html,new RegExp(`${sel}[^\\n]{0,260}leerCampo\\(i`),sel);
 // R8: las columnas registran el error en la fila (bloquea y sobrevive al repintado).
 for(const [sel,k] of [['revSubtotal','subtotal'],['revImpuesto','impuestoFila'],['revCant','cantidad'],['revCosto','precioUnit'],['revDto','descuento']])assert.match(html,new RegExp(`dataset\\.${sel}[^\\n]{0,120}columna\\(i,\\w+,'${k}'`),sel);
 assert.match(html,/const columna=[^\n]*rev96RegistrarError\(r,k,i\.value,l\.motivo\)/);
 assert.match(html,/data-rev-restaurar\]',c\)[^\n]*rev96LimpiarError/);
 for(const k of ['colCant','colCosto','colDto','colSub','colImp'])assert.match(html,new RegExp(`value="\\$\\{${k}\\.valor\\}"\\$\\{${k}\\.attrs\\}`),k);
 assert.match(html,/formato:'No es un número válido\. Por ejemplo: 1500, 1\.500 o 1\.500,50\.'/);
 assert.doesNotMatch(html,/rev96FijarTotal\(parsedRev,num\(/);assert.doesNotMatch(html,/Math\.max\(0,num\(i\.value\)\)/);
 // R6: descartar el subtotal es la decisión sobre esa cifra.
 assert.match(html,/data-rev-sin-subtotal\]',c\)[^\n]*r\.subtotal=null;[^\n]*rev96Marcar\(r,'subtotal'\)/);
 // R10: el impuesto de producto admite signo; descuento, cantidad y precio no.
 assert.match(html,/columna\(i,r,'impuestoFila',\{vacio:0,negativo:true\}/);
 assert.match(html,/columna\(i,r,'descuento',\{vacio:0\}/);
 for(const k of ['cantidad','precioUnit'])assert.doesNotMatch(html,new RegExp(`columna\\(i,r,'${k}',\\{[^}]*negativo:true`),k);
 // R11: descartar el subtotal limpia el error escrito en ese campo, y solo ese.
 assert.match(html,/data-rev-sin-subtotal\]',c\)[^\n]*rev96LimpiarError\(r,'subtotal'\)/);
 // Un toggle tardío de un panel ya retirado no rompe la página.
 assert.match(html,/d\.ontoggle=\(\)=>\{const r=revisionFactura\[d\.dataset\.revEvidencia\];if\(r&&d\.isConnected\)/);
});

test('REV96 R10: un impuesto negativo corregido cierra la cuenta del producto; en saldos y pagos sigue pendiente',()=>{
 const c=rev96Context(),leer=(t,o)=>JSON.parse(JSON.stringify(c.rev96LeerCifra(t,o)));
 assert.deepEqual(leer('-30',{negativo:true}),{ok:true,valor:-30});assert.deepEqual(leer('-30'),{ok:false,motivo:'negativo'});
 const r={_rev84:true,cantidad:1,costoU:100,descuento:0,impuestoFila:-20,subtotal:70,descuentoGlobalAsignado:0,packDetectado:null,prodId:'p',porBulto:1,cifrasResueltas:{}};
 assert.equal(c.rev84PuedeCargar([r]).ok,false,'100 − 20 no da 70');
 r.impuestoFila=-30;assert.equal(c.rev84PuedeCargar([r]).ok,true);assert.deepEqual(JSON.parse(JSON.stringify(c.rev84CostoFila(r))),{unidades:1,importeCentavos:7000,costoUnitario:70});
 const saldo={_rev84:true,cantidad:1,costoU:500,descuento:0,impuestoFila:-50,subtotal:450,noMercaderia:true,noMercaderiaIa:true,prodId:'',cifrasResueltas:{}};
 assert.equal(c.rev84EstadoRevision(saldo).importe.status,'ajenos');assert.equal(c.rev84PuedeCargar([saldo]).ok,false);
});

test('REV96 R11: descartar el subtotal tras escribirlo mal quita ese error y deja los demás',()=>{
 const c=rev96Context();
 const r={_rev84:true,cantidad:1,costoU:100,descuento:0,impuestoFila:0,subtotal:1000,descuentoGlobalAsignado:0,packDetectado:null,prodId:'p',porBulto:1,cifraDudosa:true,cifrasResueltas:{},
  evidenciaCifras:{cantidad:{texto:'1',propuesto:1,estado:'coincide'},precioUnit:{texto:'100,00',propuesto:100,estado:'coincide'},subtotal:{texto:'1 /000',propuesto:1000,estado:'ilegible'}}};
 c.rev96RegistrarError(r,'subtotal','abc','formato');c.rev96RegistrarError(r,'descuento','x','formato');
 // Lo mismo que hace el botón «El subtotal está mal leído».
 r.subtotal=null;r.importeConfirmado=false;c.rev96LimpiarError(r,'subtotal');c.rev96Marcar(r,'subtotal');r.importeConfirmado=true;
 assert.deepEqual(Object.keys(r.erroresEdicion),['descuento'],'el otro error sigue');assert.equal(c.rev84PuedeCargar([r]).ok,false);
 c.rev96LimpiarError(r,'descuento');assert.equal(c.rev84PuedeCargar([r]).ok,true);
 assert.equal(r.evidenciaCifras.subtotal.texto,'1 /000');
});

test('REV96 R5: lo escrito a mano se valida; un texto inválido no vale cero ni resuelve la duda',()=>{
 const c=rev96Context(),leer=(t,o)=>JSON.parse(JSON.stringify(c.rev96LeerCifra(t,o)));
 for(const [t,v] of [['0',0],['1500',1500],['1.500',1500],['1.500,50',1500.5],['1500,5',1500.5],['$ 1.000',1000],['12.345.678,9',12345678.9],[' 100,00 ',100]])assert.deepEqual(leer(t),{ok:true,valor:v},t);
 for(const [t,m] of [['abc','formato'],['2 /','formato'],['1 /00','formato'],['1,000.50','formato'],['1.50.0','formato'],['1..5','formato'],['12,3,4','formato'],['1.5e3','formato'],['','vacio'],['  ','vacio'],['-5','negativo'],['-0','negativo']])assert.deepEqual(leer(t),{ok:false,motivo:m},t);
 assert.deepEqual(leer('-1.000',{negativo:true}),{ok:true,valor:-1000},'un ajuste acepta el signo');
 assert.deepEqual(leer('0,5',{cantidad:true}),{ok:true,valor:.5});assert.deepEqual(leer('1.5',{cantidad:true}),{ok:true,valor:1.5});
});

test('REV96 R6: descartar el subtotal dudoso resuelve esa cifra y deja la confirmación del importe',()=>{
 const c=rev96Context();
 const r={_rev84:true,cantidad:1,costoU:100,descuento:0,impuestoFila:0,subtotal:1000,descuentoGlobalAsignado:0,packDetectado:null,prodId:'p',porBulto:1,cifraDudosa:true,cifrasResueltas:{},
  evidenciaCifras:{cantidad:{texto:'1',propuesto:1,estado:'coincide'},precioUnit:{texto:'100,00',propuesto:100,estado:'coincide'},subtotal:{texto:'1 /000',propuesto:1000,estado:'ilegible'}}};
 // Lo mismo que hace el botón «El subtotal está mal leído».
 r.subtotal=null;r.importeConfirmado=false;c.rev96Marcar(r,'subtotal');
 assert.deepEqual([...c.rev96CifrasPendientes(r)],[]);assert.equal(c.rev84PuedeCargar([r]).ok,false,'falta confirmar el importe calculado');
 r.importeConfirmado=true;assert.equal(c.rev84PuedeCargar([r]).ok,true);
 assert.equal(r.evidenciaCifras.subtotal.texto,'1 /000','la evidencia original se conserva');
 assert.match(c.rev96DetalleImpreso(r,0),/Subtotal: «1 \/000» · lo decidiste en la revisión/);
});

test('REV96 R8: un valor mal escrito bloquea una fila que ya estaba lista hasta corregirlo, volver al anterior o excluirla',()=>{
 const c=rev96Context(),r={_rev84:true,cantidad:1,costoU:100,descuento:0,impuestoFila:0,subtotal:100,descuentoGlobalAsignado:0,packDetectado:null,prodId:'p',porBulto:1,cifrasResueltas:{}};
 assert.equal(c.rev84PuedeCargar([r]).ok,true);
 c.rev96RegistrarError(r,'cantidad','abc','formato');
 assert.equal(c.rev84PuedeCargar([r]).ok,false,'el valor anterior no se acepta en silencio');assert.equal(c.rev84EstadoRevision(r).edicion,true);assert.equal(r.cantidad,1);
 const col=c.rev96Columna(r,0,'cantidad',r.cantidad);
 assert.equal(col.valor,'abc','lo escrito sigue a la vista después de repintar');assert.match(col.attrs,/aria-invalid="true"/);
 assert.match(col.aviso,/No es un número válido/);assert.match(col.aviso,/data-rev-restaurar="0:cantidad">Volver a 1</);
 assert.match(c.rev96Columna({...r,erroresEdicion:{precioUnit:{texto:'<b>',motivo:'formato'}}},0,'precioUnit',100).valor,/&lt;b&gt;/,'lo escrito se escapa');
 c.rev96LimpiarError(r,'cantidad');assert.equal(c.rev84PuedeCargar([r]).ok,true,'volver al anterior o corregir lo resuelve sin otra confirmación');
 c.rev96RegistrarError(r,'cantidad','abc','formato');c.rev96FijarCifra(r,'cantidad',1);assert.equal(c.rev84PuedeCargar([r]).ok,true,'decidir la misma cifra en el aviso también la corrige');
 c.rev96RegistrarError(r,'descuento','-5','negativo');assert.equal(c.rev84PuedeCargar([r]).ok,false);
 r.excluida=true;assert.equal(c.rev84PuedeCargar([r]).ok,true,'excluir sigue siendo posible');
 // También en filas de la revisión anterior, sin evidencia REV84.
 const vieja={cantidad:1,costoU:100,prodId:'p'};assert.equal(c.rev84PuedeCargar([vieja]).ok,true);c.rev96RegistrarError(vieja,'precioUnit','x','formato');assert.equal(c.rev84PuedeCargar([vieja]).ok,false);
});

test('REV96 R9: un saldo o pago se controla con la misma cuenta con la que se concilia',()=>{
 const c=rev96Context();
 const saldo={_rev84:true,cantidad:1,costoU:500,descuento:100,impuestoFila:0,subtotal:400,noMercaderia:true,noMercaderiaIa:true,prodId:'',cifrasResueltas:{}};
 let e=c.rev84EstadoRevision(saldo);assert.equal(e.pending,true,'el descuento no se usaría al conciliar');assert.equal(e.importe.status,'ajenos');assert.equal(e.importe.expected,500);
 saldo.descuento=0;e=c.rev84EstadoRevision(saldo);assert.equal(e.importe.status,'mismatch','1 × 500 no da el subtotal 400');
 saldo.costoU=400;assert.equal(c.rev84PuedeCargar([saldo]).ok,true);
 const pago={...saldo,costoU:300,subtotal:330,impuestoFila:30};assert.equal(c.rev84EstadoRevision(pago).importe.status,'ajenos');
 pago.impuestoFila=0;pago.costoU=330;assert.equal(c.rev84PuedeCargar([pago]).ok,true);
 assert.equal(c.rev84PuedeCargar([{...saldo,descuento:50,excluida:true}]).ok,true,'excluirla resuelve');
 assert.equal(c.rev84EstadoRevision({...saldo,subtotal:null}).pending,false,'sin subtotal impreso no hay contradicción');
});

test('REV96 R7: una fila financiera con el subtotal decidido no concilia si contradice cantidad × precio',()=>{
 const c=rev96Context();
 const saldo={_rev84:true,cantidad:1,costoU:500,descuento:0,impuestoFila:0,subtotal:500,noMercaderia:true,noMercaderiaIa:true,prodId:'',cifraDudosa:true,cifrasResueltas:{},
  evidenciaCifras:{precioUnit:{texto:'500,00',propuesto:500,estado:'coincide'},subtotal:{texto:'5 /00',propuesto:500,estado:'ilegible'}}};
 assert.equal(c.rev84PuedeCargar([saldo]).ok,false);
 c.rev96FijarCifra(saldo,'subtotal',1000);
 const e=c.rev84EstadoRevision(saldo);assert.equal(e.pending,true,'la decisión no se ignora en silencio');assert.equal(e.importe.status,'mismatch');
 c.rev96FijarCifra(saldo,'precioUnit',1000);assert.equal(c.rev84PuedeCargar([saldo]).ok,true,'con la cuenta cerrada, deuda = cantidad × precio = subtotal');
 const pago={...saldo,cantidad:1,costoU:300,subtotal:300,cifrasResueltas:{}};c.rev96Marcar(pago,'subtotal');pago.subtotal=200;
 assert.equal(c.rev84PuedeCargar([pago]).ok,false);pago.excluida=true;assert.equal(c.rev84PuedeCargar([pago]).ok,true,'excluirla también resuelve');
});
