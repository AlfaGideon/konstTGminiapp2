const sourceExtensions = ['.tsx', '.ts', '.jsx', '.js', '.mjs', '.cjs', '.css', '.json', '.svg'];
const previewPlatformShims = {
  '@capacitor/browser': `const noop = async () => ({ isPreviewStub: true });\nexport const Browser = Object.freeze({ open: noop, close: noop });\nexport default Browser;`,
  '@capacitor/core': `
const request = async (options = {}) => {
  const response = await fetch(options.url, {
    method: options.method || 'GET',
    headers: options.headers || {},
    body: options.data == null ? undefined : (typeof options.data === 'string' ? options.data : JSON.stringify(options.data)),
  });
  const text = await response.text();
  let data = text;
  try { data = JSON.parse(text); } catch {}
  return { data, status: response.status, headers: Object.fromEntries(response.headers.entries()), url: response.url };
};
export const Capacitor = Object.freeze({ getPlatform: () => 'web', isNativePlatform: () => false, isPluginAvailable: () => false, convertFileSrc: value => value, isNative: false, platform: 'web' });
export const CapacitorHttp = Object.freeze({ request, get: options => request({ ...options, method: 'GET' }), post: options => request({ ...options, method: 'POST' }), put: options => request({ ...options, method: 'PUT' }), patch: options => request({ ...options, method: 'PATCH' }), delete: options => request({ ...options, method: 'DELETE' }) });
export function registerPlugin() { return new Proxy({}, { get: (_target, method) => method === 'addListener' ? async () => ({ remove: async () => {} }) : async () => ({ isPreviewStub: true }) }); }
export class WebPlugin {}`,
  '@capacitor/android': 'export {};',
};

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

function resolveProjectFile(filesByPath, specifier, importer) {
  const raw = String(specifier || '').split(/[?#]/)[0].replaceAll('\\', '/');
  let bases = [];
  if (raw.startsWith('@/')) bases.push(cleanPath(`src/${raw.slice(2)}`));
  else if (raw.startsWith('~/')) bases.push(cleanPath(`src/${raw.slice(2)}`));
  else if (raw.startsWith('/')) {
    const rootPath = cleanPath(raw);
    bases.push(rootPath, cleanPath(`public/${raw.slice(1)}`), cleanPath(`src/${raw.slice(1)}`));
  } else {
    bases.push(cleanPath(`${importer ? importer.split('/').slice(0, -1).join('/') + '/' : ''}${raw}`));
    if (raw.startsWith('public/')) bases.push(cleanPath(raw));
  }
  const candidates = [];
  for (const base of bases.filter(Boolean)) {
    candidates.push(base);
    if (!sourceExtensions.some(extension => base.toLowerCase().endsWith(extension))) {
      candidates.push(...sourceExtensions.map(extension => `${base}${extension}`));
    }
    for (const extension of ['.tsx', '.ts', '.jsx', '.js', '.css', '.json', '.svg']) candidates.push(`${base.replace(/\/$/, '')}/index${extension}`);
  }
  return candidates.find(candidate => filesByPath.has(candidate)) || null;
}

function loaderFor(path) {
  const extension = path.slice(path.lastIndexOf('.')).toLowerCase();
  if (extension === '.jsx') return 'jsx';
  if (extension === '.tsx') return 'tsx';
  if (extension === '.ts') return 'ts';
  if (extension === '.css') return 'css';
  if (extension === '.json') return 'json';
  if (extension === '.svg') return 'dataurl';
  return 'js';
}

function makePublicAssetMap(filesByPath, assetData) {
  const publicAssets = new Map();
  for (const [path, content] of filesByPath) {
    if (path.startsWith('public/') && /\.svg$/i.test(path) && typeof content === 'string') {
      publicAssets.set(`/${path.slice('public/'.length)}`, `data:image/svg+xml;charset=utf-8,${encodeURIComponent(content)}`);
    }
  }
  for (const [path, dataUrl] of assetData) {
    if (path.startsWith('public/')) publicAssets.set(`/${path.slice('public/'.length)}`, dataUrl);
  }
  return publicAssets;
}

function rewritePublicAssetAttributes(source, publicAssets) {
  const replaceAsset = (whole, prefix, quote, url, suffix = '') => {
    const asset = publicAssets.get(url.split(/[?#]/)[0]);
    return asset ? `${prefix}${quote}${asset}${quote}${typeof suffix === 'string' ? suffix : ''}` : whole;
  };
  return source
    .replace(/(\b(?:src|href|poster)\s*=\s*)(["'])(\/[^"'\\\s]+)\2/gi, replaceAsset)
    .replace(/(\b(?:src|href|poster)\s*=\s*\{\s*)(["'])(\/[^"'\\\s]+)\2(\s*\})/gi, replaceAsset);
}

function splitImportQuery(specifier) {
  const value = String(specifier || '');
  const queryStart = value.indexOf('?');
  return { pathname: queryStart < 0 ? value : value.slice(0, queryStart), query: queryStart < 0 ? '' : value.slice(queryStart + 1) };
}

function packageParts(specifier) {
  const { pathname } = splitImportQuery(specifier);
  const parts = pathname.split('/');
  const packageName = pathname.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
  return { packageName, subpath: parts.slice(packageName.split('/').length).join('/') };
}

function nodeModulesPackageSpecifier(specifier, importer) {
  const raw = String(specifier || '').replaceAll('\\', '/');
  if (raw.startsWith('node_modules/')) return raw.slice('node_modules/'.length);
  if (!raw.startsWith('.') && !raw.startsWith('/')) return null;

  const { pathname, query } = splitImportQuery(raw);
  const importerDirectory = importer ? importer.split('/').slice(0, -1).join('/') : '';
  const projectPath = cleanPath(pathname.startsWith('/')
    ? pathname.slice(1)
    : `${importerDirectory ? `${importerDirectory}/` : ''}${pathname}`);
  if (!projectPath) return null;

  const parts = projectPath.split('/');
  const nodeModulesIndex = parts.lastIndexOf('node_modules');
  if (nodeModulesIndex < 0) return null;
  const packagePath = parts.slice(nodeModulesIndex + 1);
  const packageLength = packagePath[0]?.startsWith('@') ? 2 : 1;
  if (packagePath.length < packageLength) return null;
  const packageName = packagePath.slice(0, packageLength).join('/');
  const subpath = packagePath.slice(packageLength).join('/');
  return `${packageName}${subpath ? `/${subpath}` : ''}${query ? `?${query}` : ''}`;
}

function dependencyVersion(packageName, dependencies) {
  const range = dependencies[packageName];
  if (!range) throw new Error(`Пакет «${packageName}» не указан в package.json и не может быть подключён в предпросмотре.`);
  return String(range).match(/\d+(?:\.\d+){0,2}(?:-[\da-z.-]+)?/i)?.[0] || 'latest';
}

function packageAssetUrl(specifier, dependencies) {
  const { pathname, query } = splitImportQuery(specifier);
  if (!query || pathname.startsWith('.') || pathname.startsWith('/')) return null;
  if (!new URLSearchParams(query).has('url')) return null;
  const { packageName, subpath } = packageParts(pathname);
  if (!packageName || !subpath || !dependencies[packageName]) return null;
  const version = dependencyVersion(packageName, dependencies);
  return `https://cdn.jsdelivr.net/npm/${packageName}@${version}/${subpath}`;
}

function externalUrl(specifier, dependencies) {
  const { pathname, query } = splitImportQuery(specifier);
  const { packageName, subpath } = packageParts(pathname);
  const version = dependencyVersion(packageName, dependencies);
  const path = `https://esm.sh/${packageName}@${version}${subpath ? `/${subpath}` : ''}`;
  const parameters = new URLSearchParams(query);
  if (pathname !== 'react') parameters.set('external', 'react');
  const search = parameters.toString();
  return search ? `${path}?${search}` : path;
}

/** Bundle a Vite-style app from in-memory project files. The esbuild API is injected for browser/Node use. */
export async function bundleProjectSources(esbuild, { files, assets = [], entry, inlineEntry, extraImports = [], version = 'preview' }) {
  const filesByPath = new Map(files
    .filter(file => typeof file?.path === 'string' && typeof file?.content === 'string')
    .map(file => [cleanPath(file.path), file.content]));
  const assetData = new Map();
  for (const asset of assets) {
    const path = cleanPath(asset?.path);
    if (!path || typeof asset?.dataUrl !== 'string' || !/^data:[^,]+;base64,/i.test(asset.dataUrl)) continue;
    assetData.set(path, asset.dataUrl);
    if (!filesByPath.has(path)) filesByPath.set(path, '');
  }
  const publicAssets = makePublicAssetMap(filesByPath, assetData);
  const sourceEntry = cleanPath(entry);
  if (inlineEntry !== undefined) filesByPath.set(sourceEntry, inlineEntry);
  if (!sourceEntry || !filesByPath.has(sourceEntry)) throw new Error(`Файл запуска «${entry}» не загружен из проекта.`);
  const bundledExtraImports = [...new Set(extraImports.map(cleanPath).filter(path => path && filesByPath.has(path)))];
  let safeEntry = sourceEntry;
  if (bundledExtraImports.length) {
    let suffix = 0;
    safeEntry = '__sborka_preview_entry__.js';
    while (filesByPath.has(safeEntry)) safeEntry = `__sborka_preview_entry_${++suffix}.js`;
    const imports = [...bundledExtraImports, sourceEntry].map(path => `import ${JSON.stringify(`./${path}`)};`).join('\n');
    filesByPath.set(safeEntry, imports);
  }

  let packageData = {};
  try {
    const packageJson = filesByPath.get('package.json');
    packageData = packageJson ? JSON.parse(packageJson) : {};
  } catch {
    throw new Error('package.json содержит некорректный JSON.');
  }
  const dependencies = { react: '^18.3.1', 'react-dom': '^18.3.1', ...(packageData.dependencies || {}), ...(packageData.devDependencies || {}), ...(packageData.peerDependencies || {}) };
  const externalImports = new Set();

  const result = await esbuild.build({
    absWorkingDir: '/',
    entryPoints: [safeEntry],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'browser',
    target: ['es2020'],
    jsx: 'automatic',
    outdir: '/__sborka_preview__',
    entryNames: 'app',
    assetNames: 'assets/[name]-[hash]',
    define: {
      'import.meta.env': JSON.stringify({ BASE_URL: '/', MODE: 'preview', DEV: true, PROD: false, VITE_APP_VERSION: version }),
      'process.env.NODE_ENV': JSON.stringify('development'),
    },
    loader: { '.svg': 'dataurl', '.png': 'dataurl', '.jpg': 'dataurl', '.jpeg': 'dataurl', '.webp': 'dataurl', '.woff': 'dataurl', '.woff2': 'dataurl' },
    logLevel: 'silent',
    plugins: [{
      name: 'sborka-in-memory-project',
      setup(build) {
        const resolvePackageImport = specifier => {
          const assetUrl = packageAssetUrl(specifier, dependencies);
          if (assetUrl) return { path: assetUrl, namespace: 'sborka-preview-package-asset' };
          const { packageName } = packageParts(specifier);
          if (!dependencies[packageName]) {
            return { errors: [{ text: `Пакет «${packageName}» не указан в package.json и не может быть подключён в предпросмотре.` }] };
          }
          externalImports.add(specifier);
          return { path: specifier, external: true };
        };

        build.onResolve({ filter: /.*/ }, args => {
          if (args.kind === 'entry-point') return { path: safeEntry, namespace: 'project' };
          if (Object.prototype.hasOwnProperty.call(previewPlatformShims, args.path)) return { path: args.path, namespace: 'sborka-preview-platform' };
          if (args.kind === 'url-token' && /^(?:https?:|data:|blob:)/i.test(args.path)) return { path: args.path, external: true };
          if (/^(?:https?:|data:|blob:)/i.test(args.path)) return { path: args.path, external: true };
          const nodeModulesImport = nodeModulesPackageSpecifier(args.path, args.importer);
          if (args.path.startsWith('.') || args.path.startsWith('/') || args.path.startsWith('@/') || args.path.startsWith('~/')) {
            const resolved = resolveProjectFile(filesByPath, args.path, args.importer);
            if (resolved) return { path: resolved, namespace: 'project' };
            if (args.kind === 'url-token') return { path: args.path, external: true };
            if (nodeModulesImport) return resolvePackageImport(nodeModulesImport);
            return { errors: [{ text: `Не найден локальный файл «${args.path}» (из ${args.importer || safeEntry}).` }] };
          }
          if (args.kind === 'url-token') return { path: args.path, external: true };
          return resolvePackageImport(nodeModulesImport || args.path);
        });
        build.onLoad({ filter: /.*/, namespace: 'sborka-preview-package-asset' }, args => ({
          contents: `export default ${JSON.stringify(args.path)};`,
          loader: 'js',
        }));
        build.onLoad({ filter: /.*/, namespace: 'sborka-preview-platform' }, args => ({
          contents: previewPlatformShims[args.path],
          loader: 'js',
        }));
        build.onLoad({ filter: /.*/, namespace: 'project' }, args => {
          const path = cleanPath(args.path);
          const assetUrl = assetData.get(path);
          if (assetUrl) {
            const match = assetUrl.match(/^data:[^,]+;base64,([a-z\d+/=]+)$/i);
            if (!match) return { errors: [{ text: `Бинарный ресурс «${path}» имеет некорректный base64.` }] };
            const bytes = Uint8Array.from(atob(match[1]), character => character.charCodeAt(0));
            return { contents: bytes, loader: 'dataurl' };
          }
          const content = filesByPath.get(path);
          if (typeof content !== 'string') return { errors: [{ text: `Файл «${args.path}» отсутствует в загруженном проекте.` }] };
          const loader = loaderFor(args.path);
          const source = ['js', 'jsx', 'tsx', 'ts'].includes(loader) ? rewritePublicAssetAttributes(content, publicAssets) : content;
          return { contents: source, loader, resolveDir: `/${args.path.split('/').slice(0, -1).join('/')}` };
        });
      },
    }],
  });

  const javascriptFile = result.outputFiles.find(file => file.path.endsWith('.js'));
  if (!javascriptFile) throw new Error('Сборщик не создал JavaScript bundle.');
  const stylesheet = result.outputFiles.find(file => file.path.endsWith('.css'))?.text || '';
  const importMap = {};
  for (const specifier of externalImports) importMap[specifier] = externalUrl(specifier, dependencies);
  return { entry: sourceEntry, javascript: javascriptFile.text, stylesheet, importMap, externalImports: [...externalImports] };
}
