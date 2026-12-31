// .shijie v1: "SJB1", uint32 LE manifest size, 32-byte SHA-256, UTF-8 JSON,
// then one JPEG per photo reference, in question order. Hash photos individually
// so large notebooks never need a single in-memory buffer or base64 conversion.
const studyArchive=(()=>{
  const encoder=new TextEncoder();
  const day=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v)&&localDate(dateObj(v))===v;
  const str=v=>typeof v==='string';
  const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
  const strings=v=>Array.isArray(v)&&v.every(str);
  const positive=v=>Number.isSafeInteger(v)&&v>0;
  const identifier=v=>str(v)&&/^[a-z0-9_-]+$/i.test(v);
  function check(condition,message='备份内容不完整或格式有误'){
    if(!condition)throw new Error(message);
  }
  function unique(rows,validate=identifier){
    check(Array.isArray(rows));
    const seen=new Set();
    for(const row of rows){
      check(object(row)&&validate(row.id)&&!seen.has(row.id),'记录编号无效或文件内有重复编号');
      seen.add(row.id);
    }
    return seen;
  }
  function checkPractice(row){
    for(const k of ['deferUntil','lastReview','nextReview'])if(row[k]!=null)check(day(row[k]));
    if(row.lastRating!=null)check([1,2,3].includes(row.lastRating));
    if(row.practiceDays!=null){
      check(object(row.practiceDays));
      for(const [d,a] of Object.entries(row.practiceDays)){
        check(day(d)&&Array.isArray(a)&&a.length===3&&a.every(n=>n===0||positive(n)));
      }
    }
  }
  function photos(profile){
    return (profile.study?.mistakes||[]).flatMap(q=>q.photos||[]);
  }
  function validate(profile,kind){
    check(object(profile)&&['full','study','errors'].includes(kind));
    if(kind!=='errors'){
      unique(profile.tasks);unique(profile.notes);
      for(const t of profile.tasks){
        check(day(t.day)&&str(t.title)&&str(t.subject)&&positive(t.minutes)&&(t.resource===undefined||str(t.resource)));
        check(t.done===undefined||typeof t.done==='boolean');
        if(t.stageId!==undefined)check(identifier(t.stageId)&&positive(t.step)&&(t.fixedDate===undefined||typeof t.fixedDate==='boolean'));
        if(t.plannedMinutes!==undefined)check(positive(t.plannedMinutes));
        if(t.missedDay!==undefined)check(day(t.missedDay));
      }
      for(const n of profile.notes)check(day(n.day)&&str(n.body));
    }
    if(kind==='study')return;
    if(profile.savedTopics!==undefined)check(strings(profile.savedTopics)&&profile.savedTopics.every(s=>s.trim()&&s.length<=100));
    if(profile.planner!==undefined){
      const p=profile.planner;
      check(object(p)&&positive(p.limit)&&p.limit<=1440&&typeof p.auto==='boolean');
      check(Array.isArray(p.breaks)&&p.breaks.every(day));
      check(Array.isArray(p.off)&&p.off.every(n=>Number.isInteger(n)&&n>=0&&n<7));
      const goals=unique(p.goals);
      for(const g of p.goals){
        check(str(g.title)&&str(g.subject)&&positive(g.minutes)&&g.minutes<=1440&&day(g.start)&&day(g.end));
        check(g.end>=g.start&&dayDistance(g.start,g.end)<=730);
      }
      for(const t of profile.tasks)if(t.stageId)check(goals.has(t.stageId));
    }
    const s=profile.study;
    check(object(s));
    unique(s.mistakes,v=>str(v)&&v.length>0);
    const keys=new Set();
    for(const q of s.mistakes){
      check(strings(q.knowledgePoints)&&Number.isFinite(q.nextReviewAt)&&Array.isArray(q.photos??[]));
      for(const k of ['question','subject','errorReason','correctAnswer'])check(q[k]===undefined||str(q[k]));
      checkPractice(q);
      for(const p of q.photos||[]){
        check(identifier(p.key)&&!keys.has(p.key)&&['answer','question'].includes(p.role));
        if(p.mask!==undefined){
          const {x,y,w,h}=p.mask||{};
          check(p.role==='question'&&[x,y,w,h].every(Number.isFinite)&&x>=0&&y>=0&&w>0&&h>0&&x+w<=1.000001&&y+h<=1.000001,'答案遮挡范围有误');
        }
        keys.add(p.key);
      }
    }
    if(kind==='errors')return;
    check([profile.name,profile.edu,profile.title].every(str)&&day(profile.goal));
    unique(profile.items);unique(profile.schools);
    for(const item of profile.items)check(str(item.title)&&str(item.type)&&str(item.body));
    for(const school of profile.schools)check(str(school.name)&&str(school.major));
    check(object(s.progress)&&object(s.customWords)&&object(s.annotations)&&strings(s.finished)&&Object.hasOwn(books,s.book));
    check(Object.values(s.customWords).every(str)&&Object.values(s.annotations).every(str));
    for(const w of Object.values(s.progress))check(object(w)&&day(w.nextReview)&&Number.isSafeInteger(w.reps));
    check(unique(profile.maps).has(profile.activeMap));
    const nodeIds=new Set();
    for(const map of profile.maps){
      const ids=unique(map.nodes);
      const root=map.nodes[0];
      check(root&&root.parent===null);
      const parents=new Map();
      for(const n of map.nodes){
        check(!nodeIds.has(n.id)&&[n.title,n.cue,n.note].every(str)&&strings(n.links));
        if(n.references!==undefined)check(strings(n.references)&&n.references.every(k=>/^(chapter|note|task):[a-z0-9_-]+$/i.test(k)));
        check(Number.isFinite(n.x)&&Number.isFinite(n.y)&&[0,1,2,3].includes(n.level));
        check(n===root||ids.has(n.parent));
        checkPractice(n);
        nodeIds.add(n.id);
        parents.set(n.id,n.parent);
      }
      const connected=new Set([root.id]);
      for(const n of map.nodes){
        const path=new Set();
        let key=n.id;
        while(!connected.has(key)){
          check(!path.has(key),'导图的父子关系有误');
          path.add(key);
          key=parents.get(key);
        }
        for(const k of path)connected.add(k);
      }
    }
    const desk=profile.desk;
    check(object(desk)&&Array.isArray(desk.cards)&&Array.isArray(desk.hidden));
    const cards=desk.cards.concat(desk.hidden);
    unique(cards);
    for(const c of cards){
      check(str(c.kind)&&Object.hasOwn(modules,c.kind)&&str(c.title)&&positive(c.w)&&positive(c.h));
      for(const k of ['x','y','mobileHeight'])if(c[k]!=null)check(Number.isSafeInteger(c[k])&&c[k]>=0);
      if(customKinds.includes(c.kind))check(str(c.body));
      if(c.kind==='list')check(Array.isArray(c.checked)&&c.checked.every(Number.isSafeInteger));
      if(c.kind==='link')check(/^https?:\/\//i.test(c.body));
    }
    function layout(refs,phone){
      unique(refs);
      for(const r of refs){
        check(positive(r.h));
        if(!phone){
          check(positive(r.w)&&r.w<=12);
          for(const k of ['x','y'])check(Number.isSafeInteger(r[k])&&r[k]>=0);
        }
      }
    }
    if(profile.phoneDesk!==undefined)layout(profile.phoneDesk,true);
    for(const k of ['deskTemplates','phoneTemplates']){
      if(profile[k]===undefined)continue;
      unique(profile[k]);
      for(const t of profile[k]){
        check(str(t.name)&&t.name.trim()&&t.name.length<=24);
        layout(t.cards,k==='phoneTemplates');
      }
    }
    check(object(profile.review)&&positive(profile.review.minutes)&&strings(profile.review.order));
  }
  async function digest(bytes){
    check(globalThis.crypto?.subtle,'请使用支持本地文件校验的浏览器');
    return new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  }
  const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  function payload(profile,kind){
    if(kind==='study')return {tasks:profile.tasks,notes:profile.notes};
    if(kind==='errors')return {study:{mistakes:profile.study.mistakes}};
    return profile;
  }
  async function pack(profile,kind,mode,progress,loadPhoto=readPhoto){
    const content=structuredClone(payload(profile,kind));
    validate(content,kind);
    const refs=photos(content),images=[],files=[];
    for(const ref of refs){
      progress?.(files.length+1,refs.length);
      const blob=await loadPhoto(ref.key).catch(()=>null);
      check(blob?.size,'有错题照片无法读取，请检查原图与浏览器存储权限');
      images.push({size:blob.size,hash:hex(await digest(await blob.arrayBuffer()))});
      files.push(blob);
    }
    const created=Date.now();
    const meta=encoder.encode(JSON.stringify({version:1,kind,mode,created,content,images}));
    const header=new Uint8Array(40);
    header.set(encoder.encode('SJB1'));
    new DataView(header.buffer).setUint32(4,meta.length,true);
    header.set(await digest(meta),8);
    return new Blob([header,meta,...files],{type:'application/octet-stream'});
  }
  async function unpack(file,mode,progress){
    const head=new Uint8Array(await file.slice(0,40).arrayBuffer());
    check(head.length===40&&new TextDecoder().decode(head.slice(0,4))==='SJB1','请选择由拾阶生成的 .shijie 文件');
    const size=new DataView(head.buffer).getUint32(4,true);
    check(size>0&&size<=32*1024*1024&&size+40<=file.size,'文件大小异常，请检查备份是否完整');
    const bytes=await file.slice(40,40+size).arrayBuffer();
    check(hex(await digest(bytes))===hex(head.slice(8)),'文件校验失败，请重新选择完整的备份');
    const meta=JSON.parse(new TextDecoder().decode(bytes));
    check(meta.version===1&&positive(meta.created)&&meta.created<8640000000000000&&Array.isArray(meta.images));
    check(['demo','mine'].includes(meta.mode));
    check(meta.mode===mode,'该文件属于'+(meta.mode==='demo'?'示例':'个人')+'模式，请切换模式后再导入');
    validate(meta.content,meta.kind);
    const refs=photos(meta.content);
    check(meta.images.length===refs.length);
    let offset=40+size;
    const files=new Map();
    for(const [i,image] of meta.images.entries()){
      progress?.(i+1,refs.length);
      check(positive(image.size)&&image.size<=64*1024*1024&&offset+image.size<=file.size,'照片数据不完整');
      const blob=file.slice(offset,offset+image.size,'image/jpeg');
      const bytes=await blob.arrayBuffer();
      const magic=new Uint8Array(bytes,0,2);
      check(magic[0]===255&&magic[1]===216&&hex(await digest(bytes))===image.hash,'照片校验失败，请重选备份');
      files.set(refs[i].key,blob);
      offset+=image.size;
    }
    check(offset===file.size);
    return {...meta,files};
  }
  return {photos,pack,unpack,validate};
})();

