import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createSSEParser, previewAnswer, createStreamCollector, requestModelStream } from '../src/streaming.js';

test('handles fragmented SSE and preserves unicode, JSON escapes and reasoning', () => {
  const frames=[{choices:[{delta:{reasoning_content:'Проверяю'}}]}, {choices:[{delta:{content:'{"message":"Привет\\nмир'} }]}, {choices:[{delta:{content:'!","files":[]}'},finish_reason:'stop'}]}];
  const updates=[];const stream=createStreamCollector(x=>updates.push(x));
  const text=frames.map(x=>'data: '+JSON.stringify(x)+'\r\n\r\n').join('')+'data: [DONE]\n\n';
  for(const character of text)stream.push(character);
  const result=stream.finish();
  assert.equal(result.reasoning,'Проверяю');assert.equal(updates.at(-1).text,'Привет\nмир!');assert.deepEqual(JSON.parse(result.content).files,[]);
});
test('never exposes partial files; handles unfinished escapes', () => {
  assert.equal(previewAnswer('{"message":"Привет\\u04'), 'Привет');
  assert.equal(previewAnswer('{"message":"Текст","files":[{"content":"секрет"}]}'),'Текст');
  assert.equal(previewAnswer('{"files":[{"content":"секрет"}]'), '');
});
test('rejects interrupted, truncated, erroneous streams',()=>{
  let c=createStreamCollector(()=>{});c.push('data: {"choices":[{"delta":{"content":"hello"}}]}\n\n');assert.throws(()=>c.finish(),/оборвался/);
  c=createStreamCollector(()=>{});assert.throws(()=>c.push('data: {"choices":[{"finish_reason":"length"}]}\n\n'),/обрезан/);
  c=createStreamCollector(()=>{});assert.throws(()=>c.push('data: {"error":{"message":"недоступно"}}\n\n'),/недоступно/);
});
test('native transport streams before completion and removes listener',async()=>{
  let callback,removed=false;const updates=[];
  const nativePlugin={addListener:async(_,fn)=>{callback=fn;return{remove:async()=>{removed=true}}},start:async ({id,body})=>{
    assert.equal(body.stream,true);callback({id,chunk:'data: {"choices":[{"delta":{"content":"Привет"}}]}\n\n'});
    assert.equal(updates[0].text,'Привет');callback({id,chunk:'data: [DONE]\n\n'});return{type:'sse'};
  }};
  const result=await requestModelStream({url:'https://test.invalid',key:'test',body:{stream:true},isNative:true,nativePlugin,onUpdate:x=>updates.push(x)});
  assert.equal(result.content,'Привет');assert.ok(removed);
});
test('local test server sends actual streaming bytes before response ends',async()=>{
  let release;const gate=new Promise(resolve=>{release=resolve});
  const server=http.createServer((req,res)=>{assert.equal(req.method,'POST');res.writeHead(200,{'Content-Type':'text/event-stream'});res.write('data: '+JSON.stringify({choices:[{delta:{content:'{"message":"Первый'}}]})+'\n\n');gate.then(()=>{res.end('data: '+JSON.stringify({choices:[{delta:{content:' ответ","files":[]}'},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n');});});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const updates=[];
  try {
    const request=requestModelStream({url:`http://127.0.0.1:${server.address().port}/chat/completions`,key:'test-only',body:{stream:true},isNative:false,onUpdate:value=>{updates.push(value);if(value.text==='Первый')release();}});
    const timeout=new Promise((_,reject)=>setTimeout(()=>{release();reject(Error('first chunk was not shown before completion'));},3000).unref());
    const result=await Promise.race([request,timeout]);assert.equal(updates.at(-1).text,'Первый ответ');assert.ok(result.content.includes('files'));
  }finally{server.close();}
});
test('retains provider usage in normal JSON and in an SSE frame without choices',()=>{
 const c=createStreamCollector(()=>{});c.push('data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n');c.push('data: {"choices":[],"usage":{"prompt_tokens":25,"completion_tokens":7}}\n\ndata: [DONE]\n\n');assert.deepEqual(c.finish().usage,{prompt_tokens:25,completion_tokens:7});
 const json=createStreamCollector(()=>{}).completeJson({choices:[{message:{content:'ok'}}],usage:{prompt_tokens:3,completion_tokens:4}});assert.equal(json.usage.completion_tokens,4);
});
