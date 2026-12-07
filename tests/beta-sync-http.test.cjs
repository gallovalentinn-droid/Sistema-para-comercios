const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'../beta/index.html'),'utf8').replace(/\r\n/g,'\n');
const vendor=fs.readFileSync(path.join(__dirname,'../beta/vendor/supabase-js-2.112.3.min.js'),'utf8');
const source=name=>{const m=new RegExp(`^(?:async )?function ${name}\\(`,'m').exec(html);assert(m,name);return html.slice(m.index,html.indexOf('\n}',m.index)+2);};
async function client(status,body,contentType='text/plain'){
 const c={window:{},self:{},console,Headers,Request,Response,URL,URLSearchParams,AbortController,setTimeout,clearTimeout,TextEncoder,TextDecoder,Promise,WebSocket:class{},
 fetch:async()=>{if(status===0)throw new TypeError('Failed to fetch');return new Response(body,{status,headers:{'content-type':contentType}});},f61VigilarRespuesta:async x=>x};
 vm.createContext(c);vm.runInContext(vendor,c);
 const a=html.indexOf('let f6ArranqueActivo='),b=html.indexOf('const sb =',a);assert(a>=0&&b>a);
 vm.runInContext(html.slice(a,b)+'\nf6ArranqueActivo=false;\n'+source('f3SyncEsTransitorio'),c);
 const sdk=c.supabase.createClient('https://example.supabase.co','fake-public-key',{global:{fetch:c.f6FetchArranque},db:{retry:false},auth:{persistSession:false,autoRefreshToken:false}});
 return {c,sdk};
}
for(const [name,status,body,kind] of [
 ['fetch rechazado',0,null,'text/plain'],['503 vacío',503,'','text/plain'],['520 texto',520,'error code: 520','text/plain'],['520 html',520,'<!doctype html><title>520 error</title>','text/html'],['522 texto',522,'error code: 522','text/plain'],['544 vacío',544,'','text/plain'],
 ['503 PostgREST',503,JSON.stringify({code:'PGRST002',message:'Could not query the database for the schema cache. Retrying.'}),'application/json']
])test('H1 cliente real + fetch de app: '+name,async()=>{
 const {c,sdk}=await client(status,body,kind);const r=await sdk.rpc('registrar_venta_v4',{p_operation_id:'same-id'});
 assert.equal(r.status,status);assert(r.error);assert.equal(c.f3SyncEsTransitorio(r.error),true,JSON.stringify(r.error));
 assert.equal(c.f3SyncEsTransitorio(new Error('F5_PROJECTION:'+r.error.message)),true);
});
test('normalizar 5xx conserva un rechazo de negocio y no lo vuelve transitorio',async()=>{
 const original={code:'P0001',message:'F5_SEGMENT_ALREADY_CLOSED',details:'business rule',hint:''};
 const {c,sdk}=await client(500,JSON.stringify(original),'application/json');const r=await sdk.rpc('cerrar_sesion_caja_v4',{});
 assert.equal(r.error.code,original.code);assert.equal(r.error.message,original.message);assert.equal(c.f3SyncEsTransitorio(r.error),false);
});
test('un 403 de permisos conserva su mensaje sin marca de caída',async()=>{
 const {c,sdk}=await client(403,JSON.stringify({code:'42501',message:'permission denied'}),'application/json');const r=await sdk.rpc('registrar_venta_v4',{});
 assert.equal(r.error.code,'42501');assert.equal(r.error.message,'permission denied');assert.equal(c.f3SyncEsTransitorio(r.error),false);
});

test('una respuesta exitosa mantiene datos y no recibe marcas de error',async()=>{
 const {sdk}=await client(200,JSON.stringify({id:'saved',ok:true}),'application/json');const r=await sdk.rpc('registrar_venta_v4',{});
 assert.equal(r.error,null);assert.deepEqual(JSON.parse(JSON.stringify(r.data)),{id:'saved',ok:true});
});

for(const [code,retry,global] of [['XX000',false,false],['54001',false,false],['57014',true,false],['40001',true,false],['40P01',true,false],['55P03',true,false],['53300',true,true],['08006',true,true],['57P01',true,true]])test('H4 SDK: conservar alcance del error '+code+' incluso en el Error de texto del pull',async()=>{
 const {c,sdk}=await client(500,JSON.stringify({code,message:'timeout de prueba'}),'application/json');const r=await sdk.rpc('registrar_venta_v4',{});
 const lossy=new Error('F5_PROJECTION:'+r.error.message);
 for(const e of [r.error,lossy]){assert.equal(c.f3SyncEsTransitorio(e),retry,JSON.stringify(e));assert.equal(c.f3SyncEsTransitorio(e,{soloCaida:true}),global,JSON.stringify(e));}
});
