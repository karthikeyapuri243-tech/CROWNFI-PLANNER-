import { collection, deleteDoc, doc, getDocs, getDocsFromServer, onSnapshot, query, runTransaction, where, writeBatch, type WriteBatch, type DocumentReference } from 'firebase/firestore';
import { auth, db } from './firebase';
const TASKS='plannerV2Tasks', HABITS='plannerV2Habits', CHECKINS='plannerV2Checkins', BLOCKS='plannerV2Blocks';
// A distinct, once-per-day activity record in the existing owner-protected check-in collection.
// completed:false keeps these records out of habit rewards even in older clients.
const DAILY_ENTRY_ID='__kram_daily_entry__';
const FITNESS_ID='__kram_fitness__';
const PREFERENCES_ID='__kram_preferences__';
const NOTE_ID='__kram_note__';
const savedEntryDays=new Set<string>();
function entryDate(){const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
// Commit the first activity record and its planner change together. Concurrent devices
// use the same per-account/per-day document ID, so they cannot double-count a day.
// Return after server acknowledgment, or after Firestore confirms the exact write is
// in its local pending-write queue while offline. Do not label local data as synced.
async function commitWithLocalQueue(batch:WriteBatch,userId:string|undefined,ref?:DocumentReference,stamp?:{field:string;value:string}){
 if(!ref||!stamp){await batch.commit();return;}
 let localAccepted=false;
 let settled=false;
 let timer:ReturnType<typeof setTimeout>|undefined;
 let stop:()=>void=()=>{};
 return new Promise<void>((resolve,reject)=>{
   const cleanup=()=>{stop();window.removeEventListener('offline',checkLocal);if(timer)clearTimeout(timer);};
   const finish=()=>{if(settled)return;settled=true;cleanup();resolve();};
   function checkLocal(){if(localAccepted&&(!navigator.onLine||timer===undefined))finish();}
   // A slow connection may have accepted locally but not acknowledged yet.
   timer=setTimeout(()=>{timer=undefined;checkLocal();},3500);
   const commit=batch.commit();
   stop=onSnapshot(ref,{includeMetadataChanges:true},snap=>{
     if(snap.exists()&&snap.metadata.hasPendingWrites&&snap.data()[stamp.field]===stamp.value){localAccepted=true;checkLocal();}
   },()=>{/* The commit promise reports the actual write error. */});
   window.addEventListener('offline',checkLocal);
   commit.then(finish,error=>{
     if(settled){window.dispatchEvent(new CustomEvent('kram-write-rejected',{detail:{userId}}));console.error('KRAM queued write rejected',error);}
     else{settled=true;cleanup();reject(error);}
   });
 });
}
async function withDailyEntry(userId:string|undefined,write:(batch:WriteBatch)=>void,earnEntry=false,ref?:DocumentReference,stamp?:{field:string;value:string}){
  const batch=writeBatch(db);
  write(batch);
  const date=entryDate();
  const id=earnEntry&&userId&&auth.currentUser?.uid===userId?userId+'_'+DAILY_ENTRY_ID+'_'+date:'';
  if(id&&!savedEntryDays.has(id))batch.set(doc(db,CHECKINS,id),{userId,habitId:DAILY_ENTRY_ID,date,completed:false,recordType:'daily-entry',verifiedActivity:true},{merge:true});
  await commitWithLocalQueue(batch,userId,ref,stamp);
  // Only the server-confirmed check-in subscription records saved entry days.
}
async function createWithEntry(name:string,userId:string,data:any){
  const ref=doc(collection(db,name));
  await withDailyEntry(userId,batch=>batch.set(ref,data),true,ref,{field:'createdAt',value:data.createdAt});
  return ref;
}

export function subscribePlannerTasks(userId:string,cb:(items:any[])=>void,onError?:(error:Error)=>void,onPending?:(pending:boolean,fromCache:boolean)=>void){return onSnapshot(query(collection(db,TASKS),where('userId','==',userId)),{includeMetadataChanges:true},s=>{onPending?.(s.metadata.hasPendingWrites,s.metadata.fromCache);cb(s.docs.filter(d=>d.data().workspace!=='internship').map(d=>({id:d.id,...d.data()})).sort((a:any,b:any)=>(a.dueDate||'').localeCompare(b.dueDate||'')));},e=>{console.error('KRAM task sync failed:',e);onError?.(e);});}
export async function createPlannerTask(userId:string,payload:any){return createWithEntry(TASKS,userId,{...payload,userId,createdAt:new Date().toISOString()});}
export async function updatePlannerTask(id:string,payload:any,earnEntry=false){const ref=doc(db,TASKS,id),updatedAt=new Date().toISOString();return withDailyEntry(auth.currentUser?.uid,batch=>batch.update(ref,{...payload,updatedAt}),earnEntry,ref,{field:'updatedAt',value:updatedAt});}
export async function createRecurringPlannerOccurrence(originalId:string,userId:string,nextDate:string,payload:any){
  const originalRef=doc(db,TASKS,originalId);
  const occurrenceRef=doc(db,TASKS,`${originalId}_${nextDate}`);
  return runTransaction(db,async transaction=>{
    const originalSnap=await transaction.get(originalRef);
    if(!originalSnap.exists()||originalSnap.data().userId!==userId||auth.currentUser?.uid!==userId)throw new Error('Original recurring task unavailable.');
    // The source marker and deterministic child ID are committed atomically. Reading
    // a missing child first violates the existing owner-only Firestore get rule.
    if(originalSnap.data().lastGeneratedDate===nextDate)return false;
    transaction.set(occurrenceRef,{...payload,userId,createdAt:new Date().toISOString()});
    transaction.update(originalRef,{lastGeneratedDate:nextDate,updatedAt:new Date().toISOString()});
    return true;
  });
}
export async function deletePlannerTask(id:string){return deleteDoc(doc(db,TASKS,id));}
export async function deletePlannerTaskSeries(userId:string,rootId:string){
  const snapshot=await getDocs(query(collection(db,TASKS),where('userId','==',userId)));
  const matches=snapshot.docs.filter(item=>item.id===rootId||item.id.startsWith(rootId+'_'));
  for(let offset=0;offset<matches.length;offset+=400){
    const batch=writeBatch(db);
    matches.slice(offset,offset+400).forEach(item=>batch.delete(item.ref));
    await batch.commit();
  }
  return matches.length;
}
export function subscribePlannerHabits(userId:string,cb:(items:any[])=>void,onError?:(error:Error)=>void,onPending?:(pending:boolean,fromCache:boolean)=>void){return onSnapshot(query(collection(db,HABITS),where('userId','==',userId)),{includeMetadataChanges:true},s=>{onPending?.(s.metadata.hasPendingWrites,s.metadata.fromCache);cb(s.docs.map(d=>({id:d.id,...d.data()})));},e=>{console.error(e);onError?.(e);});}
export async function createPlannerHabit(userId:string,name:string,settings:any={}){return createWithEntry(HABITS,userId,{userId,name,emoji:settings.emoji||'✦',goalType:settings.goalType==='quit'?'quit':'build',trackingType:settings.trackingType||'check',targetValue:settings.targetValue||0,unit:settings.unit||'',reminderTime:settings.reminderTime||null,reminderMinutesBefore:settings.reminderMinutesBefore??10,allowedSkipsPerWeek:Math.max(0,Math.min(7,Number(settings.allowedSkipsPerWeek??1))),startDate:settings.startDate||null,endDate:settings.endDate||null,createdAt:new Date().toISOString()});}
export async function updatePlannerHabit(id:string,payload:any,earnEntry=false){const ref=doc(db,HABITS,id),updatedAt=new Date().toISOString();return withDailyEntry(auth.currentUser?.uid,batch=>batch.update(ref,{...payload,updatedAt}),earnEntry,ref,{field:'updatedAt',value:updatedAt});}
export async function deletePlannerHabit(id:string){return deleteDoc(doc(db,HABITS,id));}
export function subscribePlannerCheckins(userId:string,cb:(items:any[])=>void,onEntryDays?:(days:string[])=>void,onError?:(error:Error)=>void,onPending?:(pending:boolean,fromCache:boolean)=>void){return onSnapshot(query(collection(db,CHECKINS),where('userId','==',userId)),{includeMetadataChanges:true},s=>{onPending?.(s.metadata.hasPendingWrites,s.metadata.fromCache);const entries=s.docs.filter(d=>d.data().habitId===DAILY_ENTRY_ID&&d.data().verifiedActivity===true);cb(s.docs.filter(d=>![DAILY_ENTRY_ID,FITNESS_ID,PREFERENCES_ID,NOTE_ID].includes(d.data().habitId)).map(d=>({id:d.id,...d.data()})));onEntryDays?.(entries.map(d=>String(d.data().date)).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)));if(!s.metadata.fromCache)entries.filter(d=>!d.metadata.hasPendingWrites).forEach(d=>savedEntryDays.add(d.id));},e=>{console.error(e);onError?.(e);});}
export async function setPlannerHabitCheckin(userId:string,habitId:string,date:string,completed:boolean,value?:number,extra:Record<string,any>={},recordQuantity=false){const id=userId+'_'+habitId+'_'+date,ref=doc(db,CHECKINS,id),updatedAt=new Date().toISOString();return withDailyEntry(userId,batch=>batch.set(ref,{userId,habitId,date,completed,...(value!==undefined?{value}:{}),...extra,updatedAt},{merge:true}),!extra.skipped&&(completed||(typeof value==='number'&&value>0&&recordQuantity)),ref,{field:'updatedAt',value:updatedAt});}

export function subscribePlannerBlocks(userId:string,cb:(items:any[])=>void,onError?:(error:Error)=>void,onPending?:(pending:boolean,fromCache:boolean)=>void){return onSnapshot(query(collection(db,BLOCKS),where('userId','==',userId)),{includeMetadataChanges:true},s=>{onPending?.(s.metadata.hasPendingWrites,s.metadata.fromCache);cb(s.docs.map(d=>({id:d.id,...d.data()})));},e=>{console.error(e);onError?.(e);});}
export async function createPlannerBlock(userId:string,payload:any){return createWithEntry(BLOCKS,userId,{...payload,userId,createdAt:new Date().toISOString()});}
export async function updatePlannerBlock(id:string,payload:any,earnEntry=false){const ref=doc(db,BLOCKS,id),updatedAt=new Date().toISOString();return withDailyEntry(auth.currentUser?.uid,batch=>batch.update(ref,{...payload,updatedAt}),earnEntry,ref,{field:'updatedAt',value:updatedAt});}
export async function deletePlannerBlock(id:string){return deleteDoc(doc(db,BLOCKS,id));}

export function subscribeInternshipTasks(userId:string,cb:(items:any[])=>void,onError?:(error:Error)=>void,onPending?:(pending:boolean,fromCache:boolean)=>void){return onSnapshot(query(collection(db,TASKS),where('userId','==',userId)),{includeMetadataChanges:true},s=>{onPending?.(s.metadata.hasPendingWrites,s.metadata.fromCache);cb(s.docs.filter(d=>d.data().workspace==='internship').map(d=>({id:d.id,...d.data()})));},e=>{console.error('KRAM internship sync failed:',e);onError?.(e);});}
export async function createInternshipTask(userId:string,payload:any){return createWithEntry(TASKS,userId,{...payload,workspace:'internship',userId,createdAt:new Date().toISOString()});}
export async function updateInternshipTask(id:string,payload:any,earnEntry=false){const ref=doc(db,TASKS,id),updatedAt=new Date().toISOString();return withDailyEntry(auth.currentUser?.uid,batch=>batch.update(ref,{...payload,updatedAt}),earnEntry,ref,{field:'updatedAt',value:updatedAt});}
export async function deleteInternshipTask(id:string){return deleteDoc(doc(db,TASKS,id));}

export type DeletedPlannerTask = { userId:string; restoreId:string; data:Record<string,any> };
// Capture the latest server version before deleting. Only standalone items have Undo.
export async function deletePlannerTaskWithUndo(id:string,userId:string):Promise<DeletedPlannerTask>{
  if(auth.currentUser?.uid!==userId)throw new Error('Account changed');
  const original=doc(db,TASKS,id);
  const restoreId=doc(collection(db,TASKS)).id;
  const data=await runTransaction(db,async transaction=>{
    const snapshot=await transaction.get(original);
    if(!snapshot.exists()||snapshot.data().userId!==userId)throw new Error('Item unavailable');
    const data=snapshot.data();
    if((data.repeat&&data.repeat!=='none')||/(?:_\d{4}-\d{2}-\d{2})$/.test(id))throw new Error('Recurring items cannot use Undo');
    transaction.delete(original);
    return data;
  });
  return {userId,restoreId,data};
}
export async function restoreDeletedPlannerTask(item:DeletedPlannerTask){
  if(auth.currentUser?.uid!==item.userId||item.data.userId!==item.userId)throw new Error('Account changed');
  // A fresh, preallocated ID avoids overwriting another device's record and makes retries idempotent.
  const batch=writeBatch(db);
  batch.set(doc(db,TASKS,item.restoreId),item.data);
  await batch.commit();
}

export type DeletedPlannerRoutine = { userId:string; id:string; kind:'habit'|'commitment'; data:Record<string,any> };
// Keep the original habit ID so historical check-ins and streaks remain linked.
export async function deletePlannerRoutineWithUndo(id:string,userId:string,kind:'habit'|'commitment'):Promise<DeletedPlannerRoutine>{
  if(auth.currentUser?.uid!==userId)throw new Error('Account changed');
  const ref=doc(db,kind==='habit'?HABITS:BLOCKS,id);
  const data=await runTransaction(db,async transaction=>{
    const snapshot=await transaction.get(ref);
    if(!snapshot.exists()||snapshot.data().userId!==userId)throw new Error('Item unavailable');
    const original=snapshot.data();
    transaction.delete(ref);
    return original;
  });
  return {userId,id,kind,data};
}
export async function restoreDeletedPlannerRoutine(item:DeletedPlannerRoutine){
  if(auth.currentUser?.uid!==item.userId||item.data.userId!==item.userId)throw new Error('Account changed');
  // Restore the same ID. The owner-only Firestore rules continue to apply.
  const batch=writeBatch(db);
  batch.set(doc(db,item.kind==='habit'?HABITS:BLOCKS,item.id),item.data);
  await batch.commit();
}

/** Read only the signed-in account's server data, not credentials or local lock information. */
export async function exportPlannerData(userId:string){
  if(!userId||auth.currentUser?.uid!==userId)throw new Error('Account changed');
  const names=[TASKS,HABITS,CHECKINS,BLOCKS];
  const snapshots=await Promise.all(names.map(name=>getDocsFromServer(query(collection(db,name),where('userId','==',userId)))));
  if(auth.currentUser?.uid!==userId)throw new Error('Account changed');
  return {format:'kram-planner-backup',version:1,exportedAt:new Date().toISOString(),collections:Object.fromEntries(names.map((name,i)=>[name,snapshots[i].docs.map(d=>({...d.data(),id:d.id}))]))};
}
/** Copy scheduled tasks in one batch. Caller validates the destination against the loaded planner. */
export async function copyPlannerTasks(userId:string,payloads:any[]){
  if(auth.currentUser?.uid!==userId||!payloads.length||payloads.length>100)throw new Error('Invalid copy request');
  const batch=writeBatch(db);
  for(const payload of payloads)batch.set(doc(collection(db,TASKS)),{...payload,userId,createdAt:new Date().toISOString()});
  await batch.commit();
}
/** Non-destructive bulk pinning; selection is scoped to personal tasks. */
export async function pinPlannerTasks(userId:string,ids:string[],pinned:boolean){
  if(auth.currentUser?.uid!==userId||!ids.length||ids.length>100)throw new Error('Invalid selection');
  const batch=writeBatch(db);
  for(const id of [...new Set(ids)])batch.update(doc(db,TASKS,id),{pinned,updatedAt:new Date().toISOString()});
  await batch.commit();
}

// Compatible account-owned records in the existing check-in collection. completed:false
// ensures older versions never award habit XP for these records.
export function subscribeAccountExtras(userId:string,cb:(records:Record<string,any>[],cached:boolean)=>void,onError:(error:Error)=>void){
 return onSnapshot(query(collection(db,CHECKINS),where('userId','==',userId)),{includeMetadataChanges:true},snap=>cb(snap.docs.map(d=>({...d.data(),id:d.id} as Record<string,any>)).filter(d=>d.habitId===FITNESS_ID||d.habitId===PREFERENCES_ID||d.habitId===NOTE_ID),snap.metadata.fromCache),onError);
}
export async function savePlannerNote(userId:string,title:string,body:string,existingId?:string){
 if(auth.currentUser?.uid!==userId)throw new Error('Account changed');
 title=title.trim();if(!title&&!body.trim())throw new Error('Enter a title or note.');
 if(title.length>120||body.length>50000)throw new Error('Note is too long.');
 const ref=existingId?doc(db,CHECKINS,existingId):doc(collection(db,CHECKINS));
 const updatedAt=new Date().toISOString();
 const fields={userId,habitId:NOTE_ID,date:entryDate(),recordType:'note',completed:false,title:title||'Untitled',body,updatedAt};
 await withDailyEntry(userId,batch=>{if(existingId)batch.update(ref,fields);else batch.set(ref,{...fields,createdAt:updatedAt});},false,ref,{field:'updatedAt',value:updatedAt});
 return ref.id;
}
export async function deletePlannerNote(userId:string,id:string){
 if(auth.currentUser?.uid!==userId)throw new Error('Account changed');
 await deleteDoc(doc(db,CHECKINS,id));
}
export async function saveFitnessDay(userId:string,date:string,exercise:string,done:boolean){
 if(auth.currentUser?.uid!==userId)throw new Error('Account changed');
 const ref=doc(db,CHECKINS,userId+'_'+FITNESS_ID+'_'+date),updatedAt=new Date().toISOString();
 return withDailyEntry(userId,batch=>batch.set(ref,{userId,habitId:FITNESS_ID,date,recordType:'fitness-day',completed:false,exerciseDone:{[exercise]:done},updatedAt},{merge:true}),false,ref,{field:'updatedAt',value:updatedAt});
}
export async function saveAccountPreferences(userId:string,patch:Record<string,unknown>){
 if(auth.currentUser?.uid!==userId)throw new Error('Account changed');
 const ref=doc(db,CHECKINS,userId+'_'+PREFERENCES_ID),updatedAt=new Date().toISOString();
 return withDailyEntry(userId,batch=>batch.set(ref,{userId,habitId:PREFERENCES_ID,date:'1970-01-01',recordType:'account-preferences',completed:false,preferences:patch,updatedAt},{merge:true}),false,ref,{field:'updatedAt',value:updatedAt});
}

/** Import only workout days missing from the server, preserving existing cloud entries. */
export async function migrateFitnessHistory(userId:string,legacy:{start:string;done:Record<string,string[]>}){
 if(auth.currentUser?.uid!==userId)throw new Error('Account changed');
 const snap=await getDocsFromServer(query(collection(db,CHECKINS),where('userId','==',userId)));
 if(auth.currentUser?.uid!==userId)throw new Error('Account changed');
 const records=snap.docs.map(d=>d.data());
 const knownDays=new Set(records.filter(d=>d.habitId===FITNESS_ID).map(d=>String(d.date)));
 const prefs=records.find(d=>d.habitId===PREFERENCES_ID)?.preferences||{};
 const days=Object.entries(legacy.done).filter(([date,names])=>/^\d{4}-\d{2}-\d{2}$/.test(date)&&names.length&&!knownDays.has(date));
 for(let offset=0;offset<days.length;offset+=400){
  if(auth.currentUser?.uid!==userId)throw new Error('Account changed');
  const batch=writeBatch(db);
  for(const [date,names] of days.slice(offset,offset+400)){
   const ref=doc(db,CHECKINS,userId+'_'+FITNESS_ID+'_'+date);
   batch.set(ref,{userId,habitId:FITNESS_ID,date,recordType:'fitness-day',completed:false,exerciseDone:Object.fromEntries(names.map(name=>[name,true])),updatedAt:new Date().toISOString()},{merge:true});
  }
  await batch.commit();
 }
 if(!prefs.fitnessStart&&/^\d{4}-\d{2}-\d{2}$/.test(legacy.start))await saveAccountPreferences(userId,{fitnessStart:legacy.start});
}

/** Validate an exported KRAM backup, without trusting arbitrary collections or owners. */
function readBackup(userId:string,raw:string){
 if(auth.currentUser?.uid!==userId)throw new Error('Sign in to the account that created this backup.');
 if(raw.length>8_000_000)throw new Error('Backup exceeds the 8 MB import limit.');
 const backup=JSON.parse(raw);
 if(backup?.format!=='kram-planner-backup'||backup.version!==1||!backup.collections||typeof backup.collections!=='object')throw new Error('Choose a valid KRAM version 1 backup.');
 const allowed=[TASKS,HABITS,CHECKINS,BLOCKS];
 const result:{name:string;id:string;data:Record<string,any>}[]=[];
 for(const name of allowed){
  const rows=backup.collections[name];
  if(!Array.isArray(rows))throw new Error('Backup is missing a required collection.');
  const seen=new Set<string>();
  for(const row of rows){
   if(!row||typeof row!=='object'||typeof row.id!=='string'||!row.id||row.id.includes('/')||row.id==='.'||row.id==='..'||row.id.length>1000||row.userId!==userId||seen.has(row.id))throw new Error('Backup contains invalid or different-account records.');
   seen.add(row.id);
   const {id,...data}=row;
   if((name===TASKS&&(typeof data.title!=='string'||!data.title.trim()||data.title.length>120))||(name===HABITS&&(typeof data.name!=='string'||!data.name.trim()))||(name===BLOCKS&&(typeof data.title!=='string'||typeof data.startTime!=='string'||typeof data.endTime!=='string'))||(name===CHECKINS&&(typeof data.habitId!=='string'||typeof data.date!=='string')))throw new Error('Backup contains invalid planner records.');
   result.push({name,id,data});
  }
 }
 return result;
}
export async function previewPlannerRestore(userId:string,raw:string){
 const records=readBackup(userId,raw);
 const existing=await Promise.all([TASKS,HABITS,CHECKINS,BLOCKS].map(async name=>({name,ids:new Set((await getDocsFromServer(query(collection(db,name),where('userId','==',userId)))).docs.map(d=>d.id))})));
 if(auth.currentUser?.uid!==userId)throw new Error('Account changed.');
 const missing=records.filter(r=>!existing.find(x=>x.name===r.name)?.ids.has(r.id));
 return {missing:missing.length,existing:records.length-missing.length};
}
/** Restore missing records only, checking the server before each batch. Stop on failure;
 * a retry skips records already restored. Do not run concurrently with other edits. */
export async function restoreMissingPlannerData(userId:string,raw:string){
 const records=readBackup(userId,raw);
 let restored=0;
 for(const name of [TASKS,HABITS,CHECKINS,BLOCKS]){
  if(auth.currentUser?.uid!==userId)throw new Error('Account changed.');
  const existing=new Set((await getDocsFromServer(query(collection(db,name),where('userId','==',userId)))).docs.map(d=>d.id));
  const missing=records.filter(r=>r.name===name&&!existing.has(r.id));
  for(let offset=0;offset<missing.length;offset+=400){
   if(auth.currentUser?.uid!==userId)throw new Error('Account changed.');
   const batch=writeBatch(db);
   const part=missing.slice(offset,offset+400);
   for(const r of part)batch.set(doc(db,r.name,r.id),r.data);
   await batch.commit();restored+=part.length;
  }
 }
 return restored;
}
