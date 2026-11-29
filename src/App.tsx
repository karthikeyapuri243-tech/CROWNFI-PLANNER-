import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement, type CSSProperties, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { Capacitor } from '@capacitor/core';
import { createPortal } from 'react-dom';
import { App as CapacitorApp } from '@capacitor/app';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { LocalNotifications } from '@capacitor/local-notifications';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { auth } from './lib/firebase';
import Auth from './components/Auth';
import { habitAddedDate, habitStarts, habitArchived, habitActiveOn, timeIntervalsOverlap, commitmentOccursOn, commitmentConflictsWithTask, nextRepeatDate, nextQuitCheckin, parseQuickTask, type RepeatRule } from './lib/plannerLogic';
import { createPlannerTask, createRecurringPlannerOccurrence, updatePlannerTask, deletePlannerTask, deletePlannerTaskSeries, deletePlannerTaskWithUndo, restoreDeletedPlannerTask, type DeletedPlannerTask, type DeletedPlannerRoutine, deletePlannerRoutineWithUndo, restoreDeletedPlannerRoutine, subscribePlannerTasks, subscribeInternshipTasks, createInternshipTask, updateInternshipTask, createPlannerBlock, updatePlannerBlock, subscribePlannerBlocks, createPlannerHabit, updatePlannerHabit, subscribePlannerHabits, setPlannerHabitCheckin, subscribePlannerCheckins, exportPlannerData, copyPlannerTasks, pinPlannerTasks, subscribeAccountExtras, saveFitnessDay, saveAccountPreferences, migrateFitnessHistory, previewPlannerRestore, restoreMissingPlannerData } from './lib/plannerDb';
import { Dumbbell, Bell, CalendarDays, CalendarRange, Check, CheckCircle2, ChevronLeft, ChevronRight, Circle, Clock3, Flame, LayoutDashboard, ListTodo, Lightbulb, SlidersHorizontal, Info, Menu, Moon, Plus, Search, Sun, Target, Trash2, TrendingUp, X, Settings, BellRing, Palette, Smartphone, ShieldCheck, BriefcaseBusiness, SkipForward, Undo2, Trophy, Pencil, Archive, ArchiveRestore, Copy, MoreHorizontal } from 'lucide-react';
// Load celebration effects only when needed, not during startup.
const celebrate = (options: import('canvas-confetti').Options) => {if(document.documentElement.classList.contains('kram-reduced-motion')||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;void import('canvas-confetti').then(({default:confetti})=>confetti({...options,particleCount:Math.min(options.particleCount||35,32),ticks:120,disableForReducedMotion:true})).catch(()=>{});};
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

// Release notes belong to this revision only. Replace this list (never append old releases)
// whenever KRAM_UPDATE_REVISION changes.
const KRAM_UPDATE_REVISION = '2026-11-29.25';
type Appearance={theme:'light'|'dark'|'system';accent:'default'|'violet'|'blue'|'amber'|'rose'|'teal';size:'small'|'standard'|'large';font:'system'|'rounded'|'readable';contrast:boolean;motion:boolean};
const appearanceDefaults:Appearance={theme:'light',accent:'default',size:'standard',font:'system',contrast:false,motion:false};
const readAppearance=():Appearance=>{try{const a=JSON.parse(localStorage.getItem('KRAM-appearance')||'null');if(!a)return {...appearanceDefaults,theme:localStorage.getItem('KRAM-theme')==='dark'?'dark':'light'};return {theme:['light','dark','system'].includes(a.theme)?a.theme:'light',accent:['default','violet','blue','amber','rose','teal'].includes(a.accent)?a.accent:'default',size:['small','standard','large'].includes(a.size)?a.size:'standard',font:['system','rounded','readable'].includes(a.font)?a.font:'system',contrast:a.contrast===true,motion:a.motion===true};}catch{return {...appearanceDefaults};}};
const appearanceAccents=[{id:'default',name:'Charcoal',swatch:'#333136'},{id:'violet',name:'Violet',swatch:'#66518e'},{id:'blue',name:'Blue',swatch:'#315f99'},{id:'amber',name:'Amber',swatch:'#8a542e'},{id:'rose',name:'Rose',swatch:'#9a4768'},{id:'teal',name:'Teal',swatch:'#346e67'}] as const;
const KRAM_UPDATE_NOTES = [
  'Quick Personal / Internship switch in the header.',
  'Clear Today section headings and aligned planner and habit controls.',
  'Scrollable unscheduled-task sheet with a visible close button.',
  'Overdue scheduled tasks remain visible in the timeline.'
];
type ListKind = 'todo'|'someday';
type TaskColour='default'|'violet'|'blue'|'amber'|'rose'|'teal';
type Subtask={id:string;title:string;done:boolean};
const taskColours=appearanceAccents;
const validTaskColour=(value:unknown):TaskColour=>taskColours.some(c=>c.id===value)?value as TaskColour:'default';
type Task = { colour?:TaskColour; category?:string; pinned?:boolean; subtasks?:Subtask[]; listKind?:ListKind; id:string; userId:string; title:string; notes?:string; dueDate:string; scheduledDate?:string; dueTime?:string; durationMinutes?:number; reminderMinutesBefore?:number; priority:'High'|'Medium'|'Low'; repeat?:RepeatRule; repeatDays?:number[]; lastGeneratedDate?:string; completed:boolean; createdAt:string; completedAt?:string|null; updatedAt?:string };
type Habit = { id:string; userId:string; name:string; emoji:string; goalType?:'build'|'quit'; trackingType?:'check'|'measurable'; targetValue?:number; unit?:string; reminderTime?:string; reminderMinutesBefore?:number; allowedSkipsPerWeek?:number; startDate?:string|null; endDate?:string|null; archivePeriods?:{from:string;to?:string|null}[]; createdAt:string };
// Duration targets are legacy data; display them as simple daily check-ins without rewriting history.
const quantityHabitUnits=['litres','pages','steps','sessions','reps'];
const isQuantityHabit=(h:Habit)=>h.goalType!=='quit'&&h.trackingType==='measurable'&&quantityHabitUnits.includes(h.unit||'');
type ScheduleBlock = { id:string; userId:string; title:string; startTime:string; endTime:string; repeat:'weekly'|'once'; days:number[]; date?:string; excludedDates?:string[]; createdAt:string };
type Checkin = { id:string; userId:string; habitId:string; date:string; completed:boolean; skipped?:boolean; slipped?:boolean; value?:number; timerStartedAt?:string; elapsedSeconds?:number };
type Tab = 'more'|'fitness'|'today'|'schedule'|'tasks'|'upcoming'|'habits'|'progress'|'internship'|'internship-todo'|'internship-deadlines'|'settings';

const dateKey = (d:Date) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const todayKey = () => dateKey(new Date());
const canLogHabit=(h:Habit,date:string)=>habitActiveOn(h,date)&&date<=todayKey();
const entryDayBefore=(day:string)=>{const d=new Date(day+'T12:00:00');d.setDate(d.getDate()-1);return dateKey(d);};
// Calculate from the same dated personal tasks as the dashboard, never from activity markers.
// A past day only qualifies if every task has evidence of completion by that date.
function completedTaskDays(tasks:Task[],today:string){
  const grouped=new Map<string,Task[]>();
  for(const task of tasks){
    const day=task.scheduledDate||task.dueDate;
    if(task.listKind==='someday'||!day||!/^\d{4}-\d{2}-\d{2}$/.test(day)||day>today)continue;
    const group=grouped.get(day)||[];group.push(task);grouped.set(day,group);
  }
  return [...grouped.entries()].filter(([day,items])=>items.length>0&&items.every(task=>{
    if(!task.completed)return false;
    if(day===today)return true;
    const evidence=task.completedAt||task.updatedAt;
    if(!evidence)return false;
    const completedDate=new Date(evidence);
    return Number.isFinite(completedDate.getTime())&&dateKey(completedDate)<=day;
  })).map(([day])=>day);
}
function summarizeEntryStreak(days:string[],today:string){
  const valid=[...new Set(days.filter(d=>d<=today))].sort();
  const logged=new Set(valid);
  let current=0, cursor=today;
  while(logged.has(cursor)){current++;cursor=entryDayBefore(cursor);}
  let best=0,run=0,previous='';
  for(const d of valid){run=previous===entryDayBefore(d)?run+1:1;best=Math.max(best,run);previous=d;}
  const recent=Array.from({length:7},(_,i)=>{const d=new Date(today+'T12:00:00');d.setDate(d.getDate()-6+i);const key=dateKey(d);return {key,label:d.toLocaleDateString('en-IN',{weekday:'short'}),logged:logged.has(key)};});
  return {current,best,loggedToday:logged.has(today),recent};
}
const mondayWeekStart = (value:string) => { const d=new Date(value+'T12:00:00'); d.setDate(d.getDate()-((d.getDay()+6)%7)); return dateKey(d); };
const habitStreak = (habitId:string,records:Checkin[],referenceDate:string) => { let cursor=new Date(referenceDate+'T12:00:00'); if(records.some(c=>c.habitId===habitId&&c.date===referenceDate&&c.slipped))return 0; if(!records.some(c=>c.habitId===habitId&&c.date===referenceDate&&(c.completed||c.skipped)))cursor.setDate(cursor.getDate()-1); let count=0; for(let i=0;i<3650;i++){const key=dateKey(cursor);if(!records.some(c=>c.habitId===habitId&&c.date===key&&(c.completed||c.skipped)))break;count++;cursor.setDate(cursor.getDate()-1);}return count; };
const prettyDate = (value:string, options:Intl.DateTimeFormatOptions = {weekday:'long',month:'long',day:'numeric'}) => new Date(value+'T12:00:00').toLocaleDateString('en-IN', options);
const gitaWisdom = [
  { verse:'कर्मण्येवाधिकारस्ते मा फलेषु कदाचन।', transliteration:'Karmanye vadhikaraste ma phaleshu kadachana.', meaning:'You have the right to work, but never to the fruits of your actions.', reference:'Bhagavad Gita 2.47' },
  { verse:'योगस्थः कुरु कर्माणि सङ्गं त्यक्त्वा धनञ्जय।', transliteration:'Yogasthah kuru karmani sangam tyaktva dhananjaya.', meaning:'Stay balanced and do your duty without attachment.', reference:'Bhagavad Gita 2.48' },
  { verse:'उद्धरेदात्मनात्मानं नात्मानमवसादयेत्।', transliteration:'Uddhared atmanatmanam natmanam avasadayet.', meaning:'Lift yourself through your own efforts; do not let yourself fall.', reference:'Bhagavad Gita 6.5' },
  { verse:'समत्वं योग उच्यते।', transliteration:'Samatvam yoga uchyate.', meaning:'Equanimity and balance are called yoga.', reference:'Bhagavad Gita 2.48' },
  { verse:'श्रद्धावाँल्लभते ज्ञानम्।', transliteration:'Shraddhavan labhate jnanam.', meaning:'A sincere and dedicated person gains wisdom.', reference:'Bhagavad Gita 4.39' },
  { verse:'योगः कर्मसु कौशलम्।', transliteration:'Yogah karmasu kaushalam.', meaning:'Yoga is excellence and skill in action.', reference:'Bhagavad Gita 2.50' },
  { verse:'न हि ज्ञानेन सदृशं पवित्रमिह विद्यते।', transliteration:'Na hi jnanena sadrisham pavitram iha vidyate.', meaning:'Nothing in this world is as purifying as true knowledge.', reference:'Bhagavad Gita 4.38' }
];
const getTimeGreeting = (date:Date) => { const hour=date.getHours(); return hour>=5&&hour<12?'Good morning':hour>=12&&hour<17?'Good afternoon':'Good evening'; };
type PersonalPreferences={name:string;greeting:boolean;encouragement:boolean;shloka:boolean};
const defaultPersonalPreferences:PersonalPreferences={name:'',greeting:true,encouragement:true,shloka:true};
function readPersonalPreferences(uid:string):PersonalPreferences{
  try{const p=JSON.parse(localStorage.getItem('KRAM-personalization-'+uid)||'{}');return {name:typeof p.name==='string'?p.name.trim().slice(0,32):'',greeting:p.greeting!==false,encouragement:p.encouragement!==false,shloka:p.shloka!==false};}catch{return {...defaultPersonalPreferences};}
}
const smallDailyMessages=['A little progress goes a long way.','Make room for what matters.','One thing at a time.','Small steps, steady progress.','Make today your own.','Focus on what you can do.','Consistency over perfection.'];
const dailyGitaWisdom = (date:Date) => gitaWisdom[Math.floor(new Date(date.getFullYear(),date.getMonth(),date.getDate()).getTime()/86400000)%gitaWisdom.length];
const timeToMinutes = (value:string) => { const [h,m]=value.split(':').map(Number); return h*60+m; };
const minutesToTime = (value:number) => `${String(Math.floor(value/60)).padStart(2,'0')}:${String(value%60).padStart(2,'0')}`;
const displayTime = (value:string) => new Date(`2000-01-01T${value}:00`).toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit'});
const priorityRank = (value:Task['priority']) => value==='High'?0:value==='Medium'?1:2;
const playReminderAlert = (sound:boolean,vibration:boolean) => {
  if (vibration) {
    if (Capacitor.isNativePlatform()) void Haptics.vibrate({duration:360}).catch(error=>console.warn('KRAM native reminder haptic unavailable',error));
    else if (typeof navigator!=='undefined' && typeof navigator.vibrate==='function') navigator.vibrate([180,90,180]);
  }
  if (!sound) return;
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();
    [0,0.22].forEach(offset => {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = offset ? 880 : 660;
      gain.gain.setValueAtTime(0.0001,ctx.currentTime+offset);
      gain.gain.exponentialRampToValueAtTime(0.12,ctx.currentTime+offset+0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001,ctx.currentTime+offset+0.16);
      oscillator.connect(gain);
      gain.connect(ctx.destination);
      oscillator.start(ctx.currentTime+offset);
      oscillator.stop(ctx.currentTime+offset+0.18);
    });
    window.setTimeout(()=>void ctx.close(),700);
  } catch(error) {
    console.warn('KRAM alert sound unavailable',error);
  }
};
const triggerKramHaptic = (enabled:boolean,kind:'light'|'success'|'warning'='light') => {
  if(!enabled)return;
  if(Capacitor.isNativePlatform()){
    const action=kind==='light'
      ? Haptics.impact({style:ImpactStyle.Light})
      : Haptics.notification({type:kind==='success'?NotificationType.Success:NotificationType.Warning});
    void action.catch(error=>console.warn('KRAM native haptic unavailable',error));
    return;
  }
  if(typeof navigator!=='undefined'&&typeof navigator.vibrate==='function'){
    const pattern=kind==='success'?[18,35,24]:kind==='warning'?[35,35,35]:12;
    navigator.vibrate(pattern);
  }
};
const notificationId = (value:string) => { let hash=0; for(let i=0;i<value.length;i++) hash=((hash<<5)-hash+value.charCodeAt(i))|0; return Math.abs(hash)||1; };
const reminderDate = (date:string,time:string,minutesBefore:number) => { const value=new Date(date+'T'+time+':00'); value.setMinutes(value.getMinutes()-minutesBefore); return value; };
const isTaskOverdue = (task:Task, referenceDate=todayKey(), now=new Date()) => {
  if(task.completed||task.listKind==='someday')return false;
  if(task.dueDate&&task.dueDate<referenceDate)return true;
  const planned=task.scheduledDate||task.dueDate;
  if(task.dueTime&&planned&&planned<referenceDate)return true;
  if(planned!==referenceDate||!task.dueTime||referenceDate!==todayKey())return false;
  return timeToMinutes(task.dueTime)+(task.durationMinutes||60)<=now.getHours()*60+now.getMinutes();
};

const hashBlockPassword = async (sequence:number[]) => { const bytes=new TextEncoder().encode(sequence.join('-')); const digest=await crypto.subtle.digest('SHA-256',bytes); return Array.from(new Uint8Array(digest)).map(value=>value.toString(16).padStart(2,'0')).join(''); };
const compareAppVersions = (left:string,right:string) => {
  const a=left.replace(/^v/i,'').split('.').map(part=>Number.parseInt(part,10)||0);
  const b=right.replace(/^v/i,'').split('.').map(part=>Number.parseInt(part,10)||0);
  for(let i=0;i<Math.max(a.length,b.length);i++){const difference=(a[i]||0)-(b[i]||0);if(difference!==0)return difference;}
  return 0;
};
const KRAM_RELEASE_PAGE = 'https://github.com/karthikeyapuri243-tech/CROWNFI-PLANNER-/releases';
const getLatestKramRelease = async () => {
  const response=await fetch('https://api.github.com/repos/karthikeyapuri243-tech/CROWNFI-PLANNER-/releases/latest',{headers:{Accept:'application/vnd.github+json'},cache:'no-store'});
  if(!response.ok)throw new Error('GitHub release check failed ('+response.status+').');
  const release=await response.json();
  const version=String(release.tag_name||'').replace(/^v/i,'');
  if(!/^\d+\.\d+\.\d+$/.test(version))throw new Error('The latest KRAM release has an invalid version.');
  const apk=Array.isArray(release.assets)?release.assets.find((asset:any)=>asset.name==='KRAM-'+version+'.apk'):null;
  if(!apk?.browser_download_url||release.draft||release.prerelease)throw new Error('The latest KRAM release does not contain a stable APK file.');
  const installed=await CapacitorApp.getInfo();
  return {version,installed:installed.version,available:compareAppVersions(version,installed.version)>0};
};


type FitnessExercise={name:string;photo:string;dose:string;muscles:string;steps:string[];avoid:string};
const fitnessA:FitnessExercise[]=[
{name:'Leg press',photo:'Leg_Press',dose:'3 × 12 reps',muscles:'Thighs and glutes',steps:['Sit with your back supported and feet shoulder-width on the platform.','Bend your knees slowly to a comfortable depth, then push through your feet.'],avoid:'Do not lock your knees or let your lower back lift.'},
{name:'Dumbbell chest press',photo:'Dumbbell_Bench_Press',dose:'3 × 12 reps',muscles:'Chest and triceps',steps:['Lie on a flat bench with feet planted and dumbbells beside your chest.','Press up smoothly, then lower with control.'],avoid:'Keep wrists stacked above elbows; do not bounce or flare elbows straight out.'},
{name:'Lat pulldown',photo:'Wide-Grip_Lat_Pulldown',dose:'3 × 12 reps',muscles:'Back',steps:['Adjust the thigh pad and grip the bar slightly wider than shoulders.','Pull the bar toward your upper chest, then slowly return overhead.'],avoid:'Do not pull behind your neck or swing your torso.'},
{name:'Dumbbell shoulder press',photo:'Dumbbell_Shoulder_Press',dose:'2 × 12 reps',muscles:'Shoulders and triceps',steps:['Sit upright with dumbbells at shoulder height.','Press overhead comfortably and lower slowly.'],avoid:'Do not arch your lower back or force painful range.'},
{name:'Dumbbell bicep curl',photo:'Dumbbell_Bicep_Curl',dose:'2 × 12 reps',muscles:'Biceps',steps:['Stand tall with arms by your sides.','Bend your elbows to lift the weights, then lower slowly.'],avoid:'Keep elbows close and avoid swinging.'},
{name:'Plank',photo:'Plank',dose:'3 × 20–30 sec',muscles:'Core',steps:['Place elbows under shoulders, with legs extended.','Brace your stomach and maintain a straight line from shoulders to heels while breathing.'],avoid:'Stop before your hips sag or your lower back hurts.'}
];
const fitnessB:FitnessExercise[]=[
{name:'Goblet squat',photo:'Goblet_Squat',dose:'3 × 12 reps',muscles:'Thighs and glutes',steps:['Hold a light dumbbell close to your chest.','Sit down between your hips as far as comfortable, then stand tall.'],avoid:'Keep heels grounded and knees tracking in the direction of toes.'},
{name:'Incline dumbbell press',photo:'Incline_Dumbbell_Press',dose:'3 × 12 reps',muscles:'Upper chest and triceps',steps:['Set a bench to a comfortable low incline and plant your feet.','Press dumbbells up from chest level and lower them slowly.'],avoid:'Avoid bouncing and excessive back arch.'},
{name:'Seated cable row',photo:'Seated_Cable_Rows',dose:'3 × 12 reps',muscles:'Back',steps:['Sit tall with knees slightly bent and arms extended.','Pull the handle toward your lower ribs, then return slowly.'],avoid:'Do not jerk your torso or round your back.'},
{name:'Seated leg curl',photo:'Seated_Leg_Curl',dose:'3 × 12 reps',muscles:'Hamstrings',steps:['Align your knee joint with the machine pivot and adjust the pads.','Bend your knees against the resistance, then return slowly.'],avoid:'Avoid lifting your hips or slamming the weight stack.'},
{name:'Dumbbell lateral raise',photo:'Side_Lateral_Raise',dose:'2 × 12 reps',muscles:'Side shoulders',steps:['Hold light dumbbells at your sides with elbows slightly bent.','Raise arms outward to about shoulder height, then lower.'],avoid:'Do not swing or shrug your shoulders.'},
{name:'Triceps pushdown',photo:'Triceps_Pushdown_-_Rope_Attachment',dose:'2 × 12 reps',muscles:'Triceps',steps:['Stand facing the cable with elbows close to your sides.','Straighten your elbows to push the rope down, then return slowly.'],avoid:'Keep upper arms still and avoid leaning into the weight.'}
];
const fitnessCardio:FitnessExercise[]=[
{name:'Treadmill walking',photo:'Walking_Treadmill',dose:'20 min',muscles:'Cardiovascular fitness',steps:['Start at an easy pace for five minutes.','Increase to a brisk pace where you can still speak comfortably.'],avoid:'Use the safety clip and avoid running before you are ready.'},
{name:'Stationary cycling',photo:'Bicycling_Stationary',dose:'10 min',muscles:'Cardiovascular fitness',steps:['Adjust seat height so your knee stays slightly bent at the bottom of the pedal stroke.','Pedal steadily at a moderate resistance, then cool down.'],avoid:'Do not use resistance that causes knee pain.'}
];
const fitnessPhotoBase='https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/';
function FitnessPhoto({exercise,index}:{exercise:FitnessExercise;index:number}){
 const [failed,setFailed]=useState(false);
 return <figure style={{margin:0,minWidth:0}}>{failed?<div role="img" aria-label="Exercise photo unavailable" style={{aspectRatio:'4/3',display:'grid',placeItems:'center',background:'var(--surface2)',borderRadius:12,textAlign:'center',padding:12,color:'var(--muted)'}}>Photo unavailable. Check connection.</div>:<img loading="lazy" decoding="async" src={fitnessPhotoBase+exercise.photo+'/'+index+'.jpg'} alt={exercise.name+' demonstration, position '+(index+1)} onError={()=>setFailed(true)} style={{display:'block',width:'100%',aspectRatio:'4/3',objectFit:'contain',background:'#f1f1f1',borderRadius:12}}/>}<figcaption style={{color:'var(--muted)',fontSize:11,textAlign:'center',marginTop:6}}>Position {index+1}</figcaption></figure>;
}
type FitnessLog={start:string;done:Record<string,string[]>};
const fitnessDayNumber=(value:string)=>{const [y,m,d]=value.split('-').map(Number);return Date.UTC(y,m-1,d)/86400000;};
const fitnessWeekNumber=(start:string,date:string)=>Math.max(0,Math.floor((fitnessDayNumber(mondayWeekStart(date))-fitnessDayNumber(mondayWeekStart(start)))/7));
function readFitnessLog(key:string,today:string):FitnessLog{
 try{const raw=JSON.parse(localStorage.getItem(key)||'{}');const valid=typeof raw.start==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(raw.start)&&Number.isFinite(fitnessDayNumber(raw.start));const done:Record<string,string[]>={};if(raw.done&&typeof raw.done==='object'){for(const [date,ids] of Object.entries(raw.done)){if(/^\d{4}-\d{2}-\d{2}$/.test(date)&&Array.isArray(ids))done[date]=ids.filter((id):id is string=>typeof id==='string');}}return {start:valid?raw.start:today,done};}catch{return {start:today,done:{}};}
}
function FitnessGuide({uid,today,gymTime,onGymTime,records,ready,onBack}:{uid:string;today:string;gymTime:string;onGymTime:(value:string)=>void;records:Record<string,any>[];ready:boolean;onBack:()=>void}){
 const storageKey='KRAM-fitness-v1-'+uid;
 const [legacy]=useState<FitnessLog>(()=>readFitnessLog(storageKey,today));
 const [migrationBusy,setMigrationBusy]=useState(false);
 const [migrationDone,setMigrationDone]=useState(()=>{try{return localStorage.getItem(storageKey+'-cloud-imported')==='yes';}catch{return false;}});
 const [exerciseBusy,setExerciseBusy]=useState<string[]>([]);
 const [startDraft,setStartDraft]=useState('');
 const cloudPreferences=records.find(r=>r.recordType==='account-preferences')?.preferences||{};
 const cloudDays=Object.fromEntries(records.filter(r=>r.recordType==='fitness-day').map(r=>[String(r.date),Object.entries(r.exerciseDone||{}).filter(([,done])=>done===true).map(([name])=>name)]));
 const log:FitnessLog={start:typeof cloudPreferences.fitnessStart==='string'?cloudPreferences.fitnessStart:legacy.start,done:{...(!migrationDone?legacy.done:{}),...cloudDays}};

 const [chosenDate,setChosenDate]=useState<string|null>(null);
 const [expanded,setExpanded]=useState<string|null>(null);
 const [startOpen,setStartOpen]=useState(false);
 const [storageError,setStorageError]=useState('');
 const currentWeek=mondayWeekStart(today);
 const selected=chosenDate&&mondayWeekStart(chosenDate)===currentWeek?chosenDate:today;
 const week=fitnessWeekNumber(log.start,selected);
 const day=(new Date(selected+'T12:00:00').getDay()+6)%7;
 const dates=Array.from({length:7},(_,i)=>{const d=new Date(currentWeek+'T12:00:00');d.setDate(d.getDate()+i);return dateKey(d);});
 const canLog=selected>=log.start&&selected<=today;
 const completed=log.done[selected]||[];
 const importLegacy=async()=>{if(migrationBusy||migrationDone||!ready)return;setMigrationBusy(true);setStorageError('');try{await migrateFitnessHistory(uid,legacy);try{localStorage.setItem(storageKey+'-cloud-imported','yes');}catch{}setMigrationDone(true);}catch{setStorageError('Older workout history could not be synced. Try again while connected.');}finally{setMigrationBusy(false);}};
 useEffect(()=>{if(ready&&!migrationDone&&!migrationBusy&&Object.keys(legacy.done).length===0){try{if(!localStorage.getItem(storageKey)){setMigrationDone(true);localStorage.setItem(storageKey+'-cloud-imported','yes');}}catch{}}},[ready,migrationDone,migrationBusy,storageKey,legacy.done]);
 const toggleExercise=async(name:string)=>{if(!canLog||!ready||exerciseBusy.includes(name))return;setExerciseBusy(old=>[...old,name]);setStorageError('');try{if(!cloudPreferences.fitnessStart)await saveAccountPreferences(uid,{fitnessStart:log.start});await saveFitnessDay(uid,selected,name,!completed.includes(name));}catch{setStorageError('Could not save exercise progress. Try again.');}finally{setExerciseBusy(old=>old.filter(x=>x!==name));}};

 const days=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
 const strength=day===0||day===2||day===4;
 const isA=(day===2)===(week%2===1);
 const title=strength?'Full body '+(isA?'A':'B'):day===1||day===5?'Cardio':day===3?'Active recovery':'Rest & recovery';
 const exercises=strength?(isA?fitnessA:fitnessB):day===1||day===5?fitnessCardio:day===3?[{...fitnessCardio[0],dose:'20–30 min'}]:[];
 const completedCount=exercises.filter(exercise=>completed.includes(exercise.name)).length;
 const panel:CSSProperties={border:'1px solid var(--line)',background:'var(--surface)',borderRadius:18,padding:16,marginBottom:12};
 return <div style={{maxWidth:800,margin:'0 auto'}}>
 <div className="page-heading" style={{marginBottom:18}}><div><button type="button" className="today-section-link" onClick={onBack}><ChevronLeft size={17}/> Habits</button><h1>Workout</h1></div><label style={{display:'grid',gap:4,fontSize:13}}>Gym time<input aria-label="Gym time" type="time" value={gymTime} onChange={e=>{if(e.target.value)onGymTime(e.target.value);}} style={{minHeight:44,maxWidth:'100%'}}/></label></div>
 {!ready&&<p role="status">Connecting to your workout history…</p>}{!migrationDone&&Object.keys(legacy.done).length>0&&<button type="button" className="secondary-button" disabled={!ready||migrationBusy} onClick={()=>void importLegacy()}>{migrationBusy?'Syncing older history…':'Sync older workout history'}</button>}{storageError&&<p role="alert">{storageError}</p>}
 <section style={panel} aria-label="Weekly routine"><div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,flexWrap:'wrap'}}><div><strong>Week {week+1}</strong></div><button type="button" className="secondary-button" style={{height:34,padding:'0 12px'}} aria-label="Gym start date" title="Gym start date" aria-expanded={startOpen} onClick={()=>{setStartDraft(log.start);setStartOpen(v=>!v);}}><CalendarDays size={18}/></button></div>
 {startOpen&&<div style={{marginTop:12,background:'var(--surface2)',borderRadius:12,padding:12}}><label style={{display:'grid',gap:8,fontSize:12,fontWeight:600}}>Gym starting date<input type="date" value={startDraft||log.start} onChange={e=>setStartDraft(e.target.value)} style={{width:'100%',minWidth:0,padding:10,borderRadius:8,border:'1px solid var(--line)',background:'var(--surface)',color:'var(--text)'}}/></label><p style={{fontSize:11,color:'var(--muted)',margin:'8px 0 0'}}>The calendar week containing your start date is Week 1. Changing it adjusts the routine without deleting recorded exercises.</p><button type="button" className="primary-button" disabled={!ready||!startDraft} onClick={async()=>{try{await saveAccountPreferences(uid,{fitnessStart:startDraft});setStartOpen(false);setExpanded(null);}catch{setStorageError("Could not save the workout start date.");}}}>Save start date</button></div>}
 <div style={{display:'grid',gridTemplateColumns:'repeat(7,minmax(0,1fr))',gap:4,margin:'14px 0'}}>{days.map((d,i)=><button key={d} type="button" aria-label={prettyDate(dates[i],{weekday:'long',month:'short',day:'numeric'})} aria-pressed={selected===dates[i]} aria-current={today===dates[i]?'date':undefined} onClick={()=>{setChosenDate(dates[i]===today?null:dates[i]);setExpanded(null)}} style={{border:'1px solid var(--line)',borderRadius:10,padding:'8px 0',background:selected===dates[i]?'var(--green-soft)':'var(--surface)',color:selected===dates[i]?'var(--green)':'var(--muted)',fontSize:12,fontWeight:700}}>{d}<span style={{display:'block',fontSize:10,marginTop:4}}>{Number(dates[i].slice(-2))}</span>{today===dates[i]&&<span aria-hidden="true" style={{display:'block',width:4,height:4,margin:'4px auto 0',borderRadius:4,background:'var(--green)'}}/>}</button>)}</div>
 <div style={{display:'flex',alignItems:'center',gap:12,padding:'12px 0 0',borderTop:'1px solid var(--line)'}}><Dumbbell size={24} style={{color:'var(--green)'}}/><div style={{flex:1}}><div style={{fontSize:11,color:'var(--muted)',marginBottom:4}}>{selected===today?"Today's workout":prettyDate(selected)}</div><strong style={{fontSize:17}}>{title}</strong><div style={{fontSize:12,color:'var(--muted)',marginTop:4}}>{strength?'45–60 min · warm up 5 min':day===3?'30 min · comfortable pace':day===6?'Optional easy walk':'30–40 min · moderate effort'}</div></div>{selected!==today&&<button className="secondary-button" type="button" onClick={()=>{setChosenDate(null);setExpanded(null)}}>Today</button>}</div></section>
 {exercises.length>0&&<section style={panel} aria-label="Exercise completion"><div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8}}><strong>{completedCount} / {exercises.length} completed</strong><span style={{color:'var(--green)',fontWeight:700}}>{Math.round(completedCount/exercises.length*100)}%</span></div><div className="progress-track" style={{marginTop:10}}><span style={{width:completedCount/exercises.length*100+'%'}}/></div>{completedCount===exercises.length&&<p role="status" style={{margin:'9px 0 0',fontSize:12,color:'var(--green)'}}>Workout complete.</p>}{!canLog&&<p style={{fontSize:12,color:'var(--muted)',margin:'8px 0 0'}}>Preview only. You can log exercises on or after your start date, up to today.</p>}{storageError&&<p role="alert">{storageError}</p>}</section>}
 {strength&&<section style={{...panel,background:'var(--green-soft)',color:'var(--text)'}}><details><summary><Info size={16}/> Workout safety</summary><p style={{fontSize:13,margin:'7px 0 0',lineHeight:1.55}}>Start with 2 sets per exercise and rest 60–120 seconds. Use a weight you can control with 2–3 reps left in reserve. Ask gym staff to show you each machine setup before your first set.</p></details></section>}
 {exercises.map((exercise,i)=><section key={exercise.name} style={panel}><div style={{display:'flex',alignItems:'center',gap:12}}><button type="button" disabled={!canLog||!ready||exerciseBusy.includes(exercise.name)} aria-label={(completed.includes(exercise.name)?'Mark incomplete: ':'Mark complete: ')+exercise.name} aria-pressed={completed.includes(exercise.name)} onClick={()=>toggleExercise(exercise.name)} style={{width:40,height:40,flexShrink:0,display:'grid',placeItems:'center',border:'1px solid var(--line)',borderRadius:12,background:completed.includes(exercise.name)?'var(--green-soft)':'var(--surface)',color:'var(--green)',opacity:canLog?1:.5}}>{completed.includes(exercise.name)?<Check size={21}/>:<Circle size={20}/>}</button><button type="button" aria-expanded={expanded===exercise.name} onClick={()=>setExpanded(old=>old===exercise.name?null:exercise.name)} style={{display:'flex',alignItems:'center',flex:1,minWidth:0,gap:8,background:'none',border:0,textAlign:'left',padding:0}}><span style={{flex:1,minWidth:0}}><strong style={{display:'block',fontSize:15}}>{i+1}. {exercise.name}</strong><span style={{display:'block',fontSize:12,color:'var(--muted)',marginTop:4}}>{strength&&week===0?exercise.dose.replace(/^\d+ ×/,'2 ×'):exercise.dose} · {exercise.muscles}</span></span><span style={{color:'var(--green)',fontSize:11,fontWeight:600}}>{expanded===exercise.name?'Hide':'How to'}</span><ChevronRight size={16} style={{transform:expanded===exercise.name?'rotate(90deg)':undefined}}/></button></div>
 {expanded===exercise.name&&<div style={{marginTop:16}}><div style={{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:8}}><FitnessPhoto key={exercise.name+'0'} exercise={exercise} index={0}/><FitnessPhoto key={exercise.name+'1'} exercise={exercise} index={1}/></div><ol style={{paddingLeft:20,listStyle:'decimal',lineHeight:1.6,fontSize:13,margin:'14px 0'}}>{exercise.steps.map(step=><li key={step}>{step}</li>)}</ol><div style={{padding:10,borderRadius:10,background:'var(--surface2)',fontSize:12,lineHeight:1.5}}><strong>Form tip: </strong>{exercise.avoid}</div></div>}</section>)}
 {day===6&&<section style={panel}>Take an easy walk if you feel like it. Eat regular meals and get enough sleep.<p><strong>Tomorrow:</strong> Full body {(fitnessWeekNumber(log.start,dates[6])+1)%2===1?'A':'B'} · 45–60 min.</p></section>}
 {day===3&&<section style={panel}>Finish with gentle stretching for 5 minutes. Do not stretch into pain.</section>}
 <section style={panel}><strong>Safety & recovery</strong><p style={{fontSize:13,lineHeight:1.6,margin:'8px 0'}}>Stop if you feel sharp pain, dizziness, chest pain or unusual breathlessness. Increase weights slowly and get help from gym staff with unfamiliar equipment. Aim for 7–9 hours of sleep.</p><p style={{fontSize:11,color:'var(--muted)',margin:0}}>Exercise photos: <a href="https://github.com/yuhonas/free-exercise-db" target="_blank" rel="noreferrer" style={{color:'var(--green)',textDecoration:'underline'}}>Free Exercise DB</a> (public-domain dataset). Internet required to load photos; the written guide works without them. Exercise completion and start date sync with your account. Older device-only history can be imported above.</p></section>
 </div>;
}

function ProgressRing({done,total,size=44}:{done:number;total:number;size?:number}){
  const fraction=total>0?Math.max(0,Math.min(1,done/total)):0;
  return <svg width={size} height={size} viewBox="0 0 44 44" role="img" aria-label={done+' of '+total+' completed'} style={{flexShrink:0}}><circle cx="22" cy="22" r="18" fill="none" stroke="currentColor" strokeOpacity=".16" strokeWidth="4"/><circle cx="22" cy="22" r="18" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeDasharray={113.097} strokeDashoffset={113.097*(1-fraction)} transform="rotate(-90 22 22)" style={{transition:'stroke-dashoffset .25s ease'}}/>{fraction===1&&<path d="M16 22l4 4 8-8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>}</svg>;
}
function StreakStatus({ready,logged}:{ready:boolean;logged:boolean}){
 return <span role="img" aria-label={ready?(logged?'Today counted':'Today pending'):'Activity syncing'} title={ready?(logged?'Today counted':'Today pending'):'Activity syncing'} style={{display:'inline-grid',placeItems:'center',width:19,height:19,borderRadius:'50%',background:ready&&logged?'var(--green-soft)':'transparent',color:ready&&logged?'var(--green)':'var(--muted)',flexShrink:0}}>{ready?(logged?<CheckCircle2 size={16} style={{fill:'none',stroke:'currentColor',color:'inherit'}}/>:<Circle size={15} style={{fill:'none',stroke:'currentColor',color:'inherit'}}/>):<Clock3 size={15} style={{fill:'none',stroke:'currentColor',color:'inherit'}}/>}</span>;
}
function DashboardJump({label,onOpen}:{label:string;onOpen:()=>void}){
 return <button type="button" aria-label={label} title={label} onClick={onOpen} style={{position:'absolute',inset:0,zIndex:1,border:0,borderRadius:'inherit',background:'transparent',padding:0,cursor:'pointer',outlineOffset:3}}/>;
}
export default function App() {
  const [deleteTarget,setDeleteTarget]=useState<{id:string;kind:'task'|'idea'|'internship'|'habit'|'commitment';title:string;recurring?:boolean;occurrenceDate?:string}|null>(null);
  const [deleteScope,setDeleteScope]=useState<'one'|'series'>('one');
  const [deleteBusy,setDeleteBusy]=useState(false);
  const [deleteError,setDeleteError]=useState('');
  const deletingRef=useRef(false);
  const [deletionNotice,setDeletionNotice]=useState<{uid:string;message:string;item?:DeletedPlannerTask|DeletedPlannerRoutine}|null>(null);
  const [undoBusy,setUndoBusy]=useState(false);
  const undoBusyRef=useRef(false);
  useEffect(()=>{if(!deletionNotice||undoBusy)return;const timer=window.setTimeout(()=>setDeletionNotice(current=>current===deletionNotice?null:current),deletionNotice.item?20000:3200);return()=>window.clearTimeout(timer);},[deletionNotice,undoBusy]);
  const [user,setUser] = useState<User|null>(null);
  const [authLoading,setAuthLoading] = useState(true);
  const activeAccountRef=useRef<string|null>(null);
  const nativeReminderQueue=useRef<Promise<void>>(Promise.resolve());
  const [reminderSyncError,setReminderSyncError]=useState('');
  const [reminderStatus,setReminderStatus]=useState('');
  const [reminderRefresh,setReminderRefresh]=useState(0);
  const [personalPrefs,setPersonalPrefs]=useState<PersonalPreferences>(defaultPersonalPreferences);
  const [personalNameDraft,setPersonalNameDraft]=useState('');
  const [personalPrefsError,setPersonalPrefsError]=useState('');
  const [accountExtras,setAccountExtras]=useState<Record<string,any>[]>([]);
  const [extrasReady,setExtrasReady]=useState(false);
  const lastCloudName=useRef<string|undefined>(undefined);

  const [updateIdentity,setUpdateIdentity]=useState<string|null>(null);
  const [whatsNewOpen,setWhatsNewOpen]=useState(false);
  const [installedVersion,setInstalledVersion]=useState('');
  const [blockLockHash,setBlockLockHash] = useState(()=>localStorage.getItem('KRAM-block-lock')||'');
  const [blockLockSetup,setBlockLockSetup] = useState(false);
  const [blockLockDisable,setBlockLockDisable] = useState(false);
  const [blockLockVerifying,setBlockLockVerifying] = useState(false);
  const lockVerifyRef=useRef(false);
  const [blockLockStage,setBlockLockStage] = useState<'create'|'confirm'>('create');
  const [blockLockSequence,setBlockLockSequence] = useState<number[]>([]);
  const [blockLockFirst,setBlockLockFirst] = useState<number[]>([]);
  const [blockLockError,setBlockLockError] = useState('');
  const [unlockSequence,setUnlockSequence] = useState<number[]>([]);
  const [isLocked,setIsLocked] = useState(()=>!!localStorage.getItem('KRAM-block-lock'));
  const [tasks,setTasks] = useState<Task[]>([]);
  const taskCompletionBusy=useRef(new Set<string>());
  const [internshipTasks,setInternshipTasks] = useState<Task[]>([]);
  const [internshipFormOpen,setInternshipFormOpen] = useState(false);
  const [internshipSaving,setInternshipSaving] = useState(false);
  const [workDeadlineRequired,setWorkDeadlineRequired]=useState(false);
  const workCompletionBusy=useRef(new Set<string>());
  const [workPending,setWorkPending]=useState<string[]>([]);
  const [internshipError,setInternshipError] = useState('');
  const [internshipEditing,setInternshipEditing] = useState<Task|null>(null);
  const [internshipTitle,setInternshipTitle] = useState('');
  const [internshipNotes,setInternshipNotes] = useState('');
  const [internshipDeadline,setInternshipDeadline] = useState('');
  const [internshipPriority,setInternshipPriority] = useState<'High'|'Medium'|'Low'>('Medium');
  const [internshipFilter,setInternshipFilter] = useState<'All'|'Open'|'Overdue'|'Completed'>('Open');
  const [internshipSearch,setInternshipSearch] = useState('');
  const [workQuickTitle,setWorkQuickTitle]=useState('');
  const [workQuickBusy,setWorkQuickBusy]=useState(false);
  const [tasksLoaded,setTasksLoaded] = useState(false);
  const [syncError,setSyncError] = useState('');
  const [secondarySync,setSecondarySync]=useState<Record<string,'loading'|'ready'|'error'>>({habits:'loading',checkins:'loading',blocks:'loading',work:'loading'});
  const [clockNow,setClockNow] = useState(()=>new Date());
  const [habits,setHabits] = useState<Habit[]>([]);
  const [habitsLoaded,setHabitsLoaded] = useState(false);
  const [checkins,setCheckins] = useState<Checkin[]>([]);
  const [blocks,setBlocks] = useState<ScheduleBlock[]>([]);
  const [blockOpen,setBlockOpen] = useState(false);
  const [editingBlock,setEditingBlock] = useState<ScheduleBlock|null>(null);
  const [blockTitle,setBlockTitle] = useState('');
  const [blockStart,setBlockStart] = useState('09:00');
  const [blockEnd,setBlockEnd] = useState('10:00');
  const [blockRepeat,setBlockRepeat] = useState<'weekly'|'once'>('weekly');
  const [blockDate,setBlockDate] = useState(todayKey());
  const [blockDays,setBlockDays] = useState<number[]>([1,2,3,4,5]);
  const [blockError,setBlockError] = useState('');
  const [dragTaskId,setDragTaskId] = useState('');
  const timelineRef=useRef<HTMLDivElement|null>(null);
  const [tab,setTab] = useState<Tab>('today');
  const [appearance,setAppearance]=useState<Appearance>(readAppearance);
  const [systemDark,setSystemDark]=useState(()=>window.matchMedia('(prefers-color-scheme: dark)').matches);
  const systemReducedMotion=useReducedMotion();
  const reducedMotion=appearance.motion||systemReducedMotion;
  const changeAppearance=(patch:Partial<Appearance>)=>setAppearance(a=>({...a,...patch}));
  const pageMotion = {initial:{opacity:0,y:reducedMotion?0:7},animate:{opacity:1,y:0},exit:{opacity:0,y:0,transition:{duration:reducedMotion?0:0.045}},transition:{duration:reducedMotion?0:0.15,ease:[0.22,1,0.36,1] as const}};
  const sheetBackdropMotion = {initial:{opacity:0},animate:{opacity:1},exit:{opacity:0},transition:{duration:reducedMotion?0:0.13}};
  const sheetMotion = {initial:{opacity:reducedMotion?1:0,y:reducedMotion?0:28,scale:reducedMotion?1:0.98},animate:{opacity:1,y:0,scale:1},exit:{opacity:0,y:reducedMotion?0:20,scale:reducedMotion?1:0.98},transition:{duration:reducedMotion?0:0.19,ease:[0.22,1,0.36,1] as const}};
  const [shlokaExpanded,setShlokaExpanded] = useState(false);
  const [workspaceMode,setWorkspaceMode] = useState<'personal'|'internship'>('personal');
  const [selectedDate,setSelectedDate] = useState(todayKey());
  const [plannerView,setPlannerView]=useState<'day'|'week'|'month'>('day');
  const [compactTimeline,setCompactTimeline]=useState(()=>localStorage.getItem('KRAM-compact-timeline')==='on');
  const [placePicker,setPlacePicker]=useState<string|null>(null);
  const [plannerToolsOpen,setPlannerToolsOpen]=useState(false);
  const [touchPlacement,setTouchPlacement]=useState<{id:string;x:number;y:number;hour:number|null}|null>(null);
  const touchPlacementRef=useRef<{id:string;pointer:number;x:number;y:number;originX:number;originY:number;hour:number|null;moved:boolean}|null>(null);
  const suppressPlaceClick=useRef(false);

  const plannerHold=useRef<{timer:ReturnType<typeof setTimeout>;x:number;y:number}|null>(null);
  const cancelPlannerHold=()=>{if(plannerHold.current){clearTimeout(plannerHold.current.timer);plannerHold.current=null;}};
  useEffect(()=>()=>cancelPlannerHold(),[]);
  const [compactPlanner,setCompactPlanner]=useState(()=>window.innerWidth<1100);
  useEffect(()=>{const mq=window.matchMedia('(max-width:1099px)');const change=()=>{setCompactPlanner(mq.matches);setPlannerToolsOpen(false);};mq.addEventListener('change',change);return()=>mq.removeEventListener('change',change);},[]);
  useEffect(()=>{setPlannerToolsOpen(false);},[tab,selectedDate]);
  const [copyDayOpen,setCopyDayOpen]=useState(false);
  const [copyDayDate,setCopyDayDate]=useState('');
  const [copyDayBusy,setCopyDayBusy]=useState(false);
  const [copyDayError,setCopyDayError]=useState('');
  const [exportOpen,setExportOpen]=useState(false);
  const [backupText,setBackupText]=useState('');
  const [backupBusy,setBackupBusy]=useState(false);
  const [backupMessage,setBackupMessage]=useState('');
  const [restoreText,setRestoreText]=useState('');
  const [restorePreview,setRestorePreview]=useState<{missing:number;existing:number}|null>(null);
  const [restoreBusy,setRestoreBusy]=useState(false);
  const [restoreMessage,setRestoreMessage]=useState('');

  const [online,setOnline]=useState(()=>navigator.onLine);
  const [syncMetadata,setSyncMetadata]=useState<Record<string,{pending:boolean;cached:boolean}>>({});
  const [queuedWriteError,setQueuedWriteError]=useState('');
  const pendingWrites=Object.values(syncMetadata).some(x=>x.pending);
  const cachedData=Object.values(syncMetadata).some(x=>x.cached);
  useEffect(()=>{const failed=(event:Event)=>{if((event as CustomEvent).detail?.userId===activeAccountRef.current)setQueuedWriteError('A saved change was rejected by the server. Review your entries and retry while connected.');};window.addEventListener('kram-write-rejected',failed);return()=>window.removeEventListener('kram-write-rejected',failed);},[]);

  const [selectedTaskIds,setSelectedTaskIds]=useState<string[]>([]);
  const [bulkMode,setBulkMode]=useState(false);
  const [bulkBusy,setBulkBusy]=useState(false);
  const [workspaceSearchOpen,setWorkspaceSearchOpen]=useState(false);
  const [workspaceSearchText,setWorkspaceSearchText]=useState('');
  const dark=appearance.theme==='system'?systemDark:appearance.theme==='dark';
  const [taskOpen,setTaskOpen] = useState(false);
  useEffect(()=>{try{localStorage.setItem('KRAM-compact-timeline',compactTimeline?'on':'off');}catch{}},[compactTimeline]);
  useEffect(()=>{const update=()=>setOnline(navigator.onLine);window.addEventListener('online',update);window.addEventListener('offline',update);return()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update);};},[]);
  const [taskFiltersOpen,setTaskFiltersOpen]=useState(false);
  const [workFiltersOpen,setWorkFiltersOpen]=useState(false);
  const [completedExpanded,setCompletedExpanded]=useState(false);
  const [habitSaving,setHabitSaving]=useState(false);
  const habitSavingRef=useRef(false);
  const [reminderMinutesBefore,setReminderMinutesBefore] = useState(0);
  const [habitReminderTime,setHabitReminderTime] = useState('');
  const [habitReminderMinutesBefore,setHabitReminderMinutesBefore] = useState(10);
  const [alertsOpen,setAlertsOpen] = useState(false);
  const [latestRelease,setLatestRelease] = useState<{version:string;installed:string;available:boolean}|null>(null);
  const updateCheckRef=useRef(false);
  const [updateChecking,setUpdateChecking] = useState(false);
  const [updateMessage,setUpdateMessage] = useState('');
  const [notificationsEnabled,setNotificationsEnabled] = useState(()=>localStorage.getItem('KRAM-notifications')==='on');
  const [planReminder,setPlanReminder]=useState(()=>localStorage.getItem('KRAM-plan-reminder')||'');
  const [planReminderTime,setPlanReminderTime]=useState(()=>localStorage.getItem('KRAM-plan-reminder')||'07:00');
  const [appOpenCount,setAppOpenCount]=useState(()=>Number(localStorage.getItem('KRAM-open-count')||0));
  const [installPrompt,setInstallPrompt]=useState<(Event & {prompt:()=>Promise<void>;userChoice:Promise<{outcome:string}>})|null>(null);
  useEffect(()=>{if(!sessionStorage.getItem('KRAM-open-counted')){sessionStorage.setItem('KRAM-open-counted','1');const n=Number(localStorage.getItem('KRAM-open-count')||0)+1;localStorage.setItem('KRAM-open-count',String(n));setAppOpenCount(n);}},[]);
  useEffect(()=>{const onPrompt=(event:Event)=>{event.preventDefault();setInstallPrompt(event as Event & {prompt:()=>Promise<void>;userChoice:Promise<{outcome:string}>});};const onInstalled=()=>setInstallPrompt(null);window.addEventListener('beforeinstallprompt',onPrompt);window.addEventListener('appinstalled',onInstalled);return()=>{window.removeEventListener('beforeinstallprompt',onPrompt);window.removeEventListener('appinstalled',onInstalled);};},[]);
  useEffect(()=>{localStorage.setItem('KRAM-plan-reminder',planReminder);},[planReminder]);
  const [soundEnabled,setSoundEnabled] = useState(()=>localStorage.getItem('KRAM-sound')!=='off');
  const [vibrationEnabled,setVibrationEnabled] = useState(()=>localStorage.getItem('KRAM-vibration')==='on');
  const [taskError,setTaskError] = useState('');
  const [savingTask,setSavingTask] = useState(false);
  const [quickTaskTitle,setQuickTaskTitle] = useState('');
  const [quickAddOpen,setQuickAddOpen]=useState(false);
  const [quickAddDate,setQuickAddDate]=useState(todayKey());
  const [quickAddSomeday,setQuickAddSomeday]=useState(false);
  const openQuickAdd=()=>{setQuickTaskTitle('');setQuickTaskError('');setQuickAddDate(tab==='schedule'||tab==='today'?selectedDate:todayKey());setQuickAddSomeday(tab==='tasks');setQuickAddOpen(true);};
  const [wakeHour,setWakeHour]=useState(()=>Math.max(0,Math.min(23,Number(localStorage.getItem('KRAM-wake-hour')??6))||0));
  const [gymTime,setGymTime]=useState(()=>localStorage.getItem('KRAM-gym-time')||'15:30');
  const changeGymTime=(value:string)=>{if(!/^\d{2}:\d{2}$/.test(value))return;setGymTime(value);if(user)void saveAccountPreferences(user.uid,{gymTime:value}).catch(()=>setPersonalPrefsError('Could not sync gym time.'));};
  const changeWakeHour=(value:number)=>{setWakeHour(value);if(user)void saveAccountPreferences(user.uid,{wakeHour:value}).catch(()=>setPersonalPrefsError('Could not sync wake-up hour.'));};

  const [quickTaskSaving,setQuickTaskSaving] = useState(false);
  const [quickTaskError,setQuickTaskError] = useState('');
  const [habitOpen,setHabitOpen] = useState(false);
  const [editingHabit,setEditingHabit]=useState<Habit|null>(null);
  const habitArchiveBusy=useRef(new Set<string>());
  const [editing,setEditing] = useState<Task|null>(null);
  const [title,setTitle] = useState('');
  const [taskColour,setTaskColour]=useState<TaskColour>('default');
  const [taskCategory,setTaskCategory]=useState('');
  const [taskPinned,setTaskPinned]=useState(false);
  const [subtaskDrafts,setSubtaskDrafts]=useState<Subtask[]>([]);
  const [subtaskName,setSubtaskName]=useState('');
  const appendSubtask=()=>{const name=subtaskName.trim();if(!name||subtaskDrafts.length>=30)return;setSubtaskDrafts(items=>[...items,{id:crypto.randomUUID(),title:name.slice(0,120),done:false}]);setSubtaskName('');};
  const [notes,setNotes] = useState('');
  const [dueDate,setDueDate] = useState('');
  const [scheduleDate,setScheduleDate] = useState(todayKey());
  const [dueTime,setDueTime] = useState('');
  const [endTime,setEndTime] = useState('');
  const [durationMinutes,setDurationMinutes] = useState(60);
  const [scheduleStart,setScheduleStart] = useState(() => localStorage.getItem('KRAM-schedule-start') || '08:00');
  const [scheduleEnd,setScheduleEnd] = useState(() => localStorage.getItem('KRAM-schedule-end') || '21:00');
  const [scheduling,setScheduling] = useState(false);
  const [smartMessage,setSmartMessage] = useState('');
  const [momentumToast,setMomentumToast] = useState('');
  const [momentumToastKey,setMomentumToastKey] = useState(0);
  const toastTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const [toastUndo,setToastUndo]=useState<(()=>Promise<void>)|null>(null);
  const showMomentumToast=(message:string,undo?:()=>Promise<void>)=>{if(toastTimer.current)clearTimeout(toastTimer.current);setToastUndo(()=>undo||null);setMomentumToast(message);setMomentumToastKey(key=>key+1);toastTimer.current=setTimeout(()=>{setMomentumToast('');setToastUndo(null);},undo?10000:2800);};
  const [priority,setPriority] = useState<'High'|'Medium'|'Low'>('Medium');
  const [repeat,setRepeat] = useState<RepeatRule>('none');
  const [repeatDays,setRepeatDays]=useState<number[]>([1,3,5]);
  const [habitName,setHabitName] = useState('');
  const [habitStartDate,setHabitStartDate]=useState(todayKey());
  const [habitEndDate,setHabitEndDate]=useState('');
  const [habitHasEnd,setHabitHasEnd]=useState(false);
  const [habitGoalType,setHabitGoalType] = useState<'build'|'quit'>('build');
  const [habitEmoji,setHabitEmoji] = useState('✦');
  const [habitTrackingType,setHabitTrackingType] = useState<'check'|'measurable'>('check');
  const [habitTarget,setHabitTarget] = useState('');
  const [habitUnit,setHabitUnit] = useState('litres');
  const [habitAllowedSkips,setHabitAllowedSkips] = useState(1);
  const [habitError,setHabitError] = useState('');
  const habitCheckinBusy=useRef(new Set<string>());
  const [habitPending,setHabitPending]=useState<string[]>([]);
  const [mobileMenu,setMobileMenu] = useState(false);
  const [listView,setListView] = useState<ListKind>('todo');
  useEffect(()=>{setBulkMode(false);setSelectedTaskIds([]);},[listView,tab,workspaceMode]);
  const [taskListKind,setTaskListKind] = useState<ListKind>('todo');
  const [scheduleRequired,setScheduleRequired] = useState(false);
  const [listError,setListError] = useState('');
  const [movingTaskId,setMovingTaskId] = useState<string|null>(null);
  const [taskQuery,setTaskQuery] = useState('');
  const [priorityFilter,setPriorityFilter] = useState<'All'|'High'|'Medium'|'Low'>('All');
  const [taskSort,setTaskSort] = useState<'Date'|'Priority'|'Title'>('Date');

  // Keep keyboard navigation in the topmost sheet, without opening the mobile keyboard.
  const modalVisible=!!(quickAddOpen||plannerToolsOpen||copyDayOpen||exportOpen||workspaceSearchOpen||alertsOpen||taskOpen||habitOpen||blockOpen||internshipFormOpen||deleteTarget||whatsNewOpen||blockLockSetup||blockLockDisable||isLocked);
  useEffect(()=>{
    if(!modalVisible||!user||authLoading)return;
    const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
    const dialog=()=>{const lock=document.querySelector<HTMLElement>('.block-lock-screen[aria-modal="true"]');if(lock)return lock;const panels=Array.from(document.querySelectorAll<HTMLElement>('.modal-card[aria-modal="true"]'));return panels[panels.length-1]||null;};
    const controls=(panel:HTMLElement)=>Array.from(panel.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],input:not([disabled]),textarea:not([disabled]),select:not([disabled]),summary,[tabindex="0"]')).filter(el=>el.tabIndex>=0&&el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden');
    const frame=requestAnimationFrame(()=>{const panel=dialog();if(!panel)return;const first=controls(panel).find(el=>el.tagName==='BUTTON'||el.tagName==='SUMMARY');if(first)first.focus({preventScroll:true});else{panel.tabIndex=-1;panel.focus({preventScroll:true});}});
    const key=(event:KeyboardEvent)=>{const panel=dialog();if(!panel)return;if(event.key==='Escape'&&!panel.classList.contains('block-lock-screen')){const close=panel.querySelector<HTMLButtonElement>('button[aria-label^="Close"]')||Array.from(panel.querySelectorAll<HTMLButtonElement>('button')).find(b=>b.textContent?.trim()==='Cancel');if(close&&!close.disabled){event.preventDefault();close.click();}return;}if(event.key!=='Tab')return;const items=controls(panel);if(!items.length){event.preventDefault();return;}const index=items.indexOf(document.activeElement as HTMLElement);if(event.shiftKey&&(index<=0)){event.preventDefault();items[items.length-1].focus();}else if(!event.shiftKey&&(index<0||index===items.length-1)){event.preventDefault();items[0].focus();}};
    document.addEventListener('keydown',key);
    return()=>{cancelAnimationFrame(frame);document.removeEventListener('keydown',key);if(previous?.isConnected&&!previous.closest('.modal-card,.block-lock-screen'))previous.focus({preventScroll:true});};
  },[modalVisible,quickAddOpen,plannerToolsOpen,copyDayOpen,exportOpen,workspaceSearchOpen,alertsOpen,taskOpen,habitOpen,blockOpen,internshipFormOpen,!!deleteTarget,whatsNewOpen,blockLockSetup,blockLockDisable,isLocked,user?.uid,authLoading]);

  // Handle Android back without bypassing the block lock or interrupting an active save.
  useEffect(()=>{
    if(!user||!Capacitor.isNativePlatform())return;
    let disposed=false;
    let listener:{remove:()=>Promise<void>}|undefined;
    void CapacitorApp.addListener('backButton',()=>{
      if(isLocked||blockLockSetup||blockLockDisable){void CapacitorApp.minimizeApp();return;}
      const dialogs=Array.from(document.querySelectorAll<HTMLElement>('.modal-card[aria-modal="true"]')).filter(el=>el.getClientRects().length>0);
      const panel=dialogs[dialogs.length-1];
      if(panel){
        const close=panel.querySelector<HTMLButtonElement>('button[aria-label^="Close"]')||Array.from(panel.querySelectorAll<HTMLButtonElement>('button')).find(b=>b.textContent?.trim()==='Cancel');
        if(close&&!close.disabled)close.click();
        return;
      }
      const menu=Array.from(document.querySelectorAll<HTMLDetailsElement>('details.workspace-picker[open],details.task-action-menu[open]')).pop();
      if(menu){menu.open=false;menu.querySelector('summary')?.focus();return;}
      if(mobileMenu){setMobileMenu(false);return;}
      if(placePicker){setPlacePicker(null);return;}
      if(bulkMode){setBulkMode(false);setSelectedTaskIds([]);return;}
      const home=workspaceMode==='internship'?'internship':'today';
      if(tab!==home){setTab(home);return;}
      void CapacitorApp.minimizeApp();
    }).then(handle=>{if(disposed)void handle.remove();else listener=handle;}).catch(error=>console.warn('KRAM Android back listener unavailable',error));
    return()=>{disposed=true;void listener?.remove();};
  },[user?.uid,isLocked,blockLockSetup,blockLockDisable,mobileMenu,placePicker,bulkMode,workspaceMode,tab]);

  useEffect(() => onAuthStateChanged(auth, u => {const uid=u?.uid||null;if(activeAccountRef.current!==uid){activeAccountRef.current=uid;setDeletionNotice(null);setDeleteTarget(null);setMomentumToast('');setToastUndo(null);setTasks([]);setInternshipTasks([]);setHabits([]);setBlocks([]);setCheckins([]);setTasksLoaded(false);setHabitsLoaded(false);setSyncError('');setSyncMetadata({});setQueuedWriteError('');setAccountExtras([]);setExtrasReady(false);lastCloudName.current=undefined;setSecondarySync({habits:'loading',checkins:'loading',blocks:'loading',work:'loading'});setInternshipError('');setWorkspaceMode('personal');setTab('today');setSelectedDate(todayKey());setTaskOpen(false);setQuickAddOpen(false);setQuickTaskTitle('');setWorkspaceSearchOpen(false);setWorkspaceSearchText('');setPlacePicker(null);setCopyDayOpen(false);setExportOpen(false);setBackupText('');setRestoreText('');setRestorePreview(null);setRestoreMessage('');setBulkMode(false);setSelectedTaskIds([]);setHabitOpen(false);setEditingHabit(null);setTaskFiltersOpen(false);setWorkFiltersOpen(false);setCompletedExpanded(false);setTaskQuery('');setPriorityFilter('All');setInternshipSearch('');setInternshipFilter('Open');setBlockOpen(false);setInternshipFormOpen(false);}const prefs=u?readPersonalPreferences(u.uid):{...defaultPersonalPreferences};setPersonalPrefs(prefs);setPersonalNameDraft(prefs.name);setPersonalPrefsError('');setUser(u);setAuthLoading(false); }),[]);
  const savePersonalPreferences=(patch:Partial<PersonalPreferences>)=>{
    if(!user)return;
    const next={...personalPrefs,...patch};
    try{localStorage.setItem('KRAM-personalization-'+user.uid,JSON.stringify(next));}catch{}
    setPersonalPrefs(next);setPersonalPrefsError('');
    void saveAccountPreferences(user.uid,patch).catch(()=>setPersonalPrefsError('Could not sync preferences. Try again.'));

  };
  useEffect(()=>{
    let active=true;
    const init=async()=>{
      let version='';
      if(Capacitor.isNativePlatform()){try{version=(await CapacitorApp.getInfo()).version;}catch(error){console.warn('KRAM version check failed',error);}}
      if(active){setInstalledVersion(version);setUpdateIdentity((version?'android:'+version:'web')+':'+KRAM_UPDATE_REVISION);}
    };
    void init();return()=>{active=false;};
  },[]);
  useEffect(()=>{
    if(!user||isLocked||blockLockSetup||blockLockDisable||!updateIdentity)return;
    try{if(localStorage.getItem('KRAM-last-seen-update')!==updateIdentity)setWhatsNewOpen(true);}catch{setWhatsNewOpen(true);}
  },[user?.uid,isLocked,blockLockSetup,blockLockDisable,updateIdentity]);
  const closeWhatsNew=()=>{if(updateIdentity){try{localStorage.setItem('KRAM-last-seen-update',updateIdentity);}catch{}}setWhatsNewOpen(false);};
  const resetPageScroll=useCallback((node:HTMLDivElement|null)=>{if(node)window.scrollTo({top:0,left:0,behavior:'instant'});},[]);
  useEffect(()=>{window.scrollTo({top:0,left:0,behavior:'instant'});setShlokaExpanded(false);setPlannerToolsOpen(false);setPlacePicker(null);},[tab,workspaceMode]);
  useEffect(()=>{
    if(!blockLockHash)return;
    const lock=()=>{setIsLocked(true);setBlockLockDisable(false);setUnlockSequence([]);setBlockLockError('');};
    const visibility=()=>{if(document.visibilityState==='hidden')lock();};
    document.addEventListener('visibilitychange',visibility);
    let listener:{remove:()=>Promise<void>}|null=null;
    if(Capacitor.isNativePlatform())void CapacitorApp.addListener('appStateChange',state=>{if(!state.isActive)lock();}).then(handle=>{listener=handle;});
    return()=>{document.removeEventListener('visibilitychange',visibility);if(listener)void listener.remove();};
  },[blockLockHash]);
  const startBlockLockDisable=()=>{setUnlockSequence([]);setBlockLockError('');setBlockLockDisable(true);};
  const cancelBlockLockDisable=()=>{if(lockVerifyRef.current)return;setBlockLockDisable(false);setUnlockSequence([]);setBlockLockError('');};
  const startBlockLockSetup=()=>{setBlockLockDisable(false);setBlockLockSequence([]);setBlockLockFirst([]);setBlockLockStage('create');setBlockLockError('');setBlockLockSetup(true);};
  const tapLockBlock=(index:number,mode:'setup'|'unlock')=>{if(lockVerifyRef.current)return;if(mode==='unlock'){setUnlockSequence(current=>[...current,index]);setBlockLockError('');return;}setBlockLockSequence(current=>[...current,index]);setBlockLockError('');};
  const finishBlockLockEntry=async()=>{
    if(blockLockSetup){
      if(blockLockSequence.length<2){setBlockLockError('Choose at least 2 taps. Repeating a block is allowed.');return;}
      if(blockLockStage==='create'){setBlockLockFirst(blockLockSequence);setBlockLockSequence([]);setBlockLockStage('confirm');setBlockLockError('Repeat the same taps to confirm.');return;}
      if(blockLockSequence.join(',')!==blockLockFirst.join(',')){setBlockLockSequence([]);setBlockLockError('That sequence does not match. Try again.');return;}
      try{const hash=await hashBlockPassword(blockLockSequence);localStorage.setItem('KRAM-block-lock',hash);setBlockLockHash(hash);setBlockLockSetup(false);setBlockLockSequence([]);setBlockLockFirst([]);setBlockLockError('');setIsLocked(false);}catch(error){console.error('KRAM block lock setup failed',error);setBlockLockError('Could not save the block lock on this device.');}
      return;
    }
    if(!blockLockHash||unlockSequence.length<2){setBlockLockError('Enter your block password first.');return;}
    if(lockVerifyRef.current)return;
    lockVerifyRef.current=true;setBlockLockVerifying(true);
    try{
      const hash=await hashBlockPassword(unlockSequence);
      if(hash!==blockLockHash){setUnlockSequence([]);setBlockLockError('Password is wrong. Try again.');return;}
      if(blockLockDisable){
        localStorage.removeItem('KRAM-block-lock');
        setBlockLockHash('');setBlockLockDisable(false);setBlockLockSetup(false);
      }
      setIsLocked(false);setUnlockSequence([]);setBlockLockError('');
    }catch(error){console.error('KRAM block lock verification failed',error);setUnlockSequence([]);setBlockLockError(blockLockDisable?'Could not turn off the lock. Try again.':'Could not check the password. Try again.');}
    finally{lockVerifyRef.current=false;setBlockLockVerifying(false);}
  };
  const checkForKramUpdate = async () => {
    if(Capacitor.getPlatform()!=='android'||updateCheckRef.current)return;
    updateCheckRef.current=true;setUpdateChecking(true);setUpdateMessage('');
    try{const release=await getLatestKramRelease();setLatestRelease(release);setInstalledVersion(release.installed);}
    catch(error){console.warn('KRAM update check failed',error);setLatestRelease(null);setUpdateMessage('Could not check for updates. Please check your connection and try again.');}
    finally{updateCheckRef.current=false;setUpdateChecking(false);}
  };
  useEffect(()=>{
    if(!user||Capacitor.getPlatform()!=='android')return;
    void checkForKramUpdate();
  },[user?.uid]);

  const sendTestNotification = async () => {
    try {
      if(Capacitor.isNativePlatform()){
        const permission=await LocalNotifications.checkPermissions();
        if(permission.display!=='granted'){setSmartMessage('Allow notifications in Android settings, then try again.');return;}
        const exact=await LocalNotifications.checkExactNotificationSetting();if(exact.exact_alarm!=='granted'){setSmartMessage('Allow Alarms & reminders for KRAM, then retry.');return;}
        await LocalNotifications.createChannel({id:'kram-reminders',name:'KRAM reminders',description:'Task and habit reminders',importance:5,sound:'default',vibration:false});
        await LocalNotifications.schedule({notifications:[{id:notificationId('test-'+Date.now()),title:'KRAM test reminder',body:'Notifications are working on this device.',schedule:{at:new Date(Date.now()+5000),allowWhileIdle:true},channelId:'kram-reminders',sound:'default'}]});
      }else{
        if(!('Notification' in window)||Notification.permission!=='granted'){setSmartMessage('Allow browser notifications first.');return;}
        new Notification('KRAM test reminder',{body:'Notifications are working on this device.',icon:'/kram-icon.svg'});
      }
      setSmartMessage('Test reminder set. It should appear in about 5 seconds.');
    }catch(error){console.error('KRAM test notification failed',error);setSmartMessage('The test reminder could not be sent. Check notification permission in your device settings.');}
  };

  useEffect(() => {const refresh=()=>{if(!document.hidden)setClockNow(new Date());};const timer=window.setInterval(refresh,30000);document.addEventListener('visibilitychange',refresh);return()=>{window.clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};},[]);
  useEffect(()=>{if(!Capacitor.isNativePlatform())return;let active=true;const refresh=()=>{if(document.hidden)return;void LocalNotifications.checkPermissions().then(permission=>{if(!active)return;const enabled=permission.display==='granted'&&localStorage.getItem('KRAM-notifications')==='on';setNotificationsEnabled(enabled);}).catch(error=>console.warn('KRAM notification permission check failed',error));};refresh();document.addEventListener('visibilitychange',refresh);return()=>{active=false;document.removeEventListener('visibilitychange',refresh);};},[]);
  // Browser reminders require an open page; native alarms work independently.
  useEffect(()=>{
    if(Capacitor.isNativePlatform()||!user||!notificationsEnabled||!('Notification' in window)||Notification.permission!=='granted')return;
    const uid=user.uid;
    let active=true;
    const inFlight=new Set<string>();
    const notify=async(key:string,titleText:string,body:string)=>{
      if(!active||inFlight.has(key)||localStorage.getItem(key)==='sent')return;
      inFlight.add(key);
      const options={body,icon:'/kram-icon.svg',tag:key};
      try{
        const registration='serviceWorker' in navigator?await navigator.serviceWorker.getRegistration():undefined;
        if(!active||activeAccountRef.current!==uid)return;
        if(registration?.active)await registration.showNotification(titleText,options);
        else new Notification(titleText,options);
        localStorage.setItem(key,'sent');playReminderAlert(soundEnabled,vibrationEnabled);
      }catch(error){console.warn('KRAM browser notification failed',error);}
      finally{inFlight.delete(key);}
    };
    const check=()=>{
      const now=new Date();
      const recent=(at:Date)=>now.getTime()>=at.getTime()&&now.getTime()-at.getTime()<90000;
      if(planReminder){const date=dateKey(now),at=reminderDate(date,planReminder,0);if(recent(at))void notify('KRAM-plan-'+uid+'-'+date,'Plan your day','Take a moment to choose what matters today.');}
      tasks.filter(t=>t.userId===uid&&t.listKind!=='someday'&&!t.completed&&!!(t.scheduledDate||t.dueDate)&&!!t.dueTime&&typeof t.reminderMinutesBefore==='number'&&t.reminderMinutesBefore>=0).forEach(t=>{
        const at=reminderDate(t.scheduledDate||t.dueDate,t.dueTime!,t.reminderMinutesBefore!);
        if(recent(at))void notify('KRAM-reminder-'+uid+'-task-'+t.id+'-'+at.getTime(),'Task reminder',t.title+' is coming up.');
      });
      habits.filter(h=>h.userId===uid&&!!h.reminderTime).forEach(h=>{
        for(const offset of [0,1]){const day=new Date(now);day.setDate(day.getDate()+offset);const date=dateKey(day);
          if(!habitActiveOn(h,date)||checkins.some(c=>c.habitId===h.id&&c.date===date&&(c.completed||c.skipped||c.slipped)))continue;
          const at=reminderDate(date,h.reminderTime!,h.reminderMinutesBefore??10);
          if(recent(at))void notify('KRAM-reminder-'+uid+'-habit-'+h.id+'-'+at.getTime(),'Habit reminder','Time to work on '+h.name+'.');
        }
      });
    };
    check();const timer=window.setInterval(check,15000);document.addEventListener('visibilitychange',check);
    return()=>{active=false;window.clearInterval(timer);document.removeEventListener('visibilitychange',check);};
  },[notificationsEnabled,soundEnabled,vibrationEnabled,user?.uid,tasks,habits,checkins,planReminder]);

  useEffect(()=>{
    if(!Capacitor.isNativePlatform())return;
    const refresh=()=>{if(!document.hidden)setReminderRefresh(v=>v+1);};
    document.addEventListener('visibilitychange',refresh);
    return()=>document.removeEventListener('visibilitychange',refresh);
  },[]);
  const reminderDay=dateKey(clockNow);
  const allSyncReady=tasksLoaded&&habitsLoaded&&Object.values(secondarySync).every(v=>v==='ready');
  const hasSyncIssue=!!syncError||Object.values(secondarySync).includes('error');
  useEffect(() => {
    if(!Capacitor.isNativePlatform())return;
    let cancelled=false;
    const uid=user?.uid;
    const syncNativeReminders=async()=>{
      if(cancelled)return;
      try{
        if(authLoading)return;
        if(!uid||!notificationsEnabled){
          if(!cancelled)setReminderStatus('');
          const pending=(await LocalNotifications.getPending()).notifications;
          if(!cancelled&&pending.length)await LocalNotifications.cancel({notifications:pending.map(item=>({id:item.id}))});
          return;
        }
        if(!tasksLoaded||!habitsLoaded||syncError||secondarySync.checkins!=='ready')return;
        const permission=await LocalNotifications.checkPermissions();
        if(cancelled||activeAccountRef.current!==uid)return;
        if(permission.display!=='granted'){setReminderSyncError('Allow notifications in Android settings.');setReminderStatus('');return;}
        const exact=await LocalNotifications.checkExactNotificationSetting();
        if(cancelled||activeAccountRef.current!==uid)return;
        if(exact.exact_alarm!=='granted'){setReminderSyncError('Allow KRAM under Android Settings → Alarms & reminders, then reopen KRAM.');setReminderStatus('');return;}
        await LocalNotifications.createChannel({id:'kram-reminders',name:'KRAM reminders',description:'Task and habit reminders',importance:5,sound:'default',vibration:false});
        const now=new Date();
        const upcoming:Array<{id:number;title:string;body:string;schedule:{at:Date;allowWhileIdle:boolean};channelId:string;sound:string}>=[];
        const add=(key:string,title:string,body:string,at:Date)=>{if(at>now)upcoming.push({id:notificationId(key),title,body,schedule:{at,allowWhileIdle:true},channelId:'kram-reminders',sound:'default'});};
        tasks.filter(t=>t.userId===uid&&t.listKind!=='someday'&&!t.completed&&!!t.dueTime&&!!(t.scheduledDate||t.dueDate)&&typeof t.reminderMinutesBefore==='number'&&t.reminderMinutesBefore>=0).forEach(t=>add('task-'+t.id+'-'+t.dueDate,'Task reminder',t.title+' is coming up.',reminderDate(t.scheduledDate||t.dueDate,t.dueTime!,t.reminderMinutesBefore!)));
        if(planReminder)for(let offset=0;offset<30;offset++){const day=new Date(now);day.setDate(day.getDate()+offset);const date=dateKey(day);add('plan-'+uid+'-'+date,'Plan your day','Take a moment to choose what matters today.',reminderDate(date,planReminder,0));}
        const finished=new Set(checkins.filter(c=>c.completed||c.skipped||c.slipped).map(c=>c.habitId+'_'+c.date));
        habits.filter(h=>h.userId===uid&&!!h.reminderTime).forEach(h=>{for(let offset=0;offset<30;offset++){const day=new Date(now);day.setDate(day.getDate()+offset);const date=dateKey(day);if(habitActiveOn(h,date)&&!finished.has(h.id+'_'+date))add('habit-'+h.id+'-'+date,'Habit reminder','Time to work on '+h.name+'.',reminderDate(date,h.reminderTime!,h.reminderMinutesBefore??10));}});
        if(cancelled||activeAccountRef.current!==uid)return;
        const pending=(await LocalNotifications.getPending()).notifications.filter(item=>item.title==='Task reminder'||item.title==='Habit reminder'||item.title==='Plan your day');
        if(cancelled||activeAccountRef.current!==uid)return;
        // Keep unchanged alarms; reschedule modified entries using their stable IDs.
        const wanted=new Map(upcoming.map(item=>[item.id,item]));
        const obsolete=pending.filter(item=>!wanted.has(item.id));
        const changed=upcoming.filter(item=>{const old=pending.find(p=>p.id===item.id);return !old||old.title!==item.title||old.body!==item.body||new Date(old.schedule?.at||0).getTime()!==item.schedule.at.getTime();});
        if(changed.length)await LocalNotifications.schedule({notifications:changed.filter(item=>item.schedule.at.getTime()>Date.now())});
        if(cancelled||activeAccountRef.current!==uid)return;
        if(obsolete.length)await LocalNotifications.cancel({notifications:obsolete.map(item=>({id:item.id}))});
        const verified=(await LocalNotifications.getPending()).notifications;
        if(cancelled||activeAccountRef.current!==uid)return;
        const future=upcoming.filter(item=>item.schedule.at.getTime()>Date.now()+1000);
        const missing=future.filter(item=>!verified.some(p=>p.id===item.id));
        setReminderStatus(future.length-missing.length+' upcoming reminder'+(future.length-missing.length===1?'':'s')+' registered');
        setReminderSyncError(missing.length?'Some reminders could not be registered. Reopen KRAM and check alarm permissions.':'');
      }catch(error){console.warn('KRAM native reminder scheduling failed',error);if(!cancelled){setReminderStatus('');setReminderSyncError('Could not schedule reminders. Check notification and alarm permissions.');}}
    };
    nativeReminderQueue.current=nativeReminderQueue.current.catch(()=>{}).then(syncNativeReminders);
    return()=>{cancelled=true;};
  },[authLoading,notificationsEnabled,user?.uid,tasks,habits,checkins,tasksLoaded,habitsLoaded,syncError,secondarySync.checkins,reminderDay,reminderRefresh,planReminder]);


  useEffect(()=>{const media=window.matchMedia('(prefers-color-scheme: dark)');const update=()=>setSystemDark(media.matches);media.addEventListener('change',update);return()=>media.removeEventListener('change',update);},[]);
  useEffect(()=>{const root=document.documentElement;root.classList.toggle('dark',dark);root.classList.toggle('kram-high-contrast',appearance.contrast);root.classList.toggle('kram-reduced-motion',appearance.motion);root.dataset.kramAccent=appearance.accent;root.dataset.kramSize=appearance.size;root.dataset.kramFont=appearance.font;try{localStorage.setItem('KRAM-appearance',JSON.stringify(appearance));localStorage.setItem('KRAM-theme',dark?'dark':'light');}catch(error){console.warn('Could not store appearance settings',error);}},[appearance,dark]);
  useEffect(() => { localStorage.setItem('KRAM-schedule-start',scheduleStart); localStorage.setItem('KRAM-schedule-end',scheduleEnd); },[scheduleStart,scheduleEnd]);
  useEffect(() => {
    if(!user) return;
    const metadata=(key:string)=>(pending:boolean,cached:boolean)=>setSyncMetadata(old=>old[key]?.pending===pending&&old[key]?.cached===cached?old:{...old,[key]:{pending,cached}});
    const extras=subscribeAccountExtras(user.uid,(records,cached)=>{
      if(activeAccountRef.current!==user.uid)return;
      setAccountExtras(records);if(!cached)setExtrasReady(true);
      const prefs=records.find(x=>x.recordType==='account-preferences')?.preferences;
      if(!prefs)return;
      setPersonalPrefs(old=>({...old,...(typeof prefs.name==='string'?{name:prefs.name.slice(0,32)}:{}),...(typeof prefs.greeting==='boolean'?{greeting:prefs.greeting}:{}),...(typeof prefs.encouragement==='boolean'?{encouragement:prefs.encouragement}:{}),...(typeof prefs.shloka==='boolean'?{shloka:prefs.shloka}:{})}));
      if(typeof prefs.name==='string'&&lastCloudName.current!==prefs.name){lastCloudName.current=prefs.name;setPersonalNameDraft(prefs.name.slice(0,32));}
      if(typeof prefs.gymTime==='string'&&/^\d{2}:\d{2}$/.test(prefs.gymTime))setGymTime(prefs.gymTime);
      if(Number.isInteger(prefs.wakeHour)&&prefs.wakeHour>=0&&prefs.wakeHour<=23)setWakeHour(prefs.wakeHour);
    },()=>{setExtrasReady(false);setPersonalPrefsError('Account preferences could not sync.');});
    const a=subscribePlannerTasks(user.uid,items=>{setTasks(items);setTasksLoaded(true);setSyncError('');},()=>{setTasksLoaded(false);setSyncError('Tasks could not sync. Check your internet connection and refresh the planner.');},metadata('tasks'));
    const mark=(key:string,status:'ready'|'error')=>setSecondarySync(prev=>prev[key]===status?prev:{...prev,[key]:status});
    const b=subscribePlannerHabits(user.uid,items=>{setHabits(items);setHabitsLoaded(true);mark('habits','ready');},()=>{setHabitsLoaded(false);mark('habits','error');},metadata('habits'));
    const c=subscribePlannerCheckins(user.uid,items=>{setCheckins(items);mark('checkins','ready');},undefined,()=>mark('checkins','error'),metadata('checkins'));
    const d=subscribePlannerBlocks(user.uid,items=>{setBlocks(items);mark('blocks','ready');},()=>mark('blocks','error'),metadata('blocks'));
    const work=subscribeInternshipTasks(user.uid,items=>{setInternshipTasks(items);setInternshipError('');mark('work','ready');},()=>{setInternshipError('Work could not sync. Check your internet connection.');mark('work','error');},metadata('work'));
    return () => {a();b();c();d();work();extras();};
  },[user]);

  const todaysTasks = useMemo(() => tasks.filter(t=>t.listKind!=='someday'&&(t.scheduledDate||t.dueDate)===selectedDate).sort((a,b)=>(a.dueTime||'').localeCompare(b.dueTime||'')),[tasks,selectedDate]);
  const entryToday=dateKey(clockNow);
  const entryReady=!!user&&tasksLoaded&&!syncError;
  const entryStreak=useMemo(()=>summarizeEntryStreak(entryReady?completedTaskDays(tasks,entryToday):[],entryToday),[entryReady,tasks,entryToday]);
  const doneCount = todaysTasks.filter(t=>t.completed).length;
  const completion = todaysTasks.length ? Math.round(doneCount/todaysTasks.length*100) : 0;
  const dailyHabits=habits.filter(h=>habitActiveOn(h,selectedDate));
  const todayCheckins = dailyHabits.filter(h=>checkins.some(c=>c.habitId===h.id&&c.date===selectedDate&&c.completed)).length;
  const week = useMemo(()=>Array.from({length:7},(_,i)=>{const d=new Date();d.setDate(d.getDate()-6+i);const key=dateKey(d);const day=tasks.filter(t=>t.listKind!=='someday'&&(t.scheduledDate||t.dueDate)===key);return {key,label:d.toLocaleDateString('en-IN',{weekday:'short'}),total:day.length,done:day.filter(t=>t.completed).length};}),[tasks,entryToday]);

  const openNewTask = (date='',kind:ListKind='todo') => {setTaskListKind(kind);setScheduleRequired(false);setEditing(null);setTitle('');setTaskColour('default');setTaskCategory('');setTaskPinned(false);setSubtaskDrafts([]);setSubtaskName('');setNotes('');setDueDate('');setScheduleDate(date||selectedDate);setDueTime('');setEndTime('');setDurationMinutes(30);setReminderMinutesBefore(-1);setPriority('Medium');setRepeat('none');setRepeatDays([1,3,5]);setTaskError('');setTaskOpen(true);};
  const openEditTask = (t:Task) => {setTaskListKind(t.listKind||'todo');setScheduleRequired(false);setEditing(t);setTitle(t.title);setTaskColour(validTaskColour(t.colour));setTaskCategory(t.category||'');setTaskPinned(!!t.pinned);setSubtaskDrafts((t.subtasks||[]).map(x=>({...x})));setSubtaskName('');setNotes(t.notes||'');setDueDate(t.dueDate||'');setScheduleDate(t.scheduledDate||(t.dueTime?t.dueDate:selectedDate)||selectedDate);setDueTime(t.dueTime||'');setEndTime(t.dueTime?minutesToTime(timeToMinutes(t.dueTime)+(t.durationMinutes||60)):'');setDurationMinutes(t.durationMinutes||60);setReminderMinutesBefore(t.reminderMinutesBefore??-1);setPriority(t.priority);setRepeat(t.repeat||'none');setRepeatDays(t.repeatDays?.length?t.repeatDays:[1,3,5]);setTaskError('');setTaskOpen(true);};
  const duplicateTask=(t:Task)=>{openNewTask(selectedDate,t.listKind||'todo');setTitle(t.title);setNotes(t.notes||'');setPriority(t.priority);setTaskColour(validTaskColour(t.colour));setTaskCategory(t.category||'');setSubtaskDrafts((t.subtasks||[]).map(x=>({...x,id:crypto.randomUUID(),done:false})));};
  const openTaskSchedule = (t:Task) => {if(t.completed||t.listKind==='someday')return;openEditTask(t);setScheduleDate(t.scheduledDate||selectedDate);setScheduleRequired(true);};
  const moveToTodo = async(t:Task)=>{if(movingTaskId||t.listKind!=='someday'||t.completed)return;setMovingTaskId(t.id);setListError('');try{await updatePlannerTask(t.id,{listKind:'todo',dueDate:'',scheduledDate:'',dueTime:'',reminderMinutesBefore:null,repeat:'none'});setListView('todo');setTaskQuery('');setPriorityFilter('All');showMomentumToast('Moved to your to-do list');}catch(error){console.error(error);setListError('Could not move this item. Please try again.');}finally{setMovingTaskId(null);}};
  const saveTask = async (e:FormEvent) => {
    e.preventDefault();
    if (savingTask) return;
    if (!user) { setTaskError('You are signed out. Please sign in again.'); return; }
    if (!title.trim()) { setTaskError('Please enter a name.'); return; }
    if(subtaskName.trim()&&subtaskDrafts.length>=30){setTaskError('A checklist can have up to 30 items.');return;}
    const extras={colour:taskColour,category:taskCategory.trim().slice(0,40),pinned:taskPinned,subtasks:[...subtaskDrafts,...(subtaskName.trim()?[{id:crypto.randomUUID(),title:subtaskName.trim().slice(0,120),done:false}]:[])].map(x=>({...x,title:x.title.trim()})).filter(x=>x.title)};
    if(taskListKind==='someday'){
      setSavingTask(true);setTaskError('');
      try{const payload={...extras,title:title.trim(),notes:notes.trim(),listKind:'someday',dueDate:'',scheduledDate:'',dueTime:'',reminderMinutesBefore:null,priority:'Medium',repeat:'none',completed:editing?.completed||false};if(editing)await updatePlannerTask(editing.id,payload,true);else await createPlannerTask(user.uid,payload);setListView('someday');setTaskQuery('');setPriorityFilter('All');setTab('tasks');setTaskOpen(false);}catch(error){console.error(error);setTaskError('Could not save this idea. Please try again.');}finally{setSavingTask(false);}return;
    }
    if(scheduleRequired&&!dueTime){setTaskError('Choose a start and end time to schedule this to-do.');return;}
    if(repeat==='custom'&&!repeatDays.length){setTaskError('Choose at least one repeat day.');return;}
    if (repeat!=='none'&&!dueDate) { setTaskError('Choose a start date for a repeating task.'); return; }
    if (!!dueTime !== !!endTime) { setTaskError('Enter both a start time and an end time.'); return; }
    const calculatedDuration=dueTime&&endTime?timeToMinutes(endTime)-timeToMinutes(dueTime):0;
    if (dueTime && calculatedDuration<=0) { setTaskError('End time must be later than start time.'); return; }
    const plannedDate=dueTime?(scheduleDate||selectedDate):'';
    if (dueTime && !plannedDate) { setTaskError('Choose the day for this task.'); return; }
    if (dueTime) {
      const start = timeToMinutes(dueTime);
      const finish = start + calculatedDuration;
      const matchingBlocks = blocks.filter(b => commitmentOccursOn(b,plannedDate));
      const overlapsClass = matchingBlocks.some(b =>
        timeIntervalsOverlap(start,finish,timeToMinutes(b.startTime),timeToMinutes(b.endTime))
      );
      const overlapsTask = tasks.some(t =>
        t.id !== editing?.id &&
        t.listKind!=='someday' &&
        !t.completed &&
        (t.scheduledDate||t.dueDate) === plannedDate &&
        !!t.dueTime &&
        timeIntervalsOverlap(start,finish,timeToMinutes(t.dueTime),timeToMinutes(t.dueTime)+(t.durationMinutes||60))
      );
      if (overlapsClass || overlapsTask) {
        setTaskError(overlapsClass
          ? 'This time overlaps a class or commitment. Choose a free time.'
          : 'This time overlaps another task. Choose a free time.');
        return;
      }
    }
    setSavingTask(true);
    setTaskError('');
    try {
      const payload={...extras,listKind:'todo',title:title.trim(),notes:notes.trim(),dueDate:dueDate||'',scheduledDate:plannedDate,dueTime:dueTime||'',...(dueTime?{durationMinutes:calculatedDuration}:{}),reminderMinutesBefore:dueTime&&reminderMinutesBefore>=0?reminderMinutesBefore:null,priority,repeat,repeatDays:repeat==='custom'?repeatDays:[],completed:editing?.completed||false};
      if(editing) await updatePlannerTask(editing.id,payload,true);
      else await createPlannerTask(user.uid,payload);
      if(tab==='tasks'){setListView('todo');setTaskQuery('');setPriorityFilter('All');}
      if(scheduleRequired)showMomentumToast('Added to your planner');
      setTaskOpen(false);
    } catch (err) {
      console.error('KRAM task save failed:', err);
      const message = err instanceof Error ? err.message : String(err);
      setTaskError(message.includes('permission')?'Could not save this task. Check your account access.':'Could not save this task. Check your connection and try again.');
    } finally {
      setSavingTask(false);
    }
  };
  const recurrenceAttempts=useRef(new Set<string>());
  const ensureNextOccurrence=async(t:Task)=>{
    if(!t.repeat||t.repeat==='none'||!t.dueDate||t.listKind==='someday'||activeAccountRef.current!==t.userId)return false;
    const nextDate=nextRepeatDate(t.dueDate,t.repeat,t.repeatDays);
    if(t.lastGeneratedDate===nextDate)return false;
    const start=t.dueTime?timeToMinutes(t.dueTime):0,end=start+(t.durationMinutes||60);
    const conflict=!!t.dueTime&&(end>=1440||blocks.some(b=>commitmentOccursOn(b,nextDate)&&timeIntervalsOverlap(start,end,timeToMinutes(b.startTime),timeToMinutes(b.endTime)))||tasks.some(x=>!x.completed&&x.listKind!=='someday'&&!!x.dueTime&&(x.scheduledDate||x.dueDate)===nextDate&&timeIntervalsOverlap(start,end,timeToMinutes(x.dueTime),timeToMinutes(x.dueTime)+(x.durationMinutes||60))));
    return createRecurringPlannerOccurrence(t.id,t.userId,nextDate,{title:t.title,notes:t.notes||'',colour:validTaskColour(t.colour),category:t.category||'',pinned:!!t.pinned,subtasks:(t.subtasks||[]).map(x=>({...x,done:false})),listKind:'todo',dueDate:nextDate,scheduledDate:conflict||!t.dueTime?'':nextDate,dueTime:conflict?'':t.dueTime||'',durationMinutes:t.durationMinutes||60,reminderMinutesBefore:!conflict&&t.dueTime?t.reminderMinutesBefore??null:null,priority:t.priority,repeat:t.repeat,repeatDays:t.repeatDays||[],completed:false});
  };
  // Generate the next occurrence even if today's task was missed. Existing transactional
  // IDs prevent duplicates across devices. Bound catch-up per account/day to avoid runaway writes.
  useEffect(()=>{recurrenceAttempts.current.clear();},[user?.uid,entryToday,online]);
  useEffect(()=>{
    if(!user||!online||cachedData||pendingWrites||!tasksLoaded||secondarySync.blocks!=='ready'||syncError)return;
    const pending=tasks.filter(t=>t.userId===user.uid&&t.listKind!=='someday'&&t.repeat&&t.repeat!=='none'&&t.dueDate&&t.dueDate<=entryToday&&!t.lastGeneratedDate&&!recurrenceAttempts.current.has(t.id));
    if(!pending.length||recurrenceAttempts.current.size>=60)return;
    const t=pending[0];recurrenceAttempts.current.add(t.id);
    void ensureNextOccurrence(t).catch(error=>{console.error('Recurring task sync failed',error);setSmartMessage('A recurring task could not sync. Reconnect or reload to retry.');});
  },[user?.uid,online,cachedData,pendingWrites,tasksLoaded,secondarySync.blocks,syncError,tasks,entryToday,blocks]);
  const toggleTask = async (t:Task) => {
    if(taskCompletionBusy.current.has(t.id))return;
    taskCompletionBusy.current.add(t.id);
    try{
    setSmartMessage('');
    const nextCompleted=!t.completed;
    const completedAt=nextCompleted?new Date().toISOString():null;
    setTasks(current=>current.map(item=>item.id===t.id?{...item,completed:nextCompleted,completedAt}:item));
    try {
      await updatePlannerTask(t.id,{completed:nextCompleted,completedAt});
    } catch(error) {
      setTasks(current=>current.map(item=>item.id===t.id?{...item,completed:t.completed,completedAt:t.completedAt}:item));
      console.error('KRAM task completion update failed:',error);
      setSmartMessage('Could not update this task. Please check your connection and try again.');
      return;
    }
    if(nextCompleted){
      triggerKramHaptic(vibrationEnabled,'success');
      showMomentumToast('Task completed',(!t.repeat||t.repeat==='none')?async()=>{if(activeAccountRef.current!==t.userId)return;try{await updatePlannerTask(t.id,{completed:false,completedAt:t.completedAt??null});showMomentumToast('Task reopened');}catch{showMomentumToast('Could not reopen task. Try again.');}}:undefined);
    }
    if(nextCompleted&&online&&t.listKind!=='someday'&&t.repeat&&t.repeat!=='none'&&t.dueDate){
      try{await ensureNextOccurrence(t);}
      catch(error){console.error('KRAM recurring task creation failed:',error);setSmartMessage('Task completed, but its next occurrence could not sync. Reopen KRAM when connected.');}
    }
    }finally{taskCompletionBusy.current.delete(t.id);}
  };
  const parsedQuick=useMemo(()=>parseQuickTask(quickTaskTitle),[quickTaskTitle]);
  const saveQuickTask = async (e:FormEvent) => {
    e.preventDefault();
    if (!user || !quickTaskTitle.trim() || quickTaskSaving) return;
    setQuickTaskSaving(true);
    setQuickTaskError('');
    try {
      const day=quickAddOpen?quickAddDate:selectedDate;
      const someday=quickAddOpen?quickAddSomeday:tab!=='today';
      const parsed=!someday?parsedQuick:{title:quickTaskTitle.trim(),time:'',duration:0};
      if(parsed.time){
        const start=timeToMinutes(parsed.time),finish=start+parsed.duration;
        const blocked=blocks.some(b=>(commitmentOccursOn(b,day))&&timeIntervalsOverlap(start,finish,timeToMinutes(b.startTime),timeToMinutes(b.endTime)));
        const occupied=tasks.some(t=>!t.completed&&t.listKind!=='someday'&&(t.scheduledDate||t.dueDate)===day&&t.dueTime&&timeIntervalsOverlap(start,finish,timeToMinutes(t.dueTime),timeToMinutes(t.dueTime)+(t.durationMinutes||60)));
        if(finish>=1440||blocked||occupied){setQuickTaskError(finish>=1440?'Choose a time that finishes before midnight.':'That time is occupied. Try a different time.');return;}
      }
      await createPlannerTask(user.uid,{listKind:someday?'someday':'todo',title:parsed.title,notes:'',dueDate:someday?'':day,scheduledDate:parsed.time?day:'',dueTime:parsed.time,...(parsed.time?{durationMinutes:parsed.duration}:{}),priority:'Medium',completed:false});
      if(tab==='tasks'){setTaskQuery('');setPriorityFilter('All');}
      setQuickTaskTitle('');
      if(quickAddOpen){setQuickAddOpen(false);showMomentumToast(someday?'Saved to Someday':'Task added');}
    } catch (err) {
      console.error('KRAM quick task save failed:',err);
      setQuickTaskError('Could not add task. Please try again.');
    } finally {
      setQuickTaskSaving(false);
    }
  };

  useEffect(()=>{localStorage.setItem('KRAM-wake-hour',String(wakeHour));},[wakeHour]);
  useEffect(()=>{localStorage.setItem('KRAM-gym-time',gymTime);},[gymTime]);
  const activeBlocks = useMemo(()=>blocks.filter(b=>commitmentOccursOn(b,selectedDate)),[blocks,selectedDate]);
  const saveBlock = async (e:FormEvent) => {
    e.preventDefault();setBlockError('');
    if(!user||!blockTitle.trim()){setBlockError('Enter a name for this commitment.');return;}
    if(timeToMinutes(blockEnd)<=timeToMinutes(blockStart)){setBlockError('End time must be later than start time.');return;}
    if(blockRepeat==='weekly'&&!blockDays.length){setBlockError('Choose at least one day.');return;}
    const newStart=timeToMinutes(blockStart),newEnd=timeToMinutes(blockEnd);
    const overlapsExisting=blocks.some(existing=>{
      if(existing.id===editingBlock?.id)return false;
      const existingStart=timeToMinutes(existing.startTime),existingEnd=timeToMinutes(existing.endTime);
      if(newStart>=existingEnd||newEnd<=existingStart)return false;
      if(blockRepeat==='once'&&existing.repeat==='once')return blockDate===existing.date;
      if(blockRepeat==='weekly'&&existing.repeat==='weekly')return blockDays.some(day=>existing.days.includes(day));
      if(blockRepeat==='once'&&existing.repeat==='weekly')return commitmentOccursOn(existing,blockDate);
      if(blockRepeat==='weekly'&&existing.repeat==='once')return blockDays.includes(new Date((existing.date||'')+'T12:00:00').getDay());
      return false;
    });
    if(overlapsExisting){setBlockError('This time overlaps another commitment. Choose a different time or day.');return;}
    const candidate={repeat:blockRepeat,days:blockDays,date:blockDate,startTime:blockStart,endTime:blockEnd,excludedDates:editingBlock?.excludedDates};
    const conflictingTask=tasks.find(t=>commitmentConflictsWithTask(candidate,t,todayKey()));
    if(conflictingTask){setBlockError('This commitment overlaps '+conflictingTask.title+'. Move that task or choose another time.');return;}
    try{const payload={title:blockTitle.trim(),startTime:blockStart,endTime:blockEnd,repeat:blockRepeat,days:blockRepeat==='weekly'?blockDays:[],date:blockRepeat==='once'?blockDate:''};if(editingBlock) await updatePlannerBlock(editingBlock.id,payload,true);else await createPlannerBlock(user.uid,payload);setBlockOpen(false);setBlockTitle('');setEditingBlock(null);}
    catch(error){console.error(error);setBlockError('Could not save. Check your connection and Firebase permissions.');}
  };
  const openBlockForm=()=>{setEditingBlock(null);setBlockTitle('');setBlockStart('09:00');setBlockEnd('10:00');setBlockRepeat('weekly');setBlockDate(selectedDate);setBlockDays([1,2,3,4,5]);setBlockError('');setBlockOpen(true);};
  const openEditBlock=(block:ScheduleBlock)=>{setEditingBlock(block);setBlockTitle(block.title);setBlockStart(block.startTime);setBlockEnd(block.endTime);setBlockRepeat(block.repeat);setBlockDate(block.date||selectedDate);setBlockDays(block.days||[]);setBlockError('');setBlockOpen(true);};
  const requestDelete=(target:NonNullable<typeof deleteTarget>)=>{if(deletingRef.current||undoBusyRef.current)return;setDeleteScope('one');setDeleteError('');if(!target.recurring&&!/(?:_\d{4}-\d{2}-\d{2})$/.test(target.id)){void confirmDelete(target);return;}setDeleteTarget(target);};
  const closeDelete=()=>{if(!deletingRef.current)setDeleteTarget(null);};
  const handleDeleteTask=(id:string)=>{const task=tasks.find(t=>t.id===id);if(!task)return;requestDelete({id,kind:task.listKind==='someday'?'idea':'task',title:task.title,recurring:!!task.repeat&&task.repeat!=='none'});};
  const confirmDelete=async(immediate?:NonNullable<typeof deleteTarget>)=>{
    const target=immediate||deleteTarget;if(!target||!user||deletingRef.current||undoBusyRef.current)return;
    if(!online){setDeleteError('Connect to the internet before deleting.');showMomentumToast('Connect to delete safely');return;}
    const uid=user.uid;deletingRef.current=true;setDeleteBusy(true);setDeleteError('');
    try{
      let undoItem:DeletedPlannerTask|DeletedPlannerRoutine|undefined;
      if(target.kind==='commitment'&&target.recurring&&deleteScope==='one'&&target.occurrenceDate){const block=blocks.find(b=>b.id===target.id);if(!block)throw new Error('Commitment unavailable');await updatePlannerBlock(block.id,{excludedDates:[...new Set([...(block.excludedDates||[]),target.occurrenceDate])]});setDeleteTarget(null);showMomentumToast('Commitment removed for this day',async()=>{if(activeAccountRef.current!==uid)return;try{await updatePlannerBlock(block.id,{excludedDates:block.excludedDates||[]});showMomentumToast('Commitment restored');}catch{showMomentumToast('Could not restore commitment.');}});return;}
      if(target.kind==='habit'||target.kind==='commitment')undoItem=await deletePlannerRoutineWithUndo(target.id,uid,target.kind);
      else if(target.kind==='internship')undoItem=await deletePlannerTaskWithUndo(target.id,uid);
      else if(!immediate&&target.recurring&&deleteScope==='series'){
        const task=tasks.find(t=>t.id===target.id);
        const root=tasks.filter(t=>target.id.startsWith(t.id+'_')&&t.repeat&&t.repeat!=='none').sort((a,b)=>a.id.length-b.id.length)[0]||task;
        const rootId=(root?.id||target.id).replace(/(?:_\d{4}-\d{2}-\d{2})+$/,'');
        await deletePlannerTaskSeries(user.uid,rootId);
      }else if(target.recurring||/(?:_\d{4}-\d{2}-\d{2})$/.test(target.id)){const task=tasks.find(t=>t.id===target.id);if(task?.repeat&&task.repeat!=='none')await ensureNextOccurrence(task);await deletePlannerTask(target.id);}
      else undoItem=await deletePlannerTaskWithUndo(target.id,uid);
      if(activeAccountRef.current===uid){setDeleteTarget(null);setMomentumToast('');triggerKramHaptic(vibrationEnabled,'light');setDeletionNotice({uid,message:target.kind==='internship'?'Work deleted':target.kind==='idea'?'Idea deleted':target.kind==='habit'?'Habit deleted':target.kind==='commitment'?'Commitment deleted':target.recurring&&deleteScope==='series'?'Series deleted':'To-do deleted',item:undoItem});}
    }catch(error){console.error('KRAM delete failed',error);setDeleteError('Could not delete this item. Please try again.');if(immediate)showMomentumToast('Could not delete this item. Try again.');}
    finally{deletingRef.current=false;setDeleteBusy(false);}
  };
  const undoDeletion=async()=>{const notice=deletionNotice;if(!notice?.item||undoBusyRef.current||activeAccountRef.current!==notice.uid)return;undoBusyRef.current=true;setUndoBusy(true);try{if('kind' in notice.item)await restoreDeletedPlannerRoutine(notice.item);else await restoreDeletedPlannerTask(notice.item);if(activeAccountRef.current===notice.uid)setDeletionNotice({uid:notice.uid,message:'Item restored'});}catch(error){console.error('KRAM undo failed',error);if(activeAccountRef.current===notice.uid)setDeletionNotice({...notice,message:'Could not restore. Try again.'});}finally{undoBusyRef.current=false;setUndoBusy(false);}};
  const openInternshipForm=(task?:Task,requireDeadline=tab==='internship-deadlines')=>{setWorkDeadlineRequired(!task&&requireDeadline);setInternshipError('');setInternshipEditing(task||null);setInternshipTitle(task?.title||'');setInternshipNotes(task?.notes||'');setInternshipDeadline(task?.dueDate||'');setInternshipPriority(task?.priority||'Medium');setInternshipFormOpen(true);};
  const saveQuickWork=async(e:FormEvent)=>{e.preventDefault();if(!user||!workQuickTitle.trim()||workQuickBusy)return;setWorkQuickBusy(true);setInternshipError('');try{await createInternshipTask(user.uid,{title:workQuickTitle.trim(),notes:'',dueDate:'',priority:'Medium',completed:false});setWorkQuickTitle('');setInternshipSearch('');setInternshipFilter('Open');}catch(error){console.error(error);setInternshipError('Could not add work. Please try again.');}finally{setWorkQuickBusy(false);}};
  const saveInternshipTask=async(e:FormEvent)=>{e.preventDefault();if(!user||internshipSaving)return;if(!internshipTitle.trim()){setInternshipError('Enter a name for your work.');return;}if(!internshipEditing&&workDeadlineRequired&&!internshipDeadline){setInternshipError('Choose a deadline.');return;}setInternshipSaving(true);setInternshipError('');const payload={title:internshipTitle.trim(),notes:internshipNotes.trim(),dueDate:internshipDeadline||'',priority:internshipPriority,completed:internshipEditing?.completed||false};try{if(internshipEditing)await updateInternshipTask(internshipEditing.id,payload,true);else await createInternshipTask(user.uid,payload);setInternshipSearch('');setInternshipFilter(internshipEditing?.completed?'All':'Open');setInternshipFormOpen(false);if(!internshipEditing&&tab==='internship')setTab(workDeadlineRequired?'internship-deadlines':'internship-todo');if(!internshipEditing&&workDeadlineRequired&&!internshipDeadline)setTab('internship-todo');}catch(error){console.error('KRAM internship task save failed',error);setInternshipError('Could not save work. Check your connection and try again.');}finally{setInternshipSaving(false);}};
  const toggleInternshipTask=async(task:Task)=>{if(workCompletionBusy.current.has(task.id))return;workCompletionBusy.current.add(task.id);setWorkPending(p=>[...p,task.id]);setInternshipError('');try{await updateInternshipTask(task.id,{completed:!task.completed},!task.completed);showMomentumToast(task.completed?'Work reopened':'Work completed');}catch(error){console.error(error);setInternshipError('Could not update this internship task. Please try again.');}finally{workCompletionBusy.current.delete(task.id);setWorkPending(p=>p.filter(id=>id!==task.id));}};
  const removeInternshipTask=(task:Task)=>requestDelete({id:task.id,kind:'internship',title:task.title});
  const handleDeleteHabit=(id:string)=>{const habit=habits.find(h=>h.id===id);if(habit)requestDelete({id,kind:'habit',title:habit.name});};
  const handleDeleteBlock=(id:string)=>{const block=blocks.find(b=>b.id===id);if(block)requestDelete({id,kind:'commitment',title:block.title,recurring:block.repeat==='weekly',occurrenceDate:selectedDate});};
  const toggleBlockDay=(day:number)=>setBlockDays(current=>current.includes(day)?current.filter(d=>d!==day):[...current,day].sort());
  const openNewTaskAt=(time:string)=>{openNewTask(selectedDate);setDueTime(time);setEndTime(minutesToTime(Math.min(1439,timeToMinutes(time)+30)));};
  const placeTaskAt=async(taskId:string,time:string)=>{
    const task=tasks.find(t=>t.id===taskId);if(!task||task.completed||task.listKind==='someday')return;
    const start=timeToMinutes(time),finish=start+(task.durationMinutes||30);
    const blocked=activeBlocks.some(x=>timeIntervalsOverlap(start,finish,timeToMinutes(x.startTime),timeToMinutes(x.endTime)));
    const occupied=todaysTasks.some(x=>!x.completed&&x.id!==taskId&&!!x.dueTime&&timeIntervalsOverlap(start,finish,timeToMinutes(x.dueTime),timeToMinutes(x.dueTime)+(x.durationMinutes||60)));
    if(finish>=1440){setSmartMessage('This task would finish after midnight. Choose an earlier time.');setDragTaskId('');return;}
    if(blocked||occupied){setSmartMessage('That slot overlaps another commitment. Choose another hour.');setDragTaskId('');return;}
    try{await updatePlannerTask(taskId,{scheduledDate:selectedDate,dueTime:time,durationMinutes:task.durationMinutes||30});setPlacePicker(null);setSmartMessage('');showMomentumToast('Task scheduled',async()=>{if(activeAccountRef.current!==task.userId)return;try{await updatePlannerTask(task.id,{scheduledDate:task.scheduledDate||'',dueTime:task.dueTime||'',durationMinutes:task.durationMinutes||30});showMomentumToast('Schedule restored');}catch{showMomentumToast('Could not restore schedule. Try again.');}});}
    catch(error){console.error(error);setSmartMessage('Could not move this task. Please try again.');}
    setDragTaskId('');
  };
  const dropHourAt=(x:number,y:number)=>{const timeline=timelineRef.current;if(!timeline)return null;const bounds=timeline.getBoundingClientRect();if(x<bounds.left||x>bounds.right||y<bounds.top||y>bounds.bottom)return null;const hours=Array.from(timeline.querySelectorAll<HTMLElement>('.timetable-hour'));const hour=hours.findIndex(row=>{const rect=row.getBoundingClientRect();return y>=rect.top&&y<rect.bottom;});return hour>=0?hour:null;};
  const startTouchPlacement=(event:ReactPointerEvent<HTMLButtonElement>,task:Task)=>{if(event.pointerType!=='touch'||task.completed)return;event.preventDefault();event.stopPropagation();cancelPlannerHold();event.currentTarget.setPointerCapture(event.pointerId);suppressPlaceClick.current=false;touchPlacementRef.current={id:task.id,pointer:event.pointerId,x:event.clientX,y:event.clientY,originX:event.clientX,originY:event.clientY,hour:null,moved:false};};
  const moveTouchPlacement=(event:ReactPointerEvent<HTMLButtonElement>)=>{const drag=touchPlacementRef.current;if(!drag||drag.pointer!==event.pointerId)return;event.preventDefault();drag.x=event.clientX;drag.y=event.clientY;if(!drag.moved&&Math.hypot(drag.x-drag.originX,drag.y-drag.originY)<8)return;drag.moved=true;const timeline=timelineRef.current;if(timeline){const b=timeline.getBoundingClientRect();if(drag.y>b.top&&drag.y<b.top+36)timeline.scrollTop-=20;else if(drag.y<b.bottom&&drag.y>b.bottom-36)timeline.scrollTop+=20;}drag.hour=dropHourAt(drag.x,drag.y);setTouchPlacement({id:drag.id,x:drag.x,y:drag.y,hour:drag.hour});};
  const finishTouchPlacement=(event:ReactPointerEvent<HTMLButtonElement>,cancelled=false)=>{const drag=touchPlacementRef.current;if(!drag||drag.pointer!==event.pointerId)return;touchPlacementRef.current=null;setTouchPlacement(null);if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);if(cancelled)return;event.preventDefault();suppressPlaceClick.current=true;setTimeout(()=>{suppressPlaceClick.current=false;},350);setPlannerToolsOpen(false);setPlacePicker(drag.id);if(drag.moved&&drag.hour!==null)void placeTaskAt(drag.id,minutesToTime(drag.hour*60));else timelineRef.current?.scrollIntoView({block:'start'});};
  const copyDaySchedule=async()=>{if(!user||copyDayBusy)return;setCopyDayError('');if(!copyDayDate||copyDayDate===selectedDate){setCopyDayError('Choose a different day.');return;}if(!tasksLoaded||!allSyncReady||hasSyncIssue||!online){setCopyDayError('Connect and sync before copying.');return;}const source=todaysTasks.filter(t=>!!t.dueTime&&!t.completed);if(!source.length||source.length>100){setCopyDayError('Choose a day with 1–100 unfinished scheduled tasks.');return;}const occupied=[...tasks.filter(t=>t.listKind!=='someday'&&!t.completed&&!!t.dueTime&&(t.scheduledDate||t.dueDate)===copyDayDate).map(t=>({start:timeToMinutes(t.dueTime!),end:timeToMinutes(t.dueTime!)+(t.durationMinutes||60)})),...blocks.filter(b=>commitmentOccursOn(b,copyDayDate)).map(b=>({start:timeToMinutes(b.startTime),end:timeToMinutes(b.endTime)}))];for(const t of source){const start=timeToMinutes(t.dueTime!),end=start+(t.durationMinutes||30);if(end>=1440||occupied.some(x=>timeIntervalsOverlap(start,end,x.start,x.end))){setCopyDayError('Cannot copy: '+t.title+' conflicts with the destination. Choose another day.');return;}occupied.push({start,end});}setCopyDayBusy(true);try{await copyPlannerTasks(user.uid,source.map(t=>({title:t.title,notes:t.notes||'',priority:t.priority,colour:validTaskColour(t.colour),category:t.category||'',pinned:false,subtasks:(t.subtasks||[]).map(x=>({...x,done:false})),listKind:'todo',dueDate:'',scheduledDate:copyDayDate,dueTime:t.dueTime!,durationMinutes:t.durationMinutes||30,repeat:'none',reminderMinutesBefore:null,completed:false})));setCopyDayOpen(false);setSelectedDate(copyDayDate);showMomentumToast('Copied '+source.length+' scheduled tasks');}catch(error){console.error(error);setCopyDayError('Could not copy the schedule. Try again.');}finally{setCopyDayBusy(false);}};
  const readRestoreFile=async(file:File|undefined)=>{if(!file||!user)return;const uid=user.uid;setRestoreText('');setRestorePreview(null);setRestoreMessage('');if(file.size>8_000_000){setRestoreMessage('Backup exceeds the 8 MB limit.');return;}if(!online||pendingWrites||cachedData){setRestoreMessage('Connect and finish syncing before restoring.');return;}setRestoreBusy(true);try{const raw=await file.text();const preview=await previewPlannerRestore(uid,raw);if(activeAccountRef.current!==uid)return;setRestoreText(raw);setRestorePreview(preview);}catch(error){if(activeAccountRef.current===uid)setRestoreMessage(error instanceof Error?error.message:'Invalid backup.');}finally{setRestoreBusy(false);}};
  const performRestore=async()=>{if(!user||!restoreText||!restorePreview?.missing||restoreBusy||!online||pendingWrites||cachedData)return;const uid=user.uid;setRestoreBusy(true);setRestoreMessage('');try{const count=await restoreMissingPlannerData(uid,restoreText);if(activeAccountRef.current!==uid)return;setRestoreText('');setRestorePreview(null);setRestoreMessage(count+' missing records restored. Existing records were skipped.');}catch(error){if(activeAccountRef.current===uid)setRestoreMessage('Restore stopped. Some records may already be restored. Choose the backup again to retry missing records.');}finally{setRestoreBusy(false);}};
  const prepareBackup=async()=>{if(!user||backupBusy)return;const uid=user.uid;setBackupBusy(true);setBackupMessage('');setBackupText('');try{const data=await exportPlannerData(uid);if(activeAccountRef.current!==uid)return;setBackupText(JSON.stringify(data,null,2));setBackupMessage('Server data exported. This file contains private planner entries. Keep it somewhere safe.');}catch(error){console.error(error);if(activeAccountRef.current===uid)setBackupMessage('Could not read the server data. Connect and try again.');}finally{setBackupBusy(false);}};
  const downloadBackup=async()=>{if(!backupText)return;const file=new File([backupText],'KRAM-backup-'+todayKey()+'.json',{type:'application/json'});if(Capacitor.isNativePlatform()){try{if(navigator.canShare?.({files:[file]})){await navigator.share({files:[file],title:'KRAM backup'});return;}}catch(error){if(error instanceof Error&&error.name==='AbortError')return;}setBackupMessage('File sharing is unavailable on this device. Select and copy the JSON below.');return;}const url=URL.createObjectURL(file);const link=document.createElement('a');link.href=url;link.download=file.name;link.click();window.setTimeout(()=>URL.revokeObjectURL(url),30000);};
  const changeBulkPin=async(pinned:boolean)=>{if(!user||bulkBusy)return;const ids=selectedTaskIds.filter(id=>tasks.some(t=>t.id===id&&t.userId===user.uid)).slice(0,100);if(!ids.length)return;setBulkBusy(true);try{await pinPlannerTasks(user.uid,ids,pinned);setSelectedTaskIds([]);setBulkMode(false);showMomentumToast(pinned?'Selected items pinned':'Selected items unpinned');}catch(error){console.error(error);setListError('Could not update selection.');}finally{setBulkBusy(false);}};
  const scheduleTasks=async()=>{
    if(!user||scheduling)return;
    const pending=tasks.filter(t=>t.listKind!=='someday'&&!t.completed&&!t.dueTime&&(!t.scheduledDate)&&(!t.dueDate||t.dueDate>=selectedDate)).sort((x,y)=>priorityRank(x.priority)-priorityRank(y.priority)||x.createdAt.localeCompare(y.createdAt));
    if(!pending.length){setSmartMessage('No unscheduled tasks for this date. Add a task without a start time first.');return;}
    const dayStart=Math.max(timeToMinutes(scheduleStart),selectedDate===todayKey()?new Date().getHours()*60+new Date().getMinutes()+1:0);
    const dayEnd=timeToMinutes(scheduleEnd);
    if(dayEnd<=dayStart){setSmartMessage('Your scheduling end time must be later than the start time.');return;}
    const occupied=[
      ...activeBlocks.map(x=>({start:timeToMinutes(x.startTime),end:timeToMinutes(x.endTime)})),
      ...todaysTasks.filter(t=>!t.completed&&!!t.dueTime).map(t=>({start:timeToMinutes(t.dueTime!),end:timeToMinutes(t.dueTime!)+(t.durationMinutes||60)}))
    ].sort((a,b)=>a.start-b.start);
    const planned:{task:Task;start:number}[]=[];
    for(const task of pending){
      const duration=task.durationMinutes||60;
      let candidate=dayStart;
      const busy=[...occupied,...planned.map(p=>({start:p.start,end:p.start+(p.task.durationMinutes||60)}))].sort((a,b)=>a.start-b.start);
      for(const slot of busy){
        if(candidate+duration<=slot.start)break;
        if(candidate<slot.end&&candidate+duration>slot.start)candidate=slot.end;
      }
      if(candidate+duration<=dayEnd)planned.push({task,start:candidate});
    }
    if(!planned.length){setSmartMessage('No free time available between '+displayTime(scheduleStart)+' and '+displayTime(scheduleEnd)+'.');return;}
    setScheduling(true);setSmartMessage('');
    try{
      for(const item of planned)await updatePlannerTask(item.task.id,{scheduledDate:selectedDate,dueTime:minutesToTime(item.start),durationMinutes:item.task.durationMinutes||60});
      const remaining=pending.length-planned.length;
      setSmartMessage(planned.length+' task(s) scheduled'+(remaining?'. '+remaining+' task(s) did not fit in your available time.':' successfully.'));
    }catch(error){console.error(error);setSmartMessage('Some tasks could not be saved. Please check your connection and try again.');}
    finally{setScheduling(false);}
  };
  const scheduledTasks=useMemo(()=>todaysTasks.filter(t=>!t.completed&&!!t.dueTime),[todaysTasks]);
  const overdueTasks=useMemo(()=>tab==='schedule'?tasks.filter(t=>isTaskOverdue(t,selectedDate,clockNow)).sort((a,b)=>(a.dueDate||'').localeCompare(b.dueDate||'')||(a.dueTime||'').localeCompare(b.dueTime||'')):[],[tasks,selectedDate,clockNow,tab]);
  const overdueTaskIds=useMemo(()=>new Set(overdueTasks.map(t=>t.id)),[overdueTasks]);
  const unscheduledTasks=useMemo(()=>tab==='schedule'?tasks.filter(t=>t.listKind!=='someday'&&!t.completed&&!t.dueTime&&!t.scheduledDate&&(!t.dueDate||t.dueDate>=selectedDate)&&!overdueTaskIds.has(t.id)):[],[tasks,selectedDate,overdueTaskIds,tab]);
  const scheduleConflicts=useMemo(()=>{if(tab!=='schedule')return [];let maxEnd=-1;return scheduledTasks.filter(task=>{const start=timeToMinutes(task.dueTime!);const conflict=start<maxEnd;maxEnd=Math.max(maxEnd,start+(task.durationMinutes||60));return conflict;});},[scheduledTasks,tab]);
  const openHabitForm=(template?:{name:string;emoji:string;target?:string;unit?:string})=>{setEditingHabit(null);setHabitName(template?.name||'');setHabitStartDate(todayKey());setHabitEndDate('');setHabitHasEnd(false);setHabitEmoji(template?.emoji||'✦');setHabitGoalType('build');const quantity=!!template?.target&&quantityHabitUnits.includes(template?.unit||'');setHabitTrackingType(quantity?'measurable':'check');setHabitTarget(quantity?template?.target||'':'');setHabitUnit(quantity?template?.unit||'litres':'litres');setHabitReminderTime('');setHabitReminderMinutesBefore(10);setHabitAllowedSkips(1);setHabitError('');setHabitOpen(true);};
  const openEditHabit=(h:Habit)=>{setEditingHabit(h);setHabitName(h.name);setHabitEmoji(h.emoji||'✦');setHabitGoalType(h.goalType==='quit'?'quit':'build');setHabitStartDate(habitStarts(h)||todayKey());setHabitHasEnd(!!h.endDate);setHabitEndDate(h.endDate||'');setHabitTrackingType(isQuantityHabit(h)?'measurable':'check');setHabitTarget(isQuantityHabit(h)?String(h.targetValue||''):'');setHabitUnit(isQuantityHabit(h)?h.unit||'litres':'litres');setHabitReminderTime(h.reminderTime||'');setHabitReminderMinutesBefore(h.reminderMinutesBefore??10);setHabitAllowedSkips(h.allowedSkipsPerWeek??1);setHabitError('');setHabitOpen(true);};
  const toggleHabitArchive=async(h:Habit)=>{if(!user||h.userId!==user.uid||habitArchiveBusy.current.has(h.id))return;habitArchiveBusy.current.add(h.id);try{const day=todayKey();const periods=h.archivePeriods||[];const restoring=habitArchived(h);const archivePeriods=restoring?periods.map(p=>p.to?p:{...p,to:day}):[...periods,{from:day,to:null}];await updatePlannerHabit(h.id,{archivePeriods});showMomentumToast(restoring?'Habit restored':'Habit archived · history kept');}catch(error){console.error(error);setHabitError('Could not update this habit.');}finally{habitArchiveBusy.current.delete(h.id);}};
  const addHabit = async (e:FormEvent) => {
    e.preventDefault();
    if(!user||!habitName.trim()||habitSavingRef.current)return;
    if(!habitStartDate||(habitHasEnd&&(!habitEndDate||habitEndDate<habitStartDate))){setHabitError('Choose a valid start and end date.');return;}
    const quantity=habitGoalType==='build'&&habitTrackingType==='measurable'&&quantityHabitUnits.includes(habitUnit);
    if(quantity&&(!Number.isFinite(Number(habitTarget))||Number(habitTarget)<=0)){setHabitError('Enter a target greater than zero.');return;}
    setHabitError('');habitSavingRef.current=true;setHabitSaving(true);
    try {
      const payload={name:habitName.trim(),emoji:habitEmoji,goalType:habitGoalType,trackingType:quantity?'measurable':'check',targetValue:quantity?Number(habitTarget):0,unit:quantity?habitUnit:'',reminderTime:habitReminderTime||null,reminderMinutesBefore:habitReminderTime?habitReminderMinutesBefore:null,allowedSkipsPerWeek:habitGoalType==='quit'?0:habitAllowedSkips,startDate:habitStartDate,endDate:habitHasEnd?habitEndDate:null};
      if(editingHabit){if(editingHabit.userId!==user.uid)throw new Error('Account changed');await updatePlannerHabit(editingHabit.id,payload);showMomentumToast('Habit updated');}else await createPlannerHabit(user.uid,payload.name,payload);
      setEditingHabit(null);setHabitName('');setHabitEmoji('✦');setHabitGoalType('build');setHabitTarget('');setHabitTrackingType('check');setHabitUnit('litres');setHabitReminderTime('');setHabitReminderMinutesBefore(10);setHabitAllowedSkips(1);setHabitOpen(false);
    } catch(error) {console.error('KRAM habit save failed:',error);setHabitError('Could not save this habit. Please try again.');}finally{habitSavingRef.current=false;setHabitSaving(false);}
  };
  const logQuitHabit=async(h:Habit,kind:'clean'|'slip')=>{if(!user||h.goalType!=='quit'||!canLogHabit(h,selectedDate))return;const key=h.id+'_'+selectedDate;if(habitCheckinBusy.current.has(key))return;habitCheckinBusy.current.add(key);setHabitPending(p=>[...p,key]);setHabitError('');const entry=checkins.find(c=>c.habitId===h.id&&c.date===selectedDate);const next=nextQuitCheckin(entry,kind);const same=!next.completed&&!next.slipped;try{await setPlannerHabitCheckin(user.uid,h.id,selectedDate,next.completed,undefined,{skipped:next.skipped,slipped:next.slipped});showMomentumToast(same?'Check-in removed':kind==='slip'?'Slip recorded. Continue with your next day.':'Day recorded',async()=>{if(activeAccountRef.current!==h.userId)return;try{await setPlannerHabitCheckin(h.userId,h.id,key.slice(-10),!!entry?.completed,entry?.value,{skipped:!!entry?.skipped,slipped:!!entry?.slipped});showMomentumToast('Check-in restored');}catch{showMomentumToast('Could not restore check-in.');}});}catch(error){console.error(error);setHabitError('Could not save your check-in. Please try again.');}finally{habitCheckinBusy.current.delete(key);setHabitPending(p=>p.filter(x=>x!==key));}};
  const toggleHabit = async (h:Habit) => {
    if(!user||!canLogHabit(h,selectedDate)||h.goalType==='quit')return;
    const day=selectedDate,uid=user.uid,key=h.id+'_'+day;
    if(habitCheckinBusy.current.has(key))return;
    habitCheckinBusy.current.add(key);setHabitPending(p=>[...p,key]);setHabitError('');
    const existing=checkins.find(c=>c.habitId===h.id&&c.date===day);
    try{
      await setPlannerHabitCheckin(uid,h.id,day,!existing?.completed,existing?.value,{skipped:false,slipped:false});
      showMomentumToast(existing?.completed?'Check-in removed':'Habit completed',async()=>{
        if(activeAccountRef.current!==uid)return;
        try{await setPlannerHabitCheckin(uid,h.id,day,!!existing?.completed,existing?.value,{skipped:!!existing?.skipped,slipped:!!existing?.slipped});showMomentumToast('Check-in restored');}
        catch{showMomentumToast('Could not restore check-in. Try again.');}
      });
    }catch(error){console.error(error);setHabitError('Could not save your check-in. Try again.');showMomentumToast('Could not save check-in. Try again.');}
    finally{habitCheckinBusy.current.delete(key);setHabitPending(p=>p.filter(x=>x!==key));}
  };
  const skipHabit = async (h:Habit) => { if(!user||h.goalType==='quit'||!canLogHabit(h,selectedDate))return; const existing=checkins.find(c=>c.habitId===h.id&&c.date===selectedDate); if(existing?.completed){setHabitError('A completed habit cannot be skipped.');return;} const weekStart=mondayWeekStart(selectedDate); const weekEnd=new Date(weekStart+'T12:00:00');weekEnd.setDate(weekEnd.getDate()+7);const used=checkins.filter(c=>c.habitId===h.id&&c.skipped&&c.date>=weekStart&&c.date<dateKey(weekEnd)).length; const limit=Math.max(0,Math.min(7,h.allowedSkipsPerWeek??1)); if(existing?.skipped){try{await setPlannerHabitCheckin(user.uid,h.id,selectedDate,false,existing.value,{skipped:false});setHabitError('');showMomentumToast('Skip removed',async()=>{if(activeAccountRef.current!==h.userId)return;try{await setPlannerHabitCheckin(h.userId,h.id,existing.date,false,existing.value,{skipped:true,slipped:false});showMomentumToast('Skip restored');}catch{showMomentumToast('Could not restore skip.');}});}catch(error){console.error(error);setHabitError('Could not undo this skip. Please try again.');}return;} if(used>=limit){setHabitError('You have used all '+limit+' allowed skip'+(limit===1?'':'s')+' for this week. Your allowance resets on Monday.');return;} try{await setPlannerHabitCheckin(user.uid,h.id,selectedDate,false,existing?.value,{skipped:true,slipped:false});setHabitError('');showMomentumToast('Skip used · streak protected',async()=>{if(activeAccountRef.current!==h.userId)return;try{await setPlannerHabitCheckin(h.userId,h.id,selectedDate,false,existing?.value,{skipped:!!existing?.skipped,slipped:!!existing?.slipped});showMomentumToast('Skip restored');}catch{showMomentumToast('Could not restore skip.');}});}catch(error){console.error(error);setHabitError('Could not save this skip. Please try again.');} };
  const recordHabitValue = async (h:Habit,value:number) => {if(!user||!canLogHabit(h,selectedDate)||!isQuantityHabit(h)||!Number.isFinite(value)||value<0)return;try{const completed=value>=(h.targetValue||0);await setPlannerHabitCheckin(user.uid,h.id,selectedDate,completed,value,{skipped:false,slipped:false},true);if(completed){celebrate({particleCount:38,spread:55,origin:{y:0.75},scalar:0.72});triggerKramHaptic(vibrationEnabled,'success');showMomentumToast('Daily target reached · nicely done');}}catch(error){console.error('KRAM measurable habit update failed:',error);setHabitError('Could not save this progress. Please try again.');}};



  const personalNavItems:[Tab,string,any][]=[['today','Today',LayoutDashboard],['schedule','Planner',CalendarDays],['tasks','To-do',ListTodo],['habits','Habits',Target],['progress','Progress',TrendingUp],['more','More',MoreHorizontal]];
  const internshipNavItems:[Tab,string,any][]=[['internship','Overview',BriefcaseBusiness],['internship-todo','To-do',ListTodo],['internship-deadlines','Deadlines',CalendarDays],['more','More',MoreHorizontal]];
  const navItems=workspaceMode==='internship'?internshipNavItems:personalNavItems;
  const switchWorkspace=(mode:'personal'|'internship')=>{if(mode===workspaceMode)return;setWorkspaceMode(mode);setTab(mode==='internship'?'internship':'today');setSelectedDate(todayKey());setSmartMessage('');};
  const renderPlannerTools=(panel:ReactElement)=>compactPlanner?(plannerToolsOpen?createPortal(panel,document.querySelector('.app-shell')||document.body):null):panel;
  const nowMinutes=clockNow.getHours()*60+clockNow.getMinutes();
  const dayItems=[...activeBlocks.map(b=>({title:b.title,start:b.startTime,end:b.endTime})),...todaysTasks.filter(t=>!t.completed&&t.dueTime).map(t=>({title:t.title,start:t.dueTime!,end:minutesToTime(Math.min(1439,timeToMinutes(t.dueTime!)+(t.durationMinutes||60)))}))].sort((a,b)=>a.start.localeCompare(b.start));
  const currentItem=selectedDate===entryToday?dayItems.find(x=>timeToMinutes(x.start)<=nowMinutes&&timeToMinutes(x.end)>nowMinutes):undefined;
  const nextItem=dayItems.find(x=>selectedDate!==entryToday||timeToMinutes(x.start)>nowMinutes);
  const historyDays=new Set([...checkins.filter(c=>c.completed||c.skipped||c.slipped).map(c=>c.date),...tasks.filter(t=>t.completed&&(t.scheduledDate||t.dueDate)).map(t=>t.scheduledDate||t.dueDate)]).size;
  useEffect(()=>{if(tab!=='schedule'||plannerView!=='day')return;const timer=window.setTimeout(()=>{const el=timelineRef.current;if(!el)return;const hour=selectedDate===todayKey()?Math.max(wakeHour,new Date().getHours()):wakeHour;const row=el.querySelectorAll<HTMLElement>('.timetable-hour')[hour];if(row)el.scrollTop=el.scrollTop+row.getBoundingClientRect().top-el.getBoundingClientRect().top;},220);return()=>window.clearTimeout(timer);},[tab,plannerView,selectedDate,wakeHour]);
  const activeNav=tab==='fitness'?'habits':tab==='upcoming'?'tasks':tab==='settings'?'more':tab;
  useEffect(()=>{const key=(event:KeyboardEvent)=>{if(!user||modalVisible||event.altKey||event.repeat||(event.target instanceof HTMLElement&&(event.target.matches('input,textarea,select')||event.target.isContentEditable)))return;if(event.key==='/'||((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k')){event.preventDefault();setWorkspaceSearchText('');setWorkspaceSearchOpen(true);}else if(event.key.toLowerCase()==='t'&&!event.ctrlKey&&!event.metaKey){event.preventDefault();setTab(workspaceMode==='internship'?'internship':'today');setSelectedDate(todayKey());}else if(event.key.toLowerCase()==='n'&&(!(event.ctrlKey||event.metaKey)||event.shiftKey)){event.preventDefault();if(workspaceMode==='internship')openInternshipForm();else if(tab==='habits')openHabitForm();else openNewTask(selectedDate,tab==='tasks'?listView:'todo');}};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[user?.uid,modalVisible,workspaceMode,tab,selectedDate,listView]);
  const searchTerm=workspaceSearchText.trim().toLowerCase();
  const matches=(...values:(string|undefined)[])=>values.some(v=>v?.toLowerCase().includes(searchTerm));
  const workspaceSearchResults=searchTerm?(workspaceMode==='internship'?internshipTasks.filter(t=>matches(t.title,t.notes)).map(t=>({id:t.id,title:t.title,kind:'Work',open:()=>openInternshipForm(t)})):[...tasks.filter(t=>matches(t.title,t.notes,t.category,...(t.subtasks||[]).map(x=>x.title))).map(t=>({id:t.id,title:t.title,kind:t.listKind==='someday'?'Idea':'Task',open:()=>openEditTask(t)})),...habits.filter(h=>matches(h.name)).map(h=>({id:h.id,title:h.name,kind:'Habit',open:()=>openEditHabit(h)})),...blocks.filter(b=>matches(b.title)).map(b=>({id:b.id,title:b.title,kind:'Commitment',open:()=>openEditBlock(b)}))]).slice(0,50):[];
  const openDashboardTab=(target:Tab,filter:'Open'|'Overdue'|'Completed'='Open')=>{
    if(target==='tasks'){setListView('todo');setTaskQuery('');setPriorityFilter('All');setTaskFiltersOpen(false);setCompletedExpanded(false);}
    if(target==='internship-todo'||target==='internship-deadlines'){setInternshipFilter(filter);setInternshipSearch('');setWorkFiltersOpen(false);}
    setTab(target);
  };
  const workToday=dateKey(clockNow);
  const workOpen=internshipTasks.filter(t=>!t.completed);
  const workOverdue=workOpen.filter(t=>!!t.dueDate&&t.dueDate<workToday);
  const workDated=workOpen.filter(t=>!!t.dueDate).sort((a,b)=>a.dueDate.localeCompare(b.dueDate));
  const workDueToday=workDated.filter(t=>t.dueDate===workToday);
  const workPriorities=[...workOpen].sort((a,b)=>Number(!(a.dueDate&&a.dueDate<=workToday))-Number(!(b.dueDate&&b.dueDate<=workToday))||priorityRank(a.priority)-priorityRank(b.priority)||(a.dueDate||'9999').localeCompare(b.dueDate||'9999'));
  const workBase=tab==='internship-deadlines'?internshipTasks.filter(t=>!!t.dueDate):internshipTasks;
  const workVisible=useMemo(()=>workBase.filter(t=>(internshipFilter==='All'||(internshipFilter==='Open'?!t.completed:internshipFilter==='Completed'?t.completed:!t.completed&&!!t.dueDate&&t.dueDate<workToday))&&(!internshipSearch.trim()||t.title.toLowerCase().includes(internshipSearch.trim().toLowerCase())||(t.notes||'').toLowerCase().includes(internshipSearch.trim().toLowerCase()))).sort((a,b)=>Number(a.completed)-Number(b.completed)||(a.dueDate||'9999').localeCompare(b.dueDate||'9999')||priorityRank(a.priority)-priorityRank(b.priority)||a.title.localeCompare(b.title)),[workBase,internshipFilter,internshipSearch,workToday]);
  const workWeekEnd=(()=>{const d=new Date(workToday+'T12:00:00');d.setDate(d.getDate()+((7-d.getDay())%7));return dateKey(d);})();
  const deadlineGroups=[{label:'Overdue',items:workVisible.filter(t=>!t.completed&&t.dueDate<workToday)},{label:'Today',items:workVisible.filter(t=>!t.completed&&t.dueDate===workToday)},{label:'This week',items:workVisible.filter(t=>!t.completed&&t.dueDate>workToday&&t.dueDate<=workWeekEnd)},{label:'Later',items:workVisible.filter(t=>!t.completed&&t.dueDate>workWeekEnd)},{label:'Completed',items:workVisible.filter(t=>t.completed)}].filter(g=>g.items.length);
  const visibleTasks = useMemo(()=>tab!=='tasks'?[]:tasks
    .filter(t=>(priorityFilter==='All'||t.priority===priorityFilter)
      && (!taskQuery.trim()||t.title.toLowerCase().includes(taskQuery.trim().toLowerCase())||(t.notes||'').toLowerCase().includes(taskQuery.trim().toLowerCase())||(t.category||'').toLowerCase().includes(taskQuery.trim().toLowerCase())||(t.subtasks||[]).some(x=>x.title.toLowerCase().includes(taskQuery.trim().toLowerCase()))))
    .sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned)||(taskSort==='Priority'?priorityRank(a.priority)-priorityRank(b.priority)||((a.dueDate||'9999').localeCompare(b.dueDate||'9999')):taskSort==='Title'?a.title.localeCompare(b.title):(a.dueDate||'9999').localeCompare(b.dueDate||'9999')||(a.dueTime||'').localeCompare(b.dueTime||''))),[tab,tasks,listView,priorityFilter,taskQuery,taskSort]);
  const openListItems=visibleTasks.filter(t=>!t.completed), completedListItems=visibleTasks.filter(t=>t.completed);
  const taskSections=[{label:'Today',items:openListItems.filter(t=>t.listKind!=='someday'&&(t.scheduledDate||t.dueDate)&& (t.scheduledDate||t.dueDate)<=todayKey())},{label:'Upcoming',items:openListItems.filter(t=>t.listKind!=='someday'&&(t.scheduledDate||t.dueDate)>todayKey())},{label:'Someday',items:openListItems.filter(t=>t.listKind==='someday'||!(t.scheduledDate||t.dueDate))}];
  const addTaskToToday=async(t:Task)=>{if(taskCompletionBusy.current.has(t.id))return;taskCompletionBusy.current.add(t.id);try{await updatePlannerTask(t.id,{listKind:'todo',dueDate:todayKey()});showMomentumToast('Added to today',async()=>{if(activeAccountRef.current!==t.userId)return;try{await updatePlannerTask(t.id,{listKind:t.listKind||'todo',dueDate:t.dueDate||''});showMomentumToast('Task restored');}catch{showMomentumToast('Could not restore task. Try again.');}});}catch(error){console.error(error);setListError('Could not add to today. Check your connection and try again.');}finally{taskCompletionBusy.current.delete(t.id);}};
  const listHasFilters=!!taskQuery.trim()||priorityFilter!=='All';
  const upcomingDays=useMemo(()=>tab!=='upcoming'?[]:Array.from({length:14},(_,i)=>{const d=new Date(todayKey()+'T12:00:00');d.setDate(d.getDate()+i);const key=dateKey(d);return {key,label:i===0?'Today':i===1?'Tomorrow':prettyDate(key,{weekday:'long',month:'short',day:'numeric'}),items:tasks.filter(t=>t.listKind!=='someday'&&t.dueDate===key&&!t.completed).sort((a,b)=>(a.dueTime||'').localeCompare(b.dueTime||''))};}).filter(day=>day.items.length>0),[tab,tasks,dateKey(clockNow)]);
  const historyDay=dateKey(clockNow);
  const habitHistory90=useMemo(()=>{
    if(tab!=='progress')return [];
    const activeIds=new Set(habits.map(h=>h.id));
    const totals=new Map<string,{completed:number;skipped:number}>();
    for(const c of checkins){if(!activeIds.has(c.habitId))continue;const day=totals.get(c.date)||{completed:0,skipped:0};if(c.completed)day.completed++;if(c.skipped)day.skipped++;totals.set(c.date,day);}
    return Array.from({length:90},(_,i)=>{const d=new Date(historyDay+'T12:00:00');d.setDate(d.getDate()-(89-i));const key=dateKey(d);const {completed,skipped}=totals.get(key)||{completed:0,skipped:0};const total=habits.filter(h=>habitActiveOn(h,key)||checkins.some(c=>c.habitId===h.id&&c.date===key&&(c.completed||c.skipped))).length;return {key,completed,skipped,total,percent:total?Math.round(completed/total*100):0};});
  },[tab,habits,checkins,historyDay]);
  const history90Completed=habitHistory90.reduce((sum,d)=>sum+d.completed,0);
  const history90Skips=habitHistory90.reduce((sum,d)=>sum+d.skipped,0);
  const history90Possible=habitHistory90.reduce((sum,d)=>sum+d.total,0);
  const preferredName=personalPrefs.name||user?.displayName?.trim().split(/\s+/)[0]||'';
  const greetingText=getTimeGreeting(clockNow)+(preferredName?', '+preferredName:'')+'.';
  const plannedCount=activeBlocks.length+todaysTasks.filter(t=>!!t.dueTime&&!t.completed).length;
  const rewardCheckins=checkins.filter(c=>c.completed);
  const rewardXP=rewardCheckins.reduce((sum,c)=>sum+(habits.find(h=>h.id===c.habitId)?.trackingType==='measurable'?15:10),0);
  const rewardDays=new Set(rewardCheckins.map(c=>c.date));
  let habitActivityStreak=0;let rewardCursor=rewardDays.has(entryToday)?entryToday:entryDayBefore(entryToday);while(rewardDays.has(rewardCursor)){habitActivityStreak++;rewardCursor=entryDayBefore(rewardCursor);}
  const remainingToday=Math.max(0,todaysTasks.length-doneCount);
  const allTodayDone=(todaysTasks.length+dailyHabits.length)>0&&remainingToday===0&&todayCheckins===dailyHabits.length;
  const dailyMessage=!tasksLoaded||!habitsLoaded?'':allTodayDone?'Everything checked off for today.':entryReady&&entryStreak.loggedToday&&[3,7,14,30,60,90,100,365].includes(entryStreak.current)?entryStreak.current+' days of completing every task.':remainingToday>0?remainingToday+' '+(remainingToday===1?'task':'tasks')+' remaining today.':dailyHabits.length>todayCheckins?(dailyHabits.length-todayCheckins)+' '+(dailyHabits.length-todayCheckins===1?'habit':'habits')+' left today.':smallDailyMessages[clockNow.getDay()];
  const workMessage=workOverdue.length?workOverdue.length+' overdue '+(workOverdue.length===1?'deadline':'deadlines')+'.':workDated.some(t=>t.dueDate===workToday)?'You have work due today.':workOpen.length?workOpen.length+' open '+(workOpen.length===1?'task':'tasks')+'.':internshipTasks.length?'All work is caught up.':'Make a little room for focused work.';

  if(authLoading) return <div aria-busy="true" aria-label="Checking sign-in" style={{minHeight:'100dvh',background:'var(--bg)'}}/>;
  if(!user) return <Auth/>;

  return <div className={'app-shell'+(workspaceMode==='internship'?' internship-mode':'')} onClickCapture={e=>{if((e.target as HTMLElement).closest('button,summary,[role=button]'))triggerKramHaptic(vibrationEnabled,'light');}}>
    <a className="skip-to-content" href="#main-content" inert={modalVisible}>Skip to content</a><aside className="sidebar" inert={modalVisible}>
      <div className="brand"><img className="brand-icon" src="/kram-icon.svg" alt="KRAM"/><div><strong>{workspaceMode==='internship'?'KRAM WORK':'KRAM'}</strong><span>{workspaceMode==='internship'?'INTERNSHIP DESK':'PERSONAL PLANNER'}</span></div></div>
      <div className="workspace-label">{workspaceMode==='internship'?'WORK HUB':'PERSONAL SPACE'}</div>
      <nav aria-label="Main navigation">{navItems.map(([id,label,Icon])=><button key={id} title={label} aria-label={label} className={activeNav===id?'nav-item active':'nav-item'} aria-current={activeNav===id?'page':undefined} onClick={()=>{setTab(id);if(id==='today'||id==='habits')setSelectedDate(todayKey());if(id==='internship-todo'||id==='internship-deadlines'){setInternshipFilter('Open');setInternshipSearch('');setWorkFiltersOpen(false);}}}><Icon size={19}/><span>{label}</span>{id==='tasks'&&<small>{tasks.filter(t=>t.listKind!=='someday'&&!t.completed).length}</small>}{id==='internship-todo'&&<small>{workOpen.length}</small>}{id==='internship-deadlines'&&workOverdue.length>0&&<small>{workOverdue.length}</small>}</button>)}</nav>
      <div className="sidebar-bottom"><div className="user-chip"><div className="avatar">{(user.displayName||user.email||'U').charAt(0).toUpperCase()}</div><div className="user-details"><strong>{user.displayName||'My planner'}</strong><span>{user.email}</span></div></div></div>
    </aside>
    {deletionNotice?.uid===user.uid?<div className="momentum-toast deletion-notice" style={{zIndex:85,pointerEvents:'auto'}}><span role="status">{deletionNotice.message}</span>{deletionNotice.item&&<button type="button" className="undo-delete-button" style={{background:'var(--green)',color:'var(--surface)',fontWeight:750}} disabled={undoBusy} onClick={()=>void undoDeletion()}>{undoBusy?'Restoring…':'Undo'}</button>}<button type="button" className="notice-close" disabled={undoBusy} aria-label="Dismiss message" onClick={()=>setDeletionNotice(null)}><X size={17}/></button></div>:momentumToast&&<div key={momentumToastKey} className="momentum-toast" role="status"><span>{momentumToast}</span>{toastUndo&&<button type="button" className="undo-delete-button" onClick={()=>{const action=toastUndo;setToastUndo(null);void action();}}>Undo</button>}</div>}
   <main className="main-area" id="main-content" tabIndex={-1} inert={modalVisible&&!plannerToolsOpen}>
      <header className="topbar"><div className="mobile-brand"><b>kram.</b></div><button type="button" className="header-workspace-switch" role="switch" aria-label="Internship workspace" aria-checked={workspaceMode==='internship'} title={workspaceMode==='internship'?'Switch to Personal':'Switch to Internship'} onClick={()=>switchWorkspace(workspaceMode==='personal'?'internship':'personal')}><span className="workspace-toggle-track" aria-hidden="true"><span className="workspace-toggle-thumb"/></span></button><div className="top-actions">{(['today','schedule','tasks','upcoming','habits','internship','internship-todo','internship-deadlines'].includes(tab))&&<button type="button" className="icon-button desktop-universal-add" aria-label={workspaceMode==='internship'?(tab==='internship-deadlines'?'Add deadline':'Add internship work'):tab==='habits'?'Add habit':'Quick add task'} onClick={()=>{if(workspaceMode==='internship')openInternshipForm();else if(tab==='habits')openHabitForm();else openQuickAdd();}}><Plus size={23}/></button>}{(hasSyncIssue||!online||!allSyncReady||!entryReady)&&<span className="sync-icon" role="status" aria-label={hasSyncIssue?'Sync issue':!online?'Offline':'Syncing'} title={hasSyncIssue?'Sync issue':!online?'Offline':'Syncing'}>{!online||hasSyncIssue?<Info size={19}/>:<Clock3 size={19}/>}</span>}<button type="button" className="icon-button workspace-search-trigger" aria-label="Search workspace" title="Search workspace" onClick={()=>{setWorkspaceSearchText('');setWorkspaceSearchOpen(true);}}><Search size={21}/></button></div></header>
      {(!online||pendingWrites||cachedData)&&<div className="sync-error-banner" role="status">{!online?'Offline · edits are queued on this device.':pendingWrites?'Saving changes · waiting for server confirmation.':'Loading saved data · connecting to server.'}</div>}{queuedWriteError&&<div className="sync-error-banner" role="alert">{queuedWriteError}<button type="button" aria-label="Dismiss sync warning" onClick={()=>setQueuedWriteError('')}>Dismiss</button></div>}{hasSyncIssue&&<div className="sync-error-banner" role="alert">{syncError||"Some planner data could not sync. Check your connection and reload KRAM."}</div>}{mobileMenu&&<div className="mobile-menu-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setMobileMenu(false)}}><aside className="mobile-menu-drawer"><div className="mobile-menu-heading"><div><strong>KRAM</strong><span>YOUR WORKSPACE</span></div><button className="icon-button" onClick={()=>setMobileMenu(false)} aria-label="Close menu"><X size={20}/></button></div>{navItems.map(([id,label,Icon])=><button key={id} className={activeNav===id?'mobile-menu-item active':'mobile-menu-item'} aria-current={activeNav===id?'page':undefined} onClick={()=>{setTab(id);setMobileMenu(false)}}><Icon size={19}/>{label}{id==='tasks'&&<small>{tasks.filter(t=>t.listKind!=='someday'&&!t.completed).length}</small>}</button>)}<div className="mobile-menu-footer"><span>Signed in as</span><strong>{user.email}</strong></div></aside></div>}
      <AnimatePresence mode="wait" initial={false}><motion.div className={'page-content kram-motion-page page-'+tab} key={workspaceMode+'-'+tab} ref={resetPageScroll} {...pageMotion}>
        {tab==='more'&&<><div className="page-heading"><h1>More</h1></div><div className="more-links">{([['settings','Settings',Settings]]).map(([id,label,Icon])=>{const Glyph=Icon as typeof Settings;return <button type="button" key={String(id)} onClick={()=>openDashboardTab(id as Tab)}><Glyph size={22}/><span>{String(label)}</span><ChevronRight size={18}/></button>})}</div>{installPrompt&&!Capacitor.isNativePlatform()&&<button type="button" className="secondary-button" onClick={async()=>{const prompt=installPrompt;try{await prompt.prompt();await prompt.userChoice;}finally{setInstallPrompt(null);}}}><Smartphone size={18}/> Install KRAM</button>}<details className="more-help"><summary>Keyboard shortcuts</summary><p>N — add task · T — Today · / — search</p></details></>}{tab==='fitness'&&<FitnessGuide key={user.uid} uid={user.uid} today={dateKey(clockNow)} gymTime={gymTime} onGymTime={changeGymTime} records={accountExtras} ready={extrasReady} onBack={()=>setTab("habits")}/>}
        {tab==='today'&&<><div className="page-heading personalized-heading"><div className="personal-heading-copy"><h1>{selectedDate===entryToday?(personalPrefs.greeting?greetingText:'Your day.'):prettyDate(selectedDate,{weekday:'long'})+'.'}</h1><p className="personal-daily-message">{prettyDate(selectedDate)}{selectedDate===entryToday&&personalPrefs.encouragement&&dailyMessage?' · '+dailyMessage:''}</p></div></div>
          <div className="date-switch"><button className="icon-button" aria-label="Previous day" title="Previous day" onClick={()=>{const d=new Date(selectedDate+'T12:00:00');d.setDate(d.getDate()-1);setSelectedDate(dateKey(d));}}><ChevronLeft size={18}/></button><button className="date-current" aria-label="Return to today" title="Return to today" onClick={()=>setSelectedDate(todayKey())}><CalendarDays size={16}/>{selectedDate===todayKey()?'Today':prettyDate(selectedDate,{month:'short',day:'numeric',year:'numeric'})}</button><button className="icon-button" aria-label="Next day" title="Next day" onClick={()=>{const d=new Date(selectedDate+'T12:00:00');d.setDate(d.getDate()+1);setSelectedDate(dateKey(d));}}><ChevronRight size={18}/></button></div>
          {personalPrefs.shloka&&<section className={'gita-wisdom-card gita-compact'+(shlokaExpanded?' is-expanded':'')}><button type="button" className="gita-toggle" aria-expanded={shlokaExpanded} aria-controls="daily-shloka-content" onClick={()=>setShlokaExpanded(v=>!v)}><span className="gita-wisdom-mark" aria-hidden="true">ॐ</span><span className="gita-preview"><span className="gita-preview-title">Daily shloka <small>{dailyGitaWisdom(clockNow).reference}</small></span><span className="gita-preview-verse">{dailyGitaWisdom(clockNow).meaning}</span></span><ChevronRight size={18} className="gita-chevron"/></button><div className="gita-expand" id="daily-shloka-content" inert={!shlokaExpanded}><div className="gita-expand-inner"><p className="gita-wisdom-verse" lang="sa-Latn">{dailyGitaWisdom(clockNow).transliteration}</p><p className="gita-wisdom-meaning">“{dailyGitaWisdom(clockNow).meaning}”</p><span className="gita-wisdom-reference">{dailyGitaWisdom(clockNow).reference}</span></div></div></section>}
          <section className="today-progress-card" aria-label="Daily progress"><div className="section-heading"><h2>{selectedDate===entryToday?'Daily progress':'Progress for '+prettyDate(selectedDate,{month:'short',day:'numeric'})}</h2><button type="button" className="today-section-link" onClick={()=>openDashboardTab('progress')}>History <ChevronRight size={16}/></button></div><div className="today-progress-metrics"><button type="button" className="today-progress-metric" onClick={()=>document.getElementById('today-priorities')?.scrollIntoView({block:'start',behavior:reducedMotion?'auto':'smooth'})}><span><ListTodo size={17}/> Tasks</span><strong>{tasksLoaded?doneCount:'—'}<small>{tasksLoaded&&todaysTasks.length?' / '+todaysTasks.length:''}</small></strong><span>{!tasksLoaded?'Syncing':todaysTasks.length?remainingToday+' remaining':'None planned'}</span><span className="today-progress-track" aria-hidden="true"><i style={{width:(todaysTasks.length?100*doneCount/todaysTasks.length:0)+'%'}}/></span></button><button type="button" className="today-progress-metric" onClick={()=>document.getElementById('today-habit-checkins')?.scrollIntoView({block:'start',behavior:reducedMotion?'auto':'smooth'})}><span><Target size={17}/> Habits</span><strong>{habitsLoaded&&secondarySync.checkins==='ready'?todayCheckins:'—'}<small>{habitsLoaded&&dailyHabits.length?' / '+dailyHabits.length:''}</small></strong><span>{!habitsLoaded||secondarySync.checkins!=='ready'?'Syncing':dailyHabits.length?(dailyHabits.length-todayCheckins)+' remaining':'None planned'}</span><span className="today-progress-track habit-progress" aria-hidden="true"><i style={{width:(dailyHabits.length?100*todayCheckins/dailyHabits.length:0)+'%'}}/></span></button></div><div className="today-progress-streak"><span><Flame size={18}/><b>{entryReady?entryStreak.current:'—'}</b> day streak</span><span><Trophy size={17}/> Best <b>{entryReady?entryStreak.best:'—'}</b></span></div>{tasksLoaded&&habitsLoaded&&secondarySync.checkins==='ready'&&allTodayDone&&<p className="daily-done"><CheckCircle2 size={17}/> Everything checked off for this day.</p>}</section>
          {(currentItem||nextItem)&&<section className="now-next-card" aria-label="Now and next"><div className="now-next-copy"><small>{currentItem?'Now':nextItem?'Next':'Your time'}</small><h2>{currentItem?.title||nextItem?.title||'A little room in your day'}</h2><p>{currentItem?displayTime(currentItem.start)+' – '+displayTime(currentItem.end)+(nextItem?' · Next: '+nextItem.title:''):nextItem?displayTime(nextItem.start):'Plan something when you’re ready.'}</p></div></section>}

          {smartMessage&&<p className="schedule-message" role="status">{smartMessage}</p>}
          <div className="glance-grid">
            <section id="today-priorities" className={"glance-panel glance-tasks"+(!todaysTasks.length?" compact-empty-glance":"")}><div className="section-heading"><h2><ListTodo size={18} aria-hidden="true"/>Priorities</h2><button type="button" className="today-section-link" onClick={()=>openDashboardTab('tasks')} aria-label="Open all to-do tasks">All tasks <ChevronRight size={16}/></button></div>
              {[...todaysTasks].sort((a,b)=>Number(a.completed)-Number(b.completed)||priorityRank(a.priority)-priorityRank(b.priority)).slice(0,3).map(t=><div className={'glance-row '+(t.completed?'glance-completed':'')} key={t.id}><button type="button" className="today-row-action" aria-label={(t.completed?'Reopen ':'Complete ')+t.title} aria-pressed={t.completed} onClick={()=>void toggleTask(t)}>{t.completed?<CheckCircle2 size={21}/>:<Circle size={21}/>}</button><button type="button" className="glance-name today-task-title" onClick={()=>openEditTask(t)} aria-label={'Edit '+t.title}>{t.title}{t.dueDate&&<small className="today-task-deadline">Due {prettyDate(t.dueDate,{month:'short',day:'numeric'})}</small>}</button>{!t.completed&&isTaskOverdue(t,selectedDate,clockNow)?<Clock3 size={16} className="glance-overdue" aria-label="Overdue"/>:null}</div>)}
              {!todaysTasks.length&&<div className="glance-empty dashboard-empty"><span className="dashboard-empty-icon"><ListTodo size={24}/></span><span>No tasks today</span><button type="button" className="dashboard-empty-action" onClick={()=>openNewTask(selectedDate)}><Plus size={16}/> Add task</button></div>}
              
            </section>
            <section className={"today-agenda glance-panel"+(!plannedCount?" compact-empty-glance":"")}><div className="section-heading"><h2><CalendarDays size={18} aria-hidden="true"/>Schedule</h2><button type="button" className="today-section-link" onClick={()=>openDashboardTab('schedule')} aria-label="Open Planner">Planner <ChevronRight size={16}/></button></div>
              {[...activeBlocks.map(b=>({id:b.id,title:b.title,time:b.startTime,kind:'Commitment'})),...todaysTasks.filter(t=>!!t.dueTime&&!t.completed).map(t=>({id:t.id,title:t.title,time:t.dueTime!,kind:'Task'}))].sort((a,b)=>a.time.localeCompare(b.time)).slice(0,5).map(item=><div className="glance-row" key={item.kind+item.id}><span className={'glance-symbol '+(item.kind==='Commitment'?'glance-lavender':'glance-peach')}>{item.kind==='Commitment'?<CalendarDays size={17}/>:<ListTodo size={17}/>}</span><span className="glance-name">{item.title}</span><time>{displayTime(item.time)}</time></div>)}
              {!activeBlocks.length&&!todaysTasks.some(t=>t.dueTime&&!t.completed)&&<div className="glance-empty dashboard-empty"><span className="dashboard-empty-icon"><CalendarDays size={24}/></span><span>Nothing scheduled</span><button type="button" className="dashboard-empty-action" onClick={()=>openDashboardTab('schedule')}><CalendarDays size={16}/> Open planner</button></div>}
              {activeBlocks.length+todaysTasks.filter(t=>!!t.dueTime&&!t.completed).length>5&&<div className="glance-more">+{activeBlocks.length+todaysTasks.filter(t=>!!t.dueTime&&!t.completed).length-5} more</div>}
            </section>
            <section id="today-habit-checkins" className={"glance-panel glance-habits"+(!dailyHabits.length?" compact-empty-glance":"")}><div className="section-heading"><h2><Target size={18} aria-hidden="true"/>Habits</h2><button type="button" className="today-section-link" onClick={()=>openDashboardTab('habits')} aria-label="Open all habits">All habits <ChevronRight size={16}/></button></div>
              {dailyHabits.slice(0,5).map(h=>{const entry=checkins.find(c=>c.habitId===h.id&&c.date===selectedDate);const busy=habitPending.includes(h.id+'_'+selectedDate),disabled=busy||!canLogHabit(h,selectedDate);return <div className="glance-row today-habit-row" key={h.id}><span className={'glance-symbol '+(h.goalType==='quit'?'glance-peach':'glance-lavender')} aria-hidden="true">{h.goalType==='quit'?<ShieldCheck size={17}/>:h.emoji||'✦'}</span><button type="button" className="glance-name today-task-title" onClick={()=>openEditHabit(h)} aria-label={'Edit '+h.name}>{h.name}</button>{h.goalType==='quit'?<div className="today-quit-actions"><button type="button" disabled={disabled} aria-label={'Stayed away from '+h.name} aria-pressed={!!entry?.completed} onClick={()=>void logQuitHabit(h,'clean')}>{entry?.completed?<Check size={16}/>:null} Stayed away</button><button type="button" disabled={disabled} aria-label={'Log slip for '+h.name} aria-pressed={!!entry?.slipped} onClick={()=>void logQuitHabit(h,'slip')}>{entry?.slipped?'Slip recorded':'Log slip'}</button></div>:isQuantityHabit(h)?<button type="button" className="today-row-action today-measure-link" onClick={()=>openDashboardTab('habits')} aria-label={'Record progress for '+h.name}>{entry?.value||0}/{h.targetValue||0} <ChevronRight size={15}/></button>:<button type="button" className="today-row-action" disabled={disabled} aria-label={(entry?.completed?'Undo ':'Complete ')+h.name} aria-pressed={!!entry?.completed} onClick={()=>void toggleHabit(h)}>{entry?.completed?<CheckCircle2 size={23}/>:entry?.skipped?<SkipForward size={21}/>:<Circle size={23}/>}</button>}</div>})}
              {habitError&&<p className="quick-add-error" role="alert">{habitError}</p>}
              {!dailyHabits.length&&<div className="glance-empty dashboard-empty"><span className="dashboard-empty-icon"><Target size={24}/></span><span>No habits yet</span><button type="button" className="dashboard-empty-action" onClick={()=>openHabitForm()}><Plus size={16}/> Add habit</button></div>}
              
            </section>
          </div>
          <section className="today-secondary" aria-label="Daily extras"><button type="button" className="secondary-button" style={{width:'100%',justifyContent:'space-between',height:'auto',minHeight:48,marginBottom:12,whiteSpace:'normal',textAlign:'left'}} onClick={()=>setTab('fitness')}><span style={{display:'flex',alignItems:'center',gap:10}}><Dumbbell size={19}/><span>Today's workout</span></span><ChevronRight size={18}/></button></section>


        </>}
        {tab==='schedule'&&<><div className="page-heading"><div><h1>Planner</h1></div><details className="task-action-menu planner-header-menu"><summary className="icon-button" aria-label="Planner options"><MoreHorizontal size={22}/></summary><div className="task-action-popover"><button type="button" onClick={e=>{e.currentTarget.closest('details')!.open=false;openBlockForm();}}><Plus size={18}/> Add commitment</button>{plannerView==='day'&&<button type="button" className="secondary-button" aria-pressed={compactTimeline} onClick={e=>{setCompactTimeline(v=>!v);e.currentTarget.closest('details')!.open=false;}}>{compactTimeline?'Expanded':'Compact'}</button>}</div></details></div>
          <div className="planner-view-options"><div className="appearance-segments" role="group" aria-label="Planner view">{(['day','week','month'] as const).map(v=><button type="button" key={v} aria-pressed={plannerView===v} className={plannerView===v?'selected':''} onClick={()=>setPlannerView(v)}>{v==='day'?'Day':v==='week'?'Week':'Month'}</button>)}</div></div><div className="schedule-date-row"><button className="icon-button" aria-label="Previous period" onClick={()=>{const d=new Date(selectedDate+'T12:00:00');if(plannerView==='month'){d.setDate(1);d.setMonth(d.getMonth()-1);}else d.setDate(d.getDate()-(plannerView==='week'?7:1));setSelectedDate(dateKey(d));setSmartMessage('');}}><ChevronLeft size={18}/></button><label className="planner-date-picker"><input type="date" aria-label="Choose planner date" value={selectedDate} onChange={e=>{if(e.target.value){setSelectedDate(e.target.value);setSmartMessage('');}}}/></label><button className="icon-button" aria-label="Next period" onClick={()=>{const d=new Date(selectedDate+'T12:00:00');if(plannerView==='month'){d.setDate(1);d.setMonth(d.getMonth()+1);}else d.setDate(d.getDate()+(plannerView==='week'?7:1));setSelectedDate(dateKey(d));setSmartMessage('');}}><ChevronRight size={18}/></button><button className="text-button" onClick={()=>{setSelectedDate(todayKey());setPlannerView('day');}}>Today</button></div>
          {plannerView==='day'?<><div className="timetable-week-strip">{Array.from({length:7},(_,i)=>{const d=new Date(selectedDate+'T12:00:00');d.setDate(d.getDate()-((d.getDay()+6)%7)+i);const key=dateKey(d);return <button key={key} className={key===selectedDate?'timetable-day selected':'timetable-day'} aria-pressed={key===selectedDate} aria-label={prettyDate(key,{weekday:'long',month:'long',day:'numeric',year:'numeric'})} onClick={()=>setSelectedDate(key)}><span>{d.toLocaleDateString('en-IN',{weekday:'short'})}</span><strong>{d.getDate()}</strong></button>})}</div>
          <div className="planner-action-strip"><button type="button" className="primary-button" onClick={scheduleTasks} disabled={scheduling}>{scheduling?'Finding free time…':'Auto-schedule'}</button>{compactPlanner&&<button type="button" className="secondary-button" onClick={()=>setPlannerToolsOpen(true)}>Unscheduled ({unscheduledTasks.length+overdueTasks.length})</button>}</div>{smartMessage&&<p className="schedule-message" role="status">{smartMessage}</p>}<div className="desktop-planner-grid">{renderPlannerTools(<div className={compactPlanner?(plannerToolsOpen?'planner-tools-overlay'+(touchPlacement?' touch-placement-active':''):'planner-tools-hidden'):'desktop-planner-tools'} onMouseDown={e=>{if(compactPlanner&&e.target===e.currentTarget)setPlannerToolsOpen(false);}}><div className={compactPlanner&&plannerToolsOpen?'modal-card planner-tools-sheet':'planner-tools-body'} role={compactPlanner&&plannerToolsOpen?'dialog':undefined} aria-modal={compactPlanner&&plannerToolsOpen?true:undefined} aria-label={compactPlanner&&plannerToolsOpen?'Unscheduled tasks':undefined}>{compactPlanner&&<div className="modal-heading"><h2>Tasks to plan</h2><button type="button" className="icon-button" aria-label="Close unscheduled tasks" onClick={()=>setPlannerToolsOpen(false)}><X size={20}/></button></div>}<div className="planner-tools-scroll">
          {overdueTasks.length>0&&<section className="content-section overdue-panel"><div className="section-heading"><div><h2><span className="overdue-heading-dot"/> Overdue <span className="task-count overdue-count">{overdueTasks.length}</span></h2></div></div><div className="task-list">{overdueTasks.map(t=><div className="task-row overdue-task-row" key={t.id}><button type="button" className={"task-check schedule-task-check"+(t.completed?" is-checked":"")} title={t.completed?"Mark incomplete":"Mark complete"} aria-label={t.completed?"Mark incomplete":"Mark complete"} aria-pressed={t.completed} onClick={()=>toggleTask(t)}><span className="schedule-checkbox-mark">{t.completed?<Check size={15}/>:null}</span></button><button className="task-main" onClick={()=>{setPlannerToolsOpen(false);openEditTask(t);}}><strong>{t.title}</strong><small><span className="overdue-label">OVERDUE</span>{t.dueDate||t.scheduledDate?prettyDate(t.dueDate||t.scheduledDate!,{month:'short',day:'numeric'}):'Past scheduled time'}{t.dueTime?' · '+displayTime(t.dueTime):''} · {t.durationMinutes||60} min</small></button><div className="task-row-actions"><button className="icon-button" title="Reschedule task" aria-label="Reschedule task" onClick={()=>{setPlannerToolsOpen(false);openEditTask(t);setScheduleDate(selectedDate);setScheduleRequired(true);}}><CalendarDays size={18}/></button><button className="icon-button delete-button" title="Delete task" aria-label={'Delete '+t.title} onClick={()=>{setPlannerToolsOpen(false);handleDeleteTask(t.id);}}><Trash2 size={16}/></button></div></div>)}</div></section>}
          <section className="content-section unscheduled-panel"><div className="section-heading"><div><h2>To-dos to schedule <span className="task-count">{unscheduledTasks.length}</span></h2></div></div>{unscheduledTasks.length===0?<div className="schedule-message">Nothing to schedule</div>:<div className="task-list">{unscheduledTasks.map(t=><div className="task-row" key={t.id} draggable onDragStart={()=>setDragTaskId(t.id)} onDragEnd={()=>setDragTaskId('')} onPointerDown={e=>{if(e.pointerType!=='touch'||(e.target as HTMLElement).closest('.task-row-actions,.task-check'))return;cancelPlannerHold();plannerHold.current={x:e.clientX,y:e.clientY,timer:setTimeout(()=>{plannerHold.current=null;setPlacePicker(t.id);setPlannerToolsOpen(false);},450)};}} onPointerMove={e=>{const hold=plannerHold.current;if(hold&&Math.hypot(e.clientX-hold.x,e.clientY-hold.y)>12)cancelPlannerHold();}} onPointerUp={cancelPlannerHold} onPointerCancel={cancelPlannerHold} onPointerLeave={cancelPlannerHold}><button type="button" className={"task-check schedule-task-check"+(t.completed?" is-checked":"")} title={t.completed?"Mark incomplete":"Mark complete"} aria-label={t.completed?"Mark incomplete":"Mark complete"} aria-pressed={t.completed} onClick={()=>toggleTask(t)}><span className="schedule-checkbox-mark">{t.completed?<Check size={15}/>:null}</span></button><button className="task-main" onClick={()=>{setPlannerToolsOpen(false);openEditTask(t);}}><strong>{t.title}</strong><small><i className={'priority-dot '+t.priority.toLowerCase()}/>{t.priority} priority · {t.durationMinutes||60} min</small></button><div className="task-row-actions">{!t.completed&&<><button className="icon-button" title="Schedule task" aria-label="Schedule task" onClick={()=>{setPlannerToolsOpen(false);openTaskSchedule(t);}}><CalendarDays size={18}/></button><button type="button" className="icon-button touch-place-handle" title="Tap or drag to timeline" aria-label={'Place '+t.title+' on timeline'} aria-pressed={placePicker===t.id} onPointerDown={e=>startTouchPlacement(e,t)} onPointerMove={moveTouchPlacement} onPointerUp={e=>finishTouchPlacement(e)} onPointerCancel={e=>finishTouchPlacement(e,true)} onClick={()=>{if(suppressPlaceClick.current)return;setPlacePicker(t.id);setPlannerToolsOpen(false);timelineRef.current?.scrollIntoView({block:'start'});}}><Clock3 size={17}/></button></>}<button className="icon-button delete-button" title="Delete task" aria-label={'Delete '+t.title} onClick={()=>{setPlannerToolsOpen(false);handleDeleteTask(t.id);}}><Trash2 size={16}/></button></div></div>)}</div>}</section>
          </div></div></div>)}<section className="content-section schedule-section"><div className="section-heading"><div><h2>Timeline</h2></div></div><div className="timeline-legend"><span><i className="legend-class"/> Classes & commitments</span><span><i className="legend-task"/> Tasks</span><span><i className="legend-overdue"/> Overdue</span></div><div className="planner-timeline-controls"><button type="button" className="secondary-button" onClick={()=>{const next=new Date(selectedDate+'T12:00:00');next.setDate(next.getDate()+1);setCopyDayDate(dateKey(next));setCopyDayError('');setCopyDayOpen(true);}}><Copy size={15}/> Copy tasks</button>{selectedDate===entryToday&&<button type="button" className="secondary-button" onClick={()=>{const el=timelineRef.current,line=el?.querySelector<HTMLElement>('.timetable-now-line');if(el&&line)el.scrollTo({top:el.scrollTop+line.getBoundingClientRect().top-el.getBoundingClientRect().top-el.clientHeight/2,behavior:reducedMotion?'instant':'smooth'});}}><Clock3 size={15}/> Now</button>}</div>{placePicker&&<div className="planner-place-banner" role="status"><span>Tap a free hour to place {tasks.find(t=>t.id===placePicker)?.title||'task'}</span><button type="button" className="icon-button" aria-label="Cancel placement" onClick={()=>setPlacePicker(null)}><X size={18}/></button></div>}<div ref={timelineRef} role="region" aria-label="Daily timeline" tabIndex={0} className={'full-day-timeline'+(compactTimeline?' compact-timeline':'')+(placePicker?' picking-slot':'')}>{Array.from({length:24},(_,hour)=>{const hourStart=hour*60;const label=hour===0?'12 AM':hour<12?hour+' AM':hour===12?'12 PM':(hour-12)+' PM';return <div className={"timetable-hour"+(touchPlacement?.hour===hour?" touch-drop-target":"")} key={hour} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(dragTaskId)placeTaskAt(dragTaskId,minutesToTime(hourStart));}}><div className="timetable-hour-label">{label}</div><div className="timetable-hour-content"><button className="timetable-open-slot" aria-label={(placePicker?'Place selected task at ':'Add task at ')+label} title={(placePicker?'Place task at ':'Add task at ')+label} onClick={()=>placePicker?void placeTaskAt(placePicker,minutesToTime(hourStart)):openNewTaskAt(minutesToTime(hourStart))}><Plus size={14} aria-hidden="true"/></button></div></div>})}{selectedDate===entryToday&&<div className="timetable-now-line" style={{top:`calc(var(--hour-height) * ${(clockNow.getHours()*60+clockNow.getMinutes())/60} + 7px)`}}><span>{displayTime(minutesToTime(clockNow.getHours()*60+clockNow.getMinutes()))}</span></div>}{todaysTasks.filter(t=>!t.completed&&!!t.dueTime).map(t=>{const start=timeToMinutes(t.dueTime!);const duration=t.durationMinutes||30;return <div className={"timetable-event task-event task-event-span"+(duration<=30?" task-event-compact":"")+(isTaskOverdue(t,selectedDate,clockNow)?" task-event-overdue":"")} key={t.id} data-task-colour={validTaskColour(t.colour)} draggable onDragStart={()=>setDragTaskId(t.id)} onDragEnd={()=>setDragTaskId('')} style={{top:`calc(var(--hour-height) * ${start/60} + 7px)`,height:`max(30px, calc(var(--hour-height) * ${duration/60} - 4px))`}}><button className="timetable-complete" title="Mark complete" aria-label={'Complete '+t.title} onClick={()=>toggleTask(t)}><Circle size={17}/></button><button className="timetable-event-main" onClick={()=>openEditTask(t)}><strong title={t.title}><i className={'priority-dot '+t.priority.toLowerCase()} aria-label={t.priority+' priority'}/> {t.title}</strong><span>{displayTime(t.dueTime!)} · {duration} min</span></button><div className="timetable-event-actions"><button title="Remove from schedule" aria-label={'Remove '+t.title+' from schedule'} onClick={async()=>{try{await updatePlannerTask(t.id,{scheduledDate:'',dueTime:''});setSmartMessage('Task removed from the timetable and kept in your task list.');showMomentumToast('Task unscheduled',async()=>{if(activeAccountRef.current!==t.userId)return;try{const start=timeToMinutes(t.dueTime||''),end=start+(t.durationMinutes||60),day=t.scheduledDate||t.dueDate;const blocked=blocks.some(b=>commitmentOccursOn(b,day)&&timeIntervalsOverlap(start,end,timeToMinutes(b.startTime),timeToMinutes(b.endTime)))||tasks.some(x=>x.id!==t.id&&!x.completed&&x.dueTime&&(x.scheduledDate||x.dueDate)===day&&timeIntervalsOverlap(start,end,timeToMinutes(x.dueTime),timeToMinutes(x.dueTime)+(x.durationMinutes||60)));if(blocked){showMomentumToast('Original time is occupied. Choose a free time.');return;}await updatePlannerTask(t.id,{scheduledDate:t.scheduledDate||'',dueTime:t.dueTime||''});showMomentumToast('Schedule restored');}catch{showMomentumToast('Could not restore schedule.');}});}catch(error){console.error(error);setSmartMessage('Could not remove this task from the timetable. Please try again.');}}}><CalendarDays size={15}/></button></div></div>})}{activeBlocks.map(x=>{const start=timeToMinutes(x.startTime);const duration=timeToMinutes(x.endTime)-start;return <div className="timetable-event fixed-event fixed-event-span" key={x.id} style={{top:`calc(var(--hour-height) * ${start/60} + 7px)`,height:`calc(var(--hour-height) * ${duration/60} - 14px)`}}><div><span className="timeline-type-tag class-type-tag" title={x.repeat==='weekly'?'Recurring commitment':'One-time commitment'}>{x.repeat==='weekly'?'Weekly':'Once'}</span><strong>{x.title}</strong><span>{displayTime(x.startTime)}–{displayTime(x.endTime)} · {x.repeat==='weekly'?'Weekly':'One-time'}</span></div><div className="timetable-event-actions"><button title="Edit commitment" aria-label={'Edit commitment: '+x.title} onClick={()=>openEditBlock(x)}><Pencil size={15}/></button><button title="Delete commitment" aria-label="Delete commitment" onClick={()=>handleDeleteBlock(x.id)}><Trash2 size={15}/></button></div></div>})}</div></section></div></>:<PlannerCalendar view={plannerView} date={selectedDate} tasks={tasks} blocks={blocks} onSelect={day=>{setSelectedDate(day);setPlannerView('day');}}/>}

        </>}
        {tab==='tasks'&&<><div className="page-heading"><div><h1>To-do</h1></div><div className="list-heading-actions"><button type="button" className="icon-button" title="Select items" aria-label="Select items" aria-pressed={bulkMode} onClick={()=>{setBulkMode(v=>!v);setSelectedTaskIds([]);}}><CheckCircle2 size={20}/></button><button type="button" className={"icon-button list-filter-toggle"+(taskFiltersOpen||listHasFilters?" active":"")} aria-expanded={taskFiltersOpen} aria-label="Search, filter and sort" onClick={()=>setTaskFiltersOpen(v=>!v)}><SlidersHorizontal size={20}/>{listHasFilters&&<i/>}</button></div></div>

          {quickTaskError&&<p className="quick-add-error" role="alert">{quickTaskError}</p>}
          {taskFiltersOpen&&<div className="task-tools compact-task-tools"><label className="task-search"><Search size={17}/><input aria-label="Search list" placeholder={listView==='someday'?'Search ideas…':'Search to-dos…'} value={taskQuery} onChange={e=>setTaskQuery(e.target.value)}/>{taskQuery&&<button type="button" onClick={()=>setTaskQuery('')} aria-label="Clear search"><X size={15}/></button>}</label><label className="task-tool-select"><span>Priority</span><select value={priorityFilter} onChange={e=>setPriorityFilter(e.target.value as 'All'|'High'|'Medium'|'Low')}><option>All</option><option>High</option><option>Medium</option><option>Low</option></select></label><label className="task-tool-select"><span>Sort</span><select value={taskSort} onChange={e=>setTaskSort(e.target.value as 'Date'|'Priority'|'Title')}><option>Date</option><option>Priority</option><option>Title</option></select></label>{listHasFilters&&<button type="button" className="text-button" onClick={()=>{setTaskQuery('');setPriorityFilter('All');}}>Clear filters</button>}</div>}
          {listError&&<p className="quick-add-error" role="alert">{listError}</p>}
          <AnimatePresence mode="wait" initial={false}><motion.div key={listView} {...pageMotion}>{bulkMode&&<div className="bulk-task-bar"><small>{selectedTaskIds.length} selected</small><button type="button" className="secondary-button" onClick={()=>setSelectedTaskIds(openListItems.slice(0,100).map(t=>t.id))}>Select visible</button><button type="button" className="secondary-button" disabled={!selectedTaskIds.length||bulkBusy} onClick={()=>void changeBulkPin(true)}>Pin</button><button type="button" className="secondary-button" disabled={!selectedTaskIds.length||bulkBusy} onClick={()=>void changeBulkPin(false)}>Unpin</button></div>}{taskSections.filter(section=>section.items.length).map(section=><section className="task-date-section" key={section.label}><h2>{section.label}</h2><TaskList tasks={section.items} bulkMode={bulkMode} selectedIds={selectedTaskIds} onSelect={id=>setSelectedTaskIds(old=>old.includes(id)?old.filter(x=>x!==id):old.length<100?[...old,id]:old)} onToggle={toggleTask} onEdit={openEditTask} onDuplicate={duplicateTask} onDelete={handleDeleteTask} showDate={true} emptyAction={()=>openNewTask(selectedDate,'someday')} someday={section.label==='Someday'} onSchedule={openTaskSchedule} onAddToday={addTaskToToday} movingId={movingTaskId} emptyTitle={listHasFilters?"No matching open items":completedListItems.length?"All caught up":undefined}/></section>)}{!openListItems.length&&<div className="empty-state"><ListTodo size={24}/><p>Nothing on your list yet.</p></div>}{completedListItems.length>0&&<section className="completed-list"><button type="button" className="completed-list-toggle" aria-expanded={completedExpanded} onClick={()=>setCompletedExpanded(v=>!v)}><CheckCircle2 size={18}/><strong>Completed</strong><span>{completedListItems.length}</span><ChevronRight size={17} className={completedExpanded?"expanded":""}/></button>{completedExpanded&&<TaskList tasks={completedListItems} onToggle={toggleTask} onEdit={openEditTask} onDuplicate={duplicateTask} onDelete={handleDeleteTask} showDate={listView==='todo'} emptyAction={()=>openNewTask(selectedDate,listView)} someday={listView==='someday'}/>}</section>}</motion.div></AnimatePresence></>}
        {tab==='internship'&&<><div className="page-heading personalized-heading"><div className="personal-heading-copy"><h1>Internship desk</h1><p>{prettyDate(workToday)}</p>{personalPrefs.encouragement&&<p className="personal-daily-message">{workMessage}</p>}</div></div>
          
          <section className="internship-summary work-desk-summary" aria-label="Work summary"><button type="button" onClick={()=>openDashboardTab('internship-todo')}><span>Open</span><strong>{workOpen.length}</strong></button><button type="button" onClick={()=>openDashboardTab('internship-deadlines','Overdue')}><span>Overdue</span><strong>{workOverdue.length}</strong></button><button type="button" onClick={()=>openDashboardTab('internship-todo','Completed')}><span>Completed</span><strong>{internshipTasks.length-workOpen.length}</strong></button></section>
          {internshipError&&!internshipFormOpen&&<p className="quick-add-error" role="alert">{internshipError}</p>}
          <div className="work-overview-grid"><section className="glance-panel work-glance"><div className="section-heading"><h2>Priority queue</h2><button type="button" className="work-desk-link" onClick={()=>openDashboardTab('internship-todo')}>All work <ChevronRight size={16}/></button></div>{workPriorities.slice(0,5).map(t=><div className="glance-row" key={t.id}><button type="button" className="work-desk-icon" aria-label={'Complete '+t.title} disabled={workPending.includes(t.id)} onClick={()=>void toggleInternshipTask(t)}><Circle size={20}/></button><button type="button" className="work-desk-title" onClick={()=>openInternshipForm(t)}><strong>{t.title}</strong><small>{t.priority} priority{t.dueDate?' · '+(t.dueDate<workToday?'Overdue':t.dueDate===workToday?'Due today':prettyDate(t.dueDate,{month:'short',day:'numeric'})):''}</small></button></div>)}{!workOpen.length&&<div className="glance-empty">No open work </div>}</section>
          <section className="glance-panel work-glance"><div className="section-heading"><h2>Deadlines <small className="work-desk-count">{workDueToday.length} today</small></h2><button type="button" className="work-desk-link" onClick={()=>openDashboardTab('internship-deadlines')}>View all <ChevronRight size={16}/></button></div>{workDated.slice(0,5).map(t=><div className="glance-row" key={t.id}><span className="glance-symbol glance-peach"><CalendarDays size={17}/></span><button type="button" className="work-desk-title" onClick={()=>openInternshipForm(t)}><strong>{t.title}</strong><small className={t.dueDate<workToday?'glance-overdue':''}>{t.dueDate<workToday?'Overdue · ':t.dueDate===workToday?'Today · ':''}{prettyDate(t.dueDate,{month:'short',day:'numeric'})}</small></button></div>)}{!workDated.length&&<div className="glance-empty">No deadlines yet </div>}</section></div></>}
        {(tab==='internship-todo'||tab==='internship-deadlines')&&<><div className="page-heading"><div><h1>{tab==='internship-todo'?'Work to-do':'Deadlines'}</h1></div><div className="list-heading-actions"><button type="button" className={'icon-button list-filter-toggle'+(workFiltersOpen||!!internshipSearch||internshipFilter!=='Open'?' active':'')} aria-label="Filter internship work" aria-expanded={workFiltersOpen} onClick={()=>setWorkFiltersOpen(v=>!v)}><SlidersHorizontal size={20}/></button></div></div>

          {!workFiltersOpen&&(!!internshipSearch||internshipFilter!=='Open')&&<button type="button" className="text-button active-work-filter" onClick={()=>setWorkFiltersOpen(true)}>Filtered: {internshipFilter}{internshipSearch?' · Search':''}</button>}{workFiltersOpen&&<div className="work-list-tools"><label className="task-search internship-search"><Search size={17}/><input aria-label="Search internship work" placeholder="Search work…" value={internshipSearch} onChange={e=>setInternshipSearch(e.target.value)}/>{internshipSearch&&<button type="button" onClick={()=>setInternshipSearch('')} aria-label="Clear search"><X size={15}/></button>}</label><div className="filter-row">{(['Open','Overdue','Completed','All'] as const).map(f=><button key={f} className={internshipFilter===f?'filter-pill selected':'filter-pill'} aria-pressed={internshipFilter===f} onClick={()=>setInternshipFilter(f)}>{f}<span>{workBase.filter(t=>f==='All'||(f==='Open'?!t.completed:f==='Completed'?t.completed:!t.completed&&!!t.dueDate&&t.dueDate<workToday)).length}</span></button>)}</div></div>}{internshipError&&!internshipFormOpen&&<p className="quick-add-error" role="alert">{internshipError}</p>}
          <div className="internship-work-list">{(tab==='internship-deadlines'?deadlineGroups:[{label:'',items:workVisible}]).map(group=><section className="work-date-group" key={group.label||'work'}>{group.label&&<h3>{group.label}<span>{group.items.length}</span></h3>}{group.items.map(task=><article className={'internship-work-card'+(task.completed?' completed':'')} key={task.id}><button className="task-check" type="button" aria-label={(task.completed?'Reopen ':'Complete ')+task.title} aria-pressed={task.completed} disabled={workPending.includes(task.id)} onClick={()=>toggleInternshipTask(task)}>{task.completed?<Check size={15}/>:<Circle size={19}/>}</button><button className="internship-work-main" type="button" aria-label={'Edit '+task.title} onClick={()=>openInternshipForm(task)}><strong>{task.title}</strong>{task.notes&&<span>{task.notes}</span>}<small>{task.dueDate?<><CalendarDays size={13}/>{prettyDate(task.dueDate,{weekday:'short',month:'short',day:'numeric',year:'numeric'})}</>:<><CalendarDays size={13}/>No deadline set</>}{!task.completed&&!!task.dueDate&&task.dueDate<todayKey()&&<em>OVERDUE</em>}<i className={'priority-dot '+task.priority.toLowerCase()}/>{task.priority} priority</small></button><details className="task-action-menu" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))e.currentTarget.open=false;}} onKeyDown={e=>{if(e.key==='Escape'){e.currentTarget.open=false;e.currentTarget.querySelector('summary')?.focus();}}}><summary className="icon-button" aria-label={'Actions for '+task.title}><MoreHorizontal size={20}/></summary><div className="task-action-popover"><button type="button" onClick={e=>{const menu=e.currentTarget.closest('details');if(menu)menu.open=false;openInternshipForm(task);}}><Pencil size={16}/> Edit</button><button type="button" onClick={e=>{const menu=e.currentTarget.closest('details');if(menu)menu.open=false;removeInternshipTask(task);}}><Trash2 size={16}/> Delete</button></div></details></article>)}</section>)}{!workVisible.length&&<div className="empty-state work-empty-state"><div className="empty-icon">{tab==='internship-deadlines'?<CalendarDays size={23}/>:<BriefcaseBusiness size={23}/>}</div><strong>{secondarySync.work==='loading'?'Loading work…':secondarySync.work==='error'?'Could not load work':!workBase.length?(tab==='internship-deadlines'?'No deadlines yet':'No work yet'):(tab==='internship-deadlines'?'No matching deadlines':'No matching work')}</strong><p>{secondarySync.work==='loading'?'Syncing your workspace.':secondarySync.work==='error'?'Check your connection and reload.':!workBase.length?(tab==='internship-deadlines'?'Keep track of upcoming due dates.':'Add your first internship to-do.'):'Try a different search or filter.'}</p>{secondarySync.work==='ready'&&workBase.length>0&&(<button type="button" className="secondary-button" onClick={()=>{setInternshipSearch('');setInternshipFilter('All');}}>Clear filters</button>)}</div>}</div></>}
        {tab==='upcoming'&&<><div className="page-heading"><div><h1>Upcoming</h1><p>Next 14 days</p></div><button className="primary-button" onClick={()=>openNewTask(todayKey())}><Plus size={18}/> Add task</button></div>{upcomingDays.length===0?<div className="empty-state"><div className="empty-icon"><CalendarRange size={23}/></div><strong>Nothing coming up</strong><button className="secondary-button" onClick={()=>openNewTask(todayKey())}><Plus size={16}/> Add a task</button></div>:upcomingDays.map(day=><section className="content-section" key={day.key}><div className="section-heading"><div><h2>{day.label}</h2><p>{day.items.length} task{day.items.length===1?'':'s'} planned</p></div></div><TaskList tasks={day.items} onToggle={toggleTask} onEdit={openEditTask} onDuplicate={duplicateTask} onDelete={handleDeleteTask} showDate emptyAction={()=>openNewTask(day.key)}/></section>)}</>}
        {tab==='habits'&&<><div className="page-heading"><div><h1>Habits</h1></div><button type="button" className="secondary-button" onClick={()=>setTab('fitness')}><Dumbbell size={18}/> Workout</button></div><div className="habit-date-note habit-date-navigation"><button type="button" className="icon-button" aria-label="Previous week" onClick={()=>{const d=new Date(selectedDate+'T12:00:00');d.setDate(d.getDate()-7);setSelectedDate(dateKey(d));setHabitError('');}}><ChevronLeft size={19}/></button><strong>{prettyDate(selectedDate)}</strong><button type="button" className="icon-button" aria-label="Next week" onClick={()=>{const d=new Date(selectedDate+'T12:00:00');d.setDate(d.getDate()+7);setSelectedDate(dateKey(d));setHabitError('');}}><ChevronRight size={19}/></button><button type="button" className="text-button" onClick={()=>{setSelectedDate(todayKey());setHabitError('');}}>Today</button></div><div className="timetable-week-strip habit-week-strip">{Array.from({length:7},(_,i)=>{const d=new Date(mondayWeekStart(selectedDate)+"T12:00:00");d.setDate(d.getDate()+i);const key=dateKey(d);return <button type="button" key={key} className={key===selectedDate?"timetable-day selected":"timetable-day"} aria-pressed={key===selectedDate} aria-label={prettyDate(key,{weekday:"long",month:"long",day:"numeric",year:"numeric"})} onClick={()=>{setSelectedDate(key);setHabitError("");}}><span>{d.toLocaleDateString("en-IN",{weekday:"short"})}</span><strong>{d.getDate()}</strong></button>})}</div>{habitError&&<div className="habit-error-banner" role="alert">{habitError}</div>}<HabitList onCreate={()=>openHabitForm()} onTemplate={openHabitForm} habits={habits} checkins={checkins} date={selectedDate} onToggle={toggleHabit} onQuit={logQuitHabit} pending={habitPending} onSkip={skipHabit} onRecord={recordHabitValue} onEdit={openEditHabit} onArchive={toggleHabitArchive} onDelete={handleDeleteHabit}/></>}
        {tab==='progress'&&<><div className="page-heading"><div><h1>Progress</h1></div></div><section className="content-section progress-summary-card"><div className="section-heading"><h2>Today</h2></div><div className="progress-summary-grid"><div><span><ListTodo size={17}/> Tasks</span><strong>{tasksLoaded?week[6].done:'—'}<small> / {tasksLoaded?week[6].total:'—'}</small></strong><ProgressRing done={week[6].done} total={week[6].total} size={38}/></div><div><span><Target size={17}/> Habits</span><strong>{habitsLoaded&&secondarySync.checkins==='ready'?(habitHistory90[89]?.completed||0):'—'}<small> / {habitsLoaded?(habitHistory90[89]?.total||0):'—'}</small></strong><ProgressRing done={habitHistory90[89]?.completed||0} total={habitHistory90[89]?.total||0} size={38}/></div></div>{historyDays===0&&<small className="progress-empty-note">Your activity will appear here as you complete tasks and habits.</small>}</section><section className="content-section entry-streak-progress"><div className="section-heading"><h2>Consistency</h2></div><div className="entry-streak-totals"><div><span style={{display:'flex',alignItems:'center',gap:6}}><Flame size={19}/> Streak</span><strong style={{display:'flex',alignItems:'center',gap:8}}>{entryReady?entryStreak.current:'—'} <StreakStatus ready={entryReady} logged={entryStreak.loggedToday}/></strong><small style={{display:'flex',alignItems:'center',gap:5}} title="Best streak"><Trophy size={13}/> {entryReady?entryStreak.best:'—'}</small></div><div><span style={{display:'flex',alignItems:'center',gap:6}}><Target size={19}/> Habits</span><strong>{secondarySync.checkins==='ready'?habitActivityStreak:'—'} <small>days</small></strong></div></div><div className="entry-streak-days" aria-label="All tasks completed in the last seven days">{entryStreak.recent.map(d=><span className={'entry-day'+(d.logged&&entryReady?' logged':'')+(d.key===entryToday?' current':'')} key={d.key}><span>{d.logged&&entryReady?<Check size={13}/>:<span className="entry-day-dot"/>}</span><small>{d.label.slice(0,1)}</small></span>)}</div><details className="entry-streak-explanation"><summary><Info size={14}/> Streak rules</summary><p>Complete every dated personal task for today to earn 1 day. Incomplete days and days without tasks show 0. Consecutive completed days build the streak. Undoing completion removes credit. Habits, internship work, undated ideas and commitments do not count. Past results use the task dates and recorded completion times; edits or deletions may change history.</p></details></section><section className="content-section chart-section"><div className="section-heading"><div><h2>Last 7 days</h2></div></div><div className="weekly-chart">{week.map(d=><div className="chart-column" key={d.key}><div className="chart-value">{d.done}/{d.total}</div><div className="chart-bar-area"><div className="chart-bar" style={{height:(d.total?Math.max(6,d.done/d.total*100):0)+'%'}}/></div><span>{d.label}</span></div>)}</div></section><section className="content-section chart-section"><div className="section-heading"><div><h2>Habit history · Last 90 days</h2></div></div><div className="overview-grid progress-overview"><div className="overview-card"><span className="habit-summary-label">COMPLETION RATE</span><strong className="stat-number">{history90Possible?Math.round(history90Completed/history90Possible*100)+'%':'—'}</strong><div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:6}}><span className="stat-caption">{history90Completed}/{history90Possible}</span><ProgressRing done={history90Completed} total={history90Possible} size={34}/></div></div><div className="overview-card"><span className="habit-summary-label">SKIPS USED</span><strong className="stat-number">{history90Skips}</strong></div></div><div style={{display:'grid',gridTemplateColumns:'repeat(15,minmax(0,1fr))',gap:5,marginTop:16}}>{habitHistory90.map(day=><div key={day.key} title={day.key+': '+day.completed+' completed, '+day.skipped+' skipped, '+Math.max(0,day.total-day.completed-day.skipped)+' missed'} style={{aspectRatio:'1',minWidth:0,borderRadius:4,background:day.total===0?'var(--surface-muted, #e8e8e8)':day.skipped>0&&day.completed===0?'#d6ad55':day.percent>=100?'#397c59':day.percent>=50?'#83b997':day.percent>0?'#c3dfcb':'var(--surface-muted, #e8e8e8)'}} aria-label={day.key+' habit progress'} />)}</div><div style={{display:'flex',gap:14,flexWrap:'wrap',fontSize:12,marginTop:12,color:'var(--text-muted, #777)'}}><span>■ Completed</span><span style={{color:'#d6ad55'}}>■ Skip used</span><span>■ No completion</span></div></section><details className="content-section progress-extra"><summary>Rewards &amp; achievements</summary><section className="content-section reward-level-card"><div className="reward-level-top"><div><span>Habit rewards</span><h2>Level {Math.floor(rewardXP/100)+1}</h2></div><details className="reward-info"><summary aria-label="How XP is earned"><Info size={18}/></summary><p>Earn 10 XP per completed check-in or 15 XP per measurable target. Skips earn no XP. Every 100 XP advances a level.</p></details></div><div className="reward-progress-label"><strong>{rewardXP%100}/100 XP</strong><span>{rewardXP} total XP</span></div><div className="reward-progress-track" role="progressbar" aria-label="Level XP" aria-valuemin={0} aria-valuemax={100} aria-valuenow={rewardXP%100}><i style={{width:(rewardXP%100)+'%'}}/></div></section><section className="content-section achievement-section"><div className="section-heading"><h2>Achievements</h2></div>{[{name:'First win',icon:'🏅',value:rewardCheckins.length,target:1},{name:'7 active days',icon:'🔥',value:rewardDays.size,target:7},{name:'500 XP milestone',icon:'⭐',value:rewardXP,target:500}].map(a=><div className="achievement-row" key={a.name}><span className="habit-emoji">{a.icon}</span><div><strong>{a.name}</strong><div className="reward-progress-track"><i style={{width:Math.min(100,a.value/a.target*100)+'%'}}/></div></div><small>{a.value>=a.target?'Unlocked':Math.min(a.value,a.target)+'/'+a.target}</small></div>)}</section></details></>}
        {tab==='settings'&&<><div className="page-heading"><div><h1>Settings</h1></div></div><section className="content-section settings-section personalization-section"><div className="section-heading"><h2>Personalization</h2></div><div className="settings-list"><form className="settings-row personal-name-form" onSubmit={e=>{e.preventDefault();const name=personalNameDraft.trim().slice(0,32);savePersonalPreferences({name});setPersonalNameDraft(name);}}><div className="settings-icon"><Sun size={19}/></div><label className="settings-copy"><strong>Preferred name</strong><input aria-label="Preferred name" placeholder={user.displayName?.trim().split(/\s+/)[0]||'Your name'} value={personalNameDraft} maxLength={32} onChange={e=>setPersonalNameDraft(e.target.value)}/></label><button type="submit" className="secondary-button" disabled={personalNameDraft.trim()===personalPrefs.name}>Save</button></form>{([{key:'greeting',title:'Time-based greeting',icon:Sun},{key:'encouragement',title:'Daily progress messages',icon:TrendingUp},{key:'shloka',title:'Daily shloka',icon:Target}] as const).map(({key,title,icon:Icon})=><label className="settings-row personal-preference-row" key={key}><span className="settings-icon"><Icon size={19}/></span><span className="settings-copy"><strong>{title}</strong></span><input type="checkbox" role="switch" checked={personalPrefs[key]} onChange={e=>savePersonalPreferences({[key]:e.target.checked})}/></label>)}</div><label className="settings-row"><span>Wake-up hour (24-hour)</span><input aria-label="Wake-up hour" type="number" min={0} max={23} value={wakeHour} onChange={e=>changeWakeHour(Math.max(0,Math.min(23,Number(e.target.value)||0)))}/></label><label className="settings-row"><span>Gym time</span><input type="time" aria-label="Gym time" value={gymTime} onChange={e=>changeGymTime(e.target.value||'15:30')}/></label><p className="personal-preference-note">Personal preferences, gym time, wake-up hour and workout history sync after they are saved. Appearance, device lock and notification permissions stay on this device.</p>{personalPrefsError&&<p role="alert" className="quick-add-error">{personalPrefsError}</p>}</section><section className="content-section settings-section appearance-settings"><div className="section-heading"><h2>Appearance</h2></div><div className="settings-list"><div className="appearance-option"><strong>Theme</strong><div className="appearance-segments" role="group" aria-label="Theme">{(['light','dark','system'] as const).map(value=><button type="button" key={value} aria-pressed={appearance.theme===value} className={appearance.theme===value?'selected':''} onClick={()=>changeAppearance({theme:value})}>{value==='light'?<Sun size={16}/>:value==='dark'?<Moon size={16}/>:<Smartphone size={16}/>} {value==='light'?'Light':value==='dark'?'Dark':'System'}</button>)}</div></div><div className="appearance-option"><strong>Accent colour</strong><div className="appearance-swatches" role="group" aria-label="Accent colour">{appearanceAccents.map(a=><button type="button" key={a.id} title={a.name} aria-label={a.name} aria-pressed={appearance.accent===a.id} onClick={()=>changeAppearance({accent:a.id})} style={{background:a.swatch}}>{appearance.accent===a.id&&<Check size={18}/>}</button>)}</div><small>{appearanceAccents.find(a=>a.id===appearance.accent)?.name}</small></div><div className="appearance-option"><strong>Text size</strong><div className="appearance-segments" role="group" aria-label="Text size">{(['small','standard','large'] as const).map(value=><button type="button" key={value} aria-pressed={appearance.size===value} className={appearance.size===value?'selected':''} onClick={()=>changeAppearance({size:value})}>{value==='small'?'Small':value==='large'?'Large':'Standard'}</button>)}</div></div><label className="appearance-option"><strong>Font style</strong><select value={appearance.font} onChange={e=>changeAppearance({font:e.target.value as Appearance['font']})}><option value="system">System default</option><option value="rounded">Rounded sans-serif</option><option value="readable">Open sans-serif</option></select></label><label className="settings-row personal-preference-row"><span className="settings-copy"><strong>High contrast</strong></span><input type="checkbox" role="switch" checked={appearance.contrast} onChange={e=>changeAppearance({contrast:e.target.checked})}/></label><label className="settings-row personal-preference-row"><span className="settings-copy"><strong>Reduce animations</strong></span><input type="checkbox" role="switch" checked={appearance.motion} onChange={e=>changeAppearance({motion:e.target.checked})}/></label><div className="appearance-preview"><strong>Your day, your pace.</strong><small>Text and accent preview</small><span className="appearance-preview-accent"><Check size={15}/> Ready for today</span></div><button className="secondary-button appearance-reset" type="button" onClick={()=>setAppearance({...appearanceDefaults})}><Undo2 size={16}/> Reset appearance</button></div><p className="personal-preference-note">Saved on this device. Internship keeps its separate colour identity.</p><p className="personal-preference-note">Keyboard: N to add, T for Today, / to search.</p></section><section className="content-section settings-section"><div className="section-heading"><div><h2>Privacy & lock</h2></div></div><div className="settings-list"><div className="settings-row"><div className="settings-icon"><ShieldCheck size={19}/></div><div className="settings-copy"><strong>App lock</strong><span>{blockLockHash?'On':'Off'}</span></div><button type="button" className="secondary-button" onClick={startBlockLockSetup}>{blockLockHash?'Change lock':'Set up lock'}</button></div>{blockLockHash&&<button type="button" className="settings-row settings-action" onClick={startBlockLockDisable}><div className="settings-icon"><ShieldCheck size={19}/></div><div className="settings-copy"><strong>Turn off app lock</strong><span>Confirm your current block password</span></div><ChevronRight size={18}/></button>}</div></section><section className="content-section settings-section"><div className="section-heading"><div><h2>Reminders</h2></div></div><div className="settings-list"><label className="settings-row"><span>Reminders enabled</span><input type="checkbox" role="switch" checked={notificationsEnabled} onChange={e=>{if(e.target.checked)setAlertsOpen(true);else{setNotificationsEnabled(false);localStorage.setItem('KRAM-notifications','off');}}}/></label>{(appOpenCount>=3||planReminder)&&<div className="daily-reminder-setting"><strong>Plan your day</strong><p>A quiet daily reminder at a time you choose. On the web, reminders need KRAM to be open; Android can schedule them in advance.</p><label>Reminder time <input type="time" value={planReminderTime} onChange={e=>{setPlanReminderTime(e.target.value);if(planReminder)setPlanReminder(e.target.value);}}/></label><button type="button" className="secondary-button" onClick={()=>{if(planReminder)setPlanReminder('');else{setPlanReminder(planReminderTime||'07:00');if(!notificationsEnabled)setAlertsOpen(true);}}}>{planReminder?'Turn off daily reminder':'Set daily reminder'}</button></div>}<button type="button" className="settings-row settings-action" onClick={()=>{setWhatsNewOpen(true);}}><div className="settings-icon"><TrendingUp size={19}/></div><div className="settings-copy"><strong>What’s new</strong></div><ChevronRight size={18}/></button><button type="button" className="settings-row settings-action" onClick={()=>setAlertsOpen(true)}><div className="settings-icon"><BellRing size={19}/></div><div className="settings-copy"><strong>Reminder settings</strong><span>{notificationsEnabled?'Notifications enabled':'Notifications not enabled'} · Sound and vibration</span></div><ChevronRight size={18}/></button><button type="button" className="settings-row settings-action" onClick={()=>setAlertsOpen(true)}><div className="settings-icon"><Smartphone size={19}/></div><div className="settings-copy"><strong>App updates</strong><span>{Capacitor.getPlatform()==='android'?(installedVersion?'Installed v'+installedVersion:'Check installed version'):'Web version · refresh for updates'}</span></div><ChevronRight size={18}/></button></div></section><section className="content-section settings-section"><div className="section-heading"><h2>Data and backup</h2></div><button type="button" className="secondary-button" onClick={()=>{setBackupText('');setBackupMessage('');setRestoreText('');setRestorePreview(null);setRestoreMessage('');setExportOpen(true);}}><Archive size={16}/> Export planner data</button><p className="personal-preference-note">Export synced personal and internship entries, habits, check-ins and commitments. No passwords or lock codes.</p></section><section className="content-section settings-section"><div className="section-heading"><div><h2>Account</h2></div></div><div className="settings-list"><div className="settings-row"><div className="settings-icon"><ShieldCheck size={19}/></div><div className="settings-copy"><strong>{user.displayName||'My planner'}</strong><span>{user.email}</span></div><button type="button" className="secondary-button sign-out-button" onClick={()=>{if(window.confirm('Sign out of KRAM? Your synced planner data will remain in your account.'))void signOut(auth);}}>Sign out</button></div></div></section></>}
      </motion.div></AnimatePresence>
    </main>
    {touchPlacement&&<div className="touch-drag-preview" aria-hidden="true" style={{left:Math.max(8,Math.min(window.innerWidth-180,touchPlacement.x-80)),top:Math.max(8,touchPlacement.y-54)}}>{tasks.find(t=>t.id===touchPlacement.id)?.title||"Task"}{touchPlacement.hour!==null?" · "+displayTime(minutesToTime(touchPlacement.hour*60)):""}</div>}
     {(blockLockSetup||blockLockDisable||isLocked)&&<div className="block-lock-screen" role="dialog" aria-modal="true" aria-label={blockLockDisable?'Turn off app lock':'Four-block app lock'}><div className="block-lock-glow"/><div className="block-lock-panel"><div className="block-lock-mark"><img src="/kram-icon.svg" alt="KRAM"/></div><h2>{blockLockSetup?(blockLockStage==='create'?'Create your block lock':'Confirm your block lock'):blockLockDisable?'Turn off app lock':'KRAM is locked'}</h2><p>{blockLockSetup?(blockLockStage==='create'?'Tap any sequence. Repeats allowed.':'Repeat your sequence.'):blockLockDisable?'Enter your current block password to disable the lock on this device.':'Enter your sequence.'}</p><div className="block-lock-grid" role="group" aria-label="Four block password">{[0,1,2,3].map(index=><button key={index} type="button" aria-label={['Top left block','Top right block','Bottom left block','Bottom right block'][index]} disabled={blockLockVerifying} className={((blockLockSetup?blockLockSequence:unlockSequence).includes(index)?'selected':'')} onClick={()=>tapLockBlock(index,blockLockSetup?'setup':'unlock')}/>)}</div><div className="block-lock-dots" aria-label={(blockLockSetup?blockLockSequence:unlockSequence).length+' taps entered'}>{Array.from({length:Math.max(4,(blockLockSetup?blockLockSequence:unlockSequence).length)},(_,i)=><span key={i} className={i<(blockLockSetup?blockLockSequence:unlockSequence).length?'filled':''}/>)}</div>{blockLockError&&<p className="block-lock-error" role="alert">{blockLockError}</p>}<div className="block-lock-actions"><button type="button" className="secondary-button" disabled={blockLockVerifying} onClick={()=>{if(blockLockSetup){if(blockLockStage==='confirm'){setBlockLockStage('create');setBlockLockFirst([]);}setBlockLockSequence([]);setBlockLockError('');}else{setUnlockSequence([]);setBlockLockError('');}}}>Clear</button><button type="button" className="primary-button" disabled={blockLockVerifying} onClick={()=>void finishBlockLockEntry()}>{blockLockVerifying?'Checking…':blockLockSetup?(blockLockStage==='create'?'Continue':'Save lock'):blockLockDisable?'Turn off':'Unlock'}</button></div>{(blockLockSetup||blockLockDisable)&&<button type="button" className="text-button block-lock-cancel" disabled={blockLockVerifying} onClick={()=>{if(blockLockDisable)cancelBlockLockDisable();else setBlockLockSetup(false);}}>Cancel</button>}</div></div>}
    <AnimatePresence>{copyDayOpen&&<motion.div key="copy-day" className="modal-backdrop kram-motion-backdrop" {...sheetBackdropMotion}><motion.section {...sheetMotion} className="modal-card kram-motion-sheet" role="dialog" aria-modal="true" aria-label="Copy scheduled tasks"><div className="modal-heading"><h2>Copy scheduled tasks</h2><button type="button" className="icon-button" disabled={copyDayBusy} aria-label="Close copy schedule" onClick={()=>setCopyDayOpen(false)}><X size={18}/></button></div><p>Copy unfinished tasks at the same times. Commitments, deadlines and reminders will not be copied.</p><label>Destination date<input type="date" value={copyDayDate} onChange={e=>setCopyDayDate(e.target.value)}/></label>{copyDayError&&<p role="alert">{copyDayError}</p>}<div className="modal-actions"><button className="primary-button" type="button" disabled={copyDayBusy||!copyDayDate||copyDayDate===selectedDate} onClick={()=>void copyDaySchedule()}>{copyDayBusy?'Copying…':'Copy tasks'}</button></div></motion.section></motion.div>}</AnimatePresence>
    <AnimatePresence>{exportOpen&&<motion.div key="export-data" className="modal-backdrop kram-motion-backdrop" {...sheetBackdropMotion}><motion.section {...sheetMotion} className="modal-card kram-motion-sheet" role="dialog" aria-modal="true" aria-label="Export planner data"><div className="modal-heading"><h2>Export planner data</h2><button type="button" className="icon-button" disabled={restoreBusy} aria-label="Close export" onClick={()=>{setExportOpen(false);setBackupText('');setRestoreText('');setRestorePreview(null);}}><X size={18}/></button></div><p>Read your synced data from the server and save a private JSON copy. Restore missing entries from a backup made by this same account.</p><button type="button" className="secondary-button" disabled={backupBusy} onClick={()=>void prepareBackup()}>{backupBusy?'Preparing…':'Prepare export'}</button>{backupMessage&&<p role="status">{backupMessage}</p>}{backupText&&<><button type="button" className="primary-button" onClick={()=>void downloadBackup()}>{Capacitor.isNativePlatform()?'Share backup file':'Download backup'}</button><details><summary>View JSON</summary><textarea aria-label="Backup JSON" readOnly rows={6} value={backupText} onFocus={e=>e.target.select()}/></details></>}<section className="backup-restore"><h3>Restore missing entries</h3><p>Use your own KRAM JSON backup. Existing entries are skipped. Finish syncing on all devices and avoid editing during restoration.</p><label>Choose backup file<input type="file" accept=".json,application/json" disabled={restoreBusy} onChange={e=>void readRestoreFile(e.target.files?.[0])}/></label>{restorePreview&&<p role="status">{restorePreview.missing} missing records · {restorePreview.existing} already present.</p>}{restorePreview&&<button className="primary-button" type="button" disabled={restoreBusy||!restorePreview.missing||!online||pendingWrites||cachedData} onClick={()=>void performRestore()}>{restoreBusy?'Restoring…':'Restore missing records'}</button>}{restoreMessage&&<p role="status">{restoreMessage}</p>}</section></motion.section></motion.div>}</AnimatePresence>
    <AnimatePresence>{quickAddOpen&&<motion.div key="quick-add" className="modal-backdrop kram-motion-backdrop" {...sheetBackdropMotion} onMouseDown={e=>{if(e.target===e.currentTarget&&!quickTaskSaving)setQuickAddOpen(false)}}><motion.form {...sheetMotion} className="modal-card kram-motion-sheet quick-entry-sheet" role="dialog" aria-modal="true" aria-label="Quick add task" onSubmit={saveQuickTask}><div className="modal-heading"><h2>Add task</h2><button type="button" className="icon-button" aria-label="Close quick add" disabled={quickTaskSaving} onClick={()=>setQuickAddOpen(false)}><X size={20}/></button></div><label className="quick-entry-label">Task<input aria-label="Task name and optional time" placeholder="Study SEO 7pm 1h" maxLength={120} value={quickTaskTitle} onChange={e=>setQuickTaskTitle(e.target.value)}/></label><div className="entry-segments" role="group" aria-label="Task destination"><button type="button" aria-pressed={!quickAddSomeday} className={!quickAddSomeday?'selected':''} onClick={()=>setQuickAddSomeday(false)}>Plan a day</button><button type="button" aria-pressed={quickAddSomeday} className={quickAddSomeday?'selected':''} onClick={()=>setQuickAddSomeday(true)}>Someday</button></div>{!quickAddSomeday&&<label className="quick-entry-date">Date<input aria-label="Quick task date" type="date" required value={quickAddDate} onChange={e=>setQuickAddDate(e.target.value)}/></label>}<p className="quick-preview" role="status">{quickTaskTitle.trim()?(quickAddSomeday?quickTaskTitle.trim()+' · Someday':parsedQuick.title+' · '+prettyDate(quickAddDate||todayKey(),{month:'short',day:'numeric'})+(parsedQuick.time?' · '+displayTime(parsedQuick.time)+' · '+parsedQuick.duration+' min':'')):'Enter a title, or add a time and duration.'}</p>{quickTaskError&&<p role="alert" className="quick-add-error">{quickTaskError}</p>}<div className="modal-actions"><button type="button" className="secondary-button" disabled={quickTaskSaving} onClick={()=>{const text=quickTaskTitle;setQuickAddOpen(false);openNewTask(quickAddDate,quickAddSomeday?'someday':'todo');setTitle(quickAddSomeday?text:parsedQuick.title);if(!quickAddSomeday){setDueDate(quickAddDate);if(parsedQuick.time&&timeToMinutes(parsedQuick.time)+parsedQuick.duration<1440){setDueTime(parsedQuick.time);setEndTime(minutesToTime(timeToMinutes(parsedQuick.time)+parsedQuick.duration));}}}}>More options</button><button type="submit" className="primary-button" disabled={quickTaskSaving||!quickTaskTitle.trim()||(!quickAddSomeday&&!quickAddDate)}>{quickTaskSaving?'Adding…':'Add task'}</button></div></motion.form></motion.div>}</AnimatePresence>
    <AnimatePresence>{workspaceSearchOpen&&<motion.div key="workspace-search" className="modal-backdrop kram-motion-backdrop" {...sheetBackdropMotion} onMouseDown={e=>{if(e.target===e.currentTarget)setWorkspaceSearchOpen(false)}}><motion.section {...sheetMotion} className="modal-card kram-motion-sheet workspace-search-sheet" role="dialog" aria-modal="true" aria-label="Search workspace"><div className="modal-heading"><h2>Search {workspaceMode==='internship'?'work':'personal'}</h2><button type="button" className="icon-button" aria-label="Close search" onClick={()=>setWorkspaceSearchOpen(false)}><X size={19}/></button></div><input type="search" aria-label="Search entries" placeholder="Search your entries" value={workspaceSearchText} onChange={e=>setWorkspaceSearchText(e.target.value)}/><div className="workspace-search-results" role="status">{!searchTerm?<small>Enter a name or keyword.</small>:!workspaceSearchResults.length?<small>No matching entries.</small>:workspaceSearchResults.map(result=><button type="button" key={result.kind+result.id} onClick={()=>{setWorkspaceSearchOpen(false);result.open();}}><span>{result.title}</span><small>{result.kind}</small><ChevronRight size={16}/></button>)}</div></motion.section></motion.div>}</AnimatePresence>
    <AnimatePresence>{alertsOpen&&<motion.div key="alertsOpen" className="modal-backdrop kram-motion-backdrop" {...sheetBackdropMotion} onMouseDown={e=>{if(e.target===e.currentTarget)setAlertsOpen(false)}}><motion.section {...sheetMotion} className="modal-card kram-motion-sheet" role="dialog" aria-modal="true" aria-label="Notification and update settings"><div className="modal-heading"><div><h2>Notification settings</h2></div><button type="button" className="icon-button" aria-label="Close notification settings" onClick={()=>setAlertsOpen(false)}><X size={19}/></button></div><button type="button" className="primary-button alert-enable" onClick={async()=>{let enabled=false;if(Capacitor.isNativePlatform()){const permission=await LocalNotifications.requestPermissions();enabled=permission.display==='granted';if(enabled){const exact=await LocalNotifications.checkExactNotificationSetting();if(exact.exact_alarm!=='granted'){await LocalNotifications.changeExactNotificationSetting();setReminderRefresh(v=>v+1);}}}else{if(!('Notification' in window)){setSmartMessage('This browser does not support notifications.');return;}enabled=(await Notification.requestPermission())==='granted';}setNotificationsEnabled(enabled);localStorage.setItem('KRAM-notifications',enabled?'on':'off');setSmartMessage(enabled?'Notifications enabled.':'Notification permission was not granted.');}}>{notificationsEnabled?'✓ ':''}{Capacitor.isNativePlatform()?'Enable Android notifications':'Enable browser notifications'}</button>{notificationsEnabled&&<button type="button" className="secondary-button alert-enable" onClick={sendTestNotification}>Send test notification</button>}<p className="alert-settings-note" role="status">{smartMessage}</p>{reminderStatus&&<p className="alert-settings-note" role="status">{reminderStatus}</p>}{reminderSyncError&&<p className="alert-settings-note" role="alert">{reminderSyncError}</p>}{!Capacitor.isNativePlatform()&&<p className="alert-settings-copy">Browser reminders require KRAM to remain open. Android reminders can run when the app is closed.</p>}<label className="alert-toggle"><span><strong>Alert sound</strong><small>Reminder sound</small></span><input type="checkbox" checked={soundEnabled} onChange={e=>{setSoundEnabled(e.target.checked);localStorage.setItem('KRAM-sound',e.target.checked?'on':'off');}}/></label><label className="alert-toggle"><span><strong>Touch haptics & reminders</strong><small>Tap and reminder vibration</small></span><input type="checkbox" checked={vibrationEnabled} onChange={e=>{setVibrationEnabled(e.target.checked);localStorage.setItem('KRAM-vibration',e.target.checked?'on':'off');}}/></label><p className="alert-settings-note">Android: allow notifications in Settings. Browser reminders may pause when closed.</p>{Capacitor.getPlatform()==='android'&&<section className="app-update-panel"><div className="update-panel-heading"><strong>App updates</strong><span className={'update-status'+(latestRelease?.available?' available':'')} role="status">{updateChecking?'Checking…':latestRelease?latestRelease.available?'Update available':compareAppVersions(latestRelease.version,latestRelease.installed)<0?'Newer build installed':'Up to date':updateMessage?'Check failed':'Not checked'}</span></div><dl className="update-version-list"><div><dt>Installed version</dt><dd>{installedVersion?'v'+installedVersion:'—'}</dd></div><div><dt>Latest release</dt><dd>{latestRelease?'v'+latestRelease.version:'—'}</dd></div></dl>{latestRelease?.available&&!updateChecking&&<a className="primary-button update-release-link" href={KRAM_RELEASE_PAGE+'/tag/v'+latestRelease.version}>Open update page <ChevronRight size={17}/></a>}<button type="button" className="secondary-button" onClick={()=>void checkForKramUpdate()} disabled={updateChecking}>{updateChecking?'Checking…':'Check for updates'}</button>{updateMessage&&<p className="app-update-message" role="alert">{updateMessage}</p>}<p className="alert-settings-note">Updates open on the official GitHub release page. Installation is manual. Keep Play Protect enabled and cancel any blocked installation.</p></section>}<div className="modal-actions"><button type="button" className="primary-button" onClick={()=>setAlertsOpen(false)}>Done</button></div></motion.section></motion.div>}</AnimatePresence>
    <AnimatePresence>{taskOpen&&<motion.div key="taskOpen" className="modal-backdrop kram-motion-backdrop" {...sheetBackdropMotion} onMouseDown={e=>{if(e.target===e.currentTarget&&!savingTask)setTaskOpen(false)}}><motion.form {...sheetMotion} className="modal-card kram-motion-sheet task-form-card entry-sheet" role="dialog" aria-modal="true" aria-label={editing?'Edit task':'New task'} onSubmit={saveTask}><div className="modal-heading"><div><h2>{editing?'Edit entry':taskListKind==='someday'?'New idea':'New to-do'}</h2></div><button type="button" disabled={savingTask} className="icon-button" aria-label="Close task form" onClick={()=>setTaskOpen(false)}><X size={19}/></button></div><div className="sheet-step-content"><div className={'entry-hero '+(taskListKind==='someday'?'entry-hero-someday':'')}><span className="entry-hero-icon">{taskListKind==='someday'?<Lightbulb size={21}/>:<ListTodo size={21}/>}</span><label className="entry-title-label"><input aria-label={taskListKind==='someday'?'Idea':'To-do name'} required maxLength={120} placeholder={taskListKind==='someday'?'Idea name':'Task name'} value={title} onChange={e=>setTitle(e.target.value)}/></label></div>{!editing&&!scheduleRequired&&!dueTime&&tab!=='schedule'&&<div className="entry-segments" role="group" aria-label="Entry type"><button type="button" className={taskListKind==='todo'?'selected':''} aria-pressed={taskListKind==='todo'} onClick={()=>setTaskListKind('todo')}>To-do</button><button type="button" className={taskListKind==='someday'?'selected':''} aria-pressed={taskListKind==='someday'} onClick={()=>setTaskListKind('someday')}>Someday</button></div>}{taskListKind!=='someday'&&<><details className="entry-note entry-options" open={scheduleRequired||!!dueTime||!!endTime||tab==='schedule'?true:undefined}><summary><CalendarDays size={17}/><span>Schedule</span></summary><div className="entry-options-fields"><div className="entry-date-chips" role="group" aria-label="Plan date"><button type="button" className={scheduleDate===todayKey()?'selected':''} onClick={()=>setScheduleDate(todayKey())}>Today</button><button type="button" className={scheduleDate===dateKey(new Date(new Date().getFullYear(),new Date().getMonth(),new Date().getDate()+1))?'selected':''} onClick={()=>{const d=new Date();d.setDate(d.getDate()+1);setScheduleDate(dateKey(d));}}>Tomorrow</button></div><label>Plan date <input type="date" value={scheduleDate} onChange={e=>setScheduleDate(e.target.value)}/></label><div className="form-two"><label>Start<input type="time" value={dueTime} onChange={e=>{setDueTime(e.target.value);if(e.target.value&&!scheduleDate)setScheduleDate(selectedDate);if(!e.target.value)setEndTime('');else if(!endTime||timeToMinutes(endTime)<=timeToMinutes(e.target.value))setEndTime(minutesToTime(Math.min(1439,timeToMinutes(e.target.value)+30)));}}/></label><label>End<input type="time" value={endTime} min={dueTime||undefined} disabled={!dueTime} required={!!dueTime} onChange={e=>setEndTime(e.target.value)}/></label></div></div></details><details className="entry-note entry-options" open={taskError||dueDate||priority!=='Medium'?true:undefined}><summary><CalendarDays size={17}/><span>Deadline &amp; priority</span></summary><div className="entry-options-fields"><label>Deadline <span className="optional">Optional</span><input type="date" value={dueDate} onChange={e=>setDueDate(e.target.value)}/><DateShortcuts value={dueDate} onChange={setDueDate}/></label><label>Priority<select value={priority} onChange={e=>setPriority(e.target.value as 'High'|'Medium'|'Low')}><option>Low</option><option>Medium</option><option>High</option></select></label></div></details><details className="entry-note entry-options" open={taskError||repeat!=='none'||reminderMinutesBefore>=0?true:undefined}><summary><Clock3 size={17}/><span>Reminder &amp; repeat</span></summary><div className="entry-options-fields"><label>Reminder<select value={reminderMinutesBefore} onChange={e=>setReminderMinutesBefore(Number(e.target.value))}><option value={-1}>No reminder</option><option value={0}>At task time</option><option value={5}>5 minutes before</option><option value={10}>10 minutes before</option><option value={15}>15 minutes before</option><option value={30}>30 minutes before</option></select>{!dueTime&&reminderMinutesBefore!==-1&&<span className="optional">Set a start time above for this reminder to work.</span>}</label><label>Repeat<select value={repeat} onChange={e=>setRepeat(e.target.value as NonNullable<Task['repeat']>)}><option value="none">Does not repeat</option><option value="daily">Every day</option><option value="weekdays">Weekdays (Mon–Fri)</option><option value="weekly">Every week</option><option value="weekends">Weekends</option><option value="custom">Selected weekdays</option></select></label>{repeat==='custom'&&<div className="repeat-day-picker" role="group" aria-label="Repeat on weekdays">{[1,2,3,4,5,6,0].map(day=><button key={day} type="button" className="secondary-button" aria-pressed={repeatDays.includes(day)} onClick={()=>setRepeatDays(old=>old.includes(day)?old.filter(d=>d!==day):[...old,day])}>{['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][day]}</button>)}</div>}</div></details></>}<details className="entry-note entry-options task-custom-options"><summary><Palette size={17}/><span>Colour &amp; category</span></summary><div className="entry-options-fields"><div className="task-colour-picker" role="group" aria-label="Task colour">{taskColours.map(c=><button type="button" key={c.id} aria-label={c.name} title={c.name} aria-pressed={taskColour===c.id} style={{background:c.swatch}} onClick={()=>setTaskColour(c.id)}>{taskColour===c.id&&<Check size={16}/>}</button>)}</div><label>Category<input maxLength={40} value={taskCategory} placeholder="e.g. College, Gym" onChange={e=>setTaskCategory(e.target.value)}/></label><label className="task-pin-label"><input type="checkbox" checked={taskPinned} onChange={e=>setTaskPinned(e.target.checked)}/> Pin to top of list</label></div></details><details className="entry-note entry-options" open={notes?true:undefined}><summary><ListTodo size={17}/><span>Notes &amp; checklist</span></summary><div className="entry-options-fields"><textarea aria-label="Notes" rows={2} placeholder="Notes" value={notes} onChange={e=>setNotes(e.target.value)}/><div className="subtask-editor">{subtaskDrafts.map(item=><div key={item.id} className="subtask-edit-row"><input type="checkbox" aria-label={'Complete '+item.title} checked={item.done} onChange={e=>setSubtaskDrafts(old=>old.map(x=>x.id===item.id?{...x,done:e.target.checked}:x))}/><input aria-label="Checklist item" value={item.title} maxLength={120} onChange={e=>setSubtaskDrafts(old=>old.map(x=>x.id===item.id?{...x,title:e.target.value}:x))}/><button type="button" className="icon-button" aria-label={'Remove '+item.title} onClick={()=>setSubtaskDrafts(old=>old.filter(x=>x.id!==item.id))}><X size={16}/></button></div>)}<div className="subtask-edit-row"><input aria-label="New checklist item" placeholder="Add checklist item" value={subtaskName} maxLength={120} onChange={e=>setSubtaskName(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();appendSubtask();}}}/><button type="button" className="icon-button" aria-label="Add checklist item" disabled={!subtaskName.trim()||subtaskDrafts.length>=30} onClick={appendSubtask}><Plus size={18}/></button></div></div></div></details></div>{taskError&&<div className="auth-error" role="alert">{taskError}</div>}<div className="modal-actions entry-actions"><button className="primary-button" type="submit" disabled={savingTask||!title.trim()}>{savingTask?'Saving…':scheduleRequired?'Save schedule':editing?'Save changes':taskListKind==='someday'?'Save idea':'Add to-do'}</button></div></motion.form></motion.div>}</AnimatePresence>
    <AnimatePresence>{internshipFormOpen&&<motion.div key="internshipFormOpen" className="modal-backdrop kram-motion-backdrop" {...sheetBackdropMotion} onMouseDown={e=>{if(e.target===e.currentTarget&&!internshipSaving)setInternshipFormOpen(false)}}><motion.form {...sheetMotion} className="modal-card kram-motion-sheet internship-form-card entry-sheet" role="dialog" aria-modal="true" aria-label={internshipEditing?"Edit work":"New work"} onSubmit={saveInternshipTask}><div className="modal-heading"><div><h2>{internshipEditing?'Edit work':workDeadlineRequired?'Add deadline':'Add internship work'}</h2></div><button type="button" className="icon-button" disabled={internshipSaving} aria-label="Close form" onClick={()=>setInternshipFormOpen(false)}><X size={19}/></button></div><div className="sheet-step-content"><div className="entry-hero entry-hero-work"><span className="entry-hero-icon"><BriefcaseBusiness size={21}/></span><label className="entry-title-label"><input aria-label="Work name" required maxLength={120} placeholder="What are you working on?" value={internshipTitle} onChange={e=>setInternshipTitle(e.target.value)}/></label></div><div className="form-two"><label>Deadline{(internshipEditing||!workDeadlineRequired)&&<span className="optional"> Optional</span>}<input type="date" required={!internshipEditing&&workDeadlineRequired} value={internshipDeadline} onChange={e=>setInternshipDeadline(e.target.value)}/><DateShortcuts value={internshipDeadline} onChange={setInternshipDeadline}/></label><label>Priority<select value={internshipPriority} onChange={e=>setInternshipPriority(e.target.value as 'High'|'Medium'|'Low')}><option>Low</option><option>Medium</option><option>High</option></select></label></div><details className="entry-note" open={internshipNotes?true:undefined}><summary>Add note</summary><textarea aria-label="Work details" rows={2} placeholder="Notes" value={internshipNotes} onChange={e=>setInternshipNotes(e.target.value)}/></details></div>{internshipError&&<p className="quick-add-error" role="alert">{internshipError}</p>}<div className="modal-actions"><button type="button" disabled={internshipSaving} className="secondary-button" onClick={()=>setInternshipFormOpen(false)}>Cancel</button><button type="submit" disabled={internshipSaving||!internshipTitle.trim()||(!internshipEditing&&workDeadlineRequired&&!internshipDeadline)} className="primary-button">{internshipSaving?'Saving…':internshipEditing?'Save changes':workDeadlineRequired?'Add deadline':'Add work'}</button></div></motion.form></motion.div>}</AnimatePresence>
    <AnimatePresence>{blockOpen&&<motion.div key="blockOpen" className="modal-backdrop kram-motion-backdrop" {...sheetBackdropMotion} onMouseDown={e=>{if(e.target===e.currentTarget)setBlockOpen(false)}}><motion.form {...sheetMotion} className="modal-card kram-motion-sheet compact-commitment" role="dialog" aria-modal="true" aria-label="Commitment" onSubmit={saveBlock}><div className="modal-heading"><div><h2>{editingBlock?'Edit commitment':'New commitment'}</h2></div><button type="button" className="icon-button" title="Close commitment form" aria-label="Close commitment form" onClick={()=>setBlockOpen(false)}><X size={19}/></button></div><label>Name<input required maxLength={100} placeholder="Name your commitment" value={blockTitle} onChange={e=>setBlockTitle(e.target.value)}/></label><div className="form-two"><label>Start<input type="time" required value={blockStart} onChange={e=>setBlockStart(e.target.value)}/></label><label>End<input type="time" required value={blockEnd} onChange={e=>setBlockEnd(e.target.value)}/></label></div><label>Repeat<select value={blockRepeat} onChange={e=>setBlockRepeat(e.target.value as 'weekly'|'once')}><option value="weekly">Every week</option><option value="once">Specific date only</option></select></label>{blockRepeat==='weekly'?<div className="block-day-picker"><span>Repeat on</span><div>{['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((day,i)=><button type="button" key={day} className={blockDays.includes(i)?'block-day active':'block-day'} onClick={()=>toggleBlockDay(i)}>{day}</button>)}</div></div>:<label>Date<input type="date" required value={blockDate} onChange={e=>setBlockDate(e.target.value)}/></label>}{blockError&&<div className="auth-error" role="alert">{blockError}</div>}<div className="modal-actions"><button type="button" className="secondary-button" onClick={()=>setBlockOpen(false)}>Cancel</button><button className="primary-button" type="submit">{editingBlock?'Save changes':'Save commitment'}</button></div></motion.form></motion.div>}</AnimatePresence>
    <AnimatePresence>{habitOpen&&<motion.div key="habitOpen" className="modal-backdrop kram-motion-backdrop" {...sheetBackdropMotion} onMouseDown={e=>{if(e.target===e.currentTarget&&!habitSaving)setHabitOpen(false)}}><motion.form {...sheetMotion} className={'modal-card kram-motion-sheet habit-form-card entry-sheet compact-habit-form '+(habitGoalType==='quit'?'habit-quit':'habit-build')} role="dialog" aria-modal="true" aria-label={editingHabit?'Edit habit':'New habit'} onSubmit={addHabit}><div className="modal-heading"><div><h2>{editingHabit?'Edit habit':'New habit'}</h2></div><button type="button" disabled={habitSaving} className="icon-button" aria-label="Close habit form" onClick={()=>setHabitOpen(false)}><X size={19}/></button></div><div className="sheet-step-content"><div className="entry-hero entry-hero-habit" style={{background:'var(--habit-tint)',color:'var(--habit-ink)'}}><span className="entry-hero-icon">{habitGoalType==='quit'?<ShieldCheck size={25}/>:habitEmoji}</span><label className="entry-title-label"><input aria-label="Habit name" required maxLength={80} placeholder={habitGoalType==='build'?'Habit to build':'Habit to quit'} value={habitName} onChange={e=>setHabitName(e.target.value)}/></label></div><div role="group" aria-label="Habit goal" style={{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:8}}>{(['build','quit'] as const).map(goal=><button key={goal} type="button" aria-pressed={habitGoalType===goal} onClick={()=>{setHabitGoalType(goal);if(goal==='quit'){setHabitTrackingType('check');setHabitTarget('');}}} disabled={!!editingHabit&&checkins.some(c=>c.habitId===editingHabit.id)&&habitGoalType!==goal} className={'habit-goal-choice habit-'+goal+(habitGoalType===goal?' selected':'')}>{goal==='build'?<Target size={19}/>:<ShieldCheck size={19}/>}<strong>{goal==='build'?'Build':'Quit'}</strong></button>)}</div><div className="emoji-picker" role="group" aria-label="Choose a habit icon">{['✦','📚','💧','🏃','🧘','💪','🌱','🙏'].map(emoji=><button type="button" key={emoji} className={habitEmoji===emoji?'emoji-choice selected':'emoji-choice'} aria-pressed={habitEmoji===emoji} aria-label={'Choose '+emoji+' icon'} onClick={()=>setHabitEmoji(emoji)}>{emoji}</button>)}</div><div className="habit-dates"><label><span><CalendarDays size={15}/> Start date</span><input type="date" required value={habitStartDate} onChange={e=>setHabitStartDate(e.target.value)}/></label><label><span><CalendarRange size={15}/> End date</span><button type="button" className="secondary-button" aria-pressed={habitHasEnd} onClick={()=>setHabitHasEnd(v=>!v)}>{habitHasEnd?'Set date':'No end'}</button></label>{habitHasEnd&&<label className="habit-end-date"><span>Ends on</span><input type="date" required min={habitStartDate} value={habitEndDate} onChange={e=>setHabitEndDate(e.target.value)}/></label>}</div><details className="entry-note entry-options habit-more"><summary><SlidersHorizontal size={16}/> More options</summary><div className="entry-options-fields">{habitGoalType==='build'&&<><div className="entry-segments" role="group" aria-label="Tracking type"><button type="button" className={habitTrackingType==='check'?'selected':''} aria-pressed={habitTrackingType==='check'} disabled={!!editingHabit&&checkins.some(c=>c.habitId===editingHabit.id)&&habitTrackingType!=='check'} onClick={()=>setHabitTrackingType('check')}>Check-in</button><button type="button" className={habitTrackingType==='measurable'?'selected':''} aria-pressed={habitTrackingType==='measurable'} disabled={!!editingHabit&&checkins.some(c=>c.habitId===editingHabit.id)&&habitTrackingType!=='measurable'} onClick={()=>setHabitTrackingType('measurable')}>Quantity (optional)</button></div>{habitTrackingType==="measurable"&&<><div className="form-section-label">Daily target</div><div className="form-two"><label>Target value<input required type="number" min="0.01" step="any" value={habitTarget} onChange={e=>setHabitTarget(e.target.value)} placeholder="e.g. 30"/></label><label>Unit<select value={habitUnit} onChange={e=>setHabitUnit(e.target.value)}><option value="litres">Litres</option><option value="pages">Pages</option><option value="steps">Steps</option><option value="sessions">Sessions</option><option value="reps">Reps</option></select></label></div></>}</>}<div className="form-two">{habitGoalType==='build'&&<label>Weekly skips<select value={habitAllowedSkips} onChange={e=>setHabitAllowedSkips(Number(e.target.value))}>{Array.from({length:8},(_,i)=><option key={i} value={i}>{i} {i===1?'skip':'skips'}</option>)}</select></label>}<label><span><Bell size={14}/> Reminder</span><input type="time" value={habitReminderTime} onChange={e=>setHabitReminderTime(e.target.value)}/></label><label>Notify<select value={habitReminderMinutesBefore} onChange={e=>setHabitReminderMinutesBefore(Number(e.target.value))} disabled={!habitReminderTime}><option value={0}>At reminder time</option><option value={5}>5 minutes before</option><option value={10}>10 minutes before</option><option value={15}>15 minutes before</option><option value={30}>30 minutes before</option></select></label></div></div></details></div>{habitError&&<p className="quick-add-error" role="alert">{habitError}</p>}<div className="modal-actions"><button type="button" className="secondary-button" disabled={habitSaving} onClick={()=>setHabitOpen(false)}>Cancel</button><button className="primary-button" type="submit" disabled={habitSaving||!habitName.trim()}>{habitSaving?'Saving…':editingHabit?'Save changes':'Add habit'}</button></div></motion.form></motion.div>}</AnimatePresence>
    <AnimatePresence>{deleteTarget&&<motion.div key="delete-confirmation" className="modal-backdrop kram-motion-backdrop delete-backdrop" {...sheetBackdropMotion} onMouseDown={e=>{if(e.target===e.currentTarget)closeDelete();}}><motion.section {...sheetMotion} className="modal-card kram-motion-sheet delete-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-heading" aria-describedby="delete-description" onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();closeDelete();}}}><div className="delete-symbol"><Trash2 size={23}/></div><h2 id="delete-heading">Delete {deleteTarget.kind==='internship'?'work':deleteTarget.kind==='task'?'to-do':deleteTarget.kind}?</h2><p id="delete-description"><strong>{deleteTarget.title}</strong><br/>{deleteTarget.recurring?'Choose which occurrences you want to delete.':deleteTarget.kind==='habit'?'You can undo this for 20 seconds after deleting. Your check-in history will be retained if restored.':/(?:_\d{4}-\d{2}-\d{2})$/.test(deleteTarget.id)?'This will permanently remove the item. This cannot be undone.':'You can undo this for a short time after deleting.'}</p>{deleteTarget.recurring&&<fieldset className="delete-options"><legend>Delete</legend><label className={deleteScope==='one'?'selected':''}><input type="radio" name="delete-scope" checked={deleteScope==='one'} disabled={deleteBusy} onChange={()=>setDeleteScope('one')}/><span><strong>Only this occurrence</strong><small>Keep the rest of the series.</small></span></label><label className={deleteScope==='series'?'selected':''}><input type="radio" name="delete-scope" checked={deleteScope==='series'} disabled={deleteBusy} onChange={()=>setDeleteScope('series')}/><span><strong>Entire series</strong><small>Remove all saved occurrences.</small></span></label></fieldset>}{deleteError&&<p className="quick-add-error" role="alert">{deleteError}</p>}<div className="modal-actions delete-actions"><button type="button" className="secondary-button" autoFocus onClick={closeDelete} disabled={deleteBusy}>Cancel</button><button type="button" className="delete-confirm-button" onClick={()=>void confirmDelete()} disabled={deleteBusy}>{deleteBusy?'Deleting…':deleteTarget.recurring&&deleteScope==='series'?'Delete series':'Delete'}</button></div></motion.section></motion.div>}</AnimatePresence>
    <AnimatePresence>{whatsNewOpen&&!isLocked&&!blockLockSetup&&!blockLockDisable&&<motion.div key="whats-new" className="modal-backdrop kram-motion-backdrop whats-new-backdrop" {...sheetBackdropMotion} onMouseDown={e=>{if(e.target===e.currentTarget)closeWhatsNew();}}><motion.section {...sheetMotion} className="modal-card kram-motion-sheet whats-new-card" role="dialog" aria-modal="true" aria-labelledby="whats-new-title"><div className="modal-heading"><div><h2 id="whats-new-title">What's new{installedVersion?' · v'+installedVersion:''}</h2><p style={{fontSize:12,color:'var(--muted)',margin:'4px 0 0'}}>This update · {KRAM_UPDATE_REVISION}</p></div><button type="button" className="icon-button" aria-label="Close what's new" onClick={closeWhatsNew}><X size={19}/></button></div><div className="whats-new-list">{KRAM_UPDATE_NOTES.map(note=><div key={note}><Check size={16}/><span>{note}</span></div>)}</div><div className="modal-actions"><button type="button" className="primary-button" autoFocus onClick={closeWhatsNew}>Continue</button></div></motion.section></motion.div>}</AnimatePresence>
    <div className="floating-dock" inert={modalVisible}><nav className="bottom-nav" aria-label="Main navigation">{navItems.map(([id,label,Icon])=><button key={id} className={activeNav===id?'bottom-item active':'bottom-item'} onClick={()=>{setTab(id);if(id==='today'||id==='habits')setSelectedDate(todayKey());if(id==='internship-todo'||id==='internship-deadlines'){setInternshipFilter('Open');setInternshipSearch('');setWorkFiltersOpen(false);}}} aria-current={activeNav===id?'page':undefined}>{activeNav===id&&<motion.span aria-hidden="true" className="dock-selection" layoutId={'dock-selection-'+workspaceMode} transition={reducedMotion?{duration:0}:{duration:0.18,ease:'easeOut'}}/>}<Icon size={21}/><span>{label}</span></button>)}</nav>{(['today','schedule','tasks','upcoming','habits','internship','internship-todo','internship-deadlines'].includes(tab))&&<button type="button" className="floating-add" aria-label={workspaceMode==='internship'?(tab==='internship-deadlines'?'Add deadline':'Add internship work'):tab==='habits'?'Add habit':'Quick add task'} onClick={()=>{if(workspaceMode==='internship')openInternshipForm();else if(tab==='habits')openHabitForm();else openQuickAdd();}}><Plus size={24}/></button>}</div>
  </div>;
}

function PlannerCalendar({view,date,tasks,blocks,onSelect}:{view:'week'|'month';date:string;tasks:Task[];blocks:ScheduleBlock[];onSelect:(day:string)=>void}){
 const base=new Date(date+'T12:00:00');
 const first=new Date(base);if(view==='month')first.setDate(1);first.setDate(first.getDate()-((first.getDay()+6)%7));
 const last=new Date(base.getFullYear(),base.getMonth()+1,0,12);
 const count=view==='week'?7:Math.ceil((Math.round((last.getTime()-first.getTime())/86400000)+1)/7)*7;
 const days=Array.from({length:count},(_,i)=>{const d=new Date(first);d.setDate(d.getDate()+i);return d;});
 return <section className={'content-section planner-calendar '+view}><div className="calendar-weekdays">{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d=><span key={d}>{d}</span>)}</div><div className="calendar-days">{days.map(d=>{const key=dateKey(d);const entries=tasks.filter(t=>t.listKind!=='someday'&&(t.scheduledDate||t.dueDate)===key);const commitments=blocks.filter(b=>commitmentOccursOn(b,key));const total=entries.length+commitments.length;return <button type="button" key={key} className={'calendar-day'+(key===date?' selected':'')+(key===todayKey()?' today':'')+(view==='month'&&d.getMonth()!==base.getMonth()?' outside':'')} aria-label={prettyDate(key)+', '+total+' entries'} onClick={()=>onSelect(key)}><strong>{d.getDate()}</strong>{total>0&&<small>{total} <span>entries</span></small>}{view==='week'&&[...commitments.map(b=>b.title),...entries.map(t=>t.title)].slice(0,4).map((title,i)=><span className="calendar-entry" key={i}>{title}</span>)}{view==='week'&&total>4&&<small>+{total-4}</small>}</button>})}</div></section>;
}
function TaskList({tasks,onToggle,onEdit,onDuplicate,onDelete,bulkMode=false,selectedIds=[],onSelect,showDate=false,emptyAction,someday=false,onSchedule,onPromote,onAddToday,movingId,emptyTitle}:{tasks:Task[];onToggle:(t:Task)=>void;onEdit:(t:Task)=>void;onDuplicate:(t:Task)=>void;onDelete:(id:string)=>void;bulkMode?:boolean;selectedIds?:string[];onSelect?:(id:string)=>void;showDate?:boolean;emptyAction:()=>void;someday?:boolean;onSchedule?:(t:Task)=>void;onPromote?:(t:Task)=>void;onAddToday?:(t:Task)=>void;movingId?:string|null;emptyTitle?:string}) {
 const osReduce = useReducedMotion();
 const reduce=osReduce||document.documentElement.classList.contains('kram-reduced-motion');
 const swipe=useRef<{id:string;x:number;y:number}|null>(null);
 return <div className="task-list"><AnimatePresence initial={false}>{tasks.length===0?<motion.div key="empty" className="empty-state" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} transition={{duration:reduce?0:0.16}}><div className="empty-icon">{someday?<Lightbulb size={23}/>:<CheckCircle2 size={23}/>}</div><strong>{emptyTitle||(someday?'Room for future ideas':'Nothing on your list')}</strong><button className="secondary-button" onClick={emptyAction}><Plus size={16}/> {someday?'Add an idea':'Add a to-do'}</button></motion.div>:tasks.map(t=><motion.div layout={reduce||tasks.length>25?false:'position'} initial={{opacity:0,y:reduce?0:9}} animate={{opacity:1,y:0}} exit={{opacity:0,y:reduce?0:-6}} transition={{duration:reduce?0:0.13}} className={(t.completed?'task-row completed':'task-row')+(onSchedule||onPromote?' todo-list-row':'')} key={t.id} data-task-colour={validTaskColour(t.colour)} onPointerDown={e=>{if(e.pointerType==='touch'&&!bulkMode)swipe.current={id:t.id,x:e.clientX,y:e.clientY};}} onPointerCancel={()=>{swipe.current=null;}} onPointerUp={e=>{const start=swipe.current;swipe.current=null;if(!start||start.id!==t.id)return;const dx=e.clientX-start.x,dy=e.clientY-start.y;if(Math.abs(dx)<70||Math.abs(dx)<Math.abs(dy)*1.5)return;e.preventDefault();if(dx>0&&!t.completed)onToggle(t);else if(dx<0){const menu=e.currentTarget.querySelector<HTMLDetailsElement>('.task-action-menu');if(menu)menu.open=true;}}}>{bulkMode?<input className="bulk-select-box" type="checkbox" aria-label={'Select '+t.title} checked={selectedIds.includes(t.id)} onChange={()=>onSelect?.(t.id)}/>:<button className="task-check" onClick={()=>onToggle(t)} aria-label={(t.completed?'Mark incomplete: ':'Mark complete: ')+t.title} aria-pressed={t.completed}>{t.completed?<Check size={15}/>:<Circle size={19}/>}</button>}<button className="task-main" aria-label={'Edit '+t.title} onClick={()=>onEdit(t)}><strong>{t.pinned&&<span className="task-pin-mark" aria-label="Pinned">◆ </span>}{t.title}</strong>{(t.category||t.subtasks?.length)?<span className="task-extra-meta">{t.category}{t.category&&t.subtasks?.length?' · ':''}{t.subtasks?.length?`${t.subtasks.filter(x=>x.done).length}/${t.subtasks.length} checklist`:''}</span>:null}{(!someday||t.dueDate)&&<small>{showDate&&t.dueDate&&<><CalendarDays size={12}/> Due {prettyDate(t.dueDate,{month:'short',day:'numeric'})}</>}{isTaskOverdue(t)&&<span className="overdue-label">OVERDUE</span>}{t.dueTime&&<><Clock3 size={12}/>{(t.scheduledDate||t.dueDate)?prettyDate(t.scheduledDate||t.dueDate,{month:'short',day:'numeric'})+' · ':''}{displayTime(t.dueTime)}–{displayTime(minutesToTime(Math.min(1439,timeToMinutes(t.dueTime)+(t.durationMinutes||60))))} · </>}{t.priority!=='Medium'&&<><i className={'priority-dot '+t.priority.toLowerCase()}/>{t.priority}</>}</small>}</button><details className="task-action-menu" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))e.currentTarget.open=false;}} onKeyDown={e=>{if(e.key==='Escape'){e.currentTarget.open=false;e.currentTarget.querySelector('summary')?.focus();}}}><summary className="icon-button" aria-label={'Actions for '+t.title}><MoreHorizontal size={20}/></summary><div className="task-action-popover">{([{label:'Edit',Icon:Pencil,action:()=>onEdit(t)},{label:'Duplicate',Icon:Copy,action:()=>onDuplicate(t)},...(onAddToday&&!t.completed&&!t.dueTime?[{label:'Add to today',Icon:CalendarDays,action:()=>onAddToday(t)}]:[]),...(onSchedule&&!t.completed&&t.listKind!=='someday'?[{label:t.dueTime?'Reschedule':'Schedule',Icon:Clock3,action:()=>onSchedule(t)}]:[]),{label:'Delete',Icon:Trash2,action:()=>onDelete(t.id)}]).map(({label,Icon,action})=><button type="button" key={label} onClick={e=>{const menu=e.currentTarget.closest('details');if(menu)menu.open=false;action();}}><Icon size={16}/> {label}</button>)}</div></details>{onAddToday&&!t.completed&&!t.dueTime&&(t.listKind==='someday'||(t.scheduledDate||t.dueDate)!==todayKey())&&<button type="button" className="direct-add-today" aria-label={'Add '+t.title+' to today'} title="Add to today" onClick={()=>onAddToday(t)}><CalendarDays size={18}/><Plus size={12}/></button>}{!t.completed&&(onSchedule||onPromote)&&!onAddToday&&<div className="todo-row-actions">{onSchedule&&<button type="button" className="todo-schedule-button" title={t.dueTime?'Reschedule':'Schedule'} aria-label={(t.dueTime?'Reschedule ':'Schedule ')+t.title} style={{minWidth:44,justifyContent:'center'}} onClick={()=>onSchedule(t)}><CalendarDays size={18}/></button>}{onPromote&&<button type="button" className="todo-schedule-button" title="Move to to-do" aria-label={'Move '+t.title+' to to-do'} disabled={!!movingId} onClick={()=>onPromote(t)}><ListTodo size={17}/><span>{movingId===t.id?'Moving…':'To-do'}</span></button>}</div>}</motion.div>)}</AnimatePresence></div>;
}
function HabitList({onCreate,onTemplate,habits,checkins,date,onToggle,onQuit,pending,onSkip,onRecord,onEdit,onArchive,onDelete}:{onCreate:()=>void;onTemplate:(t:{name:string;emoji:string;target?:string;unit?:string})=>void;habits:Habit[];checkins:Checkin[];date:string;onToggle:(h:Habit)=>void;onQuit:(h:Habit,kind:'clean'|'slip')=>void;pending:string[];onSkip:(h:Habit)=>void;onRecord:(h:Habit,value:number)=>void;onEdit:(h:Habit)=>void;onArchive:(h:Habit)=>void;onDelete?:(id:string)=>void}) {
 const [values,setValues]=useState<Record<string,string>>({});
 const [expandedHabitId,setExpandedHabitId]=useState<string|null>(null);
 const active=habits.filter(h=>habitActiveOn(h,date));
 const inactive=habits.filter(h=>!habitActiveOn(h,date));
 const future=date>todayKey();
 const done=active.filter(h=>checkins.some(c=>c.habitId===h.id&&c.date===date&&c.completed)).length;
 return <><div className="habit-list">{active.length===0?<div className="empty-state"><div className="empty-icon"><Target size={23}/></div><strong>{habits.length?'No habits for this date':'No habits yet'}</strong><details className="habit-suggestions"><summary>Suggestions</summary><div className="habit-template-grid">{[{name:"Workout",emoji:"💪"},{name:"Read",emoji:"📚"},{name:"Meditate",emoji:"🧘"},{name:"Drink water",emoji:"💧"}].map(t=><button type="button" key={t.name} onClick={()=>onTemplate(t)}><span>{t.emoji}</span><strong>{t.name}</strong></button>)}</div></details></div>:active.map(h=>{
  const entry=checkins.find(c=>c.habitId===h.id&&c.date===date);
  const isDone=!!entry?.completed;
  const isSkipped=!!entry?.skipped;
  const added=habitAddedDate(h);
  const weekStart=mondayWeekStart(date);
  const weekEnd=new Date(weekStart+'T12:00:00');weekEnd.setDate(weekEnd.getDate()+7);const usedSkips=checkins.filter(c=>c.habitId===h.id&&c.skipped&&c.date>=weekStart&&c.date<dateKey(weekEnd)).length;
  const skipLimit=Math.max(0,Math.min(7,h.allowedSkipsPerWeek??1));
  const measurable=isQuantityHabit(h);
  const quitting=h.goalType==='quit';
  const slipCount=quitting?checkins.filter(c=>c.habitId===h.id&&c.slipped&&c.date<=date).length:0;
  const busy=pending.includes(h.id+'_'+date);
  const expanded=expandedHabitId===h.id;
  const toggleDetails=()=>setExpandedHabitId(expanded?null:h.id);
  return <div className={'habit-row habit-kind-card '+(quitting?'habit-quit':'habit-build')} key={h.id}>
   <span className="habit-emoji" aria-hidden="true" style={{border:0,flexShrink:0,background:'var(--habit-tint)',color:'var(--habit-ink)',position:'relative'}}>{h.emoji||'✦'}{quitting&&<span aria-hidden="true" style={{position:'absolute',right:-3,bottom:-3,background:'var(--surface)',border:'1px solid var(--line)',borderRadius:'50%',width:18,height:18,display:'grid',placeItems:'center'}}><ShieldCheck size={12}/></span>}</span>
   <button type="button" className="habit-info" aria-label={(expanded?'Hide details: ':'Show details: ')+h.name} aria-expanded={expanded} onClick={toggleDetails} style={{flex:'1 1 0',textAlign:'left',background:'transparent',border:0,padding:0,minWidth:0}}>
    <strong style={{display:'flex',alignItems:'center',gap:4}}><span>{h.name}</span><ChevronRight size={14} aria-hidden="true" style={{flexShrink:0,transform:expanded?'rotate(90deg)':undefined}}/></strong><span className="habit-kind-label">{quitting?<ShieldCheck size={12}/>:<Target size={12}/>} {quitting?'Quit':'Build'} · {habitStreak(h.id,quitting?checkins.filter(c=>!c.skipped):checkins,date)}d streak{quitting?' · '+slipCount+' slip day'+(slipCount===1?'':'s'):''}</span>{added&&<span className="habit-added-date" style={{display:'flex',alignItems:'center',gap:4,fontSize:11,color:'var(--muted)',marginTop:3}}><CalendarDays size={12}/> Added {prettyDate(added,{day:'numeric',month:'short',year:'numeric'})}</span>}
    {measurable&&<span style={{display:'flex',alignItems:'center',gap:6}}>{entry?.value||0}/{h.targetValue||0} {h.unit||'units'}<ProgressRing done={entry?.value||0} total={h.targetValue||0} size={20}/></span>}{!measurable&&isSkipped&&!quitting&&<span style={{display:'flex',alignItems:'center',gap:4}}><SkipForward size={14}/> Skip</span>}
   </button>
   {!quitting&&<button type="button" className={'habit-check'+(isDone?' checked':'')} aria-label={measurable?'Record progress for '+h.name:(isDone?'Undo check-in: ':quitting?'Stayed away from: ':'Complete: ')+h.name} disabled={future||busy} aria-pressed={isDone} onClick={()=>measurable?toggleDetails():onToggle(h)} style={{width:40,height:40,padding:0,justifyContent:'center',flexShrink:0}}>{isDone?<Check size={20}/>:isSkipped&&!quitting?<SkipForward size={20}/>:<Circle size={20}/>}</button>}
   <button type="button" className="icon-button habit-visible-edit" title="Edit habit" aria-label={'Edit '+h.name} onClick={()=>onEdit(h)}><Pencil size={17}/></button>
   
   {quitting&&<div className="quit-habit-actions"><button type="button" aria-pressed={isDone} disabled={future||busy} onClick={()=>onQuit(h,'clean')}>{isDone?'Stayed away · recorded':'Stayed away'}</button><button type="button" aria-pressed={!!entry?.slipped} disabled={future||busy} onClick={()=>onQuit(h,'slip')}>{entry?.slipped?'Slip recorded':'Log slip'}</button></div>}
   {expanded&&<div style={{flexBasis:'100%',padding:'10px 0 2px',borderTop:'1px solid var(--line)',display:'grid',gap:10}}>
    {h.startDate&&<small className="habit-date-range">{prettyDate(h.startDate,{day:'numeric',month:'short',year:'numeric'})} – {h.endDate?prettyDate(h.endDate,{day:'numeric',month:'short',year:'numeric'}):'No end'}</small>}{measurable&&!future&&<><div className="habit-measure-row"><input aria-label={'Progress for '+h.name} type="number" min="0" step="any" placeholder={h.unit||'Value'} value={values[h.id]??(entry?.value!==undefined?String(entry.value):'')} onChange={e=>setValues(v=>({...v,[h.id]:e.target.value}))}/><button className="habit-check" type="button" onClick={()=>onRecord(h,Number(values[h.id]??entry?.value??0))}>Save progress</button></div><div className="habit-progress-track"><span style={{width:Math.min(100,(entry?.value||0)/Math.max(1,h.targetValue||1)*100)+'%'}}/></div></>}
    <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>
     <span style={{fontSize:12,color:'var(--muted)',marginRight:'auto'}}><span style={{display:'inline-flex',alignItems:'center',gap:4}} title="Habit streak"><Flame size={16}/> {habitStreak(h.id,quitting?checkins.filter(c=>!c.skipped):checkins,date)}</span></span>{isDone&&!measurable&&!future&&!quitting&&<button type="button" className="habit-check" title="Undo check-in" aria-label="Undo check-in" onClick={()=>onToggle(h)}><Undo2 size={17}/></button>}
     {!quitting&&!future&&(isSkipped||(!isDone&&usedSkips<skipLimit))&&<button type="button" className={'habit-check'+(isSkipped?' checked':'')} title={isSkipped?'Undo skip':'Skip today'} aria-label={isSkipped?'Undo skip':'Skip today'} onClick={()=>onSkip(h)}>{isSkipped?<Undo2 size={17}/>:<SkipForward size={17}/>}</button>}
     <button type="button" className="icon-button" title={habitArchived(h)?'Restore habit':'Archive habit'} aria-label={(habitArchived(h)?'Restore ':'Archive ')+h.name} onClick={()=>onArchive(h)}>{habitArchived(h)?<ArchiveRestore size={17}/>:<Archive size={17}/>}</button>{onDelete&&<button type="button" className="icon-button" aria-label={'Delete '+h.name} onClick={()=>onDelete(h.id)}><Trash2 size={17}/></button>}
    </div>
   </div>}
  </div>;
 })}</div>{inactive.length>0&&<details className="habit-inactive-list"><summary>Other habits ({inactive.length})</summary>{inactive.map(h=><div key={h.id} className="habit-inactive-row"><span>{h.emoji} {h.name}{habitAddedDate(h)&&<small style={{display:'block',color:'var(--muted)',fontSize:11}}>Added {prettyDate(habitAddedDate(h),{day:'numeric',month:'short',year:'numeric'})}</small>}</span><small>{habitArchived(h)?'Archived':habitStarts(h)&&date<habitStarts(h)?'Starts '+prettyDate(habitStarts(h),{day:'numeric',month:'short'}):h.endDate?'Ended '+prettyDate(h.endDate,{day:'numeric',month:'short'}):'Paused'}</small><button type="button" className="icon-button" title="Edit habit" aria-label={'Edit '+h.name} onClick={()=>onEdit(h)}><Pencil size={16}/></button><button type="button" className="icon-button" title={habitArchived(h)?'Restore habit':'Archive habit'} aria-label={(habitArchived(h)?'Restore ':'Archive ')+h.name} onClick={()=>onArchive(h)}>{habitArchived(h)?<ArchiveRestore size={16}/>:<Archive size={16}/>}</button>{onDelete&&<button type="button" className="icon-button" aria-label={'Delete '+h.name} onClick={()=>onDelete(h.id)}><Trash2 size={16}/></button>}</div>)}</details>}{active.length>0&&<div style={{display:'flex',alignItems:'center',gap:8,marginTop:10,justifyContent:'flex-end',color:'var(--green)'}}><ProgressRing done={done} total={active.length} size={26}/><strong aria-label={done+' of '+active.length+' habits completed'}>{done}/{active.length}</strong></div>}</>;
}
function DateShortcuts({value,onChange}:{value:string;onChange:(value:string)=>void}){const today=todayKey();const next=new Date();next.setDate(next.getDate()+1);const tomorrow=dateKey(next);return <span className="deadline-shortcuts"><button type="button" aria-pressed={value===today} className={value===today?'selected':''} onClick={()=>onChange(today)}>Today</button><button type="button" aria-pressed={value===tomorrow} className={value===tomorrow?'selected':''} onClick={()=>onChange(tomorrow)}>Tomorrow</button></span>;}
