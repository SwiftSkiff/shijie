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
    q.createdAt=dateObj(shift(now,-30-i)).getTime();
    q.errorReason=['概念不清','语法混淆','概念不清'][i];
  });
  for(const task of profile.tasks)if(task.done)task.plannedMinutes=task.minutes+(task.minutes>60?-10:5);
  const samples=profile.study.mistakes;
  for(let i=25;i>=1;i--){
    const q=samples[i%3];
    logPractice(q,i%4===0?1:i%5===0?2:3,shift(now,-i));
  }
  logPractice(samples[2],1,now);
  samples[2].nextReviewAt=dateObj(shift(now,1)).getTime();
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
  const nodes=data.maps.flatMap(book=>{
    const root=book.nodes[0],byId=new Map(book.nodes.map(n=>[n.id,n]));
    return book.nodes.filter(n=>n.parent||n.note||n.cue||n.level||n.lastReview).map(node=>{
      let branch=node;
      while(branch.parent&&byId.get(branch.parent)?.parent)branch=byId.get(branch.parent);
      const subject=subjectOf(branch.title)||subjectOf(root.title)||reviewSubject(branch.title);
      return {node,subject,book:root.title};
    });
  });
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
      <div class="subjectKey">${subjectRows.map(s=>statsBtn('subject',`<i style="background:${s.color}"></i>${esc(s.name)}<small>${s.minutes?timeText(s.minutes):'0 分钟'}</small><b>${s.share}</b>`,'subjectRow',s.name)).join('')}</div>
    </div></section>`;
}
function masteryChart({nodes},d){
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
    ${subjectMastery(d)}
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
  const r=reportData(),d=diagnose(r);
  return `<div class="reportPage">${reportControls(r)}${reportMetrics(r)}${diagnosisPanel(r,d)}
    <div class="reportPair">${heatmap(r)}${subjectChart(r)}</div>
    <div class="reportPair">${masteryChart(r,d)}${causesChart(r)}</div>
    <section class="card reportNotes"><div class="row"><h2>本${r.range.unit}记录 <em>${r.notes.length}</em></h2>${btn('note',icons('plus',16)+'写复盘','outline')}</div>
    ${r.notes.map(n=>`<article><small>${n.day}</small><p>${esc(n.body)}</p>${mapBacklinks('note',n.id)}<div class="actions">${btn('follow','排进计划','outline',n.id)}${iconBtn('note','pencil','编辑记录',n.id)}</div></article>`).join('')||'<p class="empty">这段时间还没有复盘记录。</p>'}</section>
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
  const r=reportData('period');
  const {range,done,tasks,minutes,active,subjectRows,attempts,reasonRows}=r;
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
  lines.push(...diagnosticDraft(r),'','本期收获','', '下'+range.unit+'安排');
  editor('note','',{day:range.cutoff,body:lines.join('\n')});
  modal.querySelector('textarea').rows=12;
}
function statsAction(action,val){
  if(action==='trend'){trendField=val;render();return;}
  if(['interval','mastery','topic','repeat','suggest'].includes(action))return diagnosisAction(action,val,reportData());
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


// Four comparable periods. For an unfinished period, compare only the same
// number of elapsed days (or all days of a shorter calendar month).
function comparisonPeriods(range){
  const monthly=range.unit==='月',elapsed=dayDistance(range.start,range.cutoff);
  return [-3,-2,-1,0].map(offset=>{
    const start=monthly?monthStart(range.start,offset):shift(range.start,offset*7);
    const end=monthly?shift(monthStart(start,1),-1):shift(start,6);
    const until=shift(start,elapsed);
    const cutoff=range.cutoff===range.end||until>end?end:until;
    return {start,cutoff,planned:0,done:0,minutes:0,measured:0,onTime:0,attempts:0,confident:0};
  });
}
function diagnose(r){
  const periods=comparisonPeriods(r.range);
  const within=(p,day)=>day>=p.start&&day<=p.cutoff;
  const last=periods.at(-1);
  const repeats=[],questions=[],topics=new Map(),bySubject=new Map();
  for(const t of data.tasks){
    const p=periods.find(v=>within(v,t.day));
    if(!p)continue;
    p.planned++;
    if(!t.done)continue;
    p.done++;p.minutes+=t.minutes;
    if(t.plannedMinutes){
      p.measured++;
      if(t.minutes<=t.plannedMinutes)p.onTime++;
    }
  }
  const topicLinks=new Map();
  function tally(source,kind,subject,title,labels){
    let correct=0,mist=0,vague=0,earliest='',repeat=false;
    for(const [day,counts] of Object.entries(practiceHistory(source)).sort(([a],[b])=>a.localeCompare(b))){
      if(day>last.cutoff)continue;
      const p=periods.find(v=>within(v,day));
      if(p){
        p.attempts+=counts[0]+counts[1]+counts[2];p.confident+=counts[2];
        if(p===last){
          mist+=counts[0];vague+=counts[1];correct+=counts[2];
          if(counts[0]&&earliest)repeat=true;
        }
      }
      if(counts[0]&&!earliest)earliest=day;
    }
    if(!mist&&!vague&&!correct)return;
    const item={kind,id:source.id,subject,title,correct,mist,vague,repeat,earliest};
    if(kind==='error'){
      questions.push(item);
      if(repeat)repeats.push(item);
    }
    for(const label of new Set(labels)){
      const key=JSON.stringify([subject,label]);
      if(!topics.has(key))topics.set(key,{label,subject,items:[],mist:0,vague:0,correct:0});
      const topic=topics.get(key);
      topic.items.push(item);topic.mist+=mist;topic.vague+=vague;topic.correct+=correct;
    }
  }
  for(const {node,subject} of r.nodes){
    if(!bySubject.has(subject))bySubject.set(subject,{subject,items:[],mastered:0});
    const group=bySubject.get(subject);
    group.items.push(node);
    if(node.level===3)group.mastered++;
    for(const key of node.links){
      if(!topicLinks.has(key))topicLinks.set(key,[]);
      topicLinks.get(key).push(node.title);
    }
    tally(node,'node',subject,node.title,[node.title]);
  }
  for(const q of data.study.mistakes){
    if(q.pending)continue;
    const names=q.knowledgePoints.map(v=>v.trim()).filter(Boolean);
    const title=q.question||names[0]||'图片错题';
    const labels=names.length?names:topicLinks.get(q.id)||[title.slice(0,45)];
    tally(q,'error',q.subject||'未分类',title,labels);
  }
  const priority=(a,b)=>b.mist-a.mist||b.vague-a.vague||a.correct-b.correct;
  const weak=[...topics.values()].filter(t=>t.mist+t.vague).sort(priority);
  weak.forEach(t=>t.items.sort(priority));
  const moved=data.tasks.filter(t=>within(last,t.missedDay)&&t.day>last.cutoff);
  const notes=[];
  if(weak.length){
    const top=weak[0];
    const time=r.subjectRows.find(s=>s.name===top.subject)?.minutes||0;
    const context=time?'本期'+top.subject+'登记了 '+timeText(time).trim()+'。':'';
    notes.push(context+'优先巩固「'+top.label.slice(0,48)+'」，先闭卷回忆，再对照解析。');
  }
  if(repeats.length)notes.push('有 '+repeats.length+' 道题在不同日期重复评为不会，建议隔天再做一次。');
  const pending=r.tasks.filter(t=>!t.done);
  if(pending.length||moved.length){
    const follow=pending[0]||moved[0];
    const counts=[pending.length?pending.length+' 项未完成':'',moved.length?moved.length+' 项已顺延':''].filter(Boolean);
    notes.push('本期有 '+counts.join('，')+'。先跟进「'+follow.title.slice(0,40)+'」。');
  }
  if(last.measured>last.onTime)notes.push((last.measured-last.onTime)+' 项任务超过预计用时，下次可拆小任务或多留时间。');
  if(!last.attempts)notes.push('本期还没有自评记录。完成一次导图自测或错题重做，开始记录掌握情况。');
  if(!notes.length)notes.push('本期自评均为会或掌握，下周可以抽取旧题做一次闭卷复测。');
  return {periods,last,weak,questions,repeats,bySubject:[...bySubject.values()],moved,notes};
}
const trendFields={
  recall:['自评掌握率','confident','attempts','导图自测和错题重做中，评为「掌握」或「会」的次数占比。'],
  pace:['用时达标率','onTime','measured','已登记预计用时的完成任务中，实际用时不超过预计的占比。旧记录缺少预计值时不参与。'],
  plan:['计划完成率','done','planned','按任务当前日期统计已完成项占比，未到日期的任务不计入。']
};
let trendField='recall';
function trendSummary(d,field){
  const [name,key,total]=trendFields[field];
  const current=d.last,prior=d.periods.at(-2);
  const rate=t=>Math.round(100*t[key]/t[total]);
  const change=rate(current)-rate(prior);
  const delta=!current[total]?'暂无样本':!prior[total]?'上期无可比记录':!change?'与上期持平':'比上期'+(change>0?'高 ':'低 ')+Math.abs(change)+' 个百分点';
  return {name,key,total,delta,value:percent(current[key],current[total])};
}
function trendPanel(d){
  const {name,key,total,delta,value}=trendSummary(d,trendField);
  const switches=Object.entries(trendFields).map(([k,[title]])=>statsBtn('trend',title,trendField===k?'on':'',k)).join('');
  const bars=d.periods.map((p,i)=>{
    const rate=percent(p[key],p[total]);
    const date=Number(p.start.slice(5,7))+'/'+Number(p.start.slice(-2));
    return statsBtn('interval','<b>'+rate+'</b><span><i style="height:'+(p[total]?rate:'0%')+'"></i></span><small>'+date+' 起</small>','periodBar',i);
  }).join('');
  return '<section class="card efficiency"><div class="row"><h2>学习效率趋势</h2><small>近四期</small></div>'+
    '<div class="statsSwitch">'+switches+'</div><div class="trendBody"><div><small>'+name+'</small><strong>'+value+'</strong><small>'+delta+'</small><small>本期 '+d.last[key]+' / '+d.last[total]+'</small></div>'+
    '<div class="periodBars">'+bars+'</div></div><small>'+trendFields[trendField][3]+' 点柱形看区间明细。</small></section>';
}
function diagnosisPanel(r,d){
  const repeated=percent(d.repeats.length,d.questions.length);
  const rows=d.weak.map((w,i)=>statsBtn('topic',
    '<i>'+(i+1)+'</i><span>'+esc(w.label)+'<small>'+esc(w.subject===w.label?(w.items[0].kind==='node'?'导图自测':'错题重做'):w.subject)+'</small></span><small>不会 '+w.mist+' · 模糊 '+w.vague+'</small>'+icons('chevron-right',14),'weakRow',i)).join('');
  return '<div class="reportPair diagnosticPair">'+trendPanel(d)+
    '<section class="card topicRanking"><div class="row"><h2>薄弱知识点</h2><small>本'+r.range.unit+' · 按自评次数</small></div>'+
    statsBtn('repeat','<span>重复出错率 <b>'+repeated+'</b></span><small>'+d.repeats.length+' / '+d.questions.length+' 题</small>'+icons('chevron-right',14),'repeatLink')+
    '<div class="weakList">'+(rows||'<p class="empty">'+(d.last.attempts?'本期自评没有不会或模糊的记录。':'完成错题重做或导图自测后，这里会列出优先练习的知识点。')+'</p>')+'</div></section></div>'+
    '<section class="card coaching"><div class="row"><h2>'+icons('flag',18)+'下周建议</h2>'+
    (d.weak.length?statsBtn('suggest','预览下周计划'+icons('chevron-right',14),'outline'):btn('review-open','今日复习','outline'))+
    '</div><ul>'+d.notes.map(line=>'<li>'+esc(line)+'</li>').join('')+'</ul></section>';
}
function practiceRows(items){
  return items.map(item=>statsBtn(item.kind==='node'?'node':'question','<span>'+esc(item.title)+
    '<small>'+esc(item.subject)+' · 不会 '+item.mist+' · 模糊 '+item.vague+' · 会 '+item.correct+'</small></span>'+
    '<small>'+(item.kind==='node'?'导图':'重做')+'</small>'+icons('chevron-right',15),'weakRow',item.id)).join('');
}
function subjectMastery(d){
  return '<div class="topicSubjects">'+d.bySubject.map(({subject,items,mastered},i)=>statsBtn('mastery',
    '<span>'+esc(subject)+'</span><i><b style="width:'+percent(mastered,items.length)+'"></b></i><small>'+mastered+' / '+items.length+'</small><b>'+percent(mastered,items.length)+'</b>','',i)).join('')+'</div>';
}
function nextWeekPractice(d){
  const cfg=planner.config(),reserved=planner.reserve();
  const start=shift(monday(today()),7),days=Array.from({length:7},(_,i)=>shift(start,i)).filter(day=>!stageSchedule.rest(cfg,day));
  const free=days.map(day=>({day,minutes:cfg.limit-totalMinutes(tasksOn(day))-(reserved[day]||0)}));
  const existing=new Set(data.tasks.filter(t=>t.day>=today()&&!t.done).map(t=>t.resource));
  const proposed=[];
  for(const topic of d.weak){
    if(proposed.length>=3)break;
    const item=topic.items.find(i=>(i.mist||i.vague)&&!existing.has('drill:'+i.kind+':'+i.id)&&!existing.has(reviewId(i.kind,i.id)));
    if(!item)continue;
    const minutes=item.kind==='node'?10:15;
    const slot=free.find(s=>s.minutes>=minutes);
    if(!slot)continue;
    const resource='drill:'+item.kind+':'+item.id;
    existing.add(resource);
    proposed.push({resource,day:slot.day,title:(item.kind==='node'?'回忆 · ':'重做 · ')+item.title.slice(0,100),minutes,subject:item.subject,done:false});
    free.splice(free.indexOf(slot),1);
  }
  return proposed;
}
function previewNextWeek(d){
  const items=nextWeekPractice(d);
  if(!items.length)return reportDetail('下周计划','<p>优先练习的内容已有安排，或下周没有足够的空闲时段。请在学习计划中核对休息日和每日上限。</p>');
  const start=shift(monday(today()),7);
  dialog('下周巩固计划','<p>'+shortDate(start)+' 至 '+shortDate(shift(start,6))+'，每天最多新增一项，避开休息日并预留到期复习时间。按选中内容添加，不移动已有任务。</p>'+
    items.map((t,i)=>'<label class="suggestRow"><input type="checkbox" name="suggestion" value="'+i+'" checked><span>'+esc(t.title)+
      '<small>'+shortDate(t.day)+' 周'+days[weekday(t.day)]+' · '+esc(t.subject)+' · '+t.minutes+' 分钟</small></span></label>').join('')+
    '<small role="status" id="suggestHint"></small>',(_,fd)=>{
      const picks=fd.getAll('suggestion').map(i=>items[Number(i)]);
      if(!picks.length){$('#suggestHint').textContent='请至少选择一项。';return false;}
      if(localStorage.getItem(key)!==persisted){$('#suggestHint').textContent='另一窗口有更新，请刷新后重试。';return false;}
      const previous=data.tasks;
      data.tasks=[...previous,...picks.map(t=>({...t,id:id()}))];
      if(!save()){data.tasks=previous;$('#suggestHint').textContent='保存失败，请检查本机存储空间。';return false;}
      selected=picks[0].day;page=1;window.scrollTo(0,0);return 'persisted';
    },'加入学习计划');
}
function diagnosisAction(action,val,r){
  const d=diagnose(r);
  if(action==='suggest')return previewNextWeek(d);
  if(action==='repeat'){
    const rows=practiceRows(d.repeats);
    return reportDetail('重复出错率 · '+percent(d.repeats.length,d.questions.length),
      '<p>本期重做的 '+d.questions.length+' 道错题中，有 '+d.repeats.length+' 道在本期自评「不会」，且在更早的日期也曾评为「不会」。同一天多次重做不算重复出错。只有最后一次记录的旧题可能低估这一比例。</p>'+
      (rows||'<small>尚无符合条件的错题。</small>'));
  }
  if(action==='topic'){
    const topic=d.weak[Number(val)];
    return reportDetail(topic.label,'<p>按本期「不会」次数排序，次数相同优先考虑「模糊」更多的知识点。一道题可以关联多个知识点。</p>'+practiceRows(topic.items));
  }
  if(action==='mastery'){
    const group=d.bySubject[Number(val)];
    return reportDetail(group.subject+' · 当前掌握情况',group.items.map(n=>statsBtn('node','<span>'+esc(n.title)+'</span><small>'+levels[n.level]+'</small>'+icons('chevron-right',14),'weakRow',n.id)).join(''));
  }
  const p=d.periods[Number(val)];
  const known=data.tasks.filter(t=>t.day>=p.start&&t.day<=p.cutoff&&t.done&&t.plannedMinutes);
  return reportDetail(p.start+' 至 '+p.cutoff,
    '<p>学习 '+timeText(p.minutes)+'，完成 '+p.done+' / '+p.planned+' 项。自评掌握 '+p.confident+' / '+p.attempts+' 次。用时达标 '+p.onTime+' / '+p.measured+' 项。</p>'+
    '<small>当期未结束时，对比之前各期相同天数，较短的月份取到月末。未登记预计用时的历史任务不计入用时达标率。</small>'+
    known.map(t=>statsBtn('task','<span>'+esc(t.title)+'<small>预计 '+t.plannedMinutes+' 分钟 · 实际 '+t.minutes+' 分钟</small></span>'+icons('chevron-right',15),'weakRow',t.id)).join(''));
}
function diagnosticDraft(r){
  const d=diagnose(r);
  const lines=['','学习诊断'];
  for(const key of ['recall','pace','plan']){
    const t=trendSummary(d,key);
    if(d.last[t.total])lines.push(t.name+' '+t.value+'（'+t.delta+'）。');
  }
  if(d.questions.length)lines.push('重复出错率 '+percent(d.repeats.length,d.questions.length)+'，共 '+d.repeats.length+' / '+d.questions.length+' 题。');
  if(d.weak.length)lines.push('建议重点复习'+d.weak.slice(0,3).map(w=>w.label.slice(0,40)).join('、')+'。');
  lines.push('','下周建议',...d.notes);
  return lines;
}
