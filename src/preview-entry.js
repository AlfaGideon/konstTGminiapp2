// Resolve the actual module declared by an HTML page, not a guessed src/main.jsx.
// Project paths remain relative to the selected HTML file, with no network access.
export function resolvePreviewEntry(source, htmlPath = 'index.html') {
  if (!source) throw Error('Встроенный module script пока не поддерживается в локальном предпросмотре. Вынесите его в отдельный файл.');
  if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(source)) throw Error('Внешний module script недоступен в локальном предпросмотре.');
  let raw;
  try { raw = decodeURIComponent(source.split(/[?#]/, 1)[0]); } catch { throw Error('Некорректный путь module script.'); }
  if (!raw || raw.includes('\\')) throw Error('Некорректный путь module script.');
  const parts = raw.startsWith('/') ? [] : htmlPath.split('/').slice(0, -1);
  for (const part of raw.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') { if (!parts.length) throw Error('Путь module script выходит за пределы проекта.'); parts.pop(); }
    else parts.push(part);
  }
  if (!parts.length) throw Error('Некорректный путь module script.');
  return parts.join('/');
}
