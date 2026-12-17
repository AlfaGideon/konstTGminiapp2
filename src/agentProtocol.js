export const DEFAULT_AGENT_ACCENT = '#4f8cff';
export const DEFAULT_BUILDER_UI = Object.freeze({
  theme: Object.freeze({ accent: '#4f8cff', density: 'normal', fontScale: 1 }),
  widgets: Object.freeze([]),
});
export const BUILDER_UI_STORAGE_KEY = 'sborka.ui.v1';
export const BUILDER_WIDGET_SLOTS = Object.freeze(['composer-above', 'chat-messages-top']);
export const MAX_AGENT_FILES = 8;
export const MAX_AGENT_FILE_CHARS = 250_000;

const allowedProjectFile = /\.(?:[cm]?jsx?|tsx?|css|html|json|md|svg|txt)$/i;
const validPanels = new Set(['chat', 'files', 'preview']);

/** Only accept relative, text-code paths that are safe to show and commit. */
export function normalizeProjectPath(value) {
  if (typeof value !== 'string') return null;
  let path = value.trim().replace(/^(?:\.\/)+/, '');
  if (!path || path.length > 240 || path.startsWith('/') || path.includes('\\') || path.includes(':')) return null;
  if (/[\u0000-\u001f\u007f<>?*|"]/u.test(path)) return null;
  const parts = path.split('/');
  if (parts.some(part => !part || part === '.' || part === '..' || part.toLowerCase() === '.git' || part.toLowerCase() === 'node_modules')) return null;
  if (parts[0]?.toLowerCase() === '.github') return null;
  if (!allowedProjectFile.test(path)) return null;
  return path;
}

export function isSafeAgentAccent(value) {
  return typeof value === 'string' && /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(value.trim());
}

function safeWidgetId(value) {
  return typeof value === 'string' && /^[\w-]{1,64}$/.test(value) ? value : null;
}

function explicitlyTargetsBuilderShell(text) {
  return /(?:сам(?:у|ой|ого|ом)?\s+сборк[а-я]*|интерфейс.{0,40}(?:сборк[а-я]*|конструктор[а-я]*)|(?:акцент|цвет|тему?|вкладк[а-я]*|панел[а-я]*|чат|виджет[а-я]*|файл).{0,40}(?:сборк[а-я]*|конструктор[а-я]*)|(?:сборк[а-я]*|конструктор[а-я]*).{0,40}(?:интерфейс|акцент|цвет|тем[а-я]*|вкладк[а-я]*|панел[а-я]*|чат|виджет[а-я]*|файл)|оболочк[а-я]*|\b(?:builder|app shell)\b)/i.test(text);
}

function sanitizeWidgetValue(value, depth = 0) {
  if (depth > 5) return undefined;
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'string') return value.slice(0, 2000);
  if (Array.isArray(value)) return value.slice(0, 40).map(item => sanitizeWidgetValue(item, depth + 1)).filter(item => item !== undefined);
  if (!value || typeof value !== 'object' || (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null)) return undefined;
  const result = {};
  for (const [key, item] of Object.entries(value).slice(0, 32)) {
    if (!/^[\w-]{1,64}$/.test(key) || ['__proto__', 'prototype', 'constructor'].includes(key)) continue;
    const safe = sanitizeWidgetValue(item, depth + 1);
    if (safe !== undefined) result[key] = safe;
  }
  return result;
}

function sanitizeWidget(rawWidget) {
  if (!rawWidget || typeof rawWidget !== 'object' || Array.isArray(rawWidget)) return null;
  const id = safeWidgetId(rawWidget.id);
  const type = typeof rawWidget.type === 'string' ? rawWidget.type.trim().toLowerCase() : '';
  const slot = rawWidget.slot ?? rawWidget.position ?? 'chat-messages-top';
  if (!id || !/^[a-z][a-z0-9_-]{0,39}$/.test(type) || !BUILDER_WIDGET_SLOTS.includes(slot)) return null;
  const rawProps = rawWidget.props && typeof rawWidget.props === 'object' && !Array.isArray(rawWidget.props) ? rawWidget.props : {};
  const props = sanitizeWidgetValue(rawProps);
  return { id, type, slot, props: props && typeof props === 'object' && !Array.isArray(props) ? props : {} };
}

function sanitizeWidgetUpdates(rawUpdates) {
  const entries = Array.isArray(rawUpdates)
    ? rawUpdates
    : rawUpdates && typeof rawUpdates === 'object' && !Array.isArray(rawUpdates)
      ? Object.entries(rawUpdates).map(([id, value]) => ({ id, ...(value && typeof value === 'object' ? value : { props: value }) }))
      : [];
  const updates = [];
  for (const entry of entries.slice(0, 40)) {
    const id = safeWidgetId(entry?.id);
    const rawProps = entry?.props;
    const props = rawProps && typeof rawProps === 'object' && !Array.isArray(rawProps) ? sanitizeWidgetValue(rawProps) : null;
    if (id && props && typeof props === 'object' && !Array.isArray(props)) updates.push({ id, props });
  }
  return updates;
}

/** Fallback for explicit shell-theme requests if a model ignores tool/JSON instructions. */
export function inferBuilderUiActions(prompt) {
  if (typeof prompt !== 'string') return null;
  const text = prompt.toLowerCase();
  if (/\bui\.theme\.accent\b/.test(text)) {
    const explicitHex = text.match(/#[\da-f]{6}\b|#[\da-f]{3}\b/i)?.[0];
    return explicitHex ? { theme: { accent: explicitHex } } : null;
  }

  const builderTarget = explicitlyTargetsBuilderShell(text);
  const projectTarget = /(?:сайт|лендинг|страниц[а-я]*\s+проекта|в\s+проекте|файл|кнопк[а-я]*\s+проекта|компонент)/i.test(text);
  const colorIntent = /(?:акцент|цвет)/i.test(text);
  if (!builderTarget || projectTarget || !colorIntent) return null;

  const explicitHex = text.match(/#[\da-f]{6}\b|#[\da-f]{3}\b/i)?.[0];
  if (explicitHex) return { theme: { accent: explicitHex } };

  const colors = [
    [/(?:светл|бел)/i, '#f3f4f6'],
    [/(?:голуб|син)/i, '#4f8cff'],
    [/(?:красн)/i, '#ef5364'],
    [/(?:зелён|зелен)/i, '#35c77b'],
    [/(?:оранж)/i, '#ff9a45'],
    [/(?:розов)/i, '#ee6db5'],
    [/(?:фиолет|лилов)/i, '#a88bff'],
    [/(?:жёлт|желт)/i, '#e8bb46'],
    [/(?:бирюз|тиал)/i, '#35bdb2'],
  ];
  const selected = colors.find(([pattern]) => pattern.test(text));
  return selected ? { theme: { accent: selected[1] } } : null;
}

/** Distinguish edits to the generated project from explicit requests to change the builder shell. */
export function isProjectChangePrompt(prompt) {
  if (typeof prompt !== 'string') return false;
  const text = prompt.toLowerCase();
  const changeIntent = /(?:измени|изменить|поменяй|поменять|добавь|добавить|создай|создать|исправь|исправить|обнови|обновить|перекрась|перекрасить|сделай|сделать|удали|удалить|убери|убрать|перепиши|переписать|переделай|переделать|улучши|улучшить|доработай|доработать|оптимизируй|оптимизировать|адаптируй|адаптировать|оформи|оформить|замени|заменить|перемести|переместить|redesign|improve|make|change|add|create|fix|update|remove|edit|build)/i.test(text);
  return changeIntent && !explicitlyTargetsBuilderShell(text);
}

/** Validate full-file proposals before they can enter the review/publish flow. */
export function validateAgentFiles(rawFiles) {
  const files = [];
  const rejected = [];
  const seen = new Set();

  if (!Array.isArray(rawFiles)) return { files, rejected: ['Некорректный список файлов'] };

  for (const item of rawFiles) {
    if (files.length >= MAX_AGENT_FILES) {
      rejected.push(`Превышен лимит: не более ${MAX_AGENT_FILES} файлов за один ответ`);
      break;
    }
    const path = normalizeProjectPath(item?.path);
    if (!path) {
      rejected.push(`Недопустимый путь: ${String(item?.path || '(пустой)')}`);
      continue;
    }
    if (typeof item?.content !== 'string') {
      rejected.push(`Нет текстового содержимого: ${path}`);
      continue;
    }
    if (item.content.length > MAX_AGENT_FILE_CHARS) {
      rejected.push(`Файл слишком большой: ${path}`);
      continue;
    }
    if (seen.has(path)) {
      rejected.push(`Повторный путь в ответе: ${path}`);
      continue;
    }
    seen.add(path);
    files.push({ path, content: item.content });
  }

  return { files, rejected };
}

export function mergeFilesByPath(baseFiles = [], updates = []) {
  const result = new Map();
  for (const file of baseFiles) {
    if (file && typeof file.path === 'string' && typeof file.content === 'string') result.set(file.path, file);
  }
  for (const file of updates) {
    if (file && typeof file.path === 'string' && typeof file.content === 'string') result.set(file.path, file);
  }
  return [...result.values()];
}

function assistantText(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content.map(part => typeof part?.text === 'string' ? part.text : '').filter(Boolean).join('\n');
  }
  return '';
}

function parseJsonEnvelope(text) {
  let candidate = text.trim().replace(/^\uFEFF/, '');
  const fence = candidate.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fence) candidate = fence[1].trim();
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start < 0 || end <= start) return null;
    try {
      return JSON.parse(candidate.slice(start, end + 1));
    } catch {
      return null;
    }
  }
}

/** Accept the preferred JSON protocol, fenced JSON, and ordinary assistant text. */
export function parseAgentResponse(content) {
  const text = assistantText(content).trim();
  const parsed = parseJsonEnvelope(text);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    const uiAssignment = text.match(/^ui\.theme\.accent\s*=\s*['\"](#[\da-f]{3}|#[\da-f]{6})['\"]\s*;?$/i);
    if (uiAssignment) return { message: '', files: [], ui: { theme: { accent: uiAssignment[1] } } };
    return { message: text, files: [], ui: null };
  }
  return {
    message: typeof parsed.message === 'string' ? parsed.message.trim() : (typeof parsed.reply === 'string' ? parsed.reply.trim() : ''),
    files: Array.isArray(parsed.files) ? parsed.files : [],
    ui: parsed.ui && typeof parsed.ui === 'object' && !Array.isArray(parsed.ui) ? parsed.ui : null,
  };
}

/** Whitelist safe theme tokens and structured widget data; never accept executable UI payloads. */
export function sanitizeUiActions(rawActions, availableFiles = []) {
  const source = rawActions?.ui && typeof rawActions.ui === 'object' ? rawActions.ui : rawActions;
  if (!source || typeof source !== 'object' || Array.isArray(source)) return {};

  const actions = {};
  const theme = {};
  const accent = source.theme?.accent;
  if (isSafeAgentAccent(accent)) theme.accent = accent.trim().toLowerCase();
  if (['compact', 'normal', 'comfortable'].includes(source.theme?.density)) theme.density = source.theme.density;
  if (typeof source.theme?.fontScale === 'number' && Number.isFinite(source.theme.fontScale) && source.theme.fontScale >= 0.75 && source.theme.fontScale <= 1.5) {
    theme.fontScale = Math.round(source.theme.fontScale * 100) / 100;
  }
  if (Object.keys(theme).length) actions.theme = theme;

  if (Array.isArray(source.widgets)) {
    const widgets = source.widgets.slice(0, 40).map(sanitizeWidget).filter(Boolean);
    if (widgets.length) actions.widgets = widgets;
  }
  if (Array.isArray(source.removeWidgets)) {
    const ids = [...new Set(source.removeWidgets.map(item => safeWidgetId(typeof item === 'string' ? item : item?.id)).filter(Boolean))].slice(0, 40);
    if (ids.length) actions.removeWidgets = ids;
  }
  const updates = sanitizeWidgetUpdates(source.updateWidgets);
  if (updates.length) actions.updateWidgets = updates;

  if (typeof source.panel === 'string' && validPanels.has(source.panel)) actions.panel = source.panel;

  if (typeof source.selectedFile === 'string') {
    const selectedFile = source.selectedFile.trim();
    if (availableFiles.some(file => file.path === selectedFile)) actions.selectedFile = selectedFile;
  }

  const notification = typeof source.notification === 'string'
    ? source.notification.trim()
    : (typeof source.toast === 'string' ? source.toast.trim() : '');
  if (notification) actions.notification = notification.slice(0, 180);

  return actions;
}

/** Apply add/replace, remove, and prop-merge operations in their documented order. */
export function applyBuilderWidgetActions(currentWidgets = [], rawActions = {}) {
  const actions = sanitizeUiActions(rawActions, []);
  let nextWidgets = [...currentWidgets];
  for (const widget of actions.widgets || []) {
    const index = nextWidgets.findIndex(existing => existing.id === widget.id);
    if (index < 0) nextWidgets.push(widget);
    else nextWidgets[index] = widget;
  }
  if (actions.removeWidgets?.length) nextWidgets = nextWidgets.filter(widget => !actions.removeWidgets.includes(widget.id));
  for (const update of actions.updateWidgets || []) {
    nextWidgets = nextWidgets.map(widget => widget.id === update.id
      ? { ...widget, props: { ...(widget.props || {}), ...update.props } }
      : widget);
  }
  return nextWidgets.slice(0, 40);
}

export function summarizeUiActions(actions) {
  const summaries = [];
  if (actions?.theme?.accent) summaries.push(`Цвет интерфейса: ${actions.theme.accent}`);
  if (actions?.theme?.density) summaries.push(`Плотность: ${actions.theme.density}`);
  if (actions?.theme?.fontScale) summaries.push(`Масштаб шрифта: ${actions.theme.fontScale}`);
  if (actions?.widgets?.length) summaries.push(`Виджеты: ${actions.widgets.map(widget => widget.id).join(', ')}`);
  if (actions?.removeWidgets?.length) summaries.push(`Удалить виджеты: ${actions.removeWidgets.join(', ')}`);
  if (actions?.updateWidgets?.length) summaries.push(`Обновить виджеты: ${actions.updateWidgets.map(widget => widget.id).join(', ')}`);
  if (actions?.selectedFile) summaries.push(`Открыт файл: ${actions.selectedFile}`);
  if (actions?.panel) summaries.push(`Открыта вкладка: ${actions.panel}`);
  if (actions?.notification) summaries.push(actions.notification);
  return summaries;
}

/** OpenAI Chat Completions-compatible client tools. They expose no shell or arbitrary filesystem access. */
export const AGENT_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'list_project_files',
      description: 'Показывает список текстовых файлов текущего проекта, доступных агенту.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_project_file',
      description: 'Читает содержимое одного файла из уже загруженного проекта. Вызывай перед редактированием файла.',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string', description: 'Относительный путь из списка файлов проекта' } },
        required: ['path'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_file_changes',
      description: 'Предлагает полное содержимое изменённых/новых файлов. Изменения попадут на проверку пользователя и не публикуются автоматически.',
      parameters: {
        type: 'object',
        properties: {
          message: { type: 'string', description: 'Краткое описание на русском' },
          files: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                path: { type: 'string' },
                content: { type: 'string' },
              },
              required: ['path', 'content'],
              additionalProperties: false,
            },
          },
        },
        required: ['files'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_builder_ui',
      description: 'Меняет только безопасные элементы интерфейса самого приложения-конструктора: тему, вкладку, открытый файл, уведомление и данные виджетов. HTML/JS и обработчики не принимаются.',
      parameters: {
        type: 'object',
        properties: {
          theme: {
            type: 'object',
            properties: {
              accent: { type: 'string', description: 'Цвет в формате #RGB или #RRGGBB' },
              density: { type: 'string', enum: ['compact', 'normal', 'comfortable'] },
              fontScale: { type: 'number', minimum: 0.75, maximum: 1.5 },
            },
            additionalProperties: false,
          },
          widgets: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                type: { type: 'string' },
                slot: { type: 'string', enum: ['composer-above', 'chat-messages-top'] },
                props: { type: 'object' },
              },
              required: ['id', 'type'],
              additionalProperties: false,
            },
          },
          removeWidgets: { type: 'array', items: { type: 'string' } },
          updateWidgets: {
            type: 'array',
            items: {
              type: 'object',
              properties: { id: { type: 'string' }, props: { type: 'object' } },
              required: ['id', 'props'],
              additionalProperties: false,
            },
          },
          panel: { type: 'string', enum: ['chat', 'files', 'preview'] },
          selectedFile: { type: 'string' },
          notification: { type: 'string' },
        },
        additionalProperties: false,
      },
    },
  },
];

/** Do not expose shell-only operations to the model during project edits. */
export function getAgentToolsForPrompt(prompt) {
  return isProjectChangePrompt(prompt)
    ? AGENT_TOOLS.filter(tool => tool.function.name !== 'update_builder_ui')
    : AGENT_TOOLS;
}
