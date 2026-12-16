import React, {useEffect, useState} from 'react';
import { Sparkles, Clock, Plus, Code2, Link2, Check } from 'lucide-react';
const icons={sparkles:Sparkles,clock:Clock,plus:Plus,code:Code2,link:Link2,check:Check};
function Icon({name}){const C=icons[name];return C?<C size={15}/>:null;}
function useStoredValue(id, fallback){
  const key=`sborka-widget-value:${id}`;
  const [value,setValue]=useState(()=>{try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}});
  useEffect(()=>{try{localStorage.setItem(key,JSON.stringify(value));}catch{}},[key,value]);
  return [value,setValue];
}
function Counter({widget}){
  const [count,setCount]=useStoredValue(widget.id,widget.props.initial||0);const safe=Number.isFinite(count)?count:0;
  return <div className="ui-widget ui-counter"><span>{widget.props.label||'Счётчик'}: <b>{safe}</b></span><div><button aria-label="Уменьшить" onClick={()=>setCount(Math.max(-100000,safe-1))}>−</button><button aria-label="Увеличить" onClick={()=>setCount(Math.min(100000,safe+1))}>+</button><button onClick={()=>setCount(widget.props.initial||0)}>Сброс</button></div></div>;
}
function Timer({widget}){
  const duration=widget.props.seconds||1500;const [saved,setSaved]=useStoredValue(widget.id,{remaining:duration,end:0});const [now,setNow]=useState(Date.now());
  const state=saved&&typeof saved==='object'?saved:{remaining:duration,end:0};const seconds=state.end?Math.max(0,Math.ceil((state.end-now)/1000)):Math.max(0,Math.min(86400,Number(state.remaining)||0));
  useEffect(()=>{if(!state.end)return;if(seconds<=0){setSaved({remaining:0,end:0});return;}const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[state.end,seconds]);
  return <div className="ui-widget ui-counter"><span>{widget.props.label||'Таймер'}: <b>{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}</b></span><div><button onClick={()=>{setNow(Date.now());setSaved({remaining:seconds,end:state.end?0:Date.now()+seconds*1000});}}>{state.end&&seconds?'Пауза':'Старт'}</button><button onClick={()=>setSaved({remaining:duration,end:0})}>Сброс</button></div></div>;
}
export function WidgetSlot({name,ui,onAction,onLink}){
  const widgets=ui.widgets.filter(w=>w.slot===name);if(!widgets.length)return null;
  return <div className={`ui-widget-slot slot-${name}`}>{widgets.map(widget=>{
    const p=widget.props;switch(widget.type){
      case 'stat-card':return <div className="ui-widget ui-stat" key={widget.id}><Icon name={p.icon}/><span><small>{p.title}</small><b>{p.value}</b>{p.hint&&<small>{p.hint}</small>}</span></div>;
      case 'action-button':return <button className={`ui-widget ui-action ${p.icon?'has-icon':''}`} key={widget.id} onClick={()=>onAction(p.action,p.message)} title={p.label} aria-label={p.label}><Icon name={p.icon}/><span>{p.label}</span></button>;
      case 'note':return <div className={`ui-widget ui-note tone-${p.tone||'info'}`} key={widget.id}>{p.text}</div>;
      case 'quick-links':return <div className="ui-widget ui-links" key={widget.id}>{p.items.map((item,i)=><button key={i} onClick={()=>onLink(item.url)}><Link2 size={13}/>{item.label}</button>)}</div>;
      case 'timer':return <Timer key={widget.id} widget={widget}/>;
      case 'counter':return <Counter key={widget.id} widget={widget}/>;
      case 'image':return <img className="ui-widget ui-image" key={widget.id} src={p.url} alt={p.alt||''} referrerPolicy="no-referrer"/>;
      case 'divider':return <hr className="ui-divider" key={widget.id}/>;
      default:return null;
    }
  })}</div>;
}
