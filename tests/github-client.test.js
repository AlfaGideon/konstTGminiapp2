import test from 'node:test';
import assert from 'node:assert/strict';
import { createGithubRequest, fetchGithubRepos } from '../src/github-client.js';

test('loads all pages and authenticates each request', async () => {
  const calls = [];
  const repos = await fetchGithubRepos('test-token', async (url, options) => {
    calls.push({url, options});
    return {ok:true, json:async () => calls.length === 1 ? Array.from({length:100}, (_, i) => ({id:i})) : [{id:100}]};
  });
  assert.equal(repos.length, 101);
  assert.match(calls[1].url, /page=2/);
  assert.equal(calls[1].options.headers.Authorization, 'Bearer test-token');
});

test('distinguishes empty lists, HTTP errors and invalid responses', async () => {
  assert.deepEqual(await fetchGithubRepos('x', async () => ({ok:true,json:async()=>[]})), []);
  await assert.rejects(fetchGithubRepos('x', async () => ({ok:false,status:401})), e => e.status === 401);
  await assert.rejects(fetchGithubRepos('x', async () => ({ok:true,json:async()=>({message:'bad'})})), /некорректный/);
});

test('native transport sends request and parses JSON', async () => {
  let actual;
  const request = createGithubRequest({isNative:()=>true, nativeHttp:{request:async options => {actual=options;return {status:200,data:'{"login":"test"}'};}},fetchImpl:()=>{throw new Error('unexpected fetch');}});
  const response = await request('https://api.github.com/user', {headers:{Authorization:'Bearer test-token'}});
  assert.equal(response.ok,true);
  assert.equal((await response.json()).login,'test');
  assert.equal(actual.headers.Authorization,'Bearer test-token');
  assert.equal(actual.method,'GET');
});

test('browser transport works and refuses to send credentials to another host', async () => {
  let called = false;
  const request = createGithubRequest({isNative:()=>false,nativeHttp:{},fetchImpl:async()=>{called=true;return {ok:true};}});
  await assert.rejects(request('https://api.github.com.evil.example/user', {headers:{Authorization:'Bearer token'}}), /Недопустимый/);
  assert.equal(called,false);
  assert.equal((await request('https://api.github.com/user')).ok,true);
});
