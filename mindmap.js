const mapPanel=document.querySelector('#mindmap');
const levels=['未学习','不会','模糊','掌握'];
const branchIcons=['network','cpu','monitor','waypoints'];
const masteryColors=['#81918f','#c15043','#b57a20','#27816b'];
let mapHeat=false;
const mapColors=['#ad7c41','#597f9d','#478878','#8a77a1'];
const narrowMap=matchMedia('(max-width: 780px) and (orientation: portrait)');
let currentNode,view,quiz,gesture,lastMapSpace;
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
function mapChildren(nodes){
  const groups=new Map(nodes.map(n=>[n.id,[]]));
  for(const n of nodes)groups.get(n.parent)?.push(n);
  return groups;
}
function walkBranch(node,groups,includeFolded){
  const list=[],pending=[node];
  while(pending.length){
    const n=pending.pop();
    list.push(n);
    if(!includeFolded&&n.fold)continue;
    const children=groups.get(n.id);
    for(let i=children.length-1;i>=0;i--)pending.push(children[i]);
  }
  return list;
}
function descendants(node){
  return walkBranch(node,mapChildren(mapBook().nodes),true).slice(1);
}
function parents(node){
  const path=[];
  while(node.parent){
    node=mapNode(node.parent);
    path.unshift(node);
  }
  return path;
}
function visibleNodes(groups=mapChildren(mapBook().nodes)){
  return walkBranch(mapBook().nodes[0],groups,!!quiz);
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
  if(lastMapSpace!==data){undoStack=[];redoStack=[];lastMapSpace=data;mapHeat=false;}
  const book=data.maps.find(m=>m.nodes.some(n=>n.id===nodeId));
  if(book)data.activeMap=book.id;
  currentNode=book?nodeId:mapBook().nodes[0].id;
  parents(selectedNode()).forEach(p=>p.fold=false);
  quiz=null;gesture=null;
  mapPanel.innerHTML=`<div class="mapHead">
    <div class="mapTitle"><i>${icons('workflow',22)}</i><select id="bookshelf" aria-label="切换导图"></select>${mapButton('new','plus','新建导图')}</div>
    <div class="mapCommands"><small id="mapMessage"></small>
      <button type="button" class="mapExport outline" data-map="export" aria-label="导出导图">${icons('images',16)}<span>导出</span></button>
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
          <div class="mapInsights"><button class="weakButton" data-map="weak">${icons('highlighter',15)}薄弱点 <b id="weakCount"></b></button>
            <button type="button" class="legend" data-map="heat" aria-pressed="${mapHeat}" aria-label="按掌握程度着色" title="按掌握程度着色">${icons('layers',15)}<span id="levelOverview"></span><span class="heatShort">掌握度</span></button></div>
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
  if(quiz)$('#bookshelf').innerHTML='<option>回忆自测</option>';
  updateMapStats();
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
  const pad=narrowMap.matches?110:122;
  const left=Math.min(...nodes.map(n=>n.x))-pad;
  const right=Math.max(...nodes.map(n=>n.x))+pad;
  const top=Math.min(...nodes.map(n=>n.y))-55;
  const bottom=Math.max(...nodes.map(n=>n.y))+55;
  const scale=Math.max(.025,Math.min(1.15,(stage.clientWidth-14)/(right-left),(stage.clientHeight-120)/(bottom-top)));
  view={x:stage.clientWidth/2-(left+right)*scale/2,y:stage.clientHeight/2-(top+bottom)*scale/2,scale};
  transformMap();
}
function zoom(factor,x=$('#mapStage').clientWidth/2,y=$('#mapStage').clientHeight/2){
  const scale=Math.max(.025,Math.min(2.5,view.scale*factor));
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
function branchPath(parent,node){
  const a=projected(parent),b=projected(node);
  const x=(a.x+b.x)/2,y=(a.y+b.y)/2;
  const bend=narrowMap.matches?[a.x,y,b.x,y]:[x,a.y,x,b.y];
  return 'M'+a.x+' '+a.y+' C'+bend.join(' ')+' '+b.x+' '+b.y;
}
function drawMap(){
  const groups=mapChildren(mapBook().nodes);
  const visible=visibleNodes(groups);
  const root=visible[0];
  const byId=new Map(visible.map(n=>[n.id,n]));
  const indexes=new Map(groups.get(root.id).map((n,i)=>[n.id,i%mapColors.length]));
  const questionIds=new Set(data.study.mistakes.map(q=>q.id));
  const lines=[];
  const path=quiz?parents(selectedNode()):[];
  $('#topics').innerHTML=visible.map(node=>{
    const parent=byId.get(node.parent);
    if(parent&&parent!==root)indexes.set(node.id,indexes.get(parent.id));
    const index=indexes.get(node.id);
    const color=mapHeat&&!quiz?masteryColors[node.level]:mapColors[index]||'#34443e';
    const count=groups.get(node.id).length;
    const mistakes=node.links.filter(k=>questionIds.has(k)).length;
    const active=node.id===currentNode;
    const hidden=quiz&&!path.includes(node)&&!(active&&quiz.revealed);
    const point=projected(node);
    if(parent){
      lines.push(`<path data-edge="${node.id}" d="${branchPath(parent,node)}" fill="none" stroke="${color}" stroke-width="${parent===root?3:2}" opacity=".7"/>`);
    }
    const symbol=node===root?'brain':parent===root?branchIcons[index]:null;
    return `<div class="mapNode ${parent?'':'rootNode'} ${active?'isActive':''} ${node.x<0?'leftNode':''}"
      style="--branch:${color};left:${point.x}px;top:${point.y}px" data-node="${node.id}">
      <button class="nodeFace" title="${hidden?'回忆知识点':esc(node.title)}">
        ${symbol&&!hidden?icons(symbol,19):''}<span>${hidden?'？':esc(node.title)}</span>
        ${!hidden&&mistakes?'<b>'+icons('notebook-tabs',12)+mistakes+'</b>':''}
        ${!hidden&&(node!==root||node.level)?'<i class="dot level'+node.level+'"></i>':''}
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
      const scale=Math.max(.025,Math.min(2.5,start.scale*p.d/pinch.d));
      view={scale,x:p.x+(start.x-pinch.x)*scale/start.scale,y:p.y+(start.y-pinch.y)*scale/start.scale};
      transformMap();return;
    }
    const dx=e.clientX-point.x,dy=e.clientY-point.y;
    if(!gesture.moved&&Math.hypot(dx,dy)<(e.pointerType==='touch'?9:5))return;
    if(node&&!gesture.moved){
      gesture.before=mapSnapshot();
      const elements=new Map([...stage.querySelectorAll('[data-node]')].map(el=>[el.dataset.node,el]));
      const edges=new Map([...stage.querySelectorAll('[data-edge]')].map(el=>[el.dataset.edge,el]));
      const byId=new Map(mapBook().nodes.map(n=>[n.id,n]));
      for(const item of group){
        item.el=elements.get(item.n.id);
        item.edge=edges.get(item.n.id);
        item.parent=byId.get(item.n.parent);
      }
    }
    gesture.moved=true;
    if(node){
      for(const item of group){
        item.n.x=item.x+(narrowMap.matches?dy/.43:dx)/view.scale;
        item.n.y=item.y+(narrowMap.matches?dx/1.7:dy)/view.scale;
      }
      // Only move the dragged subtree. Keep pointer targets and the rest of the DOM stable.
      for(const {n,parent,el,edge} of group){
        if(!el)continue;
        const pos=projected(n);
        el.style.left=pos.x+'px';el.style.top=pos.y+'px';
        if(edge)edge.setAttribute('d',branchPath(parent,n));
      }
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
function arrange(nodes=mapBook().nodes){
  const root=nodes[0];
  const groups=mapChildren(nodes);
  root.x=root.y=0;
  function measure(n){
    const kids=groups.get(n.id);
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
  const trees=groups.get(root.id).map(measure);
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
      ${nodeNote(node)}
      ${nodeRefs(node)}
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
  const sets=[candidates(all),candidates([node,...descendants(node)]),weakTopics(all).map(r=>r.n)];
  const labels=['整张导图','当前分支','只练薄弱知识点'];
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
  quiz={list,index:0,scores:[0,0,0,0],revealed:false,origin:currentNode};
  nextRecall();
}
function nextRecall(){
  const node=quiz.list[quiz.index];
  if(node){
    currentNode=node.id;
    quiz.revealed=false;
    updateMap();
    centerNode(node);
  }else{
    updateMapStats();
    renderInspector();
    persistMap();
  }
}
function endRecall(){
  currentNode=quiz.origin;
  quiz=null;
  updateMap(true);
}
function renderRecall(info){
  const {list,index,revealed,scores}=quiz;
  const node=list[index];
  if(!node){
    info.innerHTML='<h2>本轮完成</h2><p>共回忆 '+list.length+' 个节点</p>'+levels.slice(1).map((s,i)=>'<p><i class="dot level'+(i+1)+'"></i> '+s+'　'+scores[i+1]+' 个</p>').join('')+'<button data-map="end" class="primary">返回导图</button>';
    if(scores[1]+scores[2])info.insertAdjacentHTML('beforeend','<button class="outline retryMap" data-map="retry">再练本轮薄弱点 · '+(scores[1]+scores[2])+'</button>');
    info.scrollTop=0;
    return;
  }
  const parent=mapNode(node.parent);
  const prompt=node.cue||(node.note?'回忆「'+node.title+'」的记忆要点':parent?'「'+parent.title+'」的第 '+(childrenOf(parent).indexOf(node)+1)+' 个分支是什么？':'回忆中心主题');
  info.innerHTML=`<div class="row"><b>回忆自测 · ${index+1} / ${list.length}</b><button data-map="end">结束</button></div>
    <progress value="${index}" max="${list.length}"></progress><h3>${esc(prompt)}</h3>
    ${revealed?'<div class="recallAnswer"><h2>'+esc(node.title)+'</h2><div class="mapProse">'+mapMarkdown(node.note)+'</div></div><div class="levelRow">'+levels.slice(1).map((level,i)=>'<button data-map="grade" data-level="'+(i+1)+'"><i class="dot level'+(i+1)+'"></i>'+level+'</button>').join('')+'</div>':'<button data-map="reveal" class="primary">查看答案</button>'}`;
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
    case 'weak':return showWeakTopics();
    case 'export':return exportMapDialog();
    case 'heat':
      mapHeat=!mapHeat;button.setAttribute('aria-pressed',mapHeat);
      drawMap();return;
    case 'source':{
      button.hidden=true;
      const input=$('#nodeInfo [data-property=note]');
      input.hidden=false;input.focus();return;
    }
    case 'write':return editMapNote(node);
    case 'references':return chooseReferences(node);
    case 'visit':return visitReference(node,button.dataset.key);
    case 'plan':return planMapNode(node);
    case 'links':return chooseQuestions();
    case 'capture':return collectMistake('',false,node);
    case 'fit':return fitMap();
    case 'smaller':return zoom(.82);
    case 'larger':return zoom(1.22);
    case 'test':return chooseRecall();
    case 'retry':{
      const missed=quiz.list.filter(n=>n.level===1||n.level===2);
      if(!missed.length)return;
      Object.assign(quiz,{list:missed,index:0,scores:[0,0,0,0]});
      nextRecall();return;
    }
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
      drawMap();updateMapStats();persistMap();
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


// Parse math as tokens so code fences and inline code remain literal.
// Only sanitized Markdown and locally generated, untrusted-mode MathML are rendered.
function mapMarkdown(source){
  if(!source.trim())return '<small>还没有记忆要点</small>';
  const expressions=[],marker='math-'+id()+'-';
  const math={
    name:'formula',level:'inline',
    start(src){return src.indexOf('$');},
    tokenizer(src){
      const m=/^\$\$([\s\S]+?)\$\$|^\$([^\n$]+?)\$(?!\$)/.exec(src);
      if(m)return {type:'formula',raw:m[0],tex:(m[1]||m[2]).trim(),block:!!m[1]};
    },
    renderer(token){
      return '<span>'+marker+(expressions.push(token)-1)+'</span>';
    }
  };
  const parser=new marked.Marked({breaks:true,extensions:[math]});
  const clean=DOMPurify.sanitize(parser.parse(source),{
    ALLOWED_TAGS:['h1','h2','h3','h4','h5','h6','p','b','strong','em','i','del','code','pre','hr','br','blockquote','ul','ol','li','table','thead','tbody','th','tr','td','span','sub','sup'],
    ALLOWED_ATTR:[],ALLOW_DATA_ATTR:false,ALLOW_ARIA_ATTR:false,RETURN_DOM_FRAGMENT:true
  });
  for(const el of clean.querySelectorAll('span')){
    if(!el.textContent.startsWith(marker))continue;
    const t=expressions[Number(el.textContent.slice(marker.length))];
    if(!t)continue;
    el.className=t.block?'mathBlock':'mathInline';
    try{
      katex.render(t.tex,el,{displayMode:t.block,output:'mathml',trust:false,throwOnError:true,maxExpand:300,maxSize:10,strict:'ignore'});
    }catch{
      el.className='mathInvalid';
      el.title='请核对公式写法';
      el.textContent=t.raw;
    }
  }
  const host=document.createElement('div');
  host.append(clean);
  return host.innerHTML;
}
function nodeNote(node){
  return `<div class="noteHeading"><b>记忆要点</b><button data-map="write">${icons('expand',14)}编辑与预览</button></div>
    <div class="mapField"><textarea maxlength="4000" aria-label="记忆要点" data-property="note" placeholder="写下关键结论，支持 Markdown、公式和代码" ${node.note?'hidden':''}>${esc(node.note)}</textarea>
    <button type="button" data-map="source" class="noteBody" ${node.note?'':'hidden'} title="点击快速编辑"><span class="mapProse">${mapMarkdown(node.note)}</span></button></div>`;
}
function editMapNote(node){
  const tools=[['标题','### ','标题',''],['加粗','**','重点','**'],['公式','$','\\frac{a}{b}','$'],['独立公式','\n$$','\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}','$$\n'],['代码块','\n```cpp\n','int main() {\n    return 0;\n}','\n```\n']];
  dialog('编辑记忆要点',`<div class="noteStudio"><p>${esc(node.title)}</p>
    <div class="noteTools">${tools.map(([name],i)=>'<button type="button" data-snippet="'+i+'">'+name+'</button>').join('')}</div>
    <div class="noteSplit"><textarea aria-label="Markdown 原文" name="note" maxlength="4000" placeholder="写下你的理解…">${esc(node.note)}</textarea>
    <div class="mapProse" aria-label="笔记预览"></div></div>
    <small>行内公式用 $…$，独立公式用 $$…$$。代码块保留原有缩进。</small></div>`,f=>{
    if(f.note===node.note)return;
    remember();node.note=f.note;
    updateMap();
  });
  const field=$('.noteStudio textarea');
  const preview=()=>$('.noteStudio .mapProse').innerHTML=mapMarkdown(field.value);
  field.oninput=preview;
  for(const b of modal.querySelectorAll('[data-snippet]'))b.onclick=()=>{
    const [,before,example,after]=tools[Number(b.dataset.snippet)];
    const from=field.selectionStart,to=field.selectionEnd,content=field.value.slice(from,to)||example;
    if(field.value.length+before.length+content.length+after.length-(to-from)>field.maxLength)return;
    field.setRangeText(before+content+after,from,to);
    field.focus();
    field.setSelectionRange(from+before.length,from+before.length+content.length);
    preview();
  };
  preview();
  field.focus();
}

// Manual links are references, never copies of tasks, journal entries or chapters.
const refKinds={chapter:'复习笔记',note:'复盘',task:'任务'};
function mapReferences(node){
  const manual=new Set(node.references||[]);
  const ref=(kind,id,title,detail,icon,automatic=false)=>{
    const key=kind+':'+id;
    return {kind,id,title,detail,icon,key,automatic,linked:automatic||manual.has(key)};
  };
  return [
    ...chapters.map(c=>ref('chapter',c.key,c.title,courses[c.course]+' · 第 '+c.num+' 章'+(data.study.annotations[c.key]?' · 有批注':''),'book-open-text')),
    ...data.notes.map(n=>ref('note',n.id,n.body,n.day+' · 复盘','notebook-pen')),
    ...data.tasks.map(t=>ref('task',t.id,t.title,t.day+' · '+(t.done?'已完成':'待完成'),'calendar-days',
      t.resource==='drill:node:'+node.id||t.resource==='review:node:'+node.id))
  ];
}
function nodeRefs(node){
  const refs=mapReferences(node).filter(r=>r.linked);
  return `<div class="row"><b>笔记与计划 · ${refs.length}</b><button data-map="references">${icons('link-2',15)}管理关联</button></div>
    <div class="nodeMistakes nodeRefs">${refs.map(r=>'<button type="button" data-map="visit" data-key="'+esc(r.key)+'">'+icons(r.icon,15)+'<span>'+esc(r.title)+'</span><small>'+refKinds[r.kind]+'</small></button>').join('')}</div>
    <button class="addLine" data-map="plan">${icons('calendar-days',15)}为此节点建任务</button>`;
}
function mapBacklinks(kind,key){
  const nodes=data.maps.flatMap(m=>m.nodes.filter(n=>n.references?.includes(kind+':'+key)));
  return nodes.map(n=>studyBtn('node',icons('workflow',14)+esc(n.title),'mapChip',n.id)).join('');
}
function chooseReferences(node){
  const refs=mapReferences(node);
  dialog('关联笔记与计划',`<div class="refPicker">
    <div class="refFilters">${Object.entries(refKinds).map(([kind,title])=>'<button type="button" data-filter="'+kind+'">'+title+' <b></b></button>').join('')}</div>
    <input type="search" placeholder="按标题、科目或日期查找" aria-label="过滤关联内容">
    <div class="selectList">${refs.map(r=>`<label class="selectQ" data-kind="${r.kind}"><input type="checkbox" name="refs" value="${esc(r.key)}" ${r.linked?'checked':''} ${r.automatic?'disabled':''}><span><small>${esc(r.detail)}${r.automatic?' · 随任务自动关联':''}</small>${esc(r.title)}</span></label>`).join('')}</div><p class="empty">暂无匹配内容</p></div>`,(_,fd)=>{
    remember();
    node.references=fd.getAll('refs');
    updateMap();
  });
  const picker=$('.refPicker'),search=picker.querySelector('[type=search]');
  let kind='chapter';
  function filter(){
    const q=search.value.trim().toLowerCase();
    for(const b of picker.querySelectorAll('[data-filter]')){
      b.setAttribute('aria-pressed',b.dataset.filter===kind);
      b.querySelector('b').textContent=picker.querySelectorAll('[data-kind="'+b.dataset.filter+'"] :checked').length;
    }
    let visible=0;
    for(const row of picker.querySelectorAll('.selectQ')){
      row.hidden=row.dataset.kind!==kind||!row.textContent.toLowerCase().includes(q);
      if(!row.hidden)visible++;
    }
    picker.querySelector('.empty').hidden=!!visible;
  }
  for(const b of picker.querySelectorAll('[data-filter]'))b.onclick=()=>{
    kind=b.dataset.filter;search.value='';picker.querySelector('.selectList').scrollTop=0;filter();
  };
  picker.oninput=filter;
  filter();
}
function visitReference(node,key){
  const r=mapReferences(node).find(r=>r.key===key);
  if(!r)return;
  if(r.kind==='chapter')return readChapter(r.id);
  editor(r.kind,r.id);
  refreshAfterEditor();
}
function refreshAfterEditor(){
  const offset=$('#nodeInfo').scrollTop;
  modal.addEventListener('close',()=>{
    if(!mapPanel.open||quiz)return;
    renderInspector();$('#nodeInfo').scrollTop=offset;
  },{once:true});
}
function planMapNode(node){
  const subject=reviewSubject((parents(node)[1]||node).title);
  editor('task','',{title:'复习 · '+node.title,subject:subjects.includes(subject)?subject:'个人',day:today(),minutes:15,resource:'drill:node:'+node.id});
  refreshAfterEditor();
}



// Use the same signal as today's review queue, including recent linked mistakes.
function weakTopics(nodes=mapBook().nodes){
  const questions=new Map(data.study.mistakes.filter(q=>!q.pending).map(q=>[q.id,q]));
  return nodes.map(n=>{
    const misses=n.links.filter(key=>needsNodePractice(n,questions.get(key))).length;
    return {n,misses,rank:(n.level===1?3:n.level===2?2:0)+(misses?4:0)};
  }).filter(r=>r.rank).sort((a,b)=>b.rank-a.rank||(a.n.nextReview||'').localeCompare(b.n.nextReview||''));
}
function updateMapStats(){
  const nodes=mapBook().nodes;
  const weak=weakTopics(nodes);
  const counts=levels.map((_,i)=>nodes.filter(n=>n.level===i).length);
  $('#weakCount').textContent=weak.length;
  $('#weakCount').parentElement.title='汇总不会、模糊和关联错题仍有困难的节点';
  $('#levelOverview').innerHTML=levels.map((v,i)=>'<span><i class="dot level'+i+'"></i>'+v+' '+counts[i]+'</span>').join('');
}
function showWeakTopics(){
  const weak=weakTopics();
  const nodes=mapBook().nodes;
  modal.innerHTML=`<div class="picker weakTopics"><div class="row"><h2>薄弱知识点 <em>${weak.length}</em></h2>${iconBtn('close','x','关闭')}</div>
    <p>${nodes.length} 个节点中，${nodes.filter(n=>n.level===3).length} 个已掌握。这里汇总标记为「不会」「模糊」或关联错题最近未掌握的节点。</p>
    <div class="weakRows">${weak.map(({n,misses},i)=>`<button type="button" data-jump="${i}"><i class="dot level${n.level}"></i><span><small>${esc(parents(n).slice(1).map(p=>p.title).join(' / ')||nodes[0].title)}</small>${esc(n.title)}<small>${levels[n.level]}${misses?' · '+misses+' 道关联错题待巩固':''}${n.nextReview?' · '+shortDate(n.nextReview)+' 复习':''}</small></span>${icons('chevron-right',16)}</button>`).join('')||'<p class="empty">暂无薄弱点，可以先做一次回忆自测。</p>'}</div>
    <footer>${btn('close','返回','outline')}${weak.length?'<button type="button" class="primary">自测这 '+weak.length+' 个节点</button>':''}</footer></div>`;
  for(const b of modal.querySelectorAll('[data-jump]'))b.onclick=()=>{modal.close();selectNode(weak[+b.dataset.jump].n);};
  if(weak.length)modal.querySelector('.primary').onclick=()=>{modal.close();beginRecall(weak.map(r=>r.n));};
  modal.showModal();
}



// Export from logical coordinates, independent of pan, device rotation and zoom.
function drawMapSheet(full){
  const all=mapBook().nodes;
  let nodes=visibleNodes();
  if(full&&nodes.length!==all.length){
    nodes=all.map(n=>({...n,fold:false}));
    arrange(nodes);
  }
  const root=nodes[0];
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  const byId=new Map(nodes.map(n=>[n.id,n]));
  const branches=nodes.filter(n=>n.parent===root.id);
  const face=' "Microsoft YaHei", "PingFang SC", sans-serif';
  const boxes=nodes.map(n=>{
    let branch=n;
    while(branch.parent&&branch.parent!==root.id)branch=byId.get(branch.parent);
    const color=mapHeat?masteryColors[n.level]:mapColors[branches.indexOf(branch)%mapColors.length]||'#245b55';
    let size=n===root?17:15,lines;
    do{
      ctx.font='600 '+size+'px'+face;
      lines=[''];
      for(const ch of n.title){
        if(ctx.measureText(lines.at(-1)+ch).width>174)lines.push('');
        lines[lines.length-1]+=ch;
      }
      if(lines.length*(size+3)<=72||size<=9)break;
      size--;
    }while(true);
    const w=Math.max(86,...lines.map(l=>ctx.measureText(l).width+42)),h=Math.max(46,lines.length*(size+3)+14);
    return {n,color,lines,size,w,h};
  });
  const left=Math.min(...boxes.map(b=>b.n.x-b.w/2)),right=Math.max(...boxes.map(b=>b.n.x+b.w/2));
  const top=Math.min(...boxes.map(b=>b.n.y-b.h/2)),bottom=Math.max(...boxes.map(b=>b.n.y+b.h/2));
  const w=Math.ceil(Math.max(610,right-left+96)),h=Math.ceil(bottom-top+172);
  const scale=Math.min(2.5,8192/w,8192/h,Math.sqrt(12000000/w/h));
  if(!Number.isFinite(scale)||scale<=0)throw Error('请先自动排版再导出');
  canvas.width=Math.ceil(w*scale);canvas.height=Math.ceil(h*scale);
  ctx.scale(scale,scale);
  ctx.fillStyle='#f7faf8';ctx.fillRect(0,0,w,h);
  ctx.textBaseline='middle';
  ctx.fillStyle='#214e48';ctx.font='600 21px'+face;
  ctx.fillText(root.title,34,38,w-206);
  ctx.textAlign='right';ctx.fillStyle='#607772';ctx.font='14px'+face;
  ctx.fillText('拾阶   /   '+nodes.length+' 个节点',w-34,38);
  ctx.fillStyle='#dce6df';ctx.fillRect(34,68,w-68,1);ctx.fillRect(34,h-59,w-68,1);
  ctx.textAlign='left';
  levels.forEach((l,i)=>{
    ctx.fillStyle=masteryColors[i];ctx.beginPath();ctx.arc(39+i*99,h-30,4,0,2*Math.PI);ctx.fill();
    ctx.fillStyle='#47645e';ctx.fillText(l+' '+nodes.filter(n=>n.level===i).length,51+i*99,h-30);
  });
  ctx.textAlign='right';ctx.fillText(today(),w-34,h-30);
  ctx.translate((w-left-right)/2,91-top);
  for(const {n,color} of boxes){
    const p=byId.get(n.parent);
    if(!p)continue;
    const mid=(p.x+n.x)/2;
    ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.bezierCurveTo(mid,p.y,mid,n.y,n.x,n.y);
    ctx.strokeStyle=color+'ad';ctx.lineWidth=2;ctx.stroke();
  }
  ctx.textAlign='center';
  for(const {n,color,w,h,lines,size} of boxes){
    ctx.beginPath();ctx.roundRect(n.x-w/2,n.y-h/2,w,h,12);
    ctx.fillStyle=n===root?'#204f49':'#fff';ctx.fill();
    ctx.strokeStyle=color;ctx.lineWidth=1.5;ctx.stroke();
    ctx.fillStyle=n===root?'#fff':'#223c39';ctx.font='600 '+size+'px'+face;
    lines.forEach((l,i)=>ctx.fillText(l,n.x-6,n.y+(i-(lines.length-1)/2)*(size+3)));
    ctx.beginPath();ctx.arc(n.x+w/2-13,n.y,4,0,Math.PI*2);
    ctx.fillStyle=masteryColors[n.level];ctx.fill();
  }
  return canvas;
}
const mapBlob=(canvas,type)=>new Promise((ok,fail)=>canvas.toBlob(blob=>blob?ok(blob):fail(Error('导图尺寸过大，请先折叠部分分支')),type,.96));
// A single JPEG XObject keeps CJK glyphs intact even on a PDF reader without the fonts.
async function mapPDF(canvas){
  const image=await mapBlob(canvas,'image/jpeg');
  const {width,height}=canvas;
  const factor=Math.min(1,1440/Math.max(width,height));
  const w=(width*factor).toFixed(2),h=(height*factor).toFixed(2);
  const chunks=[],offsets=[0];
  let position=0;
  function add(part){chunks.push(part);position+=typeof part==='string'?part.length:part.size;}
  function obj(n,body){offsets[n]=position;add(n+' 0 obj\n'+body+'\nendobj\n');}
  add('%PDF-1.4\n');
  obj(1,'<< /Type /Catalog /Pages 2 0 R >>');
  obj(2,'<< /Type /Pages /Count 1 /Kids [3 0 R] >>');
  obj(3,`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Map 4 0 R >> >> /Contents 5 0 R >>`);
  offsets[4]=position;
  add(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.size} >>\nstream\n`);
  add(image);add('\nendstream\nendobj\n');
  const command=`q ${w} 0 0 ${h} 0 0 cm /Map Do Q\n`;
  obj(5,'<< /Length '+command.length+' >>\nstream\n'+command+'endstream');
  const xref=position;
  add('xref\n0 6\n0000000000 65535 f \n');
  for(const p of offsets.slice(1))add(String(p).padStart(10,'0')+' 00000 n \n');
  add('trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
  return new Blob(chunks,{type:'application/pdf'});
}
function exportMapDialog(){
  const count=visibleNodes().length,total=mapBook().nodes.length;
  modal.innerHTML=`<div class="picker sheetPicker"><div class="row"><h2>导出导图</h2>${iconBtn('close','x','关闭')}</div>
    <label>导出范围<select id="sheetScope"><option value="all">完整导图 · ${total} 个节点</option>${count===total?'':'<option value="visible">保留折叠 · '+count+' 个节点</option>'}</select></label>
    <div id="sheetPreview"></div>
    <p>仅包含节点标题、连线和掌握程度。${count!==total?'完整导图会自动排版，不改变原图。':''}</p>
    <small role="alert"></small><footer><button class="outline" data-save="png">下载 PNG</button><button class="primary" data-save="pdf">下载 PDF</button></footer></div>`;
  const scope=$('#sheetScope'),preview=$('#sheetPreview'),buttons=modal.querySelectorAll('[data-save]'),error=modal.querySelector('[role=alert]');
  function renderSheet(){
    error.textContent='';
    try{preview.replaceChildren(drawMapSheet(scope.value==='all'));}
    catch(e){preview.replaceChildren();error.textContent=e.message;}
    for(const b of buttons)b.disabled=!preview.firstChild;
  }
  for(const b of buttons)b.onclick=async()=>{
    try{
      const canvas=preview.firstChild;
      const type=b.dataset.save;
      const blob=type==='pdf'?await mapPDF(canvas):await mapBlob(canvas,'image/png');
      const a=document.createElement('a');
      a.href=URL.createObjectURL(blob);
      a.download=mapBook().nodes[0].title.replace(/[\\/:*?"<>|]/g,'-')+'-'+today()+'.'+type;
      a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
    }catch(e){error.textContent=e.message;}
  };
  scope.onchange=renderSheet;
  modal.addEventListener('close',()=>preview.replaceChildren(),{once:true});
  modal.showModal();renderSheet();
}
