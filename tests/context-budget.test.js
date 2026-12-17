import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareProjectContext,prepareHistory,isContextFile,CONTEXT_LIMIT,FILE_LIMIT,HISTORY_LIMIT} from '../src/context-budget.js';

test('filters lockfiles, generated files and likely secrets from names and content',()=>{
 const paths=['package-lock.json','src/nested/yarn.lock','.env.production','app/key.pem','dist/index.html','node_modules/x.js'];
 for(const path of paths)assert.equal(isContextFile(path),false,path);
 const result=prepareProjectContext([...paths.map(path=>({path,content:'DO NOT SEND'})),{path:'README.md',content:'safe'}],'Объясни проект');
 assert.doesNotMatch(result.text+result.names,/DO NOT SEND|package-lock|\.env|key\.pem/);assert.ok(result.text.includes('safe'));
});
test('prioritises requested path, caps files, total context and preserves whole files',()=>{
 const files=Array.from({length:30},(_,i)=>({path:`src/file${i}.js`,content:'x'.repeat(FILE_LIMIT-40)}));
 files.push({path:'src/huge.js',content:'y'.repeat(FILE_LIMIT+1)});
 const result=prepareProjectContext(files,'Исправь src/file23.js и src/huge.js');
 assert.equal(result.paths[0],'src/file23.js');assert.ok(result.chars<=CONTEXT_LIMIT);assert.ok(!result.paths.includes('src/huge.js'));assert.ok(result.skippedLarge.includes('src/huge.js'));
 for(const path of result.paths)assert.ok(result.text.includes(files.find(f=>f.path===path).content));
});
test('bounds chat history and ignores previous error content',()=>{
 const history=prepareHistory(Array.from({length:10},(_,i)=>({role:i%2?'assistant':'user',text:'z'.repeat(10000),error:i===9})),'new request');
 assert.ok(history.slice(0,-1).reduce((sum,m)=>sum+m.content.length,0)<=HISTORY_LIMIT);
 assert.equal(history.at(-1).content,'new request');assert.ok(history.every(m=>!m.content.includes('z'.repeat(2000))));
});
test('rejects generated Android files, binaries and common secret names',()=>{for(const p of ['android/app/a.java','src/a.png','secret.json','credentials.json','src/../ok.js','src//ok.js','src\\a.js'])assert.equal(isContextFile(p),false,p);assert.equal(isContextFile('src/app.js'),true);});
test('file index prioritizes the prompt and excludes secret paths',async()=>{const {prepareFileIndex}=await import('../src/context-budget.js');const index=prepareFileIndex(['.env','src/z.js','package-lock.json','src/main.jsx'],{'src/main.jsx':123},[{path:'src/z.js',content:''}],'Нужен src/main.jsx');assert.match(index,/^src\/main.jsx \(123 байт\)/);assert.match(index,/src\/z.js \[загружен\]/);assert.doesNotMatch(index,/\.env|lock/);});
