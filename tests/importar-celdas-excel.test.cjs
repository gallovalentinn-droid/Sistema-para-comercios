const fs0=require('node:fs'),path0=require('node:path');
const src=fs0.readFileSync('tests/importar-codigos-excel.test.cjs','utf8').split("test('")[0];
if(!src.includes('function app('))throw Error('Revisar el arnés');
new Function('require','__dirname',src+`
for(const bookType of ['xlsx','biff8'])for(const [campo,col] of [['costo','B'],['precio','C'],['stock','D'],['stockMin','E'],['stockDeseado','F']])for(const [nombre,cell] of [['porcentaje',{t:'n',v:0.25,z:'0%'}],['error',{t:'e',v:42}],['control',{t:'n',v:0.25,z:'0.00'}]]){
test([bookType,campo,nombre].join(' '),async()=>{
const ws=XLSX.utils.aoa_to_sheet([['Nombre','Precio de costo','Precio de venta','Stock','Stock mínimo','Stock deseado'],['Queso',100,1500,2,1,3]]);
ws[col+'2']=cell;
const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Test');
const buf=XLSX.write(wb,{bookType,type:'buffer'}),x=XLSX.read(buf,{type:'array',cellNF:true}).Sheets.Test[col+'2'];
assert.equal(x.t,cell.t);
if(nombre==='porcentaje')assert.equal(x.w,'25%');
const [p]=await app().abrir(bookType==='xlsx'?'a.xlsx':'a.xls',buf);
if(nombre==='control'){assert.equal(p[campo],0.25);assert.equal(p._errores.length,0)}
else assert.ok(p._errores.length>0,'Se esperaba rechazar la fila. Valor leído '+p[campo]);
});
}`)(require,path0.resolve('tests'));
