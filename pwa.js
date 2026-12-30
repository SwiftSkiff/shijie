const appPanel=document.querySelector('#appPanel');
const fileView=location.protocol==='file:';
const standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
let installEvent,appRegistration;
let cacheState=fileView?'本地文件版':'正在准备离线资源';
const localApp='http://127.0.0.1:41728/';
function appEntry(){
  return btn('app-info',icons('download',17)+'<b>安装与离线</b><small class="appState"></small>','mode appEntry');
}
function phoneNavigation(){
  const item=i=>btn('nav',icons(nav[i][0],20)+'<span>'+['工作台','计划','复盘'][i]+'</span>',page===i?'current':'',i);
  return '<div class="phoneNav" role="navigation" aria-label="常用功能">'+item(0)+item(1)+
    btn('app-snap','<i>'+icons('camera',21)+'</i><span>收题</span>','snapEntry')+
    item(2)+btn('app-more',icons('layers',20)+'<span>更多</span>',(page>2?'current':'')+(cloud.attention()?' syncAlert':''))+'</div>';
}
function showAppSheet(title,body,kind){
  appPanel.dataset.panel=kind;
  appPanel.innerHTML='<div class="row"><h2>'+title+'</h2>'+iconBtn('app-close','x','关闭')+'</div>'+body;
  if(!appPanel.open)appPanel.showModal();
}
function moreTools(){
  const link=(action,icon,title,val='')=>btn(action,icons(icon,21)+title,'',val);
  showAppSheet('更多功能','<div class="moreLinks">'+
    toolsList.map(k=>link('study-'+k,modules[k][1],modules[k][0])).join('')+
    [3,4,5].map(i=>link('nav',...nav[i],i)).join('')+
    link('review-open','calendar-clock','今日复习')+
    link('backup','database','数据管理')+link('app-info','download','安装与离线')+
    link('cloud','cloud','账户与同步<small data-sync>'+esc(cloud.status())+'</small>')+'</div>','more');
}
function showAppInfo(){
  const isApple=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const pending=appRegistration?.waiting;
  const ready=cacheState==='离线资源已就绪';
  let contents='<div class="appBadge"><img src="./icon-192.png" alt="" width="52" height="52"><div><h3>拾阶 · 学习工作台</h3><small>'+cacheState+'</small></div></div>';
  if(fileView){
    contents+='<p>当前通过文件打开。请双击同目录的「启动拾阶.cmd」，再从应用版安装。</p><a class="primary" href="'+localApp+'" target="_blank" rel="noopener">打开本机应用版</a>';
  }else{
    if(standalone())contents+='<p>正在独立窗口中使用拾阶。</p>';
    else if(installEvent)contents+=btn('app-install',icons('download',17)+'安装拾阶','primary');
    else if(isApple)contents+='<p>用 Safari 打开此页，轻点分享按钮，选择「添加到主屏幕」。如有「作为网页 App 打开」，请保持开启。</p>';
    else contents+='<p>用 Edge 或 Chrome 打开，点击地址栏的安装图标，或在浏览器菜单中选择「安装应用」或「添加到主屏幕」。</p>';
    contents+='<p>'+(ready?'已保存应用、词库和章节。离线可写计划、记复盘、收集和重做错题。外部链接需要联网。':'请在首次使用时保持连接，直到离线资源就绪。')+'</p>';
    if(pending)contents+=btn('app-update','更新并重新打开','outline')+'<small>请先保存修改，更新会重新加载当前窗口。</small>';
    else if(!ready)contents+=btn('app-check','重新检查','outline');
    if(location.hostname==='127.0.0.1'||location.hostname==='localhost')contents+='<small>此地址仅供本机使用。手机安装需在手机浏览器打开部署后的 HTTPS 地址。</small>';
  }
  contents+='<div class="migration"><b>从其他设备或文件版迁移</b><p>未登录时各入口独立存储。在原入口导出个人模式的完整备份，再到新入口选择「数据管理 → 导入恢复」。</p>'+btn('backup',icons('database',16)+'数据管理','outline')+'</div>';
  showAppSheet('安装与离线',contents,'info');
}
function refreshAppState(){
  const tag=document.querySelector('.appState');
  if(tag)tag.textContent=appRegistration?.waiting?'可更新':!navigator.onLine?'离线':installEvent?'可安装':'';
  if(appPanel.open&&appPanel.dataset.panel==='info')showAppInfo();
}
async function checkCache(repair=false){
  const worker=appRegistration?.active;
  if(!worker)return;
  const channel=new MessageChannel();
  channel.port1.onmessage=e=>{
    cacheState=e.data.ready?'离线资源已就绪':'离线缓存不完整';
    channel.port1.close();refreshAppState();
  };
  worker.postMessage(repair?'repair':'status',[channel.port2]);
}
async function startOffline(){
  if(fileView)return;
  if(!isSecureContext||!('serviceWorker' in navigator)){
    cacheState='此环境无法启用离线缓存';refreshAppState();return;
  }
  try{
    appRegistration=await navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'});
    const observe=()=>{
      const worker=appRegistration.installing;
      if(!worker)return;
      worker.onstatechange=()=>{
        if(worker.state==='redundant'&&!appRegistration.active)cacheState='离线资源准备失败';
        refreshAppState();
      };
    };
    appRegistration.onupdatefound=observe;
    observe();
    refreshAppState();
    navigator.serviceWorker.ready.then(()=>checkCache());
  }catch{
    cacheState='离线资源准备失败，请检查连接';refreshAppState();
  }
}
window.addEventListener('beforeinstallprompt',e=>{
  e.preventDefault();installEvent=e;refreshAppState();
});
window.addEventListener('appinstalled',()=>{installEvent=null;refreshAppState();toast('拾阶已安装');});
for(const name of ['online','offline'])window.addEventListener(name,refreshAppState);
document.addEventListener('click',async e=>{
  const button=e.target.closest('button[data-act]');
  if(!button)return;
  const action=button.dataset.act;
  if(appPanel.contains(button)&&!['app-info','app-check','app-install','app-update'].includes(action))appPanel.close();
  if(action==='app-more')moreTools();
  if(action==='app-info')showAppInfo();
  if(action==='app-snap'){
    collectMistake();
    if(matchMedia('(pointer:coarse)').matches)startCamera();
  }
  if(action==='app-install'&&installEvent){
    const prompt=installEvent;
    installEvent=null;
    try{await prompt.prompt();await prompt.userChoice;}catch{}
    refreshAppState();
  }
  if(action==='app-check'){
    await startOffline();
    if(appRegistration){
      try{await appRegistration.update();}catch{}
      checkCache(true);
    }
  }
  if(action==='app-update'&&appRegistration?.waiting){
    navigator.serviceWorker.addEventListener('controllerchange',()=>location.reload(),{once:true});
    appRegistration.waiting.postMessage('activate');
  }
});
window.addEventListener('DOMContentLoaded',async()=>{
  startOffline();
  await workspaceReady;
  const open=new URLSearchParams(location.search).get('open');
  if(!['review','map','capture'].includes(open))return;
  if(!fileView)history.replaceState(null,'',location.pathname);
  if(open==='review')reviewAction('open');
  if(open==='map')openMap();
  if(open==='capture')collectMistake();
});
