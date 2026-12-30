const mapPanel=document.querySelector('#mindmap');
const levels=['未学习','不会','模糊','掌握'];
const branchIcons=['network','cpu','monitor','waypoints'];
const mapColors=['#ad7c41','#597f9d','#478878','#8a77a1'];
const narrowMap=matchMedia('(max-width: 780px) and (orientation: portrait)');
let currentNode,view,quiz,gesture,lastMapMode;
let undoStack=[],redoStack=[];
const mapBook=()=>data.maps.find(m=>m.id===data.activeMap);
const mapNode=key=>mapBook().nodes.find(n=>n.id===key);
const selectedNode=()=>mapNode(currentNode);
const childrenOf=node=>mapBook().nodes.filter(n=>n.parent===node.id);
const linkedMapNodes=q=>data.maps.flatMap(m=>m.nodes.filter(n=>n.links.includes(q.id)));
const linkedQuestions=n=>data.study.mistakes.filter(q=>n.links.includes(q.id));
function makeNode(title,parent=null,x=0,y=0){
  return {id:id(),title,parent,x,y,links:[],level:0,cue:'',note:'',fold:false};
}
function prepareMaps(profile){
  if(profile.maps?.length)return;
  const root=makeNode('408 计算机基础');
  const names=['数据结构','计算机组成原理','操作系统','计算机网络'];
  const branches=names.map((name,i)=>makeNode(name,root.id,i%2?260:-260,i<2?-88:88));
  profile.maps=[{id:id(),nodes:[root,...branches]}];
  profile.activeMap=profile.maps[0].id;
}
function descendants(node){
  return childrenOf(node).flatMap(child=>[child,...descendants(child)]);
}
function parents(node){
  const path=[];
  while(node.parent){
    node=mapNode(node.parent);
    path.unshift(node);
  }
  return path;
}
function visibleNodes(node=mapBook().nodes[0]){
  return [node,...(node.fold?[]:childrenOf(node).flatMap(visibleNodes))];
}
function mapSnapshot(){
  return structuredClone({maps:data.maps,activeMap:data.activeMap,currentNode});
}
function remember(state=mapSnapshot()){
  undoStack.push(state);
  if(undoStack.length>40)undoStack.shift();
  redoStack=[];
}
function restoreMap(from,to){
  if(!from.length)return;
  to.push(mapSnapshot());
  const snapshot=from.pop();
  data.maps=snapshot.maps;data.activeMap=snapshot.activeMap;
  currentNode=snapshot.currentNode;
  updateMap(true);
}
function persistMap(){
  const saved=save();
  const hint=$('#mapMessage');
  if(hint)hint.textContent=saved?'已保存到本机':'本机存储已满，修改暂未保存';
  if($('#mapUndo')){
    $('#mapUndo').disabled=!undoStack.length;
    $('#mapRedo').disabled=!redoStack.length;
  }
}
function openMap(nodeId){
  if(studyPanel.open)studyPanel.close();
  if(lastMapMode!==store.mode){undoStack=[];redoStack=[];lastMapMode=store.mode;}
  const book=data.maps.find(m=>m.nodes.some(n=>n.id===nodeId));
  if(book)data.activeMap=book.id;
  currentNode=book?nodeId:mapBook().nodes[0].id;
  parents(selectedNode()).forEach(p=>p.fold=false);
  quiz=null;gesture=null;
  mapPanel.innerHTML=`<div class="mapHead">
    <div class="mapTitle"><i>${icons('workflow',22)}</i><select id="bookshelf" aria-label="切换导图"></select>${mapButton('new','plus','新建导图')}</div>
    <div class="mapCommands"><small id="mapMessage"></small>
      <button type="button" data-map="test" class="primary">${icons('brain',18)}回忆自测</button>
      ${mapButton('close','x','关闭导图')}</div></div>
    <div class="mapBody">
      <section id="mapStage">
        <div id="world"><svg class="branches" width="1" height="1" aria-hidden="true"></svg><div id="topics"></div></div>
        <div class="mapTools">
          <div class="floatBar history">${mapButton('undo','undo-2','撤销','mapUndo')}${mapButton('redo','redo-2','重做','mapRedo')}</div>
          <div class="floatBar">${mapButton('arrange','workflow','自动排版')}${mapButton('foldAll','fold-horizontal','折叠分支')}${mapButton('expandAll','unfold-horizontal','展开全部')}</div>
          <div class="floatBar mapFind">${icons('search',16)}<input placeholder="查找节点" aria-label="查找节点" id="nodeSearch" autocomplete="off"><div id="nodeResults"></div></div>
        </div>
        <div class="mapBottom">
          <div class="legend">${levels.map((v,i)=>'<span><i class="dot level'+i+'"></i>'+v+'</span>').join('')}</div>
          <div class="floatBar">${mapButton('smaller','minus','缩小')}<span id="zoomText"></span>${mapButton('larger','plus','放大')}${mapButton('fit','focus','适应画布')}</div>
        </div>
      </section>
      <section id="nodeInfo"></section>
    </div>`;
  if(!mapPanel.open)mapPanel.showModal();
  $('#mapStage').tabIndex=-1;
  $('#mapStage').focus();
  updateMap(true);
  $('#mapStage').addEventListener('wheel',wheelMap,{passive:false});
  bindMapGestures($('#mapStage'));
}
function mapButton(action,icon,title,elementId=''){
  return '<button type="button" class="icon" data-map="'+action+'" title="'+title+'" aria-label="'+title+'" '+(elementId?'id="'+elementId+'"':'')+'>'+icons(icon)+'</button>';
}
function updateMap(fit=false){
  $('#bookshelf').innerHTML=data.maps.map(m=>'<option value="'+m.id+'" '+(m.id===data.activeMap?'selected':'')+'>'+esc(m.nodes[0].title)+'</option>').join('');
  $('#bookshelf').disabled=!!quiz;
  mapPanel.classList.toggle('testing',!!quiz);
  $('#nodeSearch').value='';
  $('#nodeResults').innerHTML='';
  drawMap();
  renderInspector();
  if(fit)fitMap();
  persistMap();
}
function transformMap(){
  $('#world').style.transform='translate('+view.x+'px,'+view.y+'px) scale('+view.scale+')';
  $('#zoomText').textContent=Math.round(view.scale*100)+'%';
}
// Rotate the same logical tree into the tall phone viewport without rewriting saved positions.
function projected(node){
  return narrowMap.matches?{x:node.y*1.7,y:node.x*.43}:node;
}
function fitMap(){
  const stage=$('#mapStage');
  const nodes=visibleNodes().map(projected);
  const pad=narrowMap.matches?82:122;
  const left=Math.min(...nodes.map(n=>n.x))-pad;
  const right=Math.max(...nodes.map(n=>n.x))+pad;
  const top=Math.min(...nodes.map(n=>n.y))-55;
  const bottom=Math.max(...nodes.map(n=>n.y))+55;
  const scale=Math.max(.2,Math.min(1.15,(stage.clientWidth-14)/(right-left),(stage.clientHeight-100)/(bottom-top)));
  view={x:stage.clientWidth/2-(left+right)*scale/2,y:stage.clientHeight/2-(top+bottom)*scale/2,scale};
  transformMap();
}
function zoom(factor,x=$('#mapStage').clientWidth/2,y=$('#mapStage').clientHeight/2){
  const scale=Math.max(.2,Math.min(2.5,view.scale*factor));
  view.x=x+(view.x-x)*scale/view.scale;
  view.y=y+(view.y-y)*scale/view.scale;
  view.scale=scale;
  transformMap();
}
function wheelMap(event){
  if(event.target.closest('.mapTools'))return;
  event.preventDefault();
  const rect=$('#mapStage').getBoundingClientRect();
  zoom(event.deltaY<0?1.12:1/1.12,event.clientX-rect.left,event.clientY-rect.top);
}
function centerNode(node){
  const point=projected(node);
  view.scale=Math.max(1,view.scale);
  view.x=$('#mapStage').clientWidth/2-point.x*view.scale;
  view.y=$('#mapStage').clientHeight/2-point.y*view.scale;
  transformMap();
}
function drawMap(){
  const visible=visibleNodes();
  const root=visible[0];
  const branches=childrenOf(root);
  const lines=[];
  const path=quiz?parents(selectedNode()):[];
  $('#topics').innerHTML=visible.map(node=>{
    const parent=mapNode(node.parent);
    const branch=parents(node)[1]||node;
    const index=branches.indexOf(branch)%mapColors.length;
    const color=mapColors[index]||'#34443e';
    const count=childrenOf(node).length;
    const mistakes=linkedQuestions(node).length;
    const active=node.id===currentNode;
    const hidden=quiz&&!path.includes(node)&&!(active&&quiz.revealed);
    const point=projected(node);
    if(parent){
      const start=projected(parent);
      const midX=(start.x+point.x)/2,midY=(start.y+point.y)/2;
      const bend=narrowMap.matches?`${start.x} ${midY} ${point.x} ${midY}`:`${midX} ${start.y} ${midX} ${point.y}`;
      lines.push(`<path d="M${start.x} ${start.y} C${bend} ${point.x} ${point.y}" fill="none" stroke="${color}" stroke-width="${parent===root?3:2}" opacity=".7"/>`);
    }
    const symbol=node===root?'brain':parent===root?branchIcons[index]:null;
    return `<div class="mapNode ${parent?'':'rootNode'} ${active?'isActive':''} ${node.x<0?'leftNode':''}"
      style="--branch:${color};left:${point.x}px;top:${point.y}px" data-node="${node.id}">
      <button class="nodeFace" title="${hidden?'回忆知识点':esc(node.title)}">
        ${symbol?icons(symbol,19):''}<span>${hidden?'？':esc(node.title)}</span>
        ${!hidden&&mistakes?'<b>'+icons('notebook-tabs',12)+mistakes+'</b>':''}
        ${node!==root||node.level?'<i class="dot level'+node.level+'"></i>':''}
      </button>
      ${count&&!quiz?'<button class="foldNode" title="'+(node.fold?'展开':'折叠')+'" data-map="fold">'+(node.fold?count:icons('minus',13))+'</button>':''}
    </div>`;
  }).join('');
  $('.branches').innerHTML=lines.join('');
}
function bindMapGestures(stage){
  const points=new Map();
  function pair(){
    const [a,b]=points.values(),r=stage.getBoundingClientRect();
    return {x:(a.x+b.x)/2-r.left,y:(a.y+b.y)/2-r.top,d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
  }
  function cancelDrag(){
    if(!gesture?.moved||!gesture.node)return;
    for(const {n,x,y} of gesture.group)Object.assign(n,{x,y});
    drawMap();
  }
  stage.onpointerdown=e=>{
    if(e.button!==0||points.size>=2||e.target.closest('.mapTools,.mapBottom,.foldNode'))return;
    stage.setPointerCapture(e.pointerId);
    const point={x:e.clientX,y:e.clientY};
    points.set(e.pointerId,point);
    if(points.size===2){
      // Restore the original positions if a second finger joins a node drag.
      cancelDrag();
      gesture={pinch:pair(),start:{...view}};
      return;
    }
    const node=!quiz&&mapNode(e.target.closest('[data-node]')?.dataset.node);
    const group=node?[node,...descendants(node)].map(n=>({n,x:n.x,y:n.y})):[];
    gesture={point,node,group,start:{...view}};
  };
  stage.onpointermove=e=>{
    if(!points.has(e.pointerId))return;
    points.set(e.pointerId,{x:e.clientX,y:e.clientY});
    const {pinch,start,point,node,group}=gesture;
    if(pinch){
      const p=pair();
      const scale=Math.max(.2,Math.min(2.5,start.scale*p.d/pinch.d));
      view={scale,x:p.x+(start.x-pinch.x)*scale/start.scale,y:p.y+(start.y-pinch.y)*scale/start.scale};
      transformMap();return;
    }
    const dx=e.clientX-point.x,dy=e.clientY-point.y;
    if(!gesture.moved&&Math.hypot(dx,dy)<(e.pointerType==='touch'?9:5))return;
    if(node&&!gesture.moved)gesture.before=mapSnapshot();
    gesture.moved=true;
    if(node){
      for(const item of group){
        item.n.x=item.x+(narrowMap.matches?dy/.43:dx)/view.scale;
        item.n.y=item.y+(narrowMap.matches?dx/1.7:dy)/view.scale;
      }
      drawMap();
    }else{
      view.x=start.x+dx;view.y=start.y+dy;transformMap();
    }
  };
  stage.onpointerup=stage.onpointercancel=stage.onlostpointercapture=e=>{
    if(!points.delete(e.pointerId))return;
    if(points.size){
      gesture={point:points.values().next().value,start:{...view}};
      return;
    }
    if(e.type!=='pointerup')cancelDrag();
    else if(gesture.node){
      if(gesture.moved)remember(gesture.before);
      currentNode=gesture.node.id;
      updateMap();
      $('#nodeInfo').scrollTop=0;
    }
    gesture=null;
  };
}
// Lay out the two sides independently. Each expanded subtree reserves its leaf height.
function arrange(){
  const root=mapBook().nodes[0];
  root.x=root.y=0;
  function measure(n){
    const kids=childrenOf(n);
    return {node:n,kids:kids.map(measure)};
  }
  function height(t){
    if(t.height)return t.height;
    t.height=t.node.fold||!t.kids.length?1:t.kids.reduce((s,c)=>s+height(c),0);
    return t.height;
  }
  function place(list,sign,x,y){
    const size=list.reduce((s,t)=>s+height(t),0);
    const spacing=x===260?145:94;
    let cursor=y-size*spacing/2;
    for(const tree of list){
      const h=height(tree)*spacing;
      tree.node.x=sign*x;tree.node.y=cursor+h/2;
      place(tree.kids,sign,x+240,tree.node.y);
      cursor+=h;
    }
  }
  const trees=childrenOf(root).map(measure);
  place(trees.filter((_,i)=>i%2===0),-1,260,0);
  place(trees.filter((_,i)=>i%2===1),1,260,0);
}
function renderInspector(){
  const info=$('#nodeInfo');
  if(quiz){renderRecall(info);return;}
  const node=selectedNode();
  const linked=linkedQuestions(node);
  const unavailable=new Set([node,...descendants(node)]);
  const header=parents(node).at(-1)?.title||'中心主题';
  info.innerHTML=`<div class="inspectHead"><small>${esc(header)}</small>
      <div>${mapButton('edit','pencil','编辑节点')}${node.parent||data.maps.length>1?mapButton('delete','trash-2',node.parent?'删除分支':'删除导图'):''}</div></div>
    <h2>${esc(node.title)}</h2>
    <div class="nodeCommands"><button data-map="child">${icons('plus',16)}子节点</button>${node.parent?'<button data-map="peer">'+icons('git-branch',16)+'同级节点</button>':''}</div>
    <div class="nodeDetails">
      ${node.parent?'<label class="mapField parentField">上级节点<select id="nodeParent">'+mapBook().nodes.filter(n=>!unavailable.has(n)).map(n=>'<option value="'+n.id+'" '+(node.parent===n.id?'selected':'')+'>'+esc(n.title)+'</option>').join('')+'</select></label>':''}
      <div class="mapLabel">掌握程度</div>
      <div class="levelRow">${levels.map((level,i)=>'<button data-map="level" data-level="'+i+'" aria-pressed="'+(node.level===i)+'"><i class="dot level'+i+'"></i>'+level+'</button>').join('')}</div>
      <label class="mapField">回忆提示<input maxlength="160" data-property="cue" placeholder="写一个问题，留给下次自测" value="${esc(node.cue)}"></label>
      <label class="mapField">记忆要点<textarea maxlength="4000" data-property="note" placeholder="用自己的话记下关键结论和易错点">${esc(node.note)}</textarea></label>
      <div class="row"><b>关联错题 · ${linked.length}</b><button data-map="links">${icons('link-2',16)}选择错题</button></div>
      <div class="nodeMistakes">${linked.map(q=>studyBtn(q.pending?'edit':'one',icons(q.photos?.length?'images':'notebook-tabs',15)+'<span>'+esc(q.question||q.subject+'图片题')+'</span>'+(q.pending?'<small>待整理</small>':icons('chevron-right',15)),'',q.id)).join('')}</div>
      <button class="addLine" data-map="capture">${icons('camera',16)}拍照收题</button>
    </div>`;
  info.scrollTop=0;
}
function editTopic(action){
  const active=selectedNode();
  const creating=action!=='edit';
  const label={new:'新建导图',child:'添加子节点',peer:'添加同级节点',edit:'编辑节点'}[action];
  dialog(label,field('name',action==='new'?'中心主题':'节点名称',creating?'':active.title),f=>{
    remember();
    const title=f.name.trim();
    if(action==='new'){
      const root=makeNode(title);
      const next={id:id(),nodes:[root]};
      data.maps.push(next);data.activeMap=next.id;currentNode=root.id;
    }else if(creating){
      const parent=action==='peer'?mapNode(active.parent):active;
      parent.fold=false;
      const kids=childrenOf(parent);
      const side=parent.parent?Math.sign(parent.x-mapNode(parent.parent).x)||1:kids.length%2?1:-1;
      const node=makeNode(title,parent.id,parent.x+side*248,parent.y);
      const others=visibleNodes();
      let row=0;
      while(others.some(n=>Math.abs(n.x-node.x)<228&&Math.abs(n.y-node.y)<85)){
        row++;node.y=parent.y+Math.ceil(row/2)*96*(row%2?1:-1);
      }
      mapBook().nodes.push(node);
      currentNode=node.id;
    }else active.title=title;
    updateMap(creating);
    if(creating&&view.scale<.67)centerNode(selectedNode());
  });
  const input=$('#edit input');
  input.maxLength=64;input.focus();input.select();
}
function deleteTopic(){
  const node=selectedNode();
  const ids=new Set([node,...descendants(node)].map(n=>n.id));
  dialog(node.parent?'删除分支':'删除导图','<p>确定删除「'+esc(node.title)+'」及其下级节点吗？共 '+ids.size+' 个节点，关联的题目会保留在错题本中。</p>',()=>{
    remember();
    if(node.parent){
      mapBook().nodes=mapBook().nodes.filter(n=>!ids.has(n.id));
      currentNode=node.parent;
    }else{
      data.maps=data.maps.filter(m=>m.id!==data.activeMap);
      data.activeMap=data.maps[0].id;currentNode=mapBook().nodes[0].id;
    }
    updateMap(true);
  },'确认删除');
}
function chooseQuestions(){
  const node=selectedNode();
  const rows=data.study.mistakes.map(q=>{
    const thumb=q.photos?.find(p=>p.role==='question');
    return `<label class="selectQ"><input type="checkbox" name="questions" value="${esc(q.id)}" ${node.links.includes(q.id)?'checked':''}>
      ${thumb?'<img data-photo="'+esc(thumb.key)+'" alt="题目缩略图">':''}
      <span><small>${esc([q.subject,...q.knowledgePoints].join(' · '))}${q.pending?' · 待整理':''}</small>${esc(q.question||'图片题')}</span></label>`;
  }).join('');
  dialog('关联错题','<input id="findQ" type="search" placeholder="搜索题目、知识点或科目"><div class="selectList">'+(rows||'<p>还没有错题，先到错题本收集一道题。</p>')+'</div>',(_,fd)=>{
    remember();
    node.links=fd.getAll('questions');
    updateMap();
  });
  loadPhotoViews(modal);
  $('#findQ').oninput=e=>{
    for(const row of modal.querySelectorAll('.selectQ'))row.hidden=!row.textContent.toLowerCase().includes(e.target.value.toLowerCase().trim());
  };
}

// Recall mode masks node titles on the board and shows one prompt at a time.
function chooseRecall(){
  const node=selectedNode();
  const all=mapBook().nodes;
  const candidates=nodes=>nodes.filter(n=>n.parent||n.note||n.cue);
  const sets=[candidates(all),candidates([node,...descendants(node)]),all.filter(n=>n.level===1||n.level===2)];
  const labels=['整张导图','当前分支','只练不会和模糊的节点'];
  const options=sets.map((set,i)=>'<label class="recallOption"><input type="radio" name="scope" value="'+i+'" '+(!set.length?'disabled':i===0?'checked':'')+'>'+labels[i]+'<small>'+set.length+' 个节点</small></label>').join('');
  if(!sets.some(s=>s.length)){
    dialog('回忆自测','<p>请先添加子节点，或给中心主题写下记忆要点。</p>',()=>{},'知道了');return;
  }
  dialog('回忆自测',options,f=>{
    const list=sets[Number(f.scope)];
    if(!list?.length)return false;
    beginRecall(list);
  },'开始自测');
}
function beginRecall(list){
  remember();
  quiz={list,index:0,scores:[0,0,0,0],revealed:false,origin:currentNode,folded:mapBook().nodes.filter(n=>n.fold).map(n=>n.id)};
  nextRecall();
}
function nextRecall(){
  const node=quiz.list[quiz.index];
  if(node){
    currentNode=node.id;
    parents(node).forEach(p=>p.fold=false);
    quiz.revealed=false;
    updateMap();
    centerNode(node);
  }else{
    renderInspector();
    persistMap();
  }
}
function endRecall(){
  currentNode=quiz.origin;
  mapBook().nodes.forEach(n=>n.fold=quiz.folded.includes(n.id));
  quiz=null;
  updateMap(true);
}
function renderRecall(info){
  const {list,index,revealed,scores}=quiz;
  const node=list[index];
  if(!node){
    info.innerHTML='<h2>本轮完成</h2><p>共回忆 '+list.length+' 个节点</p>'+levels.slice(1).map((s,i)=>'<p><i class="dot level'+(i+1)+'"></i> '+s+'　'+scores[i+1]+' 个</p>').join('')+'<button data-map="end" class="primary">返回导图</button>';
    return;
  }
  const parent=mapNode(node.parent);
  const prompt=node.cue||(node.note?'回忆「'+node.title+'」的记忆要点':parent?'「'+parent.title+'」的第 '+(childrenOf(parent).indexOf(node)+1)+' 个分支是什么？':'回忆中心主题');
  info.innerHTML=`<div class="row"><b>回忆自测 · ${index+1} / ${list.length}</b><button data-map="end">结束</button></div>
    <progress value="${index}" max="${list.length}"></progress><h3>${esc(prompt)}</h3>
    ${revealed?'<div class="recallAnswer"><h2>'+esc(node.title)+'</h2><p>'+esc(node.note)+'</p></div><div class="levelRow">'+levels.slice(1).map((level,i)=>'<button data-map="grade" data-level="'+(i+1)+'"><i class="dot level'+(i+1)+'"></i>'+level+'</button>').join('')+'</div>':'<button data-map="reveal" class="primary">查看答案</button>'}`;
  info.scrollTop=0;
}
function selectNode(node){
  currentNode=node.id;
  parents(node).forEach(n=>n.fold=false);
  updateMap();
  centerNode(node);
}
function mapAction(action,button){
  const node=selectedNode();
  switch(action){
    case 'close':mapPanel.close();return;
    case 'undo':return restoreMap(undoStack,redoStack);
    case 'redo':return restoreMap(redoStack,undoStack);
    case 'new':case 'child':case 'peer':case 'edit':return editTopic(action);
    case 'delete':return deleteTopic();
    case 'find':return selectNode(mapNode(button.dataset.key));
    case 'links':return chooseQuestions();
    case 'capture':return collectMistake('',false,node);
    case 'fit':return fitMap();
    case 'smaller':return zoom(.82);
    case 'larger':return zoom(1.22);
    case 'test':return chooseRecall();
    case 'end':return endRecall();
    case 'reveal':quiz.revealed=true;drawMap();renderInspector();return;
    case 'grade':{
      const rating=Number(button.dataset.level);
      recordRecall(node,rating);
      quiz.scores[rating]++;
      quiz.index++;
      nextRecall();
      finishSuggestion('node',node.id);
      return;
    }
    case 'fold':{
      remember();
      const item=mapNode(button.closest('[data-node]').dataset.node);
      item.fold=!item.fold;
      currentNode=item.id;
      updateMap();return;
    }
    case 'level':
      remember();markLevel(node,Number(button.dataset.level));
      drawMap();persistMap();
      mapPanel.querySelectorAll('[data-map=level]').forEach(b=>b.setAttribute('aria-pressed',b===button));return;
    case 'foldAll':case 'expandAll':case 'arrange':
      remember();
      if(action==='arrange')arrange();
      else{
        mapBook().nodes.forEach(n=>n.fold=action==='foldAll'&&!!n.parent&&childrenOf(n).length>0);
        currentNode=mapBook().nodes[0].id;
      }
      updateMap(true);return;
  }
}
mapPanel.addEventListener('click',e=>{
  const button=e.target.closest('[data-map]');
  if(button)mapAction(button.dataset.map,button);
  else if(!quiz&&e.detail===0&&e.target.closest('[data-node]'))selectNode(mapNode(e.target.closest('[data-node]').dataset.node));
});
mapPanel.addEventListener('focusin',e=>{
  if(e.target.dataset.property)e.target.dataset.changed='';
});
mapPanel.addEventListener('input',e=>{
  const input=e.target;
  if(input.dataset.property){
    if(!input.dataset.changed){remember();input.dataset.changed='yes';}
    selectedNode()[input.dataset.property]=input.value;
    persistMap();
  }
  if(input.id==='nodeSearch'){
    const query=input.value.trim().toLowerCase();
    const results=mapBook().nodes.filter(n=>[n.title,n.cue,n.note].join(' ').toLowerCase().includes(query));
    $('#nodeResults').innerHTML=query?results.slice(0,20).map(n=>'<button data-map="find" data-key="'+n.id+'">'+esc(n.title)+'</button>').join('')||'<small>没有匹配的节点</small>':'';
  }
});
mapPanel.addEventListener('change',e=>{
  if(e.target.id==='bookshelf'){
    data.activeMap=e.target.value;
    currentNode=mapBook().nodes[0].id;
    updateMap(true);
  }
  if(e.target.id==='nodeParent'){
    remember();
    const node=selectedNode();
    node.parent=e.target.value;
    parents(node).forEach(n=>n.fold=false);
    arrange();updateMap(true);
  }
});
mapPanel.addEventListener('keydown',e=>{
  if(quiz||e.target.matches('input,textarea,select'))return;
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){
    e.preventDefault();mapAction(e.shiftKey?'redo':'undo');
  }
  if(e.key==='Insert'){e.preventDefault();editTopic('child');}
  if(e.key==='F2'){e.preventDefault();editTopic('edit');}
});
mapPanel.addEventListener('close',()=>{
  if(quiz)endRecall();
  mapPanel.replaceChildren();
  render();
});
capturePanel.addEventListener('close',()=>{
  if(mapPanel.open){
    const offset=$('#nodeInfo').scrollTop;
    drawMap();renderInspector();persistMap();
    $('#nodeInfo').scrollTop=offset;
  }
});
window.addEventListener('resize',()=>{
  if(mapPanel.open){drawMap();fitMap();}
});
