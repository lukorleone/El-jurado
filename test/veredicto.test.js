import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/veredicto.js';
function response(){
  return {code:0,body:null,setHeader(){},status(code){this.code=code;return this;},json(body){this.body=body;return this;}};
}
test('rechaza métodos distintos de POST',async()=>{const r=response();await handler({method:'GET'},r);assert.equal(r.code,405);});
test('rechaza entradas inválidas',async()=>{for(const body of [{},{personaA:123,personaB:'Una versión suficientemente larga'},{personaA:'corta',personaB:'Una versión suficientemente larga'},{personaA:'x'.repeat(2001),personaB:'Una versión suficientemente larga'}]){const r=response();await handler({method:'POST',body},r);assert.equal(r.code,400);}});
