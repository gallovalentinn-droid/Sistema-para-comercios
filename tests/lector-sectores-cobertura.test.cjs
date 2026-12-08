const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const root=require('node:path').resolve(__dirname,'..');
async function sectors(region){
 const html=fs.readFileSync(root+'/beta/index.html','utf8'),a=html.indexOf('function f83RegionFactura('),b=html.indexOf('// REV83_SECTORES_FIN',a),draws=[];
 class Image{constructor(){this.naturalWidth=1000;this.naturalHeight=2000;}async decode(){}}
 const context={Image,console,document:{createElement(){return {getContext(){return {drawImage(...args){if(args.length===9)draws.push(args.slice(1,5));},getImageData(){return {};}};},toDataURL(){return 'data:image/jpeg;base64,AAAA';}};}}};
 vm.runInNewContext(html.slice(a,b),context);context.f83RegionFactura=()=>region;
 const parts=await context.f83SectoresFactura('AAAA','image/png');return {parts,draws};
}
test('los sectores ampliados incluyen el principio de una tabla compacta, sin omitir sus primeras filas',async()=>{
 const {draws,parts}=await sectors({y:100,height:300}),start=100/.45,end=400/.45;
 assert.equal(parts.length,3);assert.ok(draws[0][1]<=start,`primera ampliacion empieza en ${draws[0][1]}, tabla desde ${start}`);
 let covered=start;for(const [,y,,h]of draws){assert.ok(y<=covered+1,'ninguna franja queda sin ampliar');covered=Math.max(covered,y+h);}assert.ok(covered>=end);
});
test('los tres sectores de hoja completa mantienen cobertura hasta el final y dimensiones acotadas',async()=>{
 const {draws,parts}=await sectors({y:0,height:900});assert.equal(parts.length,3);let covered=0;
 for(const [x,y,w,h]of draws){assert.equal(x,0);assert.equal(w,1000);assert.ok(y<=covered+1);assert.ok(h>0&&y+h<=2000);covered=Math.max(covered,y+h);}assert.equal(covered,2000);
});
