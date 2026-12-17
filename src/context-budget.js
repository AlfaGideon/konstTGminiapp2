// Bounds are in JS UTF-16 characters, not provider tokens or a price estimate.
export const CONTEXT_LIMIT = 18000;
export const FILE_LIMIT = 6000;
export const HISTORY_LIMIT = 6000;
export const PROMPT_LIMIT = 12000;
const skip = /(^|\/)(?:node_modules|vendor|dist|build|android|coverage|\.git|\.next|\.output)(\/|$)|(^|\/)(?:package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|composer\.lock|poetry\.lock|pipfile\.lock|cargo\.lock|gemfile\.lock|gradle\.lockfile|\.env(?:\..*)?|[^/]*\.(?:pem|key|p12|pfx|jks|keystore))$/i;
const binaryOrSecret = /(?:\.(?:png|jpe?g|gif|webp|ico|pdf|zip|gz|tar|7z|rar|apk|aab|jar|class|so|dll|exe|woff2?|ttf|eot|mp3|mp4|mov|webm|sqlite|db|bin)$|(?:^|\/)(?:credentials(?:\.[^/]*)?|secrets?(?:\.[^/]*)?|id_rsa|id_ed25519)$)/i;
export function isContextFile(path) { return typeof path === 'string' && path.length > 0 && path.length <= 300 && !skip.test(path) && !binaryOrSecret.test(path) && !/[\\\x00-\x1f]/.test(path) && !path.startsWith('/') && !path.split('/').some(part=>!part||part==='.'||part==='..'); }
export function prepareProjectContext(files, prompt) {
  const safe = files.filter(f => isContextFile(f.path) && typeof f.content === 'string');
  const query = prompt.toLowerCase();
  const words = [...new Set(query.match(/[a-zа-яё0-9_-]{4,}/giu) || [])].slice(0,40);
  const scored = safe.map(file=>{
    const path=file.path.toLowerCase(), name=path.split('/').at(-1);
    let score=query.includes(path)?1000:query.includes(name)&&name.length>=4?700:0;
    for (const word of words) if (path.includes(word)) score+=20;
    if (/^(readme\.md|package\.json|index\.html|src\/(?:app|main)\.[a-z]+)$/i.test(path)) score+=2;
    return {file,score};
  }).sort((a,b)=>b.score-a.score || a.file.path.localeCompare(b.file.path));
  let used=0;const selected=[];const skippedLarge=[];
  for (const {file,score} of scored) {
    if(file.content.length>FILE_LIMIT){skippedLarge.push(file.path);continue;}
    if(score===0)continue;
    const block=`ФАЙЛ: ${file.path}\n${file.content}\n`;
    if (used+block.length > CONTEXT_LIMIT)continue;
    selected.push(file);used+=block.length;
    if(selected.length===6)break;
  }
  let names='';
  for (const file of safe) {const line=`${file.path} (${file.content.length} символов)\n`;if(names.length+line.length>1800)break;names+=line;}
  return {text:selected.map(file=>`ФАЙЛ: ${file.path}\n${file.content}\n`).join('\n'),names,paths:selected.map(file=>file.path),chars:used,excluded:files.length-selected.length,skippedLarge};
}
export function prepareHistory(messages, prompt) {
  let left=HISTORY_LIMIT; const history=[];
  for (const m of messages.slice(-10).reverse()) {
    if(m.error || !['user','assistant'].includes(m.role) || typeof m.text!=='string' || !m.text.trim())continue;
    if(left<=30)break;
    const allowance=Math.min(left,1500);const content=m.text.length>allowance ? m.text.slice(0,allowance-1)+'…' : m.text;
    history.unshift({role:m.role,content});left-=content.length;
  }
  return [...history,{role:'user',content:prompt}];
}
export function prepareFileIndex(paths,sizes,loaded,prompt){
  const words=[...new Set((prompt.toLowerCase().match(/[a-zа-яё0-9_.\/-]{4,}/giu)||[]))].slice(0,30), have=new Set(loaded.map(f=>f.path));
  return [...new Set(paths.filter(isContextFile))].map(path=>({path,score:words.reduce((n,w)=>n+(path.toLowerCase().includes(w)||w.includes(path.toLowerCase())?1:0),0)})).sort((a,b)=>b.score-a.score||a.path.localeCompare(b.path)).slice(0,100).map(({path})=>`${path}${Number.isFinite(sizes?.[path])?` (${sizes[path]} байт)`:''}${have.has(path)?' [загружен]':''}`).join('\n').slice(0,5000);
}
