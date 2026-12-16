import test from 'node:test';
import assert from 'node:assert/strict';
import { createUpdater } from '../src/updater.js';

function setup({android=true,available=true,size=500000,status='opened',failure=false}={}) {
  const calls=[];let progress;
  const filesystem={
    async addListener(name,fn){ calls.push(['listener',name]); progress=fn; return {remove:async()=>calls.push(['removed'])}; },
    async downloadFile(options){calls.push(['download',options]);progress({url:options.url,bytes:50,contentLength:100});if(failure)throw Error('network');},
    async stat(options){calls.push(['stat',options]);return {size};}
  };
  const installer={async install(){calls.push(['install']);return {status};}};
  return {calls,updater:createUpdater({isAndroid:()=>android,isAvailable:()=>available,filesystem,installer,cacheDirectory:'CACHE',url:'https://example.test/update.apk'})};
}
test('downloads to the private cache and invokes installer, reporting progress',async()=>{
  const {calls,updater}=setup();let pct=0;
  assert.deepEqual(await updater.downloadAndInstall(value=>pct=value),{status:'opened'});
  assert.equal(pct,50);assert.equal(calls[1][1].directory,'CACHE');assert.equal(calls[1][1].path,'app-latest.apk');
  assert.deepEqual(calls.map(c=>c[0]),['listener','download','stat','install','removed']);
});
test('permission return allows a retry from cache without downloading',async()=>{
  const {calls,updater}=setup({status:'permission_required'});
  assert.equal((await updater.downloadAndInstall()).status,'permission_required');
  await updater.installCached();
  assert.equal(calls.filter(c=>c[0]==='download').length,1);assert.equal(calls.filter(c=>c[0]==='install').length,2);
});
test('invalid downloads are never sent to installer and listener is removed',async()=>{
  const {calls,updater}=setup({size:10});
  await assert.rejects(updater.downloadAndInstall(),/слишком мал/);assert.ok(!calls.some(c=>c[0]==='install'));assert.equal(calls.at(-1)[0],'removed');
  const broken=setup({failure:true});await assert.rejects(broken.updater.downloadAndInstall(),/network/);assert.equal(broken.calls.at(-1)[0],'removed');
});
test('non-Android and missing native plugin do not redirect or download',async()=>{
  for(const options of [{android:false},{available:false}]) {const {calls,updater}=setup(options);await assert.rejects(updater.downloadAndInstall(),/только в Android/);assert.deepEqual(calls,[]);}
});
