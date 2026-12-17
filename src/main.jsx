import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Browser } from '@capacitor/browser';
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { Activity, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Bot, Check, CheckCircle2, ChevronDown, ChevronRight, CircleHelp, Cloud, Code2, Command, Download, ExternalLink, Eye, EyeOff, FileCode2, FilePlus2, GitBranch, Github, GitPullRequest, History, KeyRound, LoaderCircle, LockKeyhole, Menu, MessageSquare, MoreHorizontal, Plus, RefreshCw, Rocket, Send, Settings2, ShieldCheck, Sparkles, TerminalSquare, Trash2, X, Zap } from 'lucide-react';
import { AGENT_TOOLS, BUILDER_UI_STORAGE_KEY, DEFAULT_AGENT_ACCENT, DEFAULT_BUILDER_UI, applyBuilderWidgetActions, inferBuilderUiActions, mergeFilesByPath, normalizeProjectPath, parseAgentResponse, sanitizeUiActions, summarizeUiActions, validateAgentFiles } from './agentProtocol.js';
import { buildLiveProjectPreview } from './livePreview.js';
import { BuilderWidgetSlot } from './builderWidgets.jsx';
import './style.css';

const defaults = { provider: 'DeepSeek', baseUrl: 'https://api.deepseek.com', model: 'deepseek-chat' };
const appVersion = import.meta.env.VITE_APP_VERSION || '0.1.0';
function compareVersions(left,right){const a=String(left).replace(/^v/i,'').split('.').map(n=>parseInt(n,10)||0),b=String(right).replace(/^v/i,'').split('.').map(n=>parseInt(n,10)||0);for(let i=0;i<Math.max(a.length,b.length);i++){if((a[i]||0)!==(b[i]||0))return(a[i]||0)>(b[i]||0)?1:-1;}return 0;}
function providerHttpError(status, detail='') {
  const e=new Error();e.status=status;
  if(status===401){e.title='API-ключ отклонён';e.message='Провайдер вернул 401 — ключ неверный, отозван или не от этого сервиса. Вставьте действующий ключ целиком без префикса Bearer и пробелов.';}
  else if(status===403){e.title='Доступ запрещён';e.message='Провайдер принял запрос, но запретил доступ. Проверьте разрешения ключа, аккаунт и региональные ограничения.';}
  else if(status===404){e.title='Модель или адрес API не найдены';e.message='Проверьте точный ID модели и базовый URL провайдера.';}
  else if(status===402||status===429){e.title='Нет доступной квоты';e.message='Проверьте баланс, лимит расходов и квоты аккаунта провайдера.';}
  else{e.title=`Ошибка API ${status}`;e.message=detail||'Провайдер не смог выполнить запрос.';}
  if(detail&&status!==401&&status!==403)e.message+=` Детали: ${detail.slice(0,180)}`;
  return e;
}
function parseJsonPayload(value) {
  if (value && typeof value === 'object') return value;
  if (typeof value !== 'string') return {};
  try { return JSON.parse(value); } catch { return { error: { message: value.slice(0, 500) } }; }
}
async function requestJson(url, { method = 'GET', headers = {}, body, connectTimeout = 15000, readTimeout = 30000 } = {}) {
  if (Capacitor.isNativePlatform()) {
    const response = await CapacitorHttp.request({ url, method, headers, data: body, connectTimeout, readTimeout });
    return { status: response.status, payload: parseJsonPayload(response.data) };
  }
  const response = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await response.text();
  return { status: response.status, payload: parseJsonPayload(text) };
}
function supportsAgentToolsError(error) {
  const detail = String(error?.message || '').toLowerCase();
  return [400, 404, 422].includes(error?.status)
    && /(tool|function)/i.test(detail)
    && /(unsupported|not support|unknown|invalid|not allowed|not permitted|not enabled|disabled|not available|unavailable|tool_choice|additional propert|extra fields|не поддерж|неподдерж|неизвест.*(?:tool|function))/i.test(detail);
}
function readSavedLocalFiles(fallback) {
  try {
    const saved = JSON.parse(localStorage.getItem('sborka-local-files') || 'null');
    if (!Array.isArray(saved) || !saved.length) return fallback;
    const safe = saved.filter(file => normalizeProjectPath(file?.path) === file?.path && typeof file?.content === 'string').slice(0, 100);
    return safe.length ? safe : fallback;
  } catch { return fallback; }
}
function readSavedBuilderUi() {
  try {
    const saved = JSON.parse(localStorage.getItem(BUILDER_UI_STORAGE_KEY) || 'null');
    const legacyTheme = JSON.parse(localStorage.getItem('sborka-ui-theme') || '{}');
    const source = saved && typeof saved === 'object' ? saved : { theme: legacyTheme, widgets: [] };
    const safe = sanitizeUiActions({ theme: source.theme, widgets: source.widgets }, []);
    return {
      theme: { ...DEFAULT_BUILDER_UI.theme, ...(safe.theme || {}) },
      widgets: safe.widgets || [],
    };
  } catch {
    return { theme: { ...DEFAULT_BUILDER_UI.theme }, widgets: [] };
  }
}
function buildAgentSystemPrompt({ files, selectedFile, repoLabel, includeFileContents = false }) {
  const promptLimit = 120_000;
  const orderedFiles = [...files].sort((a, b) => Number(b.path === selectedFile) - Number(a.path === selectedFile));
  let remaining = promptLimit;
  let omitted = 0;
  const fileContext = includeFileContents
    ? orderedFiles.map(file => {
        if (remaining <= 0) { omitted += 1; return ''; }
        const content = file.content.slice(0, remaining);
        remaining -= content.length;
        if (content.length < file.content.length) omitted += 1;
        return `--- FILE: ${file.path} ---\n${content}`;
      }).filter(Boolean).join('\n\n')
    : `Доступные файлы (их содержимое можно читать функцией read_project_file):\n${files.map(file => file.path).join('\n')}\n\nТекущий файл редактора: ${selectedFile || 'не выбран'}`;
  const truncationNote = includeFileContents && omitted ? `\n\nВ контекст не поместились полностью ${omitted} файл(а). Не изменяй усечённый файл; попроси пользователя открыть/уточнить нужный файл.` : '';
  return `Ты — AI-агент внутри приложения-конструктора «Сборка». Рабочий проект: ${repoLabel}. В проекте загружено ${files.length} текстовых файлов.\n\nУ тебя есть инструменты клиента: list_project_files, read_project_file, propose_file_changes и update_builder_ui. Используй list/read, чтобы проверить фактические файлы проекта перед правками. Когда пользователь просит прочитать/проверить файл — действительно вызови read_project_file и затем ответь по его содержимому. Для изменения исходников вызывай propose_file_changes с полным новым содержимым файлов; не утверждай, что файл изменён до подтверждения пользователя. Никакие файлы не коммитятся и не отправляются в GitHub без явного действия пользователя.\n\nИнтерфейс самого приложения-конструктора и интерфейс сайта/приложения в проекте — разные вещи. Запросы изменить акцент, открыть вкладку или выбрать файл в «Сборке» выполняй через update_builder_ui. Действие применяется сразу только если пользователь отдельно включил разрешение управлять интерфейсом без подтверждения; иначе клиент показывает кнопки подтверждения/отклонения. Не утверждай, что действие выполнено, пока пользователь его не подтвердил. Для акцента используй theme.accent с HEX-цветом, например #4f8cff. Код проекта меняй через propose_file_changes. Поддерживаемые UI-действия: частичная тема theme.accent/theme.density/theme.fontScale; widgets (массив виджетов {id,type,slot,props}, добавление или замена по id); removeWidgets (массив id); updateWidgets (массив {id,props}, безопасное слияние props); panel=chat|files|preview; selectedFile (только путь из проекта); notification. Тема по умолчанию {accent:#4f8cff,density:normal,fontScale:1}; её состояние и виджеты сохраняются клиентом. Разрешённые слоты: composer-above и chat-messages-top. Тип timer показывает секундомер или обратный отсчёт (props.mode=stopwatch|countdown, props.durationSeconds, props.title), с кнопками старт/пауза/сброс и сохранением состояния. Допустимые безопасные отображаемые типы также text, badge, notice, callout и card; неизвестный тип может быть скрыт. Передавай только данные, не HTML/JS/обработчики. Не выполняй команды, не заявляй о доступе к ОС/произвольной файловой системе, не запрашивай и не раскрывай секреты.\n\nЕсли вызов инструментов недоступен, верни только JSON: {"message":"ответ на русском","files":[{"path":"относительный путь","content":"полный файл"}],"ui":{"theme":{"accent":"#4f8cff","density":"normal","fontScale":1},"widgets":[{"id":"deadline","type":"timer","slot":"chat-messages-top","props":{"mode":"countdown","durationSeconds":300,"title":"До запуска"}}],"removeWidgets":[],"updateWidgets":[],"panel":"files","selectedFile":"src/main.jsx","notification":"Готово"}}. Поля files и ui необязательны; если изменений нет — files: []. Не используй markdown. Не изменяй .github, workflow/CI, публикационные скрипты, бинарные файлы и пути с ..; не добавляй вредоносный код.\n\n${fileContext}${truncationNote}`;
}
// GitHub OAuth Client IDs are public identifiers; never embed a client secret in the APK.
const githubClientId = import.meta.env.VITE_GITHUB_CLIENT_ID || 'Ov23liAsui14sqDa1JJH';
const initialFiles = [
  { path: 'index.html', content: `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Orbit — идеи становятся продуктами</title><style>*{box-sizing:border-box}body{margin:0;font-family:Inter,system-ui,sans-serif;color:#252333;background:radial-gradient(ellipse at 80% 25%,#e9e1ff,transparent 42%),#f8f7fc}.nav{height:68px;padding:0 7%;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #e8e5ef}.logo{font-weight:800;font-size:20px}.logo span{color:#8c70df}.links{display:flex;gap:28px;color:#797786;font-size:13px}.nav button,.cta{border:0;border-radius:9px;padding:11px 16px;background:#282432;color:#fff;font-weight:700}.hero{max-width:780px;margin:15vh auto 0;padding:24px;text-align:center}.eyebrow{font-size:11px;letter-spacing:.18em;font-weight:800;color:#8669d7}.hero h1{font-size:clamp(48px,8vw,92px);line-height:.96;letter-spacing:-.07em;margin:22px 0}.hero h1 span{color:#9072e4}.hero p{max-width:500px;margin:0 auto;color:#777482;line-height:1.8}.cta{display:inline-block;margin-top:28px;background:#8a6cde;padding:15px 20px}.features{display:flex;justify-content:center;gap:14px;margin-top:48px}.features article{min-width:145px;padding:16px;border:1px solid #e4deef;border-radius:12px;background:#ffffffa8;font-size:13px;font-weight:700}.features b{display:block;margin-bottom:6px;color:#8c70df;font-size:19px}</style></head><body><header class="nav"><div class="logo">Orbit<span>.</span></div><nav class="links"><span>Возможности</span><span>О проекте</span></nav><button>Войти</button></header><main class="hero"><div class="eyebrow">ВАШИ ИДЕИ — БЕЗ ГРАНИЦ</div><h1>Создавайте<br><span>что угодно.</span></h1><p>От первой идеи до готового приложения. Всё начинается с простого разговора.</p><button class="cta">Начать проект ↗</button><section class="features"><article><b>✦</b>Просто</article><article><b>◉</b>Свободно</article><article><b>↗</b>Ваше</article></section></main></body></html>` },
  { path: 'src/App.jsx', content: `import React from 'react';\n\nexport default function App() {\n  return (\n    <main className="app-shell">\n      <header className="topbar">\n        <span className="brand">Orbit</span>\n        <nav>\n          <a href="#features">Возможности</a>\n          <a href="#about">О проекте</a>\n        </nav>\n        <button className="login">Войти</button>\n      </header>\n      <section className="hero">\n        <p className="eyebrow">ВАШИ ИДЕИ — БЕЗ ГРАНИЦ</p>\n        <h1>Создавайте<br /><span>что угодно.</span></h1>\n        <p className="subhead">От первой идеи до готового приложения. Всё начинается с простого разговора.</p>\n        <button className="primary">Начать проект <span>↗</span></button>\n      </section>\n    </main>\n  );\n}` },
  { path: 'src/styles.css', content: `:root { font-family: Inter, sans-serif; color: #f8f9fc; background: #111318; }\n* { box-sizing: border-box; }\nbody { margin: 0; }\n.app-shell { min-height: 100vh; }\n.topbar { display:flex; align-items:center; justify-content:space-between; padding:24px 8%; }\n.brand { font-weight:800; letter-spacing:-.06em; font-size:24px; }\nnav { display:flex; gap:32px; }\na { color:#a9adbb; text-decoration:none; }\n.login,.primary { border:0; border-radius:12px; padding:13px 18px; font-weight:700; }\n.login { background:#242731; color:white; }\n.hero { max-width:800px; margin:15vh auto 0; padding:24px; text-align:center; }\n.eyebrow { color:#a78bfa; letter-spacing:.16em; font-size:11px; font-weight:800; }\nh1 { font-size:clamp(56px,10vw,112px); line-height:.95; letter-spacing:-.08em; margin:28px 0; }\nh1 span { color:#9a7cff; }\n.subhead { max-width:480px; margin:0 auto 34px; color:#a9adbb; line-height:1.7; }\n.primary { background:#9a7cff; color:#15121f; padding:16px 22px; }` },
  { path: 'package.json', content: `{"name":"orbit-app","version":"1.0.0","scripts":{"dev":"vite"},"dependencies":{"react":"^18.3.1"}}` },
  { path: 'README.md', content: `# Orbit\n\nИдеи становятся продуктами.\n\n## Запуск\n\n\`\`\`sh\nnpm install\nnpm run dev\n\`\`\`` }
];
const starterMessages = [];
const iconFor = (name) => name === 'App.jsx' ? <Code2 size={15}/> : name.endsWith('.css') ? <span className="css-icon">#</span> : <FileCode2 size={15}/>;
async function postOAuthForm(url, params) {
  const headers = { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' };
  if (Capacitor.isNativePlatform()) {
    const response = await CapacitorHttp.post({ url, headers, data: params.toString(), connectTimeout: 15000, readTimeout: 15000 });
    const data = typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
    if (response.status < 200 || response.status >= 300) throw new Error(data.error_description || `GitHub OAuth ${response.status}`);
    return data;
  }
  const response = await fetch(url, { method: 'POST', headers, body: params });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error_description || `GitHub OAuth ${response.status}`);
  return data;
}
function buildStaticPreview(indexHtml, files, owner='', repo='', branch='main', assets=[]) {
  const documentNode = new DOMParser().parseFromString(indexHtml, 'text/html');
  const findFile = (ref) => {
    const clean = decodeURIComponent((ref || '').split(/[?#]/)[0]).replace(/^\.\//, '').replace(/^\//, '');
    if (!clean || /^(https?:|data:|blob:|#)/i.test(ref || '')) return null;
    return files.find(f => f.path === clean) || files.find(f => f.path.endsWith(`/${clean}`)) || files.find(f => f.path.split('/').at(-1) === clean.split('/').at(-1));
  };
  const inlineAsset = ref => {
    const clean = decodeURIComponent((ref || '').split(/[?#]/)[0]).replace(/^\.\//, '').replace(/^\//, '');
    if (!clean || /^(https?:|data:|blob:|#)/i.test(ref || '')) return null;
    const local = findFile(ref);
    if (local && /\.svg$/i.test(local.path)) return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(local.content)}`;
    const asset = assets.find(item => item.path === clean || item.path.endsWith(`/${clean}`) || item.path.split('/').at(-1) === clean.split('/').at(-1));
    return asset?.dataUrl || null;
  };
  const moduleScripts = [...documentNode.querySelectorAll('script[type="module"]')];
  if (moduleScripts.length) return { ok:false, reason:'Не удалось выбрать локальную module-сборку для предпросмотра проекта.' };
  documentNode.querySelectorAll('img[src],source[src],audio[src],video[src],video[poster],link[rel~="icon"][href]').forEach(element => {
    for (const attribute of ['src', 'poster', 'href']) {
      const ref = element.getAttribute(attribute);
      if (!ref) continue;
      const dataUrl = inlineAsset(ref);
      if (dataUrl) element.setAttribute(attribute, dataUrl);
    }
  });
  documentNode.querySelectorAll('link[rel="stylesheet"]').forEach(link => {
    const cssFile = findFile(link.getAttribute('href'));
    if (cssFile) { const style = documentNode.createElement('style'); style.textContent = cssFile.content; link.replaceWith(style); }
    else if (!/^https:\/\//i.test(link.getAttribute('href') || '')) link.remove();
  });
  documentNode.querySelectorAll('script[src]').forEach(script => {
    const source = script.getAttribute('src') || '';
    const jsFile = findFile(source);
    if (jsFile && /\.m?js$/i.test(jsFile.path) && !/\.jsx?$/i.test(source)) { script.textContent = jsFile.content; script.removeAttribute('src'); }
    else script.remove();
  });
  documentNode.querySelectorAll('link[rel="modulepreload"]').forEach(el => el.remove());
  if (!documentNode.querySelector('meta[name="viewport"]')) { const meta=documentNode.createElement('meta');meta.name='viewport';meta.content='width=device-width,initial-scale=1';documentNode.head.prepend(meta); }
  if (owner && repo && !documentNode.querySelector('base')) { const base=documentNode.createElement('base');base.href=`https://raw.githubusercontent.com/${owner}/${repo}/${branch}/`;documentNode.head.prepend(base); }
  return { ok:true, html:'<!doctype html>\n'+documentNode.documentElement.outerHTML };
}

function App() {
  const [config, setConfig] = useState(() => ({ ...defaults, ...JSON.parse(localStorage.getItem('sborka-config') || '{}') }));
  const [gh, setGh] = useState(() => JSON.parse(localStorage.getItem('sborka-github') || '{"owner":"","repo":"","branch":"main"}'));
  const [apiKey, setApiKey] = useState(() => localStorage.getItem('sborka-key') || '');
  const [allowAgentUi, setAllowAgentUi] = useState(() => localStorage.getItem('sborka-agent-ui-autonomy') === 'true');
  const [apiStatus, setApiStatus] = useState({ state: 'unverified', message: 'Подключение ещё не проверялось' });
  const [modelCatalog, setModelCatalog] = useState([]);
  const [modelListStatus, setModelListStatus] = useState({state:'idle',message:'Загрузите модели из API или введите их ID вручную'});
  const [updateInfo, setUpdateInfo] = useState({ state: 'checking', message: 'Проверяю обновления…' });
  const [githubToken, setGithubToken] = useState(() => localStorage.getItem('sborka-gh-token') || '');
  const [githubRepos, setGithubRepos] = useState([]);
  const [deviceSession, setDeviceSession] = useState(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showReview, setShowReview] = useState(false);
  const [reviewPath, setReviewPath] = useState('');
  const [showApi, setShowApi] = useState(false);
  const [showGithub, setShowGithub] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);
  const [showGithubKey, setShowGithubKey] = useState(false);
  const [selectedFile, setSelectedFile] = useState('src/App.jsx');
  const [files, setFiles] = useState(() => readSavedLocalFiles(initialFiles));
  const [previewAssets, setPreviewAssets] = useState([]);
  const [builderUi, setBuilderUi] = useState(readSavedBuilderUi);
  const agentAccent = builderUi.theme.accent || DEFAULT_AGENT_ACCENT;
  const [previewHtml, setPreviewHtml] = useState(() => localStorage.getItem('sborka-local-files') ? '' : initialFiles.find(f=>f.path==='index.html')?.content || '');
  const [previewMode, setPreviewMode] = useState(() => localStorage.getItem('sborka-local-files') ? 'building' : 'sample');
  const [previewMessage, setPreviewMessage] = useState(() => localStorage.getItem('sborka-local-files') ? 'Подготавливаю локальный предпросмотр текущих файлов…' : 'Демонстрационная страница локального проекта');
  const previewBuildId = useRef(0);
  const [message, setMessage] = useState('');
  const [messages, setMessages] = useState(starterMessages);
  const [pending, setPending] = useState(null);
  const [pendingUi, setPendingUi] = useState(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [mobileMenu, setMobileMenu] = useState(false);
  const [mobilePanel, setMobilePanel] = useState('chat');
  const connectedRepo = gh.owner && gh.repo;
  const currentFile = pending?.files?.find(f => f.path === selectedFile) || files.find(f => f.path === selectedFile) || files[0];
  const editedFiles = pending?.files || [];
  const chatMessages = messages;

  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(''), 3600); return () => clearTimeout(t); } }, [toast]);
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--accent', agentAccent);
    root.style.setProperty('--agent-accent', agentAccent);
    root.style.setProperty('--density', builderUi.theme.density || 'normal');
    root.style.setProperty('--font-scale', String(builderUi.theme.fontScale || 1));
    root.dataset.density = builderUi.theme.density || 'normal';
  }, [agentAccent, builderUi.theme.density, builderUi.theme.fontScale]);
  useEffect(() => {
    try { localStorage.setItem(BUILDER_UI_STORAGE_KEY, JSON.stringify(builderUi)); } catch {}
  }, [builderUi]);
  useEffect(() => { if (files.length && !files.some(file => file.path === selectedFile)) setSelectedFile(files[0].path); }, [files, selectedFile]);
  useEffect(() => {
    if (localStorage.getItem('sborka-local-files')) void refreshProjectPreview(files);
    return () => { previewBuildId.current += 1; };
  }, []);
  useEffect(() => { checkForUpdates(false); }, []);
  useEffect(() => { if (githubToken) loadGithubRepos(githubToken).catch(e => setToast(`GitHub: ${e.message}`)); }, [githubToken]);
  useEffect(() => {
    if (!deviceSession) return;
    let stopped = false, timer, interval = deviceSession.interval || 5;
    const poll = async () => {
      if (stopped) return;
      if (Date.now() > deviceSession.expiresAt) { setDeviceSession(null); setToast('Код авторизации истёк. Запустите подключение ещё раз.'); return; }
      try {
        const body = new URLSearchParams({ client_id: githubClientId, device_code: deviceSession.deviceCode, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' });
        const data = await postOAuthForm('https://github.com/login/oauth/access_token', body);
        if (data.access_token) {
          localStorage.setItem('sborka-gh-token', data.access_token); setGithubToken(data.access_token); setDeviceSession(null); setToast('GitHub подключён');
          Browser.close().catch(()=>{}); return;
        }
        if (data.error === 'access_denied') { setDeviceSession(null); setToast('Авторизация GitHub отклонена'); return; }
        if (data.error === 'expired_token') { setDeviceSession(null); setToast('Код авторизации истёк. Попробуйте ещё раз.'); return; }
        if (data.error === 'slow_down') interval += 5;
      } catch { interval = Math.max(interval, 8); }
      if (!stopped) timer = setTimeout(poll, interval * 1000);
    };
    timer = setTimeout(poll, interval * 1000);
    return () => { stopped = true; clearTimeout(timer); };
  }, [deviceSession]);
  async function loadGithubRepos(token) {
    const response = await requestJson('https://api.github.com/user/repos?affiliation=owner,collaborator,organization_member&per_page=100&sort=pushed', { headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' } });
    if (response.status < 200 || response.status >= 300) throw new Error(`не удалось получить список репозиториев (${response.status})`);
    setGithubRepos(Array.isArray(response.payload) ? response.payload : []);
  }
  async function startGithubLogin() {
    if (!githubClientId) { setToast('В APK ещё не настроен GitHub OAuth Client ID'); return; }
    setAuthBusy(true);
    try {
      const body = new URLSearchParams({ client_id: githubClientId, scope: 'repo' });
      const data = await postOAuthForm('https://github.com/login/device/code', body);
      if (!data.device_code) throw new Error(data.error_description || 'GitHub не вернул код авторизации');
      const session = { deviceCode: data.device_code, userCode: data.user_code, verificationUri: data.verification_uri, interval: data.interval || 5, expiresAt: Date.now() + data.expires_in * 1000 };
      setDeviceSession(session); setToast('Откройте GitHub и подтвердите вход указанным кодом');
      await Browser.open({ url: session.verificationUri });
    } catch(e) { setToast(`Не удалось запустить вход через GitHub: ${e.message}`); }
    finally { setAuthBusy(false); }
  }
  function disconnectGithub() {
    localStorage.removeItem('sborka-gh-token'); localStorage.removeItem('sborka-github');
    setGithubToken(''); setGithubRepos([]); setGh({ owner: '', repo: '', branch: 'main' }); setDeviceSession(null);
    const localFiles = readSavedLocalFiles(initialFiles);
    setFiles(localFiles); setPreviewAssets([]); setSelectedFile(localFiles[0]?.path || ''); setPending(null); setPendingUi(null);
    const index = localFiles.find(file => file.path.toLowerCase() === 'index.html');
    if (index) void refreshProjectPreview(localFiles, {}, []);
    setToast('GitHub отключён; открыт локальный проект');
  }
  function chooseGithubRepo(fullName) {
    const repo = githubRepos.find(r => r.full_name === fullName);
    if (!repo) return;
    const next = { owner: repo.owner.login, repo: repo.name, branch: repo.default_branch || 'main' };
    setGh(next); localStorage.setItem('sborka-github', JSON.stringify(next)); setShowSettings(false); setShowGithub(false); setToast(`Загружаю ${repo.full_name}…`); loadRepo(next);
  }
  function saveSettings() {
    localStorage.setItem('sborka-config', JSON.stringify(config)); localStorage.setItem('sborka-key', apiKey);
    localStorage.setItem('sborka-github', JSON.stringify(gh)); localStorage.setItem('sborka-gh-token', githubToken);
    localStorage.setItem('sborka-agent-ui-autonomy', allowAgentUi ? 'true' : 'false');
    const applyQueuedUi = allowAgentUi && pendingUi;
    if (applyQueuedUi) { applyBuilderUiActions(pendingUi); setPendingUi(null); }
    setShowSettings(false); setShowApi(false); setShowGithub(false);
    setToast(applyQueuedUi ? 'Настройки сохранены; ожидавшие действия интерфейса применены' : 'Настройки сохранены на этом устройстве');
    if(!showGithub&&apiKey.trim()&&config.baseUrl.trim())loadAvailableModels();
  }
  function startNew() {
    if (busy) return;
    if ((pending?.files?.length || pendingUi) && !confirm('Есть неподтверждённые действия агента. Начать новый чат и отклонить их?')) return;
    setMessages([]); setPending(null); setPendingUi(null); setMessage(''); setMobilePanel('chat'); setMobileMenu(false);
  }
  function modelUrl() { return `${config.baseUrl.replace(/\/$/, '')}/chat/completions`; }
  async function loadAvailableModels() {
    if(!apiKey.trim()||!config.baseUrl.trim()){setModelListStatus({state:'error',message:'Сначала укажите базовый URL и API-ключ'});setApiStatus({state:'error',title:'Не хватает настроек',message:'Укажите URL шлюза и API-ключ.'});return;}
    setModelListStatus({state:'loading',message:'Запрашиваю /models — генерация токенов не выполняется…'});
    setApiStatus({state:'checking',title:'Проверка ключа',message:'Проверяю доступ к каталогу моделей без генерации…'});
    try{
      const headers={Accept:'application/json',Authorization:`Bearer ${apiKey.trim()}`};
      const url=`${config.baseUrl.replace(/\/$/,'')}/models`;
      let status,payload;
      if(Capacitor.isNativePlatform()){
        const response=await CapacitorHttp.get({url,headers,connectTimeout:15000,readTimeout:30000});
        status=response.status;payload=typeof response.data==='string'?JSON.parse(response.data):response.data;
      }else{
        const response=await fetch(url,{headers});status=response.status;const text=await response.text();try{payload=JSON.parse(text)}catch{payload={error:{message:text.slice(0,180)}};}
      }
      if(status===404){setModelCatalog([]);setModelListStatus({state:'unsupported',message:'Этот шлюз не поддерживает каталог /models; проверьте URL и введите ID вручную.'});setApiStatus({state:'unverified',title:'Проверка без токенов недоступна',message:'Эндпоинт /models не найден. Для проверки чата потребуется тестовый запрос.'});return;}
      if(status<200||status>=300){const e=providerHttpError(status,payload?.error?.message||payload?.message||'');setApiStatus({state:'error',title:e.title,message:e.message});throw e;}
      const models=(payload?.data||payload?.models||[]).map(item=>typeof item==='string'?item:item?.id).filter(id=>typeof id==='string'&&id.trim());
      if(!models.length){setModelCatalog([]);setModelListStatus({state:'unsupported',message:'Ключ принят, но шлюз не вернул список моделей. Введите точный ID модели вручную.'});setApiStatus({state:'verified',title:'Ключ принят без генерации',message:'GET /models ответил успешно. Доступ к генерации этим ключом отдельно не проверялся.'});return;}
      const unique=[...new Set(models)];
      const usable=unique.filter(id=>!/(embedding|embed|rerank|whisper|tts|audio|moderation)/i.test(id));
      const automaticModel=(usable.length?usable:unique)[0];
      setModelCatalog(unique);
      setConfig(prev=>({...prev,model:unique.includes(prev.model)?prev.model:automaticModel}));
      setModelListStatus({state:'loaded',message:`Ключ принят · найдено ${unique.length} моделей; выбрана ${unique.includes(config.model)?config.model:automaticModel}`});
      setApiStatus({state:'verified',title:'Ключ принят без генерации',message:`GET /models успешен. Автовыбрана ${unique.includes(config.model)?config.model:automaticModel}. Доступ к генерации отдельно не проверялся.`});
    }catch(e){setModelListStatus({state:'error',message:e.message||'Не удалось загрузить модели'});}
  }
  async function checkForUpdates(showMessage=true) {
    setUpdateInfo({state:'checking',message:'Проверяю GitHub Releases…'});
    try {
      const response=await requestJson('https://api.github.com/repos/AlfaGideon/konstTGminiapp2/releases/latest',{headers:{Accept:'application/vnd.github+json'}});
      if(response.status===404){const message='Релиз с обновлением пока не опубликован';setUpdateInfo({state:'none',message});if(showMessage)setToast(message);return;}
      if(response.status<200||response.status>=300)throw new Error(`GitHub API ${response.status}`);
      const release=response.payload,version=(release.tag_name||'').replace(/^v/i,'');
      if(!version)throw new Error('Не удалось определить версию релиза');
      const apk=(release.assets||[]).find(asset=>asset.name.toLowerCase().endsWith('.apk'));
      if(compareVersions(version,appVersion)>0){
        if(!apk)throw new Error(`В релизе ${version} не найден APK`);
        const message=`Доступна версия ${version}`;setUpdateInfo({state:'available',version,url:release.html_url,apkUrl:apk.browser_download_url,message});if(showMessage)setToast(`${message}. Скачайте APK и подтвердите установку Android.`);
      }else{const message=`Установлена актуальная версия ${appVersion}`;setUpdateInfo({state:'current',message});if(showMessage)setToast(message);}
    }catch(e){const message=`Проверка обновлений не удалась: ${e.message}`;setUpdateInfo({state:'error',message});if(showMessage)setToast(message);}
  }
  async function openUpdatePage(){if(!updateInfo.url)return;try{await Browser.open({url:updateInfo.url});}catch{window.open(updateInfo.url,'_blank','noopener,noreferrer');}}
  function invalidateApiStatus(clearModels=false) { setApiStatus({ state: 'unverified', message: 'Настройки изменены — проверьте подключение заново' }); if(clearModels){setModelCatalog([]);setModelListStatus({state:'idle',message:'Модели загрузятся из API без генерации токенов'});} }
  function handleApiKeyChange(value){const key=value.trim().replace(/^Bearer\s+/i,'');setApiKey(key);invalidateApiStatus(true);if(key.startsWith('sk-lch-')&&config.provider!=='Lachuga'){setConfig({...config,provider:'Lachuga',baseUrl:'https://lachuga.shop/api/llm/v1',model:''});setToast('Шлюз Lachuga распознан; после сохранения автоматически загрузим модели.');}}
  async function testApiConnection(){await loadAvailableModels();}
  function applyBuilderUiActions(rawActions, availableFiles = mergeFilesByPath(files, pending?.files || [])) {
    const actions = sanitizeUiActions(rawActions, availableFiles);
    const summaries = summarizeUiActions(actions);
    if (actions.theme || actions.widgets || actions.removeWidgets || actions.updateWidgets) {
      setBuilderUi(previous => ({
        theme: { ...previous.theme, ...(actions.theme || {}) },
        widgets: applyBuilderWidgetActions(previous.widgets, actions),
      }));
      if (actions.theme?.accent) {
        try { localStorage.setItem('sborka-ui-theme', JSON.stringify({ accent: actions.theme.accent })); } catch {}
      }
    }
    if (actions.selectedFile) {
      setSelectedFile(actions.selectedFile);
      if (!actions.panel) setMobilePanel('files');
    }
    if (actions.panel) setMobilePanel(actions.panel);
    if (actions.notification) setToast(actions.notification);
    else if (summaries.length) setToast(`Интерфейс обновлён: ${summaries.slice(0, 2).join(' · ')}`);
    return { actions, summaries };
  }
  function requestBuilderUiActions(rawActions, availableFiles = mergeFilesByPath(files, pending?.files || [])) {
    const actions = sanitizeUiActions(rawActions, availableFiles);
    const summaries = summarizeUiActions(actions);
    if (!summaries.length) return { actions: {}, summaries: [], pending: false };
    if (allowAgentUi) return { ...applyBuilderUiActions(actions, availableFiles), pending: false };
    setPendingUi(previous => {
      const merged = { ...(previous || {}), ...actions };
      if (previous?.theme || actions.theme) merged.theme = { ...(previous?.theme || {}), ...(actions.theme || {}) };
      if (previous?.widgets || actions.widgets) {
        const widgets = [...(previous?.widgets || [])];
        for (const widget of actions.widgets || []) {
          const index = widgets.findIndex(existing => existing.id === widget.id);
          if (index < 0) widgets.push(widget); else widgets[index] = widget;
        }
        merged.widgets = widgets;
      }
      if (previous?.removeWidgets || actions.removeWidgets || actions.widgets) {
        const removed = new Set(previous?.removeWidgets || []);
        for (const widget of actions.widgets || []) removed.delete(widget.id);
        for (const id of actions.removeWidgets || []) {
          removed.add(id);
          if (merged.widgets) merged.widgets = merged.widgets.filter(widget => widget.id !== id);
        }
        if (removed.size) merged.removeWidgets = [...removed]; else delete merged.removeWidgets;
      }
      if (previous?.updateWidgets || actions.updateWidgets) {
        const updates = [...(previous?.updateWidgets || [])];
        for (const update of actions.updateWidgets || []) {
          const index = updates.findIndex(existing => existing.id === update.id);
          if (index < 0) updates.push(update);
          else updates[index] = { ...updates[index], props: { ...updates[index].props, ...update.props } };
        }
        merged.updateWidgets = updates;
      }
      return merged;
    });
    return { actions, summaries, pending: true };
  }
  function confirmPendingUiActions() {
    if (!pendingUi) return;
    const result = applyBuilderUiActions(pendingUi, mergeFilesByPath(files, pending?.files || []));
    setPendingUi(null);
    setToast(result.summaries.length ? `Действия интерфейса применены: ${result.summaries.slice(0, 2).join(' · ')}` : 'Действия интерфейса применены');
  }
  function rejectPendingUiActions() {
    if (!pendingUi) return;
    setPendingUi(null);
    setToast('Действия интерфейса отклонены');
  }
  function setAgentUiPermission(enabled) {
    setAllowAgentUi(enabled);
    try { localStorage.setItem('sborka-agent-ui-autonomy', enabled ? 'true' : 'false'); } catch {}
    if (enabled && pendingUi) {
      const result = applyBuilderUiActions(pendingUi, mergeFilesByPath(files, pending?.files || []));
      setPendingUi(null);
      setToast(result.summaries.length ? `Разрешение сохранено; применено: ${result.summaries.slice(0, 2).join(' · ')}` : 'Разрешение сохранено; ожидавшее действие применено');
    } else {
      setToast(enabled ? 'AI может управлять интерфейсом без отдельного подтверждения' : 'Действия AI с интерфейсом будут запрашивать подтверждение');
    }
  }
  async function sendMessage(text = message) {
    const prompt = text.trim(); if (!prompt || busy) return;
    if (!apiKey) { setShowSettings(true); setShowApi(true); setToast('Сначала добавьте API-ключ модели'); return; }
    const explicitUiRequest = inferBuilderUiActions(prompt);
    const workingFiles = mergeFilesByPath(files, pending?.files || []);
    const previousPending = pending;
    setMessage(''); setBusy(true); setApiStatus({state:'checking',message:'Агент изучает проект и выполняет доступные действия…'});
    const next = [...chatMessages, { role: 'user', text: prompt, time: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) }];
    setMessages(next);
    const history = next.slice(-10).map(m => ({ role: m.role, content: m.text }));
    const repoLabel = connectedRepo ? `${gh.owner}/${gh.repo}@${gh.branch || 'main'}` : 'локальный проект';
    let requestMessages = [{ role: 'system', content: buildAgentSystemPrompt({ files: workingFiles, selectedFile, repoLabel }) }, ...history];
    let useTools = true, toolRounds = 0, answer = '', finalPayload = null;
    let toolProposals = [], rejectedProposals = [], agentActions = [], uiNeedsApproval = false;
    const readPaths = new Set();
    const uiSummaries = [];

    async function executeAgentTool(name, rawArguments) {
      let args = rawArguments;
      if (typeof args === 'string') {
        try { args = JSON.parse(args); } catch { return { error: 'Аргументы инструмента должны быть корректным JSON.' }; }
      }
      if (!args || typeof args !== 'object' || Array.isArray(args)) args = {};
      if (name === 'list_project_files') {
        agentActions.push(`Проверен список файлов (${workingFiles.length})`);
        return { files: workingFiles.map(file => ({ path: file.path, characters: file.content.length })), selectedFile };
      }
      if (name === 'read_project_file') {
        const path = normalizeProjectPath(args.path);
        const file = path && workingFiles.find(item => item.path === path);
        if (!file) return { error: 'Файл не найден в текущем загруженном проекте. Сначала вызови list_project_files.' };
        readPaths.add(path);
        agentActions.push(`Прочитан файл: ${path}`);
        const limit = 60_000;
        return { path, content: file.content.slice(0, limit), truncated: file.content.length > limit, totalCharacters: file.content.length };
      }
      if (name === 'propose_file_changes') {
        const validation = validateAgentFiles(args.files);
        rejectedProposals.push(...validation.rejected);
        if (!validation.files.length) return { error: validation.rejected.join('; ') || 'Нет допустимых изменений.' };
        toolProposals = mergeFilesByPath(toolProposals, validation.files);
        agentActions.push(`Подготовлены изменения: ${validation.files.map(file => file.path).join(', ')}`);
        return { accepted: validation.files.map(file => file.path), requiresUserReview: true, rejected: validation.rejected };
      }
      if (name === 'update_builder_ui') {
        const result = requestBuilderUiActions(args, workingFiles);
        uiNeedsApproval ||= result.pending;
        uiSummaries.push(...result.summaries);
        agentActions.push(...result.summaries.map(summary => result.pending ? `Ожидает подтверждения: ${summary}` : summary));
        return { status: result.pending ? 'awaiting_user_confirmation' : 'applied', actions: result.actions, supportedActions: ['theme.accent', 'theme.density', 'theme.fontScale', 'widgets', 'removeWidgets', 'updateWidgets', 'panel', 'selectedFile', 'notification'] };
      }
      return { error: `Неизвестный инструмент: ${name}` };
    }

    if (explicitUiRequest) {
      const explicitResult = requestBuilderUiActions(explicitUiRequest, workingFiles);
      uiNeedsApproval ||= explicitResult.pending;
      uiSummaries.push(...explicitResult.summaries);
      agentActions.push(...explicitResult.summaries.map(summary => explicitResult.pending ? `Ожидает подтверждения: ${summary}` : summary));
    }

    try {
      while (true) {
        const requestBody = {
          model: config.model,
          messages: requestMessages,
          temperature: 0.25,
          ...(useTools ? { tools: AGENT_TOOLS, tool_choice: 'auto' } : {}),
        };
        let result;
        try {
          result = await requestJson(modelUrl(), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
            body: requestBody,
            connectTimeout: 15000,
            readTimeout: 60000,
          });
          if (result.status < 200 || result.status >= 300) {
            throw providerHttpError(result.status, result.payload?.error?.message || result.payload?.message || '');
          }
        } catch (error) {
          if (useTools && supportsAgentToolsError(error)) {
            useTools = false;
            requestMessages = [{ role: 'system', content: buildAgentSystemPrompt({ files: workingFiles, selectedFile, repoLabel, includeFileContents: true }) }, ...history];
            continue;
          }
          throw error;
        }

        const assistantMessage = result.payload?.choices?.[0]?.message;
        if (!assistantMessage) {
          const detail = result.payload?.error?.message || 'API не вернул сообщение модели';
          if (useTools && supportsAgentToolsError({ status: 400, message: detail })) {
            useTools = false;
            requestMessages = [{ role: 'system', content: buildAgentSystemPrompt({ files: workingFiles, selectedFile, repoLabel, includeFileContents: true }) }, ...history];
            continue;
          }
          throw new Error(detail);
        }
        finalPayload = result.payload;
        const legacyCall = assistantMessage.function_call;
        const calls = Array.isArray(assistantMessage.tool_calls) ? assistantMessage.tool_calls : (legacyCall ? [{ id: `legacy-${toolRounds}`, function: legacyCall }] : []);
        if (calls.length) {
          if (toolRounds >= 6) throw new Error('Агент сделал слишком много шагов подряд. Уточните задачу и попробуйте ещё раз.');
          toolRounds += 1;
          const normalizedCalls = calls.map((call, index) => ({ ...call, id: call.id || `agent-call-${toolRounds}-${index}` }));
          requestMessages.push({ role: 'assistant', content: assistantMessage.content || null, tool_calls: normalizedCalls });
          for (const [index, call] of normalizedCalls.entries()) {
            const fn = call.function || {};
            const output = index < 8 ? await executeAgentTool(fn.name, fn.arguments) : { error: 'За один шаг можно выполнить не более восьми действий.' };
            requestMessages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(output) });
          }
          continue;
        }
        answer = typeof assistantMessage.content === 'string'
          ? assistantMessage.content
          : Array.isArray(assistantMessage.content)
            ? assistantMessage.content.map(part => part?.text || '').join('\n')
            : '';
        break;
      }

      const parsed = parseAgentResponse(answer);
      if (!parsed.message && !parsed.files.length && !parsed.ui && !toolProposals.length && !agentActions.length) {
        throw new Error('API вернул пустой ответ; проверьте доступность выбранной модели');
      }
      const validation = validateAgentFiles(parsed.files);
      rejectedProposals.push(...validation.rejected);
      const newProposals = mergeFilesByPath(toolProposals, validation.files);
      const proposals = mergeFilesByPath(previousPending?.files || [], newProposals);
      const uiResult = parsed.ui ? requestBuilderUiActions(parsed.ui, workingFiles) : { summaries: [], pending: false };
      uiNeedsApproval ||= uiResult.pending;
      uiSummaries.push(...uiResult.summaries);
      agentActions.push(...uiResult.summaries.map(summary => uiResult.pending ? `Ожидает подтверждения: ${summary}` : summary));
      const inferredUi = uiSummaries.length ? null : inferBuilderUiActions(prompt);
      if (inferredUi) {
        const inferredResult = requestBuilderUiActions(inferredUi, workingFiles);
        uiNeedsApproval ||= inferredResult.pending;
        uiSummaries.push(...inferredResult.summaries);
        agentActions.push(...inferredResult.summaries.map(summary => inferredResult.pending ? `Ожидает подтверждения: ${summary}` : summary));
      }
      const uniqueActions = [...new Set(agentActions)];
      const fallbackMessage = newProposals.length
        ? `Подготовил изменения в ${newProposals.length} файл(а). Проверьте их перед сохранением.`
        : uiNeedsApproval
          ? `Запросил изменение интерфейса: ${[...new Set(uiSummaries)].slice(0, 3).join(' · ')}`
          : uiSummaries.length
            ? `Готово: ${[...new Set(uiSummaries)].slice(0, 3).join(' · ')}`
            : readPaths.size
              ? `Проверил проект: ${[...readPaths].join(', ')}.`
              : 'Готово.';
      const expectsFileChange = !explicitUiRequest && /(?:измени|добавь|исправь|создай|удали|перепиши|обнови|переделай|внеси правк|change|add|fix|create|edit)/i.test(prompt);
      const missingProposalNotice = expectsFileChange && !newProposals.length && !uiSummaries.length
        ? '\n\nИзменения не применены: модель не вернула файл для проверки, поэтому кнопка подтверждения не создана. Уточните путь файла или проверьте поддержку function calling/JSON у провайдера.'
        : '';
      const responseText = [parsed.message || fallbackMessage, uiNeedsApproval ? '\n\nИзменение пока не применено — подтвердите или отклоните его в панели ниже.' : '', missingProposalNotice, rejectedProposals.length ? `\n\nНекоторые изменения отклонены проверкой безопасности: ${rejectedProposals.join('; ')}` : ''].join('');
      const time = new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
      setApiStatus({state:'verified',message:`Последний запрос выполнен · ${finalPayload?.model || config.model}`});
      setMessages([...next, { role: 'assistant', text: responseText, time, files: newProposals.map(file => file.path), agentActions: uniqueActions }]);
      if (newProposals.length) {
        setPending({ message: parsed.message || 'Подготовил изменения.', files: proposals });
        setSelectedFile(newProposals[0].path);
      }
    } catch (e) {
      setApiStatus({state:'error',title:e.title||'Ошибка соединения',message:e.message});
      setMessages([...next, { role: 'assistant', text: `Не удалось выполнить запрос агента: ${e.message}. Проверьте ключ, адрес API и подключение.`, time: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }), error: true }]);
    } finally { setBusy(false); }
  }
  async function refreshProjectPreview(projectFiles, repoConfig = {}, projectAssets = previewAssets) {
    const buildId = ++previewBuildId.current;
    setPreviewHtml('');
    const rootIndex = projectFiles.find(file => file.path.toLowerCase() === 'index.html');
    if (!rootIndex) {
      setPreviewMode('missing');
      setPreviewMessage('В загруженных файлах проекта не найден корневой index.html.');
      return;
    }
    const indexDocument = new DOMParser().parseFromString(rootIndex.content, 'text/html');
    const hasModuleEntry = indexDocument.querySelector('script[type="module"]');
    if (hasModuleEntry) {
      setPreviewMode('building');
      setPreviewMessage('Собираю React/Vite-модули из текущих файлов проекта…');
      try {
        const built = await buildLiveProjectPreview(rootIndex.content, projectFiles, { version: appVersion, assets: projectAssets });
        if (buildId !== previewBuildId.current) return;
        setPreviewHtml(built.html);
        setPreviewMode('live');
        setPreviewMessage(`Live preview из локальных файлов · ${built.entry}`);
      } catch (error) {
        if (buildId !== previewBuildId.current) return;
        setPreviewMode('error');
        setPreviewMessage(`Не удалось собрать локальный предпросмотр: ${String(error?.message || error).slice(0, 280)}`);
      }
      return;
    }
    try {
      const result = buildStaticPreview(rootIndex.content, projectFiles, repoConfig.owner || '', repoConfig.repo || '', repoConfig.branch || 'main', projectAssets);
      if (buildId !== previewBuildId.current) return;
      if (result.ok) {
        setPreviewHtml(result.html);
        setPreviewMode('static');
        setPreviewMessage('Локальный предпросмотр index.html из текущих файлов');
      } else {
        setPreviewMode('error');
        setPreviewMessage(result.reason);
      }
    } catch (error) {
      if (buildId !== previewBuildId.current) return;
      setPreviewMode('error');
      setPreviewMessage(`Не удалось подготовить предпросмотр: ${String(error?.message || error).slice(0, 280)}`);
    }
  }
  async function loadRepo(repoConfig=gh, openFiles=true) {
    if (!githubToken || !repoConfig.owner || !repoConfig.repo) { setShowSettings(true); setShowGithub(true); return; }
    previewBuildId.current += 1; setBusy(true); setPreviewHtml(''); setPreviewMode('loading'); setPreviewMessage(`Загружаю ${repoConfig.owner}/${repoConfig.repo} из GitHub…`);
    try {
      const headers = { Authorization: `Bearer ${githubToken}`, Accept: 'application/vnd.github+json' };
      const base = `https://api.github.com/repos/${encodeURIComponent(repoConfig.owner)}/${encodeURIComponent(repoConfig.repo)}`;
      const treeResponse = await requestJson(`${base}/git/trees/${encodeURIComponent(repoConfig.branch || 'main')}?recursive=1`, { headers });
      if (treeResponse.status < 200 || treeResponse.status >= 300) throw new Error(`GitHub API ${treeResponse.status}`);
      const list = (treeResponse.payload.tree || [])
        .filter(file => file.type === 'blob' && /\.(?:[cm]?[jt]sx?|css|html|json|md|svg|txt|xml|png|jpe?g|gif|webp|avif|ico|woff2?|ttf|eot)$/i.test(file.path) && !/(?:package-lock|pnpm-lock|yarn\.lock)\./i.test(file.path))
        .sort((left, right) => {
          const rank = path => path === 'index.html' ? 0 : path === 'package.json' ? 1 : path.startsWith('src/') ? 2 : 3;
          return rank(left.path) - rank(right.path) || left.path.localeCompare(right.path);
        })
        .slice(0, 100);
      const loaded = await Promise.all(list.map(async file => {
        const response = await requestJson(`${base}/contents/${file.path.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(repoConfig.branch || 'main')}`, { headers });
        if (response.status < 200 || response.status >= 300) return null;
        const blob = response.payload;
        if (typeof blob.content !== 'string' || blob.encoding !== 'base64') return null;
        const base64 = blob.content.replace(/\n/g, '');
        const extension = file.path.slice(file.path.lastIndexOf('.')).toLowerCase();
        const assetMime = {
          '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
          '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon', '.woff': 'font/woff',
          '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.eot': 'application/vnd.ms-fontobject',
        }[extension];
        if (assetMime) return { previewAsset: true, path: file.path, dataUrl: `data:${assetMime};base64,${base64}` };
        const bytes = Uint8Array.from(atob(base64), character => character.charCodeAt(0));
        return { path: file.path, content: new TextDecoder().decode(bytes) };
      }));
      const loadedFiles = loaded.filter(Boolean);
      const projectFiles = loadedFiles.filter(file => !file.previewAsset);
      const projectAssets = [];
      let previewAssetBytes = 0;
      for (const asset of loadedFiles.filter(file => file.previewAsset)) {
        const assetBytes = Math.ceil((asset.dataUrl.length - asset.dataUrl.indexOf(',') - 1) * 0.75);
        if (projectAssets.length >= 40 || assetBytes > 4_000_000 || previewAssetBytes + assetBytes > 10_000_000) continue;
        projectAssets.push(asset);
        previewAssetBytes += assetBytes;
      }
      if (!projectFiles.length) throw new Error('Не удалось загрузить текстовые файлы репозитория');
      setFiles(projectFiles); setPreviewAssets(projectAssets); setSelectedFile(projectFiles[0].path);
      void refreshProjectPreview(projectFiles, repoConfig, projectAssets);
      setToast(`Загружено ${projectFiles.length} файлов проекта`); if (openFiles) setMobilePanel('files');
    } catch (e) { setPreviewMode('error'); setPreviewMessage(`Не удалось загрузить выбранный репозиторий: ${e.message}. Проверьте доступ и попробуйте ещё раз.`); setToast(`GitHub: ${e.message}`); } finally { setBusy(false); }
  }
  function saveLocalChanges() {
    if (!pending?.files?.length) return;
    const changes = pending.files;
    const nextFiles = mergeFilesByPath(files, changes);
    setFiles(nextFiles);
    setSelectedFile(changes[0].path);
    setPending(null); setShowReview(false);
    let persisted = true;
    try { localStorage.setItem('sborka-local-files', JSON.stringify(nextFiles)); } catch { persisted = false; }
    void refreshProjectPreview(nextFiles);
    setToast(persisted ? `Сохранено локально: ${changes.length} файл(а); предпросмотр обновляется` : 'Изменения применены до закрытия приложения, но память устройства заполнена — локально сохранить их не удалось.');
  }
  async function publishChanges() {
    if (!pending?.files?.length || !githubToken || !connectedRepo) { setShowSettings(true); setShowGithub(true); return; }
    if (!confirm(`Опубликовать ${pending.files.length} файл(а) в ${gh.owner}/${gh.repo}, ветка ${gh.branch}? Будет создан коммит.`)) return;
    setBusy(true);
    try {
      const headers = { Authorization: `Bearer ${githubToken}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json', 'X-GitHub-Api-Version': '2022-11-28' };
      const base = `https://api.github.com/repos/${encodeURIComponent(gh.owner)}/${encodeURIComponent(gh.repo)}`;
      const branchRes = await requestJson(`${base}/git/ref/heads/${encodeURIComponent(gh.branch)}`, { headers });
      if (branchRes.status < 200 || branchRes.status >= 300) throw new Error(`Не удалось прочитать ветку: ${branchRes.status}`);
      const branch = branchRes.payload;
      const commitRes = await requestJson(`${base}/git/commits/${branch.object.sha}`, { headers });
      if (commitRes.status < 200 || commitRes.status >= 300) throw new Error('Не удалось получить HEAD коммит');
      const latest = commitRes.payload;
      const treeItems = [];
      for (const file of pending.files) {
        const safePath = normalizeProjectPath(file.path);
        if (!safePath) throw new Error(`Некорректный путь к файлу: ${file.path}`);
        const blobRes = await requestJson(`${base}/git/blobs`, { method: 'POST', headers, body: { content: file.content, encoding: 'utf-8' } });
        if (blobRes.status < 200 || blobRes.status >= 300) throw new Error(`Не удалось подготовить ${safePath}`);
        treeItems.push({ path: safePath, mode: '100644', type: 'blob', sha: blobRes.payload.sha });
      }
      const treeRes = await requestJson(`${base}/git/trees`, { method: 'POST', headers, body: { base_tree: latest.tree.sha, tree: treeItems } });
      if (treeRes.status < 200 || treeRes.status >= 300) throw new Error('Не удалось собрать git tree');
      const newCommitRes = await requestJson(`${base}/git/commits`, { method: 'POST', headers, body: { message: 'AI: update project from Sborka', tree: treeRes.payload.sha, parents: [latest.sha] } });
      if (newCommitRes.status < 200 || newCommitRes.status >= 300) throw new Error('GitHub не создал коммит');
      const newCommit = newCommitRes.payload;
      const refRes = await requestJson(`${base}/git/refs/heads/${encodeURIComponent(gh.branch)}`, { method: 'PATCH', headers, body: { sha: newCommit.sha } });
      if (refRes.status < 200 || refRes.status >= 300) throw new Error(`Коммит создан, но ветка не обновлена (${refRes.status})`);
      const publishedFiles = mergeFilesByPath(files, pending.files);
      setFiles(publishedFiles);
      void refreshProjectPreview(publishedFiles, { owner: gh.owner, repo: gh.repo, branch: gh.branch || 'main' });
      setPending(null); setShowReview(false); setToast('Изменения опубликованы в GitHub; предпросмотр обновляется');
    } catch (e) { setToast(e.message); } finally { setBusy(false); }
  }
  const Sidebar = () => <aside className={`sidebar ${mobileMenu ? 'mobile-open' : ''}`}>
    <div className="side-top"><a className="wordmark" href="#"><span className="brand-mark"><img src="/icons/icon-192.png" alt=""/></span> сборка<span className="brand-dot">.</span></a><button className="icon-btn mobile-close" onClick={()=>setMobileMenu(false)}><X size={18}/></button></div>
    <button className="new-chat" onClick={startNew}><Plus size={16}/> Новый чат <span className="shortcut">⌘ K</span></button>
    <div className="side-label">ПРОЕКТ</div>
    <button className="project-row" onClick={()=>setMobilePanel('files')}><span className="project-icon"><Code2 size={16}/></span><span className="project-label"><strong>Orbit</strong><small>{connectedRepo ? `${gh.owner}/${gh.repo}` : 'Локальный проект'}</small></span><ChevronDown size={15} className="muted-icon"/></button>
    <div className="side-label history-label">ИСТОРИЯ <button className="tiny-add" onClick={startNew}><Plus size={14}/></button></div>
    <div className="history-list"><button className="history-item active"><MessageSquare size={14}/><span>Блок с возможностями</span><span className="history-dot"/></button><button className="history-item" onClick={()=>setToast('История появится после сохранения чата')}><MessageSquare size={14}/><span>Первые шаги с проектом</span></button></div>
    <div className="side-bottom"><div className={`update-card ${updateInfo.state}`}><div className="update-card-copy"><RefreshCw size={15}/><span><b>Обновления приложения</b><small>{updateInfo.message}</small></span></div>{updateInfo.state==='available'?<button onClick={openUpdatePage}><Download size={13}/> Скачать {updateInfo.version}</button>:<button onClick={()=>checkForUpdates(true)} disabled={updateInfo.state==='checking'}>{updateInfo.state==='checking'?<LoaderCircle className="spin" size={13}/>:<RefreshCw size={13}/>} Проверить</button>}{updateInfo.state==='available'&&<small className="update-install-note">После загрузки Android попросит подтвердить установку.</small>}</div><div className="storage-note"><ShieldCheck size={16}/><span><b>Ваш код под контролем</b><small>Перед публикацией вы проверяете каждое изменение.</small></span></div><button className="profile-row" onClick={()=>{setMobileMenu(false);setShowSettings(true);setShowApi(true)}}><div className="avatar">С</div><span><b>Настройки AI-модели</b><small>API-адрес · модель · ключ</small></span><MoreHorizontal size={18}/></button></div>
  </aside>;
  return <div className="app-frame">
    <Sidebar/>{mobileMenu && <button className="scrim" onClick={()=>setMobileMenu(false)} aria-label="Закрыть меню"/>}
    <main className="workspace">
      <header className="topbar"><div className="top-left"><button className="icon-btn menu-trigger" onClick={()=>setMobileMenu(true)}><Menu size={19}/></button><span className="crumb">Мои проекты</span><ChevronRight size={14} className="muted-icon"/><span className="crumb current">Orbit</span><span className="top-branch"><GitBranch size={13}/>{gh.branch || 'main'}</span></div>
        <div className="top-actions"><button className={`repo-pill ${connectedRepo&&githubToken ? 'is-connected' : ''}`} onClick={()=>connectedRepo&&githubToken ? loadRepo() : (setShowSettings(true), setShowGithub(true))}><Github size={15}/><span>{connectedRepo&&githubToken ? `${gh.owner}/${gh.repo}` : 'Подключить GitHub'}</span>{connectedRepo&&githubToken ? <span className="connected-dot"/> : <ArrowRight size={13}/>}</button><button className="settings-btn" onClick={()=>setShowSettings(true)}><Settings2 size={16}/><span>Настройки</span></button><div className="top-avatar">С</div></div>
      </header>
      <div className={`main-grid panel-${mobilePanel}`}>
        <section className="file-panel"><div className="panel-head"><div><h3>Файлы проекта</h3><span>{files.length} файла</span></div><button className="icon-btn" title="Обновить из GitHub" onClick={loadRepo}><Cloud size={16}/></button></div>
          <div className="tree"><div className="tree-folder"><ChevronDown size={14}/><span>⌁</span><b>orbit</b></div>{files.map(f=><button key={f.path} className={`file-row ${selectedFile===f.path?'selected':''}`} onClick={()=>setSelectedFile(f.path)}>{iconFor(f.path.split('/').at(-1))}<span>{f.path.split('/').at(-1)}</span>{pending?.files?.some(x=>x.path===f.path)&&<i/>}</button>)}</div>
          <button className="add-file" onClick={()=>setToast('Попросите AI создать файл в чате')}><FilePlus2 size={15}/> Создать файл</button>
          <div className="tree-bottom"><div className="tree-status"><span className={connectedRepo&&githubToken?'green-dot':'amber-dot'}/> {pending?.files?.length?'Есть изменения для проверки':connectedRepo&&githubToken?'GitHub подключён':'Локальный пример'}</div><button onClick={()=>setMobilePanel('chat')}><History size={14}/> История изменений</button></div>
          <div className="mobile-code-view"><div className="mobile-code-toolbar"><div><span>ФАЙЛ ПРОЕКТА</span><select aria-label="Выбрать файл" value={selectedFile} onChange={e=>setSelectedFile(e.target.value)}>{files.map(f=><option key={f.path} value={f.path}>{f.path}</option>)}</select></div><button onClick={()=>{setMessage(`Измени файл ${selectedFile}: `);setMobilePanel('chat')}}><Sparkles size={14}/> Изменить через AI</button></div><pre>{currentFile?.content || 'Выберите файл проекта'}</pre></div>
        </section>
        <section className="conversation-panel"><div className="chat-head"><div><span className="ai-badge"><Sparkles size={14}/></span><div><h2>AI-конструктор</h2><p>Создаём вместе, публикуете вы</p></div></div><div className="chat-head-actions"><span className="model-tag" title={apiStatus.message}><span className={`model-dot ${apiStatus.state}`}/>{config.model}</span><button className="icon-btn" onClick={()=>setShowSettings(true)} title="Настройки модели"><MoreHorizontal size={18}/></button></div></div>
          <div className="messages" id="messages">
            <BuilderWidgetSlot widgets={builderUi.widgets} slot="chat-messages-top"/>
            {chatMessages.length===0 && <div className="welcome"><div className="welcome-orbit"><span/><Sparkles size={19}/></div><span className="eyebrow">ВАША ИДЕЯ. ВАШ КОД.</span><h1>Что будем<br/><em>создавать?</em></h1><p>Попросите прочитать файл проекта, подготовить код на проверку или изменить акцент и открыть нужную вкладку приложения.</p><div className="suggestions"><button onClick={()=>sendMessage('Добавь на главную страницу блок с тремя преимуществами продукта')}><Sparkles size={14}/> Добавить блок возможностей <ArrowRight size={13}/></button><button onClick={()=>sendMessage('Сделай дизайн страницы современным и адаптивным для телефона')}><Zap size={14}/> Улучшить мобильную версию <ArrowRight size={13}/></button></div><div className="trust-note"><LockKeyhole size={13}/> Изменения не попадут в GitHub без вашего подтверждения</div></div>}
            {chatMessages.map((m,i)=><div className={`message ${m.role} ${m.error?'error':''}`} key={i}><div className="message-icon">{m.role==='assistant'?<Sparkles size={14}/>:<span>С</span>}</div><div className="message-content"><div className="message-meta"><b>{m.role==='assistant'?'Сборка AI':'Вы'}</b><span>{m.time}</span></div><p>{m.text}</p>{m.files?.length>0&&<div className="changed-card"><div className="changed-title"><span><FileCode2 size={14}/> Изменения готовы</span><small>{m.files.length} файла</small></div>{m.files.map(f=><button key={f} className="changed-file" onClick={()=>{setSelectedFile(f);setMobilePanel('files')}}>{iconFor(f.split('/').at(-1))}<span>{f}</span><span className="diff-count">+{pending?.files?.find(x=>x.path===f)?.content?.split('\n').length || 12}</span></button>)}<div className="review-hint"><ShieldCheck size={13}/> Проверьте код перед публикацией</div></div>}{m.agentActions?.length>0&&<div className="agent-action-log"><b><Check size={12}/> Действия агента</b>{m.agentActions.slice(0,4).map((action,index)=><span key={`${index}-${action}`}>{action}</span>)}</div>}{m.error&&<button className="retry-button" onClick={()=>sendMessage('Повтори последнее действие')}>Повторить</button>}</div></div>)}
            {busy&&<div className="message assistant"><div className="message-icon"><Sparkles size={14}/></div><div className="thinking"><span className="thinking-dots"><i/><i/><i/></span><span>Анализирую проект и готовлю решение…</span></div></div>}
            <div className="bottom-anchor"/>
          </div>
          <div className="composer-wrap"><BuilderWidgetSlot widgets={builderUi.widgets} slot="composer-above"/><div className="composer"><textarea value={message} onChange={e=>setMessage(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();sendMessage()}}} placeholder="Опишите, что хотите изменить…" rows="1"/><div className="composer-tools"><div className="composer-left"><button className="tool-button" onClick={()=>setToast('Вводите запрос обычным языком — AI подготовит код')}><Plus size={16}/></button><span className="safe-label"><LockKeyhole size={12}/> Безопасный режим</span></div><div className="composer-right"><span className="enter-hint">Enter ↵</span><button className="send-button" onClick={()=>sendMessage()} disabled={!message.trim()||busy}><ArrowUp size={17}/></button></div></div></div><div className="composer-caption">AI может ошибаться. Проверяйте предлагаемый код перед публикацией.</div></div>
        </section>
        <section className="preview-panel"><div className="preview-head"><div className="preview-heading"><div className="preview-icon"><Eye size={14}/></div><div><h3>Предпросмотр проекта</h3><span>{previewMessage}</span></div></div><div className="preview-tools"><button className="device-button active" title="Предпросмотр"><div className="monitor-icon"/></button><button className="icon-btn" onClick={()=>connectedRepo?loadRepo():refreshProjectPreview(files)} title="Пересобрать предпросмотр текущих файлов"><RefreshCw size={15}/></button></div></div>
          <div className="preview-browser"><div className="browser-top"><div className="window-dots"><i/><i/><i/></div><div className="browser-url"><LockKeyhole size={10}/>{previewMode==='live'?`Локальный bundle · ${connectedRepo?`${gh.owner}/${gh.repo}`:'проект'}`:previewMode==='building'?'Сборка локального предпросмотра…':connectedRepo?`${gh.owner}/${gh.repo} · текущие файлы`:'Локальный проект · текущие файлы'}</div><MoreHorizontal size={15}/></div><div className={`browser-content ${previewHtml?'has-preview':'empty-preview'}`}>{previewHtml?<iframe className="live-preview-frame" srcDoc={previewHtml} title="Live preview из текущих файлов проекта" sandbox="allow-scripts" referrerPolicy="no-referrer"/>:<div className="preview-empty"><div className="preview-empty-icon">{previewMode==='building'?<LoaderCircle className="spin" size={20}/>:<Code2 size={20}/>}</div><h3>{previewMode==='building'?'Собираю live preview…':previewMode==='error'?'Не удалось подготовить предпросмотр':previewMode==='missing'?'Нет index.html':'Предпросмотр пока недоступен'}</h3><p>{previewMessage}</p>{connectedRepo&&previewMode!=='loading'&&<button onClick={loadRepo}><Cloud size={14}/> Проверить репозиторий</button>}</div>}</div></div>
          <div className="preview-foot"><span><span className={['missing','error'].includes(previewMode)?'amber-dot':'green-dot'}/>{previewMode==='live'?'Live preview · React/Vite':previewMode==='static'?'Live preview · HTML':previewMode==='sample'?'Пример проекта':previewMode==='building'||previewMode==='loading'?'Сборка…':previewMode==='missing'?'Нет index.html':previewMode==='error'?'Ошибка предпросмотра':'Live preview'}</span><button onClick={()=>connectedRepo&&setMobilePanel('files')}><GitBranch size={13}/> {gh.branch || 'main'}</button></div>
          <div className="activity-card"><div className="activity-title"><span><Activity size={14}/> Активность</span><button onClick={()=>setToast('Последние изменения проекта появятся здесь')}><MoreHorizontal size={17}/></button></div><div className="activity-empty"><div className="activity-symbol"><GitPullRequest size={16}/></div><p>Здесь появятся ваши изменения</p><small>Каждый одобренный коммит будет в истории</small></div></div>
          <div className="publish-card"><div className="publish-card-top"><span className="publish-icon"><Github size={15}/></span><span><b>Ваш код. Ваш репозиторий.</b><small>AI не публикует без вашего согласия</small></span></div><button className="publish-card-button" onClick={()=>connectedRepo ? loadRepo() : (setShowSettings(true), setShowGithub(true))}>{connectedRepo?'Синхронизировать проект':'Подключить GitHub'} <ArrowRight size={14}/></button></div>
        </section>
      </div>
      {pendingUi&&<div className="agent-ui-consent-bar"><div className="agent-ui-consent-icon"><Sparkles size={15}/></div><div className="agent-ui-consent-copy"><b>Агент просит изменить интерфейс</b><span>{summarizeUiActions(pendingUi).join(' · ') || 'Действие с интерфейсом'}</span></div><button className="agent-ui-approve" onClick={confirmPendingUiActions}><Check size={14}/> Подтвердить</button><button className="agent-ui-reject" onClick={rejectPendingUiActions}><X size={14}/> Отклонить</button></div>}
      {pending?.files?.length>0&&<div className={`review-bar ${pendingUi?'with-ui-consent':''}`}><div className="review-bar-icon"><Sparkles size={15}/></div><div className="review-bar-text"><b>Есть изменения на проверку</b><span>{pending.files.length} файл{pending.files.length===1?'':'а'} · {connectedRepo?'Не опубликовано':'Ещё не сохранено'}</span></div><button className="review-button" onClick={()=>{setReviewPath(pending.files[0].path);setShowReview(true)}}><Eye size={14}/> Посмотреть</button><button className="discard-button" onClick={()=>{setPending(null);setToast('Предложение отклонено')}} title="Отклонить"><Trash2 size={15}/></button><button className="commit-button" disabled={busy} onClick={()=>{setReviewPath(pending.files[0].path);setShowReview(true)}}>{connectedRepo?<Github size={14}/>:<Check size={14}/>} {connectedRepo?'Проверить и отправить':'Проверить изменения'}</button></div>}
    </main>
    {showReview&&pending&&<div className="modal-backdrop review-backdrop" onClick={()=>setShowReview(false)}><div className="review-modal" onClick={e=>e.stopPropagation()}><div className="review-modal-head"><div><span className="modal-icon"><ShieldCheck size={17}/></span><div><h2>Проверьте изменения</h2><p>{connectedRepo?'Ничего не попадёт в GitHub, пока вы не подтвердите':'Изменения сохранятся в локальном проекте только после вашего подтверждения'}</p></div></div><button className="icon-btn" onClick={()=>setShowReview(false)}><X size={18}/></button></div><div className="review-file-tabs">{pending.files.map(f=><button key={f.path} className={reviewPath===f.path?'selected':''} onClick={()=>setReviewPath(f.path)}>{iconFor(f.path.split('/').at(-1))}{f.path}</button>)}</div>{(()=>{const change=pending.files.find(f=>f.path===reviewPath)||pending.files[0];const original=files.find(f=>f.path===change.path)?.content||'';return <div className="code-review"><div className="code-column"><div className="code-column-head"><span className="red-mark">−</span> ТЕКУЩАЯ ВЕРСИЯ <small>{original.split('\n').length} строк</small></div><pre>{original||'Новый файл — ещё не существует'}</pre></div><div className="code-column proposed"><div className="code-column-head"><span className="green-mark">+</span> ПРЕДЛОЖЕНО AI <small>можно редактировать</small></div><textarea spellCheck="false" value={change.content} onChange={e=>setPending(p=>({...p,files:p.files.map(f=>f.path===change.path?{...f,content:e.target.value}:f)}))}/></div></div>})()}<div className="review-modal-footer"><span><LockKeyhole size={13}/> {connectedRepo?'Проверьте изменения перед публикацией':'Проверьте изменения перед сохранением'}</span><div><button className="reject-review" onClick={()=>{setPending(null);setShowReview(false);setToast('Предложение отклонено')}}>Отклонить</button><button className="commit-button" disabled={busy} onClick={()=>connectedRepo?(githubToken?publishChanges():(setShowReview(false),setShowSettings(true),setShowGithub(true))):saveLocalChanges()}>{connectedRepo?<Github size={14}/>:<Check size={14}/>} {busy?'Сохраняю…':connectedRepo?(githubToken?'Опубликовать в GitHub':'Подключить GitHub'):'Сохранить локально'}</button></div></div></div></div>}
    {showSettings&&<div className="modal-backdrop" onClick={()=>{setShowSettings(false);setShowApi(false);setShowGithub(false)}}><div className="settings-modal" onClick={e=>e.stopPropagation()}><div className="modal-head"><div><span className="modal-icon"><Settings2 size={17}/></span><div><h2>Настройки проекта</h2><p>Подключите AI и GitHub</p></div></div><button className="icon-btn" onClick={()=>{setShowSettings(false);setShowApi(false);setShowGithub(false)}}><X size={18}/></button></div>
      <div className="settings-tabs"><button className={!showGithub?'selected':''} onClick={()=>{setShowGithub(false);setShowApi(true)}}><Bot size={15}/> AI-модель</button><button className={showGithub?'selected':''} onClick={()=>{setShowGithub(true);setShowApi(false)}}><Github size={15}/> GitHub</button></div>
      {!showGithub?<div className="modal-body"><div className="field-label">Провайдер модели</div><select value={config.provider} onChange={e=>{invalidateApiStatus(true);const v=e.target.value;setConfig(v==='Lachuga'?{provider:v,baseUrl:'https://lachuga.shop/api/llm/v1',model:''}:v==='DeepSeek'?{provider:v,baseUrl:'https://api.deepseek.com',model:'deepseek-chat'}:v==='OpenAI'?{provider:v,baseUrl:'https://api.openai.com/v1',model:'gpt-4o-mini'}:{provider:v,baseUrl:'',model:''})}}><option>Lachuga</option><option>DeepSeek</option><option>OpenAI</option><option>OpenAI-совместимый API</option></select><div className="field-label">Адрес API</div><input value={config.baseUrl} placeholder="https://api.example.com/v1" onChange={e=>{invalidateApiStatus(true);setConfig({...config,baseUrl:e.target.value})}}/><div className="field-label">ID модели / версия</div><div className="model-input-row"><input list="provider-model-catalog" value={config.model} placeholder="Загрузите список или введите ID" onChange={e=>{invalidateApiStatus();setConfig({...config,model:e.target.value})}}/><button onClick={loadAvailableModels} disabled={modelListStatus.state==='loading'}>{modelListStatus.state==='loading'?<LoaderCircle className="spin" size={13}/>:<RefreshCw size={13}/>} Список моделей</button></div><datalist id="provider-model-catalog">{modelCatalog.map(id=><option key={id} value={id}/>)}</datalist><div className={`model-list-status ${modelListStatus.state}`}>{modelListStatus.message}</div><div className="field-label">API-ключ</div><div className="secret-input"><input type={showApiKey?'text':'password'} value={apiKey} placeholder="Вставьте ключ провайдера" onChange={e=>handleApiKeyChange(e.target.value)}/><button onClick={()=>setShowApiKey(!showApiKey)}>{showApiKey?<EyeOff size={15}/>:<Eye size={15}/>}</button></div><div className={`api-status-card ${apiStatus.state}`}><span className="api-status-indicator"/><span className="api-status-copy"><b>{apiStatus.state==='verified'?(apiStatus.title||'Подключение подтверждено'):apiStatus.state==='checking'?(apiStatus.title||'Проверка подключения…'):apiStatus.state==='error'?(apiStatus.title||'Ошибка подключения'):(apiStatus.title||'Подключение не проверено')}</b><small>{apiStatus.message}</small></span><button className="api-test-button" onClick={testApiConnection} disabled={apiStatus.state==='checking'}>{apiStatus.state==='checking'?<LoaderCircle className="spin" size={14}/>:<RefreshCw size={14}/>} Проверить ключ</button></div><div className="api-test-disclaimer">Проверка ключа выполняет только GET /models и не отправляет запрос на генерацию; доступ к чату проверяется первым реальным сообщением.</div><div className="security-notice"><LockKeyhole size={15}/><span><b>Ключ хранится только на устройстве</b><small>Статус станет подтверждённым только после успешного ответа API. Ключ не отправляется в GitHub.</small></span></div><div className="agent-permissions"><label className="agent-permission-row"><input type="checkbox" checked={allowAgentUi} onChange={e=>setAgentUiPermission(e.target.checked)}/><span><b>Разрешить AI управлять интерфейсом без подтверждения</b><small>Если выключено, каждое действие (например, смена акцента или открытие вкладки) ждёт вашего подтверждения. На изменения файлов разрешение не распространяется.</small></span></label></div></div>:<div className="modal-body">{!githubToken?<><div className="github-oauth-card"><div className="github-big"><Github size={25}/></div><div><b>Войти через GitHub</b><p>Откроется официальный GitHub. Подтвердите вход — приложение само получит список ваших репозиториев.</p></div><button className="github-login-button" onClick={startGithubLogin} disabled={authBusy||!!deviceSession}>{authBusy?<LoaderCircle className="spin" size={17}/>:<Github size={17}/>} {deviceSession?'Ожидаем подтверждения…':'Продолжить с GitHub'} <ArrowRight size={15}/></button></div>{deviceSession&&<div className="github-device-code"><span>Введите этот одноразовый код на GitHub</span><strong>{deviceSession.userCode}</strong><a href={deviceSession.verificationUri} target="_blank" rel="noreferrer" onClick={e=>{e.preventDefault();Browser.open({url:deviceSession.verificationUri})}}>Открыть страницу подтверждения <ExternalLink size={13}/></a><small>После подтверждения вернитесь сюда — вход завершится автоматически.</small></div>}{!githubClientId&&<div className="security-notice amber"><ShieldCheck size={15}/><span><b>Нужно один раз включить OAuth для приложения</b><small>Нужен GitHub OAuth App с включённым Device Flow. Пользователю не нужно копировать токены.</small></span></div>}</>:<><div className="github-connected"><div className="connected-check"><Check size={17}/></div><div><b>GitHub подключён</b><small>Выберите репозиторий — адрес и ветку подставим автоматически.</small></div><button className="disconnect-button" onClick={disconnectGithub}>Выйти</button></div><div className="field-label">Репозиторий</div><select className="repo-select" value={connectedRepo?`${gh.owner}/${gh.repo}`:''} onChange={e=>chooseGithubRepo(e.target.value)}><option value="">Выберите репозиторий…</option>{githubRepos.map(r=><option key={r.id} value={r.full_name}>{r.full_name}{r.private?' · приватный':''}</option>)}</select>{githubRepos.length===0&&<p className="repo-loading">Загружаю ваши репозитории…</p>}{connectedRepo&&<div className="selected-repo-card"><div><GitBranch size={14}/><span>Ветка</span></div><b>{gh.branch}</b><button onClick={()=>{setShowSettings(false);loadRepo()}}>Открыть проект <ArrowRight size={14}/></button></div>}<div className="security-notice"><ShieldCheck size={15}/><span><b>Публикация только после проверки</b><small>Изменения коммитятся в выбранный репозиторий только после вашего подтверждения.</small></span></div></>}</div>}
      <div className="modal-footer"><span><ShieldCheck size={14}/> Доступы можно удалить в любой момент</span><button onClick={saveSettings}>{showGithub?'Готово':'Сохранить настройки'} <ArrowRight size={14}/></button></div></div></div>}
    {toast&&<div className="toast"><CheckCircle2 size={16}/>{toast}<button onClick={()=>setToast('')}><X size={14}/></button></div>}
    <div className="mobile-tabs"><button className={mobilePanel==='chat'?'active':''} onClick={()=>setMobilePanel('chat')}><MessageSquare size={17}/>Чат</button><button className={mobilePanel==='files'?'active':''} onClick={()=>setMobilePanel('files')}><Code2 size={17}/>Код</button><button className={mobilePanel==='preview'?'active':''} onClick={()=>setMobilePanel('preview')}><Eye size={17}/>Превью</button></div>
  </div>;
}

createRoot(document.getElementById('root')).render(<App/>);
