const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const base=require('node:path').resolve(__dirname,'..');
const h=fs.readFileSync(base+'/beta/index.html','utf8'),c=vm.createContext({console,setTimeout,clearTimeout,localStorage:{getItem:()=>null},numFactura:Number,detectarBulto:()=>1});vm.runInContext(h.slice(h.indexOf('/* REV70_EMPAREJADOR_START */'),h.indexOf('/* REV70_MEMORIA_END */')),c);
const p={id:'p1',nombre:'Vino blanco 750ml',unidad:'unidad'},doc={proveedor:'Proveedor',items:[{producto:'VINO BLANCO',cantidad:1,precioUnit:600,unidadesPorBulto:1,subtotal:600,revisionImporte:{status:'ok'}}]},mem=c.rev70MemoriaVacia();
c.rev70Recordar(mem,{proveedor:doc.proveedor,texto:'VINO BLANCO',ref:p.id,upb:6,modoStock:'manual',packDetectado:null});
let r=c.rev70PrepararFilas(doc,[p],mem)[0];c.rev86PrepararPresentacion(r,p);assert.equal(c.rev84EstadoRevision(r).pending,false,'Texto exacto recuerda seis botellas confirmadas');assert.equal(c.rev84CostoFila(r).unidades,6);
const other=c.rev70PrepararFilas({...doc,proveedor:'Otro'},[p],mem)[0];assert.equal(other.porBulto,1,'Otro proveedor no hereda el bulto');
const changed=c.rev70PrepararFilas({...doc,items:[{...doc.items[0],unidadesPorBulto:12}]},[p],mem)[0];assert.equal(c.rev84EstadoRevision(changed).stock,true,'Evidencia contradictoria vuelve a preguntar');
console.log('Memoria de bulto confirmado: tres controles correctos');
