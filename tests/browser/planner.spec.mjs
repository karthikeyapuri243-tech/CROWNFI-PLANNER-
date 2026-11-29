import {test,expect} from '@playwright/test';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
test('signed-in task and habit management on desktop and mobile',async({page},testInfo)=>{
 const capture=async(name,fullPage=false)=>{await page.screenshot({path:testInfo.outputPath('review-'+name+'.png'),fullPage,animations:'disabled'});};
 test.setTimeout(300000);
 const accessibility=[];
 const audit=async(name)=>{await page.addScriptTag({path:require.resolve('axe-core/axe.min.js')});const result=await page.evaluate(async()=>await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}}));accessibility.push({screen:name,violations:result.violations.map(v=>({id:v.id,impact:v.impact,help:v.help,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))}))});};
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 // Prevent the smoke test from accessing real remote Firebase or other external services.
 await page.route('**/*',route=>{const url=new URL(route.request().url());return ['localhost','127.0.0.1'].includes(url.hostname)||['data:','blob:'].includes(url.protocol)?route.continue():route.abort();});
 await page.goto('/');
 await expect(page.locator('.auth-form')).toBeVisible();
 await capture('sign-in');
 await audit('sign-in');
 const eye=page.getByRole('button',{name:'Show password',exact:true});
 const eyeBox=await eye.boundingBox();
 expect(eyeBox.width).toBeGreaterThanOrEqual(44);
 expect(eyeBox.height).toBeGreaterThanOrEqual(44);
 await page.locator('.auth-tabs').getByRole('button',{name:'Create account'}).click();
 await page.getByPlaceholder('Name',{exact:true}).fill('KRAM QA');
 await page.getByPlaceholder('you@example.com').fill('qa-'+Date.now()+'-'+Math.random().toString(36).slice(2)+'@example.test');
 await page.getByPlaceholder('At least 6 characters').fill('demo-password-only');
 await page.getByRole('button',{name:'Show password',exact:true}).click();
 await expect(page.getByPlaceholder('At least 6 characters')).toHaveAttribute('type','text');
 await page.getByRole('button',{name:'Hide password',exact:true}).click();
 await expect(page.getByPlaceholder('At least 6 characters')).toHaveAttribute('type','password');
 await page.locator('.auth-submit').click();
 await expect(page.locator('.app-shell')).toBeVisible({timeout:30000});
 const close=page.getByRole('button',{name:"Close what's new"});
 await close.waitFor({state:'visible',timeout:10000}).catch(()=>{});
 if(await close.isVisible())await close.click();
 const nav=(name)=>page.locator('.nav-item:visible,.bottom-item:visible').filter({hasText:name}).first();
 await expect(page.locator('.page-today')).toBeVisible();
 await capture('today-empty');
 await page.locator('.skip-to-content').focus();
 await page.keyboard.press('Enter');
 await expect(page.locator('#main-content')).toBeFocused();
 await nav('More').click();
 await page.locator('.more-links').getByRole('button',{name:'To-do',exact:true}).click();
 const quick=page.locator('.list-quick-add');
 await quick.getByRole('textbox').fill('QA task');
 await quick.getByRole('button',{name:'Add',exact:true}).click();
 const task=page.locator('.task-row').filter({hasText:'QA task'});
 await expect(task).toBeVisible();
 await task.locator('.task-action-menu summary').click();
 await task.getByRole('button',{name:'Edit',exact:true}).click();
 const edit=page.getByRole('dialog',{name:'Edit task'});
 await edit.getByRole('textbox',{name:'Idea',exact:true}).fill('QA revised');
 await edit.getByRole('button',{name:'Save changes'}).click();
 await expect(page.locator('.task-row').filter({hasText:'QA revised'})).toBeVisible();
 const revised=page.locator('.task-row').filter({hasText:'QA revised'});
 await revised.getByRole('button',{name:'Add QA revised to today',exact:true}).click();
 await expect(page.locator('.task-date-section').filter({has:page.getByRole('heading',{name:'Today',exact:true})}).getByText('QA revised',{exact:true})).toBeVisible();
 await page.locator('.momentum-toast').getByRole('button',{name:'Undo',exact:true}).click();
 await expect(page.locator('.task-date-section').filter({has:page.getByRole('heading',{name:'Someday',exact:true})}).getByText('QA revised',{exact:true})).toBeVisible();

 await nav('Habits').click();
 await page.locator('.page-habits .page-heading').getByRole('button',{name:'Add habit',exact:true}).click();
 const habit=page.getByRole('dialog',{name:'New habit'});
 await habit.getByRole('textbox',{name:'Habit name'}).fill('QA habit');
 await habit.getByRole('button',{name:'Add habit',exact:true}).click();
 const row=page.locator('.habit-kind-card').filter({hasText:'QA habit'});
 await expect(row).toBeVisible();
 await row.getByRole('button',{name:'Show details: QA habit'}).click();
 await row.getByRole('button',{name:'Edit QA habit'}).click();
 const editHabit=page.getByRole('dialog',{name:'Edit habit'});
 await editHabit.getByRole('textbox',{name:'Habit name'}).fill('QA habit edited');
 await editHabit.getByRole('button',{name:'Save changes'}).click();
 await expect(page.locator('.habit-kind-card').filter({hasText:'QA habit edited'})).toBeVisible();
 await nav('Planner').click();
 const timeline=page.getByRole('region',{name:'Daily timeline'});
 await expect(timeline).toBeVisible();
 await expect.poll(()=>timeline.evaluate(el=>el.scrollHeight>el.clientHeight&&el.scrollTop>0),{message:'Timeline has a usable internal scroll area and starts at wake/current time'}).toBe(true);
 await page.getByRole('group',{name:'Planner view'}).getByRole('button',{name:'Month'}).click();
 await expect(page.locator('.calendar-days')).toBeVisible();
 await expect(page.locator('.calendar-day')).not.toHaveCount(0);
 await page.getByRole('group',{name:'Planner view'}).getByRole('button',{name:'Day'}).click();
 if(await page.locator('.planner-action-strip').getByRole('button',{name:/Unscheduled/}).isVisible()){await page.locator('.planner-action-strip').getByRole('button',{name:/Unscheduled/}).click();await expect(page.getByRole('dialog',{name:'Unscheduled tasks'})).toBeVisible();await page.getByRole('button',{name:'Close unscheduled tasks'}).click();}
 if(await page.locator('.floating-add').isVisible()){
   // Phone quick entry must not take the user away from the planner.
   await page.locator('.floating-add').click();
   const sheet=page.getByRole('dialog',{name:'Quick add task'});
   await expect(sheet).toBeVisible();
   await capture('mobile-quick-entry');
   await expect(page.locator('.page-schedule')).toBeVisible();
   await sheet.getByRole('textbox',{name:'Task name and optional time'}).fill('QA mobile entry');
   await sheet.getByRole('button',{name:'Add task',exact:true}).click();
   await expect(sheet).toBeHidden();
   await expect(page.locator('.page-schedule')).toBeVisible();
   await page.locator('.planner-action-strip').getByRole('button',{name:/Unscheduled/}).click();
   await expect(page.getByRole('dialog',{name:'Unscheduled tasks'}).getByText('QA mobile entry',{exact:true})).toBeVisible();
   await page.getByRole('button',{name:'Close unscheduled tasks'}).click();
 }
 await nav('Today').click();
 await expect(page.locator('.today-actions').getByRole('button',{name:'Add task',exact:true})).toBeVisible();
 const quickToday=page.locator('.today-quick-add');
 const started=Date.now();
 await quickToday.getByRole('textbox').fill('QA quick study 7pm 1h');
 await expect(quickToday.locator('.quick-preview')).toContainText('60 min');
 await quickToday.getByRole('button',{name:'Add',exact:true}).click();
 await expect(page.locator('.glance-tasks .glance-row').filter({hasText:'QA quick study'})).toBeVisible();
 console.log('Quick add automated interaction elapsed ms:',Date.now()-started);

 // Design system must retain its semantics and remain usable in either theme.
 await page.evaluate(()=>document.documentElement.classList.remove('kram-high-contrast'));
 await page.evaluate(()=>document.documentElement.classList.remove('dark'));
 await expect.poll(()=>page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--bg').trim())).toBe('#F6F2EA');
 await page.evaluate(()=>document.documentElement.classList.add('dark'));
 await expect.poll(()=>page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--bg').trim())).toBe('#121714');
 const controls=page.locator('.today-actions button');
 await expect(controls).toHaveCount(2);
 for(const button of await controls.all()){
   const rect=await button.boundingBox();
   expect(rect.height).toBeGreaterThanOrEqual(44);
 }
 // Exercise direct Today actions and workspace isolation with emulator data.
 await page.locator('.today-actions').getByRole('button',{name:'Add task'}).click();
 const newTask=page.getByRole('dialog',{name:'New task'});
 await newTask.getByRole('textbox',{name:'To-do name'}).fill('QA dashboard task');
 await newTask.getByRole('button',{name:'Add to-do',exact:true}).click();
 const todayRow=page.locator('.glance-tasks .glance-row').filter({hasText:'QA dashboard task'});
 await expect(todayRow).toBeVisible();
 await todayRow.getByRole('button',{name:'Complete QA dashboard task',exact:true}).click();
 await expect(todayRow.getByRole('button',{name:'Reopen QA dashboard task',exact:true})).toHaveAttribute('aria-pressed','true');
 const progress=page.getByRole('region',{name:'Daily progress',exact:true});
 await expect(progress).toBeVisible();
 await expect(progress.locator('.today-progress-metric').first()).toContainText('1 /');
 await expect(progress.locator('.today-progress-metric').first()).toContainText('remaining');
 await todayRow.getByRole('button',{name:'Reopen QA dashboard task',exact:true}).click();
 await expect(todayRow.getByRole('button',{name:'Complete QA dashboard task',exact:true})).toBeVisible();
 await expect(progress.locator('.today-progress-metric').first()).toContainText('0 /');
 await nav('Habits').click();
 await page.locator('.page-habits .page-heading').getByRole('button',{name:'Add habit',exact:true}).click();
 const quitForm=page.getByRole('dialog',{name:'New habit'});
 await quitForm.getByRole('group',{name:'Habit goal'}).getByRole('button',{name:'Quit'}).click();
 await quitForm.getByRole('textbox',{name:'Habit name'}).fill('QA quit habit');
 await quitForm.getByRole('button',{name:'Add habit',exact:true}).click();
 const quitRow=page.locator('.habit-kind-card').filter({hasText:'QA quit habit'});
 await expect(quitRow).toBeVisible();
 await quitRow.getByRole('button',{name:'Log slip',exact:true}).click();
 await expect(quitRow.getByRole('button',{name:'Slip recorded',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(quitRow).toContainText('1 slip day');
 await quitRow.getByRole('button',{name:'Stayed away',exact:true}).click();
 await expect(quitRow.getByRole('button',{name:'Stayed away · recorded',exact:true})).toHaveAttribute('aria-pressed','true');
 await nav('Today').click();
 const todayQuit=page.locator('.today-habit-row').filter({hasText:'QA quit habit'});
 await expect(todayQuit.getByRole('button',{name:'Stayed away from QA quit habit'})).toHaveAttribute('aria-pressed','true');
 await todayQuit.getByRole('button',{name:'Log slip for QA quit habit'}).click();
 await expect(todayQuit.getByRole('button',{name:'Log slip for QA quit habit'})).toHaveAttribute('aria-pressed','true');
 await expect(todayQuit.getByRole('button',{name:'Stayed away from QA quit habit'})).toHaveAttribute('aria-pressed','false');

 await nav('More').click();
 await page.locator('.more-links').getByRole('button',{name:'Internship workspace',exact:true}).click();
 await page.locator('.work-desk-actions').getByRole('button',{name:'Add deadline'}).click();
 const workForm=page.getByRole('dialog',{name:'New work'});
 await workForm.getByRole('textbox',{name:'Work name'}).fill('QA deadline');
 await expect(workForm.getByRole('button',{name:'Add deadline',exact:true})).toBeDisabled();
 await workForm.locator('input[type=date]').fill('2027-01-01');
 await workForm.getByRole('button',{name:'Add deadline',exact:true}).click();
 await expect(page.locator('.internship-work-card').filter({hasText:'QA deadline'})).toBeVisible();
 await page.getByRole('button',{name:'Search workspace',exact:true}).click();
 await page.getByRole('textbox',{name:'Search entries'}).or(page.getByRole('searchbox',{name:'Search entries'})).fill('QA dashboard task');
 await expect(page.getByText('No matching entries.')).toBeVisible();
 await page.getByRole('button',{name:'Close search'}).click();
 await nav('More').click();
 await page.locator('.more-links').getByRole('button',{name:'Return to personal',exact:true}).click();
 // Check actual horizontal document overflow on each screen, at the requested sizes.

 for(const width of [360,390,768,1024,1100,1440]){
   await page.setViewportSize({width,height:900});
   // Check the actual shell geometry, not merely the presence of CSS tokens.
   if(width<768){
     const bottom=page.locator('.floating-dock .bottom-nav');
     await expect(bottom).toBeVisible();
     await expect(bottom.locator('.bottom-item')).toHaveCount(4);
     const bounds=await bottom.boundingBox();
     const dock=await page.locator('.floating-dock').boundingBox();
     expect(Math.abs(dock.width-width)).toBeLessThanOrEqual(1);
     expect(Math.abs(bounds.y+bounds.height-900)).toBeLessThanOrEqual(1);
     const fab=await page.locator('.floating-add').boundingBox();
     expect(Math.round(fab.width)).toBe(52);
     expect(fab.x).toBeGreaterThanOrEqual(bounds.x+bounds.width-1);
     expect(fab.y).toBeGreaterThanOrEqual(dock.y);
     expect(fab.y+fab.height).toBeLessThanOrEqual(dock.y+dock.height+1);
     for(const item of await bottom.locator('.bottom-item').all()){const b=await item.boundingBox();expect(b.width).toBeGreaterThanOrEqual(44);expect(b.height).toBeGreaterThanOrEqual(44);}
     await expect(page.locator('.sidebar')).toBeHidden();
   }else{
     await expect(page.locator('.floating-dock')).toBeHidden();
     const sidebar=await page.locator('.sidebar').boundingBox();
     expect(Math.round(sidebar.width)).toBe(width>=1100?232:72);
   }
   for(const dark of [false,true]){
     await page.evaluate(dark=>document.documentElement.classList.toggle('dark',dark),dark);
     for(const name of ['Today','Planner','Habits','More','To-do','Progress','Settings','Workout']){
       if(['To-do','Progress','Settings'].includes(name)){await nav('More').click();await page.locator('.more-links').getByRole('button',{name,exact:true}).click();}
       else if(name==='Workout'){await nav('Habits').click();await page.locator('.page-habits .page-heading').getByRole('button',{name:'Workout',exact:true}).click();}
       else await nav(name).click();
       const screen=({Today:'today',Planner:'schedule',Habits:'habits',More:'more','To-do':'tasks',Progress:'progress',Settings:'settings',Workout:'fitness'})[name];
       await expect(page.locator('.page-'+screen)).toBeVisible();
       await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),{message:name+' '+width+' '+(dark?'dark':'light')}).toBe(true);
       if((width===390&&testInfo.project.name==='mobile')||(width===1440&&testInfo.project.name==='desktop')){
         await page.waitForTimeout(200);
         await capture(screen+'-'+width+'-'+(dark?'dark':'light'));
         await audit(screen+'-'+width+'-'+(dark?'dark':'light'));
         if(screen==='today'||screen==='habits')await capture(screen+'-'+width+'-'+(dark?'dark':'light')+'-full',true);
       }
     }
   }
 }
 await testInfo.attach('accessibility-audit',{body:JSON.stringify(accessibility,null,2),contentType:'application/json'});
 console.log('Accessibility audit details:',JSON.stringify(accessibility.filter(s=>s.violations.length)));
 console.log('Accessibility audit summary:',JSON.stringify(accessibility.map(s=>({screen:s.screen,violations:s.violations.map(v=>({id:v.id,impact:v.impact,count:v.nodes.length}))}))));
 expect(errors).toEqual([]);
});

test('reliability repairs: recurring tasks, overlap, weekly exclusions, offline queue, workout sync and backup',async({page,context})=>{
 test.setTimeout(180000);
 await page.route('**/*',route=>{const u=new URL(route.request().url());return ['localhost','127.0.0.1'].includes(u.hostname)||['data:','blob:'].includes(u.protocol)?route.continue():route.abort();});
 await page.goto('/');
 await page.getByRole('button',{name:'Forgot password?',exact:true}).click();
 await expect(page.getByRole('alert')).toContainText('Enter your email address first');
 await page.locator('.auth-tabs').getByRole('button',{name:'Create account'}).click();
 await page.getByPlaceholder('Name',{exact:true}).fill('Reliability QA');
 await page.getByPlaceholder('you@example.com').fill('reliability-'+Date.now()+'-'+Math.random().toString(36).slice(2)+'@example.test');
 await page.getByPlaceholder('At least 6 characters').fill('demo-password-only');
 await page.locator('.auth-submit').click();
 await expect(page.locator('.app-shell')).toBeVisible({timeout:30000});
 const close=page.getByRole('button',{name:"Close what's new"});
 await close.waitFor({state:'visible',timeout:10000}).catch(()=>{});
 if(await close.isVisible())await close.click();
 const nav=name=>page.locator('.nav-item:visible,.bottom-item:visible').filter({hasText:name}).first();
 await page.locator('.today-actions').getByRole('button',{name:'Add task'}).click();
 const form=page.getByRole('dialog',{name:'New task'});
 await form.getByRole('textbox',{name:'To-do name'}).fill('QA repeating task');
 await form.getByLabel('Repeat',{exact:true}).selectOption('daily');
 await form.getByRole('button',{name:'Add to-do',exact:true}).click();
 await expect(page.locator('.glance-tasks').getByText('QA repeating task',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Next day',exact:true}).click();
 // The next occurrence must exist without completing the preceding one.
 await expect(page.locator('.glance-tasks').getByText('QA repeating task',{exact:true})).toBeVisible({timeout:20000});
 await page.getByRole('button',{name:'Previous day',exact:true}).click();
 const quick=page.locator('.today-quick-add');
 await quick.getByRole('textbox').fill('QA reserved 7pm 1h');
 await quick.getByRole('button',{name:'Add',exact:true}).click();
 await expect(page.locator('.glance-tasks').getByText('QA reserved',{exact:true})).toBeVisible();
 await nav('Planner').click();
 await page.getByRole('button',{name:'Add commitment',exact:true}).click();
 const block=page.getByRole('dialog',{name:'Commitment'});
 await block.getByPlaceholder('Name your commitment').fill('QA conflict');
 await block.getByLabel('Repeat',{exact:true}).selectOption('once');
 await block.getByLabel('Start',{exact:true}).fill('19:15');
 await block.getByLabel('End',{exact:true}).fill('19:45');
 await block.getByRole('button',{name:'Save commitment'}).click();
 await expect(block.getByRole('alert')).toContainText('overlaps a scheduled task');
 await block.getByPlaceholder('Name your commitment').fill('QA weekly commitment');
 await block.getByLabel('Repeat',{exact:true}).selectOption('weekly');
 await block.getByLabel('Start',{exact:true}).fill('09:00');
 await block.getByLabel('End',{exact:true}).fill('10:00');
 const weekday=await page.evaluate(()=>new Date().getDay());
 const days=block.locator('.block-day');
 for(let i=0;i<7;i++){const button=days.nth(i);const active=await button.evaluate(el=>el.classList.contains('active'));if(active!==(i===weekday))await button.click();}
 await block.getByRole('button',{name:'Save commitment'}).click();
 const event=page.locator('.fixed-event-span').filter({hasText:'QA weekly commitment'});
 await expect(event).toBeVisible();
 await event.getByRole('button',{name:'Delete commitment',exact:true}).click();
 const del=page.getByRole('alertdialog');
 await del.getByLabel('Only this occurrence',{exact:false}).check();
 await del.getByRole('button',{name:'Delete',exact:true}).click();
 await expect(event).toHaveCount(0);
 const nextWeek=await page.evaluate(()=>{const d=new Date();d.setDate(d.getDate()+7);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')});
 await page.getByLabel('Choose planner date').fill(nextWeek);
 await expect(event).toBeVisible();
 await nav('Today').click();
 await context.setOffline(true);
 try{
  await expect(page.getByText('Offline · standard edits queue for sync.',{exact:false})).toBeVisible();
  await quick.getByRole('textbox').fill('QA offline task');
  await quick.getByRole('button',{name:'Add',exact:true}).click();
  await expect(quick.getByRole('textbox')).toHaveValue('');
  // The local view should receive the queued write before reconnection.
  await expect(page.locator('.glance-tasks').getByText('QA offline task',{exact:true})).toBeVisible();
 }finally{await context.setOffline(false);}
 await expect(page.getByText('Offline · standard edits queue for sync.',{exact:false})).toBeHidden();
 // Direct backend tests use the isolated emulator account, never production data.
 const results=await page.evaluate(async()=>{
  const {auth}=await import('/src/lib/firebase.ts');
  const db=await import('/src/lib/plannerDb.ts');
  const uid=auth.currentUser.uid;
  const backup=await db.exportPlannerData(uid);
  const hasOffline=backup.collections.plannerV2Tasks.some(t=>t.title==='QA offline task');
  await db.initializeFitness(uid,{start:'2026-11-01',done:{}});
  await db.updateFitness(uid,{day:'2026-11-02',exercise:'QA exercise',complete:true});
  const workout=await new Promise((resolve,reject)=>{let stop=()=>{};const timer=setTimeout(()=>{stop();reject(new Error('Workout sync timed out'));},10000);stop=db.subscribeFitness(uid,(value,fromCache)=>{if(!fromCache&&value?.done?.['2026-11-02']?.includes('QA exercise')){clearTimeout(timer);stop();resolve(value);}},()=>{clearTimeout(timer);stop();reject(new Error('Workout subscription failed'));});});
  const copy=await db.exportPlannerData(uid);
  const task=copy.collections.plannerV2Tasks.find(t=>t.title==='QA offline task');
  if(!task)throw new Error('Offline task not on server');
  await db.deletePlannerTask(task.id);
  const restored=await db.restorePlannerBackup(uid,copy);
  const restoredAgain=await db.restorePlannerBackup(uid,copy);
  const after=await db.exportPlannerData(uid);
  return {hasOffline,workout,restored,restoredAgain,recovered:after.collections.plannerV2Tasks.some(t=>t.id===task.id)};
 });
 expect(results.hasOffline).toBe(true);
 expect(results.workout.done['2026-11-02']).toContain('QA exercise');
 expect(results.restored.restored).toBe(1);
 expect(results.restoredAgain.restored).toBe(0);
 expect(results.recovered).toBe(true);
});
