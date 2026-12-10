/* Shared, deterministic task merge rules. No network or browser access. */
(function(root){
  'use strict';
  const fields=['id','text','date','section','category','recurring','done','state','position','requestedPosition'];
  const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  function record(task,date,state='active'){
    return {id:task.id,text:task.text||'',date,section:task.section||'arbeit',category:task.category||'',recurring:task.recurring===true,done:task.done===true||state==='archived',state,position:task.position??null,requestedPosition:task.requestedPosition??null};
  }
  function capture(data,previous={}){
    const result={};
    for(const entry of data.archive||[]) (entry.tasks||[]).forEach((text,index)=>{
      const id=entry.taskIds?.[index];
      if(id) result[id]=record({...previous[id],id,text,done:true},entry.date,'archived');
    });
    for(const [date,list] of Object.entries(data.byDate||{})){
      if(!/^\d{4}-\d{2}-\d{2}$/.test(date))continue;
      for(const task of list) if(task.id)result[task.id]=record(task,date);
    }
    return result;
  }
  function changes(before,after,today){
    const result=[];
    for(const [id,value] of Object.entries(after)){
      const old=before[id];
      if(!old){result.push({taskId:id,mode:'create',values:value,base:value});continue;}
      const patch=Object.fromEntries(fields.filter(k=>!equal(old[k],value[k])).map(k=>[k,value[k]]));
      if(Object.keys(patch).length)result.push({taskId:id,mode:'patch',values:patch,base:old,kind:old.date<today&&value.date===today&&!old.done?'rollover':'edit'});
    }
    for(const [id,old] of Object.entries(before)) if(!after[id]) result.push({taskId:id,mode:'patch',base:old,values:{state:old.recurring&&old.date<today?'expired':'deleted'},kind:old.recurring&&old.date<today?'rollover':'edit'});
    return result;
  }
  function applyOperation(current,op,today){
    if(op.mode==='create')return current||{...op.values};
    const old=current||op.base;
    if(old.state==='deleted')return old;
    if(op.kind==='rollover'){
      if(old.done||old.state==='archived')return {...old,state:old.date<today?'archived':old.state};
      if(old.recurring)return {...old,state:'expired'};
      return {...old,date:[old.date,op.values.date||old.date,today].sort().at(-1)};
    }
    if(old.state==='expired'&&op.values.done!==true)return old;
    const next={...old,...op.values};
    // Completing a task from yesterday on another device must beat its rollover.
    if(op.values.done===true&&op.base.date<today){next.date=op.base.date;next.state='archived';}
    return next;
  }
  function overlay(remote,operations,today){
    const result={...remote};
    for(const op of operations)result[op.taskId]=applyOperation(result[op.taskId],op,today);
    return result;
  }
  root.MeinTagFluseCore={capture,changes,applyOperation,overlay,record};
  if(typeof module!=='undefined')module.exports=root.MeinTagFluseCore;
})(globalThis);
