// Stable comparison matters because PostgreSQL jsonb reorders object properties.
const spaceMerge=(()=>{
  const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
  function equal(a,b){
    if(a===b)return true;
    if(Array.isArray(a)&&Array.isArray(b))return a.length===b.length&&a.every((v,i)=>equal(v,b[i]));
    if(!object(a)||!object(b))return false;
    const keys=Object.keys(a);
    return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&equal(a[k],b[k]));
  }
  const rows=new Set(['tasks','notes','schools','items','maps','nodes','mistakes','goals','deskTemplates','phoneTemplates']);
  const title={planner:'学习节奏',goals:'阶段目标',tasks:'学习计划',notes:'复盘',schools:'院校',items:'经历',maps:'导图',nodes:'节点',study:'学习资料',mistakes:'错题',desk:'电脑工作台',phoneDesk:'手机工作台',deskTemplates:'电脑模板',phoneTemplates:'手机模板',review:'复习安排',annotations:'章节批注',progress:'单词进度',customWords:'词表'};
  const preview=x=>x===undefined?'已删除':String(x?.title||x?.question||x?.body||x?.name||(typeof x==='object'?JSON.stringify(x):x)).slice(0,90);
  const fields={limit:'每日学习上限',auto:'自动顺延',off:'固定休息日',breaks:'临时休息日',start:'开始日',end:'截止日',title:'标题',body:'正文',name:'名称',day:'日期',minutes:'分钟',subject:'科目',question:'题目',correctAnswer:'答案',explanation:'解析',note:'笔记',cue:'提示',level:'掌握程度',goal:'目标日期',contact:'联系方式',edu:'学历',lastRating:'上次评分',nextReview:'下次复习',nextReviewAt:'下次复习',reps:'复习次数',streak:'连续答对',reviewStreak:'连续答对',references:'关联笔记与计划',photos:'照片'};
  function describe(value,key){
    if(value===undefined)return '已删除';
    if(key==='phoneDesk')return value.map(r=>r.id+' · '+r.h+' 行').join(' / ')||'空白工作台';
    if(key==='desk'&&value.cards)return value.cards.map(card=>card.title+' ('+card.x+','+card.y+' · '+card.w+'×'+card.h+')').join(' / ');
    if(key==='nextReviewAt'&&typeof value==='number')return new Date(value).toLocaleString('zh-CN');
    if(key==='photos'&&Array.isArray(value))return value.map(p=>(p.role==='answer'?'答案图':'题目图')+' · '+p.key.slice(-5)).join('、')||'无照片';
    return typeof value==='object'?JSON.stringify(value):String(value)||'（空白）';
  }
  // Before separate phone layouts, mobile read desktop order and legacy heights.
  const legacyPhone=desk=>desk.cards.map(c=>({id:c.id,h:c.mobileHeight||({exam:4,errors:3,words:3,library:3,map:3}[c.kind]||c.h)}));
  function combine(base,local,remote,choice){
    const conflicts=[];
    function merge(a,b,c,key,label){
      if(equal(b,c)||equal(c,a))return b;
      if(equal(b,a))return c;
      if(['savedTopics','references','phoneTemplates','deskTemplates'].includes(key)&&a===undefined)a=[];
      if(key==='phoneDesk'&&a===undefined&&base?.desk?.cards){
        const legacy=legacyPhone(base.desk);
        if(equal(b,legacy))return c;
        if(equal(c,legacy))return b;
      }
      if(Array.isArray(b)&&Array.isArray(c)&&Array.isArray(a)){
        if(rows.has(key)){
          const index=list=>new Map(list.map(o=>[o.id,o]));
          const left=index(b),right=index(c),prior=index(a);
          const ids=new Set([...left.keys(),...right.keys()]);
          return Array.from(ids,id=>{
            const item=left.get(id)||right.get(id);
            return merge(prior.get(id),left.get(id),right.get(id),'item',title[key]+' · '+preview(item).slice(0,30));
          }).filter(Boolean);
        }
        if(key==='finished'||key==='links'||key==='references'||key==='savedTopics'){
          return [...new Set([...b,...c])].filter(v=>!a.includes(v)||(b.includes(v)&&c.includes(v)));
        }
      }
      // Layout coordinates and the active tree must remain internally consistent.
      if(key==='planner'&&a===undefined)a={limit:180,off:[6],breaks:[],auto:true,goals:[]};
      if(key==='practiceDays'&&a===undefined)a={};
      if(object(a)&&object(b)&&object(c)&&!['desk','review'].includes(key)){
        const keys=new Set([...Object.keys(a),...Object.keys(b),...Object.keys(c)]);
        const get=(v,k)=>Object.hasOwn(v,k)?v[k]:undefined;
        const entries=[];
        for(const k of keys){
          const dictionary=['progress','annotations','customWords','practiceDays'].includes(key);
          const nextLabel=dictionary?label+' · '+k:Object.hasOwn(title,k)?title[k]:label;
          const value=merge(get(a,k),get(b,k),get(c,k),dictionary?'entry':k,nextLabel);
          if(value!==undefined)entries.push([k,value]);
        }
        return Object.fromEntries(entries);
      }
      if(['activeMap','last','lastSubject','book'].includes(key))return b;
      const side=Array.isArray(choice)?choice[conflicts.length]:choice;
      const field=Object.hasOwn(fields,key)?' · '+fields[key]:'';
      conflicts.push({label:label+field,local:describe(b,key),remote:describe(c,key)});
      return side==='remote'?c:b;
    }
    const result=merge(base,local,remote,'profile','个人资料');
    // A second device can delete the currently selected map.
    if(result.maps?.length&&!result.maps.some(m=>m.id===result.activeMap)){
      return {result:{...result,activeMap:result.maps[0].id},conflicts};
    }
    return {result,conflicts};
  }
  return {equal,combine,legacyPhone};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=spaceMerge;
