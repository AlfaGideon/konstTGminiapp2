import test from 'node:test';
import assert from 'node:assert/strict';
import {readLocalProject,saveLocalProject,LOCAL_PROJECT_KEY} from '../src/local-project.js';
const fallback=[{path:'index.html',content:'old'}];
function storage(initial={}){const map=new Map(Object.entries(initial));return {getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,value)};}
test('local proposals are persisted only after save and old project data is not overwritten',()=>{
  const store=storage({[LOCAL_PROJECT_KEY]:JSON.stringify([{path:'index.html',content:'custom'}])});
  const files=readLocalProject(store,fallback);
  assert.equal(files[0].content,'custom');
  const next=saveLocalProject(store,files,[{path:'src/App.jsx',content:'new'}]);
  assert.equal(next[0].content,'custom'); assert.deepEqual(readLocalProject(store,fallback),next);
});
test('unsafe paths and storage errors do not silently claim success',()=>{
  const store=storage();
  assert.throws(()=>saveLocalProject(store,fallback,[{path:'.github/workflows/a.yml',content:'bad'}]));
  assert.equal(store.getItem(LOCAL_PROJECT_KEY),null);
  assert.throws(()=>saveLocalProject({getItem(){return null},setItem(){throw Error('quota')}},fallback,[{path:'src/App.jsx',content:'ok'}]),/quota/);
});

test('corrupt local project is never overwritten by a fallback',()=>{
  const store=storage({[LOCAL_PROJECT_KEY]:'not json'});
  assert.deepEqual(readLocalProject(store,fallback),fallback);
  assert.throws(()=>saveLocalProject(store,fallback,[{path:'src/App.jsx',content:'new'}]),/повреждён/);
  assert.equal(store.getItem(LOCAL_PROJECT_KEY),'not json');
});
