
'use strict';
const Importer=(()=>{
  const months='Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
  const safeURL=value=>{try{const u=new URL(String(value).trim());return /^https?:$/.test(u.protocol)&&u.hostname&&!u.username&&!u.password?u:null;}catch{return null;}};
  const clean=value=>String(value??'').replace(/\s+/g,' ').trim();
  function dateKey(value){
    const v=clean(value);if(!v)return null;
    let m=v.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/);let y,mo,d;
    if(m){y=Number(m[1]);mo=Number(m[2]);d=Number(m[3]);}
    else if(m=v.match(/^(\d{1,2})\s+([A-Za-z]{3,9})\s*,?\s+(\d{4})$/)){y=Number(m[3]);mo=months.findIndex(x=>x.toLowerCase()===m[2].slice(0,3).toLowerCase())+1;d=Number(m[1]);}
    else if(m=v.match(/^([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})$/)){y=Number(m[3]);mo=months.findIndex(x=>x.toLowerCase()===m[1].slice(0,3).toLowerCase())+1;d=Number(m[2]);}
    else if(/\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\w*\b/i.test(v)&&/\b\d{4}\b/.test(v)){const n=Date.parse(v);if(Number.isFinite(n)){const dt=new Date(n);y=dt.getUTCFullYear();mo=dt.getUTCMonth()+1;d=dt.getUTCDate();}}
    if(!y||y<1000||y>9999||!mo||!d)return null;
    const dt=new Date(Date.UTC(y,mo-1,d));if(dt.getUTCFullYear()!==y||dt.getUTCMonth()+1!==mo||dt.getUTCDate()!==d)return null;
    return String(y).padStart(4,'0')+'-'+String(mo).padStart(2,'0')+'-'+String(d).padStart(2,'0');
  }
  function dateFromURL(url){const u=safeURL(url),m=u?.pathname.match(/(?:^|\/)(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?:\/|-|$)/);return m?dateKey(m.slice(1,4).join('-')):null;}
  function normalize(raw){
    const seen=new Set(),dedup=[];let skipped=0,duplicates=0,undated=0,inferred=0;
    for(const row of raw){
      const title=clean(row.title);if(row.sourceType==='epub-offline'&&String(row.url||'').startsWith('offline:')){dedup.push({title,url:String(row.url),date:clean(row.date)||'Unknown date',sort:dateKey(row.date),source:'provided',sourceType:'epub-offline',content:row.content,epubOrder:row.epubOrder,epubId:row.epubId,id:row.id});continue;}
      const url=safeURL(row.url);if(!url||!title){skipped++;continue;}
      const original=url.href;url.hash='';const key=url.href;
      if(seen.has(key)){duplicates++;continue;}seen.add(key);
      let date=clean(row.date),sort=dateKey(date),source='provided';
      if(!sort){sort=dateFromURL(original);if(sort){date=sort+' (URL date)';inferred++;source='url';}else{date=date||'Unknown date';undated++;source='unknown';}}else if(/^\d{4}-\d{2}-\d{2}T/.test(date)){date=sort;}
      dedup.push({title,url:original,date,sort,source,sourceType:row.sourceType||'url'});
    }
    const dated=dedup.filter(a=>a.sort);let descending=0,ascending=0;
    for(let i=1;i<dated.length;i++){if(dated[i-1].sort>dated[i].sort)descending++;else if(dated[i-1].sort<dated[i].sort)ascending++;}
    if(descending>ascending)dedup.reverse();
    dedup.sort((a,b)=>(a.sort||'9999-99-99').localeCompare(b.sort||'9999-99-99'));
    const counters={};const articles=dedup.map((a,i)=>{const year=a.sort?Number(a.sort.slice(0,4)):'Unknown';counters[year]=(counters[year]||0)+1;return {id:a.id||i+1,year,num:counters[year],date:a.date,title:a.title,url:a.url,sourceType:a.sourceType,content:a.content||'',epubOrder:a.epubOrder,epubId:a.epubId};});
    if(!articles.length)throw Error('No valid HTTP(S) article links were found.');
    return {articles,stats:{skipped,duplicates,undated,inferred}};
  }
  function csvRows(text){
    text=String(text).replace(/^\uFEFF/,'');const rows=[];let row=[],cell='',quoted=false;
    for(let i=0;i<text.length;i++){const c=text[i];if(quoted){if(c==='"'){if(text[i+1]==='"'){cell+='"';i++;}else quoted=false;}else cell+=c;}else if(c==='"'&&cell===''){quoted=true;}else if(c===','){row.push(cell);cell='';}else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);rows.push(row);row=[];cell='';}else cell+=c;}
    if(quoted)throw Error('CSV has an unclosed quoted field.');if(row.length||cell){row.push(cell);rows.push(row);}return rows;
  }
  function inspectCSV(text){
    const rows=csvRows(text),headers=rows.shift()?.map(x=>clean(x))||[],h=headers.map(x=>x.toLowerCase().replace(/[_-]+/g,' '));
    const locate=(exact,pattern)=>{const a=h.findIndex(x=>exact.includes(x));return a>=0?a:h.findIndex(x=>pattern.test(x));};
    const ti=locate(['title','article title','post title','name','post title archive','headline'],/title(?!.*href)(?!.*url)(?!.*link)/);
    const ui=locate(['url','link','href','article url','post url','post title archive href','permalink'],/(?:\burl\b|\bhref\b|\bpermalink\b|\blink\b)/);
    const di=locate(['date','publication date','published','published date','published at','post date','text muted','date published'],/\b(date|published|publication)\b/);
    return {headers,rows,mapping:{ti,ui,di}};
  }
  function parseCSV(text,override){
    const info=typeof text==='string'?inspectCSV(text):text,rows=info.rows,{ti,ui,di}=override||info.mapping;
    if(ti<0||ui<0||ti===ui||ti>=info.headers.length||ui>=info.headers.length)throw Error('Select distinct article title and URL columns.');
    if(di===ti||di===ui||di>=info.headers.length)throw Error('Select a distinct publication date column, or choose No date column.');
    return normalize(rows.map(r=>({title:r[ti],url:r[ui],date:di>=0?r[di]:''})));
  }
  const decode=new TextDecoder('utf-8',{fatal:false});
  function pathJoin(base,href){
    let path=String(href).split('#')[0].split('?')[0];try{path=decodeURIComponent(path);}catch{}
    if(path.startsWith('/'))base='';else base=base.slice(0,base.lastIndexOf('/')+1);
    const parts=[];for(const part of (base+path).split('/')){if(part==='..'){parts.pop();}else if(part&&part!=='.')parts.push(part);}return parts.join('/');
  }
  class Zip{
    constructor(bytes){
      this.data=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes);this.view=new DataView(this.data.buffer,this.data.byteOffset,this.data.byteLength);this.entries=new Map();
      const d=this.view,n=this.data.length;let end=-1;
      for(let p=n-22;p>=Math.max(0,n-65557);p--)if(d.getUint32(p,true)===0x06054b50&&p+22+d.getUint16(p+20,true)===n){end=p;break;}
      if(end<0)throw Error('Not a valid EPUB ZIP archive.');
      if(d.getUint16(end+4,true)||d.getUint16(end+6,true))throw Error('Multi-part ZIP files are not supported.');
      const count=d.getUint16(end+10,true),length=d.getUint32(end+12,true),start=d.getUint32(end+16,true);
      if(count===65535||start===0xffffffff||length===0xffffffff)throw Error('ZIP64 EPUBs are not supported.');
      if(count>12000||start+length>end)throw Error('Invalid or unusually large EPUB directory.');
      let p=start;for(let i=0;i<count;i++){
        if(p+46>n||d.getUint32(p,true)!==0x02014b50)throw Error('Invalid EPUB directory entry.');
        const flags=d.getUint16(p+8,true),method=d.getUint16(p+10,true),packed=d.getUint32(p+20,true),size=d.getUint32(p+24,true),nl=d.getUint16(p+28,true),xl=d.getUint16(p+30,true),cl=d.getUint16(p+32,true),local=d.getUint32(p+42,true);
        if(p+46+nl+xl+cl>n)throw Error('Truncated EPUB directory.');
        const name=decode.decode(this.data.subarray(p+46,p+46+nl)).replace(/^\.\//,'');if(!name.endsWith('/'))this.entries.set(name,{flags,method,packed,size,local});
        p+=46+nl+xl+cl;
      }
      this.total=0;
    }
    async text(name){
      const e=this.entries.get(name);if(!e)throw Error('EPUB entry is missing: '+name);
      const d=this.view,n=this.data.length,l=e.local;if(e.flags&1)throw Error('Encrypted EPUBs are not supported.');
      if(e.size>24*1024*1024||this.total+e.size>128*1024*1024)throw Error('EPUB content exceeds the safe local parsing limit.');
      this.total+=e.size;
      if(l+30>n||d.getUint32(l,true)!==0x04034b50)throw Error('Invalid EPUB local entry.');
      const a=l+30+d.getUint16(l+26,true)+d.getUint16(l+28,true);if(a+e.packed>n)throw Error('Truncated EPUB data.');
      const sliced=this.data.subarray(a,a+e.packed);let bytes;
      if(e.method===0)bytes=sliced;
      else if(e.method===8){
        let stream;try{stream=new Blob([sliced]).stream().pipeThrough(new DecompressionStream('deflate-raw'));}catch{throw Error('Your browser does not support EPUB ZIP decompression. Use a recent Chrome or Edge.');}
        const reader=stream.getReader(),chunks=[];let length=0;try{for(;;){const r=await reader.read();if(r.done)break;length+=r.value.length;if(length>e.size||length>24*1024*1024){await reader.cancel();throw Error('EPUB decompression exceeded its declared size.');}chunks.push(r.value);}}finally{reader.releaseLock();}
        bytes=new Uint8Array(length);let p=0;for(const c of chunks){bytes.set(c,p);p+=c.length;}
      }else throw Error('Unsupported EPUB compression method.');
      if(bytes.length!==e.size)throw Error('EPUB entry size did not match its directory.');
      return decode.decode(bytes);
    }
  }
  const all=(root,local)=>Array.from(root.getElementsByTagNameNS('*',local));
  function xml(text){const doc=new DOMParser().parseFromString(text,'application/xml');if(all(doc,'parsererror').length)throw Error('Invalid EPUB XML content.');return doc;}
  function extractDate(link){
    let node=link.parentElement;
    for(let depth=0;node&&depth<5;depth++,node=node.parentElement){
      if(['body','html','nav','ol','ul','section'].includes(node.localName))break;
      const time=all(node,'time')[0];if(time){const d=clean(time.getAttribute('datetime')||time.textContent);if(dateKey(d))return d;}
      for(const el of Array.from(node.getElementsByTagName('*'))){
        const cls=(el.getAttribute('class')||'').toLowerCase().split(/\s+/);
        if(cls.some(x=>['date','published','publish-date','post-date','article-date','text-muted'].includes(x))){const d=clean(el.textContent);if(dateKey(d))return d;}
      }
      const text=clean(node.textContent).slice(0,400),match=text.match(/\b(?:\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\w*\s+\d{4}|\d{4}-\d{2}-\d{2})\b/i);if(match&&dateKey(match[0]))return match[0];
    }return '';
  }
  function classHas(el,pattern){return (el.getAttribute('class')||'').toLowerCase().split(/\s+/).some(c=>pattern.test(c));}
  function chapterMetadata(doc){
    const heading=all(doc,'h1')[0],title=clean(heading?.textContent||all(doc,'title')[0]?.textContent);
    const body=all(doc,'body')[0];const paragraphs=body?all(body,'p').slice(0,10):[];
    const meta=all(doc,'meta');let date='';
    // Explicit publication dates outrank generic metadata or a last-updated date.
    for(const el of meta){const k=(el.getAttribute('property')||el.getAttribute('name')||'').toLowerCase();if(/(?:datepublished|published_time|publication_date|publishdate|pubdate)/.test(k)){const d=clean(el.getAttribute('content'));if(dateKey(d)){date=d;break;}}}
    if(!date)for(const p of paragraphs){const v=clean(p.textContent);const m=v.match(/^By\s+.{1,150}?\s+on\s+((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\w*\s+\d{1,2},?\s+\d{4})\b/i);if(m&&dateKey(m[1])){date=m[1];break;}}
    if(!date)for(const t of all(doc,'time').slice(0,5)){if(/modif|updat/i.test((t.getAttribute('class')||'')+' '+(t.getAttribute('itemprop')||'')))continue;const d=clean(t.getAttribute('datetime')||t.textContent);if(dateKey(d)){date=d;break;}}
    if(!date)for(const el of paragraphs){if(classHas(el,/^(?:meta|date|published|publish-date|post-date|article-date|text-muted)$/)){const v=clean(el.textContent);if(dateKey(v)){date=v;break;}}}
    const hasChapterMeta=paragraphs.some(p=>classHas(p,/^(?:meta|date|published|publish-date|post-date|article-date)$/))||!!date;
    const contentChapter=!!heading&&!!title&&(hasChapterMeta||all(doc,'article').length>0||((body?.textContent||'').length>800&&paragraphs.length>=4));
    let canonical='';
    for(const el of all(doc,'link')){if((el.getAttribute('rel')||'').toLowerCase().split(/\s+/).includes('canonical')&&safeURL(el.getAttribute('href'))){canonical=el.getAttribute('href');break;}}
    if(!canonical)for(const el of meta){if(/^(og:url|citation_public_url)$/i.test(el.getAttribute('property')||el.getAttribute('name')||'')&&safeURL(el.getAttribute('content'))){canonical=el.getAttribute('content');break;}}
    return {title,date,contentChapter,canonical};
  }
  function sourceLabel(link){const text=clean(link.textContent||link.getAttribute('title'));return /^(?:(?:view|read|open|visit|see|go to)\s+(?:the\s+)?(?:original|full)\s+(?:article|post|story|source|page)|original\s+(?:article|post|story|source)|source\s+(?:article|post|link)|read\s+(?:on|at)\s+the\s+original\s+site|original\s+url)\b/i.test(text);}
  async function parseEPUB(bytes){
    const z=new Zip(bytes),container=xml(await z.text('META-INF/container.xml')),rootfile=all(container,'rootfile')[0];if(!rootfile)throw Error('EPUB package file is missing.');
    const opfPath=rootfile.getAttribute('full-path'),opf=xml(await z.text(opfPath)),manifest=new Map();
    for(const item of all(opf,'item'))manifest.set(item.getAttribute('id'),item);
    const chapters=all(opf,'itemref'),raw=[],missing=[];let relevant=0,sourceChapters=0;const epubId=clean(all(opf,'identifier')[0]?.textContent)||clean(all(container,'rootfile')[0]?.getAttribute('full-path'))||'epub';
    for(const ref of chapters){
      const item=manifest.get(ref.getAttribute('idref'));if(!item)continue;
      if((item.getAttribute('properties')||'').split(/\s+/).includes('nav'))continue;
      const href=item.getAttribute('href');if(!href)continue;
      if(!/xhtml|html/i.test(item.getAttribute('media-type')||href))continue;
      const text=await z.text(pathJoin(opfPath,href));let doc;try{doc=xml(text);}catch{doc=new DOMParser().parseFromString(text,'text/html');}relevant++;
      const metadata=chapterMetadata(doc);
      const valid=all(doc,'a').filter(link=>{if(!safeURL(link.getAttribute('href')))return false;for(let p=link.parentElement;p;p=p.parentElement)if(p.localName==='nav')return false;return true;});
      const sources=valid.filter(sourceLabel);
      const linkedItems=all(doc,'li').filter(li=>all(li,'a').some(a=>safeURL(a.getAttribute('href'))));
      const indexLike=linkedItems.length>=2||linkedItems.some(li=>all(li,'p').some(el=>classHas(el,/^(?:date|article|post-date)$/))||all(li,'time').length>0);
      // A content chapter uses its document heading and metadata, never the generic
      // source-link label. Ignore unrelated body links. A linked index uses each list item.
      if(metadata.title&&(sources.length||metadata.canonical||(metadata.contentChapter&&!indexLike))){
        sourceChapters++;
        const original=metadata.canonical||sources[0]?.getAttribute('href');
        if(original)raw.push({title:metadata.title,date:metadata.date,url:original});
        else { const index=raw.length+missing.length; const id=offlineId(epubId,index,metadata.title); raw.push({id,title:metadata.title,date:metadata.date,url:'offline:'+id,sourceType:'epub-offline',content:sanitizeHTML(text),epubOrder:index,epubId}); }
      }else{
        for(const link of valid){raw.push({title:link.textContent,url:link.getAttribute('href'),date:extractDate(link)});}
      }
    }
    if(!relevant||!raw.length)throw Error('No article titles or original links were found in the EPUB.');
    const result=raw.length?normalize(raw.map(x=>x.url.startsWith('offline:')?{...x,url:x.url}:x)): {articles:[],stats:{skipped:0,duplicates:0,undated:0,inferred:0}};result.articles.forEach((a,i)=>{const source=raw.find(x=>x.title===a.title&&x.url===a.url);if(source){a.id=source.id||a.id;a.sourceType=source.sourceType||a.sourceType;a.content=source.content;a.epubOrder=source.epubOrder;a.epubId=source.epubId;}});result.title=clean(all(opf,'title')[0]?.textContent)||'';result.missing=[];
    result.stats.missing=missing.length;result.stats.sourceChapters=sourceChapters;
    return result;
  }
  function offlineId(epubId,index,title){let h=2166136261;for(const ch of `${epubId}\n${index}\n${title}`){h^=ch.charCodeAt(0);h=Math.imul(h,16777619);}return `epub-${(h>>>0).toString(16)}-${index}`;}
  function sanitizeHTML(text){const doc=new DOMParser().parseFromString(text,'text/html');for(const el of [...doc.querySelectorAll('script,iframe,object,embed,form,base,link,style')])el.remove();for(const el of [...doc.querySelectorAll('*')]){for(const a of [...el.attributes])if(/^on/i.test(a.name)||/^(href|src|action|xlink:href)$/i.test(a.name)&&!/^https?:|^mailto:|^#/.test(a.value))el.removeAttribute(a.name);}return doc.body?.innerHTML||'';}
  function fingerprint(articles){let h=2166136261;for(const a of articles){const s=a.url+'\n'+a.date+'\n';for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}}return articles.length+'-'+(h>>>0).toString(16);}
  return {inspectCSV,parseCSV,parseEPUB,normalize,dateKey,fingerprint};
})();


