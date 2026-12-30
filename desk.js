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
function editHeader(){
  return `<header class="editBar"><div><h2>编辑工作台</h2><small>拖动卡片调整位置，拖右下角调整大小</small></div>
    <div class="actions">${iconBtn('desk-reset','rotate-ccw','恢复默认布局')}${btn('desk-add',icons('plus')+'添加模块','outline')}${btn('desk-cancel','取消','outline')}${btn('desk-save','完成','primary')}</div></header>`;
}
function editDesk(){
  editing=structuredClone(data.desk);
  render();
}
function cardBody(c){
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
  const cards=(editing||data.desk).cards;
  const mobile=mobileDesk.matches;
  const contents=cards.map(c=>{
    const h=mobile?c.mobileHeight||({exam:4,errors:3,words:3,library:3,map:3}[c.kind]||c.h):c.h;
    const controls=editing?`<div class="move"><span>${icons('grip-vertical')}${esc(c.title)}</span></div>
      ${mobile?'<div class="tileSteps">'+iconBtn('desk-earlier','arrow-up','上移模块',c.id)+iconBtn('desk-later','arrow-down','下移模块',c.id)+'</div>':''}
      <div class="cardTools">${iconBtn('desk-hide','x','移出工作台',c.id)}</div>`:'';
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
    column:mobileDesk.matches?1:12,cellHeight:39,margin:9,float:false,
    staticGrid:!editing,animate:!!editing,handle:'.move',alwaysShowResizeHandle:true,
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
    if(mobileDesk.matches)c.mobileHeight=n.h;
    else Object.assign(c,{x:n.x,y:n.y,w:n.w,h:n.h});
  }
  editing.cards.sort((a,b)=>{
    const p=positions.get(a.id),q=positions.get(b.id);
    return p&&q?p.y-q.y||p.x-q.x:0;
  });
}
mobileDesk.addEventListener('change',()=>{if(!page)render();});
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
  },'保存',creating?null:()=>data.desk.cards.splice(data.desk.cards.indexOf(c),1));
}
function deskAction(action,val){
  if(action==='edit')return configure(data.desk.cards.find(c=>c.id===val),false);
  if(!editing)return;
  syncPositions();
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
  if(action==='reset'){
    editing.hidden.push(...editing.cards.filter(c=>customKinds.includes(c.kind)));
    editing.cards=baseline();
  }
  if(action==='save'){
    const old=data.desk;
    data.desk=editing;
    if(!save('布局已保存')){data.desk=old;return;}
    editing=null;
  }
  if(action==='cancel')editing=null;
  render();
}
document.addEventListener('change',e=>{
  if(!e.target.dataset.list)return;
  const c=data.desk.cards.find(c=>c.id===e.target.dataset.list);
  const i=Number(e.target.value);
  c.checked=c.checked.filter(num=>num!==i);
  if(e.target.checked)c.checked.push(i);
  save();
});
