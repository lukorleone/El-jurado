import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const verdict = { riesgo:false, veredicto:'Acuerdo', porcentajeA:55, porcentajeB:45, explicacion:'Escuchar ambas posturas', consejo:'Acordar turnos.' };
function ui(fetch) {
  const elements = new Map();
  const document = { getElementById(id) {
    if(!elements.has(id))elements.set(id,{value:'',textContent:'',disabled:false,style:{},focus(){},scrollIntoView(){},addEventListener(_,fn){this.callback=fn;}});
    return elements.get(id);
  }};
  const get=id=>document.getElementById(id);
  get('versionA').value='Una primera versión de prueba';
  get('versionB').value='Una segunda versión de prueba';
  get('codigo').value='fake-code-for-ui-tests';
  runInNewContext(script,{document,fetch,AbortSignal,alert(){},window:{scrollTo(){}}});
  return {get,click:()=>get('juzgar').callback()};
}
test('interfaz: renderiza el caso ordinario con ambas puntuaciones',async()=>{
  const {get,click}=ui(async(_,options)=>{assert.equal(options.headers.Authorization,'Bearer fake-code-for-ui-tests');return {ok:true,json:async()=>verdict};});
  await click();
  assert.equal(get('resultado').style.display,'block');
  assert.equal(get('porcentajes').style.display,'flex');
  assert.equal(get('porcentajeA').textContent,'55%');
  assert.equal(get('juzgar').disabled,false);
});
test('interfaz: oculta porcentajes cuando hay riesgo',async()=>{
  const {get,click}=ui(async()=>({ok:true,json:async()=>({...verdict,riesgo:true,porcentajeA:50,porcentajeB:50})}));
  await click();
  assert.equal(get('resultado').style.display,'block');
  assert.equal(get('porcentajes').style.display,'none');
});
test('interfaz: código no válido, informa sin resultado',async()=>{
  const {get,click}=ui(async()=>({ok:false,status:401}));
  await click();
  assert.equal(get('resultado').style.display,'none');
  assert.match(get('estado').textContent,/código de acceso no es correcto/);
  assert.equal(get('juzgar').disabled,false);
});
test('interfaz: fallo de red, informa y permite reintentar',async()=>{
  const {get,click}=ui(async()=>{throw Error('offline');});
  await click();
  assert.equal(get('resultado').style.display,'none');
  assert.match(get('estado').textContent,/No se ha generado ningún veredicto/);
  assert.equal(get('juzgar').disabled,false);
});
test('interfaz: no consulta si falta código',async()=>{
  let called=false;
  const {get,click}=ui(async()=>{called=true;});
  get('codigo').value='';
  await click();
  assert.equal(called,false);
  assert.match(get('estado').textContent,/Introduce el código/);
});
test('interfaz: editar una versión borra el resultado anterior',async()=>{
  const {get,click}=ui(async()=>({ok:true,json:async()=>verdict}));
  await click();
  get('versionA').value='Una versión distinta del desacuerdo';
  get('versionA').callback();
  assert.equal(get('resultado').style.display,'none');
  assert.equal(get('veredicto').textContent,'');
  assert.equal(get('explicacion').textContent,'');
});
test('interfaz: bloquea modificaciones y peticiones simultáneas durante el análisis',async()=>{
  let resolve;
  let calls=0;
  const {get,click}=ui(()=>{calls++;return new Promise(r=>{resolve=r;});});
  const pending=click();
  assert.equal(get('versionA').disabled,true);
  assert.equal(get('versionB').disabled,true);
  assert.equal(get('codigo').disabled,true);
  await click();
  assert.equal(calls,1);
  resolve({ok:true,json:async()=>verdict});
  await pending;
  assert.equal(get('versionA').disabled,false);
  assert.equal(get('versionB').disabled,false);
  assert.equal(get('codigo').disabled,false);
});
test('interfaz: la validación fallida borra el resultado sin volver a consultar',async()=>{
  let calls=0;
  const {get,click}=ui(async()=>{calls++;return {ok:true,json:async()=>verdict};});
  await click();
  get('versionB').value='corta';
  await click();
  assert.equal(calls,1);
  assert.equal(get('resultado').style.display,'none');
  assert.match(get('estado').textContent,/15 y 2000/);
});
test('interfaz: reiniciar borra los relatos y textos del resultado',async()=>{
  const {get,click}=ui(async()=>({ok:true,json:async()=>verdict}));
  await click();
  get('reiniciar').callback();
  assert.equal(get('versionA').value,'');
  assert.equal(get('versionB').value,'');
  assert.equal(get('resultado').style.display,'none');
  assert.equal(get('consejo').textContent,'');
});
test('interfaz: informa del límite de consultas y permite reintentar',async()=>{
  const {get,click}=ui(async()=>({ok:false,status:429}));
  await click();
  assert.match(get('estado').textContent,/Demasiadas consultas/);
  assert.equal(get('resultado').style.display,'none');
  assert.equal(get('versionA').disabled,false);
  assert.equal(get('juzgar').disabled,false);
});
