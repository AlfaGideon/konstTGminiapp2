import test from 'node:test';
import assert from 'node:assert/strict';
import * as esbuild from 'esbuild';
import { bundleProjectSources } from './projectBundle.js';

const reactProject = [
  { path: 'package.json', content: JSON.stringify({ dependencies: { react: '^18.3.1', 'react-dom': '^18.3.1' } }) },
  { path: 'src/main.jsx', content: "import { createRoot } from 'react-dom/client';\nimport App from '@/App';\nimport './style.css';\ncreateRoot(document.getElementById('root')).render(<App />);" },
  { path: 'src/App.jsx', content: "import React from 'react';\nexport default function App(){ return React.createElement('main', {className: 'hello'}, 'Current source') }" },
  { path: 'src/style.css', content: '.hello { color: tomato }' },
];

test('in-memory bundle resolves React JSX, local aliases, and stylesheet imports', async () => {
  const bundle = await bundleProjectSources(esbuild, { files: reactProject, entry: 'src/main.jsx', version: 'test' });
  assert.match(bundle.javascript, /Current source/);
  assert.match(bundle.javascript, /react-dom\/client/);
  assert.match(bundle.stylesheet, /\.hello/);
  assert.ok(bundle.externalImports.includes('react'));
  assert.ok(bundle.externalImports.includes('react-dom/client'));
  assert.ok(bundle.externalImports.includes('react/jsx-runtime'));
  assert.match(bundle.importMap['react-dom/client'], /^https:\/\/esm\.sh\/react-dom@18\.3\.1\/client\?external=react$/);
  assert.match(bundle.importMap['react/jsx-runtime'], /^https:\/\/esm\.sh\/react@18\.3\.1\/jsx-runtime\?external=react$/);
});

test('in-memory bundle replaces Vite import.meta.env and resolves root public files', async () => {
  const files = [
    { path: 'package.json', content: '{"dependencies":{}}' },
    { path: 'src/main.js', content: "import logo from '/logo.svg';\nexport const base = import.meta.env.BASE_URL;\nexport const image = logo;" },
    { path: 'public/logo.svg', content: '<svg xmlns="http://www.w3.org/2000/svg"><circle cx="2" cy="2" r="2"/></svg>' },
  ];
  const bundle = await bundleProjectSources(esbuild, { files, entry: 'src/main.js' });
  assert.match(bundle.javascript, /data:image\/svg\+xml/);
  assert.match(bundle.javascript, /"\/"/);
  assert.deepEqual(bundle.externalImports, []);
});

test('in-memory bundle embeds imported raster assets supplied separately from source files', async () => {
  const files = [
    { path: 'package.json', content: '{"dependencies":{}}' },
    { path: 'src/main.jsx', content: "import logo from '/logo.png';\nexport default logo;" },
  ];
  const assets = [{ path: 'public/logo.png', dataUrl: 'data:image/png;base64,AQID' }];
  const bundle = await bundleProjectSources(esbuild, { files, assets, entry: 'src/main.jsx' });
  assert.match(bundle.javascript, /data:image\/png,/);
});

test('unresolved local imports fail instead of being silently shown as a stale page', async () => {
  const files = [
    { path: 'package.json', content: '{"dependencies":{}}' },
    { path: 'src/main.jsx', content: "import Missing from './Missing';\nexport default Missing;" },
  ];
  await assert.rejects(
    bundleProjectSources(esbuild, { files, entry: 'src/main.jsx' }),
    /не найден локальный файл/i,
  );
});

test('HTML-linked local CSS is bundled as an extra stylesheet entry', async () => {
  const files = [
    { path: 'src/main.js', content: 'export const ready = true;' },
    { path: 'src/site.css', content: 'body { background: rgb(1, 2, 3) }' },
  ];
  const bundle = await bundleProjectSources(esbuild, { files, entry: 'src/main.js', extraImports: ['src/site.css'] });
  assert.match(bundle.stylesheet, /rgb\(1, 2, 3\)/);
});

test('root-absolute JSX asset attributes are rewritten to project asset data', async () => {
  const files = [
    { path: 'src/main.jsx', content: "export default function App(){ return <><img src=\"/logo.png\"/><img src={'/logo.png'}/></> }" },
  ];
  const assets = [{ path: 'public/logo.png', dataUrl: 'data:image/png;base64,AQID' }];
  const bundle = await bundleProjectSources(esbuild, { files, assets, entry: 'src/main.jsx' });
  assert.equal((bundle.javascript.match(/data:image\/png;base64,AQID/g) || []).length, 2);
});

test('Capacitor native-only modules are replaced with safe browser-preview shims', async () => {
  const files = [{
    path: 'src/main.js',
    content: "import { Browser } from '@capacitor/browser';\nimport { Capacitor, CapacitorHttp } from '@capacitor/core';\nexport const platform = Capacitor.getPlatform();\nexport const native = Capacitor.isNativePlatform();\nvoid Browser.open({url:'https://example.com'});\nvoid CapacitorHttp.get({url:'https://example.com'});",
  }];
  const bundle = await bundleProjectSources(esbuild, { files, entry: 'src/main.js' });
  assert.deepEqual(bundle.externalImports, []);
  assert.ok(!bundle.externalImports.some(specifier => specifier.startsWith('@capacitor/')));
  assert.doesNotMatch(bundle.javascript, /(?:from|import)\s*["']@capacitor\//);
  assert.match(bundle.javascript, /"web"/);
});

test('relative node_modules imports resolve declared packages and Vite-style ?url assets', async () => {
  const files = [
    { path: 'package.json', content: JSON.stringify({ dependencies: { 'esbuild-wasm': '^0.28.2' } }) },
    { path: 'src/project-preview.js', content: [
      "import wasmUrl from '../node_modules/esbuild-wasm/esbuild.wasm?url';",
      "import * as esbuildBrowser from '../node_modules/esbuild-wasm/esm/browser.js';",
      'export { wasmUrl, esbuildBrowser };',
    ].join('\n') },
  ];
  const bundle = await bundleProjectSources(esbuild, { files, entry: 'src/project-preview.js' });
  assert.ok(bundle.externalImports.includes('esbuild-wasm/esm/browser.js'));
  assert.match(bundle.importMap['esbuild-wasm/esm/browser.js'], /^https:\/\/esm\.sh\/esbuild-wasm@0\.28\.2\/esm\/browser\.js\?external=react$/);
  assert.match(bundle.javascript, /https:\/\/cdn\.jsdelivr\.net\/npm\/esbuild-wasm@0\.28\.2\/esbuild\.wasm/);
  assert.doesNotMatch(bundle.javascript, /\.\.\/node_modules\/esbuild-wasm/);
});
