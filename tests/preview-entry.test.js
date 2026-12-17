import test from 'node:test';
import assert from 'node:assert/strict';
import { resolvePreviewEntry } from '../src/preview-entry.js';
import { STARTER_PROJECT_FILES } from '../src/starter-project.js';

test('the starter project actually renders the App and styles edited by the agent', () => {
  const files = new Map(STARTER_PROJECT_FILES.map(file => [file.path, file.content]));
  assert.match(files.get('index.html'), /type="module" src="\/src\/main\.jsx"/);
  assert.match(files.get('src/main.jsx'), /import App from '\.\/App\.jsx'/);
  assert.match(files.get('src/main.jsx'), /import '\.\/styles\.css'/);
  assert.ok(files.has('src/App.jsx')); assert.ok(files.has('src/styles.css'));
});
test('entry is resolved relative to the selected HTML, including root paths', () => {
  assert.equal(resolvePreviewEntry('/src/start.tsx?v=2'), 'src/start.tsx');
  assert.equal(resolvePreviewEntry('./src/start.jsx', 'apps/demo/index.html'), 'apps/demo/src/start.jsx');
  assert.equal(resolvePreviewEntry('../src/main.jsx', 'web/index.html'), 'src/main.jsx');
  assert.equal(resolvePreviewEntry('/src/main%2Ejsx', 'web/index.html'), 'src/main.jsx');
});
test('external, invalid and escaping entries are rejected', () => {
  for (const source of ['', 'https://example.com/a.js', '//example.com/a.js', '../../secret.js', 'data:text/javascript,foo', '%xx', 'x\\y.js']) {
    assert.throws(() => resolvePreviewEntry(source));
  }
});
