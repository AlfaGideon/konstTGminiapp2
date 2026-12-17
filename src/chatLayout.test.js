import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('./style.css', import.meta.url), 'utf8').replace(/\s+/g, ' ');
const jsx = readFileSync(new URL('./main.jsx', import.meta.url), 'utf8');

test('chat transcript scrolls independently and the composer cannot collapse', () => {
  assert.match(css, /\.conversation-panel\{[^}]*min-height:0;overflow:hidden\}/);
  assert.match(css, /\.messages\{flex:1 1 0%;min-height:0;overflow-x:hidden;overflow-y:auto;overscroll-behavior-y:contain;-webkit-overflow-scrolling:touch;touch-action:pan-y\}/);
  assert.match(css, /\.composer-wrap\{flex:0 0 auto\}/);
});

test('phone tabs stay in flow, with a visible and labelled chat composer', () => {
  assert.match(css, /\.app-frame\{flex-direction:column;height:100vh;height:100dvh;min-height:0\}/);
  assert.match(css, /\.mobile-tabs\{position:relative;left:auto;right:auto;bottom:auto;width:100%;/);
  assert.match(jsx, /role="log" aria-label="Лента переписки"/);
  assert.match(jsx, /aria-label="Сообщение для AI"/);
});

test('mobile viewport sizing keeps a legacy 100vh fallback', () => {
  assert.match(css, /\.workspace\{height:calc\(100vh - 51px\);height:calc\(100dvh - 51px\);min-height:0\}/);
});
