const $ = selector => document.querySelector(selector);
const icons = (name,size=18) => '<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+art[name]+'</svg>';
const esc = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const id = () => crypto.randomUUID();
const localDate = date => [date.getFullYear(),date.getMonth()+1,date.getDate()].map(n=>String(n).padStart(2,'0')).join('-');
const today = () => localDate(new Date());
const dateObj = d=>new Date(d+'T12:00:00');
function shift(d,n) {
  const t=dateObj(d);
  t.setDate(t.getDate()+n);
  return localDate(t);
}
const weekday = d=>(dateObj(d).getDay()+6)%7;
const days = '一二三四五六日';
const monday = d=>shift(d,-weekday(d));
const shortDate = d=>(+d.slice(5,7))+'月'+(+d.slice(8))+'日';
const timeText = m=> (m>=60?Math.floor(m/60)+' 小时 ':'')+(m%60||!m?m%60+' 分钟':'');
const links = [];
const subjects = ['数学','英语','政治','数据结构','计算机组成原理','操作系统','计算机网络','个人'];
// 408 拆成四门后，用关键词把旧记录和导图节点归到具体科目；认不出时保留原值。
const subjectRules=[[/数学|高数|线代|概率|微积分|高等/,'数学'],[/英语|英文|单词|词汇|阅读|写作|翻译/,'英语'],[/政治|马原|史纲|毛中特|思修|时政/,'政治'],
  [/数据结构|算法|二叉树|链表|栈|队列|排序|查找|哈希|图论/,'数据结构'],[/操作系统|进程|线程|死锁|文件系统|内存管理|调度/,'操作系统'],
  [/组成原理|计算机组成|计组|CPU|指令|存储系统|Cache|缓存|总线/,'计算机组成原理'],[/计算机网络|网络|TCP|UDP|IP|路由|协议|HTTP/,'计算机网络']];
const subjectOf=name=>subjectRules.find(([rule])=>rule.test(name||''))?.[1]||'';
const subjectIndex=name=>{const i=subjects.indexOf(name);return i<0?subjects.length:i;};
const is408=name=>/数据结构|组成原理|操作系统|计算机网络|408/.test(name||'');
const nav = [['layout-dashboard','工作台'],['calendar-days','学习计划'],['notebook-pen','学习复盘'],['graduation-cap','择校对比'],['folder-open','经历库'],['file-user','我的简历']];
function fresh() {
  const {name,edu,items}=starter;
  return {name,edu,contact:'',goal:'2027-12-25',title:'2028 考研初试',widgets:['倒计时','学习趋势','快速记录'],tasks:[],notes:[],schools:[],
    items:items.map(([type,title,when,body,repo],i)=>({id:id(),type,title,when,body,repo,chosen:i<5}))};
}
function demo(){
  const data=fresh();
  function task(offset,title,subject,minutes,done) {
    data.tasks.push({id:id(),day:shift(today(),offset),title,subject,minutes,done});
  }
  task(0,'高数 · 极限与连续基础练习','数学',90,false);
  task(0,'计组 · 虚拟存储器与页表','计算机组成原理',60,false);
  task(0,'英语阅读精练 2 篇','英语',45,false);
  task(0,'复习考研核心词汇 50 词','英语',30,true);
  task(0,'线性代数 · 矩阵运算','数学',60,true);
  [210,150,255,180,300,225].forEach((m,i)=>{
    task(i-6,'高数基础练习','数学',m-90,true);
    task(i-6,'数据结构习题','数据结构',90,true);
  });
  task(1,'计组 · 存储系统复习','计算机组成原理',60,false);
  task(2,'整理本周数学错题','数学',40,false);
  data.notes.push({id:id(),day:shift(today(),-1),body:'二叉树的递归遍历已经能独立写出，迭代版还会弄混入栈顺序。'});
  data.schools=[];
  return data;
}
let key,store,persisted,data,page=0,selected=today(),period=7,timer;
function toast(content) {
  $('#toast').textContent=content;
  $('#toast').classList.add('show');
  clearTimeout(timer);
  timer=setTimeout(()=>$('#toast').classList.remove('show'),2600);
}
function persistWorkspace(next,fromSync=false){
  if(localStorage.getItem(key)!==persisted)throw new Error('另一窗口已修改数据，请刷新后再试');
  const dirty=!fromSync&&cloud.namespace()&&persisted&&JSON.stringify(JSON.parse(persisted).mine)!==JSON.stringify(next.mine);
  if(dirty)next.sync.dirty=true;
  const raw=JSON.stringify(next);
  localStorage.setItem(key,raw);
  persisted=raw;
  if(dirty)cloud.changed();
}
function save(message) {
  try {persistWorkspace(store);}
  catch(e){toast(e.name==='Error'?e.message:'本次修改仅在当前页面有效，请检查浏览器存储空间');return false;}
  if(message) toast(message);
  return true;
}
function btn(action,content,cls='',value='',label='') {
  return '<button type="button" data-act="'+action+'" data-val="'+esc(value)+'" class="'+cls+'" '+(label?'aria-label="'+label+'" title="'+label+'"':'')+'>'+content+'</button>';
}
const iconBtn=(action,icon,label,value='',cls='icon')=>btn(action,icons(icon),cls,value,label);
function sidebar(){
  const sample=store.mode==='demo';
  $('#sidebar').innerHTML=`
    <button type="button" class="brand" data-act="app-info" aria-label="拾阶 · 安装与离线">${deskMark}<span>拾阶</span></button>
    ${knowledge.entry()}
    <nav>${nav.map(([icon,name],i)=>(i===0?'<small>学习空间</small>':i===4?'<small>个人成长</small>':'')+btn('nav',icons(icon,20)+'<span>'+name+'</span>',page===i?'active':'',i)).join('')}</nav>
    ${phoneNavigation()}
    <div class="studyNav">${studyNav()}</div><div class="bottom">
      ${cloud.entry()}
      ${appEntry()}
      ${backupEntry()}
      ${btn('mode',icons('arrow-left-right',17)+(sample?'示例模式':'个人模式')+'<span>切换</span>','mode')}
      ${btn('settings','<b class="avatar">'+esc(data.name.slice(-1))+'</b><span>'+esc(data.name)+'<small>'+esc(data.edu)+'</small></span>'+icons('settings',19),'user')}
    </div>`;
  refreshAppState();
}
function header() {
  if(editing)return editHeader();
  const hour=new Date().getHours();
  const greeting=hour<6?'夜深了':hour<11?'早上好':hour<14?'中午好':hour<18?'下午好':'晚上好';
  const actions=[['task','新建任务'],['task','新建任务'],['note','写复盘'],['school','添加院校'],['item','添加经历'],['print','打印 / 保存 PDF']];
  const [action,title]=actions[page];
  return `<header><div><h1>${page?nav[page][1]:greeting+'，'+esc(data.name)+guideStar}</h1>
  <div class="sub">${page?['','按阶段安排学习，完成后记录实际用时','按任务日期统计，学习时长取自完成时登记的用时','按学院和专业比较，报名前核对当年招生目录','整理项目、获奖和实践经历，勾选后加入简历','根据勾选的经历生成，可编辑个人信息'][page]:today().slice(0,4)+'年'+shortDate(today())+'　星期'+days[weekday(today())]}</div></div>
  <div class="actions">${page===0?iconBtn('desk-look','sun','工作台外观','','outline lookButton')+btn('custom',icons('sliders-horizontal',17)+'<span>编辑布局</span>','outline','','编辑布局'):''}
  ${page===1?btn('review-open',icons('rotate-ccw',16)+'今日复习','outline'):''}
  ${page===5?btn('settings',icons('pencil',16)+'个人信息','outline'):''}
  ${btn(action,icons(page===5?'printer':'plus',19)+title,'primary')}</div></header>`;
}
function banner() {
  const diff=Math.round((Date.parse(data.goal)-Date.parse(today()))/86400000);
  return `<section class="banner"><div class="scene" aria-hidden="true"></div><div class="count"><strong>${geoMark}距离 ${esc(data.title)} ${diff<0?'已过':'还有'}</strong>
  <div class="number">${Math.abs(diff)}<span>天</span></div>
  ${btn('settings',data.goal.slice(0,4)+'年'+shortDate(data.goal)+'（暂定）'+icons('pencil',13),'target','','修改目标日期')}</div></section>`;
}
function weekNav() {
  const start=monday(selected);
  const loads=new Map();
  if(page===1)for(const t of data.tasks)loads.set(t.day,(loads.get(t.day)||0)+t.minutes);
  return `<div class="weekNav">${iconBtn('prev','chevron-left','上一周')}${btn('today','今天','todayBtn')}${iconBtn('next','chevron-right','下一周')}</div>
    </div><div class="week">${Array.from(days,(d,i)=>{
      const date=shift(start,i);
      return btn('date','<span>周'+d+'</span><b>'+Number(date.slice(-2))+'</b>'+planner.strip(date,loads.get(date)||0),(date===selected?'selected ':'')+(date===today()?'current':''),date,date);
    }).join('')}</div>`;
}
const tasksOn=d=>data.tasks.filter(t=>t.day===d);
function plan(){
  const tasks=tasksOn(selected);
  const total=tasks.filter(t=>t.done).length;
  return `<section class="card plan">
    <div class="row"><h2>${selected===today()?'今日计划':shortDate(selected)+'计划'}<em>${total} / ${tasks.length}</em></h2>${weekNav()}
    ${planner.dayInfo()}<div class="tasks">${tasks.map(t=>`
      <div class="task ${t.done?'done':''}">
      ${btn('check',t.done?icons('check',15):'','check',t.id,t.done?'取消完成':'标记完成')}
      ${btn('task','<span class="taskName">'+esc(t.title)+'</span><span class="tag c'+subjectIndex(t.subject)+'">'+esc(t.subject)+'</span><small>'+icons('clock-3',14)+t.minutes+' 分钟</small>','taskDetail',t.id)}
      ${taskShortcut(t)}
      </div>`).join('')||'<p class="empty">这一天还没有安排。</p>'}</div>
    ${btn('task',icons('plus',17)+'添加任务','addLine')}</section>`;
}
const minutesOn=d=>tasksOn(d).reduce((sum,t)=>sum+(t.done?t.minutes:0),0);
function trends() {
  const entries=Array.from({length:period},(_,i)=>{
    const d=shift(today(),i-period+1);
    return {d,m:minutesOn(d)};
  });
  const sum=entries.reduce((s,v)=>s+v.m,0);
  const max=Math.max(2,Math.ceil(Math.max(...entries.map(t=>t.m))/120)*2);
  return `<section class="card chart"><div class="row"><h2>学习趋势</h2>
  <select id="period" aria-label="统计区间">${[7,14,30].map(p=>'<option '+(period===p?'selected':'')+' value="'+p+'">近 '+p+' 天</option>').join('')}</select></div>
  <div class="stat"><b>${Math.floor(sum/60)}</b> 小时 <b>${sum%60}</b> 分钟</div>
  <div class="plot">${[0,1,2,3].map(i=>'<div class="gridline" style="bottom:'+i*100/3+'%"><span>'+Number((max*i/3).toFixed(1))+'h</span></div>').join('')}
  ${entries.map(({d,m},i)=>btn('bar','<i style="height:'+m/max/60*100+'%"></i><span>'+(period===7?'周'+days[weekday(d)]:i%Math.ceil(period/6)===0?d.slice(5).replace('-','/'):'')+'</span>',d===today()?'bar last':'bar',d,shortDate(d)+' '+timeText(m))).join('')}</div></section>`;
}
function quick() {
  return `<section class="card quick"><div class="row"><h2>快速记录</h2>${iconBtn('nav','arrow-up-right','查看学习复盘',2)}</div>
  <form id="quick"><textarea required maxlength="1800" name="body" placeholder="记下今天的收获，或是还没弄懂的问题…" aria-label="快速记录"></textarea>
  <div class="row"><small>${icons('notebook-pen',15)}学习复盘</small><button class="primary">保存记录</button></div></form></section>`;
}
function schools(){
  return '<div class="schoolGrid">'+(data.schools.map(s=>`<section class="card"><div class="row"><h2>${esc(s.name)}</h2>${iconBtn('school','pencil','编辑院校',s.id)}</div>
  <p>${esc(s.city)} · ${esc(s.major)}</p><b class="exam">${esc(s.exam)}</b><p>${esc(s.body)}</p>
  ${/^https?:\/\//i.test(s.url)?'<a target="_blank" rel="noopener noreferrer" href="'+esc(s.url)+'">查看招生资料 ↗</a>':''}</section>`).join('')||'<p class="empty">添加想报考的专业，比较考试科目和复试方式。</p>')+'</div>';
}
function archive(){
  return `<section class="card"><div class="row"><h2>全部经历 <em>${data.items.length}</em></h2>${btn('nav','预览简历'+icons('arrow-right',16),'outline',5)}</div>${data.items.map(t=>`
    <article><div class="row"><small>${esc(t.type)} · ${esc(t.when)}</small>${iconBtn('item','pencil','编辑经历',t.id)}</div>
    <h3>${esc(t.title)}</h3><p>${esc(t.body)}</p><div class="row">
    <label><input type="checkbox" data-pick="${t.id}" ${t.chosen?'checked':''}>加入简历</label>
    ${starter.github&&links.includes(t.repo)?'<a target="_blank" rel="noreferrer" href="https://github.com/'+starter.github+'/'+t.repo+'">GitHub ↗</a>':''}</div></article>`).join('')||'<p class="empty">添加项目、获奖和实践经历，整理你的简历。</p>'}</section>`;
}
function resume(){
  const chosen=data.items.filter(t=>t.chosen);
  return `<section class="card paper"><h1>${esc(data.name)}</h1><p>${esc(data.edu)}　${esc(data.contact)}</p>
  ${[...new Set(chosen.map(t=>t.type))].map(type=>'<h2>'+esc(type)+'</h2>'+chosen.filter(t=>t.type===type).map(t=>`<div><div class="row"><h3>${esc(t.title)}</h3><small>${esc(t.when)}</small></div><p>${esc(t.body)}</p></div>`).join('')).join('')||btn('nav','去经历库勾选经历','outline',4)}</section>`;
}
function render(){
  destroyDesk();
  deskLook.refresh();
  sidebar();
  $('#app').innerHTML=header()+[home,planner.screen,summary,schools,archive,resume][page]();
  if(page===0&&!editing&&backupDue())$('#app header').insertAdjacentHTML('afterend',
    '<div class="backupPrompt">'+btn('backup',icons('database',16)+'已到备份时间，打开数据管理'+icons('chevron-right',15))+'</div>');
  if($('#quick'))$('#quick textarea').value=drafts[store.mode]||'';
  if(page===0)mountDesk();
  focusClock.refresh();
}
const modal=$('#modal');
// 科目用胶囊按钮选择：手机上不再弹出占满屏幕的系统下拉框。
function subjectChips(value){
  const current=value||subjects[0];
  const list=[...new Set([...subjects,current])];
  return '<div class="field subjectField"><span>科目</span><div class="subjectChips" role="radiogroup" aria-label="科目">'+
    list.map(name=>'<label class="chip c'+subjectIndex(name)+'"><input type="radio" name="subject" value="'+esc(name)+'" '+(name===current?'checked':'')+'><span>'+esc(name)+'</span></label>').join('')+'</div></div>';
}
function field(name,label,val='',type='text',optional=false) {
  const props='name="'+name+'" '+(optional?'':'required');
  let input;
  if(type==='textarea')input='<textarea maxlength="1800" '+props+'>'+esc(val)+'</textarea>';
  else if(Array.isArray(type))input='<select '+props+'>'+type.map(s=>'<option '+(val===s?'selected':'')+'>'+s+'</option>').join('')+'</select>';
  else input='<input type="'+type+'" '+props+' value="'+esc(val)+'" '+(type==='number'?'min="1" max="1440"':type==='date'?'min="2000-01-01" max="2100-12-31"':'maxlength="180"')+'>';
  return '<label class="field">'+label+input+'</label>';
}
function dialog(title,fields,submit,submitLabel='保存',remove) {
  modal.innerHTML=`<form id="edit"><div class="row"><h2>${title}</h2>${iconBtn('close','x','关闭')}</div>${fields}
    <footer>${remove?btn('remove','删除','danger'):''}${btn('close','取消','outline')}<button class="primary">${submitLabel}</button></footer></form>`;
  if(remove)$('[data-act=remove]').onclick=e=>{
    if(e.currentTarget.textContent==='删除')e.currentTarget.textContent='确认删除';
    else {remove();modal.close();save('已删除');render();}
  };
  $('#edit').onsubmit=e=>{
    e.preventDefault();
    const fd=new FormData(e.target);
    for(const el of e.target.querySelectorAll('input[required],textarea[required]')){
      if(!el.value.trim()){el.focus();toast('请填写有效内容');return;}
    }
    const outcome=submit(Object.fromEntries(fd),fd);
    if(outcome===false)return;
    modal.close();
    if(editing)toast('已添加，点击「完成」保存布局');
    else if(outcome==='persisted')toast('已加入学习计划');
    else save('已保存');
    render();
  };
  modal.showModal();
}
function studyLinks(task) {
  if(!starter.github)return '';
  const base='https://'+starter.github+'.github.io/study-notes/';
  const chapter=/虚拟存储|页表|TLB/i.test(task.title);
  const path=chapter?'chapter.html?course=co&ch=07':'course.html?id=co&tab=chapters';
  return `<div id="resources" ${is408(task.subject)?'':'hidden'}>
    <small>我的复习笔记</small>
    <p><a href="${base+path}" target="_blank" rel="noreferrer">${chapter?'虚拟存储器':'计算机组成原理'} ↗</a>　
    <a href="${base}course.html?id=net&tab=chapters" target="_blank" rel="noreferrer">计算机网络 ↗</a></p>
  </div>`;
}
function editor(kind,value,defaults={}) {
  const list=data[{task:'tasks',note:'notes',school:'schools',item:'items'}[kind]];
  const old=list.find(t=>t.id===value);
  const t=old||defaults;
  const labels={task:'任务',note:'复盘记录',school:'院校',item:'经历'};
  let fields='';
  if(kind==='task') fields=field('title','任务名称',t.title)+field('day','计划日期',t.day||selected,'date')+subjectChips(t.subject)+field('minutes',t.done?'实际用时（分钟）':'预计用时（分钟）',t.minutes||45,'number');
  if(kind==='note')fields=field('day','记录日期',t.day||selected,'date')+field('body','收获、疑问和下次安排',t.body,'textarea');
  if(kind==='item')fields=field('title','经历名称',t.title)+field('type','类别',t.type,['项目经历','竞赛获奖','校园实践','荣誉奖励','实习经历','其他'])+field('when','时间或来源',t.when)+field('body','个人贡献与成果',t.body,'textarea');
  if(kind==='school')fields=field('name','学校',t.name)+field('city','城市',t.city)+field('major','学院与专业',t.major)+field('exam','考试组合',t.exam,['22408','11408','12408','21408','其他 / 待定'])+field('body','统考名额、复试和就业信息',t.body,'textarea',true)+field('url','招生资料链接（可选）',t.url,'url',true);
  if(kind==='task')fields+=planner.meta(t)+taskResources(t)+studyLinks(t);
  dialog((old?'编辑':'新建')+labels[kind],fields,f=>{
    if(kind==='task'){f.minutes=Number(f.minutes);planner.trackEdit(old,f);}
    if(f.day)selected=f.day;
    if(old)Object.assign(old,f);
    else list.unshift({id:id(),...f});
    if(defaults.follow)page=1;
  },'保存',old?()=>list.splice(list.indexOf(old),1):null);
}
function act(action,value) {
  switch(action){
    case 'knowledge':return knowledge.open();
    case 'nav':page=Number(value);selected=today();window.scrollTo(0,0);if(page===1)planner.rollover();break;
    case 'next':selected=shift(selected,7);break;
    case 'prev':selected=shift(selected,-7);break;
    case 'today':selected=today();break;
    case 'date':selected=value;break;
    case 'bar':selected=value;page=1;window.scrollTo(0,0);break;
    case 'task':case 'school':case 'item':case 'note':return editor(action,value);
    case 'follow':return editor('task','',{title:data.notes.find(n=>n.id===value).body.slice(0,100),day:shift(today(),1),follow:true});
    case 'close':return modal.close();
    case 'check':{
      const task=data.tasks.find(t=>t.id===value);
      if(task.done){
        task.done=false;
        if(task.plannedMinutes)task.minutes=task.plannedMinutes;
        delete task.plannedMinutes;
        const goal=data.planner?.goals.find(g=>g.id===task.stageId);
        if(goal&&!task.fixedDate)task.minutes=goal.minutes;
        save('已取消完成');break;
      }
      return dialog('完成任务','<p>'+esc(task.title)+'</p>'+field('minutes','实际用时（分钟）',task.minutes,'number')+field('body','复盘记录（可选）','','textarea',true),f=>{
        task.plannedMinutes=task.minutes;
        task.done=true;
        task.minutes=Number(f.minutes);
        if(f.body.trim())data.notes.unshift({id:id(),day:task.day,body:f.body});
      },'确认完成');
    }
    case 'custom':return editDesk();
    case 'backup':return openBackup();
    case 'cloud':return cloud.show();
    case 'settings':return dialog('个人信息与目标',field('name','称呼 / 简历姓名',data.name)+field('edu','学校与专业',data.edu)+field('contact','联系方式（可选）',data.contact,'text',true)+field('title','目标名称',data.title)+field('goal','暂定日期',data.goal,'date'),f=>Object.assign(data,f));
    case 'mode':{
      const sample=store.mode==='demo';
      return dialog(sample?'切换到个人模式':'切换到示例模式','<p>两个模式的数据独立保存在当前浏览器中。个人模式的计划、复盘和择校从空白开始。</p>',()=>{
        store.mode=sample?'mine':'demo';data=store[store.mode];page=0;selected=today();
      },'切换');
    }
    case 'print':return window.print();
    default:return;
  }
  render();
}
const drafts={};
document.addEventListener('click',e=>{
  const b=e.target.closest('button[data-act]');
  if(!b)return;
  const {act:action,val}=b.dataset;
  if(action.startsWith('stage-'))return planner.action(action.slice(6),val);
  if(action.startsWith('stats-'))return statsAction(action.slice(6),val);
  if(action.startsWith('review-'))return reviewAction(action.slice(7),val);
  if(action.startsWith('desk-'))return deskAction(action.slice(5),val);
  if(action.startsWith('study-'))return studyAction(action.slice(6),val);
  act(action,val);
});
document.addEventListener('input',e=>{
  if(e.target.matches('#quick textarea'))drafts[store.mode]=e.target.value;
});
document.addEventListener('change',e=>{
  if(e.target.name==='subject'&&$('#resources'))$('#resources').hidden=!is408(e.target.value);
  if(e.target.id==='period'){period=Number(e.target.value);render();}
  if(e.target.dataset.pick){
    data.items.find(t=>t.id===e.target.dataset.pick).chosen=e.target.checked;
    save(e.target.checked?'已加入简历':'已从简历移除');
  }
});
document.addEventListener('submit',e=>{
  if(e.target.id!=='quick')return;
  e.preventDefault();
  const body=e.target.elements.body.value.trim();
  if(!body){toast('请先输入记录');return;}
  data.notes.unshift({id:id(),day:today(),body});
  drafts[store.mode]='';
  save('已保存到今天的学习复盘');
  e.target.reset();
});
async function bootWorkspace(){
  await cloud.init();
  key='shijie-2028-v1'+cloud.namespace();
  try { persisted=localStorage.getItem(key);store=JSON.parse(persisted); } catch {}
  const newWorkspace=!store;
  const account=!!cloud.namespace();
  if(!store){
    const mine=fresh();
    if(account)Object.assign(mine,{name:'同学',edu:'待填写',items:[]});
    store={mode:account?'mine':'demo',demo:demo(),mine};
  }
  if(account)store.sync||={revision:0,dirty:false};
  data=store[store.mode];
  for(const profile of [store.demo,store.mine]){
    prepareStudy(profile,profile===store.demo);
    prepareMaps(profile);
    prepareDesk(profile);
    prepareReview(profile);
  }
  if(newWorkspace)seedReportExamples(store.demo);
  prepareBackup();
  reviewDate=today();
  save();planner.rollover();render();cloud.start();
}
const workspaceReady=bootWorkspace();
