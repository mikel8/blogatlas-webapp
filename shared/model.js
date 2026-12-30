'use strict';
const ReadingModel=(()=>{
  const KEY='reading-index-library-v1';
  function makeState(){return {version:1,collections:[],activeId:null,theme:'dark'};}
  function key(value){if(typeof value==='string'&&value.startsWith('offline:'))return value;try{const u=new URL(value);if(!/^https?:$/.test(u.protocol)||u.username||u.password)return null;u.hash='';return u.href;}catch{return null;}}
  function makeArticles(data){return (Array.isArray(data)?data:[]).filter(a=>key(a.url)&&String(a.title||'').trim()).map(a=>({id:a.id,title:String(a.title).slice(0,2000),url:key(a.url),date:String(a.date||'').slice(0,200),sourceType:a.sourceType||'url',content:a.content||'',contentKey:a.contentKey,epubOrder:a.epubOrder,epubId:a.epubId}));}
  function missingList(data){return (Array.isArray(data)?data:[]).filter(a=>a&&String(a.title||'').trim()).map(a=>({title:String(a.title).slice(0,2000),date:String(a.date||'Unknown date').slice(0,200),chapter:String(a.chapter||'').slice(0,300)}));}
  function ordered(rows){const raw=makeArticles(rows);return raw.length?Importer.normalize(raw).articles:[];}
  function newCollection(result,name,id=crypto.randomUUID()){
    const articles=ordered(result.articles);
    return {id,name:String(name||result.title||'Untitled collection').trim().slice(0,150)||'Untitled collection',articles,order:'oldest',missing:missingList(result.missing),read:[],cursor:articles[0]?.url||null,view:{query:'',year:'all',status:'all',anchor:null,offset:0},created:Date.now(),updated:Date.now()};
  }
  function restoreCollection(c){
    const copy=newCollection(c,c.name,String(c.id||crypto.randomUUID()));
    copy.order=c.order==='newest'?'newest':'oldest';
    copy.articles=ordered(c.articles);
    if(copy.order==='newest') copy.articles.reverse();
    const urls=new Set(copy.articles.map(a=>a.url));
    copy.read=[...new Set((Array.isArray(c.read)?c.read:[]).map(key).filter(u=>urls.has(u)))];
    copy.cursor=c.cursor===null?null:urls.has(key(c.cursor))?key(c.cursor):copy.articles[0]?.url||null;
    const v=c.view||{};copy.view={query:String(v.query||'').slice(0,500),year:String(v.year||'all'),status:['all','read','unread'].includes(v.status)?v.status:'all',anchor:urls.has(key(v.anchor))?key(v.anchor):null,offset:Number.isFinite(v.offset)?Math.max(-10000,Math.min(10000,v.offset)):0,scrollY:Number.isFinite(v.scrollY)?Math.max(0,v.scrollY):0};
    copy.created=Number.isFinite(c.created)?c.created:copy.created;copy.updated=Number.isFinite(c.updated)?c.updated:copy.updated;
    return copy;
  }
  function validate(saved){
    const s=makeState();
    if(!saved||saved.version!==1||!Array.isArray(saved.collections))return s;
    const used=new Set();
    for(const c of saved.collections){if(!c||(!Array.isArray(c.articles)&&!Array.isArray(c.missing)))continue;const r=restoreCollection(c);if(used.has(r.id)||(!r.articles.length&&!r.missing.length))continue;used.add(r.id);s.collections.push(r);}
    s.activeId=s.collections.some(c=>c.id===saved.activeId)?saved.activeId:s.collections[0]?.id||null;s.theme=saved.theme==='light'?'light':'dark';return s;
  }
  function merge(c,result){
    const oldCursor=c.cursor,oldRead=new Set(c.read),lookup=new Map(c.articles.map(a=>[key(a.url),a]));
    for(const a of makeArticles(result.articles)){
      let prev=lookup.get(a.url);
      if(!prev)lookup.set(a.url,a);
      else {const prevDate=Importer.dateKey(prev.date),nextDate=Importer.dateKey(a.date);const prevInferred=prev.date.includes('(URL date)'),nextInferred=a.date.includes('(URL date)');lookup.set(a.url,{title:prev.title&&prev.title!=='View the original article'?prev.title:a.title,url:a.url,date: !prevDate&&nextDate||prevInferred&&nextDate&&!nextInferred?a.date:prev.date});}
    }
    const before=c.articles.length;c.articles=ordered([...lookup.values()]);if(c.order==='newest')c.articles.reverse();
    const urls=new Set(c.articles.map(a=>a.url));c.read=[...oldRead].filter(u=>urls.has(u));
    const seen=new Set(c.missing.map(a=>a.title+'\n'+a.date+'\n'+a.chapter));for(const a of missingList(result.missing)){const k=a.title+'\n'+a.date+'\n'+a.chapter;if(!seen.has(k)){seen.add(k);c.missing.push(a);}}
    c.cursor=oldCursor&&urls.has(oldCursor)?oldCursor:c.articles.find(a=>!oldRead.has(a.url))?.url||null;c.updated=Date.now();return c.articles.length-before;
  }
  function next(c,n=1){
    if(!c||!c.cursor)return [];
    const i=c.articles.findIndex(a=>a.url===c.cursor);if(i<0)return [];
    const read=new Set(c.read);return c.articles.slice(i).filter(a=>!read.has(a.url)).slice(0,n);
  }
  function advance(c,url){
    const i=c.articles.findIndex(a=>a.url===url);if(i<0)return;
    const read=new Set(c.read);c.cursor=c.articles.slice(i+1).find(a=>!read.has(a.url))?.url||null;c.updated=Date.now();
  }
  function mark(c,urls,read){
    const current=new Set(c.read);for(const u of urls)read?current.add(u):current.delete(u);c.read=[...current];c.updated=Date.now();
  }
  function filter(c,{query='',year='all',status='all'}){
    const q=query.trim().toLocaleLowerCase(),read=new Set(c.read);
    return c.articles.filter(a=>(year==='all'||String(a.year)===year)&&(status==='all'||(status==='read')===read.has(a.url))&&(!q||(a.title+' '+a.url).toLocaleLowerCase().includes(q)));
  }
  function setOrder(c,order){if(!c)return false;const next=order==='newest'?'newest':'oldest';if(c.order===next)return false;const cursor=c.cursor;c.order=next;c.articles=ordered(c.articles);if(next==='newest')c.articles.reverse();const unread=new Set(c.articles.map(a=>a.url).filter(u=>!c.read.includes(u)));c.cursor=cursor&&unread.has(cursor)?cursor:c.articles.find(a=>unread.has(a.url))?.url||null;c.updated=Date.now();return true;}
  return {KEY,makeState,key,ordered,newCollection,validate,merge,next,advance,mark,filter,setOrder};
})();

