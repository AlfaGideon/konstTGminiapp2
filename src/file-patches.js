import {isContextFile} from './context-budget.js';
import {MAX_LOADED_FILE} from './file-tools.js';
export function isWritableProjectPath(path){return isContextFile(path)&&!/^\.github\/workflows\//i.test(path)&&!/(^|\/)(?:\.gitmodules|\.npmrc|\.pypirc|\.dockerconfigjson)$/i.test(path);}
// Exact replacements only; all old text must have been sent to the model for this path.
export function applyModelPatches(patches,files,evidence){
  if(!Array.isArray(patches)||patches.length<1||patches.length>8)throw Error('Ожидается от 1 до 8 точечных правок');
  const originals=new Map(files.map(f=>[f.path,f.content])),updated=new Map();
  for(const p of patches){
    if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).some(k=>!['path','oldText','newText'].includes(k))||!isWritableProjectPath(p.path)||typeof p.oldText!=='string'||p.oldText.length<6||p.oldText.length>5000||typeof p.newText!=='string'||p.newText.length>10000)throw Error('Неверный формат точечной правки');
    const original=originals.get(p.path);if(typeof original!=='string'||original.length>MAX_LOADED_FILE)throw Error(`Файл ${p.path} недоступен для правки`);
    if(!evidence.some(e=>e.path===p.path&&e.text.includes(p.oldText)))throw Error(`Фрагмент ${p.path} не был передан модели`);
    const content=updated.get(p.path)??original,index=content.indexOf(p.oldText);
    if(index<0||content.indexOf(p.oldText,index+1)!==-1)throw Error(`Фрагмент ${p.path} не найден или неоднозначен`);
    const next=content.slice(0,index)+p.newText+content.slice(index+p.oldText.length);if(next.length>MAX_LOADED_FILE)throw Error('Файл после правки слишком велик');updated.set(p.path,next);
  }
  return [...updated].map(([path,content])=>({path,content}));
}
export function assertProjectFilesUnchanged(proposals,loadedPaths,loadedShas,remoteEntries){
  const current=new Map(remoteEntries.filter(item=>item.type==='blob').map(item=>[item.path,item.sha]));
  for(const file of proposals){
    if(!isWritableProjectPath(file.path))throw Error(`Недопустимый путь ${file.path}`);
    const existed=loadedPaths.includes(file.path),old=loadedShas?.[file.path],now=current.get(file.path);
    if((existed&&(!old||old!==now))||(!existed&&now))throw Error(`Файл ${file.path} изменился в GitHub после загрузки. Обновите проект и проверьте правки заново.`);
  }
}
