import {validateUiState} from './ui-schema.js';
const KEY='sborka-ui-history-v1';
export function readUiHistory(storage){try{const raw=JSON.parse(storage.getItem(KEY)||'[]');return Array.isArray(raw)?raw.filter(x=>x&&x.version===1&&x.state).slice(-30):[];}catch{return [];}}
export function appendUiVersion(storage,state,reason,prompt=''){
  const valid=validateUiState(state);let history=[];const raw=storage.getItem(KEY);
  if(raw){try{history=JSON.parse(raw);}catch{throw Error('История интерфейса повреждена; исходные данные сохранены');}if(!Array.isArray(history)||history.some(x=>!x||x.version!==1||!x.state))throw Error('История интерфейса несовместима; исходные данные сохранены');}

  const record={version:1,id:globalThis.crypto?.randomUUID?.()||`${Date.now()}-${Math.random()}`,createdAt:new Date().toISOString(),reason:String(reason).slice(0,120),prompt:String(prompt).slice(0,500),state:valid};
  const serialized=JSON.stringify([...history,record].slice(-30));if(serialized.length>400000)throw Error('История интерфейса слишком велика');storage.setItem(KEY,serialized);return record;
}
export function parseUiImport(text){if(typeof text!=='string'||text.length>150000)throw Error('Файл схемы слишком велик');const parsed=JSON.parse(text);if(parsed?.version!==undefined&&parsed.version!==1)throw Error('Версия схемы не поддерживается. Исходный файл сохранён без изменений.');return validateUiState(parsed?.state||parsed);}
export function uiDiff(before,after){const a=new Map(before.widgets.map(w=>[w.id,JSON.stringify(w)])),b=new Map(after.widgets.map(w=>[w.id,JSON.stringify(w)]));let added=0,removed=0,changed=0;for(const [id,value] of b){if(!a.has(id))added++;else if(a.get(id)!==value)changed++;}for(const id of a.keys())if(!b.has(id))removed++;return {added,removed,changed,theme:JSON.stringify(before.theme)!==JSON.stringify(after.theme)};}
