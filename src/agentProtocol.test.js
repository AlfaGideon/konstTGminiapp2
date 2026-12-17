import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AGENT_TOOLS,
  BUILDER_UI_STORAGE_KEY,
  DEFAULT_BUILDER_UI,
  applyBuilderWidgetActions,
  normalizeProjectPath,
  getAgentToolsForPrompt,
  inferBuilderUiActions,
  isProjectChangePrompt,
  validateAgentFiles,
  mergeFilesByPath,
  parseAgentResponse,
  sanitizeUiActions,
  summarizeUiActions,
} from './agentProtocol.js';

test('project paths allow normal source files and reject traversal/unsafe locations', () => {
  assert.equal(normalizeProjectPath('./src/main.jsx'), 'src/main.jsx');
  assert.equal(normalizeProjectPath('styles/site.css'), 'styles/site.css');
  assert.equal(normalizeProjectPath('../secrets.txt'), null);
  assert.equal(normalizeProjectPath('src/../../secrets.txt'), null);
  assert.equal(normalizeProjectPath('..\\secrets.txt'), null);
  assert.equal(normalizeProjectPath('/etc/passwd'), null);
  assert.equal(normalizeProjectPath('.github/workflows/build.yml'), null);
  assert.equal(normalizeProjectPath('node_modules/pkg/index.js'), null);
  assert.equal(normalizeProjectPath('private.env'), null);
});

test('file proposals are validated, de-duplicated and capped', () => {
  const validated = validateAgentFiles([
    { path: 'src/main.jsx', content: 'export default 1;' },
    { path: 'src/main.jsx', content: 'duplicate' },
    { path: '../outside.js', content: 'nope' },
    { path: 'README.md', content: '# Project' },
  ]);
  assert.deepEqual(validated.files.map(file => file.path), ['src/main.jsx', 'README.md']);
  assert.equal(validated.rejected.length, 2);
});

test('mergeFilesByPath keeps the newest staged version while preserving other files', () => {
  assert.deepEqual(
    mergeFilesByPath(
      [{ path: 'a.js', content: 'old' }, { path: 'b.css', content: 'keep' }],
      [{ path: 'a.js', content: 'new' }, { path: 'c.html', content: 'add' }],
    ),
    [{ path: 'a.js', content: 'new' }, { path: 'b.css', content: 'keep' }, { path: 'c.html', content: 'add' }],
  );
});

test('agent response parser supports JSON, fenced JSON, and regular text', () => {
  assert.deepEqual(parseAgentResponse('{"message":"Готово","files":[],"ui":{"theme":{"accent":"#4f8cff"}}}'), {
    message: 'Готово', files: [], ui: { theme: { accent: '#4f8cff' } },
  });
  assert.deepEqual(parseAgentResponse('```json\n{"message":"OK","files":[]}\n```'), {
    message: 'OK', files: [], ui: null,
  });
  assert.deepEqual(parseAgentResponse('Обычный ответ'), { message: 'Обычный ответ', files: [], ui: null });
  assert.deepEqual(parseAgentResponse('ui.theme.accent = "#4f8cff"'), { message: '', files: [], ui: { theme: { accent: '#4f8cff' } } });
});

test('explicit builder color requests have a safe local fallback without changing project styles', () => {
  assert.deepEqual(inferBuilderUiActions('Поменяй акцент интерфейса Сборки на #4f8cff'), { theme: { accent: '#4f8cff' } });
  assert.deepEqual(inferBuilderUiActions('Сделай цвет интерфейса самой Сборки синим'), { theme: { accent: '#4f8cff' } });
  assert.equal(inferBuilderUiActions('Сделай цвет интерфейса приложения синим'), null);
  assert.equal(inferBuilderUiActions('Поменяй цвет сайта проекта на #4f8cff'), null);
});

test('project-edit intent defaults to the preview app, not the builder shell', () => {
  assert.equal(isProjectChangePrompt('Поменяй цвет интерфейса приложения и добавь таймер'), true);
  assert.equal(isProjectChangePrompt('Добавь таймер в приложение'), true);
  assert.equal(isProjectChangePrompt('Добавь таймер в приложение-конструктор'), true);
  assert.equal(isProjectChangePrompt('Улучши мобильную версию проекта'), true);
  assert.equal(isProjectChangePrompt('Improve the project mobile layout'), true);
  assert.equal(isProjectChangePrompt('Измени цвет интерфейса самой Сборки'), false);
  assert.equal(isProjectChangePrompt('Поменяй акцент в самой Сборке'), false);
  assert.equal(isProjectChangePrompt('Измени цвет интерфейса конструктора'), false);
  assert.equal(isProjectChangePrompt('Покажи вкладку проекта'), false);

  const projectTools = getAgentToolsForPrompt('Добавь таймер в приложение');
  assert.ok(projectTools.some(tool => tool.function.name === 'propose_file_changes'));
  assert.ok(!projectTools.some(tool => tool.function.name === 'update_builder_ui'));
  assert.equal(getAgentToolsForPrompt('Поменяй акцент самой Сборки'), AGENT_TOOLS);
});

test('UI bridge only allows safe accent, known panel, and existing file actions', () => {
  const files = [{ path: 'src/main.jsx' }, { path: 'index.html' }];
  const actions = sanitizeUiActions({
    theme: { accent: '#4F8CFF' },
    panel: 'files',
    selectedFile: 'src/main.jsx',
    notification: 'Файл открыт',
    arbitraryCode: 'alert(1)',
  }, files);
  assert.deepEqual(actions, {
    theme: { accent: '#4f8cff' },
    panel: 'files',
    selectedFile: 'src/main.jsx',
    notification: 'Файл открыт',
  });
  assert.deepEqual(sanitizeUiActions({ theme: { accent: 'url(javascript:alert(1))' }, panel: 'settings', selectedFile: '../x.js' }, files), {});
  assert.deepEqual(summarizeUiActions(actions), [
    'Цвет интерфейса: #4f8cff',
    'Открыт файл: src/main.jsx',
    'Открыта вкладка: files',
    'Файл открыт',
  ]);
});

test('builder UI protocol provides the persisted default theme and whitelisted widget operations', () => {
  assert.equal(BUILDER_UI_STORAGE_KEY, 'sborka.ui.v1');
  assert.deepEqual(DEFAULT_BUILDER_UI.theme, { accent: '#4f8cff', density: 'normal', fontScale: 1 });
  const actions = sanitizeUiActions({
    theme: { density: 'compact', fontScale: 1.25, accent: '#4F8CFF', background: 'url(javascript:bad)' },
    widgets: [
      { id: 'timer-1', type: 'timer', slot: 'composer-above', props: { mode: 'countdown', durationSeconds: 300, title: 'Запуск' } },
      { id: 'future-widget', type: 'future-chart', slot: 'chat-messages-top', props: { values: [1, 2, 3] } },
      { id: 'bad/id', type: 'timer', slot: 'chat-messages-top', props: {} },
      { id: 'bad-slot', type: 'timer', slot: 'global', props: {} },
    ],
    removeWidgets: ['old-widget', '../bad', { id: 'another-old' }],
    updateWidgets: [{ id: 'timer-1', props: { title: 'До релиза', onClick: 'alert(1)' } }],
  });
  assert.deepEqual(actions, {
    theme: { accent: '#4f8cff', density: 'compact', fontScale: 1.25 },
    widgets: [
      { id: 'timer-1', type: 'timer', slot: 'composer-above', props: { mode: 'countdown', durationSeconds: 300, title: 'Запуск' } },
      { id: 'future-widget', type: 'future-chart', slot: 'chat-messages-top', props: { values: [1, 2, 3] } },
    ],
    removeWidgets: ['old-widget', 'another-old'],
    updateWidgets: [{ id: 'timer-1', props: { title: 'До релиза', onClick: 'alert(1)' } }],
  });
  assert.deepEqual(sanitizeUiActions({ theme: { density: 'huge', fontScale: 8 }, widgets: [{ id: 'x', type: 'timer', slot: 'unknown' }] }), {});
});

test('builder UI summaries surface widget adds, updates, removals, and visual tokens', () => {
  assert.deepEqual(summarizeUiActions({
    theme: { density: 'comfortable', fontScale: 1.1 },
    widgets: [{ id: 'clock' }],
    removeWidgets: ['old'],
    updateWidgets: [{ id: 'clock' }],
  }), [
    'Плотность: comfortable',
    'Масштаб шрифта: 1.1',
    'Виджеты: clock',
    'Удалить виджеты: old',
    'Обновить виджеты: clock',
  ]);
});

test('widget add/replace, remove, and props-update operations preserve the specified order', () => {
  const current = [
    { id: 'old', type: 'text', slot: 'chat-messages-top', props: { text: 'remove me' } },
    { id: 'timer', type: 'timer', slot: 'composer-above', props: { mode: 'stopwatch', title: 'Old', durationSeconds: 15 } },
  ];
  const next = applyBuilderWidgetActions(current, {
    widgets: [{ id: 'timer', type: 'timer', slot: 'chat-messages-top', props: { mode: 'countdown', title: 'Replaced' } }, { id: 'new', type: 'badge', props: { label: 'Ready' } }],
    removeWidgets: ['old'],
    updateWidgets: [{ id: 'timer', props: { title: 'Updated', durationSeconds: 30 } }],
  });
  assert.deepEqual(next, [
    { id: 'timer', type: 'timer', slot: 'chat-messages-top', props: { mode: 'countdown', title: 'Updated', durationSeconds: 30 } },
    { id: 'new', type: 'badge', slot: 'chat-messages-top', props: { label: 'Ready' } },
  ]);
});

test('agent parser consumes a prose-prefixed UI JSON payload with extra toolRequests fields', () => {
  const response = `Модель сообщает, что применяет тему и возвращает JSON для клиента.\n{"message":"Поменял акцент интерфейса на #14b8a6","files":[],"ui":{"widgets":[{"id":"main-timer","type":"timer","slot":"composer-above","props":{"label":"Таймер","seconds":300}}],"theme":{"accent":"#14b8a6","density":"normal","fontScale":1}},"toolRequests":[]}`;
  const parsed = parseAgentResponse(response);
  assert.equal(parsed.message, 'Поменял акцент интерфейса на #14b8a6');
  assert.deepEqual(sanitizeUiActions(parsed.ui), {
    theme: { accent: '#14b8a6', density: 'normal', fontScale: 1 },
    widgets: [{ id: 'main-timer', type: 'timer', slot: 'composer-above', props: { label: 'Таймер', seconds: 300 } }],
  });
});
