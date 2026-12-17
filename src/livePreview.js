import esbuildWasmUrl from 'esbuild-wasm/esbuild.wasm?url';
import { bundleProjectSources } from './projectBundle.js';

let esbuildPromise;

async function getEsbuild() {
  if (!esbuildPromise) {
    esbuildPromise = import('esbuild-wasm').then(async module => {
      await module.initialize({ wasmURL: esbuildWasmUrl, worker: true });
      return module;
    }).catch(error => {
      esbuildPromise = null;
      throw error;
    });
  }
  return esbuildPromise;
}

function cleanPath(path) {
  const output = [];
  for (const part of String(path || '').replaceAll('\\', '/').split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (!output.length) return null;
      output.pop();
    } else output.push(part);
  }
  return output.join('/');
}

function entryFromHtml(indexHtml) {
  const doc = new DOMParser().parseFromString(indexHtml, 'text/html');
  const script = [...doc.querySelectorAll('script[type="module"]')][0];
  if (!script) return null;
  const source = script.getAttribute('src');
  if (!source) return { entry: '__sborka_inline_entry__.js', inline: script.textContent || '', doc };
  const raw = source.split(/[?#]/)[0];
  if (/^(?:https?:|data:|blob:)/i.test(raw)) throw new Error('Внешний module entry нельзя собрать как локальный проект.');
  let decoded;
  try { decoded = decodeURIComponent(raw); } catch { throw new Error('Путь к module entry содержит некорректное URL-кодирование.'); }
  const entry = cleanPath(decoded.replace(/^\/+/, '').replace(/^\.\//, ''));
  if (!entry) throw new Error('Некорректный путь к исходному entry-файлу.');
  return { entry, doc };
}

function htmlStylesheetImports(doc, files) {
  const imports = [];
  for (const link of doc.querySelectorAll('link[rel~="stylesheet"][href]')) {
    const href = link.getAttribute('href') || '';
    if (/^(?:https?:|data:|blob:|\/\/)/i.test(href)) continue;
    const raw = href.split(/[?#]/)[0].replace(/^\.\//, '').replace(/^\/+/, '');
    const path = cleanPath(raw);
    const file = path && files.find(candidate => candidate.path === path || candidate.path.endsWith(`/${path}`));
    if (!file || !/\.css$/i.test(file.path)) throw new Error(`Локальная таблица стилей «${href}» не найдена среди файлов проекта.`);
    imports.push(file.path);
  }
  return [...new Set(imports)];
}

function makePreviewDocument(doc, javascript, stylesheet, importMap) {
  doc.querySelectorAll('script').forEach(script => script.remove());
  doc.querySelectorAll('base').forEach(base => base.remove());
  doc.querySelectorAll('link[rel~="stylesheet"]').forEach(link => {
    if (!/^(?:https?:|data:|blob:|\/\/)/i.test(link.getAttribute('href') || '')) link.remove();
  });
  doc.querySelectorAll('link[rel~="modulepreload"],link[rel="preload"][as="script"]').forEach(link => link.remove());
  if (!doc.querySelector('#root')) {
    const root = doc.createElement('div');
    root.id = 'root';
    doc.body.append(root);
  }
  const policy = doc.createElement('meta');
  policy.httpEquiv = 'Content-Security-Policy';
  policy.content = [
    "default-src 'none'",
    "script-src 'unsafe-inline' https://esm.sh",
    "style-src 'unsafe-inline' https:",
    "font-src https: data:",
    "img-src https: data: blob:",
    "media-src https: data: blob:",
    "connect-src https: wss:",
    "form-action 'none'",
    "object-src 'none'",
    "frame-src 'none'",
    "base-uri 'none'",
  ].join('; ');
  doc.head.prepend(policy);

  const importMapNode = doc.createElement('script');
  importMapNode.type = 'importmap';
  importMapNode.textContent = JSON.stringify({ imports: importMap }).replace(/</g, '\\u003c');
  doc.head.append(importMapNode);

  if (stylesheet) {
    const style = doc.createElement('style');
    style.textContent = stylesheet.replace(/<\/style/gi, '<\\/style');
    doc.head.append(style);
  }

  const storageShim = doc.createElement('script');
  storageShim.textContent = `(()=>{const m=new Map();try{Object.defineProperty(window,'localStorage',{configurable:true,value:{getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),clear:()=>m.clear()}})}catch{}})();`;
  doc.head.append(storageShim);

  const appScript = doc.createElement('script');
  appScript.type = 'module';
  appScript.textContent = javascript.replace(/<\/script/gi, '<\\/script');
  doc.body.append(appScript);
  return '<!doctype html>\n' + doc.documentElement.outerHTML;
}

/** Compile the current in-memory project and serve it only inside a restricted iframe. */
export async function buildLiveProjectPreview(indexHtml, files, { version = 'preview', assets = [] } = {}) {
  const entryInfo = entryFromHtml(indexHtml);
  if (!entryInfo) throw new Error('В index.html нет script[type="module"].');
  const extraImports = htmlStylesheetImports(entryInfo.doc, files);
  const esbuild = await getEsbuild();
  const bundle = await bundleProjectSources(esbuild, {
    files,
    assets,
    extraImports,
    entry: entryInfo.entry,
    inlineEntry: entryInfo.inline,
    version,
  });
  return {
    entry: bundle.entry,
    externalImports: bundle.externalImports,
    html: makePreviewDocument(entryInfo.doc, bundle.javascript, bundle.stylesheet, bundle.importMap),
  };
}
