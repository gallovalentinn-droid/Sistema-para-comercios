const assert=require('node:assert/strict');
const {openShadow}=require('./browser-fixture/shadow.cjs');
(async()=>{
  if(process.env.PUBLIC_URL)throw Error('Solo local');
  const h=await openShadow({width:1366,height:650});
  try {
    const p=h.page;
    await p.evaluate(()=>{
      history.replaceState({},'',location.pathname+'?p_alertas=%5B%5D&p_vista=compacta');
      vista='productos';render();
      window.reportes=[];
      sb.from=tabla=>({insert:async datos=>{reportes.push({tabla,datos});return {error:null};}});
      window.dispatchEvent(new ErrorEvent('error',{error:new TypeError('texto privado')}));
      document.querySelector('#main').replaceChildren();
    });
    await p.waitForFunction(()=>window.reportes.length && document.querySelector('#main h1'),null,{timeout:12000});
    const r=await p.evaluate(()=>reportes);
    assert.deepEqual(r,[{tabla:'diagnosticos_apertura',datos:{
      comercio_id:await p.evaluate(()=>f3Estado.comercioId),revision:129,etapa:'lista',
      motivo:'vacia',tipo:'TypeError',vista:'productos',conectado:true
    }}]);
    await p.evaluate(()=>{
      ticket.push({id:'prueba',cant:1});document.querySelector('#main').replaceChildren();
    });
    await p.waitForSelector('#avisoApertura',{timeout:12000});
    await p.getByRole('button',{name:'Recargar',exact:true}).click();
    assert.match(await p.locator('#avisoApertura').innerText(),/pendiente/);
    assert.equal(await p.evaluate(()=>ticket.at(-1).id),'prueba');
    assert.equal(await p.evaluate(()=>reportes.length),1);
    await p.evaluate(()=>{ticket=[];render();});
    await p.waitForSelector('#avisoApertura',{state:'detached',timeout:4000});
    await p.evaluate(()=>{
      const reloj=performance.now.bind(performance);
      performance.now=()=>reloj()+70000;
      mcApertura('datos');
      performance.now=()=>reloj()+110000;
      Object.defineProperty(navigator,'onLine',{value:false,configurable:true});
      document.querySelector('#main').textContent='Abriendo';
    });
    await p.waitForSelector('#avisoApertura',{timeout:5000});
    assert.equal(await p.evaluate(()=>reportes.length),1);
    await p.evaluate(()=>{
      delete navigator.onLine;window.dispatchEvent(new Event('online'));
      mcApertura('lista');render();
    });
    assert.equal(await p.evaluate(()=>reportes[1]?.datos.motivo),'demora');
    assert.equal(await p.evaluate(()=>reportes[1]?.datos.conectado),false);
    assert.equal(await p.locator('#avisoApertura').count(),0);
    console.log('OK pantalla vacía, reporte mínimo y protección del ticket');
  } finally {await h.close();}
})().catch(e=>{console.error(e.message.slice(0,350));process.exitCode=1;});
