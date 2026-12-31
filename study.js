const studyPanel=document.querySelector('#study');
const toolsList=['errors','words','library','map'];
const books={'考研':2,'六级':1,'常用':4,'全部':7,'自定义':0};
let activeTool,queue,course,keyword='',bookFilter,errorView='all';
function prepareStudy(profile,sample){
  if(profile.study){profile.study.customWords||={};return;}
  const mistakes=sample?[
    ['数学','求极限：当 x 趋向 0 时，(1 − cos x) / x² 的值。','1/2','1 − cos x 与 x²/2 等价，不能直接代入。','极限'],
    ['英语','If I ____ you, I would take the offer.','were','与现在事实相反的虚拟语气。','虚拟语气'],
    ['操作系统','死锁产生的四个必要条件是什么？','互斥、占有并等待、不可抢占、循环等待。','破坏其中一个条件即可预防死锁。','死锁']
  ].map(([subject,question,correctAnswer,explanation,topic])=>({id:id(),subject,question,correctAnswer,explanation,knowledgePoints:[topic],difficulty:'中等',nextReviewAt:Date.now(),streak:0})):[];
  profile.study={mistakes,progress:{},book:'考研',finished:[],last:'',annotations:{},customWords:{}};
}
const studyBtn=(action,text,cls='',value='')=>btn('study-'+action,text,cls,value);
function studyNav(){
  return '<small>学习工具</small>'+toolsList.map(k=>studyBtn(k,icons(modules[k][1],19)+modules[k][0])).join('')+iconBtn('study-errors','layers','学习工具','','compactTools');
}
function dueErrors(){
  const until=dateObj(shift(today(),1)).setHours(0,0,0,0);
  return data.study.mistakes.filter(q=>!q.pending&&q.nextReviewAt<until&&!(q.deferUntil>today())).sort((a,b)=>a.nextReviewAt-b.nextReviewAt);
}
function bookWords(book,query=''){
  const bit=books[book];
  const custom=Object.keys(data.study.customWords);
  let words=bit?Object.keys(dictionary).filter(w=>dictionary[w][1]&bit):custom;
  if(book==='全部')words=words.concat(custom.filter(w=>!Object.hasOwn(dictionary,w)));
  return query?words.filter(w=>w.includes(query)||meaning(w).toLowerCase().includes(query)):words;
}
function meaning(w){
  const {customWords,book}=data.study;
  if(Object.hasOwn(customWords,w)&&(book==='自定义'||!Object.hasOwn(dictionary,w)))return customWords[w];
  return dictionary[w][0];
}
function wordStats(){
  const {book,progress}=data.study;
  const words=bookWords(book);
  const learned=words.filter(w=>Object.hasOwn(progress,w));
  const due=learned.filter(w=>progress[w].nextReview<=today());
  return {words,learned,due};
}
function studyTile(kind){
  const {mistakes,book,finished,last}=data.study;
  let action=kind,label,meta;
  if(kind==='map'){
    const nodes=mapBook().nodes;
    meta='共 '+nodes.length+' 个节点 · 已掌握 '+nodes.filter(n=>n.level===3).length+' 个';
    label='打开导图';
  }else if(kind==='errors'){
    const count=dueErrors().length;
    const pending=mistakes.filter(q=>q.pending).length;
    return `<section class="card toolCard errors">${toolHeading(kind)}
      <div class="toolMeta">待重做 <b>${count}</b> 题 · 待整理 <b>${pending}</b> 题</div>
      <div class="captureLinks">${studyBtn('capture',icons('camera',16)+'快速收集','start')}
      ${pending?studyBtn('inbox','收件箱','start'):count?studyBtn('redo','开始重做','start'):studyBtn('new','文字录入','start')}</div></section>`;
  }else if(kind==='words'){
    const {learned,due}=wordStats();
    meta=book+'词汇 · 已学 <b>'+learned.length+'</b> 词';
    label=due.length?'复习 '+due.length+' 词':'开始学习';
    if(book==='自定义'&&!Object.keys(data.study.customWords).length){label='导入词表';action='importWords';}
    action='train';
  }else{
    const chapter=chapters.find(c=>c.key===last);
    meta=chapter?esc(chapter.title):'4 门课程 · 已读 <b>'+finished.length+'</b> / '+chapters.length+' 章';
    label=chapter?'继续阅读':'浏览目录';
    action=chapter?'read':'library';
  }
  return `<section class="card toolCard ${kind}">${toolHeading(kind)}
  <div class="toolMeta">${meta}</div><div class="toolLinks">${studyBtn(action,label+icons('arrow-right',15),'start',last)}
    ${kind==='library'?studyBtn('map',icons('workflow',16)+'思维导图','start'):''}</div></section>`;
}
function panel(kind,content,reader=false){
  activeTool=kind;
  const tabs=toolsList.map(k=>studyBtn(k,icons(modules[k][1],17)+modules[k][0],k===kind?'chosen':'')).join('');
  studyPanel.className=reader?'reader':'';
  studyPanel.innerHTML=`<div class="panelTop"><div>${tabs}</div>${iconBtn('study-close','x','关闭学习工具')}</div><div class="pane">${content}</div>`;
  if(!studyPanel.open)studyPanel.showModal();
  studyPanel.scrollTop=0;
}
function studyHome(kind){
  if(kind==='map')return openMap();
  keyword='';errorView='all';
  bookFilter=data.study.book;
  course=chapters.find(c=>c.key===data.study.last)?.course||'co';
  if(kind==='errors')errorsHome();
  if(kind==='words')wordsHome();
  if(kind==='library')libraryHome();
}
function searchBox(placeholder){
  return '<input id="studySearch" type="search" aria-label="搜索" placeholder="'+placeholder+'" value="'+esc(keyword)+'"><div id="results"></div>';
}
function fillResults(){
  const query=keyword.toLowerCase().trim();
  const {progress,finished,mistakes}=data.study;
  let rows;
  if(activeTool==='errors'){
    rows=notebook.filtered().map(q=>notebook.row(q));
    notebook.count();
  }else if(activeTool==='words'){
    const list=bookWords(bookFilter,query);
    rows=list.slice(0,80).map(w=>`<div class="entry">${studyBtn('word','<b>'+esc(w)+'</b> '+esc(meaning(w)),'question',w)}
      <small>${Object.hasOwn(progress,w)?progress[w].nextReview+' 复习':'新词'}</small></div>`);
    if(list.length>80)rows.push('<small>显示前 80 个结果，可输入中英文查找。</small>');
  }else{
    rows=chapters.filter(c=>(course==='all'||c.course===course)&&(!query||(c.title+c.body).toLowerCase().includes(query))).map(c=>
      studyBtn('read','<div><b>'+c.num+'　'+esc(c.title)+'</b><small>'+esc(c.blurb)+'</small></div>'+icons(finished.includes(c.key)?'check':'chevron-right'),'entry chapter',c.key));
  }
  const empty=errorView==='inbox'?'收件箱已清空，新拍的错题会出现在这里。':errorView==='all'?'还没有整理好的错题。':'今天的错题已复习完。';
  $('#results').innerHTML=rows.join('')||'<p class="empty">'+(query||activeTool!=='errors'?'没有匹配的结果':empty)+'</p>';
  if(activeTool==='errors')loadPhotoViews($('#results'));
}
function errorsHome(){
  const n=dueErrors().length;
  const pending=data.study.mistakes.filter(q=>q.pending).length;
  const views=[['all','已整理 '+(data.study.mistakes.length-pending)],['inbox','待整理 '+pending],['due','待重做 '+n]];
  notebook.reset();
  panel('errors',`<div class="row errorHead"><h2>错题本</h2><div class="actions">${n?studyBtn('redo','开始重做','outline'):''}${studyBtn('capture',icons('camera',17)+'快速收集','primary')}</div></div>
    <div class="filters errorFilters">${views.map(([v,name])=>studyBtn('view',name,errorView===v?'chosen':'',v)).join('')}</div>
    <div class="manual">${studyBtn('new',icons('pencil',15)+'文字录入')}${studyBtn('import',icons('inbox',15)+'导入备份')}${studyBtn('batch',icons('list-checks',15)+'批量整理')}</div>
    ${notebook.toolbar()}
    ${searchBox('搜索题目、科目、知识点或错因')}`);
  fillResults();
}
function wordsHome(){
  const {words,learned,due}=wordStats();
  panel('words',`<div class="row"><h2>${bookFilter}词汇</h2><div class="actions">${studyBtn('importWords','导入词表','outline')}${words.length?studyBtn('train','开始学习','primary'):''}</div></div>
    <p>已学 ${learned.length} / ${words.length} 词，今天待复习 ${due.length} 词。每轮最多 20 词，优先复习。</p>
    <div class="filters">${Object.keys(books).map(b=>studyBtn('book',b,b===bookFilter?'chosen':'',b)).join('')}</div>
    ${searchBox('输入英文单词或中文释义')}`);
  fillResults();
}
function libraryHome(){
  const options={...courses,all:'全部课程'};
  panel('library',`<div class="row"><h2>复习笔记</h2><small>已读 ${data.study.finished.length} / ${chapters.length} 章</small></div>
  <div class="filters">${Object.entries(options).map(([k,v])=>studyBtn('course',v,course===k?'chosen':'',k)).join('')}</div>
  ${searchBox('在所选课程的章节正文中搜索')}`);
  fillResults();
}
function readChapter(key){
  const c=chapters.find(ch=>ch.key===key);
  const s=data.study;
  s.last=key;course=c.course;
  const next=chapters.find(ch=>ch.course===course&&Number(ch.num)===Number(c.num)+1);
  const done=s.finished.includes(key);
  const link='https://'+starter.github+'.github.io/study-notes/chapter.html?course='+course+'&ch='+c.num;
  const body=DOMPurify.sanitize(marked.parse(c.body),{FORBID_TAGS:['style','img','svg','iframe','form','input','button'],ALLOW_DATA_ATTR:false});
  panel('library',`<div class="row">${studyBtn('catalog','‹ '+courses[course],'outline')}${studyBtn('mark',done?'已读 ✓':'标为已读','outline',key)}</div>
  ${mapBacklinks('chapter',key)}<div class="markdown">${body}</div>
  <label class="field">我的补充笔记<textarea id="annotation" maxlength="4000" placeholder="输入后自动保存在本机">${esc(s.annotations[key])}</textarea></label>
  <div class="row">${starter.github?'<a target="_blank" rel="noreferrer" href="'+link+'">打开原笔记 ↗</a>':''}${next?studyBtn('read','下一章 →','primary',next.key):studyBtn('catalog','返回目录','primary')}</div>`,true);
  save();render();
}
function importErrors(){
  panel('errors',`<h2>导入错题本备份</h2><p>在错题小程序的备份页导出 JSON，选择文件或粘贴内容。按原题 ID 去重，保留本机进度。小程序的图片路径无法在网页显示。</p>
  <input type="file" id="backup" accept=".json,application/json"><textarea id="raw" placeholder="粘贴 cuoti-backup.json 内容"></textarea>
  <p id="feedback" role="status"></p><div class="actions">${studyBtn('merge','合并导入','primary')}${studyBtn('errors','返回','outline')}</div>`);
  $('#backup').onchange=async e=>{
    const file=e.target.files[0];
    if(!file)return;
    const raw=$('#raw');
    try{raw.value=await file.text();}catch{raw.placeholder='读取失败，请粘贴 JSON 内容';}
  };
}
function mergeErrors(){
  const s=data.study;
  const feedback=$('#feedback');
  let payload;
  try{payload=JSON.parse($('#raw').value.trim());}catch{feedback.textContent='JSON 格式有误，请粘贴完整的备份。';return;}
  if(!Array.isArray(payload?.mistakes)){feedback.textContent='请使用含 mistakes 列表的小程序备份。';return;}
  const ids=new Set(s.mistakes.map(q=>q.id));
  const additions=[];
  let skipped=0;
  for(const item of payload.mistakes){
    if(!item||typeof item.id!=='string'||!item.id||ids.has(item.id)||(!item.question&&!item.imagePath)){skipped++;continue;}
    const q={id:item.id,streak:Math.max(0,parseInt(item.streak)||0)};
    const created=Number(item.createdAt);
    if(created>0&&created<=Date.now())q.createdAt=created;
    for(const k of ['subject','question','correctAnswer','wrongAnswer','explanation','source','errorReason','difficulty'])q[k]=typeof item[k]==='string'?item[k]:'';
    q.knowledgePoints=Array.isArray(item.knowledgePoints)?item.knowledgePoints.filter(v=>typeof v==='string'):[];
    q.nextReviewAt=Number(item.nextReviewAt)>0&&Number(item.nextReviewAt)<8640000000000000?Number(item.nextReviewAt):Date.now();
    const base=payload.settings?.remindDays?.[q.difficulty];
    if(Number.isInteger(base)&&base>0&&base<=30)q.base=base;
    if(!q.question||!q.correctAnswer)q.pending=true;
    ids.add(q.id);additions.push(q);
  }
  const before=s.mistakes;
  s.mistakes=additions.concat(before);
  if(!save()){
    s.mistakes=before;
    feedback.textContent='存储空间不足，未导入。';return;
  }
  render();
  feedback.textContent='已导入 '+additions.length+' 题，跳过重复或无效记录 '+skipped+' 条。';
}
function startRound(kind,one){
  if(one)queue=[one];
  else if(kind==='errors')queue=dueErrors().map(q=>q.id);
  else{
    const {words,due}=wordStats();
    queue=due.concat(words.filter(w=>!Object.hasOwn(data.study.progress,w))).slice(0,20);
  }
  activeTool=kind;
  showCard();
}
function showCard(){
  const kind=activeTool;
  if(!queue.length){
    panel(kind,'<h2>本轮学习已完成</h2><p>下次复习时间已根据自评安排。</p>'+studyBtn(kind,'查看学习进度','primary'));
    return;
  }
  const current=queue[0];
  const q=kind==='errors'?data.study.mistakes.find(t=>t.id===current):null;
  const front=q?`<small class="cardTag">${esc([q.subject,...q.knowledgePoints].filter(Boolean).join(' · '))}</small><h3>${esc(q.question)}</h3>${photoGroup(q,'question')}<textarea maxlength="1800" placeholder="写下自己的答案，自评后保留本次作答" aria-label="我的答案"></textarea>`:
    `<small class="cardTag">${esc(data.study.book)}词汇</small><h1>${esc(current)}</h1>${dictionary[current]?.[2]?'<p class="phonetic">'+esc(dictionary[current][2])+'</p>':''}`;
  const original=q?photoGroup({photos:(q.photos||[]).filter(p=>p.mask).map(p=>({...p,role:'answer'}))},'answer'):'';
  const back=q?`<b>正确答案</b><p>${esc(q.correctAnswer)}</p>${photoGroup(q,'answer')}${original}${q.lastAttempt?'<small>上次作答</small><p>'+esc(q.lastAttempt)+'</p>':''}${q.wrongAnswer?'<small>原错误答案</small><p>'+esc(q.wrongAnswer)+'</p>':''}<p>${esc([q.errorReason,q.explanation].filter(Boolean).join(' · '))}</p>`:
    `<b>释义</b><p>${esc(meaning(current))}</p>`;
  // 卡片正面只放问题，释义和答案在同一张卡里展开，自评按钮留在卡片下方。
  panel(kind,`<div class="row cardHead"><h2>${q?'错题重做':'单词学习'}</h2><small>本轮剩余 ${queue.length} ${q?'题':'词'}</small></div>
    <div class="practice ${q?'isError':'isWord'}">
      <div class="flashCard"><div class="cardBody">${front}<div class="answer" hidden>${back}</div></div></div>
      <div class="flashActions">${studyBtn('reveal',q?'查看答案':'查看释义','primary')}
        <div class="gradeRow" hidden>${['不会','模糊','会'].map((label,i)=>studyBtn('grade',label,'',i)).join('')}</div>
      </div>
    </div>`);
  studyPanel.classList.add('practiceMode');
  if(q)loadPhotoViews(studyPanel);
}
// Follow the original cuoti mastery.js and words study.js intervals.
function grade(answer){
  const s=data.study, key=queue[0];
  const previous=activeTool==='errors'?structuredClone(s.mistakes.find(t=>t.id===key)):s.progress[key];
  if(activeTool==='errors'){
    const q=s.mistakes.find(t=>t.id===key);
    const attempt=studyPanel.querySelector('.isError textarea').value.trim();
    if(attempt)q.lastAttempt=attempt;
    q.streak=answer===2?q.streak+1:0;
    const base=q.base||(q.difficulty==='简单'?3:1);
    const days=[1,3,q.streak>=2?15:7][answer]*base;
    q.nextReviewAt=dateObj(shift(today(),days)).getTime();
    logPractice(q,answer+1);
    delete q.deferUntil;
  }else{
    const reps=answer===0?0:(s.progress[key]?.reps||0)+1;
    const interval=[1,2,[1,1,3,7,16][Math.min(reps,4)]][answer];
    s.progress[key]={reps,nextReview:shift(today(),interval)};
  }
  if(!save()){
    if(activeTool==='errors')s.mistakes[s.mistakes.findIndex(q=>q.id===key)]=previous;
    else if(previous)s.progress[key]=previous;
    else delete s.progress[key];
    return;
  }
  queue.shift();render();showCard();
  if(activeTool==='errors')finishSuggestion('error',key);
}
function studyAction(action,value){
  if(toolsList.includes(action))return studyHome(action);
  switch(action){
    case 'batch':return notebook.toggle();
    case 'related':{
      const links=mapBacklinks('task',value);
      modal.innerHTML='<div class="picker"><div class="row"><h2>关联知识点</h2>'+iconBtn('close','x','关闭')+'</div>'+links+'</div>';
      modal.showModal();return;
    }
    case 'node':if(modal.open)modal.close();return openMap(value);
    case 'close':return studyPanel.close();
    case 'importWords':return importWords();
    case 'train':return startRound('words');
    case 'word':return startRound('words',value);
    case 'one':return startRound('errors',value);
    case 'redo':return startRound('errors');
    case 'reveal':
      $('.practice [data-act="study-reveal"]').hidden=true;
      $('.practice .answer').hidden=false;
      $('.practice .gradeRow').hidden=false;
      if(activeTool==='errors')$('.practice .answer').scrollIntoView({block:'nearest'});
      return;
    case 'grade':return grade(Number(value));
    case 'book':data.study.book=bookFilter=value;save();render();return wordsHome();
    case 'capture':return collectMistake();
    case 'inbox':case 'view':errorView=action==='inbox'?'inbox':value;keyword='';return errorsHome();
    case 'edit':case 'new':return collectMistake(value,true);
    case 'import':return importErrors();
    case 'merge':return mergeErrors();
    case 'course':course=value;return libraryHome();
    case 'catalog':return libraryHome();
    case 'read':return readChapter(value);
    case 'mark':{
      const finished=data.study.finished;
      const index=finished.indexOf(value);
      if(index<0)finished.push(value);
      else finished.splice(index,1);
      $('[data-act="study-mark"]').textContent=index<0?'已读 ✓':'标为已读';
      save();render();return;
    }
  }
}
studyPanel.addEventListener('input',e=>{
  if(e.target.id==='studySearch'){keyword=e.target.value;if(activeTool==='errors')notebook.clear();fillResults();}
  if(e.target.id==='annotation'){data.study.annotations[data.study.last]=e.target.value;save();}
});

function importWords(){
  dialog('导入自定义词表','<p>每行一个英文单词，可附上中文释义。仅填写英文时自动查找本地词库。重复词条保留原释义和进度。</p><textarea id="wordInput" name="text" placeholder="abandon 放弃&#10;ability" required></textarea><p id="importResult" role="status"></p>',f=>{
    const entries=parseImportText(f.text);
    const s=data.study;
    const additions=[];
    const missing=[];
    for(const row of entries){
      if(Object.hasOwn(s.customWords,row.wordKey))continue;
      const text=row.meaning||dictionary[row.wordKey]?.[0];
      if(!text){missing.push(row.word);continue;}
      additions.push([row.wordKey,text]);
    }
    if(missing.length||!additions.length){
      $('#importResult').textContent=missing.length?'请补充中文释义后再导入：'+missing.slice(0,10).join(', '):'没有识别到新单词。';
      return false;
    }
    const old=s.customWords,book=s.book;
    s.customWords={...old,...Object.fromEntries(additions)};
    s.book='自定义';
    if(!save()){
      s.customWords=old;s.book=book;
      $('#importResult').textContent='本地存储已满，未导入。';
      return false;
    }
    studyHome('words');
  },'导入词表');
}
function inferredResource(task){
  if(task.resource!==undefined)return task.resource;
  if(/错题/.test(task.title))return 'errors';
  if(/单词|词汇/.test(task.title))return 'words';
  if(/虚拟存储|页表|TLB/i.test(task.title))return 'co07';
  return '';
}
function taskShortcut(task){
  const linked=data.maps.some(m=>m.nodes.some(n=>n.references?.includes('task:'+task.id)));
  return taskResourceButton(task)+(linked?iconBtn('study-related','workflow','关联知识点',task.id,'icon taskLink'):'');
}
function taskResourceButton(task){
  const target=inferredResource(task);
  if(target.startsWith('drill:')){
    const node=target.startsWith('drill:node:'),key=target.slice(node?11:12);
    const available=node?data.maps.some(m=>m.nodes.some(n=>n.id===key)):data.study.mistakes.some(q=>q.id===key&&!q.pending);
    return available?iconBtn(node?'stats-node':'stats-question',node?'workflow':'notebook-tabs','打开巩固内容',key,'icon taskLink'):'';
  }
  if(target.startsWith('review:'))return reviewShortcut(target);
  if(!target)return '';
  const c=chapters.find(ch=>ch.key===target);
  if(c)return iconBtn('study-read','book-open-text','阅读'+esc(c.title),c.key,'icon taskLink');
  if(toolsList.includes(target))return iconBtn('study-'+target,modules[target][1],'打开'+modules[target][0],'','icon taskLink');
  return '';
}
function taskResources(task){
  const selected=inferredResource(task);
  const option=(k,t)=>'<option value="'+esc(k)+'" '+(selected===k?'selected':'')+'>'+esc(t)+'</option>';
  return '<label class="field">关联学习工具或章节<select name="resource">'+option('','不关联')+
    (selected.startsWith('drill:')?option(selected,'巩固练习 · '+task.title):'')+
    (selected.startsWith('review:')?option(selected,'今日复习 · '+task.title):'')+
    toolsList.map(k=>option(k,modules[k][0])).join('')+
    Object.entries(courses).map(([k,t])=>'<optgroup label="'+esc(t)+'">'+chapters.filter(c=>c.course===k).map(c=>option(c.key,c.num+' · '+c.title)).join('')+'</optgroup>').join('')+'</select></label>';
}

// Multi-select operates on the current result set. A changed filter clears the selection.
const notebook=(()=>{
  let batch=false,selected=new Set();
  function reset(){batch=false;selected.clear();}
  function filtered(){
    const query=keyword.toLowerCase().trim();
    const subject=$('#mistakeSubject')?.value;
    const items=errorView==='due'?dueErrors():data.study.mistakes.filter(q=>!!q.pending===(errorView==='inbox'));
    return items.filter(q=>(!subject||q.subject===subject)&&(!query||
      [q.subject,q.question,q.knowledgePoints,q.errorReason,q.source,q.explanation,linkedMapNodes(q).map(n=>n.title)].join(' ').toLowerCase().includes(query)));
  }
  const tool=(act,text)=>'<button type="button" data-batch="'+act+'">'+text+'</button>';
  const choices=()=>subjects.map(n=>'<option>'+esc(n)+'</option>').join('');
  function toolbar(){
    return '<div class="bookTools"><select aria-label="筛选错题科目" id="mistakeSubject"><option value="">全部科目</option>'+choices()+'</select></div>'+
      '<section id="batchBox" hidden><div class="row"><b id="batchCount"></b>'+tool('all','全选当前结果')+tool('exit','退出')+'</div>'+
      '<div class="batchFields"><select aria-label="批量调整科目" id="batchSubject"><option value="">保留科目</option>'+choices()+'</select>'+
      '<input id="batchTags" maxlength="180" placeholder="追加知识点，用逗号分隔" aria-label="追加知识点"></div>'+
      '<select aria-label="批量关联导图" id="batchTopic"><option value="">关联导图节点（可选）</option>'+
      topicOptions().map(n=>'<option value="'+esc(n.id)+'">'+esc(n.label)+'</option>').join('')+'</select>'+
      '<div class="batchActions">'+tool('apply','应用修改')+tool('export','导出所选')+(errorView==='inbox'?'':tool('practice','重做所选'))+'</div>'+
      '<small id="batchHint" role="status"></small></section>';
  }
  function toggle(){
    batch=!batch;selected.clear();
    $('#batchBox').hidden=!batch;
    $('[data-act=study-batch]').textContent=batch?'退出批量':'批量整理';
    fillResults();
  }
  function row(q){
    if(!batch)return mistakeEntry(q);
    const thumb=q.photos?.find(p=>p.role==='question');
    return '<label class="entry batchRow"><input type="checkbox" data-question="'+esc(q.id)+'" '+(selected.has(q.id)?'checked':'')+'>'+
      (thumb?'<img alt="题目缩略图" data-photo="'+esc(thumb.key)+'"'+maskAttr(thumb)+'>':'')+
      '<span><small>'+esc([q.subject,...q.knowledgePoints].join(' · '))+'</small><strong>'+esc(q.question||'图片题')+'</strong></span></label>';
  }
  function count(){
    if(!batch||!$('#batchCount'))return;
    $('#batchCount').textContent='已选 '+selected.size+' 题';
    $('[data-batch=all]').textContent=selected.size&&selected.size===filtered().length?'取消全选':'全选当前结果';
    for(const b of studyPanel.querySelectorAll('.batchActions button'))b.disabled=!selected.size;
    $('#batchHint').textContent='';
  }
  studyPanel.addEventListener('change',e=>{
    if(e.target.id==='mistakeSubject'){selected.clear();fillResults();}
    if(e.target.hasAttribute('data-question')){
      const key=e.target.dataset.question;
      if(e.target.checked)selected.add(key);else selected.delete(key);
      count();
    }
  });
  studyPanel.addEventListener('click',async e=>{
    const button=e.target.closest('[data-batch]');
    if(!button)return;
    const action=button.dataset.batch;
    if(action==='exit')return toggle();
    const items=filtered();
    if(action==='all'){
      selected=selected.size===items.length?new Set():new Set(items.map(q=>q.id));
      fillResults();return;
    }
    const picked=items.filter(q=>selected.has(q.id));
    if(!picked.length)return;
    const hint=$('#batchHint');
    if(action==='practice'){
      queue=picked.filter(q=>!q.pending).map(q=>q.id);
      if(queue.length)showCard();return;
    }
    if(action==='export'){
      button.disabled=true;
      hint.textContent='正在打包错题和照片…';
      try{
        const blob=await studyArchive.pack({study:{mistakes:picked}},'errors',store.mode);
        downloadBackup(blob,'错题本-'+picked.length+'题');
        hint.textContent='已生成含照片的 .shijie 文件，未加密，请妥善保管。';
      }catch{hint.textContent='导出失败，请检查照片是否可读。';}
      finally{button.disabled=false;}
      return;
    }
    if(action==='apply'){
      const subject=$('#batchSubject').value;
      const tags=$('#batchTags').value.split(/[,，、]/).map(v=>v.trim()).filter(Boolean);
      const nodeId=$('#batchTopic').value;
      if(!subject&&!tags.length&&!nodeId){hint.textContent='请选择科目、知识点或导图节点。';return;}
      const next=structuredClone(store),target=next[store.mode];
      for(const q of target.study.mistakes)if(selected.has(q.id)){
        if(subject)q.subject=subject;
        q.knowledgePoints=[...new Set([...q.knowledgePoints,...tags])];
      }
      const node=target.maps.flatMap(m=>m.nodes).find(n=>n.id===nodeId);
      if(node)node.links=[...new Set([...node.links,...selected])];
      try{persistWorkspace(next);}catch{hint.textContent='未保存修改，请检查存储空间或刷新重试。';return;}
      if(node)remember();
      store=next;data=store[store.mode];
      render();errorsHome();toast('已整理 '+picked.length+' 道错题');
    }
  });
  return {reset,filtered,row,count,toggle,toolbar,clear:()=>selected.clear()};
})();

// Personal knowledge library. The in-memory search index lives only while the dialog is open.
const knowledge=(()=>{
  const box=document.querySelector('#knowledge');
  const sources={
    map:['导图','workflow'],error:['错题','notebook-tabs'],chapter:['笔记','book-open-text'],
    task:['计划','calendar-days'],note:['复盘','notebook-pen'],desk:['工作台','sticky-note']
  };
  const entry=()=>btn('knowledge',icons('search',18)+'<span>搜索知识库</span><kbd>'+(navigator.platform?.includes('Mac')?'⌘ K':'Ctrl K')+'</kbd>','findEntry','','全局搜索与知识库');
  const clean=v=>String(v??'').replace(/\s+/g,' ').trim();
  const lowerCase=v=>v.replace(/[！-～]/g,c=>String.fromCharCode(c.charCodeAt(0)-65248)).toLowerCase();
  const fold=v=>lowerCase(clean(v));
  const chips=()=>data.savedTopics||[];
  const aliases=s=>is408(s)?'408 '+({'计算机组成原理':'计组','计算机网络':'计网','操作系统':'OS','数据结构':'数据结构'}[s]||''):'';
  const limit=40;
  let records=[],matches=[],scope='all',cursor=-1,shown=limit,terms=[],suggestions=[];
  let input,list,filter,favorite,searchTimer;
  const chapterText=new Map();
  function catalog(){
    records=[];
    const tags=new Map(),linked=new Map();
    const tag=v=>{
      const name=clean(v);
      if(name.length>1&&name.length<=24)tags.set(name,(tags.get(name)||0)+1);
    };
    function add(type,heading,meta,body,open,extra='',hidden='',chapter=null){
      const title=clean(heading),details=clean(meta),prefix=clean(body);
      const text=chapter?(prefix?prefix+' ':'')+chapter.text:prefix;
      const keys=[fold(title),fold(details),chapter?(prefix?fold(prefix)+' ':'')+chapter.key:fold(text),fold(extra),fold(hidden)];
      records.push({type,title,details,text,open,keys});
    }
    for(const book of data.maps){
      const root=book.nodes[0],nodes=new Map(book.nodes.map(n=>[n.id,n]));
      for(const n of book.nodes){
        const parent=nodes.get(n.parent);
        const path=[root.title,parent&&parent!==root?parent.title:''].filter(Boolean).join(' / ');
        if(n.parent)tag(n.title);
        for(const qid of n.links){
          if(!linked.has(qid))linked.set(qid,[]);
          linked.get(qid).push(n.title);
        }
        add('map',n.title,path+' · '+levels[n.level],[n.cue,n.note].filter(Boolean).join(' · '),()=>openMap(n.id));
      }
    }
    for(const q of data.study.mistakes){
      q.knowledgePoints.forEach(tag);
      const labels=[q.subject,...q.knowledgePoints,...(linked.get(q.id)||[])].filter(Boolean);
      const status=q.pending?'待整理':'重做';
      const meta=[...new Set(labels),status].join(' · ');
      add('error',q.question||'图片题',meta,[q.source,q.errorReason].filter(Boolean).join(' · '),
        ()=>q.pending?collectMistake(q.id,true):startRound('errors',q.id),
        [q.difficulty,aliases(q.subject)].join(' '),[q.correctAnswer,q.wrongAnswer,q.lastAttempt,q.explanation].join(' '));
    }
    const goals=new Map((data.planner?.goals||[]).map(g=>[g.id,g.title]));
    for(const g of data.planner?.goals||[]){
      add('task',g.title,'阶段目标 · '+g.subject,g.start+' 至 '+g.end,()=>planner.action('edit',g.id),aliases(g.subject));
    }
    for(const t of data.tasks){
      add('task',t.title,t.day+' · '+t.subject+' · '+(t.done?'已完成':'未完成'),goals.get(t.stageId),()=>editor('task',t.id),aliases(t.subject));
    }
    for(const n of data.notes){
      const [first,...remaining]=n.body.trim().split('\n');
      add('note',first||'学习复盘',n.day,remaining.join(' '),()=>editor('note',n.id));
    }
    for(const card of allCards(data.desk)){
      if(customKinds.includes(card.kind))add('desk',card.title,modules[card.kind][0],card.body,()=>configure(card,false));
    }
    for(const c of chapters){
      if(!chapterText.has(c.key)){
        const text=c.body.replace(/!?\[([^\]]*)\]\([^)]*\)/g,'$1').replace(/^[#> -]+/gm,'').replace(/[*`|]/g,' ');
        chapterText.set(c.key,{text:clean(text),key:fold(text)});
      }
      const annotation=data.study.annotations[c.key]||'';
      const label=courses[c.course]+' · 第 '+c.num+' 章'+(annotation?' · 已批注':'');
      const alias={co:'408 计组',net:'408 计网',dm:'离散',spark:'Spark'}[c.course];
      add('chapter',c.title,label,annotation,()=>locate(c,annotation),alias,'',chapterText.get(c.key));
    }
    suggestions=[...tags.keys()].sort((a,b)=>tags.get(b)-tags.get(a)).slice(0,8);
  }
  function locate(c,annotation){
    readChapter(c.key);
    if(!terms.length)return;
    const note=$('#annotation'),normalized=fold(annotation);
    const term=terms.find(v=>normalized.includes(v));
    if(term){
      const start=lowerCase(annotation).indexOf(term);
      note.focus({preventScroll:true});
      if(start!==-1)note.setSelectionRange(start,start+term.length);
      note.scrollIntoView({block:'center'});return;
    }
    const walker=document.createTreeWalker(studyPanel.querySelector('.markdown'),NodeFilter.SHOW_TEXT);
    let node;
    while((node=walker.nextNode())){
      const lower=lowerCase(node.data);
      const match=terms.find(v=>lower.includes(v));
      if(!match)continue;
      const part=node.splitText(lower.indexOf(match));
      part.splitText(match.length);
      const mark=document.createElement('mark');mark.className='foundTerm';
      part.replaceWith(mark);mark.append(part);
      mark.scrollIntoView({block:'center'});return;
    }
  }
  // Only matched, escaped fragments are inserted as markup. Never interpret a query as a regex.
  function excerpt(raw,max,text){
    if(!raw)return '';
    const positions=terms.map(t=>text.indexOf(t)).filter(i=>i>=0);
    const pos=positions.length?Math.min(...positions):0;
    const from=Math.max(0,Math.min(pos-Math.floor(max/4),raw.length-max));
    const sample=raw.slice(from,from+Math.max(max,pos-from+(terms[0]?.length||0))),lower=lowerCase(sample);
    let html=from?'…':'';
    for(let i=0;i<sample.length;){
      const token=terms.find(t=>lower.startsWith(t,i));
      if(token){html+='<mark>'+esc(sample.slice(i,i+token.length))+'</mark>';i+=token.length;}
      else html+=esc(sample[i++]);
    }
    return html+(from+sample.length<raw.length?'…':'');
  }
  function score(row){
    let value=0;
    for(const term of terms){
      const [title,detail,body,extra,hidden]=row.keys;
      if(title===term)value+=100;
      else if(title.startsWith(term))value+=65;
      else if(title.includes(term))value+=48;
      else if(detail.includes(term))value+=32;
      else if(extra.includes(term))value+=22;
      else if(body.includes(term))value+=18;
      else if(hidden.includes(term))value+=10;
      else return -1;
    }
    return value;
  }
  function result(row,i){
    const [name,icon]=sources[row.type];
    const secret=terms.some(t=>row.keys[4].includes(t)&&!row.keys.slice(0,4).some(v=>v.includes(t)));
    const snippet=secret?'匹配答案或解析，打开后可查看':row.text;
    return '<button type="button" class="kbRow" data-result="'+i+'" id="kbRow'+i+'" role="option" aria-selected="'+(cursor===i)+'">'+
      '<i class="kbIcon kb-'+row.type+'">'+icons(icon,19)+'</i><span class="kbCopy"><small>'+name+' · '+excerpt(row.details,74,row.keys[1])+'</small>'+
      '<strong>'+excerpt(row.title,84,row.keys[0])+'</strong>'+(snippet?'<span>'+excerpt(snippet,105,secret?fold(snippet):row.keys[2])+'</span>':'')+'</span>'+icons('chevron-right',15)+'</button>';
  }
  function draw(reset=true){
    const raw=clean(input.value);
    terms=[...new Set(fold(raw).split(' ').filter(Boolean))].sort((a,b)=>b.length-a.length);
    const counts={all:0};
    const hits=[];
    for(const row of records){
      const rank=score(row);
      if(rank<0)continue;
      counts[row.type]=(counts[row.type]||0)+1;counts.all++;
      if(scope==='all'||row.type===scope)hits.push({row,rank});
    }
    matches=hits.sort((a,b)=>b.rank-a.rank).map(h=>h.row);
    const x=filter.scrollLeft;
    filter.innerHTML=['all',...Object.keys(sources)].map(key=>
      '<button type="button" data-scope="'+key+'" aria-pressed="'+(scope===key)+'">'+(key==='all'?'全部':sources[key][0])+'<small>'+(counts[key]||0)+'</small></button>').join('');
    filter.scrollLeft=x;
    const saved=chips().some(t=>fold(t)===fold(raw));
    favorite.hidden=!raw;
    favorite.setAttribute('aria-pressed',String(saved));
    favorite.innerHTML=icons('bookmark',16)+(saved?'已收藏':'收藏专题');
    $('#kbClear').hidden=!raw;
    if(reset){cursor=-1;shown=limit;list.scrollTop=0;}
    cursor=Math.min(cursor,matches.length-1);
    const browse=!raw&&scope==='all';
    const topics=chips();
    const recommendations=suggestions.filter(s=>!topics.includes(s));
    const group=(name,items)=>items.length?'<section class="kbTopics"><h3>'+name+'</h3><div>'+items.map(s=>'<button type="button" data-topic="'+esc(s)+'">'+esc(s)+'</button>').join('')+'</div></section>':'';
    const intro=browse?group('收藏专题',topics)+group('从知识点开始',recommendations):'';
    const top=list.scrollTop;
    list.innerHTML=intro+(matches.length?
      '<h3>'+(browse?'全部资料':matches.length+' 条匹配')+'</h3>'+matches.slice(0,shown).map(result).join('')+
      (matches.length>shown?'<button type="button" id="kbMore">再看 '+Math.min(limit,matches.length-shown)+' 条</button>':''):
      '<div class="kbEmpty">'+icons('search',26)+'<b>没有匹配的资料</b><p>'+(counts.all?'其他分类有 '+counts.all+' 条结果。':'试试减少关键词，或检查图片文字是否已识别并保存。')+'</p>'+
      (scope!=='all'?'<button type="button" class="outline" data-scope="all">查看全部分类</button>':'')+'</div>');
    list.scrollTop=top;
    $('#kbCount').textContent=matches.length+' 条结果';
    list.dataset.query=raw;
    focusResult(cursor,false);
  }
  function focusResult(index,scroll=true){
    list.querySelector('[aria-selected=true]')?.setAttribute('aria-selected','false');
    cursor=index;
    const row=list.querySelector('[data-result="'+index+'"]');
    if(!row){input.removeAttribute('aria-activedescendant');return;}
    input.setAttribute('aria-activedescendant',row.id);
    row.setAttribute('aria-selected','true');
    if(scroll)row.scrollIntoView({block:'nearest'});
  }
  function search(){
    clearTimeout(searchTimer);searchTimer=null;draw();
  }
  function choose(index){
    if(!matches[index])return;
    focusResult(index,false);
    matches[index].open();
  }
  function open(){
    if(editing){toast('请先完成工作台布局编辑');return;}
    if(document.querySelector('dialog[open]'))return;
    box.innerHTML='<div class="kbHead"><div class="row"><h2>'+icons('book-marked',20)+'知识库</h2><small>'+(store.mode==='demo'?'示例模式':'个人模式')+'</small>'+
      '<button type="button" id="kbNote">'+icons('plus',15)+'写复盘</button><button type="button" id="kbClose" class="icon" aria-label="关闭搜索">'+icons('x')+'</button></div>'+
      '<div class="kbQuery">'+icons('search',20)+'<input id="kbInput" role="combobox" aria-autocomplete="list" aria-controls="kbList" aria-expanded="true" aria-label="搜索全部学习资料" placeholder="搜索知识点、错题、计划或复盘" autocomplete="off" maxlength="100">'+
      '<button type="button" id="kbClear" aria-label="清空搜索">'+icons('x',16)+'</button><button type="button" id="kbSave"></button></div>'+
      '<div class="kbFilter" aria-label="资料类型"></div></div>'+
      '<div id="kbList" role="listbox" aria-label="搜索结果"></div><div class="kbFoot"><span id="kbCount" role="status"></span><small>空格组合关键词</small><span>↑ ↓ 选择　Enter 打开　Esc 返回</span></div>';
    input=$('#kbInput');filter=box.querySelector('.kbFilter');list=$('#kbList');favorite=$('#kbSave');scope='all';
    catalog();draw();box.showModal();input.focus();
    input.oninput=()=>{clearTimeout(searchTimer);searchTimer=setTimeout(search,70);};
    input.onkeydown=e=>{
      if(e.isComposing||!['ArrowDown','ArrowUp','Enter'].includes(e.key))return;
      e.preventDefault();
      if(searchTimer)search();
      if(!matches.length)return;
      if(e.key==='Enter'){choose(Math.max(0,cursor));return;}
      const next=Math.max(0,Math.min(matches.length-1,cursor+(e.key==='ArrowDown'?1:-1)));
      if(next>=shown){shown+=limit;draw(false);}
      focusResult(next);
    };
    $('#kbNote').onclick=()=>{
      const topic=clean(input.value);
      editor('note','',{day:today(),body:topic?topic+'\n':''});
      const area=modal.querySelector('textarea');
      area.focus();area.setSelectionRange(area.value.length,area.value.length);
    };
    $('#kbClose').onclick=()=>box.close();
    $('#kbClear').onclick=()=>{input.value='';search();input.focus();};
    favorite.onclick=()=>{
      const topic=clean(input.value);
      if(!topic)return;
      const old=data.savedTopics,has=chips().some(t=>fold(t)===fold(topic));
      data.savedTopics=has?chips().filter(t=>fold(t)!==fold(topic)):[topic,...chips()];
      if(!save()){
        if(old)data.savedTopics=old;else delete data.savedTopics;
        $('#kbCount').textContent='收藏未保存，请检查存储空间';return;
      }
      search();
      $('#kbCount').textContent=has?'已取消收藏':'已收藏，新增资料会自动匹配';
    };
  }
  box.addEventListener('click',e=>{
    const b=e.target.closest('button');
    if(!b)return;
    if(b.dataset.topic){input.value=b.dataset.topic;scope='all';search();input.focus();return;}
    if(b.dataset.scope){
      scope=b.dataset.scope;search();
      filter.querySelector('[aria-pressed=true]').scrollIntoView({block:'nearest',inline:'nearest'});
      return;
    }
    if(b.dataset.result!==undefined){if(searchTimer){search();return;}choose(Number(b.dataset.result));}
    if(b.id==='kbMore'){shown+=limit;draw(false);}
  });
  box.addEventListener('close',()=>{
    if(box.open)return;
    clearTimeout(searchTimer);searchTimer=null;
    records=[];matches=[];suggestions=[];terms=[];
    input=list=filter=favorite=null;box.replaceChildren();
  });
  document.addEventListener('close',e=>{
    if(box.open&&e.target!==box&&!document.querySelector('dialog[open]:not(#knowledge)')){
      catalog();draw(false);
    }
  },true);
  document.addEventListener('keydown',e=>{
    if(e.isComposing||!(e.ctrlKey||e.metaKey)||e.altKey||e.key.toLowerCase()!=='k')return;
    if(document.querySelector('dialog[open]:not(#knowledge)')||!data)return;
    e.preventDefault();
    if(!box.open)open();
    else{input.focus();input.select();}
  });
  return {entry,open};
})();
