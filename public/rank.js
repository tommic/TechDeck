const signals=[
 ['Aktive Ausnutzung',5,/\b(?:actively exploited|exploited in the wild|known exploited vulnerability|aktiv ausgenutzt|wird bereits ausgenutzt|in freier Wildbahn ausgenutzt)\b/i],
 ['Kritischer Schweregrad',3,/\b(?:critically rated|critical (?:severity|vulnerabilit(?:y|ies)|security (?:issue|flaw))|kritische[nr]? (?:Schwachstelle[n]?|Sicherheitslücke[n]?))\b/i],
 ['Betroffene Version',2,/\b(?:affected versions?|versions? (?:before|prior to|through|up to)|betroffene version(?:en)?|version(?:en)? (?:vor|bis))\b/i],
 ['Sicherheitsupdate',1,/\b(?:security (?:update|patch|fix)|Sicherheits(?:update|patch|aktualisierung)|security issues? (?:were |was )?fixed)\b/i],
 ['Schwachstelle',1,/\b(?:vulnerabilit(?:y|ies)|Schwachstelle[n]?|Sicherheitslücke[n]?)\b/i]
];
const escapeRegex=s=>s.replace(/[.*+?^\$\{\}()|[\]\\]/g,'\\$&');
export function readTerms(text){
 const unique=new Map();
 for(const line of text.split('\n').slice(0,80)){
   const m=line.trim().match(/^(.*?)(?:\s*:\s*(\d+))?$/);
   const name=m?.[1].trim().slice(0,70);
   if(name) unique.set(name.toLowerCase(),{name,points:Math.max(1,Math.min(10,Number(m[2]||1)))});
 }
 return [...unique.values()];
}
export function rank(article, terms, threshold){
 const raw=article.title+'\n'+article.description;
 const text=raw.replace(/[\s\u00a0]+/gu,' ').normalize('NFKC');
 const matches=[];
 for(const term of terms){
   const expr=new RegExp('(?:^|[^\\p{L}\\p{N}])'+escapeRegex(term.name.normalize('NFKC'))+'(?=$|[^\\p{L}\\p{N}])','iu');
   if(expr.test(text))matches.push(term);
 }
 const technical=[];
 const cves=[...new Set((text.match(/\bCVE-\d{4}-\d{4,}\b/gi)||[]).map(x=>x.toUpperCase()))];
 if(cves.length)technical.push({name:cves.length===1?cves[0]:cves.length+' verschiedene CVEs',points:2*Math.min(3,cves.length)});
 const exploitation=text.replace(/(?:\bnot (?:being )?|\bno (?:evidence|reports?) (?:of |that .*? (?:is|was) )?|\bnicht (?:aktiv )?)\s*(?:actively exploited|exploited in the wild|aktiv ausgenutzt|ausgenutzt)/gi,'');
 for(const [name,points,re] of signals)if(re.test(points===5?exploitation:text))technical.push({name,points});
 const reasons=[...matches,...technical],score=reasons.reduce((a,b)=>a+b.points,0);
 return {score,hot:matches.length>0&&technical.length>0&&score>=threshold,reasons};
}

const fillers=new Set((
 'aber als also am an auch auf aus bei bis bin bist da dann das dass dem den denn der des die dir doch dort du durch ein eine einem einen einer eines er es etwas euere für gegen gehabt gewesen gibt habe haben hat hatte hier hin ich ihm ihn ihnen ihr ihre ihrem ihren ihrer ihres im in ins ist ja jede jedem jeden jeder jedes kein keine kann können könnte man mal mein mit muss müssen nach neben nicht noch nun nur ob oder ohne schon sehr sei sein seine sich sie sind so soll sollen sondern sonst über um und uns unter vom von vor war waren was weder weil weiter welche welcher welches wenn wer werde werden wie wieder wir wird wo wurde wurden zu zum zur zwischen zumal übrigens eigentlich halt irgendwie quasi äh ähm the a an and it is of to'
).split(' '));
const filler=token=>fillers.has(token.toLocaleLowerCase('de-DE'));
const tokens=raw=>String(raw).normalize('NFKC').match(/[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N}.+/#_–-]*[\p{L}\p{M}\p{N}+#]|[\p{L}\p{N}]/gu)||[];
export function selectionKeyword(raw){
 const words=tokens(raw);
 while(words.length&&filler(words[0]))words.shift();
 while(words.length&&filler(words.at(-1)))words.pop();
 const term=words.join(' ');
 if(term.length<2||term.length>70||words.length>8||!/[\p{L}]/u.test(term))return '';
 return term;
}

const tech=new Set('linux ubuntu debian nginx apache php openssh ssh kernel dns tls http https oauth sso vpn api sql ldap ransomware malware docker kubernetes firefox chromium openssl wordpress git gitlab github xss csrf ssrf rce iot smb samba sssd sudo node.js log4j python java golang rust'.split(' '));
export function wordStats(raw,global=[],own=[]){
 const words=tokens(raw), all=new Map();
 for(const word of words){
   const key=word.toLowerCase(), existing=all.get(key);
   if(existing)existing.count++;
   else all.set(key,{word,count:1});
 }
 const globalKeys=new Set(global.map(t=>t.name.toLowerCase())), ownKeys=new Set(own.map(t=>t.name.toLowerCase()));
 const text=raw.normalize('NFKC').replace(/\s+/gu,' ');
 for(const t of [...global,...own]){
   const key=t.name.toLowerCase();if(all.has(key))continue;
   const re=new RegExp('(?<![\\p{L}\\p{N}])'+escapeRegex(t.name.normalize('NFKC'))+'(?![\\p{L}\\p{N}])','giu');
   const count=[...text.matchAll(re)].length;
   if(count)all.set(key,{word:t.name,count});
 }
 const rows=[...all].map(([key,row])=>({...row,kind:filler(key)?'Füllwort':ownKeys.has(key)?'Feed-Keyword':globalKeys.has(key)?'Globales Keyword':tech.has(key)||/^cve-\d{4}-\d{4,}$/i.test(key)?'Fachbegriff':'Nicht eingeordnet'}));
 rows.sort((a,b)=>b.count-a.count||a.word.localeCompare(b.word,'de'));
 return {total:words.length,rows};
}
