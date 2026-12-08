// Interpretación determinística de las cifras impresas. La IA copia cada cifra tal cual (cantidadTexto, precioUnitTexto,
// subtotalTexto, totalTexto) y además entrega su propia interpretación numérica. Este módulo decide con evidencia del
// comprobante qué separador es decimal en cada columna; si no hay evidencia suficiente, la cifra queda para revisar.
//   - Convención «coma»: punto de miles y coma decimal (8.844,43).
//   - Convención «punto»: coma de miles y punto decimal (58662.136; 1,234.50).
// Una cifra como «2.000» vale 2000 o 2 según la convención: sola no decide nada.

const CONVENCIONES = Object.freeze({coma:{decimal:',',miles:'.'},punto:{decimal:'.',miles:','}});

function limpiar(texto) {
  let s = String(texto).normalize('NFKC').trim();
  let negativo = false;
  if (/^\(.*\)$/.test(s)) { negativo = true; s = s.slice(1,-1).trim(); }
  // Símbolos de moneda y espacios no cambian el valor; cualquier otro carácter vuelve ilegible la cifra.
  s = s.replace(/^(?:ars|\$|€|u\$s|usd)\s*/i,'').replace(/\s*(?:ars|\$|€)$/i,'').trim();
  if (/^[-−–]/.test(s)) { negativo = !negativo; s = s.slice(1).trim(); }
  else if (/[-−–]$/.test(s)) { negativo = !negativo; s = s.slice(0,-1).trim(); }
  s = s.replace(/[\s  ]/g,'');
  return {s,negativo};
}

function leerCon(s, {decimal,miles}) {
  const partes = s.split(decimal);
  if (partes.length > 2) return null;
  const [entero,fraccion] = partes;
  if (fraccion !== undefined && !/^\d{1,6}$/.test(fraccion)) return null;
  const agrupado = new RegExp(`^\\d{1,3}(?:\\${miles}\\d{3})+$`);
  if (!/^\d+$/.test(entero) && !agrupado.test(entero)) return null;
  const valor = Number(entero.split(miles).join('') + (fraccion !== undefined ? '.' + fraccion : ''));
  return Number.isFinite(valor) ? valor : null;
}

// Devuelve las lecturas válidas de una cifra impresa: {coma, punto} con null donde la gramática no la admite.
export function interpretarCifra(texto) {
  if (texto === null || texto === undefined) return {estado:'ausente'};
  if (typeof texto !== 'string' || texto.length > 40) return {estado:'ilegible'};
  const {s,negativo} = limpiar(texto);
  if (!s) return {estado:'ausente'};
  if (!/^[0-9.,]+$/.test(s) || !/\d/.test(s)) return {estado:'ilegible'};
  const signo = v => v === null ? null : (negativo && v !== 0 ? -v : v);
  const coma = signo(leerCon(s,CONVENCIONES.coma)), punto = signo(leerCon(s,CONVENCIONES.punto));
  if (coma === null && punto === null) return {estado:'ilegible'};
  return {estado:'leida',coma,punto};
}

const distinto = (a,b) => Math.abs(a-b) > 1e-9;
function exclusiva(c) {
  if (c.estado !== 'leida') return null;
  if (c.coma !== null && c.punto === null) return 'coma';
  if (c.punto !== null && c.coma === null) return 'punto';
  return null;
}
const valorCon = (c,conv) => c.coma === null ? c.punto : c.punto === null ? c.coma : c[conv];
const ambigua = c => c.estado === 'leida' && c.coma !== null && c.punto !== null && distinto(c.coma,c.punto);

function cuadra({cantidad,precioUnit,descuento,impuestoFila,subtotal}) {
  if (![cantidad,precioUnit,subtotal].every(Number.isFinite)) return false;
  const esperado = cantidad*precioUnit - (descuento||0) + (impuestoFila||0);
  const tolerancia = Math.max(.02,Math.abs(cantidad)*.005+.005);
  return Math.abs(esperado-subtotal) <= tolerancia + 1e-7;
}

export const CAMPOS_FILA = Object.freeze(['cantidad','precioUnit','subtotal']);

// filas: [{cantidad, precioUnit, subtotal, descuento, impuestoFila, cantidadTexto, precioUnitTexto, subtotalTexto}]
// con los números que propuso la IA. Devuelve por fila los valores a usar y la evidencia de cada campo.
export function normalizarCifrasFilas(filas) {
  const lecturas = filas.map(f => Object.fromEntries(CAMPOS_FILA.map(campo => {
    const texto = f[campo+'Texto'];
    return [campo, texto === undefined ? {estado:'sin-texto'} : interpretarCifra(texto)];
  })));
  // 1. Evidencia de formato por columna: cifras que solo admiten una convención.
  const columna = {};
  for (const campo of CAMPOS_FILA) {
    const votos = new Set(lecturas.map(l => exclusiva(l[campo])).filter(Boolean));
    columna[campo] = votos.size === 1 ? {convencion:[...votos][0],origen:'formato'} : votos.size > 1 ? {mixta:true} : null;
  }
  // 2. Evidencia por cuentas, solo para columnas sin evidencia de formato: filas donde las dos lecturas difieren
  // y exactamente una hace cuadrar la fila. Si las filas que discriminan no coinciden entre sí, no se decide.
  const convencionDe = (campo,l) => exclusiva(l[campo]) || (columna[campo]?.convencion ?? null);
  for (const campo of CAMPOS_FILA) {
    if (columna[campo]) continue;
    const votos = new Set();
    filas.forEach((f,i) => {
      const l = lecturas[i];
      if (!ambigua(l[campo])) return;
      const otros = CAMPOS_FILA.filter(c => c !== campo);
      // Los otros campos deben estar determinados para que la cuenta sea evidencia de este campo.
      const fijos = {};
      for (const c of otros) {
        const x = l[c];
        if (x.estado === 'sin-texto' || x.estado === 'ausente') { fijos[c] = c === 'subtotal' ? f.subtotal : f[c]; continue; }
        if (x.estado !== 'leida') return;
        if (!ambigua(x)) { fijos[c] = x.coma ?? x.punto; continue; }
        const conv = convencionDe(c,l); if (!conv) return;
        fijos[c] = x[conv];
      }
      const ok = ['coma','punto'].filter(conv => cuadra({...fijos,[campo]:l[campo][conv],descuento:f.descuento,impuestoFila:f.impuestoFila}));
      if (ok.length === 1) votos.add(ok[0]);
    });
    if (votos.size === 1) columna[campo] = {convencion:[...votos][0],origen:'cuentas'};
    else if (votos.size > 1) columna[campo] = {mixta:true};
  }
  // 3. Valor de cada campo y su estado. La evidencia (texto impreso y número de la IA) se conserva siempre,
  // también cuando coinciden: estado «coincide», «corregida» (solo separadores/escala), «dudosa», «ambigua»,
  // «ilegible» o «ausente».
  return filas.map((f,i) => {
    const evidencia = {}, valores = {}, porConvencion = [];
    let dudosa = false;
    for (const campo of CAMPOS_FILA) {
      const l = lecturas[i][campo], propuesto = f[campo];
      if (l.estado === 'sin-texto') { valores[campo] = propuesto; continue; }
      const base = {texto:String(f[campo+'Texto'] ?? '').slice(0,40),propuesto:numeroONull(propuesto)};
      if (l.estado === 'ausente') {
        // El subtotal puede faltar; una cantidad o precio sin cifra impresa se revisa.
        valores[campo] = campo === 'subtotal' ? null : propuesto;
        if (campo !== 'subtotal') { evidencia[campo] = {...base,estado:'ilegible'}; dudosa = true; }
        else evidencia[campo] = {...base,estado:'ausente'};
        continue;
      }
      if (l.estado === 'ilegible') { valores[campo] = propuesto; evidencia[campo] = {...base,estado:'ilegible'}; dudosa = true; continue; }
      const conv = ambigua(l) ? columna[campo]?.convencion : null;
      if (!ambigua(l) || conv) {
        // Cifra con una sola lectura, o ambigua en una columna con convención decidida: la cifra impresa decide.
        const v = conv ? l[conv] : (l.coma ?? l.punto);
        const otra = conv ? l[conv === 'coma' ? 'punto' : 'coma'] : null;
        valores[campo] = v;
        const e = estadoFrente(v,base.propuesto,otra);
        evidencia[campo] = {...base,estado:e,...(e === 'dudosa' ? {opciones:opcionesDudosa(v,base.propuesto)} : {})};
        if (e === 'dudosa') dudosa = true;
        if (conv && e === 'corregida') porConvencion.push(campo);
        continue;
      }
      // Sin evidencia: se propone la lectura de la IA si es una de las dos posibles, y se pide confirmación.
      const posible = base.propuesto !== null && (!distinto(base.propuesto,l.coma) || !distinto(base.propuesto,l.punto));
      valores[campo] = posible ? base.propuesto : l.coma;
      evidencia[campo] = {...base,estado:'ambigua',opciones:[l.coma,l.punto]};
      dudosa = true;
    }
    // Un único importe impreso no es una compra de cero: propuesta explícita, nunca aceptación automática.
    if(lecturas[i].cantidad.estado==='ausente'&&lecturas[i].precioUnit.estado==='ausente'
      &&f.cantidad===0&&f.precioUnit===0&&valores.subtotal>0&&!(f.descuento||f.impuestoFila)){
      valores.cantidad=1;valores.precioUnit=valores.subtotal;
      for(const campo of ['cantidad','precioUnit'])evidencia[campo]={...evidencia[campo],estado:'ilegible',inferencia:'importe-unico'};
      dudosa=true;
    }
    // Si la IA leyó una cifra ambigua con la otra convención, la de la columna (decidida con otras filas) solo
    // la corrige cuando la cuenta de ESTA fila cuadra con lo corregido y no con lo que leyó la IA. Si no hay
    // cuenta que discrimine (p. ej. 2 × 10 = 20 y 2000 × 10 = 20000), se pregunta: cambiaría la escala en silencio.
    if (porConvencion.length) {
      const extra = {descuento:f.descuento,impuestoFila:f.impuestoFila};
      const leidoPorIa = Object.fromEntries(CAMPOS_FILA.map(c => [c,porConvencion.includes(c) ? evidencia[c].propuesto : valores[c]]));
      if (!(cuadra({...valores,...extra}) && !cuadra({...leidoPorIa,...extra}))) {
        for (const c of porConvencion) evidencia[c] = {...evidencia[c],estado:'dudosa',opciones:[valores[c],evidencia[c].propuesto]};
        dudosa = true;
      }
    }
    return {valores,evidencia,dudosa};
  });
}

const numeroONull = v => typeof v === 'number' && Number.isFinite(v) ? v : null;
const opcionesDudosa = (v,propuesto) => propuesto === null ? [v] : [v,propuesto];
// Compara el valor impreso con el número de la IA. Solo una diferencia explicada por los separadores (la otra
// lectura de la misma cifra o un cambio de escala) se corrige sola; cualquier otra queda para decidir.
function estadoFrente(v, propuesto, otraLectura) {
  if (propuesto === null) return 'dudosa';
  if (!distinto(v,propuesto)) return 'coincide';
  if ((otraLectura !== null && !distinto(otraLectura,propuesto)) || escalaDistinta(v,propuesto)) return 'corregida';
  return 'dudosa';
}

// La IA leyó la misma cifra con el separador equivocado (p. ej. «58662.136» → 58662136): solo cambia la escala.
function escalaDistinta(v,propuesto) {
  return [1e3,1e6,1e-3,1e-6,100,0.01,10,0.1].some(k => !distinto(v*k,propuesto));
}

// Total impreso: sin columna que lo acompañe, decide su formato o, si es ambiguo, la suma de los subtotales.
// La evidencia del total (texto impreso y número de la IA) se conserva siempre.
export function normalizarTotal(texto, propuesto, sumaSubtotales) {
  if (texto === undefined) return {valor:propuesto};
  const base = {texto:String(texto ?? '').slice(0,40),propuesto:numeroONull(propuesto)};
  const l = interpretarCifra(texto);
  // Sin total impreso (p. ej. hoja 1/2) no hay nada que confirmar: queda en 0, como antes.
  if (l.estado === 'ausente') return {valor:0,evidencia:{...base,estado:'ausente'}};
  if (l.estado === 'ilegible') return {valor:propuesto,evidencia:{...base,estado:'ilegible'},dudoso:true};
  let v, otra = null;
  if (!ambigua(l)) v = l.coma ?? l.punto;
  else {
    // La suma esperada solo elige entre las dos lecturas de la misma cifra cuando una sola queda cerca (difieren
    // en un factor de mil o más). No reemplaza la cifra impresa ni acredita por sí sola el total.
    const posibles=Array.isArray(sumaSubtotales)?sumaSubtotales:[sumaSubtotales];
    const cerca = ['coma','punto'].filter(c => posibles.some(suma=>Number.isFinite(suma) && Math.abs(l[c]-suma) <= Math.max(1,Math.abs(suma)*.05)));
    if (cerca.length !== 1) {
      const posible = base.propuesto !== null && (!distinto(base.propuesto,l.coma) || !distinto(base.propuesto,l.punto));
      return {valor:posible ? base.propuesto : l.coma,evidencia:{...base,estado:'ambigua',opciones:[l.coma,l.punto]},dudoso:true};
    }
    v = l[cerca[0]]; otra = l[cerca[0] === 'coma' ? 'punto' : 'coma'];
  }
  const e = estadoFrente(v,base.propuesto,otra);
  return {valor:v,evidencia:{...base,estado:e,...(e === 'dudosa' ? {opciones:opcionesDudosa(v,base.propuesto)} : {})},...(e === 'dudosa' ? {dudoso:true} : {})};
}

// CUIT/CUIL: 11 dígitos con dígito verificador módulo 11. Un dígito válido no prueba que sea del emisor.
export function cuitValido(digitos) {
  if (!/^\d{11}$/.test(digitos)) return false;
  const pesos = [5,4,3,2,7,6,5,4,3,2];
  const suma = pesos.reduce((s,p,i) => s + p*Number(digitos[i]),0);
  const resto = 11 - (suma % 11);
  const verificador = resto === 11 ? 0 : resto === 10 ? 9 : resto;
  return verificador === Number(digitos[10]);
}

export function evaluarCuitProveedor(textoProveedor, textoCliente) {
  const texto = typeof textoProveedor === 'string' ? textoProveedor.trim().slice(0,40) : '';
  if (!texto) return {texto:'',cuit:null,estado:'ausente'};
  const digitos = texto.replace(/[\s.\-–\/]/g,'');
  if (!/^\d{11}$/.test(digitos) || !cuitValido(digitos)) return {texto,cuit:null,estado:'invalido'};
  const cliente = typeof textoCliente === 'string' ? textoCliente.replace(/[\s.\-–\/]/g,'') : '';
  // Si coincide con el del comprador, no se puede atribuir al proveedor.
  if (cliente && cliente === digitos) return {texto,cuit:null,estado:'dudoso'};
  return {texto,cuit:digitos,estado:'valido'};
}
