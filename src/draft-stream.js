import { parse, Allow } from 'partial-json';
import {isContextFile} from './context-budget.js';
// Drafts are temporary and must never be treated as accepted changes.
export function parseDraft(raw) {
  if(typeof raw!=='string'||raw.length>4_000_000)return {files:[],ui:null};
  try {
    const value=parse(raw.replace(/^\s*```(?:json)?\s*/i,''),Allow.STR|Allow.OBJ|Allow.ARR);
    const files=Array.isArray(value?.files)?value.files.filter(f=>f&&isContextFile(f.path)&&typeof f.content==='string'&&f.content.length<=500_000).slice(0,8).map(({path,content})=>({path,content})):[];
    const patches=Array.isArray(value?.patches)?value.patches.filter(p=>p&&isContextFile(p.path)&&typeof p.newText==='string'&&p.newText.length<=10000).slice(0,8).map(({path,newText})=>({path,newText})):[];
    return {files,patches,ui:value?.ui&&typeof value.ui==='object'&&!Array.isArray(value.ui)?value.ui:null};
  } catch {return {files:[],ui:null};}
}
