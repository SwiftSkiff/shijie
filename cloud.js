const cloudPanel=document.querySelector('#cloudPanel');
art.cloud='<path d="M7 18h11a4.5 4.5 0 0 0 0-9A7 7 0 1 0 7 18Z"/><path d="m9 12 2 2 4-4"/>';
const cloud=(()=>{
  const configKey='shijie-provider-v1';
  const bucket='shijie-photos';
  let config=cloudConfig,client,user,scope='',timer,busy=false,conflict=null,recovery=false;
  let status='本机保存',problem='',view='home',switching=false;
  const configured=cfg=>/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(cfg?.url)&&/^sb_publishable_[\w-]{15,}$/.test(cfg?.publishableKey);
  // Photos have immutable keys. Keep completed transfers across retries in this
  // session only, without publishing a partial workspace to localStorage.
  const uploaded=new Set(),downloads=new Map();
  let downloadBytes=0;
  function resetTransfers(){
    uploaded.clear();downloads.clear();downloadBytes=0;
  }
  const snapshot=()=>JSON.parse(JSON.stringify(store.mine));
  const dialogBusy=()=>!!(editing||document.querySelector('dialog[open]:not(#cloudPanel)'));
  const control=(action,label,style='outline')=>'<button type="button" data-cloud="'+action+'" class="'+style+'">'+label+'</button>';
  function entry(){
    return btn('cloud',icons('cloud',18)+'<b>账户与同步</b><small data-sync>'+esc(status)+'</small>','mode cloudEntry');
  }
  const attention=()=>!!(conflict||problem);
  function report(text,detail=''){
    status=text;problem=detail;
    document.querySelectorAll('[data-sync]').forEach(el=>el.textContent=text);
    const more=document.querySelector('.phoneNav [data-act=app-more]');
    if(more)more.classList.toggle('syncAlert',attention());
    if(cloudPanel.open&&view==='account')show();
  }
  function message(error){
    const msg=String(error?.message||'');
    if(/invalid login/i.test(msg))return '邮箱或密码不正确。';
    if(/email not confirmed/i.test(msg))return '请在邮箱中确认注册，再回来登录。';
    if(/rate limit|too many|after .*seconds/i.test(msg))return '请求过于频繁，请稍后再试。';
    if(/password/i.test(msg))return '请检查密码，建议使用至少 10 位且包含字母与数字的密码。';
    if(error?.code==='PGRST205'||/schema cache|bucket not found|policy|permission denied/i.test(msg))return '云端表、照片库或权限尚未配置好。请检查云项目。';
    if(error?.name==='QuotaExceededError')return '本机空间不足，请先导出备份，腾出存储空间。';
    if(error?.name==='Error'&&/^[\u4e00-\u9fff]/.test(msg))return msg;
    return '暂时无法连接云端，请检查网络和账户状态。';
  }
  async function init(){
    if(fileView)return;
    try{
      if(!configured(config))config=JSON.parse(localStorage.getItem(configKey));
      if(!configured(config))return;
      client=supabase.createClient(config.url,config.publishableKey,{auth:{
        storageKey:'shijie-auth-'+new URL(config.url).hostname,flowType:'pkce',
        detectSessionInUrl:true,persistSession:true,autoRefreshToken:true
      }});
      client.auth.onAuthStateChange((type,session)=>{
        if(type==='PASSWORD_RECOVERY')recovery=true;
        if(!key||switching||type==='INITIAL_SESSION')return;
        if((user?.id||null)!==(session?.user?.id||null)){
          switching=true;location.reload();
        }
      });
      const {data:auth,error}=await client.auth.getSession();
      if(error)throw error;
      user=auth.session?.user;
      if(user){
        scope=':'+new URL(config.url).hostname+':'+user.id;
        status='准备同步';
      }
    }catch(e){report('登录异常',message(e));}
  }
  function start(){
    if(!user)return;
    if(recovery)show('password');
    changed(100);
    setInterval(()=>{if(!document.hidden&&!conflict&&!busy&&!cloudPanel.open)changed(100);},30000);
    window.addEventListener('online',()=>changed(200));
    window.addEventListener('offline',()=>report('离线保存'));
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)changed(300);});
    document.addEventListener('close',()=>{if(store.sync.dirty)changed();},true);
  }
  function changed(delay=1200){
    if(!user||switching)return;
    if(store.sync.dirty&&!conflict)report(navigator.onLine?'待同步':'离线保存');
    clearTimeout(timer);timer=setTimeout(()=>sync(),delay);
  }
  async function readRemote(revision){
    const table=client.from('shijie_spaces');
    const {data:row,error}=await table.select('revision,updated_at').eq('user_id',user.id).maybeSingle();
    if(error)throw error;
    if(!row||row.revision===revision)return row;
    const response=await client.from('shijie_spaces').select('revision,payload,updated_at').eq('user_id',user.id).single();
    if(response.error)throw response.error;
    studyArchive.validate(response.data.payload,'full');
    return response.data;
  }
  async function push(profile,revision,base){
    studyArchive.validate(profile,'full');
    const known=new Set(studyArchive.photos(base||{}).map(r=>r.key));
    const refs=studyArchive.photos(profile).filter(r=>!known.has(r.key));
    for(const [i,ref] of refs.entries()){
      if(uploaded.has(ref.key))continue;
      report('上传照片 '+(i+1)+'/'+refs.length);
      const blob=await readPhoto(ref.key);
      const {error}=await client.storage.from(bucket).upload(user.id+'/'+ref.key+'.jpg',blob,{upsert:false,contentType:'image/jpeg'});
      if(error&&String(error.statusCode)!=='409'&&!/already exists/i.test(error.message))throw error;
      uploaded.add(ref.key);
    }
    if(switching)throw new Error('登录状态已改变');
    const row={payload:profile,revision:revision+1};
    const table=client.from('shijie_spaces');
    const query=revision?table.update(row).eq('user_id',user.id).eq('revision',revision):table.insert({...row,user_id:user.id});
    const {data:ack,error}=await query.select('revision,updated_at').maybeSingle();
    if(error&&error.code!=='23505')throw error;
    return ack;
  }
  async function stageRemote(profile,baseline,revision,initial,apply){
    // Only switch the workspace pointer after all new photos and the merge base are durable.
    const additions=[],previous=store.sync.base;
    const baseKey='sync:'+id();
    const refs=apply?studyArchive.photos(profile):[];
    for(const [i,ref] of refs.entries()){
      if(await readPhoto(ref.key,true))continue;
      let blob=downloads.get(ref.key);
      if(!blob){
        report('下载照片 '+(i+1)+'/'+refs.length);
        const response=await client.storage.from(bucket).download(user.id+'/'+ref.key+'.jpg');
        blob=response.data;
        const magic=blob?.size?new Uint8Array(await blob.slice(0,2).arrayBuffer()):[];
        if(response.error||magic[0]!==255||magic[1]!==216)throw new Error('照片未能下载，已保留本机记录。请重试。');
        if(downloadBytes+blob.size<=32*1024*1024){
          downloads.set(ref.key,blob);downloadBytes+=blob.size;
        }
      }
      additions.push({key:ref.key,blob});
    }
    additions.push({key:baseKey,blob:new Blob([JSON.stringify(baseline)],{type:'application/json'})});
    await writePhotos(additions);
    try{
      if(switching||dialogBusy()||!spaceMerge.equal(snapshot(),JSON.parse(persisted).mine))throw new Error('本机正在编辑，稍后继续同步。');
      if(apply&&!spaceMerge.equal(initial,snapshot()))throw new Error('同步中产生了新修改，稍后重新合并。');
      const mine=apply?profile:store.mine;
      const dirty=!spaceMerge.equal(apply?mine:snapshot(),baseline);
      const sync={revision,base:baseKey,dirty,last:Date.now()};
      const next={...store,mine,sync};
      persistWorkspace(next,true);
      store=next;data=store[store.mode];
    }catch(e){
      await writePhotos([],additions).catch(()=>{});
      throw e;
    }
    resetTransfers();
    if(previous)await writePhotos([],[{key:previous}]).catch(()=>{});
    if(apply&&store.mode==='mine'){
      undoStack=[];redoStack=[];runningReview=null;
      const quick=$('#quick textarea'),focused=quick===document.activeElement;
      const start=quick?.selectionStart,end=quick?.selectionEnd;
      render();
      if(focused&&$('#quick textarea')){
        $('#quick textarea').focus({preventScroll:true});
        $('#quick textarea').setSelectionRange(start,end);
      }
    }
  }
  async function sync(choice){
    if(!user||busy||switching||dialogBusy()||recovery)return;
    if(!navigator.onLine){report('离线保存');return;}
    if(conflict&&!choice&&spaceMerge.equal(conflict.local,snapshot())){
      if(status==='离线保存')report('有冲突','请确认要保留的版本。');
      return;
    }
    if(localStorage.getItem(key)!==persisted){report('需刷新','此账户在另一窗口有修改，请先刷新。');return;}
    busy=true;
    try{
      report('同步中');
      const initial=snapshot();
      if(!spaceMerge.equal(initial,JSON.parse(persisted).mine))throw new Error('本机有未保存内容，请先备份并检查存储空间。');
      const {revision,base,dirty}=store.sync;
      const remote=await readRemote(revision);
      if(!remote&&revision)throw new Error('云端记录不可用，已暂停同步，避免覆盖数据。');
      if(remote&&remote.revision<revision)throw new Error('云端版本较旧，已暂停同步。');
      if(remote?.revision===revision&&!dirty){report('已同步');return;}
      const baseFile=base&&await readPhoto(base,true);
      // A missing baseline must never lead to an automatic merge of divergent edits.
      const prior=baseFile?JSON.parse(await baseFile.text()):undefined;
      if(remote&&remote.revision!==revision){
        // Never apply an old decision to a different revision or a changed local draft.
        const current=conflict&&conflict.revision===remote.revision&&spaceMerge.equal(conflict.local,initial);
        if(!current)choice=null;
        const whole=(label)=>({
          result:choice?.[0]==='remote'?remote.payload:initial,
          conflicts:[{label,local:'保留本机整个空间',remote:'使用云端整个空间'}]
        });
        let merged;
        if(!dirty)merged={result:remote.payload,conflicts:[]};
        else if(!prior)merged=whole('首次同步前两端都有修改，请先备份再选一个空间');
        else if(current&&conflict.whole)merged=whole(conflict.details[0].label);
        else merged=spaceMerge.combine(prior,initial,remote.payload,choice);
        let wholeSpace=!prior||!!(current&&conflict.whole);
        try{studyArchive.validate(merged.result,'full');}
        catch{
          // Selecting a deleted parent and a modified child can break a tree.
          // Ask again before falling back to a full-space replacement.
          choice=null;wholeSpace=true;
          merged=whole('所选内容的关联关系不完整，请先备份再选一个空间');
        }
        if(merged.conflicts.length&&!choice){
          conflict={revision:remote.revision,local:initial,details:merged.conflicts,picks:[],whole:wholeSpace};
          report('有冲突',wholeSpace?'需要选择完整空间，确认后会覆盖另一端。':'两端修改了相同内容。请逐项选择要保留的版本，其余修改会自动合并。');
          return;
        }
        await stageRemote(merged.result,remote.payload,remote.revision,initial,true);
        conflict=null;
      }else{
        const ack=await push(initial,revision,prior);
        if(!ack){report('重新合并');changed(300);return;}
        await stageRemote(initial,initial,ack.revision,initial,false);
      }
      if(!store.sync.dirty)planner.rollover();
      if(store.sync.dirty)changed(200);
      else report('已同步');
    }catch(e){report('待重试',message(e));}
    finally{busy=false;if(view==='account'&&cloudPanel.open)show();}
  }
  const input=(name,label,type='text',auto='off',min=1)=>'<label class="field">'+label+'<input required name="'+name+'" type="'+type+'" autocomplete="'+auto+'" minlength="'+min+'"></label>';
  function canMigrate(){
    if(store.mode!=='mine'||backupPrefs().guestCopied||!store.sync.revision||store.sync.dirty||conflict||busy)return false;
    try{
      const source=JSON.parse(localStorage.getItem('shijie-2028-v1'))?.mine;
      return source&&!!(source.savedTopics?.length||source.planner||source.tasks.length||source.notes.length||source.items.length||source.schools.length||
        source.study.mistakes.length||Object.keys(source.study.progress).length||Object.keys(source.study.annotations).length||
        Object.keys(source.study.customWords).length||source.maps.length>1||source.maps[0].nodes.length>5||
        source.phoneDesk||allCards(source.desk).some(c=>customKinds.includes(c.kind))||source.contact||source.name!=='同学');
    }catch{return false;}
  }
  function conflictBody(){
    const {details,picks}=conflict;
    const comparisons=details.map((c,i)=>{
      const options=['local','remote'].map(side=>
        '<label><input type="radio" name="pick-'+i+'" data-sync-pick="'+i+'" value="'+side+'" '+(picks[i]===side?'checked':'')+'>'+
        '<span><b>'+(side==='local'?'本机':'云端')+'</b>'+esc(c[side])+'</span></label>').join('');
      return '<article><strong>'+ (i+1)+' · '+esc(c.label)+'</strong>'+options+'</article>';
    }).join('');
    return '<section class="diffs">'+(details.length>1?'<div class="cloudActions">'+control('local','全选本机')+control('remote','全选云端')+'</div>':'')+
      comparisons+'<div class="cloudActions"><small id="pickCount"></small>'+control('resolve','确认选择','primary')+'</div></section>';
  }
  function updatePicks(){
    if(!conflict||!cloudPanel.querySelector('#pickCount'))return;
    const left=conflict.details.length-conflict.picks.filter(Boolean).length;
    cloudPanel.querySelector('#pickCount').textContent=left?'还有 '+left+' 项待选择':'已选好 '+conflict.details.length+' 项';
    cloudPanel.querySelector('[data-cloud=resolve]').disabled=busy||!!left;
  }
  cloudPanel.addEventListener('change',e=>{
    if(!conflict||busy||!e.target.matches('[data-sync-pick]'))return;
    conflict.picks[Number(e.target.dataset.syncPick)]=e.target.value;
    updatePicks();
  });
  function accountBody(){
    const last=store.sync.last;
    const stats=store.mine;
    const details=conflict?conflictBody():'';
    const migrate=canMigrate()?'<details class="guestTransfer"><summary>迁移未登录时的个人资料</summary><small>读取本浏览器的个人模式和错题照片，预览后再决定是否替换账号内容。原资料会保留。</small>'+control('migrate','预览本机资料')+'</details>':'';
    return '<div class="cloudIdentity">'+icons('cloud',27)+'<div><b>'+esc(user.email)+'</b><small>'+esc(status)+' · '+(last?'上次同步 '+backupTime(last):'尚未完成首次同步')+'</small></div></div>'+
      '<div class="cloudTotals">'+[[stats.tasks.length,'计划'],[stats.notes.length,'复盘'],[stats.study.mistakes.length,'错题'],[studyArchive.photos(stats).length,'照片']].map(([n,label])=>'<span><b>'+n+'</b>'+label+'</span>').join('')+'</div>'+
      '<p>只同步当前账号的个人模式。示例模式和未登录时的本机资料相互独立。'+(store.mode==='demo'?'你正在查看示例模式。':'')+'</p>'+
      (problem?'<p class="cloudWarning">'+esc(problem)+'</p>':'')+details+migrate+
      '<div class="cloudActions">'+(conflict?'':control('sync',busy?'同步中…':'立即同步','primary'))+control('backup','备份与迁移')+control('logout','退出登录','signOut')+'</div>'+
      '<small>离线修改会在重连后同步。退出后本机保留该账号的离线副本，重新登录同一账号后可继续使用。</small>';
  }
  function show(target){
    view=recovery?'password':user?'account':fileView?'file':!client?'setup':target||'login';
    const labels={setup:'连接云项目',file:'账户与同步',login:'登录拾阶',signup:'创建账户',reset:'找回密码',password:'设置新密码',account:'账户与同步'};
    let body='';
    if(view==='file')body='<p>当前是文件版。请打开桌面应用或 HTTPS 版使用账号。旧记录可通过完整备份迁移。</p>'+control('install','安装与离线','primary');
    else if(view==='account')body=accountBody();
    else if(view==='setup'){
      body='<div class="cloudIdentity">'+icons('cloud',28)+'<div><b>当前仅保存在本机</b><small>此版本暂未绑定云项目</small></div></div>'+
      '<p>可继续离线使用。连接专用 Supabase 项目后，可注册账号并同步个人空间。</p>'+
      '<details><summary>连接自己的 Supabase 项目</summary><p>请先在你信任的项目中执行拾阶建表脚本。只填写项目公开信息，不要填写数据库密码或服务端密钥。</p><form id="cloudForm">'+
      input('url','项目地址（https://项目编号.supabase.co）','url')+input('publishableKey','公开密钥（sb_publishable_ 开头）')+
      '<button class="primary">连接此项目</button></form></details>';
    }else{
      const signup=view==='signup',reset=view==='reset',password=view==='password';
      body='<p>'+(reset?'输入注册邮箱。请在当前浏览器打开邮件中的重置链接。':password?'请为当前账号设置新的登录密码。':'登录后进入独立的个人空间。学习记录、简历资料和错题照片会同步到此项目。')+'</p>'+
        '<form id="cloudForm">'+(password?'':input('email','邮箱','email','email'))+
        (reset?'':input('password',signup||password?'密码（至少 8 位）':'密码','password',signup||password?'new-password':'current-password',signup||password?8:1))+
        '<button class="primary">'+(reset?'发送重置邮件':labels[view])+'</button></form>'+
        (password?'':'<div class="cloudActions">'+(signup||reset?control('login','返回登录','textLink'):control('signup','注册账号','textLink')+control('reset','忘记密码','textLink'))+'</div>')+
        '<small>云项目 · '+esc(new URL(config.url).hostname)+'</small>'+
        (!configured(cloudConfig)&&!password?control('disconnect','断开自选项目','textLink'):'')+
        (password||reset?'':'<small>本机旧资料不会自动上传。首次同步后可在「账户与同步」中预览迁移，跨设备请使用完整备份。</small>');
    }
    cloudPanel.innerHTML='<div class="row"><h2>'+labels[view]+'</h2>'+control('close',icons('x'),'icon')+'</div>'+body+'<div role="status" id="cloudNotice"></div>';
    cloudPanel.querySelector('[data-cloud=close]').setAttribute('aria-label','关闭');
    if(!cloudPanel.open)cloudPanel.showModal();
    updatePicks();
    if(busy)cloudPanel.querySelectorAll('button:not(.icon),[data-sync-pick]').forEach(b=>b.disabled=true);
    if(view==='password')cloudPanel.querySelector('input').focus();
  }
  function notice(text){
    const area=cloudPanel.querySelector('#cloudNotice');
    if(area)area.textContent=text;
  }
  function returnUrl(){return new URL('./',location.href).href;}
  cloudPanel.addEventListener('submit',async e=>{
    e.preventDefault();
    const form=e.target;
    const submit=form.querySelector('button');
    if(submit.disabled)return;
    const fields=Object.fromEntries(new FormData(form));
    submit.disabled=true;
    notice('正在连接…');
    try{
      if(view==='setup'){
        fields.url=fields.url.trim().replace(/\/+$/,'');
        fields.publishableKey=fields.publishableKey.trim();
        if(!configured(fields))throw new Error('请核对 Supabase 项目地址与公开密钥。');
        localStorage.setItem(configKey,JSON.stringify(fields));
        location.reload();return;
      }
      const auth=client.auth;
      const params={email:fields.email?.trim(),password:fields.password};
      let response;
      if(view==='signup')response=await auth.signUp({...params,options:{emailRedirectTo:returnUrl()}});
      else if(view==='login')response=await auth.signInWithPassword(params);
      else if(view==='reset')response=await auth.resetPasswordForEmail(params.email,{redirectTo:returnUrl()});
      else if(view==='password')response=await auth.updateUser({password:params.password});
      if(response.error)throw response.error;
      if(view==='password'){recovery=false;show();changed(100);return;}
      if(response.data.session){
        switching=true;location.replace(returnUrl());return;
      }
      show('login');notice('请前往邮箱查看邮件，并在当前浏览器中打开确认链接。');
    }catch(error){notice(message(error));}
    finally{submit.disabled=false;}
  });
  cloudPanel.addEventListener('click',async e=>{
    const action=e.target.closest('[data-cloud]')?.dataset.cloud;
    if(!action)return;
    if(action==='close')return cloudPanel.close();
    if(action==='install'){cloudPanel.close();return showAppInfo();}
    if(action==='backup'){cloudPanel.close();return openBackup();}
    if(['login','signup','reset'].includes(action))return show(action);
    if(action==='disconnect'){localStorage.removeItem(configKey);location.reload();return;}
    if(action==='migrate'&&canMigrate()){cloudPanel.close();return previewGuest();}
    if(action==='sync')return sync();
    if(conflict&&!busy&&(action==='local'||action==='remote')){
      conflict.picks=conflict.details.map(()=>action);
      cloudPanel.querySelectorAll('[data-sync-pick]').forEach(el=>el.checked=el.value===action);
      return updatePicks();
    }
    if(conflict&&!busy&&action==='resolve'&&conflict.picks.filter(Boolean).length===conflict.details.length){
      return sync(conflict.picks.slice());
    }
    if(action==='logout'&&!busy){
      const button=e.target.closest('button');
      if(!button.dataset.confirm){
        button.dataset.confirm='1';button.textContent='确认退出';
        notice(store.sync.dirty?'还有修改未上传，将保留在本机。':'退出后将返回原来的本机空间。');return;
      }
      switching=true;
      try{
        const {error}=await client.auth.signOut({scope:'local'});
        if(error)throw error;
        location.replace(returnUrl());
      }catch(e){switching=false;notice(message(e));}
    }
  });
  return {init,entry,show,start,changed,namespace:()=>scope,email:()=>user?.email,attention,status:()=>status};
})();
