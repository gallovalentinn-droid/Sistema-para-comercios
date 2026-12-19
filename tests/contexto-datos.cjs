'use strict';
// REV124: las funciones de sincronización dependen del control de contexto (f3Guardia).
// Las pruebas que cargan fragmentos de la app reciben el bloque real, no una imitación.
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../beta/index.html'),'utf8');
const a=html.indexOf('/* CONTEXTO DE DATOS (REV124)'),b=html.indexOf('/* FIN CONTEXTO DE DATOS */',a);
if(a<0||b<a)throw new Error('Falta el bloque de contexto de datos');
const bloque=html.slice(a,b),crear=vm.createContext;
vm.createContext=(c,...resto)=>{const r=crear(c,...resto);vm.runInContext(bloque,r);return r;};
vm.runInNewContext=(codigo,c={},...resto)=>vm.runInContext(codigo,vm.isContext(c)?c:vm.createContext(c),...resto);
module.exports={bloque};