import { resolvePreviewEntry } from './preview-entry.js';
import * as esbuild from 'esbuild-wasm';
import wasmUrl from '../node_modules/esbuild-wasm/esbuild.wasm?url';
import react from '../node_modules/react/cjs/react.production.min.js?raw';
import jsxRuntime from '../node_modules/react/cjs/react-jsx-runtime.production.min.js?raw';
import reactDom from '../node_modules/react-dom/cjs/react-dom.production.min.js?raw';
import scheduler from '../node_modules/scheduler/cjs/scheduler.production.min.js?raw';
import lucide from '../node_modules/lucide-react/dist/cjs/lucide-react.js?raw';

const vendors={'react':react,'react/jsx-runtime':jsxRuntime,'react-dom':reactDom,'react-dom/client':'module.exports = require("react-dom");','scheduler':scheduler,'lucide-react':lucide};
let init;
const transformCache=new Map();
function initialize(){return init ||= esbuild.initialize({wasmURL:wasmUrl}).catch(error=>{init=null;throw error;});}
function normalized(path){const result=[];for(const part of path.split('/')){if(!part||part==='.')continue;if(part==='..'){if(!result.length)throw Error('Импорт за пределами проекта');result.pop();}else result.push(part);}return result.join('/');}
const extCandidates=['','.jsx','.tsx','.js','.mjs','.cjs','.ts','.json','.css','.svg','/index.jsx','/index.tsx','/index.js','/index.ts'];
function escStyle(value){return value.replace(/<\/style/gi,'<\\/style');}
function escScript(value){return value.replace(/<\/script/gi,'<\\/script');}
const csp="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'";
export function previewEntryFromHtml(html, htmlPath='index.html') {
  const doc=new DOMParser().parseFromString(html,'text/html');
  const modules=doc.querySelectorAll('script[type="module"]');
  if(modules.length>1)throw Error('Несколько module script пока не поддерживаются в локальном предпросмотре.');
  return modules.length ? resolvePreviewEntry(modules[0].getAttribute('src'),htmlPath) : null;
}
// Opaque sandbox: no same-origin, persistent storage, network or native bridge.
export async function buildProjectPreview(files, entry, htmlPath='index.html', token=''){
  const map=new Map(files.filter(f=>f&&typeof f.path==='string'&&typeof f.content==='string').map(f=>[f.path,f.content]));
  if(map.size>120||[...map.values()].reduce((n,s)=>n+s.length,0)>2_000_000)throw Error('Проект слишком велик для локального предпросмотра');
  const html=map.get(htmlPath);if(typeof html!=='string')throw Error(`Файл ${htmlPath} не загружен в проект`);
  if(entry&&!map.has(entry))throw Error(`Файл запуска ${entry} не загружен в проект`);
  const doc=new DOMParser().parseFromString(html,'text/html');
  doc.querySelectorAll('link,base,meta[http-equiv],iframe,object,embed').forEach(n=>n.remove());
  if(entry)doc.querySelectorAll('script').forEach(n=>n.remove());
  const policy=doc.createElement('meta');policy.httpEquiv='Content-Security-Policy';policy.content=csp;doc.head.prepend(policy);
  // Opaque sandbox origins cannot access Web Storage. Give preview code a temporary,
  // isolated in-memory substitute, never the application's real credentials/storage.
  const storage=doc.createElement('script');storage.textContent=`(()=>{for(const name of ['localStorage','sessionStorage']){const m=new Map();try{Object.defineProperty(window,name,{configurable:true,value:{get length(){return m.size},key:i=>[...m.keys()][i]??null,getItem:k=>m.has(String(k))?m.get(String(k)):null,setItem:(k,v)=>m.set(String(k),String(v)),removeItem:k=>m.delete(String(k)),clear:()=>m.clear()}})}catch{}}})();`;doc.head.append(storage);
  const linkedStyles=new Map();
  for(const match of html.matchAll(/<link\b[^>]*href=["']([^"']+\.css)["'][^>]*>/gi)){let path;try{path=normalized((match[1].startsWith('/')?'':htmlPath.includes('/')?htmlPath.slice(0,htmlPath.lastIndexOf('/')+1):'')+match[1]);}catch{continue;}if(map.has(path))linkedStyles.set(path,map.get(path));}
  if(!entry){
    for(const script of doc.querySelectorAll('script[src]')){let path;try{path=normalized((htmlPath.includes('/')?htmlPath.slice(0,htmlPath.lastIndexOf('/')+1):'')+script.getAttribute('src'));}catch{script.remove();continue;}if(map.has(path)&&/\.js$/i.test(path)){script.removeAttribute('src');script.textContent=escScript(map.get(path));}else script.remove();}
    const style=doc.createElement('style');style.textContent=[...linkedStyles.values()].map(escStyle).join('\n');doc.head.append(style);
    return '<!doctype html>'+doc.documentElement.outerHTML;
  }
  await initialize();const styles=linkedStyles;
  const plugin={name:'local-project',setup(build){
    build.onResolve({filter:/.*/},args=>{
      const p=args.path;
      if(Object.hasOwn(vendors,p))return {path:p,namespace:'vendor'};
      const alias=p.startsWith('@/')||p.startsWith('~/');
      if(!alias&&!p.startsWith('.')&&!p.startsWith('/'))return {errors:[{text:`Пакет ${p} не входит в офлайн-предпросмотр`}]};
      let path;try{path=normalized(alias?'src/'+p.slice(2):p.startsWith('/')?p:args.resolveDir+'/'+p);}catch(e){return {errors:[{text:e.message}]};}
      const resolved=extCandidates.map(x=>path+x).find(x=>map.has(x));
      if(!resolved)return {errors:[{text:`Файл ${p} не загружен в проект`}]};
      return {path:resolved,namespace:'project'};
    });
    build.onLoad({filter:/.*/,namespace:'vendor'},args=>({contents:vendors[args.path],loader:'js'}));
    build.onLoad({filter:/.*/,namespace:'project'},async args=>{
      const code=map.get(args.path),suffix=args.path.split('.').pop().toLowerCase(),resolveDir=args.path.split('/').slice(0,-1).join('/');
      if(suffix==='css'){styles.set(args.path,code);return {contents:'',loader:'js',resolveDir};}
      if(suffix==='svg')return {contents:code,loader:'dataurl',resolveDir};
      const loader=({jsx:'jsx',tsx:'tsx',js:'jsx',mjs:'jsx',cjs:'jsx',ts:'ts',json:'json'})[suffix];
      if(!loader)return {errors:[{text:`Формат ${suffix} не поддерживается`}]};
      if(loader==='json')return {contents:code,loader,resolveDir};
      let cached=transformCache.get(args.path);
      if(!cached||cached.source!==code||cached.loader!==loader){const output=await esbuild.transform(code,{loader,jsx:'automatic',sourcefile:args.path});cached={source:code,loader,output:output.code};transformCache.set(args.path,cached);if(transformCache.size>120)transformCache.delete(transformCache.keys().next().value);}
      return {contents:cached.output,loader:'js',resolveDir};
    });
  }};
  const result=await esbuild.build({stdin:{contents:`import "/${entry}";`,resolveDir:'/',loader:'js'},bundle:true,write:false,format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},plugins:[plugin],logLevel:'silent'});
  const style=doc.createElement('style');style.textContent=[...styles.values()].map(escStyle).join('\n');doc.head.append(style);
  if(!doc.getElementById('root')){const root=doc.createElement('div');root.id='root';doc.body.append(root);}
  const monitor=doc.createElement('script');monitor.textContent=`window.addEventListener('error',e=>parent.postMessage({kind:'sborka-preview-error',token:${JSON.stringify(token)},message:String(e.message).slice(0,300)},'*'));window.addEventListener('unhandledrejection',e=>parent.postMessage({kind:'sborka-preview-error',token:${JSON.stringify(token)},message:String(e.reason).slice(0,300)},'*'));`;doc.head.append(monitor);
  const script=doc.createElement('script');script.textContent=escScript(result.outputFiles[0].text);doc.body.append(script);
  return '<!doctype html>'+doc.documentElement.outerHTML;
}
