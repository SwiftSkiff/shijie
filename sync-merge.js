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
  const rows=new Set(['tasks','notes','schools','items','maps','nodes','mistakes']);
  const title={tasks:'学习计划',notes:'复盘',schools:'院校',items:'经历',maps:'导图',nodes:'节点',study:'学习资料',mistakes:'错题',desk:'工作台',review:'复习安排',annotations:'章节批注',progress:'单词进度',customWords:'词表'};
  const preview=x=>x===undefined?'已删除':String(x?.title||x?.question||x?.body||x?.name||(typeof x==='object'?JSON.stringify(x):x)).slice(0,90);
  function combine(base,local,remote,choice){
    const conflicts=[];
    function merge(a,b,c,key,label){
      if(equal(b,c)||equal(c,a))return b;
      if(equal(b,a))return c;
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
        if(key==='finished'||key==='links'){
          return [...new Set([...b,...c])].filter(v=>!a.includes(v)||(b.includes(v)&&c.includes(v)));
        }
      }
      // Layout coordinates and the active tree must remain internally consistent.
      if(object(a)&&object(b)&&object(c)&&!['desk','review'].includes(key)){
        const keys=new Set([...Object.keys(a),...Object.keys(b),...Object.keys(c)]);
        const get=(v,k)=>Object.hasOwn(v,k)?v[k]:undefined;
        const entries=[];
        for(const k of keys){
          const value=merge(get(a,k),get(b,k),get(c,k),k,Object.hasOwn(title,k)?title[k]:label);
          if(value!==undefined)entries.push([k,value]);
        }
        return Object.fromEntries(entries);
      }
      if(['activeMap','last','lastSubject','book'].includes(key))return b;
      conflicts.push({label,local:preview(b),remote:preview(c)});
      return choice==='remote'?c:b;
    }
    const result=merge(base,local,remote,'profile','个人资料');
    return {result,conflicts};
  }
  return {equal,combine};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=spaceMerge;
