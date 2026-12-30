let reportMode='week';
let reasonMode='period';
const subjectColors=['#b98a4a','#4a9d8f','#c25b45','#4a7fb5','#8a6bc0','#6a9b4e','#5fa3c4','#275f5a','#8b9491'];
const statsBtn=(action,text,cls='',value='')=>btn('stats-'+action,text,cls,value);
const percent=(n,total)=>total?Math.round(100*n/total)+'%':'—';
const totalMinutes=tasks=>tasks.reduce((sum,t)=>sum+Number(t.minutes),0);
// Give the leftover percentage points to the largest fractional remainders.
function shares(values){
  const total=values.reduce((a,b)=>a+b,0);
  if(!total)return values.map(()=>'—');
  const whole=values.map(v=>Math.floor(100*v/total));
  const order=values.map((v,i)=>({i,remainder:100*v%total})).sort((a,b)=>b.remainder-a.remainder);
  const extra=100-whole.reduce((a,b)=>a+b,0);
  for(const {i} of order.slice(0,extra))whole[i]++;
  return whole.map(n=>n+'%');
}

// Old records retain only the last self-rating. Seed that one observation before adding new ones.
function practiceHistory(source){
  if(source.practiceDays)return source.practiceDays;
  if(!source.lastReview||!levels[source.lastRating])return {};
  return {[source.lastReview]:[1,2,3].map(r=>Number(r===source.lastRating))};
}
function logPractice(source,rating,day=today()){
  const history=practiceHistory(source);
  const counts=history[day]||[0,0,0];
  counts[rating-1]++;
  history[day]=counts;
  source.practiceDays=history;
  source.lastReview=day;
  source.lastRating=rating;
}
function seedReportExamples(profile){
  const now=today();
  for(let i=7;i<=112;i++){
    if(i%6===0||i%11===2)continue;
    const day=shift(now,-i);
    profile.tasks.push({id:id(),day,subject:'数学',title:'高数基础练习',minutes:45+15*(i%6),done:true});
    const english=i%3===0;
    profile.tasks.push({id:id(),day,subject:english?'英语':'数据结构',title:english?'阅读训练':'数据结构习题',minutes:30+15*((i*7)%9),done:i%5!==0});
  }
  const branches=profile.maps[0].nodes.slice(1);
  [3,2,1].forEach((rating,i)=>{
    const node=branches[i];
    node.level=rating;
    logPractice(node,rating,shift(now,-1));
    node.nextReview=shift(now,[6,2,0][i]);
    const q=profile.study.mistakes[i];
    q.createdAt=dateObj(shift(now,-i)).getTime();
    q.errorReason=['概念不清','语法混淆','概念不清'][i];
  });
  branches[2].links.push(profile.study.mistakes[2].id);
}
function monthStart(day,delta=0){
  const d=dateObj(day);
  d.setDate(1);
  d.setMonth(d.getMonth()+delta);
  return localDate(d);
}
function reportRange(day){
  const monthly=reportMode==='month';
  const start=monthly?monthStart(day):monday(day);
  const end=monthly?shift(monthStart(day,1),-1):shift(start,6);
  const cutoff=end<today()?end:today();
  const unit=monthly?'月':'周';
  const label=monthly?start.slice(0,4)+'年'+Number(start.slice(5,7))+'月':
    start.slice(0,4)+'年'+shortDate(start)+' — '+(end.slice(0,4)!==start.slice(0,4)?end.slice(0,4)+'年':'')+shortDate(end);
  return {start,end,cutoff,unit,label};
}
function reportData(scope=reasonMode){
  const range=reportRange(selected>today()?today():selected);
  const {start,end,cutoff}=range;
  const inPeriod=day=>day>=start&&day<=cutoff;
  const tasks=data.tasks.filter(t=>inPeriod(t.day));
  const done=tasks.filter(t=>t.done);
  const minutes=totalMinutes(done);
  const active=new Set(done.map(t=>t.day)).size;
  // 旧记录里的「408」「专业课」等科目继续统计，避免拆科后历史时长消失。
  const names=[...subjects,...new Set(tasks.map(t=>t.subject).filter(name=>!subjects.includes(name)))];
  const subjectRows=names.map((name,i)=>{
    const items=tasks.filter(t=>t.subject===name);
    const finished=items.filter(t=>t.done);
    return {name,color:subjectColors[i]||'#8b9491',items,minutes:totalMinutes(finished),count:finished.length};
  });
  const percentages=shares(subjectRows.map(s=>s.minutes));
  subjectRows.forEach((s,i)=>s.share=percentages[i]);
  const nodes=data.maps.flatMap(book=>book.nodes.filter(n=>n.parent||n.note||n.cue||n.level||n.lastReview)
    .map(n=>({node:n,book:book.nodes[0].title})));
  const questions=data.study.mistakes.filter(q=>!q.pending);
  const attempts=[];
  function collect(source,kind){
    let practiced=false;
    for(const [day,counts] of Object.entries(practiceHistory(source))){
      if(!inPeriod(day))continue;
      practiced=true;
      attempts.push({day,kind,counts,title:source.title,total:counts.reduce((a,b)=>a+b,0)});
    }
    return practiced;
  }
  for(const {node} of nodes)collect(node,'node');
  const periodQuestions=questions.filter(q=>{
    const practiced=collect(q,'error');
    return practiced||(q.createdAt&&inPeriod(localDate(new Date(q.createdAt))));
  });
  const reasons=new Map();
  const source=scope==='period'?periodQuestions:questions;
  for(const q of source){
    const name=q.errorReason?.trim()||'未标注';
    if(!reasons.has(name))reasons.set(name,[]);
    reasons.get(name).push(q);
  }
  const reasonRows=[...reasons].sort((a,b)=>b[1].length-a[1].length);
  const notes=data.notes.filter(n=>n.day>=start&&n.day<=end).sort((a,b)=>b.day.localeCompare(a.day));
  return {range,tasks,done,minutes,active,subjectRows,attempts,nodes,reasonRows,reasonCount:source.length,notes};
}
function reportControls({range}){
  const {unit,label,start,end}=range;
  return `<div class="statsToolbar">
    <div class="statsSwitch">${statsBtn('period','周复盘',unit==='周'?'on':'','week')}${statsBtn('period','月复盘',unit==='月'?'on':'','month')}</div>
    <div class="statsPaging">${iconBtn('stats-prev','chevron-left','上一'+unit)}<b>${label}</b>
    <button class="icon" data-act="stats-next" aria-label="下一${unit}" ${end>=today()?'disabled':''}>${icons('chevron-right')}</button>
    ${start<=today()&&end>=today()?'':statsBtn('now','本'+unit,'todayBtn')}</div>
    ${statsBtn('draft',icons('notebook-pen',16)+'生成'+unit+'报','outline')}
  </div>`;
}
function reportMetrics(r){
  const {tasks,done,active,minutes,attempts,range}=r;
  const n=attempts.filter(a=>a.kind==='node').reduce((s,a)=>s+a.total,0);
  const q=attempts.filter(a=>a.kind==='error').reduce((s,a)=>s+a.total,0);
  const hours=Math.floor(minutes/60);
  const cards=[
    ['clock-3','学习时长',(hours?hours+'<span>小时</span>':'')+(minutes%60||!hours?minutes%60+'<span>分钟</span>':''),active?'学习日均 '+timeText(Math.round(minutes/active)):'暂无已完成任务','tasks'],
    ['list-checks','计划完成率',percent(done.length,tasks.length),'完成 '+done.length+' / '+tasks.length+' 项 · 截至'+shortDate(range.cutoff),'unfinished'],
    ['calendar-days','学习天数',active+'<span>天</span>','统计区间共 '+(dayDistance(range.start,range.cutoff)+1)+' 天','days'],
    ['brain','自测与重做',n+q+'<span>次</span>','知识点 '+n+' 次 · 错题 '+q+' 次','practice']
  ];
  return '<div class="metricGrid">'+cards.map(([icon,name,val,caption,action])=>statsBtn(action,`<div class="metricLabel"><i>${icons(icon,18)}</i>${name}</div><strong>${val}</strong><small>${caption}</small>`,'metricBox')).join('')+'</div>';
}
function heatmap({range}){
  const totals=new Map();
  for(const t of data.tasks){
    if(t.done)totals.set(t.day,(totals.get(t.day)||0)+Number(t.minutes));
  }
  const last=monday(range.cutoff);
  const first=shift(last,-105);
  let cells='',labels='';
  for(let week=0;week<16;week++){
    const start=shift(first,week*7);
    const month=start.slice(5,7);
    const showMonth=week===0?shift(start,7).slice(5,7)===month:month!==shift(start,-7).slice(5,7);
    labels+='<span>'+(showMonth?Number(month)+'月':'')+'</span>';
    for(let i=0;i<7;i++){
      const day=shift(start,i);
      const mins=totals.get(day)||0;
      const shade=mins>=240?4:mins>=120?3:mins>=60?2:mins?1:0;
      const tip=day+' · '+timeText(mins);
      cells+=day>range.cutoff?'<span class="heatFuture"></span>':btn('stats-date','', 'heatCell shade'+shade+(day===today()?' heatToday':''),day,tip);
    }
  }
  return `<section class="card heatCard"><div class="row"><h2>学习热力图</h2><small>截至${shortDate(range.cutoff)} · 近 16 周</small></div>
    <div class="heatGrid"><div class="heatMonths">${labels}</div><div class="heatDays">${[...days].map((d,i)=>'<span>'+(i%2?'':'周'+d)+'</span>').join('')}</div>
    <div class="heatCells">${cells}</div></div>
    <div class="heatScale"><small id="heatTip">选择日期查看当天任务</small><div>少 ${[0,1,2,3,4].map((i)=>'<i class="shade'+i+'" title="'+['0 分钟','不足 1 小时','1 至 2 小时','2 至 4 小时','4 小时及以上'][i]+'"></i>').join('')} 多</div></div>
    </section>`;
}
function subjectChart({subjectRows,minutes}){
  let offset=0;
  const segments=subjectRows.filter(s=>s.minutes).map(s=>{
    const start=offset;
    offset+=100*s.minutes/minutes;
    return s.color+' '+start+'% '+offset+'%';
  });
  return `<section class="card subjectCard"><div class="row"><h2>科目投入</h2><small>按学习时长</small></div>
    <div class="subjectBody"><div class="subjectPie" style="background:${segments.length?'conic-gradient('+segments.join(',')+')':'#edf0ed'}">
      <div><strong>${minutes?(minutes/60).toFixed(1):0}</strong><small>小时</small></div></div>
      <div class="subjectKey">${subjectRows.map(s=>statsBtn('subject',`<i style="background:${s.color}"></i>${s.name}<small>${s.minutes?timeText(s.minutes):'0 分钟'}</small><b>${s.share}</b>`,'subjectRow',s.name)).join('')}</div>
    </div></section>`;
}
function masteryChart({nodes}){
  const groups=levels.map((_,i)=>nodes.filter(t=>t.node.level===i));
  const order=[3,2,1,0];
  const pending=new Map(data.study.mistakes.filter(q=>!q.pending).map(q=>[q.id,q]));
  const weak=nodes.map(({node,book})=>{
    const missed=node.links.filter(key=>{
      const q=pending.get(key);
      return q?.lastRating<=2&&q.lastReview>(node.lastReview||'');
    }).length;
    return {node,book,missed};
  }).filter(w=>w.missed||[1,2].includes(w.node.level)).sort((a,b)=>b.missed-a.missed||a.node.level-b.node.level);
  return `<section class="card masteryCard"><div class="row"><h2>知识点掌握率</h2><small>当前 · 全部导图</small></div>
    <div class="masteryNumbers"><strong>${percent(groups[3].length,nodes.length)}</strong><small>已掌握 ${groups[3].length} / ${nodes.length} 个节点</small></div>
    <div class="masteryBand">${order.map(i=>'<i class="level'+i+'" style="flex:'+groups[i].length+'"></i>').join('')}</div>
    <div class="masteryKey">${order.map(i=>statsBtn('level','<i class="dot level'+i+'"></i>'+levels[i]+' '+groups[i].length,'',i)).join('')}</div>
    <div class="weakTitle"><b>优先巩固</b>${btn('review-open','今日复习'+icons('chevron-right',14))}</div>
    <div class="weakList">${weak.map(({node,book,missed})=>statsBtn('node','<span>'+esc(node.title)+'<small>'+esc(book)+'</small></span><small>'+(missed?missed+' 道关联错题仍有困难':levels[node.level])+'</small>'+icons('chevron-right',15),'weakRow',node.id)).join('')||'<small>标记为「不会」「模糊」或关联题重做有困难的节点会显示在这里。</small>'}</div></section>`;
}
function causesChart(r){
  const current=reasonMode==='period';
  const percentages=shares(r.reasonRows.map(([,items])=>items.length));
  const rows=r.reasonRows.map(([cause,items],i)=>statsBtn('cause',`<span>${esc(cause)}</span><i><b style="width:${percentages[i]}"></b></i><small>${items.length} 题</small><strong>${percentages[i]}</strong>`,'causeLine',i)).join('');
  return `<section class="card causeCard"><div class="row"><h2>错因分布</h2><div class="statsSwitch">${statsBtn('reason','本期',current?'on':'','period')}${statsBtn('reason','全部',current?'':'on','all')}</div></div>
    <small>${current?'本期收集或重做的已整理错题，去重后':'已整理的错题共'} ${r.reasonCount} 题</small>
    <div class="causeList">${rows||'<p class="empty">暂无记录。可切换到全部，查看旧错题。</p>'}</div>
    ${btn('study-errors',icons('notebook-tabs',16)+'打开错题本','addLine')}</section>`;
}
function summary(){
  const r=reportData();
  return `<div class="reportPage">${reportControls(r)}${reportMetrics(r)}
    <div class="reportPair">${heatmap(r)}${subjectChart(r)}</div>
    <div class="reportPair">${masteryChart(r)}${causesChart(r)}</div>
    <section class="card reportNotes"><div class="row"><h2>本${r.range.unit}记录 <em>${r.notes.length}</em></h2>${btn('note',icons('plus',16)+'写复盘','outline')}</div>
    ${r.notes.map(n=>`<article><small>${n.day}</small><p>${esc(n.body)}</p><div class="actions">${btn('follow','排进计划','outline',n.id)}${iconBtn('note','pencil','编辑记录',n.id)}</div></article>`).join('')||'<p class="empty">这段时间还没有复盘记录。</p>'}</section>
  </div>`;
}
function reportDetail(title,body){
  modal.innerHTML='<div class="reportDetail"><div class="row"><h2>'+esc(title)+'</h2>'+iconBtn('close','x','关闭')+'</div>'+body+'</div>';
  if(!modal.open)modal.showModal();
  modal.scrollTop=0;
}
function taskRows(items){
  return items.slice().sort((a,b)=>b.day.localeCompare(a.day)).map(t=>statsBtn('task',
    '<span>'+esc(t.title)+'<small>'+t.day+' · '+esc(t.subject)+' · '+(t.done?'实际':'预计')+t.minutes+' 分钟</small></span>'+
    '<small>'+(t.done?'已完成':'待完成')+'</small>'+icons('chevron-right',16),'weakRow',t.id)).join('')||'<p class="empty">暂无任务。</p>';
}
function dailyReport(day){
  const tasks=tasksOn(day);
  const done=tasks.filter(t=>t.done);
  reportDetail(day+' · 星期'+days[weekday(day)],'<p>学习 '+timeText(totalMinutes(done))+'，已完成 '+done.length+' / '+tasks.length+' 项。</p>'+
    taskRows(tasks)+statsBtn('openDay','查看当天计划'+icons('arrow-right',16),'addLine',day));
}
function practiceDetails(attempts){
  const rows=['node','error'].map(kind=>{
    const list=attempts.filter(a=>a.kind===kind);
    const counts=[0,1,2].map(i=>list.reduce((sum,a)=>sum+a.counts[i],0));
    return '<article><b>'+(kind==='node'?'导图自测':'错题重做')+'</b><p>不会 '+counts[0]+' 次　模糊 '+counts[1]+' 次　'+(kind==='node'?'掌握':'会')+' '+counts[2]+' 次</p></article>';
  });
  reportDetail('自测与重做',rows.join('')+'<small>按每次自评计数。旧版只保存了每项最近一次自评。手动标记掌握状态不计次数。</small>');
}
function reportDraft(){
  const {range,done,tasks,minutes,active,subjectRows,attempts,reasonRows}=reportData('period');
  const main=subjectRows.filter(s=>s.minutes).sort((a,b)=>b.minutes-a.minutes);
  const incomplete=tasks.filter(t=>!t.done);
  const difficulty=attempts.reduce((total,a)=>total+a.counts[0]+a.counts[1],0);
  const labeled=reasonRows.filter(([cause])=>cause!=='未标注');
  const weakTopics=[...new Set(attempts.filter(a=>a.kind==='node'&&(a.counts[0]||a.counts[1])).map(a=>a.title))];
  const lines=[range.label+' · 学习'+range.unit+'报'];
  if(tasks.length)lines.push('共学习 '+active+' 天，累计 '+timeText(minutes)+'。完成 '+done.length+' / '+tasks.length+' 项计划，完成率 '+percent(done.length,tasks.length)+'。');
  if(main.length)lines.push('各科学习时长分别为'+main.map(s=>s.name+' '+timeText(s.minutes).trim()+'（'+s.share+'）').join('、')+'。');
  if(attempts.length)lines.push('本期自测和重做共 '+attempts.reduce((s,a)=>s+a.total,0)+' 次，其中 '+difficulty+' 次自评为不会或模糊。');
  if(weakTopics.length)lines.push('本期自测中曾感到困难的知识点包括'+weakTopics.slice(0,3).map(t=>'「'+t.slice(0,50)+'」').join('、')+'。');
  if(labeled.length)lines.push('本期记录的错因包括'+labeled.slice(0,3).map(([name,items])=>'「'+name.slice(0,60)+'」'+items.length+' 题').join('、')+'。');
  if(incomplete.length)lines.push('待跟进的任务有 '+incomplete.slice(0,3).map(t=>'「'+t.title.slice(0,60)+'」').join('、')+(incomplete.length>3?'等 '+incomplete.length+' 项':'')+'。');
  lines.push('','本期收获','', '下'+range.unit+'安排');
  editor('note','',{day:range.cutoff,body:lines.join('\n')});
  modal.querySelector('textarea').rows=12;
}
function statsAction(action,val){
  if(action==='period')reportMode=val;
  if(action==='reason')reasonMode=val;
  if(action==='prev'||action==='next'){
    const delta=action==='prev'?-1:1;
    const day=reportMode==='month'?monthStart(selected,delta):shift(selected,delta*7);
    selected=day>today()?today():day;
  }
  if(action==='now')selected=today();
  if(action==='date')return dailyReport(val);
  if(action==='node'){modal.close();return openMap(val);}
  if(action==='question'){modal.close();return startRound('errors',val);}
  if(action==='openDay'){modal.close();return act('bar',val);}
  if(action==='task'){modal.close();return editor('task',val);}
  if(action==='draft')return reportDraft();
  const r=reportData();
  if(action==='tasks')return reportDetail('已完成 · '+timeText(r.minutes),taskRows(r.done));
  if(action==='unfinished')return reportDetail('待完成的计划',taskRows(r.tasks.filter(t=>!t.done)));
  if(action==='practice')return practiceDetails(r.attempts);
  if(action==='days'){
    const dates=[...new Set(r.done.map(t=>t.day))].sort().reverse();
    return reportDetail('学习天数 · '+dates.length+' 天',dates.map(day=>statsBtn('date','<span>'+day+'</span>'+timeText(minutesOn(day))+icons('chevron-right',15),'weakRow',day)).join('')||'<p class="empty">暂无已完成的任务。</p>');
  }
  if(action==='subject'){
    const s=r.subjectRows.find(s=>s.name===val);
    return reportDetail(val+' · '+timeText(s.minutes),'<p>完成 '+s.count+' / '+s.items.length+' 项计划。</p>'+taskRows(s.items));
  }
  if(action==='level'){
    const group=r.nodes.filter(({node})=>node.level===Number(val));
    const rows=group.map(({node,book})=>statsBtn('node','<span>'+esc(node.title)+'<small>'+esc(book)+'</small></span>'+icons('chevron-right',15),'weakRow',node.id)).join('');
    return reportDetail(levels[val]+' · '+group.length+' 个节点',rows||'<p class="empty">暂无此状态的节点。</p>');
  }
  if(action==='cause'){
    const [name,qs]=r.reasonRows[Number(val)];
    reportDetail(name+' · '+qs.length+' 题',qs.map(q=>statsBtn('question','<span>'+esc(q.question||'图片题')+'<small>'+esc([q.subject,...q.knowledgePoints].join(' · '))+'</small></span>重做'+icons('chevron-right',15),'weakRow',q.id)).join(''));
    return;
  }
  render();
}
function heatHint(event){
  const cell=event.target.closest('.heatCell');
  const tip=$('#heatTip');
  if(!cell||!tip)return;
  tip.textContent=['focusout','pointerout'].includes(event.type)?'选择日期查看当天任务':cell.title;
}
for(const type of ['pointerover','pointerout','focusin','focusout'])document.querySelector('#app').addEventListener(type,heatHint);

