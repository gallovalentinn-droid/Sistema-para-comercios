'use strict';
// GitHub Pages publica todo el repositorio: una copia vieja de la app en cualquier carpeta queda abierta
// al público y conectada a producción. La única app ejecutable del sitio debe ser beta/index.html.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
// Carpetas locales que no se versionan ni se publican.
const OMITIR=new Set(['.git','node_modules','.superpowers','.worktrees']);
const htmls=(dir,r=[])=>{for(const e of fs.readdirSync(dir,{withFileTypes:true})){
 if(e.isDirectory()){if(!OMITIR.has(e.name))htmls(path.join(dir,e.name),r);}
 else if(/\.(x?html?|svg)$/i.test(e.name))r.push(path.join(dir,e.name));}return r;};

test('beta/index.html es la única página del sitio que contiene la app o el proyecto de producción',()=>{
 const apps=htmls(root).filter(f=>/MICOMERCIO_BUILD|https:\/\/[a-z]{20}\.supabase\.co/.test(fs.readFileSync(f,'utf8'))).map(f=>path.relative(root,f).split(path.sep).join('/'));
 assert.deepEqual(apps,['beta/index.html']);
});

test('el cliente REV83 congelado se conserva íntegro, comprimido y sin extensión de página',()=>{
 const cliente=zlib.gunzipSync(fs.readFileSync(path.join(__dirname,'browser-fixture/legacy-rev83.fixture.gz')));
 assert.equal(crypto.createHash('sha256').update(cliente).digest('hex'),'16432e21bf045dfd3211a830d63e503e4c22f937ba11a9c4c828ffff020647b2');
});
