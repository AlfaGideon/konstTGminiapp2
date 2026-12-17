import test from 'node:test';
import assert from 'node:assert/strict';
import * as esbuild from 'esbuild';
import { bundleProjectSources } from './projectBundle.js';
import { mergeFilesByPath, parseAgentResponse, validateAgentFiles } from './agentProtocol.js';
import { STARTER_PROJECT_FILES, isLegacyOrbitStarter, upgradeSavedStarterProject } from './starterProject.js';

test('starter project is an actual React app with an index module entry', async () => {
  const index = STARTER_PROJECT_FILES.find(file => file.path === 'index.html');
  const entry = STARTER_PROJECT_FILES.find(file => file.path === 'src/main.jsx');
  const app = STARTER_PROJECT_FILES.find(file => file.path === 'src/App.jsx');
  const packageJson = JSON.parse(STARTER_PROJECT_FILES.find(file => file.path === 'package.json').content);

  assert.equal(packageJson.scripts.build, 'vite build');
  assert.ok(packageJson.dependencies.react);
  assert.ok(packageJson.devDependencies.vite);
  assert.ok(index.content.includes('<div id="root"></div>'));
  assert.ok(index.content.includes('<script type="module" src="/src/main.jsx"></script>'));
  assert.ok(entry.content.includes("import App from './App.jsx'"));
  assert.ok(entry.content.includes("import './styles.css'"));

  const bundle = await bundleProjectSources(esbuild, {
    files: STARTER_PROJECT_FILES,
    entry: 'src/main.jsx',
    extraImports: ['src/styles.css'],
    version: 'test',
  });
  assert.ok(bundle.javascript.includes('className: "hero"'));
  assert.ok(bundle.stylesheet.includes('.hero'));
  assert.ok(bundle.externalImports.includes('react-dom/client'));
  assert.ok(app.content.includes('Возможности'));
});

test('API-style color and timer file proposals compile from the draft project into preview bundles', async () => {
  const originalStyles = STARTER_PROJECT_FILES.find(file => file.path === 'src/styles.css').content;
  const timerApp = `import React, { useEffect, useState } from 'react';

export default function App() {
  const [seconds, setSeconds] = useState(0);
  const [running, setRunning] = useState(false);
  useEffect(() => {
    if (!running) return undefined;
    const interval = window.setInterval(() => setSeconds(value => value + 1), 1000);
    return () => window.clearInterval(interval);
  }, [running]);
  return (
    <main className="app-shell timer-app">
      <h1>Таймер проекта</h1>
      <output className="timer-readout">{seconds}</output>
      <button onClick={() => setRunning(value => !value)}>{running ? 'Пауза' : 'Старт'}</button>
      <button onClick={() => { setRunning(false); setSeconds(0); }}>Сброс</button>
    </main>
  );
}`;
  const apiAnswer = JSON.stringify({
    message: 'Добавил цветовой акцент и работающий таймер.',
    files: [
      {
        path: 'src/styles.css',
        content: `${originalStyles.replace('--accent: #9a7cff;', '--accent: #ff4d6d;')}\n.timer-readout { font-variant-numeric: tabular-nums; font-size: 2rem; }`,
      },
      { path: 'src/App.jsx', content: timerApp },
    ],
  });
  const parsed = parseAgentResponse(apiAnswer);
  const validation = validateAgentFiles(parsed.files);
  assert.deepEqual(validation.rejected, []);
  const draftFiles = mergeFilesByPath(STARTER_PROJECT_FILES, validation.files);
  const bundle = await bundleProjectSources(esbuild, {
    files: draftFiles,
    entry: 'src/main.jsx',
    version: 'test',
  });

  assert.ok(bundle.stylesheet.includes('#ff4d6d'));
  assert.ok(bundle.stylesheet.includes('.timer-readout'));
  assert.ok(bundle.javascript.includes('timer-readout'));
  assert.ok(bundle.javascript.includes('setInterval'));
  assert.equal(draftFiles.find(file => file.path === 'src/App.jsx').content, timerApp);
});

test('only the old built-in Orbit sample is migrated to the live React entry', () => {
  const oldIndex = '<!doctype html><html><head><title>Orbit — идеи становятся продуктами</title></head><body><section class="features"></section></body></html>';
  const saved = [
    { path: 'index.html', content: oldIndex },
    { path: 'src/App.jsx', content: 'export default function App(){ return <main>My edited project</main> }' },
    { path: 'src/styles.css', content: '.my-edited-class { color: red }' },
  ];

  assert.equal(isLegacyOrbitStarter(oldIndex, saved), true);
  const upgraded = upgradeSavedStarterProject(saved, STARTER_PROJECT_FILES);
  assert.ok(upgraded.find(file => file.path === 'index.html').content.includes('src/main.jsx'));
  assert.ok(upgraded.find(file => file.path === 'src/main.jsx').content.includes('App.jsx'));
  assert.equal(upgraded.find(file => file.path === 'package.json').content, STARTER_PROJECT_FILES.find(file => file.path === 'package.json').content);
  assert.equal(upgraded.find(file => file.path === 'src/App.jsx').content, saved[1].content);
  assert.equal(upgraded.find(file => file.path === 'src/styles.css').content, saved[2].content);

  const customPackage = '{"scripts":{"build":"custom build"}}';
  const withCustomPackage = upgradeSavedStarterProject([...saved, { path: 'package.json', content: customPackage }], STARTER_PROJECT_FILES);
  assert.equal(withCustomPackage.find(file => file.path === 'package.json').content, customPackage);

  const customIndex = '<!doctype html><html><body><h1>My custom page</h1></body></html>';
  assert.equal(isLegacyOrbitStarter(customIndex, saved), false);
  assert.equal(upgradeSavedStarterProject([{ ...saved[0], content: customIndex }, ...saved.slice(1)], STARTER_PROJECT_FILES)[0].content, customIndex);
});
