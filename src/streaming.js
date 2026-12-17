import { parse, Allow } from 'partial-json';
// OpenAI-compatible SSE reader: chunks can split at any byte, newline or JSON token.
export function createSSEParser(onEvent) {
  let buffer = '', data = [], eventSize=0;
  function line(value) {
    if (value === '') { if (data.length) onEvent(data.join('\n')); data = []; eventSize=0; return; }
    if (value.startsWith('data:')) {eventSize+=value.length;if(eventSize>5000000)throw new Error('Событие потока слишком велико');data.push(value.slice(5).replace(/^ /, ''));}
  }
  return {
    push(chunk) {
      buffer += chunk;
      if(buffer.length>5000000)throw new Error('Строка потока слишком велика');
      let index;
      while ((index = buffer.indexOf('\n')) !== -1) {
        const value = buffer.slice(0,index).replace(/\r$/, ''); buffer = buffer.slice(index+1); line(value);
      }
    },
    finish() { if (buffer) line(buffer.replace(/\r$/, '')); buffer=''; line(''); },
  };
}

// Show only the JSON message field, not partially generated file contents.
export function previewAnswer(raw) {
  const source = raw.replace(/^\s*```(?:json)?\s*/i, '').trimStart();
  if (!source || '`'.repeat(Math.min(source.length,3)) === source) return '';
  if (!source.startsWith('{')) return source.startsWith('```') ? '' : source;
  const match = /^\{\s*"message"\s*:\s*"/.exec(source);
  if (!match) {
    if(source.length>60000)return '';
    try {const value=parse(source,Allow.STR|Allow.OBJ|Allow.ARR);return typeof value?.message==='string'?value.message:'';} catch {return '';}
  }
  let output = '';
  for (let i=match[0].length; i<source.length; i++) {
    const ch=source[i];
    if (ch==='"') break;
    if (ch!=='\\') { output+=ch; continue; }
    if (++i>=source.length) break;
    const escape=source[i];
    const chars={'"':'"','\\':'\\','/':'/','b':'\b','f':'\f','n':'\n','r':'\r','t':'\t'};
    if (escape==='u') {const hex=source.slice(i+1,i+5);if(!/^[0-9a-f]{4}$/i.test(hex))break;output+=String.fromCharCode(parseInt(hex,16));i+=4;}
    else if (Object.hasOwn(chars,escape)) output+=chars[escape];
    else break;
  }
  return output;
}

export function createStreamCollector(onUpdate) {
  let content='', reasoning='', finished=false, done=false, model='', sawEvent=false, usage=null;
  function apply(payload) {
    if (payload?.error) throw new Error(payload.error.message || 'Провайдер сообщил об ошибке потока');
    model=payload?.model || model;
    if(payload?.usage && typeof payload.usage==='object')usage=payload.usage;
    const choice=payload?.choices?.[0];
    if (!choice) return;
    const delta=choice.delta || choice.message || {};
    if (typeof delta.content==='string') content+=delta.content;
    const thought=delta.reasoning_content ?? delta.reasoning;
    if (typeof thought==='string') reasoning+=thought;
    if (choice.finish_reason) {
      if (choice.finish_reason==='length') throw new Error('Ответ обрезан лимитом модели. Изменения не применены.');
      if (choice.finish_reason==='content_filter') throw new Error('Ответ остановлен фильтром провайдера.');
      finished=true;
    }
    if (content.length>4000000 || reasoning.length>500000) throw new Error('Ответ слишком велик. Изменения не применены.');
    onUpdate({text:previewAnswer(content), reasoning, raw:content});
  }
  const parser=createSSEParser(data=>{
    if (data==='[DONE]') { done=true; return; }
    let payload;try{payload=JSON.parse(data)}catch{throw new Error('Провайдер вернул некорректное событие потока.');}
    sawEvent=true;apply(payload);
  });
  return {
    push(chunk){parser.push(chunk);},
    finish(){parser.finish();if(!sawEvent || (!done&&!finished))throw new Error('Поток ответа оборвался до завершения. Изменения не применены.');return {content,reasoning,model,usage,streamed:true};},
    completeJson(payload){sawEvent=true;apply(payload);finished=true;return {content,reasoning,model,usage,streamed:false};},
  };
}

export async function requestModelStream({url, key, body, isNative, nativePlugin, fetchImpl=fetch, onUpdate, signal}) {
  const collector=createStreamCollector(onUpdate);
  const abortError=()=>new DOMException('Запрос остановлен', 'AbortError');
  if(signal?.aborted)throw abortError();
  if (isNative) {
    const id=globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
    let listener, streamError, onAbort;
    try {
      listener=await nativePlugin.addListener('chunk',event=>{
        if(event.id!==id || streamError || signal?.aborted)return;
        try{collector.push(event.chunk);}catch(error){streamError=error;}
      });
      if(signal?.aborted)throw abortError();
      const cancelled=new Promise((_,reject)=>{onAbort=()=>{Promise.resolve().then(()=>nativePlugin.cancel({id})).catch(()=>{});reject(abortError());};signal?.addEventListener('abort',onAbort,{once:true});});
      const started=nativePlugin.start({url,key,id,body});
      const result=await Promise.race([started,cancelled]);
      if(signal?.aborted)throw abortError();
      if(streamError)throw streamError;
      if(result.type==='json')return collector.completeJson(JSON.parse(result.data));
      return collector.finish();
    } finally {if(onAbort)signal?.removeEventListener('abort',onAbort);if(listener)await listener.remove();}
  }
  const response=await fetchImpl(url,{method:'POST',headers:{'Content-Type':'application/json',Accept:'text/event-stream, application/json',Authorization:`Bearer ${key}`},body:JSON.stringify(body),signal});
  if(!response.ok){const error=new Error(`HTTP ${response.status}`);error.status=response.status;throw error;}
  const type=response.headers.get('content-type')||'';
  if(!type.includes('text/event-stream')) {
    if(!type.includes('json'))throw new Error('API не вернул поток SSE или JSON. Проверьте поддержку stream у провайдера.');
    return collector.completeJson(await response.json());
  }
  if(!response.body)throw new Error('Браузер не поддерживает потоковую передачу ответа.');
  const reader=response.body.getReader(), decoder=new TextDecoder();
  try {while(true){const {done,value}=await reader.read();if(done)break;collector.push(decoder.decode(value,{stream:true}));}collector.push(decoder.decode());return collector.finish();}
  catch(error){await reader.cancel().catch(()=>{});throw error;}
}
