// Photos live in IndexedDB. Only small, immutable photo references go into the plan.
const capturePanel=document.querySelector('#capture');
const viewer=document.querySelector('#fullImage');
let collection;
let database;
function photoDatabase(namespace){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('shijie-photos'+namespace,1);
    request.onupgradeneeded=()=>request.result.createObjectStore('photos');
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>resolve(request.result);
  });
}
function openPhotos(){
  if(!database){
    database=photoDatabase(cloud.namespace());
    database.catch(()=>{database=null;});
  }
  return database;
}
async function readPhoto(key,allowMissing=false,source){
  const db=source||await openPhotos();
  return new Promise((resolve,reject)=>{
    const read=db.transaction('photos').objectStore('photos').get(key);
    read.onsuccess=()=>read.result||allowMissing?resolve(read.result):reject(new Error('找不到本机图片'));
    read.onerror=()=>reject(read.error);
  });
}
async function writePhotos(added,removed=[]){
  if(!added.length&&!removed.length)return;
  const db=await openPhotos();
  await new Promise((resolve,reject)=>{
    const tx=db.transaction('photos','readwrite');
    const files=tx.objectStore('photos');
    tx.oncomplete=resolve;
    tx.onabort=()=>reject(tx.error);
    for(const photo of added)files.add(photo.blob,photo.key);
    for(const photo of removed)files.delete(photo.key);
  });
}
function showBlob(img,blob){
  const url=URL.createObjectURL(blob);
  img.onload=img.onerror=()=>URL.revokeObjectURL(url);
  img.src=url;
}
// Cover the answer in a temporary bitmap. The stored original is never overwritten.
async function frontImage(key,mask){
  const blob=await readPhoto(key);
  if(!mask)return blob;
  const canvas=await decodedPhoto(blob),ctx=canvas.getContext('2d');
  const {x,y,w,h}=JSON.parse(mask);
  ctx.fillStyle='#255b54';
  ctx.fillRect(Math.floor(x*canvas.width),Math.floor(y*canvas.height),Math.ceil(w*canvas.width)+1,Math.ceil(h*canvas.height)+1);
  return encodePhoto(canvas);
}
function maskAttr(p){
  return p?.mask?' data-cover="'+esc(JSON.stringify(p.mask))+'"':'';
}
function loadPhotoViews(root){
  root.querySelectorAll('img[data-photo]').forEach(async img=>{
    try{
      const blob=await frontImage(img.dataset.photo,img.dataset.cover);
      if(img.isConnected)showBlob(img,blob);
    }catch{img.alt='图片不可用，请重新添加';}
  });
}
function photoGroup(q,role){
  return (q.photos||[]).filter(photo=>photo.role===role).map(photo=>
    '<button type="button" class="photoView" data-preview="'+esc(photo.key)+'"><img data-photo="'+esc(photo.key)+'"'+(role==='question'?maskAttr(photo):'')+' alt="'+(role==='question'?'题目':'答案')+'照片">'+icons('zoom-in',18)+'</button>').join('');
}
function mistakeEntry(q){
  const thumb=q.photos?.find(p=>p.role==='question');
  const date=q.pending?(q.createdAt?new Date(q.createdAt).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):'待补充'):q.deferUntil>today()?q.deferUntil:localDate(new Date(q.nextReviewAt));
  const info=[q.subject,...q.knowledgePoints,q.pending?date:date<=today()?'待重做':date+' 复习'].filter(Boolean).join(' · ');
  const label=q.question||(thumb?'图片题 · '+q.photos.length+' 张':'请补充原图或题目');
  const preview=thumb?'<img data-photo="'+esc(thumb.key)+'"'+maskAttr(thumb)+' alt="题目缩略图">':'';
  const links=linkedMapNodes(q).map(n=>btn('study-node',icons('workflow',14)+esc(n.title),'mapChip',n.id)).join('');
  return `<div class="entry mistakeRow">${studyBtn(q.pending?'edit':'one',preview+'<span><small>'+esc(info)+'</small><strong>'+esc(label)+'</strong></span>','entryOpen',q.id)}
    ${q.pending?studyBtn('edit','整理','outline',q.id):iconBtn('study-edit','pencil','编辑错题',q.id)}</div>${links}`;
}
document.addEventListener('click',async event=>{
  const trigger=event.target.closest('[data-preview]');
  if(!trigger)return;
  viewer.innerHTML='<button type="button" class="exitZoom" aria-label="关闭大图">'+icons('x',22)+'</button><img alt="查看原图">';
  viewer.showModal();
  const img=viewer.querySelector('img');
  viewer.scrollTo(0,0);
  img.onclick=()=>img.classList.toggle('zoomed');
  viewer.querySelector('button').onclick=()=>viewer.close();
  try{showBlob(img,await frontImage(trigger.dataset.preview,trigger.querySelector('img').dataset.cover));}catch{img.alt='无法打开图片，请检查本机存储';}
});
const capButton=(action,text,cls='')=>'<button type="button" class="'+cls+'" data-cap="'+action+'">'+text+'</button>';
function reportCapture(text){
  $('#capStatus').textContent=text;
}
function topicOptions(){
  return data.maps.flatMap(m=>m.nodes.map(n=>({id:n.id,label:(n.parent?m.nodes[0].title+' / ':'')+n.title})));
}
function questionTopics(q,linkTo){
  const selected=new Set(linkTo?[linkTo.id]:linkedMapNodes(q).map(n=>n.id));
  return '<details class="topicPicker"><summary>关联思维导图 <small>'+selected.size+' 个节点</small></summary>'+
    '<input type="search" placeholder="查找节点" aria-label="查找节点" id="findTopic"><div>'+
    topicOptions().map(n=>'<label><input type="checkbox" data-node-ref="'+esc(n.id)+'" '+(selected.has(n.id)?'checked':'')+'>'+esc(n.label)+'</label>').join('')+'</div></details>';
}
function collectMistake(value,organize=false,linkTo=null){
  if(capturePanel.open)return;
  const old=data.study.mistakes.find(q=>q.id===value);
  const q=old||{};
  const photos=(q.photos||[]).map(p=>({...p}));
  // 从导图收题时，优先按所在分支推断科目（408 已拆成四门）。
  const branch=linkTo?(parents(linkTo)[1]||linkTo):null;
  const subject=q.subject||(branch?subjectOf(branch.title)||subjectOf(linkTo.title):'')||data.study.lastSubject||'数学';
  collection={old,photos,role:'question',selected:0,organize,busy:false,stream:null,linkTo};
  const fields=field('question','题目或标题',q.question,'textarea',true)+field('correctAnswer','正确答案',q.correctAnswer,'textarea',true)+
    field('explanation','解题思路与解析',q.explanation,'textarea',true)+
    '<details class="mistakeExtra" '+(q.wrongAnswer||q.source?'open':'')+'><summary>原错误答案与来源</summary>'+
    field('wrongAnswer','原错误答案',q.wrongAnswer,'textarea',true)+field('source','来源 / 页码',q.source,'text',true)+'</details>'+
    field('knowledgePoints','知识点（用逗号分隔）',q.knowledgePoints?.join('，'),'text',true)+
    field('errorReason','错因',q.errorReason,'text',true)+
    field('difficulty','难度',q.difficulty||'中等',['简单','中等','困难']);
  const title=old?(q.pending?'整理错题':'编辑错题'):organize?'录入错题':'快速收集';
  capturePanel.innerHTML=`<form id="collector">
    <div class="row capHeading"><h2>${icons('camera',21)}${title}</h2>${capButton('close',icons('x'),'icon')}</div>
    <div class="capBody">
      ${linkTo?'<div class="captureOrigin">'+icons('workflow',16)+'关联到「'+esc(linkTo.title)+'」</div>':''}
      <div class="row capOptions"><div class="roleSwitch">${capButton('question','题目图')}${capButton('answer','答案图')}</div></div>
      ${!old&&!organize?'<label class="splitMode"><input type="checkbox" id="splitPhotos">一图一题 · 连拍收集</label>':''}
      ${subjectChips(subject)}
      <div id="captureArea">
        <div class="mediaActions">${capButton('camera',icons('camera',20)+'拍照','takePicture')}${capButton('files',icons('images',19)+'选择图片','chooseImages')}</div>
        <small><span class="pasteHint">拖入图片或按 Ctrl + V 粘贴截图 · </span><span id="photoHint">多张图片归入同一道题</span></small>
        <input type="file" id="images" accept="image/*" multiple hidden>
        <input type="file" id="snap" accept="image/*" capture="environment" hidden>
      </div>
      <div id="cameraStage" hidden><video muted autoplay playsinline></video>
        <div class="actions">${capButton('stop','取消','outline')}${capButton('shutter',icons('camera')+'拍摄','primary')}</div>
      </div>
      <div id="photoStrip"></div><div id="photoEditor"></div>
      <div id="ocrPreview" hidden></div>
      <div class="organizeFields" ${organize?'':'hidden'}><small>题目和答案均可用图片代替文字，框选遮挡的原图也可作答案。</small>${fields}${questionTopics(q,linkTo)}</div>
    </div>
    <div class="capBottom"><div id="capStatus" role="status"></div><div class="row">
      ${old?capButton('delete',icons('trash-2',16)+'删除','danger'):capButton('close','取消','iconText')}
      <div class="actions">${!old||old.pending?capButton(organize?'pending':'details',organize?'稍后整理':'现在整理','outline'):''}
      <button type="submit" class="primary">${organize?(q.pending?'加入复习':'保存'):'存入收件箱'}</button></div>
    </div></div></form>`;
  capturePanel.querySelector('[data-cap=close]').setAttribute('aria-label','关闭收集');
  capturePanel.showModal();
  capturePanel.scrollTop=0;
  $('#collector').onsubmit=event=>{event.preventDefault();commitMistake(!collection.organize);};
  for(const input of capturePanel.querySelectorAll('input[type=file]')){
    input.onchange=()=>{
      const files=[...input.files];input.value='';
      appendPhotos(files);
    };
  }
  if($('#splitPhotos'))$('#splitPhotos').onchange=toggleSplit;
  $('#findTopic').oninput=e=>{
    const query=e.target.value.trim().toLowerCase();
    for(const row of capturePanel.querySelectorAll('.topicPicker label'))row.hidden=!row.textContent.toLowerCase().includes(query);
  };
  $('.topicPicker').onchange=()=>{
    $('.topicPicker small').textContent=capturePanel.querySelectorAll('[data-node-ref]:checked').length+' 个节点';
  };
  updateStrip();
}
function toggleSplit(){
  const s=collection,box=$('#splitPhotos');
  if(box.checked&&(s.photos.some(p=>p.role==='answer')||$('.cropping')||s.organize||!$('#ocrPreview').hidden)){
    box.checked=false;reportCapture('请先完成当前题目的整理，再开启连拍。');return;
  }
  s.split=box.checked;
  if(s.split){s.role='question';s.selected=0;}
  $('#photoHint').textContent=s.split?'一张图片存为一道待整理的题，可连续拍摄或多选图片':'多张图片归入同一道题';
  for(const el of capturePanel.querySelectorAll('[data-cap=answer],[data-cap=details]'))el.hidden=s.split;
  $('[data-cap=stop]').textContent=s.split?'完成拍摄':'取消';
  reportCapture('');updateStrip();
}
function lockCapture(busy){
  collection.busy=busy;
  for(const el of capturePanel.querySelectorAll('button, input, select, textarea'))el.disabled=busy;
}
function stopCamera(state){
  state.request=null;
  state.stream?.getTracks().forEach(track=>track.stop());
  state.stream=null;
  if(state===collection){
    $('#cameraStage video').srcObject=null;
    $('#cameraStage').hidden=true;
    $('#captureArea').hidden=false;
  }
}
function closeCapture(){
  stopCamera(collection);
  collection=null;
  capturePanel.close();
  capturePanel.replaceChildren();
}
capturePanel.addEventListener('cancel',event=>{
  event.preventDefault();
  if(!collection.busy)closeCapture();
});
async function startCamera(){
  const state=collection;
  reportCapture('');
  if(!state.split&&matchMedia('(pointer:coarse)').matches||!navigator.mediaDevices?.getUserMedia){
    $('#snap').click();
    return;
  }
  const request=Symbol();
  state.request=request;
  $('#cameraStage').hidden=false;
  $('#captureArea').hidden=true;
  const video=$('#cameraStage video');
  try{
    const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:2560},height:{ideal:1920}}});
    if(state.request!==request){stream.getTracks().forEach(t=>t.stop());return;}
    state.stream=stream;
    video.srcObject=stream;
    await video.play();
  }catch(error){
    if(state.request!==request)return;
    stopCamera(state);
    reportCapture(error.name==='NotAllowedError'?'相机权限未开启，可以选择图片或粘贴截图。':'未能打开摄像头，请检查设备，或改用选择图片。');
  }
}
function drawSource(source,width,height){
  const scale=Math.min(1,2560/Math.max(width,height));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(width*scale));
  canvas.height=Math.max(1,Math.round(height*scale));
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='white';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(source,0,0,canvas.width,canvas.height);
  return canvas;
}
function encodePhoto(canvas){
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('无法处理图片')),'image/jpeg',0.94));
}
async function decodedPhoto(file){
  const image=new Image();
  const url=URL.createObjectURL(file);
  try{
    image.src=url;
    await image.decode();
    return drawSource(image,image.naturalWidth,image.naturalHeight);
  }finally{URL.revokeObjectURL(url);}
}
async function appendPhotos(files,frame){
  const state=collection;
  if(!state||state.busy||!files.length&&!frame)return;
  if(!state.split||!frame)stopCamera(state);
  lockCapture(true);
  reportCapture('正在处理图片…');
  const start=state.photos.length;
  let failed=0;
  for(const file of frame?[null]:files){
    try{
      if(file&&(!file.type.startsWith('image/')||file.type==='image/svg+xml'))throw new Error();
      const canvas=frame||await decodedPhoto(file);
      state.photos.push({role:state.role,key:id(),blob:await encodePhoto(canvas)});
    }catch{failed++;}
  }
  if(state.photos.length>start)state.selected=start;
  reportCapture(failed?failed+' 张图片无法读取，请尝试 JPG 或 PNG 格式。':'');
  updateStrip();
  lockCapture(false);
}
function updateStrip(){
  const {photos,role,selected,split}=collection;
  if($('#splitPhotos'))$('#collector [type=submit]').textContent=split?'存入收件箱 · '+photos.length+' 题':collection.organize?'加入复习':'存入收件箱';
  for(const name of ['question','answer']){
    const count=photos.filter(p=>p.role===name).length;
    const tab=capturePanel.querySelector('[data-cap='+name+']');
    tab.textContent=(name==='question'?'题目图':'答案图')+(count?' '+count:'');
    tab.setAttribute('aria-pressed',name===role);
  }
  $('#photoStrip').innerHTML=photos.map((p,i)=>p.role===role?
    capButton('select-'+i,'<img alt="第 '+(i+1)+' 张图片">',selected===i?'active':''):'').join('');
  $('#photoStrip').querySelectorAll('button').forEach(async button=>{
    const p=photos[Number(button.dataset.cap.split('-')[1])];
    try{
      const file=p.blob||await readPhoto(p.key);
      if(button.isConnected)showBlob(button.firstChild,file);
    }catch{button.firstChild.alt='缺图';}
  });
  drawEditor();
}
async function drawEditor(){
  const state=collection;
  const photo=state.photos[state.selected];
  const area=$('#photoEditor');
  area.innerHTML='';
  if(!photo||photo.role!==state.role)return;
  area.innerHTML=`<div class="frame"><canvas aria-label="照片预览"></canvas><div class="cropBox" hidden></div></div>
   <div class="editTools">${capButton('crop',icons('crop',16)+'裁剪')}${capButton('rotate',icons('rotate-cw',16)+'旋转')}
   ${photo.original?capButton('restore',icons('rotate-ccw',16)+'还原'):''}
   ${photo.role==='question'?capButton(photo.mask?'unmask':'mask',photo.mask?'取消遮挡':'遮挡答案'):''}
   ${state.split?'':capButton('recognize','识别文字','readText')+capButton('swap',icons('arrow-left-right',16)+(photo.role==='question'?'转为答案':'转为题目'))}
   ${capButton('remove',icons('trash-2',16)+'移除')}</div>`;
  const canvas=area.querySelector('canvas');
  try{
    const source=await decodedPhoto(photo.blob||await readPhoto(photo.key));
    if(!canvas.isConnected)return;
    canvas.width=source.width;canvas.height=source.height;
    canvas.getContext('2d').drawImage(source,0,0);
    canvas.dataset.ready='1';
    if(photo.mask){
      const {x,y,w,h}=photo.mask;
      const overlay=document.createElement('div');overlay.className='maskDemo';
      Object.assign(overlay.style,{left:x*100+'%',top:y*100+'%',width:w*100+'%',height:h*100+'%'});
      canvas.parentNode.append(overlay);
    }
  }catch{
    if(canvas.isConnected)reportCapture('本机无法读取这张图片，请移除后重新添加。');
  }
}
function beginCrop(mask=false){
  collection.masking=mask;collection.crop=null;
  const frame=$('#photoEditor .frame');
  const canvas=frame.querySelector('canvas');
  if(!canvas.dataset.ready)return;
  const box=frame.querySelector('.cropBox');
  const tools=$('.editTools');
  tools.innerHTML=capButton('discard','取消')+capButton('apply',icons('check',16)+(mask?'确认遮挡':'完成裁剪'),'cropDone');
  frame.classList.add('cropping');
  reportCapture(mask?'拖出答案范围，重做时会遮住这部分。':'在图片上拖出要保留的区域，重新拖动可调整。');
  let start;
  function position(event){
    const bounds=canvas.getBoundingClientRect();
    const clamp=n=>Math.max(0,Math.min(n,1));
    return {x:clamp((event.clientX-bounds.left)/bounds.width),y:clamp((event.clientY-bounds.top)/bounds.height)};
  }
  frame.onpointerdown=event=>{
    frame.setPointerCapture(event.pointerId);
    start=position(event);
    collection.crop=null;
    box.hidden=true;
  };
  frame.onpointermove=event=>{
    if(!start)return;
    const point=position(event);
    const x=Math.min(start.x,point.x),y=Math.min(start.y,point.y);
    const w=Math.abs(start.x-point.x),h=Math.abs(start.y-point.y);
    Object.assign(box.style,{left:x*100+'%',top:y*100+'%',width:w*100+'%',height:h*100+'%'});
    box.hidden=false;
    collection.crop={x,y,w,h};
  };
  frame.onpointerup=frame.onpointercancel=()=>{start=null;};
}
async function changePhoto(rotate){
  const canvas=$('#photoEditor canvas');
  if(!canvas?.dataset.ready||collection.busy)return;
  const target=document.createElement('canvas');
  const ctx=target.getContext('2d');
  if(rotate){
    target.width=canvas.height;target.height=canvas.width;
    ctx.translate(target.width,0);
    ctx.rotate(Math.PI/2);
    ctx.drawImage(canvas,0,0);
  }else{
    const region=collection.crop;
    if(!region||region.w*canvas.width<8||region.h*canvas.height<8){
      reportCapture('请先在图片上拖出裁剪范围。');return;
    }
    if(collection.masking){
      collection.photos[collection.selected].mask=region;
      collection.crop=null;updateStrip();reportCapture('重做时将隐藏框选区域，查看答案后显示原图。');return;
    }
    target.width=Math.round(region.w*canvas.width);target.height=Math.round(region.h*canvas.height);
    ctx.drawImage(canvas,-Math.round(region.x*canvas.width),-Math.round(region.y*canvas.height));
  }
  lockCapture(true);
  try{
    const photo=collection.photos[collection.selected];
    const blob=await encodePhoto(target);
    photo.original||={blob:photo.blob,key:photo.key,mask:photo.mask};
    delete photo.mask;
    photo.blob=blob;
    photo.key=id();
    collection.crop=null;
    updateStrip();
    reportCapture('');
  }catch{reportCapture('图片处理失败，原图仍可用。');}
  finally{lockCapture(false);}
}

async function commitMistake(pending,remove=false){
  const state=collection;
  if(!state||state.busy)return;
  if(!remove&&!$('#ocrPreview').hidden){reportCapture('请先追加识别文字或放弃本次识别。');$('#ocrPreview').scrollIntoView({block:'center'});return;}
  if(!remove&&$('.cropping')){reportCapture('请先完成或取消裁剪。');return;}
  if(state.split&&state.stream)stopCamera(state);
  if(!remove&&!$('#cameraStage').hidden){reportCapture('请先拍摄照片或退出相机。');return;}
  const form=new FormData($('#collector'));
  const fields=Object.fromEntries([...form.entries()].map(([k,v])=>[k,v.trim()]));
  if(!remove&&!fields.question&&!state.photos.some(p=>p.role==='question')){
    reportCapture('请先添加题目图或输入题目。');return;
  }
  if(!remove&&!pending&&!fields.correctAnswer&&!state.photos.some(p=>p.role==='answer'||p.mask)){
    reportCapture('请填写正确答案或添加答案图。也可以选择稍后整理。');return;
  }
  const study=data.study;
  const items=study.mistakes;
  const old=state.old;
  const current={...old,...fields,pending,id:old?.id||id(),streak:old?.streak||0,createdAt:old?.createdAt||Date.now(),
    nextReviewAt:old&&!old.pending?old.nextReviewAt:Date.now(),
    knowledgePoints:fields.knowledgePoints.split(/[,，、]/).map(s=>s.trim()).filter(Boolean),
    photos:state.photos.map(({key,role,mask})=>mask?{key,role,mask}:{key,role})};
  const incoming=state.split?current.photos.map(photo=>({...current,id:id(),photos:[photo]})):[current];
  const updated=remove?items.filter(q=>q!==old):old?items.map(q=>q===old?current:q):[...incoming,...items];
  const added=remove?[]:state.photos.filter(p=>p.blob);
  const removed=(old?.photos||[]).filter(p=>remove||!current.photos.some(photo=>photo.key===p.key));
  const selectedTopics=new Set([...capturePanel.querySelectorAll('[data-node-ref]:checked')].map(el=>el.dataset.nodeRef));
  const touched=data.maps.flatMap(m=>m.nodes).filter(n=>selectedTopics.has(n.id)||old&&n.links.includes(old.id));
  const beforeLink=touched.length?mapSnapshot():null;
  const previousLinks=touched.map(n=>n.links);
  lockCapture(true);
  try{
    // Write new files first; reclaim old files only after the new metadata is durable.
    await writePhotos(added);
    const previous=data.study;
    data.study={...study,mistakes:updated,lastSubject:remove?study.lastSubject:fields.subject};
    for(const node of touched){
      const keep=node.links.filter(k=>k!==old?.id);
      node.links=remove||!selectedTopics.has(node.id)?keep:[...keep,...incoming.map(q=>q.id)];
    }
    if(!save()){
      touched.forEach((n,i)=>n.links=previousLinks[i]);
      data.study=previous;
      await writePhotos([],added);
      throw new Error('storage');
    }
  }catch{
    lockCapture(false);
    reportCapture('保存失败，请检查浏览器存储权限或剩余空间。图片仍在这里，可以重试。');
    return;
  }
  if(beforeLink){
    if(remove){undoStack=[];redoStack=[];}else remember(beforeLink);
    if(mapPanel.open){drawMap();renderInspector();}
  }
  closeCapture();
  writePhotos([],removed).catch(()=>toast('记录已保存，旧图片清理失败'));
  keyword='';
  errorView=pending?'inbox':'all';
  render();
  if(studyPanel.open)errorsHome();
  toast(remove?'已删除':state.split?'已分成 '+incoming.length+' 道题，存入收件箱':pending?'已存入错题收件箱':'已保存到错题本');
}
capturePanel.addEventListener('click',e=>{
  const button=e.target.closest('[data-cap]');
  if(!button||!collection||collection.busy)return;
  const action=button.dataset.cap;
  const s=collection;
  if(action==='close')return closeCapture();
  if(action==='delete'){
    if(button.dataset.confirm)return commitMistake(false,true);
    button.dataset.confirm='1';button.textContent='确认删除';return;
  }
  if($('.cropping')&&!['apply','discard'].includes(action)){
    reportCapture('请先完成或取消裁剪。');return;
  }
  if(action==='details'){
    if($('#splitPhotos'))$('.splitMode').hidden=true;
    s.organize=true;
    $('.organizeFields').hidden=false;
    button.dataset.cap='pending';
    button.textContent='稍后整理';
    $('#collector button[type=submit]').textContent='加入复习';
    $('.organizeFields').scrollIntoView({block:'center'});return;
  }
  if(action==='pending')return commitMistake(true);
  if(action==='files')return $('#images').click();
  if(action==='camera')return startCamera();
  if(action==='stop')return stopCamera(s);
  if(action==='shutter'){
    const video=$('#cameraStage video');
    if(!video.videoWidth){reportCapture('正在准备摄像头，请稍候。');return;}
    return appendPhotos([],drawSource(video,video.videoWidth,video.videoHeight));
  }
  if(action==='mask')return beginCrop(true);
  if(action==='unmask'){delete s.photos[s.selected].mask;reportCapture('');return updateStrip();}
  if(action==='recognize'){
    if(!$('#ocrPreview').hidden){reportCapture('请先校对或放弃上一张的识别结果。');$('#ocrPreview').scrollIntoView({block:'center'});return;}
    return recognizePhoto();
  }
  if(action==='crop'||action==='rotate'){
    if(s.photos[s.selected].mask){reportCapture('请先取消遮挡，调整图片后重新框选。');return;}
    if(action==='crop')return beginCrop();
  }
  if(action==='apply'||action==='rotate')return changePhoto(action==='rotate');
  if(action==='restore'){
    const photo=s.photos[s.selected];
    Object.assign(photo,photo.original);
    delete photo.original;
    updateStrip();
    return;
  }
  if(action==='remove')s.photos.splice(s.selected,1);
  if(action==='swap'){
    const photo=s.photos[s.selected];delete photo.mask;
    photo.role=s.role==='question'?'answer':'question';
    if(photo.original)delete photo.original.mask;
  }
  if(['answer','question'].includes(action))s.role=action;
  s.selected=action.startsWith('select-')?Number(action.slice(7)):s.photos.findIndex(p=>p.role===s.role);
  if(action==='discard'){s.crop=null;s.selected=Number($('#photoStrip .active').dataset.cap.slice(7));}
  reportCapture('');
  updateStrip();
});
function receiveImages(event,source){
  if(!source||(!capturePanel.open&&document.querySelector('#stagePanel[open],#knowledge[open]'))||viewer.open||modal.open||backupPanel.open||appPanel.open||cloudPanel.open||editing)return;
  const images=[...source.files].filter(file=>file.type.startsWith('image/'));
  if(!images.length)return;
  const canCollect=studyPanel.open?activeTool==='errors'&&$('#studySearch'):page===0;
  if(!capturePanel.open&&(!canCollect||mapPanel.open||reviewPanel.open))return;
  event.preventDefault();
  if(!capturePanel.open)collectMistake();
  if($('.cropping')){reportCapture('请先完成或取消裁剪。');return;}
  appendPhotos(images);
}
document.addEventListener('paste',e=>receiveImages(e,e.clipboardData));
document.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault();});
document.addEventListener('drop',e=>{
  if(e.dataTransfer.types.includes('Files'))e.preventDefault();
  receiveImages(e,e.dataTransfer);
});

// OCR runs on the device. Only versioned static files are fetched, never the image.
const ocrAssets=[
  [
    "tesseract.min.js",
    "sha256-EP/3hIQGd1nEMCigKnLXbQuQ6xcwK7I7WKnsVBC8kos="
  ],
  [
    "worker.min.js",
    "sha256-mFZZhSb0CZziOBCwC8X16yRsvEiRlB1ZeKmDxIC5xpA="
  ],
  [
    "tesseract-core-lstm.wasm.js",
    "sha256-d1o1328q4QDgJglEPmvVyvzQeYPdYXVFTKSkMqdzBoc="
  ],
  [
    "chi_sim.traineddata.gz",
    "sha256-uKI/EMfeUAiR60WKitycxYq38kLwi30Un16a6krV23w="
  ],
  [
    "eng.traineddata.gz",
    "sha256-RbTLNGckrBd08cNvQvGCuIe82yjr5j5v/5CsQfP8/5E="
  ]
];
async function ocrFile([name,integrity],signal){
  const path='vendor/'+name;
  const url=new URL(path,location.href);
  const cache=await window.caches?.open('shijie-ocr-v1').catch(()=>null);
  const tag=new Request(url.href+'?integrity='+encodeURIComponent(integrity));
  const cached=await cache?.match(tag);
  if(cached){
    const bytes=await cached.arrayBuffer();
    const actual=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))));
    if('sha256-'+actual===integrity)return new Uint8Array(bytes);
  }
  // A running legacy launcher has a fixed file list. Probe it before the
  // integrity-checked fetch, since missing responses never pass that check.
  let source=url;
  if(url.hostname==='127.0.0.1'){
    const check=await fetch(url,{method:'HEAD',signal,credentials:'omit'});
    if(check.status===404)source=new URL(path,'https://swiftskiff.github.io/shijie/');
  }
  const res=await fetch(source,{integrity,signal,credentials:'omit',referrerPolicy:'no-referrer'});
  if(!res.ok)throw new Error('OCR assets unavailable');
  const bytes=await res.arrayBuffer();
  if(cache)await cache.put(tag,new Response(bytes)).catch(()=>{});
  return new Uint8Array(bytes);
}
async function readPrint(canvas,signal,progress){
  const urls=[];
  const js=bytes=>{
    const url=URL.createObjectURL(new Blob([bytes],{type:'text/javascript'}));
    urls.push(url);return url;
  };
  let worker;
  try{
    let loaded=0;
    const files=await Promise.all(ocrAssets.map(async asset=>{
      const bytes=await ocrFile(asset,signal);
      progress('准备识别组件 '+(++loaded)+' / '+ocrAssets.length);
      return bytes;
    }));
    if(signal.aborted)return '';
    if(!window.Tesseract){
      await new Promise((resolve,reject)=>{
        const script=document.createElement('script');
        script.src=js(files[0]);
        script.onload=()=>{script.remove();resolve();};
        script.onerror=()=>{script.remove();reject(new Error('OCR init'));};
        document.head.append(script);
      });
    }
    progress('正在加载中英文模型…');
    worker=await Tesseract.createWorker([{code:'chi_sim',data:files[3]},{code:'eng',data:files[4]}],1,{
      workerPath:js(files[1]),workerBlobURL:false,corePath:js(files[2])+'#core.js',
      cacheMethod:'none',errorHandler:()=>{},
      logger:m=>{if(m.status==='recognizing text')progress('正在识别 '+Math.round(m.progress*100)+'%');}
    });
    if(signal.aborted)return '';
    signal.addEventListener('abort',()=>worker.terminate(),{once:true});
    const result=await worker.recognize(canvas);
    return result.data.text.trim().replace(/([\u4e00-\u9fff]) +(?=[\u4e00-\u9fff])/g,'$1');
  }finally{
    if(worker&&!signal.aborted)await worker.terminate();
    urls.forEach(url=>URL.revokeObjectURL(url));
  }
}
async function recognizePhoto(){
  const state=collection,canvas=$('#photoEditor canvas');
  if(!canvas?.dataset.ready)return;
  const box=$('#ocrPreview');
  const ctrl=new AbortController();
  reportCapture('');lockCapture(true);
  box.hidden=false;
  box.innerHTML='<span role="status">首次使用需下载约 9 MB，图片在本机识别。</span><button type="button">取消</button>';
  box.scrollIntoView({block:'nearest'});
  const label=box.querySelector('span');
  const abort=()=>{ctrl.abort();box.hidden=true;box.replaceChildren();lockCapture(false);};
  box.querySelector('button').onclick=abort;
  const timeout=setTimeout(()=>{abort();reportCapture('识别超时，请检查网络或裁剪图片后重试。');},90000);
  ctrl.signal.addEventListener('abort',()=>clearTimeout(timeout));
  try{
    const region=state.photos[state.selected]?.mask;
    let source=canvas;
    if(region){
      source=drawSource(canvas,canvas.width,canvas.height);
      const ctx=source.getContext('2d');
      ctx.fillStyle='white';
      ctx.fillRect(region.x*canvas.width,region.y*canvas.height,region.w*canvas.width,region.h*canvas.height);
    }
    const text=await readPrint(source,ctrl.signal,status=>label.textContent=status);
    if(ctrl.signal.aborted)return;
    if(!text)throw new Error('empty');
    box.innerHTML='<strong>校对识别结果</strong><small>请核对数字与公式，原图仍会保留。</small>'+
      '<textarea aria-label="识别结果" rows="4">'+esc(text)+'</textarea><div><select aria-label="识别文字写入位置">'+
      '<option value="question">题目</option><option value="correctAnswer">正确答案</option><option value="explanation">解析</option></select>'+
      '<button type="button">放弃</button><button type="button" class="outline">追加文字</button></div>';
    const target=box.querySelector('select');
    target.value=state.role==='answer'?'correctAnswer':'question';
    const [discard,insert]=box.querySelectorAll('button');
    discard.onclick=()=>{box.hidden=true;box.replaceChildren();reportCapture('');};
    insert.onclick=()=>{
      const input=$('#collector').elements[target.value];
      const result=[input.value.trim(),box.querySelector('textarea').value.trim()].filter(Boolean).join('\n');
      if(result.length>input.maxLength){reportCapture('文字超过 '+input.maxLength+' 字，请精简后再追加。');return;}
      input.value=result;discard.onclick();
      if(!state.organize)$('[data-cap=details]').click();
      input.focus();input.scrollIntoView({block:'center'});
    };
    box.scrollIntoView({block:'center'});
  }catch(e){
    if(ctrl.signal.aborted)return;
    box.hidden=true;
    reportCapture(e.message==='empty'?'没有识别到文字，请裁剪后再试。':'未能启动识别，请检查网络或更换浏览器。图片已保留。');
  }finally{
    clearTimeout(timeout);
    if(!ctrl.signal.aborted&&state===collection)lockCapture(false);
  }
}
