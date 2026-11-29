// Shared date and interval rules used by the UI and automated regression tests.
type DatedHabit={createdAt:string;startDate?:string|null;endDate?:string|null;archivePeriods?:{from:string;to?:string|null}[]};
export const localDateKey=(d:Date)=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
export const habitAddedDate=(h:DatedHabit)=>{const added=new Date(h.createdAt);return h.createdAt&&Number.isFinite(added.getTime())?localDateKey(added):'';};
export const habitStarts=(h:DatedHabit)=>h.startDate||habitAddedDate(h);
export const habitArchived=(h:DatedHabit)=>!!h.archivePeriods?.some(p=>!p.to);
export const habitActiveOn=(h:DatedHabit,date:string)=>(!habitStarts(h)||date>=habitStarts(h))&&(!h.endDate||date<=h.endDate)&&!(h.archivePeriods||[]).some(p=>date>=p.from&&(!p.to||date<p.to));
export const timeIntervalsOverlap=(start:number,end:number,otherStart:number,otherEnd:number)=>start<end&&otherStart<otherEnd&&start<otherEnd&&end>otherStart;

export type RepeatRule='none'|'daily'|'weekdays'|'weekly'|'weekends'|'custom';
export function nextRepeatDate(value:string,repeat:RepeatRule,days:number[]=[]):string{
  const d=new Date(value+'T12:00:00');
  if(!Number.isFinite(d.getTime()))throw new Error('Invalid recurrence date');
  if(repeat==='none')return value;
  if(repeat==='daily')d.setDate(d.getDate()+1);
  else if(repeat==='weekly')d.setDate(d.getDate()+7);
  else{
    const valid=repeat==='weekdays'?[1,2,3,4,5]:repeat==='weekends'?[0,6]:days.filter(x=>Number.isInteger(x)&&x>=0&&x<=6);
    if(!valid.length)throw new Error('Choose at least one recurrence day');
    do{d.setDate(d.getDate()+1);}while(!valid.includes(d.getDay()));
  }
  return localDateKey(d);
}


// A quit-habit check-in is one daily outcome. Selecting it again clears it.
export function nextQuitCheckin(previous:{completed?:boolean;slipped?:boolean}|undefined,kind:'clean'|'slip'){
  const same=kind==='clean'?!!previous?.completed:!!previous?.slipped;
  return {completed:kind==='clean'&&!same,slipped:kind==='slip'&&!same,skipped:false};
}

// Limited, predictable natural-language syntax: title + time + optional duration.
export function parseQuickTask(raw:string){
 const text=raw.trim();
 const match=text.match(/^(.*?)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)(?:\s+(\d+)\s*(h|hr|hrs|m|min|mins))?$/i);
 if(!match)return {title:text,time:'',duration:0};
 const hour=Number(match[2]),minute=Number(match[3]||0);
 const duration=match[5]?Number(match[5])*(match[6].toLowerCase().startsWith('h')?60:1):30;
 if(!match[1].trim()||hour<1||hour>12||minute>59||duration<1||duration>1440)return {title:text,time:'',duration:0};
 const h=hour%12+(match[4].toLowerCase()==='pm'?12:0);
 return {title:match[1].trim(),time:String(h).padStart(2,'0')+':'+String(minute).padStart(2,'0'),duration};
}

// A weekly commitment can omit one date without deleting the series.
export type DatedCommitment={repeat:'weekly'|'once';days:number[];date?:string;excludedDates?:string[]};
export function commitmentOccursOn(block:DatedCommitment,date:string){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||block.excludedDates?.includes(date))return false;
 return block.repeat==='weekly'?block.days.includes(new Date(date+'T12:00:00').getDay()):block.date===date;
}
// Compare both date and time; old completed tasks never block new commitments.
export function commitmentConflictsWithTask(block:DatedCommitment & {startTime:string;endTime:string},task:{completed:boolean;listKind?:string;scheduledDate?:string;dueDate:string;dueTime?:string;durationMinutes?:number},fromDate:string){
 if(task.completed||task.listKind==='someday'||!task.dueTime)return false;
 const date=task.scheduledDate||task.dueDate;
 if(!date||(block.repeat==='weekly'&&date<fromDate)||!commitmentOccursOn(block,date))return false;
 const mins=(time:string)=>{const [h,m]=time.split(':').map(Number);return h*60+m;};
 const start=mins(task.dueTime);
 return timeIntervalsOverlap(mins(block.startTime),mins(block.endTime),start,start+(task.durationMinutes||60));
}
