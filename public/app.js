import {createSharedStore} from './shared-state.js';
import {rank,readTerms,selectionKeyword,wordStats} from './rank.js';
const $=s=>document.querySelector(s);
const el=(tag,cls,value)=>{const x=document.createElement(tag);if(cls)x.className=cls;if(value!==undefined)x.textContent=value;return x};
const defaults=[
 {id:'ubuntu',name:'Ubuntu Security',url:'https://ubuntu.com/security/notices/rss.xml',builtin:true},
 {id:'debian',name:'Debian LTS',url:'https://www.debian.org/lts/security/dla-long.rdf',builtin:true},
 {id:'isc',name:'SANS Internet Storm Center',url:'https://isc.sans.edu/rssfeed_full.xml',builtin:true}
];
const initial={feeds:defaults,terms:'Linux: 1\nUbuntu: 2\nDebian: 2\nOpenSSH: 3\nPHP: 2',threshold:5,read:[],feedTerms:{}};
let state=structuredClone(initial);
let selectedFeed='', scope='global';
const keywordEditor=$('#keyword-editor');
let data=Object.create(null), errors=Object.create(null), loading=false, last='', showUnread=false, query='';
const savedReads=new Set(state.read);
const shared=createSharedStore(state, next=>{
 const changed=JSON.stringify(state)!==JSON.stringify(next),feedsChanged=JSON.stringify(state.feeds)!==JSON.stringify(next.feeds);
 state=next;savedReads.clear();for(const url of next.read)savedReads.add(url);
 if(changed){
   render();
   if($('#dialog').open)listFeeds();
   if(!keywordEditor.open)loadScope();
   refreshAnalysis();
   if(feedsChanged)void refresh();
 }
},message=>{$('#shared-status').textContent=message});
function persist(){state.read=[...savedReads].slice(-1500);shared.changed(state)}
function webLink(v,base){if(!v)return '';try{const u=new URL(v,base);return u.href.length<=3000&&['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:''}catch{return ''}}
const html=document.createElement('template');
function imageLink(v,base){const url=webLink(v,base);return url.startsWith('https://')?url:''}
function tiny(w,h){return (Number(w)>0&&Number(w)<40)||(Number(h)>0&&Number(h)<40)}
function unpack(v,base){
 html.innerHTML=String(v).slice(0,120000);
 const root=html.content;
 for(const x of root.querySelectorAll('script,style,noscript,svg,iframe'))x.remove();
 let image=null;
 if(base)for(const x of root.querySelectorAll('img[src]')){
   const url=imageLink(x.getAttribute('src'),base);
   if(url&&!tiny(x.getAttribute('width'),x.getAttribute('height'))){image={url,alt:x.getAttribute('alt')||''};break;}
 }
 for(const x of root.querySelectorAll('p,br,li,div,section,h1,h2,h3,tr,blockquote,pre'))x.after(document.createTextNode('\n\n'));
 const paragraphs=(root.textContent||'').trim().split(/\n(?:[ \t\r]*\n)+/u).map(x=>x.replace(/\s+/gu,' ').trim()).filter(Boolean);
 return {text:paragraphs.join(' '),paragraphs,image};
}
function inlineImages(n,base){
 for(const x of [...n.getElementsByTagNameNS('*','thumbnail'),...n.getElementsByTagNameNS('*','content'),...n.getElementsByTagNameNS('*','enclosure'),...n.getElementsByTagNameNS('*','link')]){
   const tag=x.localName,type=x.getAttribute('type')||'',medium=x.getAttribute('medium');
   if(x.localName==='link'&&x.getAttribute('rel')!=='enclosure')continue;
   if(tag!=='thumbnail'&&medium!=='image'&&!/^image\//i.test(type))continue;
   const url=imageLink(x.getAttribute('url')||x.getAttribute('href'),base);
   if(url&&!tiny(x.getAttribute('width'),x.getAttribute('height')))return {url,alt:''};
 }
 return null;
}
function parse(xml, feed){
 const doc=new DOMParser().parseFromString(xml,'application/xml');
 if(doc.querySelector('parsererror')||!['rss','rdf','feed'].includes(doc.documentElement.localName.toLowerCase()))throw Error('Kein lesbarer RSS- oder Atom-Feed.');
 const nodes=[...doc.getElementsByTagNameNS('*','item'),...doc.getElementsByTagNameNS('*','entry')].slice(0,60);
 const seen=new Set(),out=[];
 for(const n of nodes){
   const get=(...names)=>names.map(name=>[...n.children].find(c=>c.localName===name)?.textContent?.trim()).find(Boolean)||'';
   const alt=[...n.children].find(c=>c.localName==='link'&&c.hasAttribute('href')&&(!c.hasAttribute('rel')||c.getAttribute('rel')==='alternate'));
   const url=webLink(alt?.getAttribute('href')||get('link')||get('guid'),feed.url);
   const title=unpack(get('title')).text;
   if(!title||!url||seen.has(url))continue;
   seen.add(url);
   const date=Date.parse(get('pubDate','published','updated','date'));
   const body=unpack(get('encoded','content','description','summary'),url);
   const image=inlineImages(n,url)||body.image||unpack(get('description','summary'),url).image;
   out.push({url,title,description:body.text,paragraphs:body.paragraphs,image,date:Number.isFinite(date)?date:0,feed:feed.name,feedId:feed.id});
 }
 return out;
}
async function load(feed){
 try{
   const url=feed.builtin?'/feed/'+feed.id:feed.url;
   const response=await fetch(url,{signal:AbortSignal.timeout(10500),credentials:feed.builtin?'same-origin':'omit'});
   if(!response.ok)throw Error('Quelle antwortet mit HTTP '+response.status+'.');
   const reader=response.body.getReader(), decoder=new TextDecoder();let length=0,xml='';
   while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>2500000){await reader.cancel();throw Error('Feed ist größer als 2,5 MB.');}xml+=decoder.decode(value,{stream:true});}
   xml+=decoder.decode(); data[feed.id]=parse(xml,feed);delete errors[feed.id];
 }catch(e){errors[feed.id]=e instanceof TypeError&&!feed.builtin?'Abruf im Browser blockiert oder Quelle nicht erreichbar. Die Quelle muss externe Abrufe (CORS) erlauben.':e.name==='TimeoutError'?'Die Quelle antwortet nicht rechtzeitig.':e.message;}
}
async function refresh(){
 if(loading)return;
 loading=true;$('#refresh').disabled=true;$('#status').textContent='Feeds werden geladen…';
 await Promise.all(state.feeds.map(load));
 loading=false;last=new Date().toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'});
 $('#refresh').disabled=false;render();
}
function picture(data,cls,decorative=false){
 const img=el('img',cls);img.referrerPolicy='no-referrer';img.alt=decorative?'':(data.alt||'');
 img.loading='lazy';img.decoding='async';img.addEventListener('error',()=>img.remove(),{once:true});
 img.addEventListener('load',()=>{if(tiny(img.naturalWidth,img.naturalHeight))img.remove()},{once:true});
 img.src=data.url;return img;
}
const readerDialog=$('#reader');
let activeArticle=null,activeStats=null;
function refreshAnalysis(){
 if(!activeArticle||!$('#word-analysis').open)return;
 const global=readTerms(state.terms),own=readTerms(state.feedTerms[activeArticle.feedId]||'');
 const merged=[...new Map([...global,...own].map(t=>[t.name.toLowerCase(),t])).values()];
 const result=rank(activeArticle,merged,state.threshold);
 activeStats=wordStats(activeArticle.title+'\\n'+activeArticle.description,global,own);
 $('#analysis-score').textContent=result.score+' Punkte · '+(result.hot?'Priorisiert':'Nicht priorisiert')+' · Schwelle '+state.threshold;
 const box=$('#analysis-reasons');box.replaceChildren();
 for(const r of result.reasons)box.append(el('span','',r.name+' +'+r.points));
 renderAnalysisRows();
}
function renderAnalysisRows(){
 if(!activeStats)return;
 const query=$('#analysis-search').value.trim().toLowerCase(),hide=$('#analysis-hide').checked;
 const matches=activeStats.rows.filter(r=>(!hide||r.kind!=='Füllwort')&&(!query||r.word.toLowerCase().includes(query)));
 const shown=matches.slice(0,120), body=$('#analysis-rows');body.replaceChildren();
 for(const r of shown){
   const tr=el('tr'),th=el('th','',r.word);th.scope='row';
   tr.append(th,el('td','',String(r.count)),el('td','',r.kind));body.append(tr);
 }
 $('#analysis-total').textContent=activeStats.total+' Wörter insgesamt · '+(matches.length?shown.length+' von '+matches.length+' Einträgen angezeigt':'Keine passenden Wörter');
}
$('#word-analysis').addEventListener('toggle',refreshAnalysis);
$('#analysis-search').addEventListener('input',renderAnalysisRows);
$('#analysis-hide').addEventListener('change',renderAnalysisRows);
function openArticle(a){
 activeArticle=a;activeStats=null;$('#word-analysis').open=false;$('#analysis-search').value='';$('#analysis-hide').checked=false;
 const article=$('#reader-article');article.dataset.feedId=a.feedId;article.scrollTop=0;
 $('#reader-title').textContent=a.title;$('#reader-source').textContent=a.feed;
 const box=$('#reader-body');box.replaceChildren();
 const paragraphs=a.paragraphs||[];
 if(paragraphs.length){for(const paragraph of paragraphs)box.append(el('p','',paragraph))}
 else box.append(el('p','hint','Dieser Feed liefert für die Meldung keinen Text. Den vollständigen Artikel findest du beim Original.'));
 const img=$('#reader-image');img.replaceChildren();if(a.image)img.append(picture(a.image,'reader-picture'));
 $('#reader-original').href=a.url;
 if(!readerDialog.open)readerDialog.showModal();
 readerDialog.scrollTop=0;
}
$('#reader-close').onclick=()=>readerDialog.close();
function makeCard(a){
 const article=el('article','card'+(a.hot?' hot':'')+(savedReads.has(a.url)?' read':''));
 article.dataset.feedId=a.feedId;
 const meta=el('div','meta');meta.append(el('span','',a.feed));
 if(a.hot)meta.append(el('span','score',a.score+' Punkte'));article.append(meta);
 const h=el('h3'),link=el('a','',a.title);link.href=a.url;link.target='_blank';link.rel='noopener noreferrer';
 link.addEventListener('click',e=>{if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||e.button!==0||window.getSelection()?.toString().trim())return;e.preventDefault();openArticle(a)});
 h.append(link);if(a.image){const thumb=el('button','thumb');thumb.setAttribute('aria-label','Meldung in der Leseansicht öffnen');thumb.append(picture(a.image,'thumb-img',true));thumb.onclick=()=>openArticle(a);article.append(thumb);}article.append(h);
 if(a.description)article.append(el('p','',a.description.slice(0,180)+(a.description.length>180?'…':'')));
 if(a.hot){const why=el('div','reason');why.setAttribute('aria-label','Relevanzgründe');for(const r of a.reasons)why.append(el('span','',r.name+' +'+r.points));article.append(why);}
 const foot=el('footer'),time=el('span','meta',a.date?new Intl.DateTimeFormat('de-DE',{dateStyle:'medium'}).format(a.date):'');
 const button=el('button','',savedReads.has(a.url)?'Ungelesen':'Als gelesen');
 button.onclick=()=>{if(savedReads.has(a.url))savedReads.delete(a.url);else savedReads.add(a.url);persist();render();const match=[...document.querySelectorAll('article')].find(x=>x.querySelector('a').href===a.url);(match?.querySelector('button')||$('#unread')).focus({preventScroll:true});};
 foot.append(time,button);article.append(foot);return article;
}
function loadScope(){
 const select=$('#terms-scope');select.replaceChildren();
 for(const f of [{id:'global',name:'Alle Feeds (global)'},...state.feeds]){
   const option=el('option','',f.name);option.value=f.id;select.append(option);
 }
 if(scope!=='global'&&!state.feeds.some(f=>f.id===scope))scope='global';
 select.value=scope;
 $('#terms').value=scope==='global'?state.terms:(state.feedTerms[scope]||'');
 $('#threshold').value=state.threshold;
 $('#scope-hint').textContent=scope==='global'?'Diese Keywords gelten in allen Feeds.':'Diese Keywords ergänzen die globale Liste. Bei gleichen Begriffen gilt hier das Gewicht des Feeds.';
 $('#saved').textContent='';
}
function feedPanel(columns){
 const content=el('div','feed-panel');
 const clear=el('button','feed-choice','Alle Quellen anzeigen');clear.setAttribute('aria-pressed',String(!selectedFeed));clear.onclick=()=>{selectedFeed='';render();document.querySelector('.feed-choice').focus()};content.append(clear);
 for(const f of columns){
   const b=el('button','feed-choice');b.append(el('span','',f.name),el('span','feed-count',String((data[f.id]||[]).length)));
   b.setAttribute('aria-pressed',String(selectedFeed===f.id));b.dataset.feed=f.id;
   b.onclick=()=>{selectedFeed=f.id;render();[...document.querySelectorAll('.feed-choice')].find(x=>x.dataset.feed===f.id)?.focus()};
   content.append(b);
   if(errors[f.id])content.append(el('p','warning',errors[f.id]));
 }
 const add=el('button','feed-settings','Feeds hinzufügen oder sortieren');add.onclick=()=>$('#settings').click();content.append(add);
 return content;
}
function render(){
 const deck=$('#deck'),jump=$('#jump'),positions=[...deck.querySelectorAll('.cards')].map(x=>x.scrollTop);deck.replaceChildren();jump.replaceChildren();
 const global=readTerms(state.terms);
 let visible=a=>(!showUnread||!savedReads.has(a.url))&&(!query||query.split(/\s+/).every(t=>(a.title+' '+a.description+' '+a.feed).toLowerCase().includes(t)));
 const columns=state.feeds.map(f=>{
   const own=readTerms(state.feedTerms[f.id]||'');
   const merged=[...new Map([...global,...own].map(t=>[t.name.toLowerCase(),t])).values()];
   return {...f,items:(data[f.id]||[]).filter(visible).map(a=>({...a,...rank(a,merged,state.threshold)}))};
 });
 if(selectedFeed&&!columns.some(f=>f.id===selectedFeed))selectedFeed='';
 const dedup=items=>[...new Map(items.map(a=>[a.url,a])).values()];
 const all=dedup(columns.filter(f=>!selectedFeed||f.id===selectedFeed).flatMap(f=>f.items)).sort((a,b)=>b.date-a.date);
 const hot=dedup(columns.flatMap(x=>x.items).filter(a=>a.hot).sort((a,b)=>a.score-b.score)).sort((a,b)=>b.score-a.score||b.date-a.date);
 const displays=[{id:'subscriptions',name:'Abonnierte Feeds',items:columns},{id:'all',name:'Alle Meldungen',items:all},{id:'priority',name:'Wichtige Treffer',items:hot}];
 displays.forEach((f,i)=>{
   const s=el('section','column'+(i===2?' priority':''));s.id='column-'+f.id;
   const header=el('header');header.append(el('h2','',f.name),el('span','',String(f.items.length)));s.append(header);
   if(i===2)s.append(keywordEditor);
   const cards=el('div','cards');if(i===0)cards.append(feedPanel(columns));
   if(i===1&&selectedFeed)cards.append(el('p','empty','Quelle: '+columns.find(c=>c.id===selectedFeed).name));
   if(i!==0&&!f.items.length)cards.append(el('p','empty',loading?'Wird geladen…':query||showUnread?'Keine Treffer in dieser Ansicht.':i===2?'Keine Meldung überschreitet aktuell deine Schwelle.':'Keine Meldungen verfügbar.'));
   if(i!==0)for(const a of f.items)cards.append(makeCard(a));s.append(cards);deck.append(s);cards.scrollTop=positions[i]||0;
   const b=el('button','',f.name);b.onclick=()=>s.scrollIntoView({block:'nearest',inline:'start',behavior:'smooth'});jump.append(b);
 });
 $('#status').textContent=loading?'Feeds werden geladen…':all.length+' angezeigt · '+hot.length+' priorisiert'+(last?' · Abruf '+last:'')+(Object.keys(errors).length?' · '+Object.keys(errors).length+' Quellenfehler':'');
}
function listFeeds(){
 const box=$('#feeds');box.replaceChildren();
 for(const [i,f] of state.feeds.entries()){
   const row=el('div','feedrow'),a=el('a','',f.name);a.href=f.url;a.target='_blank';a.rel='noopener noreferrer';row.append(a);
   const actions=el('div','actions');
   const move=el('button','','Nach oben');move.disabled=i===0;move.setAttribute('aria-label',f.name+' nach oben');move.onclick=()=>{[state.feeds[i-1],state.feeds[i]]=[state.feeds[i],state.feeds[i-1]];persist();render();listFeeds()};
   const remove=el('button','','Entfernen');remove.setAttribute('aria-label',f.name+' entfernen');remove.onclick=()=>{state.feeds=state.feeds.filter(x=>x.id!==f.id);delete errors[f.id];delete state.feedTerms[f.id];persist();render();loadScope();listFeeds()};actions.append(move,remove);row.append(actions);box.append(row);
 }
 const missing=defaults.filter(f=>!state.feeds.some(x=>x.id===f.id));
 if(missing.length){const b=el('button','','Fehlende Startfeeds wieder hinzufügen');b.onclick=()=>{state.feeds=[...state.feeds,...missing].slice(0,12);persist();listFeeds();render();loadScope();refresh()};box.append(b)}
}
$('#settings').onclick=()=>{$('#feed-message').textContent='';listFeeds();$('#dialog').showModal()};
$('#close').onclick=()=>$('#dialog').close();
$('#terms-scope').onchange=e=>{scope=e.target.value;loadScope()};
$('#save').onclick=()=>{const t=$('#threshold');if(!t.reportValidity())return;const value=$('#terms').value.slice(0,6200);if(scope==='global')state.terms=value;else state.feedTerms[scope]=value;state.threshold=Number(t.value)||5;persist();render();$('#saved').textContent='Gespeichert.';$('#save').focus({preventScroll:true})};
$('#add').onsubmit=async e=>{
 e.preventDefault();const m=$('#feed-message'),name=$('#feed-name').value.trim(),url=webLink($('#feed-url').value.trim());
 if(!name||!url.startsWith('https://')){m.textContent='Bitte Name und gültige HTTPS-Adresse eingeben.';return;}
 if(state.feeds.length>=12||state.feeds.some(f=>f.url===url)){m.textContent='Feed bereits vorhanden oder Limit von 12 erreicht.';return;}
 const original=defaults.find(f=>f.url===url);const f=original?{...original,name}:{id:'feed-'+Array.from(crypto.getRandomValues(new Uint8Array(12)),x=>x.toString(16).padStart(2,'0')).join(''),name,url};
 state.feeds=[...state.feeds,f];persist();e.target.reset();listFeeds();render();loadScope();m.textContent='Feed wird geprüft…';await load(f);render();m.textContent=errors[f.id]?'Gespeichert. '+errors[f.id]:'Feed hinzugefügt.';
};
$('#refresh').onclick=refresh;
$('#unread').onchange=e=>{showUnread=e.target.checked;render()};
let timer;$('#search').oninput=e=>{clearTimeout(timer);const v=e.target.value;timer=setTimeout(()=>{query=v.toLowerCase().trim();render()},140)};
const scroller=$('#deck');scroller.addEventListener('keydown',e=>{if(e.target===scroller&&['ArrowLeft','ArrowRight'].includes(e.key))scroller.scrollBy({left:e.key==='ArrowLeft'?-320:320})});scroller.tabIndex=0;
const kwMenu=$('#keyword-menu');let draftKeyword=null,toastTimer;
function closeKeywordMenu(restore=false){
 if(kwMenu.hidden)return;
 kwMenu.hidden=true;draftKeyword=null;
 if(restore)(readerDialog.open?$('#reader-close'):scroller).focus({preventScroll:true});
}
document.addEventListener('contextmenu',e=>{
 const selection=window.getSelection();
 const card=e.target.closest('.card, .reader-article');
 if(!card||!selection||selection.isCollapsed||!card.contains(selection.anchorNode)||!card.contains(selection.focusNode))return;
 const term=selectionKeyword(selection.toString());
 e.preventDefault();
 if(!term){showKeywordToast('Das ist kein aussagekräftiges Keyword. Markiere einen kurzen Fachbegriff.');return;}
 (readerDialog.open?readerDialog:document.body).append(kwMenu);draftKeyword={term,feedId:card.dataset.feedId};
 $('#keyword-label').textContent='„'+term+'“';
 const local=kwMenu.querySelector('[data-scope=source]');
 const feed=state.feeds.find(f=>f.id===draftKeyword.feedId);
 local.hidden=!feed;local.textContent=feed?'Zu '+feed.name+' hinzufügen':'Nur für diesen Feed hinzufügen';
 kwMenu.hidden=false;
 const bounds=selection.getRangeAt(0).getBoundingClientRect();
 const x=e.clientX||bounds.left,y=e.clientY||bounds.bottom;
 kwMenu.style.left=Math.max(8,Math.min(x,innerWidth-kwMenu.offsetWidth-8))+'px';
 kwMenu.style.top=Math.max(8,Math.min(y,innerHeight-kwMenu.offsetHeight-8))+'px';
 kwMenu.querySelector('button').focus({preventScroll:true});
});
kwMenu.addEventListener('click',e=>{
 const button=e.target.closest('button[data-scope]');if(!draftKeyword||!button)return;
 const {term,feedId}=draftKeyword,target=button.dataset.scope==='global'?'global':feedId;
 const source=target==='global'?state.terms:(state.feedTerms[target]||'');
 const terms=readTerms(source);
 const present=terms.some(t=>t.name.toLowerCase()===term.toLowerCase());
 const limit=!present&&terms.length>=80;
 if(!present&&!limit){
   terms.push({name:term,points:2});
   const value=terms.map(t=>t.name+': '+t.points).join('\n');
   if(target==='global')state.terms=value;else state.feedTerms[target]=value;
   persist();
   if(scope===target)loadScope();
   refreshAnalysis();
 }
 closeKeywordMenu(true);window.getSelection()?.removeAllRanges();render();
 showKeywordToast(limit?'Die Keyword-Liste ist voll.':present?'„'+term+'“ ist schon in dieser Liste.':'„'+term+'“ hinzugefügt · Gewicht 2 · '+(target==='global'?'alle Feeds':state.feeds.find(f=>f.id===target)?.name||'dieser Feed'));
});
function showKeywordToast(message){
 const toast=$('#keyword-toast');
 (readerDialog.open?readerDialog:document.body).append(toast);
 toast.textContent=message;
 toast.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.hidden=true,4400);
}
readerDialog.addEventListener('close',()=>{closeKeywordMenu();$('#keyword-toast').hidden=true;});
document.addEventListener('pointerdown',e=>{if(!kwMenu.contains(e.target))closeKeywordMenu()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!kwMenu.hidden){e.preventDefault();closeKeywordMenu(true)}});
window.addEventListener('resize',()=>closeKeywordMenu());
loadScope();render();await shared.exchange();if(!last)void refresh();
window.addEventListener('focus',shared.exchange);
setInterval(()=>{if(!document.hidden)void shared.exchange()},15000);
setInterval(()=>{if(!document.hidden)void refresh()},10*60*1000);
