import {isContextFile, FILE_LIMIT} from './context-budget.js';
export function validateToolRequests(value){
  if(!Array.isArray(value)||value.length<1||value.length>3)throw Error('Можно запросить от одного до трёх инструментов');
  return value.map(request=>{
    if(!request||typeof request!=='object'||Array.isArray(request))throw Error('Неверный запрос инструмента');
    const keys=Object.keys(request);
    if(request.type==='read_file'){
      if(keys.some(k=>!['type','path'].includes(k))||!isContextFile(request.path))throw Error('Недопустимый путь файла');
      return {type:'read_file',path:request.path};
    }
    if(request.type==='search'){
      if(keys.some(k=>!['type','query'].includes(k))||typeof request.query!=='string'||request.query.trim().length<2||request.query.length>100||/[\r\n]/.test(request.query))throw Error('Неверный поисковый запрос');
      return {type:'search',query:request.query.trim()};
    }
    throw Error('Неизвестный инструмент');
  });
}
export function executeFileTools(requests,files){
  const valid=validateToolRequests(requests),safe=files.filter(f=>isContextFile(f.path)&&typeof f.content==='string');
  let remaining=9000;const fullPaths=[];const output=[];
  for(const request of valid){
    if(request.type==='read_file'){
      const file=safe.find(f=>f.path===request.path);
      if(!file){output.push(`Файл ${request.path}: недоступен среди загруженных.`);continue;}
      if(file.content.length>FILE_LIMIT){output.push(`Файл ${request.path}: слишком велик для полного чтения (${file.content.length} символов). Используйте поиск или разбейте файл.`);continue;}
      const block=`ФАЙЛ: ${file.path}\n${file.content}\n`;
      if(block.length>remaining){output.push(`Файл ${file.path}: превышен бюджет чтения.`);continue;}
      remaining-=block.length;output.push(block);fullPaths.push(file.path);
    }else{
      const query=request.query.toLowerCase(),matches=[];
      for(const file of safe){
        if(file.content.length>60000)continue;
        const lines=file.content.split('\n');
        for(let i=0;i<lines.length&&matches.length<12;i++)if(lines[i].toLowerCase().includes(query))matches.push(`${file.path}:${i+1}: ${lines[i].slice(0,180)}`);
        if(matches.length>=12)break;
      }
      let block=`ПОИСК ${JSON.stringify(request.query)}:\n${matches.join('\n')||'Совпадений нет среди загруженных файлов.'}\n`;
      if(block.length>remaining)block=block.slice(0,Math.max(0,remaining));remaining-=block.length;output.push(block);
    }
  }
  return {text:output.join('\n'),fullPaths};
}
