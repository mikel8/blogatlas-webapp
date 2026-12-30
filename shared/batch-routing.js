'use strict';
function buildOfflineReaderURL(base,collectionId,article){const u=new URL('reader.html',base);u.searchParams.set('collectionId',collectionId);u.searchParams.set('articleId',article.url);return u.href;}
async function openExtensionBatch(chromeApi,targets){const failures=[];let count=0;for(const target of targets){try{await chromeApi.tabs.create({url:target,active:false});count++;}catch(error){failures.push({url:target,error:error?.message||'tab creation failed'});}}return {count,failures};}
if(typeof module!=='undefined')module.exports={buildOfflineReaderURL,openExtensionBatch};

