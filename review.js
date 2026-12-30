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
      const weak=node.links.some(k=>{
        const q=questions.get(k);
        return q?.lastRating<=2&&q.lastReview>(node.lastReview||'');
      });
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
    if(!editing)render();
    if(reviewPanel.open)renderReview();
  }
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshReviewDay();});
setInterval(refreshReviewDay,60000);
