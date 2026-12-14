// Importar productos: los códigos guardados como número tienen que llegar enteros. Usa la lectura real y la biblioteca incluida.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),html=fs.readFileSync(path.join(root,'beta/index.html'),'utf8').replace(/\r\n/g,'\n'),XLSX=require(path.join(root,'beta/vendor/xlsx-0.18.5.full.min.js'));
const tomar=re=>{const m=html.match(re);assert.ok(m,String(re));return m[0];};
const CODIGO=[/\/\* CATALOG_IMPORT_RULES_START \*\/[\s\S]*?\/\* CATALOG_IMPORT_RULES_END \*\//,/function descargarPlantilla\(\)\{[\s\S]*?\n\}/,/async function leerPlanilla\(file,ov\)\{[\s\S]*?\n\}/,/function filaAProducto\(f,ix\)\{[\s\S]*?\n\}/,/const VECES_COSTO_AVISO=[\s\S]*?\nfunction analizarImportacion\(\)\{[\s\S]*?\n\}/].map(tomar).join('\n');
const N=7790895000997,S=String(N);

function app(productos=[]){
  const avisos=[],bajados=[],label={innerHTML:'',style:{}};
  const c=vm.createContext({normalizarTexto:v=>String(v??'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,''),db:{productos},$:()=>label,document:{body:{contains:()=>false},createElement:()=>({click(){}})},pintarImportacion(){},aviso:t=>avisos.push(t),console:{error(){}},
    XLSX:{read:XLSX.read,utils:XLSX.utils,SSF:XLSX.SSF,writeFile:(wb,nombre)=>bajados.push({wb,nombre})},Blob:class{constructor(p){bajados.push({csv:p.join('')});}},URL:{createObjectURL:()=>'',revokeObjectURL(){}}});
  vm.runInContext(CODIGO,c);const ver=e=>vm.runInContext(e,c);
  return {avisos,bajados,ver,plantilla:()=>ver('descargarPlantilla()'),
    async abrir(nombre,datos){await c.leerPlanilla({name:nombre,size:datos.length,text:async()=>String(datos),arrayBuffer:async()=>datos},{});assert.deepEqual(avisos,[]);return ver('analizarImportacion()');},
    mapear(k,i){c.__k=k;c.__i=i;ver("for(const x in impMapa)if(impMapa[x]===__i)impMapa[x]=-1;impMapa[__k]=__i");return ver('analizarImportacion()');}};
}
// Cada celda es un valor o [valor, formato de Excel].
function libro(filas,bookType='xlsx'){
  const ws={};let ancho=0;filas.forEach((f,r)=>f.forEach((x,c)=>{ancho=Math.max(ancho,c);const [v,z]=Array.isArray(x)?x:[x];if(v!=='')ws[XLSX.utils.encode_cell({r,c})]={t:typeof v==='number'?'n':'s',v,...(z?{z}:{})};}));
  ws['!ref']=XLSX.utils.encode_range({s:{r:0,c:0},e:{r:filas.length-1,c:ancho}});const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Hoja1');return XLSX.write(wb,{type:'buffer',bookType});
}
const T=['Nombre','Código de barras','Precio de venta'],uno=async(celda,tipo)=>(await app().abrir('a.'+(tipo==='biff8'?'xls':'xlsx'),libro([T,['Cola',celda,1500]],tipo)))[0];
const control=c=>[...c].reverse().reduce((s,d,i)=>s+Number(d)*(i%2?3:1),0)%10===0;

test('un código numérico conserva todos sus dígitos, con cualquier formato de celda',async()=>{
  for(const tipo of ['xlsx','biff8'])for(const [celda,esperado] of [[N,S],[[N,'@'],S],[[N,'0'],S],[[N,'0.00'],S],[[N,'#,##0'],S],[[N,'#,##0.00'],S],[[N,'000 0000 000000'],S],[[N,'0.00E+00'],S],[123456789012,'123456789012'],[17790895000994,'17790895000994'],[12345670,'12345670']]){
    const p=await uno(celda,tipo);assert.equal(p.ean,esperado,tipo+' '+JSON.stringify(celda));assert.deepEqual([...p._errores],[]);assert.equal(p.precio,1500);
  }
});
test('los ceros iniciales se conservan cuando el archivo los tiene y no se inventan cuando no están',async()=>{
  for(const [celda,esperado] of [['0'+S,'0'+S],[[N,'00000000000000'],'0'+S],[['000123','@'],'000123'],[[123,'000000'],'000123'],[12345678905,'12345678905'],[225,'225'],[0,'0']])assert.equal((await uno(celda)).ean,esperado,JSON.stringify(celda));
});
test('códigos internos y otras celdas se leen igual que antes',async()=>{
  for(const [celda,esperado] of [['ART-15','ART-15'],['12E5','12E5'],['1E10','1E10'],['779 0895',"779 0895"],[12.5,'12.5'],[[45000,'yyyy-mm-dd'],'2023-03-15'],['','']]){const p=await uno(celda);assert.equal(p.ean,esperado);assert.deepEqual([...p._errores],[]);}
});
test('un código que ya perdió dígitos no se importa y se explica',async()=>{
  const perdidos=['7,7909E+12','7.7909E+12','7,79E+12','7E+12','7.79e+12','7,790895000997E+12'];
  for(const t of perdidos){
    const filas=[await uno([t,'@']),(await app().abrir('a.csv',`Nombre;Código de barras;Precio de venta\r\nCola;${t};1500\r\n`))[0]];
    for(const p of filas){assert.equal(p._errores.length,1,t);assert.match(p._errores[0],/redondeó el código.*\.xlsx/);assert.ok(p._errores[0].includes(t));}
  }
  for(const celda of [[1234567890123450,'0'],1234567890123456])assert.match((await uno(celda))._errores.join(),/redondeó el código/,'Excel guarda 15 dígitos');
});
test('una fila con código perdido no traba las demás ni se confunde con otro producto',async()=>{
  const a=app([{id:'x',nombre:'Cola',ean:'7.79E+12'},{id:'y',nombre:'Agua',ean:'1'}]);
  const r=await a.abrir('a.csv','Nombre;Código de barras;Precio de venta\r\nCola;7.79E+12;1500\r\nAgua;7.79E+12;900\r\nPan;123;300\r\n');
  for(const p of r.slice(0,2)){assert.equal(p._errores.length,1,'sin «repetido» ni decisiones que no se pueden tomar');assert.equal(p._requiereDecision,false);assert.equal(p._existente,null);}
  assert.equal(r[2]._errores.length,0);
});
test('CSV: se quitan solo los decimales en cero de un código largo',async()=>{
  for(const [t,esperado] of [[S+',00',S],[S+'.0',S],[S,S],['0'+S,'0'+S],['12,00','12,00'],['12345,50','12345,50']])assert.equal((await app().abrir('a.csv',`Nombre;Código de barras;Precio de venta\r\nCola;"${t}";1500\r\n`))[0].ean,esperado,t);
});
test('al reasignar la columna del código se recupera la nueva, y la anterior vuelve a leerse como antes',async()=>{
  const a=app();let [p]=await a.abrir('a.xlsx',libro([['Nombre','Código','Referencia','Precio de venta'],['Cola',4500,N,1500],['',''],['Agua',4501,N+7,900]]));
  assert.equal(p.ean,'4500');let r=a.mapear('ean',2);assert.deepEqual([...r].map(x=>x.ean),[S,String(N+7)]);
  [p]=a.mapear('stock',1);assert.deepEqual([p.ean,p.stock],[S,4500]);[p]=a.mapear('ean',1);assert.deepEqual([p.ean,p.stock],['4500',null]);
  [p]=a.mapear('rubro',2);assert.equal(p.rubro,'7.7909E+12','fuera del código no cambia la lectura');
});
test('precios, costos, stock y vencimientos se interpretan igual que antes',async()=>{
  const titulos=['Nombre','Código de barras','Precio de costo','Precio de venta','Stock','Unidad','Vencimiento'],celdas=['Queso',N,[900.5,'#,##0.00'],[1500,'0.00'],2.5,'kg',[46300,'dd/mm/yyyy']];
  const [p]=await app().abrir('a.xlsx',libro([titulos,celdas]));assert.deepEqual([p.ean,p.costo,p.precio,p.stock,p.unidad,p.vence],[S,900.5,1500,2.5,'kg','2026-10-05']);assert.deepEqual([...p._errores],[]);
  const hoja=XLSX.read(libro([titulos,celdas]),{type:'buffer'}).Sheets.Hoja1,texto=XLSX.utils.sheet_to_json(hoja,{header:1,blankrows:false,defval:'',raw:false})[1],a=app();await a.abrir('a.xlsx',libro([titulos,celdas]));
  assert.deepEqual([...a.ver('impFilas[0]')],texto,'las demás celdas son el mismo texto de siempre');
});
test('dos códigos que antes se redondeaban igual ahora son distintos',async()=>{
  const r=await app().abrir('a.xlsx',libro([T,['Cola chica',7790895000997,1],['Cola grande',7790895001000,2]]));assert.deepEqual([...r].map(p=>[p.ean,p._errores.length]),[['7790895000997',0],['7790895001000',0]]);
});
test('la plantilla es un Excel con códigos de 13 dígitos que vuelven a leerse enteros',async()=>{
  const a=app();a.plantilla();assert.equal(a.bajados.length,1);const {wb,nombre}=a.bajados[0];assert.equal(nombre,'plantilla-productos.xlsx');
  const datos=XLSX.write(wb,{type:'buffer',bookType:'xlsx'}),r=await app().abrir('p.xlsx',datos);assert.equal(r.length,2);
  for(const p of r){assert.match(p.ean,/^\d{13}$/);assert.ok(control(p.ean),p.ean);assert.deepEqual([...p._errores],[]);}
  assert.deepEqual([r[0].costo,r[0].precio,r[0].stock,r[0].stockMin,r[0].stockDeseado,r[0].unidad],[900,1500,12,6,24,'unidad']);assert.deepEqual([r[1].stock,r[1].unidad,r[1].vence],[2.5,'kg','2026-10-05']);
  const hoja=XLSX.read(datos,{type:'buffer',cellNF:true,sheetStubs:true}).Sheets[wb.SheetNames[0]];for(const celda of ['B2','B3','B4','B200'])assert.equal(hoja[celda]?.z,'@',celda+' es Texto: conserva los ceros que se escriban');
});
test('avisa si puede faltar un cero adelante, sin cambiar el código',()=>{
  const f=app().ver('faltaCeroInicial');
  for(const c of ['12345678905','1234567895'])assert.equal(f(c),control(c.padStart(12,'0')),c);assert.equal(f('12345678905'),true);
  for(const c of ['',S,'0'+S,'012345678905','12345670','225','ART12345678','12345678901'])assert.equal(f(c),false,c);
});

// REV116 r2: en XLS y XLSX, los importes y las cantidades salen del número guardado en la celda, no del texto con formato.
const CAMPOS=['costo','precio','stock','stockMin','stockDeseado'],TN=['Nombre','Código de barras','Precio de costo','Precio de venta','Stock','Stock mínimo','Stock deseado'];
const leer=async(celda,tipo='xlsx')=>(await app().abrir(tipo==='biff8'?'a.xls':'a.xlsx',libro([TN,['Queso',N,celda,celda,celda,celda,celda]],tipo)))[0];
const iguales=(p,esperado,m)=>{assert.deepEqual(CAMPOS.map(k=>p[k]),CAMPOS.map(()=>esperado),m);assert.deepEqual([...p._errores],[],m);};
test('números de Excel: el formato de la celda no cambia el valor',async()=>{
  const formatos=['General','0','#,##0','#,##0.00','0.000','"$"\\ #,##0','[$$-2C0A]\\ #,##0','[$$-es-AR] #,##0.00','_-"$"* #,##0_-;-"$"* #,##0_-;_-"$"* "-"??_-;_-@_-','[Red]#,##0','0.000" kg"','#,##0\\ \\k\\g'];
  for(const tipo of ['xlsx','biff8'])for(const z of formatos)for(const v of [1500,1250000,1.25,0.25,3.5,900.5,0])iguales(await leer([v,z],tipo),v,[tipo,z,v].join(' '));
});
test('números de Excel: cero explícito, celda vacía y cero que el formato muestra como guion',async()=>{
  for(const celda of [0,[0,'#,##0'],[0,'#,##0;-#,##0;"-"'],'0'])iguales(await leer(celda),0,JSON.stringify(celda));
  const [p]=await app().abrir('a.xlsx',libro([TN,['Queso',N,'',1500,'','','']]));assert.deepEqual(CAMPOS.map(k=>[p[k],p['_'+k+'Blank']]),[[null,true],[1500,false],[null,true],[null,true],[null,true]]);
});
test('números de Excel: no queda ruido de las fórmulas y un negativo contable se frena',async()=>{
  iguales(await leer(0.1+0.2),0.3);iguales(await leer([1234.5678,'#,##0.00']),1234.5678);
  const p=await leer([-1500,'#,##0;(#,##0)']);assert.equal(p._errores.length,5);assert.match(p._errores[0],/no puede ser negativo/);
});
test('una fecha en una columna de números no se importa y se explica',async()=>{
  for(const z of ['dd/mm/yyyy','d-mmm','m/d/yy'])for(const tipo of ['xlsx','biff8']){const p=await leer([46145,z],tipo);assert.equal(p._errores.length,5);for(const e of p._errores)assert.match(e,/celda [C-G]2\): la celda tiene una fecha/);}
});
test('texto y CSV se interpretan igual que antes',async()=>{
  const casos=[['1.500',1500],['1500',1500],['1.500,50',1500.5],['$ 1.500',1500],['1,25',1.25],['0,250',0.25],['1.250',1250],['900.5',900.5]];
  for(const [t,v] of casos){
    iguales(await leer([t,'@']),v,'texto '+t);const fila=sep=>TN.join(sep)+'\r\n'+['Queso',S,t,t,t,t,t].join(sep)+'\r\n';
    iguales((await app().abrir('a.csv',fila(';')))[0],v,'csv '+t);
    // Muchos sistemas exportan texto o HTML con extensión .xls: no hay números guardados, vale lo que está escrito.
    iguales((await app().abrir('a.xls',Buffer.from(fila('\t'),'latin1')))[0],v,'texto .xls '+t);
    const html='<html><table>'+[TN,['Queso','0'+S,t,t,t,t,t]].map(f=>'<tr>'+f.map(x=>`<td>${x}</td>`).join('')+'</tr>').join('')+'</table></html>',[p]=await app().abrir('a.xls',Buffer.from(html));
    iguales(p,v,'html .xls '+t);assert.equal(p.ean,'0'+S);
  }
});
test('al reasignar columnas, cada campo usa el número de la columna elegida',async()=>{
  const a=app();let [p]=await a.abrir('a.xlsx',libro([['Nombre','Código de barras','Precio de venta','Lista 2','Depósito'],['Queso',N,[1500,'#,##0'],[1800,'#,##0'],[1.25,'0.000']]]));
  assert.equal(p.precio,1500);[p]=a.mapear('precio',3);assert.equal(p.precio,1800);[p]=a.mapear('costo',2);assert.deepEqual([p.precio,p.costo],[1800,1500]);
  for(const k of ['stock','stockMin','stockDeseado']){[p]=a.mapear(k,4);assert.equal(p[k],1.25,k);}assert.equal(p.ean,S);
});

// REV116 r3: errores de Excel y porcentajes en columnas de números.
const ERRORES={0x00:'#NULL!',0x07:'#DIV/0!',0x0F:'#VALUE!',0x17:'#REF!',0x1D:'#NAME?',0x24:'#NUM!',0x2A:'#N/A'};
const conCeldas=(filas,cambios,bookType='xlsx',origen='A1')=>{const ws=XLSX.utils.aoa_to_sheet(filas,{origin:origen});Object.assign(ws,cambios);const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Hoja1');return XLSX.write(wb,{type:'buffer',bookType});};
test('cada error de Excel frena su fila, dice la celda y deja pasar las demás',async()=>{
  for(const tipo of ['xlsx','biff8'])for(const [v,nombre] of Object.entries(ERRORES)){
    const r=await app().abrir('a.'+(tipo==='biff8'?'xls':'xlsx'),conCeldas([TN,['Queso','1',100,1500,2,1,3],['Pan','2',100,1500,2,1,3],['Vacio','3','',1500,0,'','']],{E2:{t:'e',v:Number(v)}},tipo));
    assert.deepEqual([...r[0]._errores],[`Stock (celda E2): la celda tiene un error de Excel (${nombre}). Corregí la fórmula o escribí el número`]);assert.equal(r[0].stock,null);assert.equal(r[0]._stockBlank,false);
    assert.deepEqual([...r].slice(1).map(p=>p._errores.length),[0,0]);assert.deepEqual([r[2].costo,r[2]._costoBlank,r[2].stock,r[2]._stockBlank],[null,true,0,false]);
  }
});
test('un porcentaje se frena con cualquier formato y también escrito como texto o en CSV',async()=>{
  for(const z of ['0%','0.00%','0.0\\ %','#,##0"%"'])for(const v of [0.25,0,1500])assert.match((await leer([v,z]))._errores.join(),/Precio de costo \(celda C2\): la celda tiene un porcentaje.*Escribí el importe.*Stock \(celda E2\).*Escribí la cantidad/);
  for(const t of ['25%','25 %','% 25']){assert.equal((await leer([t,'@']))._errores.length,5);assert.match((await app().abrir('a.csv',`Nombre;Precio de venta\r\nQueso;${t}\r\n`))[0]._errores[0],/^Precio de venta \(celda B2\): la celda tiene un porcentaje/);}
});
test('un error de Excel escrito en un CSV no se importa como cero',async()=>{
  for(const t of ['#¡DIV/0!','#DIV/0!','#N/A','#N/D','#¡VALOR!','#¡REF!','#REF!'])assert.match((await app().abrir('a.csv',`Nombre;Precio de venta\r\nQueso;${t}\r\n`))[0]._errores.join(),/error de Excel/,t);
  for(const [t,v] of [['$ 1.500',1500],['# 12',12],['0',0]])assert.equal((await app().abrir('a.csv',`Nombre;Precio de venta\r\nQueso;${t}\r\n`))[0].precio,v,t);
});
test('la fila y la celda indicadas son las de la planilla, aunque haya filas vacías o no empiece en A1',async()=>{
  const filas=[['Nombre','Precio de venta'],['Queso',1500],[],['Pan',1],[],[],['Té',900]],e={t:'e',v:0x17};
  let r=await app().abrir('a.xlsx',conCeldas(filas,{B4:e}));assert.deepEqual([...r].map(p=>p._fila),[2,4,7]);assert.match(r[1]._errores[0],/celda B4/);assert.equal(r[2].precio,900);
  r=await app().abrir('a.xlsx',conCeldas(filas,{D6:e},'xlsx','C3'));assert.deepEqual([...r].map(p=>p._fila),[4,6,9]);assert.match(r[1]._errores[0],/celda D6/);assert.deepEqual([r[0].precio,r[2].precio],[1500,900]);
  r=await app().abrir('a.csv','Nombre;Precio de venta\r\nQueso;1500\r\n\r\nPan;x\r\n');assert.deepEqual([...r].map(p=>p._fila),[2,4]);assert.match(r[1]._errores[0],/celda B4\): número inválido/);
  // Una fila que solo tiene errores no corre las siguientes.
  r=await app().abrir('a.xlsx',conCeldas([['Nombre','Precio de venta'],[],['Pan',700]],{B2:e}));assert.equal(r.length,1);assert.deepEqual([r[0]._fila,r[0].nombre,r[0].precio],[3,'Pan',700]);
});
test('una fila con un número inválido no pide decisiones ni traba la importación',async()=>{
  const a=app([{id:'q',nombre:'Queso',ean:'99'}]),r=await a.abrir('a.xlsx',conCeldas([TN,['Queso','1',100,1500,2,1,3],['Pan','2',100,1500,2,1,3]],{E2:{t:'e',v:0x2A}}));
  assert.equal(r[0]._requiereDecision,false);assert.equal(r[0]._errores.length,1);assert.equal(r[1]._errores.length,0);
  const b=app([{id:'q',nombre:'Queso',ean:'99'}]),s=await b.abrir('a.xlsx',conCeldas([TN,['Queso','1',100,1500,2,1,3]],{}));assert.equal(s[0]._requiereDecision,true,'una fila sana sí la pide');
});
// REV116 r4: aviso cuando el costo que queda guardado es 100 veces el precio de venta o más. No frena ni corrige.
const TC=['Nombre','Código de barras','Precio de costo','Precio de venta','Stock'],avisados=r=>[...r].filter(p=>p._costoAlto).map(p=>p._fila);
const csvCostos=filas=>[TC,...filas].map(f=>f.join(';')).join('\r\n')+'\r\n';
test('aviso de costo: límites de 99,99, 100 y 101 veces, sin errores de redondeo',async()=>{
  for(const [costo,precio,avisa] of [[9999,100,false],[10000,100,true],[10100,100,true],[99.99,1,false],[110,1.1,true],[109.99,1.1,false],[6.9,0.069,true],[912375,1500,true],[900,1500,false]]){
    const [p]=await app().abrir('a.xlsx',libro([TC,['Queso','1',costo,precio,1]]));assert.equal(!!p._costoAlto,avisa,costo+' / '+precio);
    assert.deepEqual([p.costo,p.precio,p._errores.length],[costo,precio,0],'no cambia importes ni frena la fila');
  }
  // Sin el redondeo, estas divisiones exactas dan 99,99999999999999 y no avisarían.
  const a=app();for(let c=1;c<=20000;c++)assert.ok(a.ver(`vecesCosto(${c},${c/100})`)>=100,String(c));
});
test('aviso de costo: precio cero, campos vacíos y filas que no se importan no avisan',async()=>{
  for(const fila of [['Queso','1',912375,0,1],['Queso','1','',1500,1],['Queso','1',0,1500,1],['Queso','1',912375,'',1],['Queso','1',912375,1500,-1],['','1',912375,1500,1]])assert.deepEqual(avisados(await app().abrir('a.xlsx',libro([TC,fila]))),[],JSON.stringify(fila));
});
test('aviso de costo: funciona en XLSX, XLS, CSV, TSV y texto o HTML con extensión .xls',async()=>{
  const filas=[['Queso','1','912.375','1.500','1'],['Pan','2','912,375','1.500','1']],tsv=[TC,...filas].map(f=>f.join('\t')).join('\r\n');
  const html='<html><table>'+[TC,...filas].map(f=>'<tr>'+f.map(x=>`<td>${x}</td>`).join('')+'</tr>').join('')+'</table></html>';
  for(const [n,d] of [['a.csv',csvCostos(filas)],['a.tsv',tsv],['a.xls',Buffer.from(tsv,'latin1')],['a.xls',Buffer.from(html)],['a.xlsx',libro([TC,...filas])],['a.xls',libro([TC,...filas],'biff8')],['a.xlsx',libro([TC,['Queso','1',912375,1500,1],['Pan','2',912.375,1500,1]])]]){
    const r=await app().abrir(n,d);assert.deepEqual(avisados(r),[2],n);assert.deepEqual([r[0]._costoAlto.costo,r[0]._costoAlto.precio,Math.floor(r[0]._costoAlto.veces)],[912375,1500,608]);
  }
});
test('aviso de costo: en una actualización se comparan los valores que van a quedar, también los que se conservan',async()=>{
  const prueba=async(guardado,fila)=>{const r=await app([{id:'q',nombre:'Queso',ean:'1',...guardado}]).abrir('a.xlsx',libro([TC,['Queso','1',...fila]]));assert.equal(r[0]._existente.id,'q');return r[0]._costoAlto;};
  assert.equal(await prueba({costo:912375,precio:1500},[900,1500,1]),null,'la planilla corrige el costo');
  assert.equal(await prueba({costo:900,precio:15},['',1500,1]),null);
  assert.ok(await prueba({costo:900,precio:1500},[912375,'',1]),'costo nuevo contra el precio guardado');
  const a=await prueba({costo:150000,precio:150000},['',1500,1]);assert.deepEqual([a.costo,a.precio,a.veces],[150000,1500,100],'precio nuevo contra el costo guardado');
  assert.ok(await prueba({costo:912375,precio:1500},['','',5]),'ya estaba mal y la planilla solo trae stock');
  assert.equal(await prueba({costo:912375,precio:1500},['',0,5]),null,'precio cero escrito');
  // Los valores guardados pueden venir como texto o faltar en datos viejos.
  assert.ok(await prueba({costo:'912375',precio:'1500'},['','',5]));assert.equal(await prueba({},['','',5]),null);
});
test('aviso de costo: si dos filas actualizan el mismo producto vale el resultado final',async()=>{
  const p=()=>[{id:'q',nombre:'Queso',ean:'1',costo:900,precio:1500}],leerDos=async(a,b)=>avisados(await app(p()).abrir('a.xlsx',libro([TC,['Queso barra','1',...a],['Queso','',...b]])));
  assert.deepEqual(await leerDos([912375,'',1],[900,'',1]),[],'la segunda fila lo deja bien');
  assert.deepEqual(await leerDos([912375,'',1],['',1500,1]),[3],'queda mal y se avisa una sola vez');
});
test('aviso de costo: se recalcula al reasignar columnas y al elegir qué producto actualizar',async()=>{
  const a=app();let r=await a.abrir('a.xlsx',libro([['Nombre','Código de barras','Precio de costo','Precio de venta','Costo unitario'],['Queso','1',912375,1500,900]]));
  assert.deepEqual(avisados(r),[2]);assert.deepEqual(avisados(a.mapear('costo',4)),[]);assert.deepEqual(avisados(a.mapear('costo',2)),[2]);assert.deepEqual(avisados(a.mapear('rubro',3)),[],'sin columna de precio la fila nueva no se importa');
  const b=app([{id:'q',nombre:'Queso',ean:'9',costo:912375,precio:1500}]);r=await b.abrir('a.xlsx',libro([TC,['Queso','1','',1500,1]]));assert.deepEqual(avisados(r),[],'falta decidir');
  assert.deepEqual(avisados(b.ver("impResoluciones[2]='actualizar:q';analizarImportacion()")),[2]);assert.deepEqual(avisados(b.ver("impResoluciones[2]='nuevo';analizarImportacion()")),[]);
});