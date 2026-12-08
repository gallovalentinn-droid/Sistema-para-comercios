const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../beta/index.html'),'utf8');
const source=html.slice(html.indexOf('function f83RegionFactura('),html.indexOf('async function f83SectoresFactura('));
const ctx=vm.createContext({});vm.runInContext(source,ctx);
function image(){const width=450,height=800,data=new Uint8ClampedArray(width*height*4).fill(255);return {width,height,data};}
function paint(im,y,start,end){for(let x=start;x<end;x++){const i=(y*im.width+x)*4;im.data[i]=im.data[i+1]=im.data[i+2]=20;}}
test('hoja vacía conserva el encuadre completo',()=>{assert.deepEqual(JSON.parse(JSON.stringify(ctx.f83RegionFactura(image()))),{y:0,height:800});});
test('tinta continua identifica el documento y descarta objetos aislados del fondo',()=>{const im=image();for(let y=100;y<650;y++)paint(im,y,80,140);for(let y=0;y<12;y++)paint(im,y,20,150);paint(im,790,20,300);const r=ctx.f83RegionFactura(im);assert.ok(r.y<=100&&r.y>=70);assert.ok(r.y+r.height>=650&&r.y+r.height<700);});
test('marcas aisladas no recortan una página sin un bloque de texto suficiente',()=>{const im=image();for(const y of [10,100,300,500,700])paint(im,y,50,350);assert.deepEqual(JSON.parse(JSON.stringify(ctx.f83RegionFactura(im))),{y:0,height:800});});
test('las fotos panorámicas con texto hacia un lado tienen sectores orientados sin girar la foto original',()=>{
 const create=(w,h,lo,hi)=>{
  const data=new Uint8ClampedArray(w*h*4).fill(255);
  for(let y=20;y<h-20;y++)if(y%8<3)for(let x=lo;x<hi;x++){
   const i=(y*w+x)*4;
   data[i]=data[i+1]=data[i+2]=40;
  }
  return {width:w,height:h,data};
 };
 assert.equal(ctx.f83GiroSectoresFactura(create(450,202,260,400)),-1);
 assert.equal(ctx.f83GiroSectoresFactura(create(450,202,50,175)),1);
 assert.equal(ctx.f83GiroSectoresFactura(create(450,202,100,350)),0);
 assert.equal(ctx.f83GiroSectoresFactura(create(300,202,200,270)),0);
});
