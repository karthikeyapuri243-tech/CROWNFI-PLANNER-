import test from 'node:test';
import assert from 'node:assert/strict';
import {habitStarts,habitArchived,habitActiveOn,timeIntervalsOverlap,commitmentOccursOn,commitmentConflictsWithTask,nextRepeatDate,nextQuitCheckin,parseQuickTask} from '../src/lib/plannerLogic.ts';
const habit={createdAt:'2026-11-01T12:00:00',startDate:'2026-11-03',endDate:'2026-11-30'};
test('start and end dates are inclusive',()=>{
  assert.equal(habitActiveOn(habit,'2026-11-02'),false);
  assert.equal(habitActiveOn(habit,'2026-11-03'),true);
  assert.equal(habitActiveOn(habit,'2026-11-30'),true);
  assert.equal(habitActiveOn(habit,'2026-12-01'),false);
});
test('legacy habit starts on its local creation date and has no end',()=>{
  const legacy={createdAt:'2026-11-01T12:00:00'};
  assert.equal(habitStarts(legacy),'2026-11-01');
  assert.equal(habitActiveOn(legacy,'2027-01-01'),true);
  assert.equal(habitActiveOn(legacy,'2026-10-31'),false);
});
test('archiving preserves earlier eligibility and suspends future reminders',()=>{
  const archived={...habit,archivePeriods:[{from:'2026-11-12',to:null}]};
  assert.equal(habitArchived(archived),true);
  assert.equal(habitActiveOn(archived,'2026-11-11'),true);
  assert.equal(habitActiveOn(archived,'2026-11-12'),false);
  assert.equal(habitActiveOn(archived,'2026-11-20'),false);
});
test('restoring resumes the habit but does not fill missed archive days',()=>{
  const restored={...habit,archivePeriods:[{from:'2026-11-12',to:'2026-11-18'}]};
  assert.equal(habitArchived(restored),false);
  assert.equal(habitActiveOn(restored,'2026-11-17'),false);
  assert.equal(habitActiveOn(restored,'2026-11-18'),true);
});
test('overlap rejects intersecting blocks but permits touching boundaries',()=>{
  assert.equal(timeIntervalsOverlap(540,600,570,630),true);
  assert.equal(timeIntervalsOverlap(540,600,600,630),false);
  assert.equal(timeIntervalsOverlap(540,600,480,540),false);
  assert.equal(timeIntervalsOverlap(540,600,550,560),true);
  assert.equal(timeIntervalsOverlap(540,540,530,560),false);
});

test('recurrence handles weekdays, weekends and custom weekdays',()=>{
  assert.equal(nextRepeatDate('2026-11-27','weekdays'),'2026-11-30');
  assert.equal(nextRepeatDate('2026-11-29','weekends'),'2026-12-05');
  assert.equal(nextRepeatDate('2026-11-28','custom',[1,3,5]),'2026-11-30');
  assert.equal(nextRepeatDate('2026-12-31','daily'),'2027-01-01');
  assert.throws(()=>nextRepeatDate('2026-11-28','custom',[]));
});

test('quit habit clean and slip outcomes are exclusive and reversible',()=>{
  const clean=nextQuitCheckin(undefined,'clean');
  assert.deepEqual(clean,{completed:true,slipped:false,skipped:false});
  const slip=nextQuitCheckin(clean,'slip');
  assert.deepEqual(slip,{completed:false,slipped:true,skipped:false});
  assert.deepEqual(nextQuitCheckin(slip,'slip'),{completed:false,slipped:false,skipped:false});
  assert.deepEqual(nextQuitCheckin(slip,'clean'),clean);
  assert.deepEqual(nextQuitCheckin(clean,'clean'),{completed:false,slipped:false,skipped:false});
});

test('quick add parses time and duration with safe defaults',()=>{
 assert.deepEqual(parseQuickTask('study SEO 7pm 1h'),{title:'study SEO',time:'19:00',duration:60});
 assert.deepEqual(parseQuickTask('Walk 6:15 am 20m'),{title:'Walk',time:'06:15',duration:20});
 assert.deepEqual(parseQuickTask('Read 12am'),{title:'Read',time:'00:00',duration:30});
 assert.deepEqual(parseQuickTask('Read a book'),{title:'Read a book',time:'',duration:0});
});

test('single weekly commitment exception preserves all other occurrences',()=>{
 const block={repeat:'weekly',days:[1,3],excludedDates:['2026-11-30']};
 assert.equal(commitmentOccursOn(block,'2026-11-30'),false);
 assert.equal(commitmentOccursOn(block,'2026-12-02'),true);
 assert.equal(commitmentOccursOn(block,'2026-12-07'),true);
 assert.equal(commitmentOccursOn(block,'2026-12-01'),false);
});
test('commitments reject overlapping unfinished scheduled tasks but allow adjacent and completed tasks',()=>{
 const block={repeat:'weekly',days:[1],startTime:'09:00',endTime:'10:00'};
 const task={dueDate:'2026-12-07',scheduledDate:'2026-12-07',dueTime:'09:30',durationMinutes:30,completed:false};
 assert.equal(commitmentConflictsWithTask(block,task,'2026-11-29'),true);
 assert.equal(commitmentConflictsWithTask(block,{...task,dueTime:'10:00'},'2026-11-29'),false);
 assert.equal(commitmentConflictsWithTask(block,{...task,completed:true},'2026-11-29'),false);
 assert.equal(commitmentConflictsWithTask({...block,excludedDates:['2026-12-07']},task,'2026-11-29'),false);
 assert.equal(commitmentConflictsWithTask({...block,repeat:'once',date:'2026-12-08'},task,'2026-11-29'),false);
});
