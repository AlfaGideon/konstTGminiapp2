export const UI_SLOTS=['topbar','sidebar','chat-header','composer-above','chat-messages-top','preview-header','files-panel-top','mobile-tabs-extra','settings-extra'];
export const UI_TYPES=['stat-card','action-button','note','quick-links','timer','counter','image','divider','notes','calculator','data-form'];
const ACTIONS=['newChat','openSettings','loadRepo','openPreview','checkUpdates','customMessage'];
const ICONS=['sparkles','clock','plus','code','link','check'];
const own=(value,key)=>Object.prototype.hasOwnProperty.call(value,key);
function obj(value,label){if(!value||typeof value!=='object'||Array.isArray(value))throw Error(`${label}: ожидается объект`);return value;}
function keys(value,allowed,label){for(const k of Object.keys(value))if(!allowed.includes(k))throw Error(`${label}: недопустимое поле ${k}`);}
function str(value,label,max=160){if(typeof value!=='string'||!value.trim()||value.length>max)throw Error(`${label}: неверный текст`);return value;}
function id(value){if(typeof value!=='string'||! /^[a-zA-Z0-9_-]{1,48}$/.test(value))throw Error('Неверный ID виджета');return value;}
function safeUrl(value,local=false){str(value,'URL',500);if(local&&/^\/icons\/[a-zA-Z0-9_./-]+$/.test(value)&&!value.includes('..'))return value;try{const url=new URL(value);if(url.protocol==='https:'&&!url.username&&!url.password&&![...url.searchParams.keys()].some(k=>/^(?:token|access_token|api_?key|password|secret|authorization)$/i.test(k)))return url.href;}catch{}throw Error('Разрешены только безопасные HTTPS-ссылки');}
function enumValue(value,allowed,label){if(!allowed.includes(value))throw Error(`${label}: недопустимое значение`);return value;}
function props(type,value) {
  const p=obj(value,'props');let allowed=[];
  switch(type){
    case 'stat-card':allowed=['title','value','hint','icon'];break;
    case 'action-button':allowed=['label','icon','action','message'];break;
    case 'note':allowed=['text','tone'];break;
    case 'quick-links':allowed=['items'];break;
    case 'timer':allowed=['label','seconds'];break;
    case 'counter':allowed=['label','initial'];break;
    case 'image':allowed=['url','alt'];break;
    case 'divider':allowed=[];break;
    case 'notes':case 'calculator':allowed=['label'];break;
    case 'data-form':allowed=['label','fields','buttons'];break;
  }
  keys(p,allowed,'props');const out={};
  for(const k of ['title','value','label','text','hint','message','alt'])if(own(p,k))out[k]=str(p[k],k,k==='text'||k==='message'?500:120);
  if(own(p,'icon'))out.icon=enumValue(p.icon,ICONS,'icon');
  if(type==='stat-card'){str(out.title,'title');str(out.value,'value');}
  if(type==='action-button'){str(out.label,'label');out.action=enumValue(p.action,ACTIONS,'action');if(out.action==='customMessage')str(out.message,'message',500);else if(own(p,'message'))throw Error('message допустимо только для customMessage');}
  if(type==='note'){str(out.text,'text',500);if(own(p,'tone'))out.tone=enumValue(p.tone,['info','warn','success'],'tone');}
  if(type==='quick-links'){
    if(!Array.isArray(p.items)||p.items.length<1||p.items.length>5)throw Error('quick-links: требуется от 1 до 5 ссылок');
    out.items=p.items.map(item=>{obj(item,'ссылка');keys(item,['label','url'],'ссылка');return{label:str(item.label,'label',80),url:safeUrl(item.url)}});
  }
  if(type==='image'){out.url=safeUrl(p.url,true);}
  if(type==='data-form'){
    if(!Array.isArray(p.fields)||p.fields.length<1||p.fields.length>8||!Array.isArray(p.buttons)||p.buttons.length>8)throw Error('data-form: до 8 полей и кнопок');
    const fields=new Map();out.fields=p.fields.map(f=>{obj(f,'поле');keys(f,['id','label','kind','initial'],'поле');const key=id(f.id);if(['__proto__','prototype','constructor'].includes(key)||fields.has(key))throw Error('Недопустимый ID поля');const kind=enumValue(f.kind,['text','list'],'kind');fields.set(key,kind);if(own(f,'initial')&&(kind!=='text'||typeof f.initial!=='string'||f.initial.length>500))throw Error('Неверное начальное значение');return {id:key,label:str(f.label,'label',80),kind,...(own(f,'initial')?{initial:f.initial}:{})};});
    out.buttons=p.buttons.map(b=>{obj(b,'кнопка');keys(b,['label','action'],'кнопка');obj(b.action,'action');const a=b.action;keys(a,['type','target','source','value'],'action');const type=enumValue(a.type,['setValue','appendToList','saveToStorage','evalExpression'],'action.type');
      if(type==='saveToStorage'){if(own(a,'target')||own(a,'source')||own(a,'value'))throw Error('saveToStorage не принимает аргументы');return {label:str(b.label,'label',80),action:{type}};}
      if(!fields.has(a.target)||fields.get(a.target)!==(type==='appendToList'?'list':'text'))throw Error('Несовместимое целевое поле');
      if(type==='evalExpression'&&(!own(a,'source')||own(a,'value')))throw Error('Для вычисления требуется поле-источник');
      if(own(a,'source')===own(a,'value'))throw Error('Укажите либо source, либо value');
      if(own(a,'source')&&fields.get(a.source)!=='text')throw Error('Источник должен быть текстовым полем');
      if(own(a,'value')&&(typeof a.value!=='string'||a.value.length>500))throw Error('Неверное значение');
      return {label:str(b.label,'label',80),action:{type,target:a.target,...(own(a,'source')?{source:a.source}:{value:a.value})}};
    });
  }
  if(type==='timer'&&own(p,'seconds')){if(!Number.isInteger(p.seconds)||p.seconds<1||p.seconds>86400)throw Error('timer: неверное время');out.seconds=p.seconds;}
  if(type==='counter'&&own(p,'initial')){if(!Number.isInteger(p.initial)||Math.abs(p.initial)>100000)throw Error('counter: неверное значение');out.initial=p.initial;}
  return out;
}
export const EMPTY_UI={widgets:[],theme:{}};
export function validateUiChanges(raw,current=EMPTY_UI){
  obj(raw,'ui');keys(raw,['widgets','removeWidgets','updateWidgets','theme'],'ui');
  const state=validateUiState(current), additions=own(raw,'widgets')?raw.widgets:[], removals=own(raw,'removeWidgets')?raw.removeWidgets:[], updates=own(raw,'updateWidgets')?raw.updateWidgets:[];
  if(!Array.isArray(additions)||!Array.isArray(removals)||!Array.isArray(updates)||additions.length+removals.length+updates.length>20)throw Error('Слишком много изменений виджетов');
  let widgets=state.widgets.map(w=>({...w,props:{...w.props}}));const ids=new Set();
  for(const remove of removals){id(remove);if(ids.has(remove))throw Error('Повторный ID');ids.add(remove);if(!widgets.some(w=>w.id===remove))throw Error(`Виджет ${remove} не найден`);widgets=widgets.filter(w=>w.id!==remove);}
  for(const update of updates){obj(update,'updateWidgets');keys(update,['id','props'],'updateWidgets');const key=id(update.id);if(ids.has(key))throw Error('Повторный ID');ids.add(key);const target=widgets.find(w=>w.id===key);if(!target)throw Error(`Виджет ${key} не найден`);obj(update.props,'props');target.props=props(target.type,{...target.props,...update.props});}
  for(const w of additions){obj(w,'виджет');keys(w,['id','type','slot','props'],'виджет');const key=id(w.id);if(ids.has(key)||widgets.some(x=>x.id===key))throw Error('Повторный ID');ids.add(key);const type=enumValue(w.type,UI_TYPES,'type'),slot=enumValue(w.slot,UI_SLOTS,'slot');if(slot==='mobile-tabs-extra'&&type!=='action-button')throw Error('В мобильные вкладки можно добавить только кнопку');widgets.push({id:key,type,slot,props:props(type,w.props)});}
  if(widgets.length>20)throw Error('Не больше 20 виджетов');
  let theme={...state.theme};if(own(raw,'theme')){obj(raw.theme,'theme');keys(raw.theme,['accent','density','fontScale'],'theme');if(own(raw.theme,'accent')){if(typeof raw.theme.accent!=='string'||!/^#[0-9a-f]{6}$/i.test(raw.theme.accent))throw Error('Неверный цвет темы');theme.accent=raw.theme.accent;}if(own(raw.theme,'density'))theme.density=enumValue(raw.theme.density,['compact','normal'],'density');if(own(raw.theme,'fontScale')){if(!Number.isFinite(raw.theme.fontScale)||raw.theme.fontScale<0.9||raw.theme.fontScale>1.2)throw Error('Неверный масштаб шрифта');theme.fontScale=raw.theme.fontScale;}}
  return {widgets,theme};
}
export function validateUiState(raw){
  obj(raw,'интерфейс');keys(raw,['widgets','theme'],'интерфейс');
  if(!Array.isArray(raw.widgets)||raw.widgets.length>20)throw Error('Неверный список виджетов');
  // Validate an initial state by applying it to a known empty state without recursion.
  const widgets=[], seen=new Set();
  for(const w of raw.widgets){obj(w,'виджет');keys(w,['id','type','slot','props'],'виджет');const key=id(w.id);if(seen.has(key))throw Error('Повторный ID');seen.add(key);const type=enumValue(w.type,UI_TYPES,'type'),slot=enumValue(w.slot,UI_SLOTS,'slot');if(slot==='mobile-tabs-extra'&&type!=='action-button')throw Error('Недопустимый мобильный виджет');widgets.push({id:key,type,slot,props:props(type,w.props)});}
  const t=obj(raw.theme||{},'theme');keys(t,['accent','density','fontScale'],'theme');const theme={};
  if(own(t,'accent')){if(typeof t.accent!=='string'||!/^#[0-9a-f]{6}$/i.test(t.accent))throw Error('Неверный цвет темы');theme.accent=t.accent;}
  if(own(t,'density'))theme.density=enumValue(t.density,['compact','normal'],'density');
  if(own(t,'fontScale')){if(!Number.isFinite(t.fontScale)||t.fontScale<.9||t.fontScale>1.2)throw Error('Неверный масштаб шрифта');theme.fontScale=t.fontScale;}
  return {widgets,theme};
}
