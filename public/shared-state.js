const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function diff(before,after){
 const patch={};
 for(const key of ['feeds','terms','threshold'])if(!equal(before[key],after[key]))patch[key]=after[key];
 const overrides=Object.create(null);
 for(const key of new Set([...Object.keys(before.feedTerms),...Object.keys(after.feedTerms)])){
   if(before.feedTerms[key]!==after.feedTerms[key])overrides[key]=after.feedTerms[key]??null;
 }
 if(Object.keys(overrides).length)patch.feedTerms=overrides;
 const a=new Set(before.read),b=new Set(after.read);
 const add=[...b].filter(x=>!a.has(x)),remove=[...a].filter(x=>!b.has(x));
 if(add.length||remove.length)patch.read={add,remove};
 return patch;
}
export function overlay(previous,patch){
 const next=structuredClone(previous);
 for(const key of ['feeds','terms','threshold'])if(Object.hasOwn(patch,key))next[key]=patch[key];
 const keys=new Set(next.feeds.map(x=>x.id));
 next.feedTerms=Object.fromEntries(Object.entries(next.feedTerms).filter(([id])=>keys.has(id)));
 for(const [id,value] of Object.entries(patch.feedTerms||{})){
   if(value&&keys.has(id))Object.defineProperty(next.feedTerms,id,{value,enumerable:true,writable:true,configurable:true});
   else delete next.feedTerms[id];
 }
 if(patch.read){
   const read=new Set(next.read);
   for(const url of patch.read.remove)read.delete(url);
   for(const url of patch.read.add)read.add(url);
   next.read=[...read].slice(-1500);
 }
 return next;
}
export function createSharedStore(initial,receive,report){
 let seen=structuredClone(initial),queue=[],busy=false;
 async function exchange(){
   if(busy)return;
   busy=true;
   try{
     if(!queue.length){
       const response=await fetch('/api/state',{signal:AbortSignal.timeout(8000),cache:'no-store'});
       if(!response.ok)throw Error('HTTP '+response.status);
       const remote=await response.json();
       seen=queue.reduce(overlay,remote);receive(structuredClone(seen));
     }
     while(queue.length){
       report('Wird zentral gespeichert…');
       const response=await fetch('/api/state',{
         method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(queue[0]),signal:AbortSignal.timeout(8000),
       });
       if(!response.ok){
         if(response.status===422){
           queue.shift();report('Eine Änderung wurde vom Server abgelehnt. Bitte Eingabe prüfen.');
           seen=queue.reduce(overlay,await fetch('/api/state',{signal:AbortSignal.timeout(8000)}).then(r=>{if(!r.ok)throw Error();return r.json()}));
           receive(structuredClone(seen));return;
         }
         throw Error('HTTP '+response.status);
       }
       const remote=await response.json();queue.shift();
       seen=queue.reduce(overlay,remote);receive(structuredClone(seen));
     }
     report('Gemeinsamer Stand geladen');
   }catch{
     report(queue.length?'Noch nicht gespeichert. Erneuter Versuch bei Verbindung; Tab bitte offen lassen.':'Gemeinsamer Speicher nicht erreichbar.');
   }finally{busy=false;}
 }
 function changed(snapshot){
   const copy=structuredClone(snapshot),patch=diff(seen,copy);
   seen=copy;
   if(Object.keys(patch).length)queue.push(patch);
   void exchange();
 }
 return {exchange,changed};
}
