'use strict';
const $=id=>document.getElementById(id);
const E=(tag,cls='',value)=>{const x=document.createElement(tag);if(cls)x.className=cls;if(value!==undefined)x.textContent=value;return x;};
const options=(el,items)=>{el.replaceChildren();for(const [value,label] of items)el.add(new Option(label,value));};
let state=ReadingModel.makeState(),selected=new Set(),rows=new Map(),draft=null,seenDraftId=null,reviewData=null,reviewSelected=new Set(),csvInfo=null,importName='',saving=false,saveTimer=null,toastTimer=null,scrollTimer=null,restoreTimer=null,restoring=false,persistChain=Promise.resolve();
const BLOGATLAS_EXTENSION_ID='gnapfpfeepelglipbnninhegnmnliben';
function sendExtension(message){
  return new Promise(resolve=>{
    if(!window.chrome?.runtime?.sendMessage){resolve(null);return;}
    try{chrome.runtime.sendMessage(BLOGATLAS_EXTENSION_ID,message,response=>{const error=chrome.runtime.lastError;resolve(error?null:response||null);});}
    catch{resolve(null);}
  });
}
function current(){return state.collections.find(c=>c.id===state.activeId);}
function toast(message,error=false){clearTimeout(toastTimer);const el=$('status');el.textContent=message;el.classList.remove('hidden');el.classList.toggle('error',error);if(!error)toastTimer=setTimeout(()=>el.classList.add('hidden'),4200);}
function saveNow(){clearTimeout(saveTimer);saveTimer=null;const snapshot=JSON.parse(JSON.stringify(state));persistChain=persistChain.catch(()=>{}).then(()=>chrome.storage.local.set({[ReadingModel.KEY]:snapshot})).catch(e=>toast('Could not save your changes. Export a library backup to avoid losing them. '+e.message,true));return persistChain;}
function saveSoon(){clearTimeout(saveTimer);saveTimer=setTimeout(saveNow,160);}
function syncTheme(){document.documentElement.dataset.theme=state.theme;$('themeButton').textContent=state.theme==='dark'?'Light mode':'Dark mode';}
function renderSidebar(){
  const list=$('collections');list.replaceChildren();$('collectionCount').textContent=state.collections.length;
  for(const c of state.collections){
    const item=E('button','collection'+(c.id===state.activeId?' active':''));item.type='button';item.setAttribute('aria-current',c.id===state.activeId?'true':'false');
    item.append(E('span','collection-name',c.name),E('span','collection-count',c.read.length+' / '+c.articles.length+' read'+(c.missing.length?' · '+c.missing.length+' missing links':'')));
    item.addEventListener('click',()=>switchCollection(c.id));list.append(item);
  }
}
function captureView(){
  const c=current();if(!c||restoring)return;
  const sc=$('readerScroll'),top=sc.getBoundingClientRect().top;
  c.view.query=$('search').value;c.view.year=$('yearFilter').value;c.view.status=$('statusFilter').value;c.view.scrollY=sc.scrollTop;
  let first=null;
  for(const [url,row] of rows){const r=row.getBoundingClientRect();if(r.bottom>top+1&&r.top<top+sc.clientHeight){first={url,offset:top-r.top};break;}}
  c.view.anchor=first?.url||null;c.view.offset=first?.offset||0;
}
function restoreView(view){
  const sc=$('readerScroll');clearTimeout(restoreTimer);restoring=true;
  requestAnimationFrame(()=>{
    if(view?.anchor&&rows.has(view.anchor)){const r=rows.get(view.anchor).getBoundingClientRect(),top=sc.getBoundingClientRect().top;sc.scrollTop+=r.top-top+(view.offset||0);}
    else sc.scrollTop=view?.scrollY||0;
    restoreTimer=setTimeout(()=>{restoring=false;},80);
  });
}
function switchCollection(id){
  if(id===state.activeId)return;
  captureView();state.activeId=id;selected.clear();renderAll(true);saveNow();
}
function yearsFor(c){return [...new Set(c.articles.map(a=>String(a.year)))];}
function fillJump(c,a){
  const years=yearsFor(c);$('jumpYear').value=String(a?.year??years[0]??'');const year=$('jumpYear').value;
  const max=Math.max(1,...c.articles.filter(x=>String(x.year)===year).map(x=>x.num));
  $('jumpNum').max=max;$('jumpNum').value=Math.max(1,Math.min(max,a?.num||Number($('jumpNum').value)||1));
}
function renderAll(restore=false){
  renderSidebar();const c=current();$('reader').classList.toggle('hidden',!c);$('emptyState').classList.toggle('hidden',!!c);if(!c)return;
  const years=yearsFor(c);options($('yearFilter'),[['all','All years'],...years.map(y=>[y,y==='Unknown'?'Unknown date':y])]);
  options($('jumpYear'),years.map(y=>[y,y==='Unknown'?'Unknown date':y]));
  $('search').value=c.view.query||'';$('yearFilter').value=['all',...years].includes(c.view.year)?c.view.year:'all';$('statusFilter').value=['read','unread','all'].includes(c.view.status)?c.view.status:'all';$('readingOrder').value=c.order||'oldest';
  $('collectionTitle').textContent=c.name;const known=years.filter(y=>y!=='Unknown');$('collectionSubtitle').textContent=c.articles.length+' linked articles'+(known.length?' · '+known[0]+(known.length>1?'–'+known.at(-1):''):'')+(c.missing.length?' · '+c.missing.length+' missing URLs':'');
  fillJump(c,ReadingModel.next(c)[0]);renderRows();renderMissing();if(restore)restoreView(c.view);
}
function updateControls(){
  const c=current();if(!c)return;
  const next=ReadingModel.next(c)[0], read=new Set(c.read);
  $('progress').max=c.articles.length||1;$('progress').value=read.size;$('progressText').textContent=read.size+' of '+c.articles.length+' read';
  $('nextPosition').textContent=next?next.year+' · #'+next.num+' — '+next.title:'End of collection';$('nextPosition').title=$('nextPosition').textContent;
  $('next5').disabled=$('next10').disabled=$('resumeButton').disabled=!next;
  $('openSelected').textContent='Open selected ('+selected.size+')';for(const id of ['openSelected','markRead','markUnread','clearSelection'])$(id).disabled=!selected.size;
  $('jumpButton').disabled=$('jumpYear').disabled=$('jumpNum').disabled=!c.articles.length;
  for(const [url,row] of rows){row.classList.toggle('selected',selected.has(url));row.classList.toggle('read',read.has(url));row.classList.toggle('current',next?.url===url);row.querySelector('.select-check').checked=selected.has(url);row.querySelector('.read-check').checked=read.has(url);}
}
function currentFilter(){return {query:$('search').value,year:$('yearFilter').value,status:$('statusFilter').value};}
function renderRows(){
  const c=current();if(!c)return;const list=$('articleList'),filtered=ReadingModel.filter(c,currentFilter()),frag=document.createDocumentFragment();
  list.replaceChildren();rows.clear();let prior=null;const counts=new Map();for(const a of filtered)counts.set(a.year,(counts.get(a.year)||0)+1);
  for(const a of filtered){
    const url=a.url;if(a.year!==prior){const h=E('h2','year-heading',a.year==='Unknown'?'Date unknown':a.year);h.append(E('small','',counts.get(a.year)+' articles'));frag.append(h);prior=a.year;}
    const row=E('div','article-row');const check=E('input','select-check');check.type='checkbox';check.setAttribute('aria-label','Select '+a.title);check.addEventListener('change',()=>{check.checked?selected.add(url):selected.delete(url);updateControls();});
    const title=E('a','article-title',a.title);title.href=a.sourceType==='epub-offline'?'#offline':url;title.target='_blank';title.rel='noopener noreferrer';title.title=a.sourceType==='epub-offline'?'Offline EPUB chapter':url;
    if(a.sourceType==='epub-offline')title.append(' ',E('span','badge','Offline EPUB'));
    title.addEventListener('click',ev=>{if(ev.metaKey||ev.ctrlKey||ev.shiftKey||ev.altKey)return;ev.preventDefault();if(a.sourceType==='epub-offline')openOffline(a);else openItems([a],ReadingModel.next(c)[0]?.url===url);});
    const readLabel=E('label','read-label');const readCheck=E('input','read-check');readCheck.type='checkbox';readCheck.setAttribute('aria-label','Mark read: '+a.title);readLabel.append(readCheck,document.createTextNode('Read'));
    readCheck.addEventListener('change',()=>{captureView();ReadingModel.mark(c,[url],readCheck.checked);if($('statusFilter').value==='all')updateControls();else{renderRows();restoreView(c.view);}renderSidebar();saveNow();});
    const start=E('button','start','↪');start.type='button';start.title='Start the next batch here';start.setAttribute('aria-label','Start next batch at '+a.title);start.addEventListener('click',()=>{c.cursor=url;fillJump(c,a);captureView();updateControls();saveNow();toast('Next batch starts here.');});
    row.append(check,E('span','article-number','#'+a.num),E('span','article-date',a.date),title,readLabel,start);frag.append(row);rows.set(url,row);
  }
  list.append(frag);$('results').textContent=filtered.length+' of '+c.articles.length+' articles';$('selectVisible').disabled=!filtered.length;$('noMatches').classList.toggle('hidden',!!filtered.length);updateControls();
}
function prepareOfflineHTML(html,title,date){const doc=new DOMParser().parseFromString(html||'','text/html');const first=doc.body?.firstElementChild;if(first&&/^h1$/i.test(first.tagName)&&first.textContent.trim()===title.trim())first.remove();const next=doc.body?.firstElementChild;if(next&&/^(p|time|div)$/i.test(next.tagName)&&date&&next.textContent.trim()===date.trim())next.remove();return doc.body?.innerHTML||'';}
async function openOffline(a){const c=current();if(!c)return;let d=$('offlineDialog');if(!d){d=document.createElement('dialog');d.id='offlineDialog';d.innerHTML='<form method="dialog" class="dialog-header"><h2 id="offlineTitle"></h2><button class="secondary">Close</button></form><p id="offlineDate" class="muted"></p><article id="offlineContent" class="offline-reader"></article><div class="dialog-footer"><button id="offlinePrev" class="secondary" type="button">Previous</button><button id="offlineRead" class="secondary" type="button"></button><button id="offlineNext" class="secondary" type="button">Next</button></div>';document.body.append(d);}
  let content='';try{content=await OfflineContentStore.get(a.contentKey||a.url);}catch{} $('offlineTitle').textContent=a.title;$('offlineDate').textContent=a.date||'';$('offlineContent').innerHTML=prepareOfflineHTML(content,a.title,a.date)||'<p>This offline chapter’s content is unavailable. The metadata is still present.</p>';const i=c.articles.indexOf(a),read=c.read.includes(a.url);$('offlineRead').textContent=read?'Mark unread':'Mark read';$('offlineRead').onclick=()=>{ReadingModel.mark(c,[a.url],!read);renderRows();renderSidebar();updateControls();saveNow();openOffline(a);};$('offlinePrev').disabled=i<=0;$('offlineNext').disabled=i>=c.articles.length-1;$('offlinePrev').onclick=()=>{d.close();openOffline(c.articles[i-1]);};$('offlineNext').onclick=()=>{d.close();openOffline(c.articles[i+1]);};d.showModal();}
function renderMissing(){
  const c=current();if(!c)return;const missing=c.missing,section=$('missingSection'),list=$('missingList');section.classList.toggle('hidden',!missing.length);$('missingButton').classList.toggle('hidden',!missing.length);$('missingButton').textContent='Missing links ('+missing.length+')';$('missingSummary').textContent=missing.length+' EPUB chapters without original URLs';$('missingDetails').open=false;list.replaceChildren();const frag=document.createDocumentFragment();
  for(const a of missing){const row=E('div','missing-row');row.append(E('span','article-date',a.date),E('span','',a.title));frag.append(row);}list.append(frag);
}
async function openItems(items,advance){
  if(saving||!items.length)return;
  const unique=[];const seen=new Set();for(const item of items){const url=ReadingModel.key(item?.url);if(url&&!seen.has(url)){seen.add(url);unique.push(item);}}
  items=unique;if(!items.length)return;
  const readerURL=a=>chrome.runtime?.getURL?chrome.runtime.getURL(`reader.html?collectionId=${encodeURIComponent(current().id)}&articleId=${encodeURIComponent(a.url)}`):buildOfflineReaderURL(location.href,current().id,a);
  const targets=items.map(a=>({article:a,target:a.sourceType==='epub-offline'?readerURL(a):ReadingModel.key(a.url)}));
  console.info('[BlogAtlas batch]',JSON.stringify(targets.map(x=>({id:x.article.id,url:x.article.url,target:x.target,title:x.article.title}))));
  if(items.length>30&&!confirm('Open '+items.length+' articles in separate background tabs?'))return;
  const c=current();if(!c)return;saving=true;updateControls();captureView();let count=0;let lastOpened=null;
  const extensionTabs=typeof chrome!=='undefined'&&chrome.tabs&&typeof chrome.tabs.create==='function'&&!!chrome.runtime?.id;
  if(extensionTabs){const result=await openExtensionBatch(chrome,targets.map(x=>x.target));for(const {article} of targets.slice(0,result.count))selected.delete(article.url);if(result.count)lastOpened=targets[result.count-1].article.url;if(advance&&lastOpened)ReadingModel.advance(c,lastOpened);toast(result.failures.length?`Opened ${result.count} of ${items.length}. Tab errors: ${result.failures.map(x=>`${x.url} (${x.error})`).join(' | ')}`:`Opened ${result.count} of ${items.length}.`,!!result.failures.length);saving=false;updateControls();saveNow();return;}
  if(chrome.__blogatlasWebApp){const blocked=[];try{for(const {article,target} of targets){if(!target)continue;const tab=window.open(target,'_blank','noopener,noreferrer');if(!tab){blocked.push(target);continue;}selected.delete(article.url);count++;lastOpened=article.url;}if(advance&&lastOpened)ReadingModel.advance(c,lastOpened);toast(blocked.length?`Opened ${count} of ${items.length}. Pop-ups blocked; reader URLs: ${blocked.join(' | ')}`:`Opened ${count} article${count===1?'':'s'} in new tabs.`,!!blocked.length);}catch(e){toast(`Opened ${count} of ${items.length}. ${e.message}${blocked.length?' Reader URLs: '+blocked.join(' | '):''}`,true);}finally{saving=false;updateControls();saveNow();}return;}
  try{
    const urls=items.filter(a=>a.sourceType!=='epub-offline').map(a=>ReadingModel.key(a.url)).filter(Boolean);
    const directResult=items.some(a=>a.sourceType==='epub-offline')?null:await sendExtension({type:'blogatlas.openBatch',urls});
    if(directResult?.ok){for(const a of items){selected.delete(a.url);count++;lastOpened=a.url;}if(advance&&lastOpened)ReadingModel.advance(c,lastOpened);toast('Opened '+count+' articles in background tabs.');return;}
    // A normal web page cannot create background tabs reliably. The optional
    // BlogAtlas extension performs this operation through chrome.tabs.create.
    if(chrome.__blogatlasWebApp){
      const result=await new Promise(resolve=>{
        const requestId=crypto.randomUUID();
        const handler=event=>{if(event.source===window&&event.data?.source==='blogatlas-extension'&&event.data.type==='openBatchResult'&&event.data.requestId===requestId){window.removeEventListener('message',handler);resolve(event.data.response||{});}};
        window.addEventListener('message',handler);
        window.postMessage({source:'blogatlas-web',type:'openBatch',requestId,urls},'*');
        setTimeout(()=>{window.removeEventListener('message',handler);resolve({});},1200);
      });
      if(result.ok){for(const a of items){selected.delete(a.url);count++;lastOpened=a.url;}if(advance&&lastOpened)ReadingModel.advance(c,lastOpened);toast('Opened '+count+' articles in background tabs.');return;}
    }
    if(chrome.__blogatlasWebApp){
      if(!window.chrome?.runtime?.sendMessage){
        toast('Install the BlogAtlas Chrome extension to open multiple background tabs. The web app uses the extension for this browser capability.',true);
      }
      // Keep all opens inside the original click event. Awaiting one
      // window.open at a time loses the browser's user-activation token and
      // causes the web version to open only the first article.
      for(const a of items){const target=a.sourceType==='epub-offline'?readerURL(a):a.url;if(!target)continue;const tab=window.open(target,'_blank','noopener,noreferrer');if(!tab)throw Error('The browser blocked additional tabs. Allow pop-ups for this site and try again.');selected.delete(a.url);count++;lastOpened=a.url;}
    }else for(const {article,target} of targets){if(!target)continue;await chrome.tabs.create({url:target,active:false});selected.delete(article.url);count++;lastOpened=article.url;}
    if(advance&&lastOpened)ReadingModel.advance(c,lastOpened);
    toast('Opened '+count+' article'+(count===1?'':'s')+' in background tabs. Mark them read when finished.');
  }catch(e){toast('Opened '+count+' of '+items.length+'. '+e.message,true);}
  finally{saving=false;const next=ReadingModel.next(c)[0];if(current()?.id===c.id){fillJump(c,next);updateControls();}saveNow();}
}
function scrollToArticle(a,makeCursor=false){const c=current();if(!c||!a)return;if(makeCursor)c.cursor=a.url;
  if(!rows.has(a.url)){$('search').value='';$('yearFilter').value='all';$('statusFilter').value='all';renderRows();}
  const row=rows.get(a.url);if(row){const sc=$('readerScroll');sc.scrollTop+=row.getBoundingClientRect().top-sc.getBoundingClientRect().top-12;}
  fillJump(c,a);updateControls();restoring=false;captureView();saveNow();
}
function onFilters(){const c=current();if(!c)return;restoring=false;c.view={...c.view,...currentFilter(),anchor:null,offset:0,scrollY:0};renderRows();$('readerScroll').scrollTop=0;saveSoon();}
function csvQuote(v){let s=String(v??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}
function download(name,contents,mime){const obj=URL.createObjectURL(new Blob([contents],{type:mime}));const a=E('a');a.href=obj;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(obj),1500);}
function filename(name){return name.replace(/[^\p{L}\p{N}._-]+/gu,'_').replace(/^_+|_+$/g,'').slice(0,100)||'BlogAtlas';}
function exportCSV(c,missing=false){const head=missing?['title','url','date','epub_chapter']:['title','url','date','read'];const read=new Set(c.read);const data=missing?c.missing.map(a=>[a.title,'',a.date,a.chapter]):c.articles.map(a=>[a.title,a.url,a.date,read.has(a.url)?'yes':'no']);
  download(filename(c.name)+(missing?'_Missing_Links':'')+'.csv',[head,...data].map(r=>r.map(csvQuote).join(',')).join('\r\n'),'text/csv;charset=utf-8');toast('Exported '+data.length+' records.');
}
function setDraft(value){draft=value;const count=draft?.rows?.length||0;$('discoverButton').disabled=!draft;$('discoverButton').textContent=count?'Review discovered links ('+count+')':'Review discovered links';$('discoveryHint').textContent=draft?.note||'To discover an archive, visit its blog page and click the extension icon.';}
function openReview(title,description,name){
  reviewData=null;reviewSelected.clear();csvInfo=null;importName=name||'';$('reviewTitle').textContent=title;$('reviewInfo').textContent=description;$('reviewError').textContent='';$('mapping').classList.add('hidden');$('mapping').open=false;$('reviewControls').classList.add('hidden');$('reviewList').replaceChildren();$('saveReview').disabled=true;$('saveReview').textContent='Save collection';
  options($('destination'),[['new','New collection'],...state.collections.map(c=>[c.id,c.name])]);$('destination').value='new';$('newName').value=name||'Reading collection';$('newName').disabled=false;
  if(!$('reviewDialog').open)$('reviewDialog').showModal();
}
function configureMapping(info){csvInfo=info;for(const [id,index,label] of [['mapTitle',info.mapping.ti,'Choose title column'],['mapURL',info.mapping.ui,'Choose URL column'],['mapDate',info.mapping.di,'No date column']]){
  options($(id),[[-1,label],...info.headers.map((h,i)=>[i,h||'Column '+(i+1)])]);$(id).value=String(index);}
  $('mapping').classList.remove('hidden');
}
function reviewCount(){const n=reviewSelected.size,m=reviewData?.missing?.length||0;$('reviewCount').textContent=n+' selected'+(m?' · '+m+' missing URLs retained':'');$('saveReview').disabled=!n&&!m;}
function showReview(data,description){
  reviewData=data;reviewSelected=new Set(data.articles.map(a=>a.url));$('reviewControls').classList.remove('hidden');$('reviewError').textContent='';
  $('reviewInfo').textContent=description+' '+data.articles.length+' linked articles'+(data.missing?.length?' · '+data.missing.length+' chapters without source URLs':'')+'.';
  const list=$('reviewList'),frag=document.createDocumentFragment();list.replaceChildren();
  for(const a of data.articles){const row=E('div','review-row'),check=E('input');check.type='checkbox';check.checked=true;check.setAttribute('aria-label','Include '+a.title);check.addEventListener('change',()=>{check.checked?reviewSelected.add(a.url):reviewSelected.delete(a.url);reviewCount();});const label=E('div','candidate');label.append(E('span','candidate-title',a.title),E('span','candidate-url',a.url));row.append(check,label,E('span','article-date',a.date));frag.append(row);}
  list.append(frag);reviewCount();
}
async function storeOfflineContent(c){for(const a of c.articles.filter(x=>x.sourceType==='epub-offline'&&x.content)){a.contentKey=a.contentKey||a.url;await OfflineContentStore.put(a.contentKey,a.content);delete a.content;}}
async function migrateOfflineContent(){let changed=false;for(const c of state.collections)for(const a of c.articles||[]){if(a.sourceType==='epub-offline'&&a.content){a.contentKey=a.contentKey||a.url;try{await OfflineContentStore.put(a.contentKey,a.content);delete a.content;changed=true;}catch{}}}if(changed)await saveNow();}
function useMapping(){if(!csvInfo)return;try{const data=Importer.parseCSV(csvInfo,{ti:Number($('mapTitle').value),ui:Number($('mapURL').value),di:Number($('mapDate').value)});data.title=importName;showReview(data,'CSV import.');$('mapping').open=false;}catch(e){$('reviewError').textContent=e.message;$('mapping').open=true;}}
async function importFile(file){
  if(!file)return;const name=file.name.replace(/\.(csv|epub)$/i,'').replace(/[_-]+/g,' ').replace(/\s*\(\d+\)\s*$/,'').trim()||'Reading collection';
  openReview('Import archive','Reading '+file.name+'…',name);
  try{
    if(file.size>150*1024*1024)throw Error('File is larger than the 150 MB local import limit.');
    if(/\.csv$/i.test(file.name)){const info=Importer.inspectCSV(await file.text());configureMapping(info);if(info.mapping.ti<0||info.mapping.ui<0||info.mapping.ti===info.mapping.ui){$('mapping').open=true;$('reviewInfo').textContent='Choose the title, URL, and optional date columns.';return;}useMapping();}
    else if(/\.epub$/i.test(file.name)){const result=await Importer.parseEPUB(await file.arrayBuffer());if(result.title)$('newName').value=result.title;showReview(result,'EPUB import.');}
    else throw Error('Choose a CSV or EPUB file.');
  }catch(e){$('reviewError').textContent='Import failed: '+e.message;}
}
function showDiscovery(value=draft){
  if(!value)return;if(value.id){seenDraftId=value.id;chrome.storage.session.set({seenDraftId}).catch(()=>{});}openReview('Review links from current page',value.note||'Review the candidates.',value.host||value.title||'Website collection');
  try{if(!value.rows?.length){$('reviewInfo').textContent=value.note||'No article links found.';return;}const result=Importer.normalize(value.rows);showReview(result,'Only links on the inspected page are included.');}catch(e){$('reviewError').textContent=e.message;}
}
let archiveController=null;
const archivePathHints=['posts','archive','articles','blog','writing'];
function archiveSuggestions(value){
  try{
    const u=new URL(value);
    if(!/^https?:$/.test(u.protocol)) return [];
    const path=u.pathname.replace(/\/+$/,'');
    if(path && path!=='/') return [];
    const known=u.hostname.replace(/^www\./i,'')==='marc.io'
      ? ['https://marc.io/posts']
      : archivePathHints.map(name=>u.origin+'/'+name);
    return known;
  }catch{return []}
}
function updateArchiveSuggestion(){
  const box=$('archiveSuggestion'); if(!box)return;
  const suggestions=archiveSuggestions($('archiveURL').value.trim());
  if(!suggestions.length){box.hidden=true;box.replaceChildren();return;}
  box.hidden=false;
  box.innerHTML='<strong>This looks like a homepage.</strong> A posts or archive page usually gives better results.';
  const wrap=document.createElement('div'); wrap.className='suggestion-links';
  suggestions.forEach(url=>{
    const b=document.createElement('button'); b.type='button'; b.className='secondary'; b.textContent='Try '+url;
    b.addEventListener('click',()=>{$('archiveURL').value=url;updateArchiveSuggestion();});
    wrap.append(b);
  });
  box.append(wrap);
}
function discoverWithExtension(url){
  return new Promise(async resolve=>{
    const direct=await sendExtension({type:'blogatlas.discover',url});
    if(direct){resolve(direct);return;}
    const requestId=crypto.randomUUID();
    const handler=event=>{if(event.source===window&&event.data?.source==='blogatlas-extension'&&event.data.type==='discoverResult'&&event.data.requestId===requestId){window.removeEventListener('message',handler);resolve(event.data.response||{});}};
    window.addEventListener('message',handler);
    window.postMessage({source:'blogatlas-web',type:'discover',requestId,url},'*');
    setTimeout(()=>{window.removeEventListener('message',handler);resolve({});},8000);
  });
}
async function discoverArchive(){
  const input=$('archiveURL').value.trim();if(!input)return;
  let u;try{u=new URL(input);if(!/^https?:$/.test(u.protocol))throw Error();}catch{$('archiveStatus').textContent='Enter a valid public HTTP(S) URL.';return;}
  archiveController=new AbortController();$('discoverArchive').disabled=true;$('cancelArchive').disabled=false;$('archiveStatus').textContent='Starting discovery…';
  try{
    $('archiveStatus').textContent='Checking BlogAtlas extension…';
    const extensionResult=await discoverWithExtension(u.href);
    const result=extensionResult.ok ? extensionResult : await ArchiveDiscovery.discover(u.href,{signal:archiveController.signal,progress:(stage,count)=>{$('archiveStatus').textContent=stage+(count?' · '+count+' articles':'');}});
    if(!result.rows.length){
      const suggestions=archiveSuggestions(u.href);
      $('archiveStatus').textContent=suggestions.length
        ? 'The server scan found no article links. Try the suggested posts/archive page, or use the BlogAtlas extension scan on the visible page.'
        : 'The server scan found no article links. Open this page in Chrome and use the BlogAtlas extension scan so client-rendered links can be inspected.';
      updateArchiveSuggestion();
      return;
    }
    $('urlDialog').close();openReview('Review discovered archive',result.note,u.hostname);const normalized=Importer.normalize(result.rows);normalized.title=u.hostname;showReview(normalized,result.note+(result.partial?' Discovery reached the safety limit; additional pages may remain.':''));}
  catch(e){if(e.partialRows?.length){$('urlDialog').close();const normalized=Importer.normalize(e.partialRows);openReview('Review partial discovery','Discovery was cancelled after collecting '+normalized.articles.length+' candidates. Review and save what was found.',u.hostname);normalized.title=u.hostname;showReview(normalized,'Partial discovery — review before saving.');}else $('archiveStatus').textContent=e.name==='AbortError'?'Discovery cancelled.':('Discovery failed: '+e.message);}
  finally{archiveController=null;$('discoverArchive').disabled=false;}
}
async function saveReview(){
  if(!reviewData)return;const dest=$('destination').value,data={articles:reviewData.articles.filter(a=>reviewSelected.has(a.url)),missing:reviewData.missing||[],title:reviewData.title};
  if(!data.articles.length&&!data.missing.length)return;
  captureView();let message;let c;
  if(dest==='new'){const name=$('newName').value.trim();if(!name){$('reviewError').textContent='Give the collection a name.';return;}c=ReadingModel.newCollection(data,name);state.collections.push(c);await storeOfflineContent(c);message='Created '+name+' with '+c.articles.length+' articles.';}
  else{c=state.collections.find(x=>x.id===dest);if(!c){$('reviewError').textContent='Collection no longer exists.';return;}const count=ReadingModel.merge(c,data);await storeOfflineContent(c);message='Added '+count+' new articles to '+c.name+'.';}
  state.activeId=c.id;selected.clear();$('reviewDialog').close();renderAll(true);await saveNow();toast(message);
}
function bind(){
  $('importButton').addEventListener('click',()=>$('fileInput').click());$('emptyImport').addEventListener('click',()=>$('fileInput').click());$('fileInput').addEventListener('change',e=>{const f=e.target.files[0];e.target.value='';importFile(f);});
  $('urlImportButton').addEventListener('click',()=>{$('archiveURL').value='';$('archiveStatus').textContent='';updateArchiveSuggestion();$('urlDialog').showModal();});$('archiveURL').addEventListener('input',updateArchiveSuggestion);$('discoverArchive').addEventListener('click',discoverArchive);$('cancelArchive').addEventListener('click',()=>{archiveController?.abort();$('urlDialog').close();});
  $('discoverButton').addEventListener('click',()=>showDiscovery());$('applyMapping').addEventListener('click',useMapping);$('saveReview').addEventListener('click',saveReview);
  $('reviewAll').addEventListener('click',()=>{if(!reviewData)return;reviewSelected=new Set(reviewData.articles.map(a=>a.url));$('reviewList').querySelectorAll('input').forEach(x=>x.checked=true);reviewCount();});
  $('reviewNone').addEventListener('click',()=>{reviewSelected.clear();$('reviewList').querySelectorAll('input').forEach(x=>x.checked=false);reviewCount();});
  $('destination').addEventListener('change',()=>{$('newName').disabled=$('destination').value!=='new';$('saveReview').textContent=$('newName').disabled?'Merge into collection':'Save collection';});
  $('themeButton').addEventListener('click',()=>{state.theme=state.theme==='dark'?'light':'dark';syncTheme();saveNow();});
  $('renameButton').addEventListener('click',()=>{const c=current();if(!c)return;const name=prompt('Collection name',c.name)?.trim();if(name){c.name=name.slice(0,150);captureView();renderAll(true);saveNow();}});
  $('deleteButton').addEventListener('click',async()=>{const c=current();if(c&&confirm('Delete "'+c.name+'" and its reading progress from this device?')){for(const a of c.articles||[])if(a.sourceType==='epub-offline')try{await OfflineContentStore.delete(a.contentKey||a.url);}catch{}state.collections=state.collections.filter(x=>x.id!==c.id);state.activeId=state.collections[0]?.id||null;selected.clear();renderAll(true);saveNow();}});
  $('exportCSVButton').addEventListener('click',()=>{const c=current();if(c)exportCSV(c);});$('missingCSV').addEventListener('click',()=>{const c=current();if(c)exportCSV(c,true);});
  $('missingButton').addEventListener('click',()=>{$('missingDetails').open=true;$('missingSection').scrollIntoView({block:'start',behavior:'smooth'});});
  $('backupButton').addEventListener('click',async()=>{captureView();const backup=JSON.parse(JSON.stringify(state));backup.offlineContent={};for(const c of backup.collections)for(const a of c.articles||[])if(a.sourceType==='epub-offline'){const k=a.contentKey||a.url;try{backup.offlineContent[k]=await OfflineContentStore.get(k);}catch{backup.offlineContent[k]='';}}download('BlogAtlas_Backup.json',JSON.stringify(backup,null,2),'application/json');toast('Exported a library backup.');});
  $('restoreButton').addEventListener('click',()=>$('backupInput').click());$('backupInput').addEventListener('change',async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{const data=JSON.parse(await f.text());if(data?.version!==1||!Array.isArray(data.collections))throw Error('Not a Reading Index backup.');const backup=ReadingModel.validate(data);if(!backup.collections.length)throw Error('Backup has no valid collections.');if(!confirm('Restore '+backup.collections.length+' collections as additional copies? Existing collections will be kept.'))return;for(const [k,v] of Object.entries(data.offlineContent||{}))try{await OfflineContentStore.put(k,v);}catch{}captureView();for(const c of backup.collections){c.id=crypto.randomUUID();if(state.collections.some(x=>x.name===c.name))c.name+=' (restored)';state.collections.push(c);}state.activeId=state.collections.at(-backup.collections.length).id;selected.clear();renderAll(true);saveNow();toast('Restored '+backup.collections.length+' collections.');}catch(err){toast('Could not restore backup: '+err.message,true);}});
  $('next5').addEventListener('click',()=>{const c=current();if(c)openItems(ReadingModel.next(c,5),true);});$('next10').addEventListener('click',()=>{const c=current();if(c)openItems(ReadingModel.next(c,10),true);});
  $('resumeButton').addEventListener('click',()=>{const c=current();const next=c&&ReadingModel.next(c)[0];if(c&&next)openItems([next],true);});
  $('jumpYear').addEventListener('change',()=>{const c=current();if(c){const year=$('jumpYear').value;const max=Math.max(1,...c.articles.filter(a=>String(a.year)===year).map(a=>a.num));$('jumpNum').max=max;$('jumpNum').value=1;}});
  $('jumpButton').addEventListener('click',()=>{const c=current();const a=c?.articles.find(a=>String(a.year)===$('jumpYear').value&&a.num===Number($('jumpNum').value));if(a)scrollToArticle(a,true);else toast('Choose a valid article number.',true);});
  $('jumpNum').addEventListener('keydown',e=>{if(e.key==='Enter')$('jumpButton').click();});
  for(const id of ['search','yearFilter','statusFilter'])$(id).addEventListener(id==='search'?'input':'change',onFilters);
  $('readingOrder').addEventListener('change',()=>{const c=current();if(!c)return;captureView();ReadingModel.setOrder(c,$('readingOrder').value);renderAll(true);saveNow();});
  $('selectVisible').addEventListener('click',()=>{for(const url of rows.keys())selected.add(url);updateControls();});$('clearSelection').addEventListener('click',()=>{selected.clear();updateControls();});
  $('openSelected').addEventListener('click',()=>{const c=current();if(c)openItems(c.articles.filter(a=>selected.has(a.url)),false);});
  for(const [id,isRead] of [['markRead',true],['markUnread',false]])$(id).addEventListener('click',()=>{const c=current();if(!c)return;captureView();ReadingModel.mark(c,[...selected],isRead);selected.clear();renderRows();restoreView(c.view);renderSidebar();saveNow();});
  $('readerScroll').addEventListener('scroll',()=>{if(restoring)return;clearTimeout(scrollTimer);scrollTimer=setTimeout(()=>{captureView();saveSoon();},100);},{passive:true});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'){clearTimeout(scrollTimer);captureView();saveNow();}});
  window.addEventListener('pagehide',()=>{captureView();saveNow();});
  chrome.storage.onChanged?.addListener((changes,area)=>{if(area==='session'&&changes.discoveryDraft){setDraft(changes.discoveryDraft.newValue);if(draft?.rows?.length&&draft.id!==seenDraftId&&!$('reviewDialog').open)showDiscovery();}});
}
async function init(){
  bind();try{const saved=await chrome.storage.local.get(ReadingModel.KEY);state=ReadingModel.validate(saved[ReadingModel.KEY]);await migrateOfflineContent();syncTheme();renderAll(true);const stored=await chrome.storage.session.get(['discoveryDraft','seenDraftId']);seenDraftId=stored.seenDraftId||null;setDraft(stored.discoveryDraft);if(draft?.rows?.length&&draft.id!==seenDraftId)showDiscovery();
    const tab=await chrome.tabs.getCurrent();if(tab?.id!=null)await chrome.storage.session.set({dashboardTabId:tab.id});
  }catch(e){toast('Could not load saved collections: '+e.message,true);}
}
init();
