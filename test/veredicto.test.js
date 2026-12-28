import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/veredicto.js';

function response() {
  return { code: 0, body: null, headers: {}, setHeader(k,v){this.headers[k]=v;}, status(code){this.code=code;return this;}, json(body){this.body=body;return this;} };
}
const validBody = { personaA: 'Prefiero repartir las tareas domésticas.', personaB: 'Prefiero acordar un horario para repartirlas.' };
const code = 'fake-beta-code-for-tests';
const verdict = { riesgo: false, veredicto:'Acuerdo posible', porcentajeA:55, porcentajeB:45, explicacion:'Las dos posturas aportan argumentos.', consejo:'Acordad un horario.' };
const request = (body=validBody, token=code) => ({ method:'POST', body, headers:{authorization:'Bearer '+token} });
function mockAI(t, reply, status=200) {
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.equal(url,'https://api.openai.com/v1/responses');
    const body=JSON.parse(options.body);
    assert.equal(body.store,false);
    assert.equal(body.max_output_tokens,2500);
    assert.equal(body.model,'gpt-5-mini');
    assert.equal(body.text.format.strict,true);
    assert.deepEqual(JSON.parse(body.input),validBody);
    assert.equal(options.headers.Authorization,'Bearer fake-key');
    return {ok:status===200,status,json:async()=>reply};
  });
}
function aiReply(value) {
  return {status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(value)}]}]};
}
function config(t, enabled=true) {
  const prior={...process.env};
  delete process.env.OPENAI_MODEL;
  delete process.env.JURADO_AI_PROVIDER;
  delete process.env.GROQ_API_KEY;
  if(enabled){process.env.OPENAI_API_KEY='fake-key';process.env.JURADO_BETA_CODE=code;}
  else {delete process.env.OPENAI_API_KEY;delete process.env.JURADO_BETA_CODE;}
  t.after(()=>{for(const k of ['OPENAI_API_KEY','JURADO_BETA_CODE','OPENAI_MODEL','JURADO_AI_PROVIDER','GROQ_API_KEY']){if(prior[k]===undefined)delete process.env[k];else process.env[k]=prior[k];}});
}
test('rechaza métodos distintos de POST sin consultar IA',async()=>{const r=response();await handler({method:'GET'},r);assert.equal(r.code,405);assert.equal(r.headers.Allow,'POST');assert.equal(r.headers['Cache-Control'],'no-store');});
test('rechaza entradas inválidas',async()=>{for(const body of [{},{personaA:123,personaB:validBody.personaB},{personaA:'corta',personaB:validBody.personaB},{personaA:'x'.repeat(2001),personaB:validBody.personaB}]){const r=response();await handler(request(body),r);assert.equal(r.code,400);}});
test('beta sin configurar, no consulta IA',async t=>{config(t,false);const fetch=t.mock.method(globalThis,'fetch',()=>{throw Error('No debe consultar');});const r=response();await handler(request(),r);assert.equal(r.code,503);assert.equal(fetch.mock.callCount(),0);});
test('rechaza códigos incorrectos, no consulta IA',async t=>{config(t);const fetch=t.mock.method(globalThis,'fetch',()=>{throw Error('No debe consultar');});const r=response();await handler(request(validBody,'incorrecto'),r);assert.equal(r.code,401);assert.equal(fetch.mock.callCount(),0);});
test('caso normal: usa resultados válidos de IA y limite de tokens',async t=>{config(t);mockAI(t,aiReply(verdict));const r=response();await handler(request(),r);assert.equal(r.code,200);assert.deepEqual(r.body,verdict);});
test('riesgo: nunca muestra ganador ni consejo competitivo',async t=>{config(t);mockAI(t,aiReply({...verdict,riesgo:true,veredicto:'Persona A gana',consejo:'Confrontar'}));const r=response();await handler(request(),r);assert.equal(r.code,200);assert.equal(r.body.riesgo,true);assert.equal(r.body.porcentajeA,50);assert.equal(r.body.porcentajeB,50);assert.equal(r.body.veredicto,'Lo primero es la seguridad');assert.notEqual(r.body.consejo,'Confrontar');});
test('rechaza porcentajes inconsistentes',async t=>{config(t);mockAI(t,aiReply({...verdict,porcentajeB:11}));const r=response();await handler(request(),r);assert.equal(r.code,502);});
test('rechaza campo de riesgo ausente',async t=>{config(t);const {riesgo,...rest}=verdict;mockAI(t,aiReply(rest));const r=response();await handler(request(),r);assert.equal(r.code,502);});
test('rechaza respuesta incompleta',async t=>{config(t);mockAI(t,{status:'incomplete',output:[]});const r=response();await handler(request(),r);assert.equal(r.code,502);});
test('rechaza negativa de seguridad de IA',async t=>{config(t);mockAI(t,{status:'completed',output:[{type:'message',content:[{type:'refusal',refusal:'No disponible'}]}]});const r=response();await handler(request(),r);assert.equal(r.code,502);});
test('maneja fallo del proveedor sin inventar veredicto',async t=>{config(t);mockAI(t,{},429);const r=response();await handler(request(),r);assert.equal(r.code,502);assert.ok(r.body.error);assert.equal(r.body.veredicto,undefined);});
test('maneja fallo de red sin inventar veredicto',async t=>{config(t);t.mock.method(globalThis,'fetch',async()=>{throw Error('Sin conexión');});const r=response();await handler(request(),r);assert.equal(r.code,502);assert.ok(r.body.error);});

test('429: registra solo el código permitido, sin datos privados',async t=>{
  config(t);
  const log = t.mock.method(console,'error',()=>{});
  t.mock.method(globalThis,'fetch',async()=>({ok:false,status:429,headers:new Headers({'x-request-id':'req_test_123'}),json:async()=>({error:{code:'credit_balance_exhausted',message:'PRIVATE DATA'}})}));
  const r=response();await handler(request(),r);
  assert.equal(r.code,502);
  assert.deepEqual(log.mock.calls[0].arguments,['OpenAI error',429,'credit_balance_exhausted','req_test_123']);
  assert.deepEqual(r.body,{error:'El servicio de IA no está disponible ahora mismo.'});
});
test('429: no registra códigos ni identificadores inesperados',async t=>{
  config(t);
  const log = t.mock.method(console,'error',()=>{});
  t.mock.method(globalThis,'fetch',async()=>({ok:false,status:429,headers:new Headers({'x-request-id':'private input'}),json:async()=>({error:{code:'private input',message:'PRIVATE DATA'}})}));
  const r=response();await handler(request(),r);
  assert.equal(r.code,502);
  assert.deepEqual(log.mock.calls[0].arguments,['OpenAI error',429,'unknown','unavailable']);
});
test('429: maneja cuerpos de error no válidos',async t=>{
  config(t);
  const log = t.mock.method(console,'error',()=>{});
  t.mock.method(globalThis,'fetch',async()=>({ok:false,status:429,json:async()=>{throw new Error('PRIVATE DATA');}}));
  const r=response();await handler(request(),r);
  assert.equal(r.code,502);
  assert.deepEqual(log.mock.calls[0].arguments,['OpenAI error',429,'unknown','unavailable']);
});

function configGroq(t, key=true) {
  config(t);
  process.env.JURADO_AI_PROVIDER='groq';
  if(key) process.env.GROQ_API_KEY='fake-groq-key';
}
const groqReply=(value,reason='stop')=>({choices:[{finish_reason:reason,message:{content:JSON.stringify(value)}}]});
function mockGroq(t,reply,status=200) {
  const mock=t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(url,'https://api.groq.com/openai/v1/chat/completions');
    assert.equal(options.headers.Authorization,'Bearer fake-groq-key');
    const body=JSON.parse(options.body);
    assert.equal(body.model,'openai/gpt-oss-20b');
    assert.equal(body.max_completion_tokens,2500);
    assert.equal(body.response_format.json_schema.strict,true);
    assert.equal(body.messages[0].role,'system');
    assert.deepEqual(JSON.parse(body.messages[1].content),validBody);
    return {ok:status===200,status,json:async()=>reply};
  });
  return mock;
}
test('Groq: usa el modelo gratuito previsto y no requiere clave OpenAI',async t=>{
  configGroq(t);delete process.env.OPENAI_API_KEY;
  const mock=mockGroq(t,groqReply(verdict));const r=response();await handler(request(),r);
  assert.equal(mock.mock.callCount(),1);assert.equal(r.code,200);assert.deepEqual(r.body,verdict);
});
test('Groq: sin clave no consulta OpenAI ni otro proveedor',async t=>{
  configGroq(t,false);const fetch=t.mock.method(globalThis,'fetch',()=>{throw Error('No debe consultar');});
  const r=response();await handler(request(),r);assert.equal(r.code,503);assert.equal(fetch.mock.callCount(),0);
});
test('Groq: código de invitación incorrecto no consulta IA',async t=>{
  configGroq(t);const fetch=t.mock.method(globalThis,'fetch',()=>{throw Error('No debe consultar');});
  const r=response();await handler(request(validBody,'incorrecto'),r);assert.equal(r.code,401);assert.equal(fetch.mock.callCount(),0);
});
test('Groq: cuota agotada no reintenta ni consulta OpenAI',async t=>{
  configGroq(t);const mock=mockGroq(t,{},429);
  const r=response();await handler(request(),r);assert.equal(r.code,429);assert.equal(mock.mock.callCount(),1);
  assert.equal(r.body.veredicto,undefined);
});
test('Groq: riesgo conserva la protección de la aplicación',async t=>{
  configGroq(t);mockGroq(t,groqReply({...verdict,riesgo:true,veredicto:'Persona A gana',consejo:'Confrontar'}));
  const r=response();await handler(request(),r);assert.equal(r.code,200);
  assert.equal(r.body.veredicto,'Lo primero es la seguridad');assert.equal(r.body.porcentajeA,50);assert.equal(r.body.porcentajeB,50);
});
test('Groq: respuesta inválida, incompleta o rechazada nunca inventa veredicto',async t=>{
  configGroq(t);const replies=[groqReply({...verdict,porcentajeB:20}),groqReply(verdict,'length'),{choices:[{finish_reason:'stop',message:{refusal:'no'}}]}, {choices:[{finish_reason:'stop',message:{content:'not JSON'}}]}];
  const mock=t.mock.method(globalThis,'fetch',async()=>({ok:true,status:200,json:async()=>replies.shift()}));
  for(let i=0;i<4;i++){const r=response();await handler(request(),r);assert.equal(r.code,502);assert.equal(r.body.veredicto,undefined);}
  assert.equal(mock.mock.callCount(),4);
});
test('Proveedor desconocido no realiza peticiones',async t=>{
  config(t);process.env.JURADO_AI_PROVIDER='otro';const fetch=t.mock.method(globalThis,'fetch',()=>{throw Error('No debe consultar');});
  const r=response();await handler(request(),r);assert.equal(r.code,503);assert.equal(fetch.mock.callCount(),0);
});
