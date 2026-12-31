const modules = {
  exam:['考试倒计时','flag',12,5],
  review:['今日复习','rotate-ccw',12,3],
  errors:['错题本','notebook-tabs',4,4],
  words:['背单词','book-a',4,4],
  library:['复习笔记','book-open-text',4,4],
  map:['思维导图','workflow',4,4],
  plan:['学习计划','calendar-days',7,15],
  trends:['学习趋势','chart-column-big',5,8],
  quick:['快速记录','notebook-pen',5,7],
  focus:['专注计时','clock-3',4,6],
  calendar:['学习日历','calendar-days',5,9],
  shortcuts:['快捷入口','layers',4,6],
  memo:['自定义便签','sticky-note',4,5],
  link:['快捷链接','link-2',4,4],
  list:['自定义清单','list-checks',4,6]
};
const mobileDesk=matchMedia('(max-width: 820px)');
let editing=null,grid;
const customKinds=['memo','link','list'];
function widget(kind,x,y){
  const [title,,w,h]=modules[kind];
  return {kind,title,w,h,x,y,id:customKinds.includes(kind)?id():kind};
}
function baseline(){
  return [widget('exam',0,0),widget('review',0,5),widget('errors',0,8),widget('words',4,8),widget('library',8,8),
    widget('plan',0,12),widget('trends',7,12),widget('quick',7,20)];
}
function prepareDesk(profile){
  if(profile.desk)return;
  const old={exam:'倒计时',trends:'学习趋势',quick:'快速记录'};
  const cards=baseline().filter(c=>!old[c.kind]||profile.widgets.includes(old[c.kind]));
  profile.desk={cards,hidden:[]};
}
// Both layouts refer to the same custom cards. Phone coordinates are never
// written to the desktop grid, even if the viewport changes while editing.
const deskPhone=()=>editing?editing.phone:mobileDesk.matches;
const customCard=c=>customKinds.includes(c.kind);
const allCards=desk=>desk.cards.concat(desk.hidden);
const phoneHeight=c=>c.mobileHeight||({exam:4,errors:3,words:3,library:3,map:3}[c.kind]||modules[c.kind][3]);
function snapshotLayout(cards,phone){
  return cards.map(c=>phone?{id:c.id,h:phoneHeight(c)}:{id:c.id,w:c.w,h:c.h,x:c.x,y:c.y});
}
function layoutFrom(refs,desk,phone){
  const catalog=new Map(allCards(desk).filter(customCard).map(c=>[c.id,c]));
  const cards=[];
  for(const ref of refs){
    const c=catalog.get(ref.id)||(Object.hasOwn(modules,ref.id)&&!customKinds.includes(ref.id)?widget(ref.id):null);
    if(!c)continue; // A referenced note may since have been deleted.
    catalog.delete(ref.id);
    if(phone)c.mobileHeight=ref.h;
    else Object.assign(c,{w:ref.w,h:ref.h,x:ref.x,y:ref.y});
    cards.push(c);
  }
  return {cards,hidden:[...catalog.values()]};
}
function currentLayout(phone){
  if(!phone)return data.desk;
  const desk=structuredClone(data.desk);
  return layoutFrom(data.phoneDesk||spaceMerge.legacyPhone(desk),desk,true);
}
function editHeader(){
  return `<header class="editBar"><div><h2>编辑${editing.phone?'手机':'电脑'}布局</h2><small>${editing.phone?'用箭头排序，点尺寸按钮调整高度':'拖动卡片排序，拖右下角或点尺寸按钮调整大小'}</small></div>
    <div class="actions">${btn('desk-templates',icons('layers')+'模板','outline')}${btn('desk-add',icons('plus')+'添加模块','outline')}${btn('desk-cancel','取消','outline')}${btn('desk-save','完成','primary')}</div></header>`;
}
function editDesk(){
  const phone=mobileDesk.matches;
  editing={...structuredClone(currentLayout(phone)),phone,templates:structuredClone(data[phone?'phoneTemplates':'deskTemplates']||[])};
  render();
}
function commitLayout(){
  const before={desk:data.desk,phoneDesk:data.phoneDesk,phoneTemplates:data.phoneTemplates,deskTemplates:data.deskTemplates};
  const {cards,hidden,phone,templates}=editing;
  if(phone){
    const known=new Set(allCards(data.desk).map(c=>c.id));
    const added=allCards(editing).filter(c=>customCard(c)&&!known.has(c.id));
    if(added.length)data.desk={cards:data.desk.cards,hidden:data.desk.hidden.concat(added)};
    data.phoneDesk=snapshotLayout(cards,true);
  }else{
    data.phoneDesk??=spaceMerge.legacyPhone(data.desk);
    data.desk={cards,hidden};
  }
  data[phone?'phoneTemplates':'deskTemplates']=templates;
  if(save((phone?'手机':'电脑')+'布局已保存'))return true;
  Object.assign(data,before);
  return false;
}
function deskPresets(){
  const study=[['exam',0,0,8,6],['focus',8,0,4,6],['review',0,6,12,3],['plan',0,9,7,15],['calendar',7,9,5,9],['shortcuts',7,18,5,6]];
  const practice=[['shortcuts',0,0,4,6],['focus',4,0,4,6],['quick',8,0,4,6],['review',0,6,12,3],['errors',0,9,4,4],['words',4,9,4,4],['map',8,9,4,4],['library',0,13,4,4],['trends',4,13,8,8]];
  const make=rows=>rows.map(([kind,x,y,w,h])=>({...widget(kind,x,y),w,h}));
  return [['经典工作台',baseline()],['备考日程',make(study)],['集中刷题',make(practice)]].map(([name,cards])=>({name,cards:snapshotLayout(cards,editing.phone)}));
}
function templatePicker(){
  const presets=deskPresets();
  const list=[...presets,...editing.templates];
  const names=new Map(allCards(editing).map(c=>[c.id,c.title]));
  modal.innerHTML=`<div class="picker templates"><div class="row"><h2>${editing.phone?'手机':'电脑'}布局模板</h2>${iconBtn('close','x','关闭')}</div>
    <p>应用后可继续调整，点「完成」保存。模板只保存布局，便签和清单保留最新内容。</p>
    <form><input required maxlength="24" placeholder="给当前布局起个名字" aria-label="模板名称"><button class="outline">存为模板</button></form>
    <small role="status"></small>
    ${list.map(({name,cards},i)=>'<div class="templateRow">'+btn('desk-apply','<b>'+esc(name)+'</b><small>'+esc(cards.map(c=>names.get(c.id)||modules[c.id]?.[0]).filter(Boolean).join(' · ')||'空白工作台')+'</small>','',i)+(i<presets.length?icons('chevron-right'):iconBtn('desk-forget','trash-2','移除模板',i-presets.length))+'</div>').join('')}
  </div>`;
  $('.templates form').onsubmit=e=>{
    e.preventDefault();
    const name=$('.templates input').value.trim();
    if(!name||list.some(t=>t.name===name)){$('.templates [role=status]').textContent='请输入未使用的模板名称';return;}
    editing.templates.push({name,id:id(),cards:snapshotLayout(editing.cards,editing.phone)});
    templatePicker();
    $('.templates [role=status]').textContent='已暂存「'+name+'」，请点工作台的「完成」保存';
  };
  if(!modal.open)modal.showModal();
}
function sizePicker(c){
  const phone=editing.phone;
  const range=(label,k,min,max,n)=>'<label>'+label+'<output>'+n+'</output><input type="range" name="'+k+'" min="'+min+'" max="'+max+'" value="'+n+'"></label>';
  modal.innerHTML=`<form class="picker deskSize"><div class="row"><h2>调整尺寸</h2>${iconBtn('close','x','关闭')}</div>
    <small>${esc(c.title)} · ${phone?'手机固定为单列':'电脑工作台共 12 列'}</small>
    ${phone?'':range('宽度（列）','w',3,12,c.w)}
    ${range('高度（行）','h',c.kind==='exam'?4:3,Math.max(24,c.h,c.mobileHeight||0),phone?phoneHeight(c):c.h)}
    <footer>${btn('close','取消','outline')}<button class="primary">应用尺寸</button></footer></form>`;
  $('.deskSize').oninput=e=>e.target.previousElementSibling.value=e.target.value;
  $('.deskSize').onsubmit=e=>{
    e.preventDefault();
    const {w,h}=e.target.elements;
    const size=phone?{h:+h.value}:{w:+w.value,h:+h.value,x:Math.min(c.x,12-w.value)};
    grid.update(document.querySelector('[gs-id="'+c.id+'"]'),size);
    syncPositions();
    modal.close();
  };
  modal.showModal();
}
function cardBody(c){
  if(c.kind==='focus')return focusClock.card();
  if(c.kind==='calendar')return monthCard();
  if(c.kind==='shortcuts')return shortcutCard();
  if(c.kind==='exam')return banner();
  if(c.kind==='review')return reviewCard();
  if(c.kind==='plan')return plan();
  if(c.kind==='trends')return trends();
  if(c.kind==='quick')return quick();
  if(!customKinds.includes(c.kind))return studyTile(c.kind);
  let body=esc(c.body);
  if(c.kind==='link')body='<a target="_blank" rel="noreferrer" href="'+esc(c.body)+'">'+esc(c.body)+' ↗</a>';
  if(c.kind==='list')body=c.body.split('\n').map((line,i)=>`<label><input type="checkbox" data-list="${c.id}" value="${i}" ${c.checked.includes(i)?'checked':''}><span>${esc(line)}</span></label>`).join('');
  return `<section class="card personal"><div class="row"><h2>${icons(modules[c.kind][1])}${esc(c.title)}</h2>${iconBtn('desk-edit','pencil','编辑模块',c.id)}</div><div class="customText">${body}</div></section>`;
}
function home(){
  const mobile=deskPhone();
  const cards=(editing||currentLayout(mobile)).cards;
  const contents=cards.map(c=>{
    const h=mobile?phoneHeight(c):c.h;
    const controls=editing?`<div class="move"><span>${icons('grip-vertical')}${esc(c.title)}</span></div>
      ${mobile?'<div class="tileSteps">'+iconBtn('desk-earlier','arrow-up','上移模块',c.id)+iconBtn('desk-later','arrow-down','下移模块',c.id)+'</div>':''}
      <div class="cardTools">${iconBtn('desk-size','expand','调整尺寸',c.id)}${iconBtn('desk-hide','x','移出工作台',c.id)}</div>`:'';
    const minHeight=c.kind==='exam'?4:3;
    return `<div class="grid-stack-item" gs-id="${c.id}" gs-w="${mobile?1:c.w}" gs-h="${h}" gs-min-w="${mobile?1:3}" gs-min-h="${minHeight}" ${mobile||c.x==null?'gs-auto-position="true"':'gs-x="'+c.x+'" gs-y="'+c.y+'"'}>
      <div class="grid-stack-item-content module-${c.kind}"><div class="inside" ${editing?'inert':''}>${cardBody(c)}</div>${controls}</div>
    </div>`;
  }).join('');
  return '<div class="deskWrap"><div class="grid-stack">'+contents+'</div></div>'+
    (cards.length?'':btn(editing?'desk-add':'custom',icons('plus')+'添加模块','addLine'))+
    (editing&&cards.length?btn('desk-add',icons('plus')+'添加模块','addLine'):'');
}
function destroyDesk(){
  if(grid){grid.destroy(false);grid=null;}
}
function mountDesk(){
  document.body.classList.toggle('arranging',!!editing);
  $('aside').inert=!!editing;
  grid=GridStack.init({
    column:deskPhone()?1:12,cellHeight:39,margin:9,float:false,
    disableDrag:deskPhone(),staticGrid:!editing,animate:!!editing,handle:'.move',alwaysShowResizeHandle:true,
    resizable:{handles:'se'},draggable:{scroll:true}
  },$('.grid-stack'));
  if(editing){
    syncPositions();
    grid.on('change',syncPositions);
  }
}
function syncPositions(){
  if(!editing||!grid)return;
  const positions=new Map(grid.engine.nodes.map(n=>[n.id,n]));
  for(const c of editing.cards){
    const n=positions.get(c.id);
    if(!n)continue;
    if(editing.phone)c.mobileHeight=n.h;
    else Object.assign(c,{x:n.x,y:n.y,w:n.w,h:n.h});
  }
  editing.cards.sort((a,b)=>{
    const p=positions.get(a.id),q=positions.get(b.id);
    return p&&q?p.y-q.y||p.x-q.x:0;
  });
}
mobileDesk.addEventListener('change',()=>{if(!page&&!editing)render();});
function chooseWidget(){
  const available=Object.keys(modules).filter(kind=>customKinds.includes(kind)||!editing.cards.some(c=>c.kind===kind));
  const choice=(action,val,icon,label)=>btn('desk-'+action,icons(icon,20)+esc(label)+icons('plus',16),'choice',val);
  modal.innerHTML=`<div class="picker"><div class="row"><h2>添加模块</h2>${iconBtn('close','x','关闭')}</div>
  ${editing.hidden.map(c=>choice('restore',c.id,modules[c.kind][1],c.title)).join('')}
  ${available.map(kind=>choice('create',kind,modules[kind][1],modules[kind][0])).join('')}</div>`;
  modal.showModal();
}
function addToLayout(card){
  editing.cards.push(card);
  requestAnimationFrame(()=>{
    const added=document.querySelector('[gs-id="'+card.id+'"]');
    added?.scrollIntoView({block:'center',behavior:'smooth'});
  });
}
function configure(c,creating){
  const label={memo:'便签内容',link:'网页地址（http 或 https）',list:'清单内容，每行一项'}[c.kind];
  dialog(creating?'添加'+modules[c.kind][0]:'编辑模块',field('title','模块名称',c.title)+field('body',label,c.body,c.kind==='link'?'url':'textarea'),f=>{
    if(c.kind==='link'&&!/^https?:\/\//i.test(f.body)){
      const input=$('#edit input[type=url]');
      input.setCustomValidity('请输入 http 或 https 地址');
      input.oninput=()=>input.setCustomValidity('');
      input.reportValidity();
      return false;
    }
    if(c.kind==='list'){
      const checked=(c.body||'').split('\n').filter((s,i)=>c.checked?.includes(i));
      const lines=f.body.split('\n').map(s=>s.trim()).filter(Boolean);
      c.checked=[];
      lines.forEach((s,i)=>{
        const match=checked.indexOf(s);
        if(match>=0){c.checked.push(i);checked.splice(match,1);}
      });
      f.body=lines.join('\n');
    }
    Object.assign(c,f);
    if(creating)addToLayout(c);
  },'保存',creating?null:()=>{
    const rows=data.desk.cards.includes(c)?data.desk.cards:data.desk.hidden;
    rows.splice(rows.indexOf(c),1);
    if(data.phoneDesk)data.phoneDesk=data.phoneDesk.filter(ref=>ref.id!==c.id);
  });
}
function deskAction(action,val){
  if(action==='look')return deskLook.open();
  if(action==='clock')return focusClock.action(val);
  if(action==='month')return changeMonth(val);
  if(action==='edit')return configure(allCards(data.desk).find(c=>c.id===val),false);
  if(!editing)return;
  syncPositions();
  if(action==='size')return sizePicker(editing.cards.find(c=>c.id===val));
  if(action==='templates')return templatePicker();
  if(action==='forget'){
    editing.templates.splice(+val,1);
    return templatePicker();
  }
  if(action==='apply'){
    const t=[...deskPresets(),...editing.templates][+val];
    const layout=layoutFrom(t.cards,editing,editing.phone);
    if(layout.cards.length<t.cards.length)toast('已跳过已删除的模块');
    Object.assign(editing,layout);
    modal.close();
    window.scrollTo(0,0);
  }
  if(action==='earlier'||action==='later'){
    const i=editing.cards.findIndex(c=>c.id===val);
    const j=i+(action==='earlier'?-1:1);
    if(!editing.cards[j])return;
    [editing.cards[i],editing.cards[j]]=[editing.cards[j],editing.cards[i]];
    render();
    document.querySelector('[gs-id="'+val+'"]').scrollIntoView({block:'nearest'});
    return;
  }
  if(action==='add')return chooseWidget();
  if(action==='create'){
    modal.close();
    const c=widget(val);
    if(customKinds.includes(val))return configure(c,true);
    addToLayout(c);
  }
  if(action==='restore'){
    const [c]=editing.hidden.splice(editing.hidden.findIndex(c=>c.id===val),1);
    delete c.x;delete c.y;
    addToLayout(c);
    modal.close();
  }
  if(action==='hide'){
    const [c]=editing.cards.splice(editing.cards.findIndex(c=>c.id===val),1);
    if(customKinds.includes(c.kind))editing.hidden.push(c);
  }
  if(action==='save'){
    if(!commitLayout())return;
    editing=null;
  }
  if(action==='cancel')editing=null;
  render();
}
document.addEventListener('change',e=>{
  if(!e.target.dataset.list)return;
  const c=allCards(data.desk).find(c=>c.id===e.target.dataset.list);
  const i=Number(e.target.value);
  c.checked=c.checked.filter(num=>num!==i);
  if(e.target.checked)c.checked.push(i);
  save();
});

function shortcutCard(){
  const actions=[['study-capture','camera','拍错题'],['review-open','rotate-ccw','今日复习'],['study-map','workflow','思维导图'],['knowledge','search','查资料'],['task','plus','建任务'],['note','notebook-pen','写复盘']];
  return '<section class="card jumpBox"><div class="row"><h2>快捷入口</h2>'+guideStar+'</div><div>'+actions.map(([action,icon,label])=>btn(action,icons(icon,20)+label)).join('')+'</div></section>';
}
let deskMonth='';
function changeMonth(dir){
  const date=dateObj(deskMonth||today().slice(0,8)+'01');
  date.setMonth(date.getMonth()+Number(dir));
  deskMonth=dir==='0'?'':localDate(date);
  $('.monthCard').outerHTML=monthCard();
}
function monthCard(){
  const first=deskMonth||today().slice(0,8)+'01';
  const start=monday(first);
  const counts=new Map();
  for(const task of data.tasks){
    const n=counts.get(task.day)||[0,0];
    n[0]+=task.done?1:0;
    n[1]++;
    counts.set(task.day,n);
  }
  const cells=Array.from({length:42},(_,i)=>{
    const d=shift(start,i),[done,total]=counts.get(d)||[0,0];
    const status=total?done===total?'allDone':'hasPlan':'';
    const cls=[status,d===today()?'now':'',d.slice(0,7)===first.slice(0,7)?'':'outside'].join(' ');
    return btn('bar',+d.slice(-2),cls,d,shortDate(d)+'，'+(total?'完成 '+done+' / '+total+' 项':'暂无任务'));
  });
  return `<section class="card monthCard"><div class="row"><h2>${first.slice(0,4)} 年 ${+first.slice(5,7)} 月</h2>
    <div>${iconBtn('desk-month','chevron-left','上个月','-1')}${btn('desk-month','本月','',0)}${iconBtn('desk-month','chevron-right','下个月','1')}</div></div>
    <div class="dates">${Array.from(days,d=>'<small>'+d+'</small>').join('')}${cells.join('')}</div>
    <small><i class="allDone"></i>已完成<i class="hasPlan"></i>待完成</small></section>`;
}

// Store a deadline instead of ticking the synced workspace every second.
const focusClock=(()=>{
  const storageKey=()=>key+'.focus.'+store.mode;
  const empty=minutes=>({minutes,left:minutes*60000,end:0});
  let tick;
  const stopTick=()=>clearTimeout(tick);
  function read(){
    try{
      const s=JSON.parse(localStorage.getItem(storageKey()));
      if([15,25,45].includes(s?.minutes)&&Number.isFinite(s.left)&&Number.isFinite(s.end)){
        if(s.end)s.left=Math.max(0,Math.min(s.minutes*60000,s.end-Date.now()));
        return s;
      }
    }catch{}
    return empty(25);
  }
  function paint(s){
    const left=Math.ceil(s.left/1000);
    const time=$('.focusTime');
    if(!time)return;
    time.textContent=[Math.floor(left/60),left%60].map(x=>String(x).padStart(2,'0')).join(':');
    time.style.setProperty('--elapsed',100*(1-s.left/(s.minutes*60000))+'%');
    const state=(!left?'本轮完成':s.end?'专注中':s.left===s.minutes*60000?'准备就绪':'已暂停');
    if($('.focusStatus').textContent===state&&time.dataset.duration===String(s.minutes))return;
    time.dataset.duration=s.minutes;
    $('.focusMain').textContent=!left?'再来一轮':s.end?'暂停':s.left===s.minutes*60000?'开始专注':'继续';
    $('.focusStatus').textContent=state;
    for(const b of document.querySelectorAll('.focusChoices button')){
      b.disabled=!!s.end&&!!left;
      b.setAttribute('aria-pressed',Number(b.dataset.val)===s.minutes);
    }
  }
  function refresh(){
    stopTick();
    const s=read();
    if(!s.end||!s.left)return paint(s);
    // Keep the in-app reminder scheduled while reading or working on other pages.
    const update=()=>{
      s.left=Math.max(0,s.end-Date.now());
      paint(s);
      if(!s.left){toast('本轮专注结束，休息一下吧');return;}
      tick=setTimeout(update,$('.focusTime')?Math.min(s.left,1000):s.left);
    };
    update();
  }
  function action(value){
    let s=read();
    if(value==='toggle'){
      if(!s.left)s=empty(s.minutes);
      s.end=s.end?0:Date.now()+s.left;
    }else s=empty(value==='reset'?s.minutes:Number(value));
    try{localStorage.setItem(storageKey(),JSON.stringify(s));refresh();}
    catch{toast('计时器无法写入本机，请检查存储空间');}
  }
  addEventListener('storage',e=>{if(store&&e.key===storageKey())refresh();});
  const card=()=>`<section class="card focusCard"><div class="row"><h2>专注计时</h2><small class="focusStatus" role="status"></small></div>
    <div class="focusTime" role="timer"></div>
    <div class="focusChoices">${[15,25,45].map(m=>btn('desk-clock',m+' 分钟','',m)).join('')}</div>
    <div class="focusButtons">${btn('desk-clock','','primary focusMain','toggle')}${iconBtn('desk-clock','rotate-ccw','重置计时','reset')}</div></section>`;
  return {action,card,refresh};
})();

// Artwork stays in a device-only store, separate from mistake photos and backups.
const deskLook=(()=>{
  const themes=[['jade','青岚','#275f5a'],['amber','秋山','#945432'],['night','星夜','#162337']];
  const defaults=()=>({theme:'jade',opacity:32,photo:null});
  let current='',settings=defaults(),url='',loading;
  function access(scope,value){
    return new Promise((resolve,reject)=>{
      const open=indexedDB.open('shijie-appearance',1);
      open.onupgradeneeded=()=>open.result.createObjectStore('looks');
      open.onerror=()=>reject(open.error);
      open.onsuccess=()=>{
        const db=open.result;
        const tx=db.transaction('looks',value?'readwrite':'readonly');
        const store=tx.objectStore('looks');
        const req=value?store.put(value,scope):store.get(scope);
        tx.oncomplete=()=>resolve(req.result);
        tx.onabort=()=>reject(tx.error);
        db.close();
      };
    });
  }
  let activePhoto;
  function apply(s){
    const root=document.documentElement;
    const [theme,,color]=themes.find(t=>t[0]===s.theme)||themes[0];
    root.dataset.deskTheme=page===0?theme:'';
    $('meta[name=theme-color]').content=page===0?color:themes[0][2];
    const photo=page===0?s.photo:null;
    if(activePhoto!==photo){
      if(url)URL.revokeObjectURL(url);
      activePhoto=photo;
      url=photo?URL.createObjectURL(photo):'';
      root.style.setProperty('--desk-wall',url?'url("'+url+'")':'none');
    }
    root.style.setProperty('--wall-alpha',s.opacity/100);
    root.classList.toggle('deskPhoto',!!photo&&s.opacity>0);
  }
  function refresh(){
    const scope=key+'.'+store.mode;
    if(scope!==current){
      current=scope;
      settings=defaults();
      loading=access(scope).then(saved=>{
        if(scope===current&&saved){settings=saved;apply(settings);}
      }).catch(()=>{});
    }
    apply(settings);
  }
  async function open(){
    await loading;
    if(page!==0||editing||modal.open)return;
    const draft={...settings};
    modal.innerHTML=`<form class="picker lookForm"><div class="row"><h2>工作台外观</h2>${iconBtn('close','x','关闭')}</div>
      <div class="lookChoices">${themes.map(([key,name])=>'<button type="button" data-theme="'+key+'"><i>'+guideStar+'</i>'+name+'</button>').join('')}</div>
      <div class="wallPreview" aria-hidden="true"></div>
      <div class="wallPick"><label class="outline">${icons('images',17)}选择背景图<input type="file" accept="image/jpeg,image/png,image/webp" aria-label="选择背景图"></label>
      <button type="button" class="clearWall">移除图片</button></div>
      <label class="wallRange">背景不透明度<output></output><input type="range" min="0" max="100" value="${draft.opacity}" aria-label="背景不透明度"></label>
      <p>仅用于本机当前空间的工作台。背景图不会上传，也不包含在备份中。</p>
      <small role="alert"></small>
      <footer>${btn('close','取消','outline')}<button class="primary">保存外观</button></footer></form>`;
    const form=$('.lookForm'),file=form.querySelector('[type=file]'),slider=form.querySelector('[type=range]');
    const clear=$('.clearWall'),error=form.querySelector('[role=alert]'),submit=form.querySelector('.primary');
    let busy=false;
    const preview=()=>{
      apply(draft);
      form.querySelectorAll('[data-theme]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.theme===draft.theme));
      $('.wallPreview').hidden=!draft.photo;
      $('.wallRange').hidden=!draft.photo;
      clear.hidden=!draft.photo;
      form.querySelector('output').value=draft.opacity+'%';
    };
    form.querySelectorAll('[data-theme]').forEach(b=>b.onclick=()=>{draft.theme=b.dataset.theme;preview();});
    slider.oninput=()=>{draft.opacity=+slider.value;preview();};
    clear.onclick=()=>{draft.photo=null;error.textContent='';preview();};
    file.onchange=async()=>{
      const image=file.files[0];
      if(!image)return;
      file.value='';
      file.disabled=submit.disabled=clear.disabled=true;
      error.textContent='正在处理图片…';
      try{
        if(!['image/jpeg','image/png','image/webp'].includes(image.type)||image.size>20*1024*1024)throw Error();
        draft.photo=await encodePhoto(await decodedPhoto(image));
        if(modal.open&&form.isConnected)preview();
        error.textContent='';
      }catch{error.textContent='请选择 20 MB 以内的 JPG、PNG 或 WebP 图片';}
      finally{file.disabled=submit.disabled=clear.disabled=false;}
    };
    form.onsubmit=async e=>{
      e.preventDefault();
      if(submit.disabled||busy)return;
      busy=true;
      form.inert=true;
      try{
        await access(current,draft);
        settings=draft;
        modal.close();
        toast('已保存工作台外观');
      }catch{error.textContent='保存失败，请检查浏览器存储空间';}
      finally{busy=false;form.inert=false;}
    };
    const cancel=e=>{if(busy)e.preventDefault();};
    modal.addEventListener('cancel',cancel);
    modal.addEventListener('close',()=>{modal.removeEventListener('cancel',cancel);apply(settings);},{once:true});
    preview();
    modal.showModal();
  }
  return {open,refresh};
})();
