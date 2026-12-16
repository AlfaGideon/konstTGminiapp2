import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Activity, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Bot, Check, CheckCircle2, ChevronDown, ChevronRight, CircleHelp, Cloud, Code2, Command, ExternalLink, Eye, EyeOff, FileCode2, FilePlus2, GitBranch, Github, GitPullRequest, History, KeyRound, LoaderCircle, LockKeyhole, Menu, MessageSquare, MoreHorizontal, Plus, Rocket, Send, Settings2, ShieldCheck, Sparkles, TerminalSquare, Trash2, X, Zap } from 'lucide-react';
import './style.css';

const defaults = { provider: 'DeepSeek', baseUrl: 'https://api.deepseek.com', model: 'deepseek-chat' };
const initialFiles = [
  { path: 'src/App.jsx', content: `import React from 'react';\n\nexport default function App() {\n  return (\n    <main className="app-shell">\n      <header className="topbar">\n        <span className="brand">Orbit</span>\n        <nav>\n          <a href="#features">Возможности</a>\n          <a href="#about">О проекте</a>\n        </nav>\n        <button className="login">Войти</button>\n      </header>\n      <section className="hero">\n        <p className="eyebrow">ВАШИ ИДЕИ — БЕЗ ГРАНИЦ</p>\n        <h1>Создавайте<br /><span>что угодно.</span></h1>\n        <p className="subhead">От первой идеи до готового приложения. Всё начинается с простого разговора.</p>\n        <button className="primary">Начать проект <span>↗</span></button>\n      </section>\n    </main>\n  );\n}` },
  { path: 'src/styles.css', content: `:root { font-family: Inter, sans-serif; color: #f8f9fc; background: #111318; }\n* { box-sizing: border-box; }\nbody { margin: 0; }\n.app-shell { min-height: 100vh; }\n.topbar { display:flex; align-items:center; justify-content:space-between; padding:24px 8%; }\n.brand { font-weight:800; letter-spacing:-.06em; font-size:24px; }\nnav { display:flex; gap:32px; }\na { color:#a9adbb; text-decoration:none; }\n.login,.primary { border:0; border-radius:12px; padding:13px 18px; font-weight:700; }\n.login { background:#242731; color:white; }\n.hero { max-width:800px; margin:15vh auto 0; padding:24px; text-align:center; }\n.eyebrow { color:#a78bfa; letter-spacing:.16em; font-size:11px; font-weight:800; }\nh1 { font-size:clamp(56px,10vw,112px); line-height:.95; letter-spacing:-.08em; margin:28px 0; }\nh1 span { color:#9a7cff; }\n.subhead { max-width:480px; margin:0 auto 34px; color:#a9adbb; line-height:1.7; }\n.primary { background:#9a7cff; color:#15121f; padding:16px 22px; }` },
  { path: 'package.json', content: `{"name":"orbit-app","version":"1.0.0","scripts":{"dev":"vite"},"dependencies":{"react":"^18.3.1"}}` },
  { path: 'README.md', content: `# Orbit\n\nИдеи становятся продуктами.\n\n## Запуск\n\n\`\`\`sh\nnpm install\nnpm run dev\n\`\`\`` }
];
const starterMessages = [];
const iconFor = (name) => name === 'App.jsx' ? <Code2 size={15}/> : name.endsWith('.css') ? <span className="css-icon">#</span> : <FileCode2 size={15}/>;

function App() {
  const [config, setConfig] = useState(() => ({ ...defaults, ...JSON.parse(localStorage.getItem('sborka-config') || '{}') }));
  const [gh, setGh] = useState(() => JSON.parse(localStorage.getItem('sborka-github') || '{"owner":"","repo":"","branch":"main"}'));
  const [apiKey, setApiKey] = useState(() => localStorage.getItem('sborka-key') || '');
  const [githubToken, setGithubToken] = useState(() => localStorage.getItem('sborka-gh-token') || '');
  const [showSettings, setShowSettings] = useState(false);
  const [showReview, setShowReview] = useState(false);
  const [reviewPath, setReviewPath] = useState('');
  const [showApi, setShowApi] = useState(false);
  const [showGithub, setShowGithub] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);
  const [showGithubKey, setShowGithubKey] = useState(false);
  const [selectedFile, setSelectedFile] = useState('src/App.jsx');
  const [files, setFiles] = useState(initialFiles);
  const [message, setMessage] = useState('');
  const [messages, setMessages] = useState(starterMessages);
  const [pending, setPending] = useState(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [mobileMenu, setMobileMenu] = useState(false);
  const [mobilePanel, setMobilePanel] = useState('chat');
  const connectedRepo = gh.owner && gh.repo;
  const currentFile = files.find(f => f.path === selectedFile) || files[0];
  const editedFiles = pending?.files || [];
  const chatMessages = messages;

  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(''), 3600); return () => clearTimeout(t); } }, [toast]);
  function saveSettings() {
    localStorage.setItem('sborka-config', JSON.stringify(config)); localStorage.setItem('sborka-key', apiKey);
    localStorage.setItem('sborka-github', JSON.stringify(gh)); localStorage.setItem('sborka-gh-token', githubToken);
    setShowSettings(false); setShowApi(false); setShowGithub(false); setToast('Настройки сохранены на этом устройстве');
  }
  function startNew() { setMessages([]); setPending(null); setMessage(''); setMobilePanel('chat'); setMobileMenu(false); }
  function modelUrl() { return `${config.baseUrl.replace(/\/$/, '')}/chat/completions`; }
  async function sendMessage(text = message) {
    const prompt = text.trim(); if (!prompt || busy) return;
    if (!apiKey) { setShowSettings(true); setShowApi(true); setToast('Сначала добавьте API-ключ модели'); return; }
    setMessage(''); setBusy(true); setPending(null);
    const next = [...chatMessages, { role: 'user', text: prompt, time: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) }];
    setMessages(next);
    const history = next.slice(-10).map(m => ({ role: m.role, content: m.text }));
    const sys = `Ты AI-помощник внутри визуального конструктора приложений. Помогай менять код проекта безопасно и точно. Верни только корректный JSON без markdown в формате: {"message":"краткий ответ на русском","files":[{"path":"относительный путь","content":"полное содержимое файла"}]}. Если нужны изменения — включай полное новое содержимое каждого файла. Не создавай секреты, не добавляй вредоносные функции, не изменяй workflow, CI, скрипты публикации, конфигурацию доступа/авторизации без прямой просьбы. Пути только внутри проекта, без .., абсолютных путей, бинарных файлов. Не выполняй команды и не публикуй изменения. Если изменений не нужно — files: []. Текущие доступные файлы проекта: ${files.map(f => `${f.path}\n---\n${f.content}`).join('\n\n')}`;
    try {
      const res = await fetch(modelUrl(), { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` }, body: JSON.stringify({ model: config.model, messages: [{ role: 'system', content: sys }, ...history], temperature: 0.25 }) });
      if (!res.ok) throw new Error(`Ошибка API ${res.status}: ${(await res.text()).slice(0, 220)}`);
      const payload = await res.json(); let answer = payload.choices?.[0]?.message?.content || '';
      answer = answer.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
      let parsed; try { parsed = JSON.parse(answer); } catch { parsed = { message: answer, files: [] }; }
      const proposals = Array.isArray(parsed.files) ? parsed.files.filter(f => typeof f.path === 'string' && typeof f.content === 'string' && !f.path.includes('..') && !f.path.startsWith('/')).slice(0, 8) : [];
      const proposed = { message: parsed.message || 'Подготовил изменения.', files: proposals };
      setMessages([...next, { role: 'assistant', text: proposed.message, time: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }), files: proposals.map(f => f.path) }]);
      if (proposals.length) { setPending(proposed); setSelectedFile(proposals[0].path); }
    } catch (e) {
      setMessages([...next, { role: 'assistant', text: `Не удалось связаться с моделью: ${e.message}. Проверьте ключ, адрес API и подключение.`, time: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }), error: true }]);
    } finally { setBusy(false); }
  }
  async function loadRepo() {
    if (!githubToken || !gh.owner || !gh.repo) { setShowSettings(true); setShowGithub(true); return; }
    setBusy(true);
    try {
      const r = await fetch(`https://api.github.com/repos/${encodeURIComponent(gh.owner)}/${encodeURIComponent(gh.repo)}/git/trees/${encodeURIComponent(gh.branch)}?recursive=1`, { headers: { Authorization: `Bearer ${githubToken}`, Accept: 'application/vnd.github+json' } });
      if (!r.ok) throw new Error(`GitHub API ${r.status}`);
      const data = await r.json();
      const list = (data.tree || []).filter(f => f.type === 'blob' && /\.(jsx?|tsx?|css|html|json|md|svg)$/.test(f.path)).slice(0, 40);
      const loaded = await Promise.all(list.map(async f => { const response = await fetch(`https://api.github.com/repos/${encodeURIComponent(gh.owner)}/${encodeURIComponent(gh.repo)}/contents/${f.path.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(gh.branch)}`, { headers: { Authorization: `Bearer ${githubToken}`, Accept: 'application/vnd.github+json' } }); if (!response.ok) return null; const blob = await response.json(); return { path: f.path, content: new TextDecoder().decode(Uint8Array.from(atob(blob.content.replace(/\n/g, '')), c => c.charCodeAt(0))) }; }));
      const projectFiles = loaded.filter(Boolean); if (!projectFiles.length) throw new Error('Не удалось загрузить текстовые файлы репозитория');
      setFiles(projectFiles); setSelectedFile(projectFiles[0].path); setToast(`Загружено ${projectFiles.length} файлов проекта`); setMobilePanel('files');
    } catch (e) { setToast(`GitHub: ${e.message}`); } finally { setBusy(false); }
  }
  async function publishChanges() {
    if (!pending?.files?.length || !githubToken || !connectedRepo) { setShowSettings(true); setShowGithub(true); return; }
    if (!confirm(`Опубликовать ${pending.files.length} файл(а) в ${gh.owner}/${gh.repo}, ветка ${gh.branch}? Будет создан коммит.`)) return;
    setBusy(true);
    try {
      const headers = { Authorization: `Bearer ${githubToken}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json', 'X-GitHub-Api-Version': '2022-11-28' };
      const base = `https://api.github.com/repos/${encodeURIComponent(gh.owner)}/${encodeURIComponent(gh.repo)}`;
      const branchRes = await fetch(`${base}/git/ref/heads/${encodeURIComponent(gh.branch)}`, { headers }); if (!branchRes.ok) throw new Error(`Не удалось прочитать ветку: ${branchRes.status}`);
      const branch = await branchRes.json(); const commitRes = await fetch(`${base}/git/commits/${branch.object.sha}`, { headers }); if (!commitRes.ok) throw new Error('Не удалось получить HEAD коммит');
      const latest = await commitRes.json(); const treeItems = [];
      for (const file of pending.files) {
        const safePath = file.path.replace(/^\.\//, ''); if (safePath.includes('..') || safePath.startsWith('/')) throw new Error('Некорректный путь к файлу');
        const blobRes = await fetch(`${base}/git/blobs`, { method: 'POST', headers, body: JSON.stringify({ content: file.content, encoding: 'utf-8' }) }); if (!blobRes.ok) throw new Error(`Не удалось подготовить ${safePath}`);
        const blob = await blobRes.json(); treeItems.push({ path: safePath, mode: '100644', type: 'blob', sha: blob.sha });
      }
      const treeRes = await fetch(`${base}/git/trees`, { method: 'POST', headers, body: JSON.stringify({ base_tree: latest.tree.sha, tree: treeItems }) }); if (!treeRes.ok) throw new Error('Не удалось собрать git tree'); const tree = await treeRes.json();
      const newCommitRes = await fetch(`${base}/git/commits`, { method: 'POST', headers, body: JSON.stringify({ message: 'AI: update project from Sborka', tree: tree.sha, parents: [latest.sha] }) }); if (!newCommitRes.ok) throw new Error('GitHub не создал коммит'); const newCommit = await newCommitRes.json();
      const refRes = await fetch(`${base}/git/refs/heads/${encodeURIComponent(gh.branch)}`, { method: 'PATCH', headers, body: JSON.stringify({ sha: newCommit.sha }) }); if (!refRes.ok) throw new Error(`Коммит создан, но ветка не обновлена (${refRes.status})`);
      setFiles(prev => { const map = new Map(prev.map(f => [f.path, f])); pending.files.forEach(f => map.set(f.path, f)); return [...map.values()]; });
      setPending(null); setShowReview(false); setToast('Изменения опубликованы в GitHub');
    } catch (e) { setToast(e.message); } finally { setBusy(false); }
  }
  const Sidebar = () => <aside className={`sidebar ${mobileMenu ? 'mobile-open' : ''}`}>
    <div className="side-top"><a className="wordmark" href="#"><span className="brand-mark"><Sparkles size={17}/></span> сборка<span className="brand-dot">.</span></a><button className="icon-btn mobile-close" onClick={()=>setMobileMenu(false)}><X size={18}/></button></div>
    <button className="new-chat" onClick={startNew}><Plus size={16}/> Новый чат <span className="shortcut">⌘ K</span></button>
    <div className="side-label">ПРОЕКТ</div>
    <button className="project-row" onClick={()=>setMobilePanel('files')}><span className="project-icon"><Code2 size={16}/></span><span className="project-label"><strong>Orbit</strong><small>{connectedRepo ? `${gh.owner}/${gh.repo}` : 'Локальный проект'}</small></span><ChevronDown size={15} className="muted-icon"/></button>
    <div className="side-label history-label">ИСТОРИЯ <button className="tiny-add" onClick={startNew}><Plus size={14}/></button></div>
    <div className="history-list"><button className="history-item active"><MessageSquare size={14}/><span>Блок с возможностями</span><span className="history-dot"/></button><button className="history-item" onClick={()=>setToast('История появится после сохранения чата')}><MessageSquare size={14}/><span>Первые шаги с проектом</span></button></div>
    <div className="side-bottom"><div className="storage-note"><ShieldCheck size={16}/><span><b>Ваш код под контролем</b><small>Перед публикацией вы проверяете каждое изменение.</small></span></div><button className="profile-row" onClick={()=>setShowSettings(true)}><div className="avatar">С</div><span><b>Мой воркспейс</b><small>Бесплатный план</small></span><MoreHorizontal size={18}/></button></div>
  </aside>;
  return <div className="app-frame">
    <Sidebar/>{mobileMenu && <button className="scrim" onClick={()=>setMobileMenu(false)} aria-label="Закрыть меню"/>}
    <main className="workspace">
      <header className="topbar"><div className="top-left"><button className="icon-btn menu-trigger" onClick={()=>setMobileMenu(true)}><Menu size={19}/></button><span className="crumb">Мои проекты</span><ChevronRight size={14} className="muted-icon"/><span className="crumb current">Orbit</span><span className="top-branch"><GitBranch size={13}/>{gh.branch || 'main'}</span></div>
        <div className="top-actions"><button className={`repo-pill ${connectedRepo ? 'is-connected' : ''}`} onClick={()=>connectedRepo ? loadRepo() : (setShowSettings(true), setShowGithub(true))}><Github size={15}/><span>{connectedRepo ? `${gh.owner}/${gh.repo}` : 'Подключить GitHub'}</span>{connectedRepo ? <span className="connected-dot"/> : <ArrowRight size={13}/>}</button><button className="settings-btn" onClick={()=>setShowSettings(true)}><Settings2 size={16}/><span>Настройки</span></button><div className="top-avatar">С</div></div>
      </header>
      <div className={`main-grid panel-${mobilePanel}`}>
        <section className="file-panel"><div className="panel-head"><div><h3>Файлы проекта</h3><span>{files.length} файла</span></div><button className="icon-btn" title="Обновить из GitHub" onClick={loadRepo}><Cloud size={16}/></button></div>
          <div className="tree"><div className="tree-folder"><ChevronDown size={14}/><span>⌁</span><b>orbit</b></div>{files.map(f=><button key={f.path} className={`file-row ${selectedFile===f.path?'selected':''}`} onClick={()=>setSelectedFile(f.path)}>{iconFor(f.path.split('/').at(-1))}<span>{f.path.split('/').at(-1)}</span>{pending?.files?.some(x=>x.path===f.path)&&<i/>}</button>)}</div>
          <button className="add-file" onClick={()=>setToast('Попросите AI создать файл в чате')}><FilePlus2 size={15}/> Создать файл</button>
          <div className="tree-bottom"><div className="tree-status"><span className="green-dot"/> Рабочая область чистая</div><button onClick={()=>setMobilePanel('chat')}><History size={14}/> История изменений</button></div>
        </section>
        <section className="conversation-panel"><div className="chat-head"><div><span className="ai-badge"><Sparkles size={14}/></span><div><h2>AI-конструктор</h2><p>Создаём вместе, публикуете вы</p></div></div><div className="chat-head-actions"><span className="model-tag"><span className="model-dot"/>{config.model}</span><button className="icon-btn" onClick={()=>setShowSettings(true)} title="Настройки модели"><MoreHorizontal size={18}/></button></div></div>
          <div className="messages" id="messages">
            {chatMessages.length===0 && <div className="welcome"><div className="welcome-orbit"><span/><Sparkles size={19}/></div><span className="eyebrow">ВАША ИДЕЯ. ВАШ КОД.</span><h1>Что будем<br/><em>создавать?</em></h1><p>Расскажите об изменении — я предложу код, покажу его на проверку и помогу опубликовать в GitHub.</p><div className="suggestions"><button onClick={()=>sendMessage('Добавь на главную страницу блок с тремя преимуществами продукта')}><Sparkles size={14}/> Добавить блок возможностей <ArrowRight size={13}/></button><button onClick={()=>sendMessage('Сделай дизайн страницы современным и адаптивным для телефона')}><Zap size={14}/> Улучшить мобильную версию <ArrowRight size={13}/></button></div><div className="trust-note"><LockKeyhole size={13}/> Изменения не попадут в GitHub без вашего подтверждения</div></div>}
            {chatMessages.map((m,i)=><div className={`message ${m.role} ${m.error?'error':''}`} key={i}><div className="message-icon">{m.role==='assistant'?<Sparkles size={14}/>:<span>С</span>}</div><div className="message-content"><div className="message-meta"><b>{m.role==='assistant'?'Сборка AI':'Вы'}</b><span>{m.time}</span></div><p>{m.text}</p>{m.files?.length>0&&<div className="changed-card"><div className="changed-title"><span><FileCode2 size={14}/> Изменения готовы</span><small>{m.files.length} файла</small></div>{m.files.map(f=><button key={f} className="changed-file" onClick={()=>{setSelectedFile(f);setMobilePanel('files')}}>{iconFor(f.split('/').at(-1))}<span>{f}</span><span className="diff-count">+{pending?.files?.find(x=>x.path===f)?.content?.split('\n').length || 12}</span></button>)}<div className="review-hint"><ShieldCheck size={13}/> Проверьте код перед публикацией</div></div>}{m.error&&<button className="retry-button" onClick={()=>sendMessage('Повтори последнее действие')}>Повторить</button>}</div></div>)}
            {busy&&<div className="message assistant"><div className="message-icon"><Sparkles size={14}/></div><div className="thinking"><span className="thinking-dots"><i/><i/><i/></span><span>Анализирую проект и готовлю решение…</span></div></div>}
            <div className="bottom-anchor"/>
          </div>
          <div className="composer-wrap"><div className="composer"><textarea value={message} onChange={e=>setMessage(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();sendMessage()}}} placeholder="Опишите, что хотите изменить…" rows="1"/><div className="composer-tools"><div className="composer-left"><button className="tool-button" onClick={()=>setToast('Вводите запрос обычным языком — AI подготовит код')}><Plus size={16}/></button><span className="safe-label"><LockKeyhole size={12}/> Безопасный режим</span></div><div className="composer-right"><span className="enter-hint">Enter ↵</span><button className="send-button" onClick={()=>sendMessage()} disabled={!message.trim()||busy}><ArrowUp size={17}/></button></div></div></div><div className="composer-caption">AI может ошибаться. Проверяйте предлагаемый код перед публикацией.</div></div>
        </section>
        <section className="preview-panel"><div className="preview-head"><div className="preview-heading"><div className="preview-icon"><Eye size={14}/></div><div><h3>Демо-превью</h3><span>Безопасный макет интерфейса</span></div></div><div className="preview-tools"><button className="device-button active" title="Предпросмотр"><div className="monitor-icon"/></button><button className="icon-btn" onClick={()=>setToast('Предпросмотр обновится после загрузки проекта')} title="Обновить"><LoaderCircle size={15}/></button><button className="icon-btn" title="Открыть в новой вкладке"><ExternalLink size={14}/></button></div></div>
          <div className="preview-browser"><div className="browser-top"><div className="window-dots"><i/><i/><i/></div><div className="browser-url"><LockKeyhole size={10}/> localhost:3000</div><MoreHorizontal size={15}/></div><div className="browser-content"><div className="site-navbar"><span className="site-logo">Orbit<span>.</span></span><div className="site-links"><span>Возможности</span><span>О проекте</span></div><button>Войти</button></div><div className="site-hero"><span className="site-eyebrow">ВАШИ ИДЕИ — БЕЗ ГРАНИЦ</span><h1>Создавайте<br/><em>что угодно.</em></h1><p>От первой идеи до готового приложения. Всё начинается с простого разговора.</p><button>Начать проект <ArrowRight size={13}/></button><div className="hero-spark">✳</div></div><div className="feature-strip"><div><i>✦</i><b>Просто</b></div><div><i>◉</i><b>Свободно</b></div><div><i>↗</i><b>Ваше</b></div></div></div></div>
          <div className="preview-foot"><span><span className="green-dot"/> Демо-макет</span><button onClick={()=>setToast('Подключите GitHub, чтобы синхронизировать этот проект')}><GitBranch size={13}/> {gh.branch || 'main'}</button></div>
          <div className="activity-card"><div className="activity-title"><span><Activity size={14}/> Активность</span><button onClick={()=>setToast('Последние изменения проекта появятся здесь')}><MoreHorizontal size={17}/></button></div><div className="activity-empty"><div className="activity-symbol"><GitPullRequest size={16}/></div><p>Здесь появятся ваши изменения</p><small>Каждый одобренный коммит будет в истории</small></div></div>
          <div className="publish-card"><div className="publish-card-top"><span className="publish-icon"><Github size={15}/></span><span><b>Ваш код. Ваш репозиторий.</b><small>AI не публикует без вашего согласия</small></span></div><button className="publish-card-button" onClick={()=>connectedRepo ? loadRepo() : (setShowSettings(true), setShowGithub(true))}>{connectedRepo?'Синхронизировать проект':'Подключить GitHub'} <ArrowRight size={14}/></button></div>
        </section>
      </div>
      {pending?.files?.length>0&&<div className="review-bar"><div className="review-bar-icon"><Sparkles size={15}/></div><div className="review-bar-text"><b>Есть изменения на проверку</b><span>{pending.files.length} файл{pending.files.length===1?'':'а'} · Не опубликовано</span></div><button className="review-button" onClick={()=>{setReviewPath(pending.files[0].path);setShowReview(true)}}><Eye size={14}/> Посмотреть</button><button className="discard-button" onClick={()=>{setPending(null);setToast('Предложение отклонено')}} title="Отклонить"><Trash2 size={15}/></button><button className="commit-button" disabled={busy} onClick={()=>{setReviewPath(pending.files[0].path);setShowReview(true)}}><Github size={14}/> Проверить и отправить</button></div>}
    </main>
    {showReview&&pending&&<div className="modal-backdrop review-backdrop" onClick={()=>setShowReview(false)}><div className="review-modal" onClick={e=>e.stopPropagation()}><div className="review-modal-head"><div><span className="modal-icon"><ShieldCheck size={17}/></span><div><h2>Проверьте изменения</h2><p>Ничего не попадёт в GitHub, пока вы не подтвердите</p></div></div><button className="icon-btn" onClick={()=>setShowReview(false)}><X size={18}/></button></div><div className="review-file-tabs">{pending.files.map(f=><button key={f.path} className={reviewPath===f.path?'selected':''} onClick={()=>setReviewPath(f.path)}>{iconFor(f.path.split('/').at(-1))}{f.path}</button>)}</div>{(()=>{const change=pending.files.find(f=>f.path===reviewPath)||pending.files[0];const original=files.find(f=>f.path===change.path)?.content||'';return <div className="code-review"><div className="code-column"><div className="code-column-head"><span className="red-mark">−</span> ТЕКУЩАЯ ВЕРСИЯ <small>{original.split('\n').length} строк</small></div><pre>{original||'Новый файл — ещё не существует'}</pre></div><div className="code-column proposed"><div className="code-column-head"><span className="green-mark">+</span> ПРЕДЛОЖЕНО AI <small>можно редактировать</small></div><textarea spellCheck="false" value={change.content} onChange={e=>setPending(p=>({...p,files:p.files.map(f=>f.path===change.path?{...f,content:e.target.value}:f)}))}/></div></div>})()}<div className="review-modal-footer"><span><LockKeyhole size={13}/> Проверьте изменения перед публикацией</span><div><button className="reject-review" onClick={()=>{setPending(null);setShowReview(false);setToast('Предложение отклонено')}}>Отклонить</button><button className="commit-button" disabled={busy} onClick={publishChanges}><Github size={14}/>{busy?'Публикую…':'Опубликовать в GitHub'}</button></div></div></div></div>}
    {showSettings&&<div className="modal-backdrop" onClick={()=>{setShowSettings(false);setShowApi(false);setShowGithub(false)}}><div className="settings-modal" onClick={e=>e.stopPropagation()}><div className="modal-head"><div><span className="modal-icon"><Settings2 size={17}/></span><div><h2>Настройки проекта</h2><p>Подключите AI и GitHub</p></div></div><button className="icon-btn" onClick={()=>{setShowSettings(false);setShowApi(false);setShowGithub(false)}}><X size={18}/></button></div>
      <div className="settings-tabs"><button className={!showGithub?'selected':''} onClick={()=>{setShowGithub(false);setShowApi(true)}}><Bot size={15}/> AI-модель</button><button className={showGithub?'selected':''} onClick={()=>{setShowGithub(true);setShowApi(false)}}><Github size={15}/> GitHub</button></div>
      {!showGithub?<div className="modal-body"><div className="field-label">Провайдер модели</div><select value={config.provider} onChange={e=>{const v=e.target.value;setConfig(v==='DeepSeek'?{provider:v,baseUrl:'https://api.deepseek.com',model:'deepseek-chat'}:v==='OpenAI'?{provider:v,baseUrl:'https://api.openai.com/v1',model:'gpt-4o-mini'}:{provider:v,baseUrl:'',model:''})}}><option>DeepSeek</option><option>OpenAI</option><option>OpenAI-совместимый API</option></select><div className="field-label">Адрес API</div><input value={config.baseUrl} placeholder="https://api.example.com/v1" onChange={e=>setConfig({...config,baseUrl:e.target.value})}/><div className="field-label">Название модели</div><input value={config.model} placeholder="deepseek-chat" onChange={e=>setConfig({...config,model:e.target.value})}/><div className="field-label">API-ключ</div><div className="secret-input"><input type={showApiKey?'text':'password'} value={apiKey} placeholder="Вставьте ключ провайдера" onChange={e=>setApiKey(e.target.value)}/><button onClick={()=>setShowApiKey(!showApiKey)}>{showApiKey?<EyeOff size={15}/>:<Eye size={15}/>}</button></div><div className="security-notice"><LockKeyhole size={15}/><span><b>Ключ хранится только в браузере</b><small>Он не отправляется в GitHub. На общем устройстве не сохраняйте секреты.</small></span></div></div>:<div className="modal-body"><div className="github-intro"><div className="github-big"><Github size={24}/></div><div><b>Подключение по токену</b><p>Укажите репозиторий и fine-grained token с доступом Contents: Read and write.</p></div></div><div className="field-label">Владелец репозитория</div><input value={gh.owner} placeholder="username или organization" onChange={e=>setGh({...gh,owner:e.target.value})}/><div className="field-label">Название репозитория</div><input value={gh.repo} placeholder="my-app" onChange={e=>setGh({...gh,repo:e.target.value})}/><div className="field-label">Ветка</div><input value={gh.branch} placeholder="main" onChange={e=>setGh({...gh,branch:e.target.value})}/><div className="field-label">GitHub token</div><div className="secret-input"><input type={showGithubKey?'text':'password'} value={githubToken} placeholder="github_pat_…" onChange={e=>setGithubToken(e.target.value)}/><button onClick={()=>setShowGithubKey(!showGithubKey)}>{showGithubKey?<EyeOff size={15}/>:<Eye size={15}/>}</button></div><div className="security-notice amber"><ShieldCheck size={15}/><span><b>Публикация — только по подтверждению</b><small>Токен хранится локально. Создаётся коммит в указанной ветке; для защиты используйте отдельную ветку.</small></span></div></div>}
      <div className="modal-footer"><span><ShieldCheck size={14}/> Доступы можно удалить в любой момент</span><button onClick={saveSettings}>Сохранить настройки <ArrowRight size={14}/></button></div></div></div>}
    {toast&&<div className="toast"><CheckCircle2 size={16}/>{toast}<button onClick={()=>setToast('')}><X size={14}/></button></div>}
    <div className="mobile-tabs"><button className={mobilePanel==='chat'?'active':''} onClick={()=>setMobilePanel('chat')}><MessageSquare size={17}/>Чат</button><button className={mobilePanel==='files'?'active':''} onClick={()=>setMobilePanel('files')}><Code2 size={17}/>Код</button><button className={mobilePanel==='preview'?'active':''} onClick={()=>setMobilePanel('preview')}><Eye size={17}/>Превью</button></div>
  </div>;
}

createRoot(document.getElementById('root')).render(<App/>);
