import test from 'node:test';
import assert from 'node:assert/strict';
import { copyMessageText } from '../src/clipboard.js';

test('copies the entire long multiline message through the native clipboard', async () => {
  const text = 'Длинное сообщение 🧩\n'.repeat(1000); let copied;
  await copyMessageText(text,{isNative:()=>true,nativeClipboard:{write:async ({string})=>{copied=string}},browserClipboard:null,documentRef:null});
  assert.equal(copied,text);
});
test('copies through browser clipboard', async () => {
  let copied; await copyMessageText('ответ\nвторая строка',{isNative:()=>false,browserClipboard:{writeText:async text=>{copied=text}},documentRef:null});
  assert.equal(copied,'ответ\nвторая строка');
});
test('uses a cleaned-up fallback when browser clipboard is denied', async () => {
  let removed=false,selected=false; const input={value:'',style:{},setAttribute(){},focus(){},select(){selected=true},setSelectionRange(){},remove(){removed=true}};
  const doc={body:{appendChild(){}},createElement:()=>input,execCommand:()=>true};
  await copyMessageText('текст',{isNative:()=>false,browserClipboard:{writeText:async()=>{throw Error('denied')}},documentRef:doc});
  assert.equal(input.value,'текст');assert.ok(selected);assert.ok(removed);
});
test('does not report success when copying fails', async () => {
  await assert.rejects(copyMessageText('text',{isNative:()=>true,nativeClipboard:{write:async()=>{throw Error('denied')}}}),/denied/);
  await assert.rejects(copyMessageText('text',{isNative:()=>false,documentRef:null}),/недоступен/);
  await assert.rejects(copyMessageText('',{isNative:()=>false}),/нет текста/);
});
