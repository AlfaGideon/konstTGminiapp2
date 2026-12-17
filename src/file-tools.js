import {isContextFile, FILE_LIMIT} from './context-budget.js';
export const MAX_LOADED_FILE=250000;
export function validateToolRequests(value){
  if(!Array.isArray(value)||value.length<1||value.length>3)throw Error('Можно запросить от одного до трёх инструментов');
  return value.map(request=>{
    if(!request||typeof request!=='object'||Array.isArray(request))throw Error('Неверный запрос инструмента');
    const keys=Object.keys(request);
    if(request.type==='read_file'){
      if(keys.some(k=>!['type','path','offset','limit'].includes(k))||!isContextFile(request.path))throw Error('Недопустимый путь файла');
      if(request.offset!==undefined&&(!Number.isSafeInteger(request.offset)||request.offset<0||request.offset>MAX_LOADED_FILE))throw Error('Недопустимое смещение');
      if(request.limit!==undefined&&(!Number.isSafeInteger(request.limit)||request.limit<1||request.limit>FILE_LIMIT))throw Error('Недопустимый размер фрагмента');
      return {type:'read_file',path:request.path,...(request.offset!==undefined?{offset:request.offset}:{}),...(request.limit!==undefined?{limit:request.limit}:{})};
    }
    if(request.type==='search'){
      if(keys.some(k=>!['type','query'].includes(k))||typeof request.query!=='string'||request.query.trim().length<2||request.query.length>100||/[\r\n]/.test(request.query))throw Error('Неверный поисковый запрос');
      return {type:'search',query:request.query.trim()};
    }
    throw Error('Неизвестный инструмент');
  });
}
export function executeFileTools(requests,files){
  const valid=validateToolRequests(requests),safe=files.filter(f=>isContextFile(f.path)&&typeof f.content==='string'&&f.content.length<=MAX_LOADED_FILE);
  let remaining=9000;const fullPaths=[], evidence=[],output=[];
  for(const request of valid){
    if(request.type==='read_file'){
      const file=safe.find(f=>f.path===request.path);
      if(!file){output.push(`Файл ${request.path}: недоступен среди загруженных или слишком велик.`);continue;}
      if(file.content.length>FILE_LIMIT&&request.offset===undefined){output.push(`Файл ${request.path}: слишком велик для полного чтения (${file.content.length} символов). Запросите фрагмент с offset и limit.`);continue;}
      const offset=request.offset||0, limit=request.limit||FILE_LIMIT, slice=file.content.slice(offset,offset+limit);
      if(offset>=file.content.length&&file.content.length){output.push(`Файл ${file.path}: смещение за пределами файла.`);continue;}
      const block=`ФАЙЛ: ${file.path} (символы ${offset}–${offset+slice.length} из ${file.content.length})\n${slice}\n`;
      if(block.length>remaining){output.push(`Файл ${file.path}: превышен бюджет чтения.`);continue;}
      remaining-=block.length;output.push(block);evidence.push({path:file.path,text:slice});if(offset===0&&slice.length===file.content.length)fullPaths.push(file.path);
    }else{
      const query=request.query.toLowerCase(),matches=[];
      for(const file of safe){
        const lines=file.content.split('\n');let offset=0;
        for(let i=0;i<lines.length&&matches.length<12;i++){
          const line=lines[i];if(line.toLowerCase().includes(query)){const excerpt=line.slice(0,180);matches.push({path:file.path,offset,line:i+1,text:excerpt});}offset+=line.length+1;
        }
        if(matches.length>=12)break;
      }
      const head=`ПОИСК ${JSON.stringify(request.query)}:\n`;let block=head;
      for(const m of matches){const line=`${m.path}:${m.line} (offset ${m.offset}): ${m.text}\n`;if(block.length+line.length>remaining)break;block+=line;evidence.push({path:m.path,text:m.text});}
      if(!matches.length)block+='Совпадений нет среди загруженных файлов.\n';
      if(block.length>remaining)block=block.slice(0,Math.max(0,remaining));remaining-=block.length;output.push(block);
    }
  }
  return {text:output.join('\n'),fullPaths,evidence};
}
// Caller must ask for user consent first; only indexed files from the selected GitHub project are allowed.
export async function loadRequestedGithubFiles(requests,files,{project,token,paths,sizes={},request}){
  const needed=[...new Set(validateToolRequests(requests).filter(x=>x.type==='read_file').map(x=>x.path))].filter(path=>!files.some(f=>f.path===path));
  if(!needed.length)return files;
  if(!project?.owner||!project?.repo||!token) return files;
  const result=[...files];
  for(const path of needed){
    if(!paths.includes(path)||!isContextFile(path))throw Error(`Файл ${path} отсутствует в индексе выбранного проекта`);
    if(Number.isFinite(sizes[path])&&sizes[path]>MAX_LOADED_FILE)throw Error(`Файл ${path} больше лимита ${MAX_LOADED_FILE} байт`);
    const base=`https://api.github.com/repos/${encodeURIComponent(project.owner)}/${encodeURIComponent(project.repo)}`;
    const response=await request(`${base}/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(project.branch||'main')}`,{headers:{Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json'}});
    if(!response.ok)throw Error(`Не удалось загрузить ${path}: GitHub ${response.status}`);
    const blob=await response.json();
    if(blob?.type&&blob.type!=='file'||typeof blob?.content!=='string'||blob.encoding!=='base64'||blob.content.length>MAX_LOADED_FILE*2||Number(blob.size)>MAX_LOADED_FILE)throw Error(`Файл ${path} недоступен или слишком велик`);
    const bytes=Uint8Array.from(atob(blob.content.replace(/\s/g,'')),c=>c.charCodeAt(0));if(bytes.length>MAX_LOADED_FILE||bytes.includes(0))throw Error(`Файл ${path} слишком велик или не является текстом`);
    let content;try{content=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{throw Error(`Файл ${path} не является текстом UTF-8`);}
    if(content.length>MAX_LOADED_FILE)throw Error(`Файл ${path} слишком велик`);
    result.push({path,content});
  }
  return result;
}
