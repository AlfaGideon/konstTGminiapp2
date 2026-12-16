import test from 'node:test';
import assert from 'node:assert/strict';
import { isNearBottom, scrollToBottom } from '../src/chat-scroll.js';

test('detects the bottom with tolerance for touch and fractional pixels', () => {
  assert.equal(isNearBottom({scrollHeight:1000,clientHeight:400,scrollTop:599.5}), true);
  assert.equal(isNearBottom({scrollHeight:1000,clientHeight:400,scrollTop:552}), true);
  assert.equal(isNearBottom({scrollHeight:1000,clientHeight:400,scrollTop:551}), false);
  assert.equal(isNearBottom({scrollHeight:350,clientHeight:400,scrollTop:0}), true);
});
test('scrolls the message container itself to its latest content', () => {
  const node = {scrollHeight:3500,clientHeight:500,scrollTop:0};
  scrollToBottom(node);
  assert.equal(node.scrollTop,3500);
});
