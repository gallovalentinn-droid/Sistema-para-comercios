const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const base=require('node:path').resolve(__dirname,'..');
const h=fs.readFileSync(base+'/beta/index.html','utf8'),c=vm.createContext({console,setTimeout,clearTimeout});vm.runInContext(h.slice(h.indexOf('/* REV70_EMPAREJADOR_START */'),h.indexOf('/* REV70_MEMORIA_END */')),c);
const catalog=[{id:'p1',nombre:'Agua Villa Manaos 2 L'},{id:'p2',nombre:'Agua villamanaos 1L'}];
test('capacidad ausente no elige entre botellas de distinta medida',()=>{const r=c.rev70EmparejarTexto('VILLA MANAOS AGU*6UN',c.rev70Indice(catalog),'');assert.notEqual(r.estado,'seguro');assert.ok(r.candidatos.some(x=>x.producto.nombre==='Agua Villa Manaos 2 L'));});
test('capacidad impresa sí permite elegir la botella correcta',()=>{const r=c.rev70EmparejarTexto('AGUA VILLA MANAOS 2 L',c.rev70Indice(catalog),'');assert.equal(r.estado,'seguro');assert.equal(r.producto.nombre,'Agua Villa Manaos 2 L');});
