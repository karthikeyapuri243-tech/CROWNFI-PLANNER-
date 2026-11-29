import { collection, deleteDoc, doc, getDocs, getDocsFromServer, onSnapshot, query, runTransaction, where, writeBatch, type WriteBatch } from 'firebase/firestore';
import { auth, db } from './firebase';
const TASKS='plannerV2Tasks', HABITS='plannerV2Habits', CHECKINS='plannerV2Checkins', BLOCKS='plannerV2Blocks';
// A distinct, once-per-day activity record in the existing owner-protected check-in collection.
// completed:false keeps these records out of habit rewards even in older clients.
const DAILY_ENTRY_ID='__kram_daily_entry__';
const FITNESS_ID='__kram_fitness__';
const savedEntryDays=new Set<string>();
function entryDate(){const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
// Commit the first activity record and its planner change together. Concurrent devices
// use the same per-account/per-day document ID, so they cannot double-count a day.
async function withDailyEntry(userId:string|undefined,write:(batch:WriteBatch)=>void,earnEntry=false){
  const batch=writeBatch(db);
  write(batch);
  const date=entryDate();
  const id=earnEntry&&userId&&auth.currentUser?.uid===userId?userId+'_'+DAILY_ENTRY_ID+'_'+date:'';
  if(id&&!savedEntryDays.has(id))batch.set(doc(db,CHECKINS,id),{userId,habitId:DAILY_ENTRY_ID,date,completed:false,recordType:'daily-entry',verifiedActivity:true},{merge:true});
  // Firestore queues standard writes locally while offline. Keep the form responsive,
  // and report a later rejection rather than silently discarding the change.
  const pending=batch.commit();
  if(typeof navigator!=='undefined'&&!navigator.onLine){
    void pending.then(()=>{if(id)savedEntryDays.add(id);}).catch(error=>{console.error('KRAM queued write rejected',error);window.dispatchEvent(new CustomEvent('kram-write-rejected',{detail:{userId}}));});
    return;
  }
  await pending;
  if(id)savedEntryDays.add(id);
}
async function createWithEntry(name:string,userId:string,data:any){
  const ref=doc(collection(db,name));
  await withDailyEntry(userId,batch=>batch.set(ref,data),true);
  return ref;
}

export function subscribePlannerTasks(userId:string,cb:(items:any[])=>void,onError?:(error:Error)=>void){return onSnapshot(query(collection(db,TASKS),where('userId','==',userId)),s=>cb(s.docs.filter(d=>d.data().workspace!=='internship').map(d=>({id:d.id,...d.data()})).sort((a:any,b:any)=>(a.dueDate||'').localeCompare(b.dueDate||''))),e=>{console.error('KRAM task sync failed:',e);onError?.(e);});}
export async function createPlannerTask(userId:string,payload:any){return createWithEntry(TASKS,userId,{...payload,userId,createdAt:new Date().toISOString()});}
export async function updatePlannerTask(id:string,payload:any,earnEntry=false){return withDailyEntry(auth.currentUser?.uid,batch=>batch.update(doc(db,TASKS,id),{...payload,updatedAt:new Date().toISOString()}),earnEntry);}
export async function createRecurringPlannerOccurrence(originalId:string,userId:string,nextDate:string,payload:any){
  const originalRef=doc(db,TASKS,originalId);
  const occurrenceRef=doc(db,TASKS,`${originalId}_${nextDate}`);
  return runTransaction(db,async transaction=>{
    const originalSnap=await transaction.get(originalRef);
    if(!originalSnap.exists()||originalSnap.data().userId!==userId)throw new Error('Original recurring task no longer exists.');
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
export function subscribePlannerHabits(userId:string,cb:(items:any[])=>void,onError?:(error:Error)=>void){return onSnapshot(query(collection(db,HABITS),where('userId','==',userId)),s=>cb(s.docs.map(d=>({id:d.id,...d.data()}))),e=>{console.error(e);onError?.(e);});}
export async function createPlannerHabit(userId:string,name:string,settings:any={}){return createWithEntry(HABITS,userId,{userId,name,emoji:settings.emoji||'✦',goalType:settings.goalType==='quit'?'quit':'build',trackingType:settings.trackingType||'check',targetValue:settings.targetValue||0,unit:settings.unit||'',reminderTime:settings.reminderTime||null,reminderMinutesBefore:settings.reminderMinutesBefore??10,allowedSkipsPerWeek:Math.max(0,Math.min(7,Number(settings.allowedSkipsPerWeek??1))),startDate:settings.startDate||null,endDate:settings.endDate||null,createdAt:new Date().toISOString()});}
export async function updatePlannerHabit(id:string,payload:any,earnEntry=false){return withDailyEntry(auth.currentUser?.uid,batch=>batch.update(doc(db,HABITS,id),{...payload,updatedAt:new Date().toISOString()}),earnEntry);}
export async function deletePlannerHabit(id:string){return deleteDoc(doc(db,HABITS,id));}
export function subscribePlannerCheckins(userId:string,cb:(items:any[])=>void,onEntryDays?:(days:string[])=>void,onError?:(error:Error)=>void){return onSnapshot(query(collection(db,CHECKINS),where('userId','==',userId)),s=>{const entries=s.docs.filter(d=>d.data().habitId===DAILY_ENTRY_ID&&d.data().verifiedActivity===true);cb(s.docs.filter(d=>d.data().habitId!==DAILY_ENTRY_ID&&d.data().habitId!==FITNESS_ID).map(d=>({id:d.id,...d.data()})));onEntryDays?.(entries.map(d=>String(d.data().date)).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)));if(!s.metadata.fromCache)entries.filter(d=>!d.metadata.hasPendingWrites).forEach(d=>savedEntryDays.add(d.id));},e=>{console.error(e);onError?.(e);});}
export async function setPlannerHabitCheckin(userId:string,habitId:string,date:string,completed:boolean,value?:number,extra:Record<string,any>={},recordQuantity=false){const id=userId+'_'+habitId+'_'+date;return withDailyEntry(userId,batch=>batch.set(doc(db,CHECKINS,id),{userId,habitId,date,completed,...(value!==undefined?{value}:{}),...extra,updatedAt:new Date().toISOString()},{merge:true}),!extra.skipped&&(completed||(typeof value==='number'&&value>0&&recordQuantity)));}

export function subscribePlannerBlocks(userId:string,cb:(items:any[])=>void,onError?:(error:Error)=>void){return onSnapshot(query(collection(db,BLOCKS),where('userId','==',userId)),s=>cb(s.docs.map(d=>({id:d.id,...d.data()}))),e=>{console.error(e);onError?.(e);});}
export async function createPlannerBlock(userId:string,payload:any){return createWithEntry(BLOCKS,userId,{...payload,userId,createdAt:new Date().toISOString()});}
export async function updatePlannerBlock(id:string,payload:any,earnEntry=false){return withDailyEntry(auth.currentUser?.uid,batch=>batch.update(doc(db,BLOCKS,id),{...payload,updatedAt:new Date().toISOString()}),earnEntry);}
export async function deletePlannerBlock(id:string){return deleteDoc(doc(db,BLOCKS,id));}

export function subscribeInternshipTasks(userId:string,cb:(items:any[])=>void,onError?:(error:Error)=>void){return onSnapshot(query(collection(db,TASKS),where('userId','==',userId)),s=>cb(s.docs.filter(d=>d.data().workspace==='internship').map(d=>({id:d.id,...d.data()}))),e=>{console.error('KRAM internship sync failed:',e);onError?.(e);});}
export async function createInternshipTask(userId:string,payload:any){return createWithEntry(TASKS,userId,{...payload,workspace:'internship',userId,createdAt:new Date().toISOString()});}
export async function updateInternshipTask(id:string,payload:any,earnEntry=false){return withDailyEntry(auth.currentUser?.uid,batch=>batch.update(doc(db,TASKS,id),{...payload,updatedAt:new Date().toISOString()}),earnEntry);}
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

export type SyncedFitness={start:string;done:Record<string,string[]>};
const fitnessRef=(uid:string)=>doc(db,CHECKINS,uid+'_'+FITNESS_ID);
export function subscribeFitness(uid:string,onValue:(value:SyncedFitness|null,fromCache:boolean)=>void,onError:()=>void){
 return onSnapshot(query(collection(db,CHECKINS),where('userId','==',uid),where('habitId','==',FITNESS_ID)),{includeMetadataChanges:true},snap=>{
  const data=snap.docs.find(d=>d.id===fitnessRef(uid).id)?.data();onValue(data&&typeof data.start==='string'?{start:data.start,done:data.done||{}}:null,snap.metadata.fromCache);
 },onError);
}
export async function initializeFitness(uid:string,local:SyncedFitness){
 if(auth.currentUser?.uid!==uid)throw new Error('Account changed');
 const ref=fitnessRef(uid);
 const existing=await getDocsFromServer(query(collection(db,CHECKINS),where('userId','==',uid),where('habitId','==',FITNESS_ID)));
 if(existing.docs.some(d=>d.id===ref.id))return;
 const batch=writeBatch(db);batch.set(ref,{userId:uid,habitId:FITNESS_ID,date:entryDate(),recordType:'fitness',completed:false,start:local.start,done:local.done},{merge:true});await batch.commit();
}
export async function updateFitness(uid:string,change:{start:string}|{day:string;exercise:string;complete:boolean}){
 if(auth.currentUser?.uid!==uid)throw new Error('Account changed');
 const ref=fitnessRef(uid);
 await runTransaction(db,async tx=>{const snap=await tx.get(ref);if(!snap.exists())throw new Error('Fitness sync not initialized');
  const data=snap.data();
  if('start' in change){tx.update(ref,{start:change.start});return;}
  const done:Record<string,string[]>={...(data.done||{})},set=new Set(done[change.day]||[]);
  if(change.complete)set.add(change.exercise);else set.delete(change.exercise);
  done[change.day]=[...set];tx.update(ref,{done});
 });
}
/** Restore missing records only, preserving IDs and never overwriting current records. */
export async function restorePlannerBackup(uid:string,input:unknown){
 if(auth.currentUser?.uid!==uid)throw new Error('Account changed');
 const data=input as any;
 if(data?.format!=='kram-planner-backup'||data.version!==1||!data.collections||typeof data.collections!=='object')throw new Error('Not a supported KRAM backup.');
 const names=[TASKS,HABITS,CHECKINS,BLOCKS];
 const records:{name:string;id:string;value:Record<string,any>}[]=[];
 const seen=new Set<string>();
 for(const name of names){
  const items=data.collections[name];if(!Array.isArray(items))throw new Error('Backup is missing a collection.');
  for(const item of items){
   if(!item||typeof item!=='object'||item.userId!==uid||typeof item.id!=='string'||!item.id||item.id.includes('/')||item.id==='.'||item.id==='..')throw new Error('Backup contains invalid records or belongs to another account.');
   if(name===TASKS&&(typeof item.title!=='string'||!item.title.trim()||item.title.length>120))throw new Error('Backup contains an invalid task.');
   if(name===HABITS&&(typeof item.name!=='string'||!item.name.trim()))throw new Error('Backup contains an invalid habit.');
   if(name===BLOCKS&&(typeof item.title!=='string'||typeof item.startTime!=='string'||typeof item.endTime!=='string'))throw new Error('Backup contains an invalid commitment.');
   if(name===CHECKINS&&(typeof item.habitId!=='string'||typeof item.date!=='string'))throw new Error('Backup contains an invalid check-in.');
   const key=name+'/'+item.id;if(seen.has(key))throw new Error('Backup contains duplicate records.');seen.add(key);
   const {id,...value}=item;records.push({name,id,value});
  }
 }
 if(records.length>400)throw new Error('This backup exceeds the 400-record safe restore limit.');
 // Query only records owned by this account; the existing rules do not permit
 // direct reads of nonexistent documents. A restore must be done with other devices idle.
 const snapshots=await Promise.all(names.map(name=>getDocsFromServer(query(collection(db,name),where('userId','==',uid)))));
 if(auth.currentUser?.uid!==uid)throw new Error('Account changed');
 const existing=new Set(snapshots.flatMap((snap,i)=>snap.docs.map(d=>names[i]+'/'+d.id)));
 const missing=records.filter(r=>!existing.has(r.name+'/'+r.id));
 const batch=writeBatch(db);for(const r of missing)batch.set(doc(db,r.name,r.id),r.value);if(missing.length)await batch.commit();
 return {restored:missing.length,skipped:records.length-missing.length};
}
