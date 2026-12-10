/* Optional task-only connection. The existing offline app remains the source UI.
   Every local edit has a durable operation key. Transactions and receipts make
   retries and simultaneous tabs idempotent. No whole-dataset cloud replacement. */
(function(){
  'use strict';
  const core=MeinTagFluseCore;
  const SITE='https://mein-tag-fluse-verbindung.bauanalytix-8948.chatgpt.site';
  const ENABLED='mein-tag-fluse-enabled-v1', OWNER='mein-tag-fluse-owner-v1';
  let user=null,db=null,auth=null,root=null,applying=false,busy=false,ready=false;
  let baseline={},remote={},suggestions=[],stops=[],prefix='',popup=null,nonce='',sdkPromise=null,lastOrderTime=0,remoteApplyPending=false;
  const status=document.getElementById('fluseStatus'), list=document.getElementById('fluseSuggestions');
  const setStatus=text=>{status.textContent=text;};
  const today=()=>berlinDay(new Date());
  const unique=()=>crypto.randomUUID();
  function operations(){
    const result=[];
    for(let i=0;i<localStorage.length;i++){
      const key=localStorage.key(i);
      if(!key?.startsWith(prefix)||!prefix)continue;
      try{const op=JSON.parse(localStorage.getItem(key));if(op)result.push({...op,key});}catch{/* Keep unreadable entries for recovery. */}
    }
    return result.sort((a,b)=>a.order.localeCompare(b.order));
  }
  function remember(){localStorage.setItem('mein-tag-fluse-baseline-'+user.uid,JSON.stringify(baseline));}
  function enqueue(op){
    lastOrderTime=Math.max(Date.now(),lastOrderTime+1);
    const id=unique(),order=String(lastOrderTime).padStart(16,'0')+'_'+id;
    localStorage.setItem(prefix+id,JSON.stringify({...op,id,order}));
  }
  function localChanged(){
    if(!user||applying)return;
    const current=core.capture(data,baseline);
    for(const op of core.changes(baseline,current,today()))enqueue(op);
    baseline=current;remember();
    if(ready)void drain();
  }
  // Called before the original save, so the durable outbox precedes publication.
  window.fluseSync={localChanged:()=>{try{localChanged();}catch{setStatus('Die Synchronisierung konnte nicht gespeichert werden. Bitte die App geöffnet lassen und den Gerätespeicher prüfen.');}}};
  function applyRemote(){
    if(!user||!ready)return;
    // Native select menus are owned by the focused element. Replacing the list
    // while a number is being chosen closes that menu, including on sync echoes.
    if(document.activeElement?.matches('.position-input')){remoteApplyPending=true;return;}
    remoteApplyPending=false;
    const before=JSON.stringify(core.capture(data,baseline));
    const effective=core.overlay(remote,operations(),today());
    const next={...data,
      byDate:Object.fromEntries(Object.entries(data.byDate||{}).map(([date,tasks])=>[date,tasks.filter(t=>!Object.hasOwn(effective,t.id)).map(t=>({...t}))])),
      archive:(data.archive||[]).map(entry=>({...entry,tasks:[...(entry.tasks||[])],taskIds:[...(entry.taskIds||[])]}))
    };
    applying=true;
    try{
      // Remove identified archive slots before inserting the canonical record.
      // Legacy slots without IDs remain available to archiveDay's deduplication.
      for(const entry of next.archive){
        const keep=(entry.tasks||[]).map((text,index)=>({text,id:entry.taskIds?.[index]??null})).filter(slot=>!slot.id||!Object.hasOwn(effective,slot.id));
        entry.tasks=keep.map(slot=>slot.text);entry.taskIds=keep.map(slot=>slot.id);
      }
      for(const value of Object.values(effective)){
        if(!value||!/^\d{4}-\d{2}-\d{2}$/.test(value.date)||['deleted','expired'].includes(value.state))continue;
        if(value.date<today()&&(value.done||value.state==='archived')){
          archiveDay(next.archive,value.date,[{id:value.id,text:value.text}],'',new Date());continue;
        }
        if(value.state==='archived'){
          archiveDay(next.archive,value.date,[{id:value.id,text:value.text}],'',new Date());continue;
        }
        if(value.recurring&&value.date<today())continue;
        const date=value.date<today()?today():value.date;
        const task=makeTask(value.text,value.section,value.category,value.recurring,value.id);
        task.done=value.done;task.position=value.position;task.requestedPosition=value.requestedPosition;
        (next.byDate[date]||=[]).push(task);
      }
      Object.values(next.byDate).forEach(tasks=>{sortTaskListByStoredPosition(tasks);renumberTasks(tasks);});
      // Server timestamps, polling and unchanged snapshots need no UI rebuild.
      if(JSON.stringify(core.capture(next,baseline))===before)return;
      data=next;
      baseline=core.capture(data,baseline);remember();save();render();
    }finally{applying=false;}
  }
  document.addEventListener('focusout',event=>{
    if(event.target.matches?.('.position-input'))queueMicrotask(()=>{if(remoteApplyPending)applyRemote();});
  });
  async function send(op){
    const ref=root.collection('fluseTasks').doc(op.taskId),receipt=root.collection('fluseReceipts').doc(op.id);
    const result=await db.runTransaction(async tx=>{
      const [seen,snapshot]=await Promise.all([tx.get(receipt),tx.get(ref)]);
      if(seen.exists)return snapshot.exists?snapshot.data():null;
      const next=core.applyOperation(snapshot.exists?snapshot.data():null,op,today());
      tx.set(ref,{...next,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});
      tx.set(receipt,{taskId:op.taskId,createdAt:firebase.firestore.FieldValue.serverTimestamp()});
      return next;
    });
    if(result)remote[op.taskId]=result;
    localStorage.removeItem(op.key);
  }
  async function drainLocked(){
    if(busy||!ready||!navigator.onLine)return;
    busy=true;
    try{
      let queue=operations();
      while(queue.length){setStatus('Aufgaben werden synchronisiert …');await send(queue[0]);queue=operations();}
      applyRemote();setStatus('Aufgaben synchronisiert. Neue Vorschläge benötigen dein „Übernehmen“.');
    }catch{setStatus('Gerade offline oder keine Verbindung. Deine Änderungen bleiben auf diesem Gerät und werden erneut übertragen.');}
    finally{busy=false;}
  }
  async function drain(){
    if(navigator.locks)await navigator.locks.request('mein-tag-fluse-sync-'+user.uid,{ifAvailable:true},lock=>lock?drainLocked():undefined);
    else await drainLocked();
  }
  function renderSuggestions(){
    list.replaceChildren();
    for(const proposal of suggestions.filter(p=>p.status==='pending')){
      const row=document.createElement('div');row.className='fluse-proposal';
      const text=document.createElement('p');text.textContent=proposal.date+' · '+proposal.section+' · '+proposal.text;row.append(text);
      for(const [label,accept] of [['Übernehmen',true],['Verwerfen',false]]){
        const button=document.createElement('button');button.className='btn';button.textContent=label;
        button.addEventListener('click',async()=>{
          button.disabled=true;
          try{await resolveSuggestion(proposal.id,accept);}catch{setStatus('Bitte mit dem Internet verbinden und die Bestätigung erneut versuchen.');}finally{button.disabled=false;}
        });row.append(button);
      }
      list.append(row);
    }
  }
  async function resolveSuggestion(id,accept){
    const suggestion=root.collection('fluseSuggestions').doc(id),task=root.collection('fluseTasks').doc(id);
    await db.runTransaction(async tx=>{
      const [p,t]=await Promise.all([tx.get(suggestion),tx.get(task)]);
      if(!p.exists||p.data().status!=='pending')return;
      const value=p.data();
      if(accept&&!t.exists){
        const date=value.date<today()?today():value.date;
        tx.set(task,{...core.record(makeTask(value.text,value.section,'',false,id),date),updatedAt:firebase.firestore.FieldValue.serverTimestamp()});
      }
      tx.update(suggestion,{status:accept?'accepted':'rejected',resolvedAt:firebase.firestore.FieldValue.serverTimestamp()});
    });
  }
  async function startSession(value){
    stops.forEach(stop=>stop());stops=[];ready=false;user=value;remote={};
    if(!user){setStatus('Melde dich mit deinem Google-Konto an, um Aufgaben mit Fluse auszutauschen.');return;}
    const owner=localStorage.getItem(OWNER);
    if(owner&&owner!==user.uid){user=null;setStatus('Dieses Gerät gehört zu einem anderen Mein-Tag-Konto. Bitte zuerst mit dem bisherigen Google-Konto anmelden.');return;}
    localStorage.setItem(OWNER,user.uid);prefix='mein-tag-fluse-op-'+user.uid+'-';
    if(!localStorage.getItem('mein-tag-fluse-sicherung-'+user.uid))localStorage.setItem('mein-tag-fluse-sicherung-'+user.uid,JSON.stringify(data));
    try{baseline=JSON.parse(localStorage.getItem('mein-tag-fluse-baseline-'+user.uid))||{};}catch{baseline={};}
    root=db.collection('meinTagV2').doc(user.uid);
    localChanged();
    document.getElementById('flusePair').hidden=false;
    document.getElementById('fluseManage').hidden=false;
    setStatus('Aufgaben werden verbunden …');
    stops.push(root.collection('fluseTasks').onSnapshot(snapshot=>{
      // Capture local edits before applying a remote update, including another tab.
      localChanged();
      remote=Object.fromEntries(snapshot.docs.map(doc=>[doc.id,doc.data()]));
      ready=true;applyRemote();void drain();
    },()=>setStatus('Verbindung derzeit nicht erreichbar. Deine Tagesliste bleibt auf diesem Gerät erhalten.')));
    stops.push(root.collection('fluseSuggestions').onSnapshot(snapshot=>{suggestions=snapshot.docs.map(doc=>({...doc.data(),id:doc.id}));renderSuggestions();},()=>setStatus('Vorschläge gerade nicht erreichbar. Bitte später erneut versuchen.')));
  }
  async function sdk(){
    if(sdkPromise)return sdkPromise;
    sdkPromise=(async()=>{
      for(const name of ['app','auth','firestore'])await new Promise((resolve,reject)=>{
        const script=document.createElement('script');script.src='https://www.gstatic.com/firebasejs/13.4.0/firebase-'+name+'-compat.js';script.onload=resolve;script.onerror=reject;document.head.append(script);
      });
      const app=firebase.apps.length?firebase.app():firebase.initializeApp(firebaseConfig);
      auth=app.auth();db=app.firestore();
      await auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL);
      auth.onAuthStateChanged(value=>startSession(value).catch(()=>setStatus('Verbindung konnte nicht gestartet werden. Deine bisherigen Daten bleiben erhalten.')));
    })().catch(error=>{sdkPromise=null;throw error;});
    return sdkPromise;
  }
  document.getElementById('fluseConnect').addEventListener('click',async()=>{
    try{
      localStorage.setItem(ENABLED,'1');await sdk();
      if(!auth.currentUser)await auth.signInWithPopup(new firebase.auth.GoogleAuthProvider());
      else if(!user)await startSession(auth.currentUser);
      setStatus('Google angemeldet. Klicke jetzt auf „Mit Fluse verbinden“.');
    }catch(error){setStatus(error?.code==='auth/popup-blocked'?'Bitte Pop-ups für Mein Tag erlauben und erneut anmelden.':'Anmeldung nicht abgeschlossen. Bitte erneut versuchen.');}
  });
  document.getElementById('flusePair').addEventListener('click',()=>{
    if(!user)return;nonce=unique();popup=window.open(SITE+'/connect','mein-tag-fluse-'+nonce,'popup,width=680,height=760');
    if(!popup)setStatus('Bitte Pop-ups erlauben und erneut „Mit Fluse verbinden“ drücken.');
    else setStatus('Schließe die Anmeldung im Verbindungsfenster ab. Falls nötig danach noch einmal „Mit Fluse verbinden“ drücken.');
  });
  window.addEventListener('message',event=>{
    if(event.origin!==SITE||event.source!==popup||!user)return;
    if(event.data?.type==='mein-tag-connect-ready')popup.postMessage({type:'mein-tag-connect',nonce,refreshToken:user.refreshToken},SITE);
    if(event.data?.type==='mein-tag-connected'&&event.data.nonce===nonce)setStatus('Mit Fluse verbunden. Du kannst sie jetzt nach deinen Aufgaben fragen.');
  });
  document.getElementById('fluseManage').addEventListener('click',()=>window.open(SITE+'/connect','mein-tag-fluse-verwalten','noopener'));
  window.addEventListener('online',()=>{if(user)void drain();});
  window.addEventListener('storage',event=>{
    if(!user||applying)return;
    if(event.key===STORAGE_KEY){
      // Other-tab changes already have their own durable operations. Reload only
      // this app's data; do not generate deletions from a stale whole-page state.
      applying=true;try{data=loadData();baseline=core.capture(data,baseline);render();}finally{applying=false;}
    }
    if(event.key?.startsWith(prefix))void drain();
  });
  setInterval(()=>{if(user)void drain();},30000);
  if(localStorage.getItem(ENABLED)==='1')sdk().catch(()=>setStatus('Gerade offline. Deine lokale Tagesliste funktioniert weiterhin.'));
})();
