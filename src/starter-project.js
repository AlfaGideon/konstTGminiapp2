export const STARTER_PROJECT_FILES = [
  {
    path: 'index.html',
    content: `<!doctype html>
<html lang="ru">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="theme-color" content="#111318" />
    <title>Orbit — идеи становятся продуктами</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.jsx"></script>
  </body>
</html>`,
  },
  {
    path: 'src/main.jsx',
    content: `import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('Не найден элемент #root');

createRoot(root).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);`,
  },
  {
    path: 'src/App.jsx',
    content: `import React from 'react';

export default function App() {
  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#home">Orbit<span>.</span></a>
        <nav aria-label="Основная навигация">
          <a href="#features">Возможности</a>
          <a href="#about">О проекте</a>
        </nav>
        <button className="login" type="button">Войти</button>
      </header>
      <section className="hero" id="home">
        <p className="eyebrow">ВАШИ ИДЕИ — БЕЗ ГРАНИЦ</p>
        <h1>Создавайте<br /><span>что угодно.</span></h1>
        <p className="subhead">От первой идеи до готового приложения. Всё начинается с простого разговора.</p>
        <button className="primary" type="button">Начать проект <span aria-hidden="true">↗</span></button>
      </section>
      <section className="features" id="features" aria-label="Преимущества">
        <article><b>✦</b><span>Просто</span></article>
        <article><b>◉</b><span>Свободно</span></article>
        <article><b>↗</b><span>Ваше</span></article>
      </section>
      <footer id="about">Сделано вокруг вашей идеи.</footer>
    </main>
  );
}`,
  },
  {
    path: 'src/styles.css',
    content: `:root {
  font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  color: #f8f9fc;
  background: #111318;
  font-synthesis: none;
  text-rendering: optimizeLegibility;
  --accent: #9a7cff;
}
* { box-sizing: border-box; }
body { min-width: 320px; min-height: 100vh; margin: 0; }
button, a { font: inherit; }
.app-shell { min-height: 100vh; padding: 0 7vw 32px; overflow: hidden; background: radial-gradient(ellipse at 50% 15%, #322750 0, transparent 43%), #111318; }
.topbar { min-height: 76px; display: flex; align-items: center; justify-content: space-between; gap: 24px; border-bottom: 1px solid #ffffff16; }
.brand { color: #fff; font-size: 21px; font-weight: 800; letter-spacing: -.06em; text-decoration: none; }
.brand span { color: var(--accent); }
nav { display: flex; gap: 28px; }
nav a { color: #b7b4c3; font-size: 13px; text-decoration: none; }
.login, .primary { border: 0; border-radius: 12px; padding: 12px 17px; font-weight: 700; }
.login { color: white; background: #292a35; }
.hero { max-width: 760px; margin: clamp(72px, 13vh, 140px) auto 0; text-align: center; }
.eyebrow { color: var(--accent); font-size: 11px; font-weight: 800; letter-spacing: .16em; }
h1 { margin: 24px 0; font-size: clamp(48px, 9vw, 100px); line-height: .96; letter-spacing: -.075em; }
h1 span { color: var(--accent); }
.subhead { max-width: 500px; margin: 0 auto; color: #b7b6c2; font-size: 15px; line-height: 1.75; }
.primary { margin-top: 30px; padding: 15px 20px; color: #181320; background: var(--accent); }
.features { display: flex; justify-content: center; gap: 14px; margin-top: 50px; }
.features article { min-width: 140px; display: flex; align-items: center; gap: 10px; padding: 15px 18px; border: 1px solid #ffffff20; border-radius: 13px; background: #ffffff0a; font-size: 13px; font-weight: 700; }
.features b { color: var(--accent); font-size: 20px; }
footer { margin-top: 72px; color: #777987; font-size: 11px; text-align: center; }
@media (max-width: 560px) {
  .app-shell { padding-inline: 18px; }
  .topbar { min-height: 62px; }
  nav { gap: 12px; }
  nav a { font-size: 11px; }
  .login { padding: 9px 12px; }
  .hero { margin-top: 72px; }
  .subhead { font-size: 13px; }
  .features { gap: 8px; margin-top: 38px; }
  .features article { min-width: 0; flex: 1; justify-content: center; gap: 6px; padding: 12px 8px; font-size: 11px; }
  footer { margin-top: 52px; }
}`,
  },
  {
    path: 'package.json',
    content: `{
  "name": "orbit-app",
  "version": "1.0.0",
  "type": "module",
  "scripts": { "dev": "vite", "build": "vite build" },
  "dependencies": { "react": "^18.3.1", "react-dom": "^18.3.1" },
  "devDependencies": { "vite": "^6.0.7" }
}`,
  },
  {
    path: 'README.md',
    content: `# Orbit\n\nИдеи становятся продуктами.\n\nНачните с главной страницы в \`src/App.jsx\`, стили находятся в \`src/styles.css\`. Предпросмотр собирает \`index.html\` и этот React entrypoint из текущих файлов проекта.`,
  },
];

export function isLegacyOrbitStarter(indexHtml, files) {
  if (typeof indexHtml !== 'string' || !Array.isArray(files)) return false;
  const hasLegacySignature = /<title>Orbit\s*[—-]\s*идеи становятся продуктами<\/title>/i.test(indexHtml)
    && /class=["']features["']/i.test(indexHtml);
  const hasReactSource = files.some(file => file?.path === 'src/App.jsx' && /export\s+default\s+function\s+App/.test(file.content || ''));
  const hasModuleEntry = /<script\b[^>]*\btype=["']module["']/i.test(indexHtml);
  return hasLegacySignature && hasReactSource && !hasModuleEntry;
}

export function upgradeSavedStarterProject(saved, fallback) {
  if (!Array.isArray(saved)) return saved;
  const index = saved.find(file => file?.path === 'index.html');
  if (!index || !isLegacyOrbitStarter(index.content, saved)) return saved;
  const fallbackIndex = fallback.find(file => file.path === 'index.html');
  const fallbackEntry = fallback.find(file => file.path === 'src/main.jsx');
  if (!fallbackIndex || !fallbackEntry) return saved;
  const upgraded = new Map(saved.map(file => [file.path, file]));
  upgraded.set('index.html', fallbackIndex);
  if (!upgraded.has('src/main.jsx')) upgraded.set('src/main.jsx', fallbackEntry);
  for (const path of ['package.json', 'README.md']) {
    if (upgraded.has(path)) continue;
    const fallbackFile = fallback.find(file => file.path === path);
    if (fallbackFile) upgraded.set(path, fallbackFile);
  }
  return [...upgraded.values()];
}
