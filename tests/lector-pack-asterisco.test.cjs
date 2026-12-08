const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const base=require('node:path').resolve(__dirname,'..');
test('asterisco seguido de unidades explicitas identifica el bulto en servidor y revisión',async()=>{const m=await import('file:///'+base+'/supabase/functions/_shared/f6-invoice-review.mjs');const h=fs.readFileSync(base+'/beta/index.html','utf8'),c=vm.createContext({console,setTimeout,clearTimeout});vm.runInContext(h.slice(h.indexOf('/* REV70_EMPAREJADOR_START */'),h.indexOf('/* REV70_MEMORIA_END */')),c);for(const [text,n] of [['ZEUS CERVEZA 100*6UN',6],['FERNANDO COLA PL*6UN',6],['MANAOS COLA PACK*6UN',6],['TOMATE LAHUETA *12UN',12],['VILLA MANAOS AGU*6UN',6],['BOTELLAS ×6 UNI',6]]){assert.equal(m.invoicePackEvidence(text).count,n,text+' servidor');assert.equal(c.rev86PackTexto(text).count,n,text+' revisión');}for(const text of ['DR.LEMON X47*473ML','BEBIDA *473ML','GALLETITA *250G','MARLBORO BOX 20']){assert.equal(m.invoicePackEvidence(text).count,null,text);assert.equal(c.rev86PackTexto(text).count,null,text);}});
test('la presentación de una bebida conserva caja pegada, medida por cantidad y lata por unidades',async()=>{
 const {invoicePackEvidence}=await import('../supabase/functions/_shared/f6-invoice-review.mjs');
 const html=fs.readFileSync(base+'/beta/index.html','utf8');
 const context=vm.createContext({});
 vm.runInContext(html.slice(html.indexOf('/* REV70_EMPAREJADOR_START */'),html.indexOf('/* REV70_MEMORIA_END */')),context);
 for(const [description,count] of [['VINO TINTO 750ML CAJA6U',6],['CERVEZA LATA 473ML*24',24],['CERVEZA LATA 24U PRECIO EFECTIVO',24],['CIGARRILLOS BOX 20U',null],['BEBIDA 473ML*24CUOTAS',null]]){
  assert.equal(invoicePackEvidence(description).count,count,description+' servidor');
  assert.equal(context.rev86PackTexto(description).count,count,description+' revisión');
 }
});

test('X1 sin unidad no contradice un bulto explícito de varias unidades',async()=>{
 const {invoicePackEvidence}=await import('../supabase/functions/_shared/f6-invoice-review.mjs');
 const html=fs.readFileSync(base+'/beta/index.html','utf8');
 const context=vm.createContext({});
 vm.runInContext(html.slice(html.indexOf('/* REV70_EMPAREJADOR_START */'),html.indexOf('/* REV70_MEMORIA_END */')),context);
 const word='REFRESCO X1 CLÁSICO X 473CC X 6U';
 assert.equal(invoicePackEvidence(word).count,6);
 assert.equal(context.rev86PackTexto(word).count,6);
 assert.equal(invoicePackEvidence('REFRESCO X1').count,1);
 assert.equal(invoicePackEvidence('REFRESCO X1U X6U').ambiguous,true);
 assert.equal(context.rev86PackTexto('REFRESCO X1U X6U').ambiguous,true);
});
