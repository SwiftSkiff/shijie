const backupPanel=document.querySelector('#backupCenter');
const backupKinds={full:'完整备份',study:'学习记录',errors:'错题本'};
const backupMode=()=>store.mode==='demo'?'示例模式':'个人模式';
const backupPrefs=()=>store.backups[store.mode];
Object.assign(art,{
  database:'<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14a8 3 0 0 0 16 0V5M4 12a8 3 0 0 0 16 0"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
  upload:'<path d="M12 15V3m-5 5 5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>'
});
function prepareBackup(){
  store.backups||={};
  for(const mode of ['mine','demo'])store.backups[mode]||={since:today(),interval:7};
}
function backupDue(){
  const prefs=backupPrefs();
  return !!prefs.interval&&dayDistance(prefs.last?localDate(new Date(prefs.last)):prefs.since,today())>=prefs.interval;
}
function backupEntry(){
  const due=backupDue();
  return btn('backup',icons('database',17)+'<b>数据管理</b>'+(due?'<i>待备份</i>':''),'mode backupEntry','',due?'数据管理，建议备份':'数据管理');
}
function byteText(n){
  if(n<1024)return n+' B';
  if(n<1048576)return (n/1024).toFixed(1)+' KB';
  if(n<1073741824)return (n/1048576).toFixed(1)+' MB';
  return (n/1073741824).toFixed(2)+' GB';
}
const backupTime=t=>new Date(t).toLocaleString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
const backupButton=(action,label,cls='')=>'<button type="button" class="'+cls+'" data-backup="'+action+'">'+label+'</button>';
let backupBusy=false,backupPreview=null;
function backupStatus(message,bad=false){
  const output=backupPanel.querySelector('[role=status]');
  if(output){output.textContent=message;output.classList.toggle('bad',bad);}
}
function backupLayout(title,body){
  backupPanel.innerHTML=`<div class="backupHead row"><h2>${icons('database',22)}${title}<span>${backupMode()}</span></h2>
    ${backupButton('close',icons('x',20), 'icon closeBackup')}</div>
    <div class="backupBody">${body}</div><div role="status" class="backupStatus"></div>`;
  backupPanel.querySelector('.closeBackup').setAttribute('aria-label','关闭数据管理');
  backupPanel.scrollTop=0;
}
// Use the normal validated restore flow. Reading the guest space never changes it.
async function previewGuest(){
  if(!cloud.namespace()||store.mode!=='mine')return;
  openBackup();
  await runBackup(async()=>{
    const guest=JSON.parse(localStorage.getItem('shijie-2028-v1'))?.mine;
    if(!guest)throw new Error('本浏览器没有未登录时的个人资料。可从原设备导入完整备份。');
    const db=await photoDatabase('');
    try{
      const blob=await studyArchive.pack(guest,'full','mine',
        (i,n)=>backupStatus('正在读取原有照片 '+i+' / '+n),key=>readPhoto(key,false,db));
      await inspectArchive(blob,'本浏览器未登录时的个人资料',true);
    }finally{db.close();}
  });
}
function openBackup(){
  backupPreview=null;
  const prefs=backupPrefs();
  const due=backupDue();
  const recovery=prefs.recovery;
  const refs=studyArchive.photos(data);
  const rows=[['study','notebook-pen',data.tasks.length+' 项计划 · '+data.notes.length+' 条复盘'],
              ['errors','notebook-tabs',data.study.mistakes.length+' 道错题 · '+refs.length+' 张照片']];
  backupLayout('数据管理',`
    <section class="backupHero">
      <div><h3>备份与恢复</h3><small>${prefs.last?'上次生成完整备份于 '+backupTime(prefs.last):'尚未生成完整备份'}${due?' · 建议今天备份':''}</small></div>
      <div class="actions">${backupButton('full',icons('download',17)+'完整备份','primary')}${backupButton('import',icons('upload',17)+'导入恢复','outline')}</div>
      <input hidden type="file" id="archiveFile" accept=".shijie,application/octet-stream">
      <p>包含当前模式下的工作台、学习记录、错题照片、导图、单词、笔记、择校和简历资料。文件未加密，请妥善保管。</p>
    </section>
    <section class="usage"><div class="row"><h3>本机数据量</h3><b id="backupSize">统计中…</b></div>
      <div class="usageBar"></div><div class="usageKey"></div>
    </section>
    <section class="backupExports"><h3>单独导出</h3>
    ${rows.map(([kind,icon,desc])=>`<div class="exportRow"><i>${icons(icon,19)}</i><div><b>${backupKinds[kind]}</b><small>${desc}</small></div>
      ${backupButton('csv-'+kind,'CSV','csvBtn')}${backupButton(kind,icons('download',15)+'导出','outline')}</div>`).join('')}
      <small>单独导出的 .shijie 文件可合并导入。CSV 仅含文字，可用表格软件打开。</small>
    </section>
    <label class="backupReminder"><div><b>定期备份提醒</b><small>到期后在拾阶内提示</small></div>
      <select id="backupInterval" aria-label="备份提醒间隔">${[[1,'每天'],[7,'每 7 天'],[14,'每 14 天'],[30,'每 30 天'],[0,'关闭']].map(([n,label])=>'<option value="'+n+'" '+(n===prefs.interval?'selected':'')+'>'+label+'</option>').join('')}</select>
    </label>
    ${recovery?`<div class="backupRecovery"><div><b>恢复前的本机副本</b><small>${backupTime(recovery.created)} · 下次完整恢复时更新</small></div>
    ${backupButton('inspect','查看副本','outline')}${backupButton('forget','移除','csvBtn')}</div>`:''}`);
  if(!backupPanel.open)backupPanel.showModal();
  measureBackup(refs,recovery);
}
async function measureBackup(refs,recovery){
  const output=backupPanel.querySelector('#backupSize');
  const records=new Blob([JSON.stringify(data)]).size;
  let bytes=0,missing=0;
  for(const ref of refs){
    if(!output.isConnected)return;
    try{bytes+=(await readPhoto(ref.key)).size;}catch{missing++;}
  }
  if(!output.isConnected)return;
  const parts=[['学习与个人资料',records],['照片',bytes]];
  if(recovery)parts.push(['恢复副本',recovery.size]);
  const total=parts.reduce((s,a)=>s+a[1],0);
  output.textContent='约 '+byteText(total);
  backupPanel.querySelector('.usageBar').innerHTML=parts.map(([,n])=>'<i style="width:'+100*n/total+'%"></i>').join('');
  backupPanel.querySelector('.usageKey').innerHTML=parts.map(([title,n])=>'<span>'+title+' '+byteText(n)+'</span>').join('')+
    (missing?'<span class="bad">'+missing+' 张照片读取失败</span>':'');
}
function downloadBackup(blob,name){
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url;a.download='拾阶-'+backupMode()+'-'+name+'-'+today()+'-'+new Date().toTimeString().slice(0,8).replaceAll(':','');
  a.download+=blob.type.startsWith('text/csv')?'.csv':'.shijie';
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
function exportTable(kind){
  const rows=kind==='study'?
    [['日期','类型','科目','内容','状态','分钟'],
    ...data.tasks.map(t=>[t.day,'任务',t.subject,t.title,t.done?'已完成':'待完成',t.minutes]),
    ...data.notes.map(n=>[n.day,'复盘','',n.body,'',''])]:
    [['收集日期','科目','题目','正确答案','原错误答案','解析','知识点','错因','难度','来源','整理状态','照片数'],
    ...data.study.mistakes.map(q=>[q.createdAt?localDate(new Date(q.createdAt)):'',q.subject,q.question,q.correctAnswer,q.wrongAnswer,q.explanation,q.knowledgePoints.join('、'),q.errorReason,q.difficulty,q.source,q.pending?'待整理':'已整理',q.photos?.length||0])];
  const quote=v=>{
    const s=String(v??'');
    return '"'+(/^\s*[=+@-]/.test(s)?"'":'')+s.replaceAll('"','""')+'"';
  };
  const csv=rows.map(row=>row.map(quote).join(',')).join('\r\n');
  downloadBackup(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}),backupKinds[kind]);
}
async function exportArchive(kind){
  const blob=await studyArchive.pack(data,kind,store.mode,(i,n)=>backupStatus('正在打包照片 '+i+' / '+n));
  downloadBackup(blob,backupKinds[kind]);
  if(kind==='full'){
    const prefs=backupPrefs(),previous=prefs.last;
    prefs.last=Date.now();
    if(!save()){prefs.last=previous;throw new Error('文件已生成，但备份时间未能保存，请检查存储空间或刷新页面');}
    render();openBackup();
  }
  backupStatus('已生成'+backupKinds[kind]+'（'+byteText(blob.size)+'），请在浏览器下载列表中确认保存。');
}


// Match stable IDs so an edited note or a regraded question is never counted twice.
function incomingRows(local,source){
  const ids=new Set(local.map(row=>row.id));
  return source.filter(row=>!ids.has(row.id));
}
function previewArchive(archive,name,guest){
  const {content,kind,created,files}=archive;
  const full=kind==='full';
  const rows=[];
  if(kind!=='errors')rows.push(['学习计划',data.tasks,content.tasks],['复盘记录',data.notes,content.notes]);
  if(kind!=='study')rows.push(['错题',data.study.mistakes,content.study.mistakes]);
  if(full)rows.push(['思维导图',data.maps,content.maps],['院校',data.schools,content.schools],['个人经历',data.items,content.items]);
  let additions=0,onlyLocal=0;
  const table=rows.map(([name,local,source])=>{
    const count=incomingRows(local,source).length;
    additions+=count;
    onlyLocal+=local.length-source.length+count;
    return '<tr><td>'+name+'</td><td>'+local.length+'</td><td>'+source.length+'</td><td>'+(source.length-count)+'</td><td>'+count+'</td></tr>';
  }).join('');
  backupPreview=archive;
  backupLayout('导入预览',`
    <section class="backupOrigin"><h3>${esc(name)}</h3>
      <small>${backupKinds[kind]} · ${backupTime(created)} · ${files.size} 张照片 · 校验通过</small>
      ${guest?'<small>来源个人档案 · '+esc(content.name)+' · '+esc(content.edu)+'</small>':''}</section>
    ${cloud.namespace()&&store.mode==='mine'?`<div class="replaceWarning"><b>确认后将同步至 ${esc(cloud.email())}</b><p>${guest?'仅复制个人模式，保留原始资料。请确认这些资料属于你。':''}其他设备也会收到此次${full?'替换':'导入'}，请先核对账号和内容。</p></div>`:''}
    <table><thead><tr><th>内容</th><th>当前</th><th>导入</th><th>同 ID</th><th>新增</th></tr></thead><tbody>${table}</tbody></table>
    ${full?`<small>还包括 ${Object.keys(content.study.progress).length} 个单词进度、${Object.keys(content.study.annotations).length} 条章节批注、工作台布局和个人信息。</small>
      <div class="replaceWarning"><b>整份替换${backupMode()}的数据</b>
      <p>表中有 ${onlyLocal} 条记录仅当前空间有，恢复后将移除。同 ID 的记录以备份为准。恢复前自动保留一份本机副本，覆盖上一次的副本。另一模式不受影响。</p>
      ${archive.missing.size?'<p class="bad">本机已有 '+archive.missing.size+' 张照片丢失。副本仅保存可读内容，备份文件中的照片仍会正常恢复。</p>':''}
      <label><input type="checkbox" id="allowReplace">我已核对资料，确认替换</label></div>`:
      `<p>只添加 ${additions} 条新记录。同 ID 的记录将跳过，保留本机内容和复习进度。${kind==='study'?'关联的导图与错题需在本机已有。':''}</p>`}
    <footer>${backupButton('back','返回','outline')}${backupButton('restore',full?'确认恢复':'合并导入','primary')}</footer>`);
  const submit=backupPanel.querySelector('[data-backup=restore]');
  submit.disabled=full||!additions;
  const confirm=backupPanel.querySelector('#allowReplace');
  if(confirm)confirm.onchange=()=>{submit.disabled=!confirm.checked;};
}
async function inspectArchive(file,name,guest=false){
  backupStatus('正在校验备份文件…');
  const archive=await studyArchive.unpack(file,store.mode,(i,n)=>backupStatus('正在校验照片 '+i+' / '+n));
  archive.guest=guest;
  archive.missing=new Set();
  if(archive.kind==='full'){
    backupStatus('正在检查本机照片…');
    for(const ref of studyArchive.photos(data)){
      if(!(await readPhoto(ref.key,true))?.size)archive.missing.add(ref.key);
    }
  }
  previewArchive(archive,name,guest);
}
function rollbackProfile(missing){
  if(!missing.size)return data;
  const profile=structuredClone(data);
  for(const q of profile.study.mistakes){
    if(!q.photos?.some(p=>missing.has(p.key)))continue;
    q.photos=q.photos.filter(p=>!missing.has(p.key));
    // A caption can describe only part of an image. Keep incomplete questions
    // in the inbox for review rather than treating the text as a replacement.
    q.pending=true;
  }
  return profile;
}
async function restoreArchive(){
  const {kind,content,files}=backupPreview;
  const full=kind==='full';
  if(full&&!backupPanel.querySelector('#allowReplace')?.checked)return;
  const mode=store.mode;
  const next=structuredClone(store);
  const additions=[],obsolete=[];
  if(backupPreview.guest)next.backups[mode].guestCopied=true;
  const target=full?next[mode]=structuredClone(content):next[mode];
  let questions=[];
  if(full){
    backupStatus('正在保存恢复前的副本…');
    const blob=await studyArchive.pack(rollbackProfile(backupPreview.missing),'full',mode,(i,n)=>backupStatus('正在保存本机照片 '+i+' / '+n));
    const recovery={key:'recovery-'+id(),created:Date.now(),size:blob.size};
    additions.push({key:recovery.key,blob});
    if(backupPrefs().recovery)obsolete.push(backupPrefs().recovery);
    next.backups[mode].recovery=recovery;
    questions=target.study.mistakes;
    for(const ref of studyArchive.photos(data))obsolete.push(ref);
  }else if(kind==='study'){
    for(const k of ['tasks','notes']){
      const incoming=structuredClone(incomingRows(data[k],content[k]));
      // A learning-record export does not carry stage settings. Import as manual tasks.
      if(k==='tasks')for(const task of incoming){delete task.stageId;delete task.fixedDate;delete task.step;}
      target[k]=incoming.concat(target[k]);
    }
  }else{
    questions=structuredClone(incomingRows(data.study.mistakes,content.study.mistakes));
    target.study.mistakes=questions.concat(target.study.mistakes);
  }
  // Stage under new keys. One localStorage write publishes the new profile and
  // the rollback pointer. On failure, only the staged blobs can be discarded.
  for(const q of questions)for(const ref of q.photos||[]){
    const blob=files.get(ref.key);
    ref.key=id();
    additions.push({key:ref.key,blob});
  }
  studyArchive.validate(target,'full');
  backupStatus('正在保存数据…');
  await writePhotos(additions);
  try{persistWorkspace(next);}
  catch(e){
    await writePhotos([],additions).catch(()=>{});
    throw e;
  }
  store=next;data=store[mode];
  undoStack=[];redoStack=[];runningReview=null;errorView='all';keyword='';
  selected=today();
  if(full)page=0;
  render();
  let message=full?'恢复成功。可通过下方的本机副本回到恢复前。':'合并完成，重复记录已跳过。';
  try{await writePhotos([],obsolete);}catch{message+='旧照片未能清理。';}
  openBackup();backupStatus(message);
}
async function runBackup(work){
  if(backupBusy)return;
  backupBusy=true;
  backupPanel.setAttribute('aria-busy','true');
  backupPanel.querySelector('.backupBody').inert=true;
  try{await work();}
  catch(e){
    const message=e?.name==='Error'?e.message:e?.name==='QuotaExceededError'?'浏览器存储空间不足，无法保存':'操作失败，请检查文件和浏览器存储权限';
    backupStatus(message,true);
  }finally{
    backupBusy=false;
    backupPanel.removeAttribute('aria-busy');
    const body=backupPanel.querySelector('.backupBody');
    if(body)body.inert=false;
  }
}
backupPanel.addEventListener('click',event=>{
  const button=event.target.closest('[data-backup]');
  if(!button||backupBusy)return;
  const action=button.dataset.backup;
  if(action==='close')return backupPanel.close();
  if(action==='back')return openBackup();
  if(action==='import')return backupPanel.querySelector('#archiveFile').click();
  if(action==='forget'&&button.textContent==='移除'){button.textContent='确认移除';return;}
  runBackup(async()=>{
    if(Object.hasOwn(backupKinds,action))return exportArchive(action);
    if(action.startsWith('csv-')){
      exportTable(action.slice(4));
      return backupStatus('已生成 CSV 文件，请在浏览器下载列表中查看。');
    }
    if(action==='inspect')return inspectArchive(await readPhoto(backupPrefs().recovery.key),'恢复前的本机副本');
    if(action==='restore')return restoreArchive();
    if(action==='forget'){
      const next=structuredClone(store);
      const old=backupPrefs().recovery;
      delete next.backups[store.mode].recovery;
      persistWorkspace(next);
      delete backupPrefs().recovery;
      openBackup();
      await writePhotos([],[old]);
      backupStatus('已移除本机副本，当前数据未更改。');
    }
  });
});
backupPanel.addEventListener('change',event=>{
  const input=event.target;
  if(input.id==='archiveFile'&&input.files.length){
    const file=input.files[0];
    input.value='';
    runBackup(()=>inspectArchive(file,file.name));
  }
  if(input.id==='backupInterval'){
    const prefs=backupPrefs(),previous=prefs.interval;
    prefs.interval=Number(input.value);
    if(!save()){
      input.value=prefs.interval=previous;
      return backupStatus('未能保存设置，请检查存储空间或刷新页面',true);
    }
    render();
    backupStatus(prefs.interval?'已更新提醒间隔，打开拾阶时会检查是否到期。':'已关闭定期提醒。');
  }
});
backupPanel.addEventListener('cancel',e=>{if(backupBusy)e.preventDefault();});
backupPanel.addEventListener('close',()=>{backupPreview=null;backupPanel.innerHTML='';});

