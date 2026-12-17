import { isWritableProjectPath } from './file-patches.js';

export const LOCAL_PROJECT_KEY = 'sborka-local-files';
function parseLocalProject(raw) {
    const files = JSON.parse(raw);
    if (!Array.isArray(files) || !files.length || files.length > 120) throw Error('Некорректная копия локального проекта');
    const paths = new Set(); let size = 0;
    for (const file of files) {
      if (!file || typeof file.path !== 'string' || !file.path || file.path.startsWith('/') || file.path.split('/').includes('..') || typeof file.content !== 'string' || paths.has(file.path)) throw Error('Некорректная копия локального проекта');
      paths.add(file.path); size += file.content.length;
      if (size > 2_000_000) throw Error('Локальный проект слишком велик');
    }
    return files;
}
export function readLocalProject(storage, fallback) {
  try { const raw=storage.getItem(LOCAL_PROJECT_KEY); return raw ? parseLocalProject(raw) : fallback; }
  catch { return fallback; }
}
export function mergeLocalChanges(files, changes) {
  if (!Array.isArray(changes) || !changes.length) throw Error('Нет изменений для сохранения');
  const merged = new Map(files.map(file => [file.path, file]));
  for (const file of changes) {
    if (!file || !isWritableProjectPath(file.path) || typeof file.content !== 'string') throw Error('Недопустимый файл в изменениях');
    merged.set(file.path, {path:file.path, content:file.content});
  }
  const result = [...merged.values()];
  if (result.length > 120 || result.reduce((n,file)=>n+file.content.length,0) > 2_000_000) throw Error('Проект слишком велик для локального хранения');
  return result;
}
export function saveLocalProject(storage, files, changes) {
  const existing=storage.getItem(LOCAL_PROJECT_KEY);
  if(existing) { try { parseLocalProject(existing); } catch { throw Error('Сохранённый проект повреждён; исходные данные оставлены без изменений'); } }
  const next = mergeLocalChanges(files, changes);
  storage.setItem(LOCAL_PROJECT_KEY, JSON.stringify(next));
  return next;
}
