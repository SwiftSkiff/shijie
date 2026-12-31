const reviewPanel=document.querySelector('#review');
let reviewTab='today';
let runningReview=null;
let reviewDate=null;

function prepareReview(profile){
  if(profile.review)return;
  profile.review={minutes:30,order:[],orderDay:''};
  const cards=profile.desk.cards;
  if(cards.some(c=>c.kind==='review'))return;
  // Insert after a full-width banner without disturbing a custom grid.
  const banner=cards.find(c=>c.kind==='exam'&&c.w===12&&c.y===0);
  const y=banner?banner.h:0;
  for(const card of cards)card.y+=card.y>=y?3:0;
  cards.splice(banner?1:0,0,widget('review',0,y));
}
function markLevel(node,rating){
  if(node.level===rating)return;
  node.level=rating;
  node.reviewStreak=0;
  delete node.deferUntil;
  node.nextReview=rating===3?shift(today(),7):today();
}
function recordRecall(node,rating){
  node.level=rating;
  logPractice(node,rating);
  node.reviewStreak=rating===3?(node.reviewStreak||0)+1:0;
  const days=rating===1?1:rating===2?3:Math.min(30,7*2**(node.reviewStreak-1));
  node.nextReview=shift(today(),days);
  delete node.deferUntil;
}
function reviewId(kind,id){
  return 'review:'+kind+':'+id;
}
function reviewSubject(name){
  if(subjects.includes(name))return name;
  const found=subjectOf(name);
  if(found)return found;
  if(/408|计算机|专业课/.test(name))return '408';
  return '个人';
}
function dayDistance(day,now){
  return Math.round((Date.parse(now)-Date.parse(day))/86400000);
}
function needsNodePractice(node,question){
  return question?.lastRating<=2&&question.lastReview>(node.lastReview||'');
}
function buildReview(){
  const now=today();
  const {minutes,order,orderDay}=data.review;
  const positions=new Map((orderDay===now?order:[]).map((k,i)=>[k,i]));
  const questions=new Map(data.study.mistakes.filter(q=>!q.pending).map(q=>[q.id,q]));
  const planned=new Map();
  for(const task of data.tasks){
    if(!task.resource?.startsWith('review:')||task.day<now)continue;
    const existing=planned.get(task.resource);
    if(!existing||existing.day>task.day)planned.set(task.resource,task);
  }
  const due=[],done=[],later=[];
  const entries=new Map();
  function include(item){
    const {source,kind}=item;
    item.key=reviewId(kind,source.id);
    entries.set(item.key,item);
    item.task=planned.get(item.key);
    item.minutes=item.task?.minutes||(kind==='node'?3:5);
    item.rank=positions.get(item.key)??Infinity;
    item.reviewed=source.lastReview===now;
    item.deferred=source.deferUntil>now;
    const plannedDay=item.task?.day;
    item.date=plannedDay>now?plannedDay:item.deferred?source.deferUntil:item.due;
    if(item.reviewed){
      done.push(item);
      if(item.date>now)later.push(item);
      return;
    }
    if(item.date>now){later.push(item);return;}
    const late=dayDistance(item.date,now);
    item.score=late*2+item.priority+(plannedDay===now?1000:0);
    item.reason.push(late?'逾期 '+late+' 天':'今天到期');
    due.push(item);
  }
  for(const q of questions.values()){
    const reason=[q.subject];
    if(q.lastRating)reason.push('上次'+levels[q.lastRating]);
    else if(q.streak)reason.push('连续答对 '+q.streak+' 次');
    else reason.push('待重做');
    if(q.lastReview&&q.lastReview<now)reason.push(dayDistance(q.lastReview,now)+' 天前重做');
    include({kind:'error',source:q,subject:reviewSubject(q.subject),title:q.question||q.knowledgePoints.join('、')||'图片错题',
      due:localDate(new Date(q.nextReviewAt)),reason,priority:[4,9,6,1][q.lastRating||0]});
  }
  for(const book of data.maps){
    const byId=new Map(book.nodes.map(n=>[n.id,n]));
    // 归属到根节点下一级的分支，408 拆成四门后按分支判断科目。
    const branchOf=node=>{let n=node;while(n.parent&&byId.get(n.parent)?.parent)n=byId.get(n.parent);return n;};
    for(const node of book.nodes){
      const weak=node.links.some(k=>needsNodePractice(node,questions.get(k)));
      if(!node.level&&!weak&&node.lastReview!==now&&!planned.has(reviewId('node',node.id)))continue;
      const branch=branchOf(node);
      const reason=[branch.title,levels[node.level]];
      if(weak)reason.push('关联错题仍有困难');
      if(node.lastReview&&node.lastReview!==now)reason.push(dayDistance(node.lastReview,now)+' 天前复习');
      const due=node.nextReview||now;
      include({kind:'node',source:node,subject:reviewSubject(branch.title),title:node.title,
        due:weak&&due>now?now:due,reason,priority:weak?12:[0,10,7,2][node.level]});
    }
  }
  due.sort((a,b)=>a.rank-b.rank||b.score-a.score||a.due.localeCompare(b.due));
  later.sort((a,b)=>a.date.localeCompare(b.date));
  const chosen=[],extra=[];
  let used=done.reduce((s,item)=>s+item.minutes,0);
  for(const item of due){
    if(item.task||used+item.minutes<=minutes){
      chosen.push(item);used+=item.minutes;
    }else extra.push(item);
  }
  return {due,chosen,extra,done,later,entries,minutes,remaining:chosen.reduce((s,item)=>s+item.minutes,0)};
}
function reviewCard(){
  const {chosen,due,done,later,remaining}=buildReview();
  const count=chosen.length+done.length;
  const progress=count?Math.round(done.length/count*100):0;
  const first=chosen[0];
  const caption=first?'建议 '+chosen.length+' 项 · 约 '+remaining+' 分钟':due.length?'还有 '+due.length+' 项可选复习':done.length?'已完成今天的复习':'今天暂无到期内容';
  const next=first?first.title:due.length?'可调整预算或选择一项继续':later.length?'下次复习 · '+shortDate(later[0].date):'自测或重做后，系统会安排下次复习';
  return `<section class="card dailyReview">
    <div class="dayIntro"><div class="dayRing" style="--percent:${progress}%">${count?'<b>'+done.length+'/'+count+'</b>':icons('rotate-ccw',19)}</div>
    <div><h2>今日复习</h2><small>${caption}</small></div></div>
    <div class="nextItem"><small>${first?(first.kind==='node'?'知识点回忆':'错题重做'):'复习安排'}</small><strong>${esc(next)}</strong></div>
    <div class="actions">${btn('review-open','查看清单'+icons('chevron-right',16),'reviewListBtn')}
    ${first?btn('review-start','开始复习','primary',first.key):''}</div>
  </section>`;
}
function reviewRow(item,idx,list){
  const {kind,key,title,reason,task,source}=item;
  const waiting=reviewTab==='later';
  const finished=reviewTab==='done';
  const controls=[];
  const tags=[...reason];
  if(task)tags.push(task.done?'已登记用时':shortDate(task.day)+'计划');
  if(finished)tags.push('下次 '+shortDate(item.date));
  else if(waiting)tags.push((item.deferred?'推迟到 ':'安排在 ')+shortDate(item.date));
  if(!finished&&!waiting){
    if(idx>0)controls.push(iconBtn('review-up','arrow-up','上移',key));
    if(idx<list.length-1)controls.push(iconBtn('review-down','arrow-down','下移',key));
    if(!task)controls.push(btn('review-add','加入计划','smallAction',key));
    controls.push(btn('review-defer','明天再练','smallAction',key));
  }else if(waiting&&item.deferred)controls.push(btn('review-restore','撤销推迟','smallAction',key));
  if(finished&&task?.day===today()&&!task.done)controls.push(btn('check','登记用时','smallAction',task.id));
  if(!item.reviewed)controls.push(btn('review-start',waiting?'提前练习':'开始','outline',key));
  const status=finished?'<b class="resultBadge">'+levels[source.lastRating]+'</b>':'';
  return `<article class="reviewRow" data-review="${esc(key)}">
    <div class="reviewLine"><i class="reviewSymbol ${kind}">${icons(kind==='node'?'workflow':'notebook-tabs',19)}</i>
    <div class="reviewName"><h3>${esc(title)}</h3><small>${tags.map(esc).join(' · ')}</small></div>
    ${status||'<small>约 '+item.minutes+' 分钟</small>'}</div>
    ${controls.length?'<div class="rowActions">'+controls.join('')+'</div>':''}</article>`;
}
function renderReview(message=''){
  const result=buildReview();
  const {chosen,extra,due,done,later,remaining,minutes}=result;
  const tabs=[['today','待复习',due],['done','已复习',done],['later','后续安排',later]];
  const list=tabs.find(t=>t[0]===reviewTab)[2];
  let body='';
  if(reviewTab==='today'){
    const rows=chosen.concat(extra);
    body=chosen.map((item,i)=>reviewRow(item,i,rows)).join('');
    if(extra.length)body+='<h3 class="extraTitle">超出时间预算 · '+extra.length+' 项</h3>'+extra.map((item,i)=>reviewRow(item,chosen.length+i,rows)).join('');
  }else body=list.map((item,i)=>reviewRow(item,i,list)).join('');
  const empty={today:later.length?'今天暂无待复习内容，下次安排在 '+shortDate(later[0].date)+'。':'今天没有到期内容。给导图节点标记掌握程度，或整理一道错题，即可生成复习安排。',done:'今天还没有完成自测或重做。',later:'还没有后续复习安排。'};
  const status=message||(remaining>minutes?'已加入计划的项目优先保留，预计用时超过每日预算。':'');
  reviewPanel.innerHTML=`<div class="reviewHead"><div class="row"><h2>今日复习</h2>${iconBtn('review-close','x','关闭复习清单')}</div>
    <div class="reviewSummary"><div><strong>${chosen.length} 项建议 · 约 ${remaining} 分钟</strong>
    <small>今天已复习 ${done.length} 项</small></div>
    <label>每日预算 <select id="reviewBudget">${[10,15,20,30,45,60,90,120].map(n=>'<option value="'+n+'" '+(n===minutes?'selected':'')+'>'+n+' 分钟</option>').join('')}</select></label></div>
    <div class="reviewTabs">${tabs.map(([k,title,items])=>btn('review-tab',title+' '+items.length,k===reviewTab?'currentTab':'',k)).join('')}</div>
    <div id="reviewMessage" role="status">${esc(status)}</div></div>
    <div class="reviewContents">${body||'<p class="empty">'+empty[reviewTab]+'</p>'}</div>
    <div class="reviewFooter"><small>按到期时间和薄弱程度排序。节点约 3 分钟，错题约 5 分钟。</small>
    ${reviewTab==='today'&&chosen.some(i=>!i.task)?btn('review-all','将建议加入今日计划','primary'):''}</div>`;
}
function reviewShortcut(key){
  const item=buildReview().entries.get(key);
  if(!item)return iconBtn('review-open','rotate-ccw','查看今日复习','','icon taskLink');
  return iconBtn('review-start',item.kind==='node'?'workflow':'notebook-tabs','开始复习',key,'icon taskLink');
}
function addReviewTasks(items){
  const additions=items.filter(item=>!item.task).map(item=>({
    id:id(),day:today(),subject:item.subject,resource:item.key,
    title:(item.kind==='node'?'回忆 · ':'重做 · ')+item.title.slice(0,140),minutes:item.minutes,done:false
  }));
  data.tasks.unshift(...additions);
  selected=today();
  return '已加入今日计划 '+additions.length+' 项，复习后可以登记实际用时。';
}
function startSuggestion(item){
  runningReview=item.key;
  if(item.kind==='error')startRound('errors',item.source.id);
  else{
    openMap(item.source.id);
    beginRecall([selectedNode()]);
  }
}
function finishSuggestion(kind,id){
  const reviewKey=reviewId(kind,id);
  if(runningReview!==reviewKey)return;
  runningReview=null;
  const item=buildReview().entries.get(reviewKey);
  if(kind==='node')mapPanel.close();
  else studyPanel.close();
  if(!item)return;
  if(reviewPanel.open){
    reviewTab='today';
    renderReview('本项已复习，下次安排在 '+shortDate(item.date)+'。');
    reviewPanel.scrollTop=0;
  }
  if(item.task?.day===today()&&!item.task.done)act('check',item.task.id);
}
function reviewAction(action,key){
  if(action==='close'){reviewPanel.close();return;}
  if(action==='open'||action==='tab'){
    reviewTab=action==='open'?'today':key;
    renderReview();
    if(!reviewPanel.open)reviewPanel.showModal();
    reviewPanel.scrollTop=0;
    return;
  }
  const {entries,chosen,extra}=buildReview();
  const item=entries.get(key);
  if(action==='start'){
    if(item)startSuggestion(item);
    else reviewAction('open');
    return;
  }
  let message='';
  if(action==='all')message=addReviewTasks(chosen);
  if(item){
    if(action==='add')message=addReviewTasks([item]);
    if(action==='up'||action==='down'){
      const order=chosen.concat(extra).map(i=>i.key);
      const from=order.indexOf(key);
      const to=from+(action==='up'?-1:1);
      if(from<0||to<0||to>=order.length)return;
      order.splice(from,1);order.splice(to,0,key);
      Object.assign(data.review,{order,orderDay:today()});
    }
    if(action==='defer'){
      item.source.deferUntil=shift(today(),1);
      if(item.task&&!item.task.done)item.task.day=item.source.deferUntil;
      message='已推迟到明天，可在「后续安排」中撤销。';
    }
    if(action==='restore'){
      if(item.task?.day===item.source.deferUntil&&!item.task.done)item.task.day=today();
      delete item.source.deferUntil;
      message='已恢复到今天。';
    }
  }
  if(!save())message='存储空间不足，本次调整暂未保存。';
  render();renderReview(message);
}
reviewPanel.addEventListener('change',event=>{
  if(event.target.id!=='reviewBudget')return;
  data.review.minutes=Number(event.target.value);
  reviewAction('budget');
});
modal.addEventListener('close',()=>{
  if(reviewPanel.open)renderReview($('#reviewMessage')?.textContent||'');
});
for(const overlay of [mapPanel,studyPanel]){
  overlay.addEventListener('close',()=>{
    if(!mapPanel.open&&!studyPanel.open&&runningReview){
      runningReview=null;
      if(reviewPanel.open)renderReview();
    }
  });
}
function refreshReviewDay(){
  const now=today();
  if(reviewDate!==now){
    if(selected===reviewDate)selected=now;
    reviewDate=now;
    planner.rollover();
    if(!editing)render();
    if(reviewPanel.open)renderReview();
  }
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshReviewDay();});
setInterval(refreshReviewDay,60000);

// Stage planning
// Calendar dates use UTC arithmetic here. The caller supplies today's local date.
const stageSchedule=(()=>{
  const next=day=>new Date(Date.parse(day)+86400000).toISOString().slice(0,10);
  const weekday=day=>(new Date(day).getUTCDay()+6)%7;
  const rest=(cfg,day)=>cfg.off.includes(weekday(day))||cfg.breaks.includes(day);
  const flexible=t=>!!t.stageId&&!t.done&&!t.fixedDate;
  function schedule(cfg,tasks,now,reserved={},mode='all'){
    const used=new Map(Object.entries(reserved)),moves=new Map(),shortages=[];
    const groups=new Map(cfg.goals.map(goal=>[goal.id,[]]));
    for(const t of tasks){
      const active=flexible(t)&&groups.has(t.stageId)&&(mode==='all'||mode==='late'||mode===t.stageId);
      if(active)groups.get(t.stageId).push(t);
      if(!active||mode==='late'&&t.day>=now)used.set(t.day,(used.get(t.day)||0)+t.minutes);
    }
    const goals=cfg.goals.slice().sort((a,b)=>a.end.localeCompare(b.end)||a.id.localeCompare(b.id));
    for(const g of goals){
      const batch=groups.get(g.id).sort((a,b)=>a.step-b.step);
      const count=mode==='late'?batch.filter(t=>t.day<now).length:batch.length;
      if(!count)continue;
      // Each pass takes at most one block per day. Use a second pass only
      // when there are more blocks than available dates.
      let left=count;
      const dates=[];
      for(let day=g.start>now?g.start:now;day<=g.end;day=next(day)){
        if(!rest(cfg,day))dates.push(day);
      }
      const assigned=[];
      while(left>0){
        const available=dates.filter(day=>cfg.limit-(used.get(day)||0)>=g.minutes);
        if(!available.length)break;
        const take=Math.min(available.length,left);
        for(let i=0;i<take;i++){
          const index=mode==='late'?i:Math.floor(i*available.length/take);
          const day=available[index];
          assigned.push(day);
          used.set(day,(used.get(day)||0)+g.minutes);
        }
        left-=take;
      }
      if(left)shortages.push({goal:g,count:left});
      if(mode==='late'){
        // Keep future slots and the oldest unfinished blocks in chronological order.
        assigned.push(...batch.filter(t=>t.day>=now).map(t=>t.day));
        if(left)assigned.push(...batch.filter(t=>t.day<now).map(t=>t.day).sort().slice(0,left));
      }
      assigned.sort();
      if(mode==='late'&&left===count)continue;
      assigned.forEach((day,i)=>{
        const task=batch[i];
        if(day!==task.day)moves.set(task.id,day);
      });
    }
    return {moves,shortages};
  }
  function apply(tasks,moves,now){
    for(const t of tasks){
      const day=moves.get(t.id);
      if(!day)continue;
      if(t.day&&t.day<now&&day>=now)t.missedDay=t.day;
      t.day=day;
    }
  }
  return {schedule,apply,rest,flexible};
})();

const planner=(()=>{
  const panel=document.querySelector('#stagePanel');
  const {schedule,apply,rest,flexible}=stageSchedule;
  const config=()=>data.planner||{limit:180,off:[6],breaks:[],auto:true,goals:[]};
  const button=(action,label,cls='',value='')=>btn('stage-'+action,label,cls,value);
  const sum=tasks=>tasks.reduce((total,t)=>total+t.minutes,0);
  const dateSpan=(a,b)=>shortDate(a)+' – '+shortDate(b);
  const labelMinutes=n=>n<60?n+' 分钟':Math.floor(n/60)+' 小时'+(n%60?' '+n%60+' 分钟':'');
  // Existing review tasks already consume time in the calendar.
  function reserve(){
    const {chosen,later,minutes}=buildReview(),result={};
    for(const item of [...chosen,...later]){
      if(item.task||item.reviewed&&item.date<=today())continue;
      const day=item.date<today()?today():item.date;
      result[day]=Math.min(minutes,(result[day]||0)+item.minutes);
    }
    return result;
  }
  function commit(cfg,tasks){
    const next={...store,[store.mode]:{...data,planner:cfg,tasks}};
    try{persistWorkspace(next);}
    catch(error){toast(error.name==='Error'?error.message:'保存失败，请检查可用空间');return false;}
    store=next;data=store[store.mode];return true;
  }
  function rollover(){
    if(!data?.planner?.auto||editing||document.querySelector('dialog[open]'))return;
    if(!data.tasks.some(t=>flexible(t)&&t.day<today()))return;
    const cfg=config(),tasks=structuredClone(data.tasks);
    const {moves}=schedule(cfg,tasks,today(),reserve(),'late');
    if(!moves.size)return;
    const moved=tasks.filter(t=>t.day<today()&&moves.get(t.id)>=today()).length;
    apply(tasks,moves,today());
    if(commit(cfg,tasks)){
      render();
      toast('已顺延 '+moved+' 项阶段任务');
    }
  }
  function strip(day,load){
    if(page!==1)return '';
    const cfg=config();
    const filled=Math.min(100,Math.round(100*load/cfg.limit));
    const off=rest(cfg,day);
    return '<i class="dayLoad '+(load>cfg.limit?'heavy':'')+'"><i style="width:'+filled+'%"></i></i><small>'+(off?'休息':load?load+' 分':'—')+'</small>';
  }
  function dayInfo(){
    if(page!==1)return '';
    const cfg=config(),off=rest(cfg,selected),now=today();
    const load=sum(tasksOn(selected));
    const reserved=selected>=now&&!off?reserve()[selected]||0:0;
    const description=off?'休息日 · 保留固定任务':load+' / '+cfg.limit+' 分钟'+(reserved?' · 另留 '+reserved+' 分复习':'');
    const control=selected<now?'':cfg.off.includes(weekday(selected))?button('settings','固定休息日'):button('rest',cfg.breaks.includes(selected)?'恢复学习':'当天休息','',selected);
    return '<div class="dayInfo"><span class="'+(load+reserved>cfg.limit?'over':'')+'">'+description+'</span>'+control+'</div>';
  }
  function goals(){
    const cfg=config();
    const list=cfg.goals.map(g=>{
      const batch=data.tasks.filter(t=>t.stageId===g.id),done=batch.filter(t=>t.done).length;
      const late=batch.filter(t=>flexible(t)&&t.day<today()).length;
      const next=batch.filter(t=>!t.done).sort((a,b)=>a.day.localeCompare(b.day))[0];
      const status=late?late+' 项逾期':!next?'已完成':'下次 '+shortDate(next.day);
      return '<article class="goalRow"><div class="row">'+button('edit',esc(g.title)+icons('pencil',13),'goalName',g.id)+'<small>'+done+' / '+batch.length+'</small></div>'+
        '<div class="stageTrack"><i style="width:'+(batch.length?done/batch.length*100:0)+'%"></i></div>'+
        '<div class="row"><small>'+esc(g.subject)+' · '+shortDate(g.end)+' 截止</small>'+(next?button('jump',status,late?'over':'',next.day):'<small>已完成</small>')+'</div></article>';
    }).join('');
    const late=data.tasks.filter(t=>flexible(t)&&t.day<today()&&cfg.goals.some(g=>g.id===t.stageId));
    return '<section class="card stageGoals"><div class="row"><h2>'+icons('flag',18)+'阶段目标</h2>'+button('new',icons('plus',16)+'新目标','stageAdd')+'</div>'+
      (list||'<p class="stageIntro">想在两周内刷完 12 组高数题？设定截止日和每组用时，预览每天的安排。</p>')+
      (late.length?'<div class="stageAlert">'+late.length+' 项未完成，若时间不足可延长截止日。'+button('late','尝试顺延')+'</div>':'')+
      '<div class="stageSettings">'+button('settings',icons('sliders-horizontal',15)+'每天 '+cfg.limit+' 分 · '+(cfg.auto?'自动顺延':'手动顺延'))+(list?button('reflow','重新排期'):'')+'</div></section>';
  }
  function weekSummary(start){
    const end=shift(start,6),cutoff=end>today()?today():end;
    const inWeek=day=>day>=start&&day<=cutoff;
    const tasks=data.tasks.filter(t=>inWeek(t.day)),done=tasks.filter(t=>t.done);
    const moved=data.tasks.filter(t=>inWeek(t.missedDay)&&t.day>end).length;
    const active=new Set(done.map(t=>t.day)).size;
    const weakness=[];
    for(const row of [...data.study.mistakes,...data.maps.flatMap(m=>m.nodes)]){
      const n=Object.entries(practiceHistory(row)).reduce((n,[d,v])=>n+(inWeek(d)?v[0]+v[1]:0),0);
      if(n)weakness.push({n,title:(row.title||row.question||row.knowledgePoints?.[0]||'图片错题').slice(0,35)});
    }
    weakness.sort((a,b)=>b.n-a.n);
    const pending=tasks.filter(t=>!t.done);
    const tip=weakness.length?'优先复习「'+weakness[0].title+'」，本周有 '+weakness[0].n+' 次自评不会或模糊。':
      pending.length?'先跟进「'+pending[0].title.slice(0,35)+'」，再安排新内容。':
      moved?'有任务顺延到下周，建议先留出补做时间。':
      done.length?'计划已完成，下一周可以安排一次限时自测。':'完成任务并登记用时后，这里会更新学习建议。';
    return {start,end,active,done:done.length,total:tasks.length,minutes:sum(done),moved,tip};
  }
  function recap(){
    const start=monday(selected>today()?today():selected);
    const w=weekSummary(start);
    const review=buildReview().chosen.filter(r=>!r.task);
    return '<section class="card stageReport"><div class="row"><h2>每周小结</h2><small>'+dateSpan(start,w.end)+'</small></div>'+
      '<div class="stageNumbers"><span><b>'+w.active+'</b>学习天数</span><span><b>'+w.done+' / '+w.total+'</b>已完成</span><span><b>'+w.minutes+'</b>学习分钟</span></div>'+
      (w.moved?'<small>另有 '+w.moved+' 项顺延至后续周</small>':'')+
      '<p>'+esc(w.tip)+'</p><div class="row">'+button('report','写入复盘'+icons('chevron-right',14),'',start)+
      (start===monday(today())?button('jump','查看上周','',shift(start,-7)):'')+'</div>'+
      (review.length?'<div class="stageReview">'+button('due',icons('rotate-ccw',15)+'今日待复习 '+review.length+' 项 · 约 '+sum(review)+' 分钟'+icons('chevron-right',14))+'</div>':'')+'</section>';
  }
  function screen(){
    return '<div class="stageGrid">'+goals()+plan()+recap()+'</div>';
  }
  function meta(task){
    if(!task.stageId||task.done)return '';
    const goal=config().goals.find(g=>g.id===task.stageId);
    return '<small>所属阶段 · '+esc(goal?.title)+(task.missedDay?' · 从 '+shortDate(task.missedDay)+' 顺延':'')+'</small><label class="stageCheck"><input type="checkbox" name="fixedDate" '+(task.fixedDate?'checked':'')+'>固定日期，排期时不移动</label><small>修改日期或预计用时后会自动固定此任务。</small>';
  }
  function trackEdit(old,f){
    if(!old?.stageId||old.done)return;
    f.fixedDate=!!f.fixedDate||old.day!==f.day||old.minutes!==f.minutes;
    if(!f.fixedDate){
      const goal=config().goals.find(g=>g.id===old.stageId);
      if(goal)f.minutes=goal.minutes;
    }
  }
  function shell(title,body,submit,extra=''){
    panel.innerHTML='<form id="stageForm"><div class="row"><h2>'+title+'</h2>'+button('close',icons('x'),'icon')+'</div>'+body+
      '<div id="stagePreview" role="status"></div><footer>'+extra+button('close','取消','outline')+'<button class="primary">'+submit+'</button></footer></form>';
    panel.querySelector('.icon').setAttribute('aria-label','关闭');
    if(!panel.open)panel.showModal();
    panel.scrollTop=0;
  }
  function openGoal(goal){
    const now=today(),start=goal?.start||(selected>=now?selected:now);
    const end=goal?.end||shift(start,13);
    const batch=goal?data.tasks.filter(t=>t.stageId===goal.id):[];
    const uid=goal?.id||id();
    shell(goal?'调整阶段目标':'新建阶段目标',
      field('title','目标名称',goal?.title||'')+
      subjectChips(goal?.subject)+
      '<div class="stagePair">'+field('start','开始日期',start,'date')+field('end','截止日期',end,'date')+'</div>'+
      '<div class="stagePair">'+(goal?'<label class="field">阶段任务<input disabled value="'+batch.length+' 项"></label>':field('count','总次数',10,'number'))+
      field('minutes','每次用时（分钟）',goal?.minutes||45,'number')+'</div>'+
      (goal?'<p>已完成和固定任务保持原样，其他任务保留原有标题。</p>':
        '<details><summary>按章节拆分（可选）</summary><label class="field">每行一项，自动统计次数<textarea name="chapters" maxlength="12000" rows="4" placeholder="函数与极限&#10;导数与微分&#10;积分基础"></textarea></label></details>'),
      goal?'保存调整':'加入计划',goal?button('remove','结束目标','danger',goal.id):'');
    const form=panel.querySelector('form');
    form.elements.title.placeholder='例如，高数基础第一轮';
    if(!goal)form.elements.count.max=365;
    watch(form,()=>{
      const f=Object.fromEntries(new FormData(form));
      const chapters=(f.chapters||'').split('\n').map(s=>s.trim()).filter(Boolean);
      if(!goal){
        form.elements.count.readOnly=!!chapters.length;
        if(chapters.length)form.elements.count.value=chapters.length;
      }
      const count=goal?batch.length:chapters.length||Number(f.count);
      if(!f.start||!f.end||f.end<f.start||f.end<now||dayDistance(f.start,f.end)>730)return '请检查日期，截止日不能早于今天，跨度不超过 730 天。';
      if((!count&&!goal)||!Number.isInteger(count)||count>365||!Number.isInteger(+f.minutes)||+f.minutes<1||+f.minutes>1440)return '请输入 1 至 365 次和有效的整数分钟。';
      if(chapters.some(c=>c.length>150))return '请把每个章节标题控制在 150 个字以内。';
      const cfg=structuredClone(config()),tasks=structuredClone(data.tasks);
      const g={id:uid,title:f.title.trim(),subject:f.subject,start:f.start,end:f.end,minutes:+f.minutes};
      if(goal){
        Object.assign(cfg.goals.find(x=>x.id===uid),g);
        for(const t of tasks)if(t.stageId===uid&&flexible(t)){t.subject=g.subject;t.minutes=g.minutes;}
      }else{
        cfg.goals.push(g);
        for(let i=0;i<count;i++)tasks.push({
          id:id(),stageId:uid,step:i+1,title:chapters[i]||(g.title.slice(0,150)||'阶段练习')+' · 第 '+(i+1)+' 次',
          subject:g.subject,day:'',minutes:g.minutes,done:false
        });
      }
      return arrange(cfg,tasks,uid);
    });
  }
  function arrange(cfg,tasks,mode){
    const now=today(),{moves,shortages}=schedule(cfg,tasks,now,reserve(),mode);
    if(shortages.length&&mode!=='late'){
      const s=shortages[0];
      return '「'+(s.goal.title||'新目标')+'」还有 '+s.count+' 次排不下。请延长截止日、减少次数或调整每日时长。';
    }
    apply(tasks,moves,now);
    const rows=tasks.filter(t=>moves.has(t.id)).sort((a,b)=>a.day.localeCompare(b.day)||a.step-b.step);
    const preview=rows.map(t=>'<li><time>'+shortDate(t.day)+' 周'+days[weekday(t.day)]+'</time><span>'+esc(t.title)+'</span><small>'+t.minutes+' 分</small></li>').join('');
    return {cfg,tasks,rows,html:'<b>'+ (rows.length?'预计安排 '+rows.length+' 项 · '+labelMinutes(sum(rows)):'无需移动任务')+'</b>'+
      (rows.length?'<ol>'+preview+'</ol>':'')+'<small>已扣除固定任务和到期复习时间，跳过休息日。每天上限 '+cfg.limit+' 分钟。</small>'+
      (shortages.length?'<p>还有 '+shortages.reduce((n,s)=>n+s.count,0)+' 项暂时保留原日期，请调整目标期限。</p>':'')};
  }
  function watch(form,calculate){
    const show=()=>{
      const result=calculate(),bad=typeof result==='string';
      const area=form.querySelector('#stagePreview');
      area.classList.toggle('blocked',bad);
      area.innerHTML=bad?esc(result):result.html;
      form.querySelector('.primary').disabled=bad;
      return result;
    };
    form.oninput=show;
    form.onsubmit=e=>{
      e.preventDefault();
      if(form.elements.title&&!form.elements.title.value.trim()){
        form.elements.title.focus();toast('请填写目标名称');return;
      }
      const result=show();
      if(typeof result==='string'||!commit(result.cfg,result.tasks))return;
      if(result.rows.length)selected=result.rows[0].day;
      panel.close();render();toast('已保存学习安排');
    };
    show();
  }
  function options(action,day){
    const cfg=config(),settings=action==='settings';
    const special=action==='rest';
    const remove=special&&cfg.breaks.includes(day);
    const title=settings?'学习节奏':special?shortDate(day)+(remove?'恢复学习':'临时休息'):action==='late'?'顺延未完成任务':'重新排期';
    shell(title,(settings?field('limit','每天学习上限（分钟）',cfg.limit,'number')+
      '<div class="field">每周固定休息日<div class="stageDays">'+Array.from(days,(d,i)=>'<label><input type="checkbox" name="off" value="'+i+'" '+(cfg.off.includes(i)?'checked':'')+'><span>'+d+'</span></label>').join('')+'</div></div>'+
      '<label class="stageCheck"><input type="checkbox" name="auto" '+(cfg.auto?'checked':'')+'>跨天自动顺延未完成的阶段任务</label>':'')+
      '<p>'+(action==='late'?'优先填入空余时段，保留原有的后续学习时段。':'重新分配所有阶段的未完成任务，截止日近的目标优先。')+'不会移动手动、固定或已完成的任务。</p>',
      '确认安排');
    const form=panel.querySelector('form');
    watch(form,()=>{
      const draft=structuredClone(cfg),fd=new FormData(form);
      if(settings){
        draft.limit=Number(fd.get('limit'));
        draft.auto=fd.has('auto');
        draft.off=fd.getAll('off').map(Number);
        if(draft.off.length===7)return '每周请至少保留一个学习日。';
        if(!Number.isInteger(draft.limit)||draft.limit<1||draft.limit>1440)return '请设置 1 至 1440 分钟。';
      }
      if(special)draft.breaks=remove?draft.breaks.filter(d=>d!==day):[...draft.breaks,day];
      if(settings&&draft.limit===cfg.limit&&spaceMerge.equal(draft.off,cfg.off)){
        return {cfg:draft,tasks:data.tasks,rows:[],html:'保留当前排期。'+(draft.auto?'跨天后，未完成的阶段任务会自动顺延。':'需要时可手动顺延。')};
      }
      return arrange(draft,structuredClone(data.tasks),action==='late'?'late':'all');
    });
  }
  function action(type,value){
    if(type==='close')return panel.close();
    if(type==='new')return openGoal();
    if(type==='edit')return openGoal(config().goals.find(g=>g.id===value));
    if(type==='jump'){selected=value;render();if(mobileDesk.matches)document.querySelector('.stageGrid .plan').scrollIntoView({block:'start'});return;}
    if(type==='due')return reviewAction('open');
    if(type==='remove'){
      const cfg=structuredClone(config());
      cfg.goals=cfg.goals.filter(g=>g.id!==value);
      const tasks=structuredClone(data.tasks).filter(t=>t.stageId!==value||!flexible(t));
      for(const t of tasks)if(t.stageId===value){delete t.stageId;delete t.step;delete t.fixedDate;}
      shell('结束阶段目标','<p>将移除 '+(data.tasks.length-tasks.length)+' 项未完成的灵活任务。已完成和固定任务会保留在原日期。</p>','确认结束');
      watch(panel.querySelector('form'),()=>({cfg,tasks,rows:[],html:'此操作会同步到已登录的其他设备。'}));return;
    }
    if(type==='report'){
      const w=weekSummary(value);
      const body=[dateSpan(value,w.end)+' · 每周小结',
        '学习 '+w.active+' 天，共 '+labelMinutes(w.minutes)+'，完成 '+w.done+' / '+w.total+' 项任务。',
        w.moved?'有 '+w.moved+' 项顺延到后续周。':'','下周安排',w.tip,'','本周收获',''].join('\n');
      editor('note','',{day:w.end<today()?w.end:today(),body});return;
    }
    if(['rest','reflow','late','settings'].includes(type))options(type,value);
  }
  return {screen,strip,dayInfo,action,meta,trackEdit,rollover,config,reserve};
})();
