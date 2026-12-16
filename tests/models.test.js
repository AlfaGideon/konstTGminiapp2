import test from 'node:test';
import assert from 'node:assert/strict';
import { extractModelIds } from '../src/models.js';

test('keeps every available model, including beyond the first 30', () => {
  const models = Array.from({length:36}, (_, i) => ({id:`model-${String(i).padStart(2,'0')}`}));
  assert.equal(extractModelIds({data:models}).length,36);
  assert.ok(extractModelIds({data:models}).includes('model-35'));
});
test('handles common gateway envelopes, duplicates and invalid entries', () => {
  assert.deepEqual(extractModelIds({data:{models:[{id:'b'},'a','a',{},null]}}),['a','b']);
  assert.deepEqual(extractModelIds({models:['only']}),['only']);
  assert.deepEqual(extractModelIds({}),[]);
});
