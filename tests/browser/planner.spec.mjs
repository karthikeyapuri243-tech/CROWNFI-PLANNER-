import {test,expect} from '@playwright/test';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
test('signed-in task and habit management on desktop and mobile',async({page},testInfo)=>{
 const capture=async(name,fullPage=false)=>{await page.screenshot({path:testInfo.outputPath('review-'+name+'.png'),fullPage,animations:'disabled'});};
 test.setTimeout(600000);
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
 const navigateProgress=async()=>{if(await nav('Progress').isVisible())await nav('Progress').click();else{await nav('More').click();await page.locator('.more-links').getByRole('button',{name:'Progress',exact:true}).click();}};
 await expect(page.locator('.page-today')).toBeVisible();
 const wisdom=page.locator('.page-today > .gita-compact');
 await expect(wisdom).toBeVisible();
 expect(await wisdom.evaluate(el=>el.nextElementSibling?.classList.contains('today-progress-card'))).toBe(true);
 await wisdom.getByRole('button').click();
 await expect(wisdom.getByRole('button')).toHaveAttribute('aria-expanded','true');
 await wisdom.getByRole('button').click();
 await expect(wisdom.getByRole('button')).toHaveAttribute('aria-expanded','false');
 const workspace=page.getByRole('switch',{name:'Internship workspace',exact:true});
 await expect(workspace).toHaveAttribute('aria-checked','false');
 await workspace.click();
 await expect(workspace).toHaveAttribute('aria-checked','true');
 await expect(page.locator('.page-internship')).toBeVisible();
 await workspace.click();
 await expect(workspace).toHaveAttribute('aria-checked','false');
 await expect(page.locator('.page-today')).toBeVisible();
 await capture('today-empty');
 const sections=page.locator('.page-today .glance-panel');
 await expect(sections).toHaveCount(3);
 for(const section of await sections.all()){
   expect(await section.evaluate(el=>parseFloat(getComputedStyle(el).borderTopWidth))).toBeGreaterThanOrEqual(1);
 }
 expect(await page.locator('.glance-grid').evaluate(el=>parseFloat(getComputedStyle(el).rowGap))).toBeGreaterThanOrEqual(12);
 await page.locator('.skip-to-content').focus();
 await page.keyboard.press('Enter');
 await expect(page.locator('#main-content')).toBeFocused();
 await nav('To-do').click();
 const listAdd=page.locator('.page-tasks .page-heading').getByRole('button',{name:'Add task',exact:true});
 await expect(listAdd).toBeVisible();
 await listAdd.click();
 const listForm=page.getByRole('dialog',{name:'New task'});
 await listForm.getByRole('textbox',{name:'To-do name',exact:true}).fill('QA unscheduled task');
 await listForm.getByRole('button',{name:'Add to-do',exact:true}).click();
 const unscheduled=page.locator('.task-date-section').filter({has:page.getByRole('heading',{name:'Unscheduled',exact:true})});
 await expect(unscheduled.getByText('QA unscheduled task',{exact:true})).toBeVisible();
 await expect(page.locator('.page-tasks')).toBeVisible();
 await listAdd.click();
 const ideaForm=page.getByRole('dialog',{name:'New task'});
 await ideaForm.getByRole('button',{name:'Someday',exact:true}).click();
 await ideaForm.getByRole('textbox',{name:'Idea',exact:true}).fill('QA task');
 await ideaForm.getByRole('button',{name:'Save idea',exact:true}).click();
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
 await page.getByRole('button',{name:'Previous week',exact:true}).click();
 const habitAdd=page.locator('.page-habits .page-heading').getByRole('button',{name:'Add habit',exact:true});
 await expect(habitAdd).toBeVisible();
 await habitAdd.click();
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
 await page.locator('.page-schedule .page-heading').getByRole('button',{name:'Add task',exact:true}).click();
 await expect(page.getByRole('dialog',{name:'Quick add task'})).toBeVisible();
 await page.getByRole('button',{name:'Close quick add',exact:true}).click();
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
   // Simulate a keyboard-reduced viewport while the field is focused.
   const originalViewport=page.viewportSize();
   const keyboardHeight=Math.floor(originalViewport.height*0.52);
   const taskInput=sheet.getByRole('textbox',{name:'Task name and optional time'});
   await taskInput.focus();
   await page.setViewportSize({width:originalViewport.width,height:keyboardHeight});
   await expect.poll(async()=>{const b=await taskInput.boundingBox();return !!b&&b.y>=0&&b.y+b.height<=keyboardHeight+1;}).toBe(true);
   await expect.poll(async()=>{const b=await sheet.boundingBox();return !!b&&b.y>=-1&&b.y+b.height<=keyboardHeight+1;}).toBe(true);
   await sheet.getByRole('button',{name:'Add task',exact:true}).scrollIntoViewIfNeeded();
   await expect.poll(async()=>{const b=await sheet.getByRole('button',{name:'Add task',exact:true}).boundingBox();return !!b&&b.y>=0&&b.y+b.height<=keyboardHeight+1;}).toBe(true);
   await capture('mobile-keyboard-reduced-viewport');
   await page.setViewportSize(originalViewport);
   await expect(page.locator('.page-schedule')).toBeVisible();
   await sheet.getByRole('textbox',{name:'Task name and optional time'}).fill('QA mobile entry');
   await sheet.getByRole('button',{name:'Add task',exact:true}).click();
   await expect(sheet).toBeHidden();
   await expect(page.locator('.page-schedule')).toBeVisible();
   await page.locator('.planner-action-strip').getByRole('button',{name:/Unscheduled/}).click();
   const listSheet=page.getByRole('dialog',{name:'Unscheduled tasks'});
   await expect(listSheet.getByText('QA mobile entry',{exact:true})).toBeVisible();
   await page.evaluate(async()=>{const {auth}=await import('/src/lib/firebase.ts');const {createPlannerTask}=await import('/src/lib/plannerDb.ts');for(let i=0;i<5;i++)await createPlannerTask(auth.currentUser.uid,{title:'QA populated task '+i,listKind:'todo',dueDate:'',scheduledDate:'',dueTime:'',durationMinutes:30,priority:'Medium',completed:false});});
   await expect(listSheet.getByText('QA populated task 4',{exact:true})).toBeVisible();
   const sheetClose=listSheet.getByRole('button',{name:'Close unscheduled tasks'});
   await expect.poll(async()=>{const b=await sheetClose.boundingBox();return !!b&&b.y>=0&&b.y+b.height<=page.viewportSize().height;}).toBe(true);
   await expect.poll(()=>listSheet.locator('.planner-tools-scroll').evaluate(el=>el.scrollHeight>el.clientHeight)).toBe(true);
   await listSheet.locator('button.task-main').filter({hasText:'QA populated task 4'}).click();
   await expect(page.getByRole('dialog',{name:'Edit task'})).toBeVisible();
   await expect(listSheet).toHaveCount(0);
   await page.getByRole('button',{name:'Close task form'}).click();
   await page.getByRole('button',{name:'Next period'}).click();
   await page.getByRole('button',{name:'Auto-schedule',exact:true}).click();
   await expect(page.locator('.timetable-event').filter({hasText:'QA populated task 4'})).toBeVisible({timeout:20000});
   await page.locator('.schedule-date-row').getByRole('button',{name:'Today',exact:true}).click();
 }
 await nav('Today').click();
 await expect(page.getByRole('button',{name:'Quick add task',exact:true})).toHaveCount(1);
 await page.getByRole('button',{name:'Quick add task',exact:true}).click();
 const quickToday=page.getByRole('dialog',{name:'Quick add task'});
 const started=Date.now();
 await quickToday.getByRole('textbox',{name:'Task name and optional time'}).fill('QA quick study 7pm 1h');
 await expect(quickToday.locator('.quick-preview')).toContainText('60 min');
 await quickToday.getByRole('button',{name:'Add task',exact:true}).click();
 await expect(page.locator('.glance-tasks .glance-row').filter({hasText:'QA quick study'})).toBeVisible();
 console.log('Quick add automated interaction elapsed ms:',Date.now()-started);

 // Design system must retain its semantics and remain usable in either theme.
 await page.evaluate(()=>document.documentElement.classList.remove('kram-high-contrast'));
 await page.evaluate(()=>document.documentElement.classList.remove('dark'));
 await expect.poll(()=>page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--bg').trim())).toBe('#F6F7FB');
 await page.evaluate(()=>document.documentElement.classList.add('dark'));
 await expect.poll(()=>page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--bg').trim())).toBe('#11131A');
 const controls=page.getByRole('button',{name:'Quick add task',exact:true});
 await expect(controls).toHaveCount(1);
 for(const button of await controls.all()){
   const rect=await button.boundingBox();
   expect(rect.height).toBeGreaterThanOrEqual(44);
 }
 // Exercise direct Today actions and workspace isolation with emulator data.
 await page.getByRole('button',{name:'Quick add task',exact:true}).click();
 await page.getByRole('dialog',{name:'Quick add task'}).getByRole('button',{name:'More options'}).click();
 const newTask=page.getByRole('dialog',{name:'New task'});

 // Task composer: optional details, explicit schedule clearing and reminder gating.
 const scheduleSummary=newTask.locator('summary').filter({hasText:/^Schedule/});
 await expect(scheduleSummary).toContainText('Not scheduled');
 await expect(newTask.locator('.composer-more')).not.toHaveAttribute('open','');
 await scheduleSummary.click();
 await newTask.getByLabel('Start',{exact:true}).fill('12:00');
 await expect(newTask.getByLabel('End',{exact:true})).toHaveValue('12:30');
 await newTask.getByRole('button',{name:'Remove schedule',exact:true}).click();
 await expect(scheduleSummary).toContainText('Not scheduled');
 await newTask.locator('.composer-more > summary').click();
 await newTask.locator('summary').filter({hasText:/^Reminder & repeat/}).click();
 await expect(newTask.getByLabel(/Reminder/)).toBeDisabled();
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
 await page.getByRole('button',{name:'Add habit',exact:true}).click();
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
 await workspace.click();
 await nav('Deadlines').click();
 await page.getByRole('button',{name:'Add deadline',exact:true}).click();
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
 await workspace.click();
 // Exercise synced notes and verify account export includes the saved note.
 await nav('More').click();
 await page.locator('.more-links').getByRole('button',{name:'Notes',exact:true}).click();
 await page.getByRole('button',{name:'New note',exact:true}).click();
 await page.getByRole('textbox',{name:'Note title'}).fill('QA private note');
 await page.getByRole('textbox',{name:'Note text'}).fill('First line\nSecond line');
 await page.getByRole('button',{name:'Save note',exact:true}).click();
 await page.getByRole('button',{name:'Edit note: QA private note',exact:true}).click();
 await expect(page.getByRole('textbox',{name:'Note text'})).toHaveValue('First line\nSecond line');
 await page.getByRole('textbox',{name:'Note text'}).fill('Updated note body');
 await page.getByRole('button',{name:'Save note',exact:true}).click();
 await page.getByRole('textbox',{name:'Search notes'}).fill('Updated note body');
 await expect(page.getByRole('button',{name:'Edit note: QA private note',exact:true})).toBeVisible();
 await nav('More').click();
 await page.locator('.more-links').getByRole('button',{name:'Settings',exact:true}).click();
 await page.getByRole('button',{name:'Export all data',exact:true}).click();
 const exportDialog=page.getByRole('dialog',{name:'Export planner data'});
 await exportDialog.getByRole('button',{name:'Prepare export',exact:true}).click();
 await expect(exportDialog.getByRole('button',{name:'Download backup',exact:true})).toBeVisible({timeout:15000});
 await exportDialog.getByText('View JSON',{exact:true}).click();
 const raw=await exportDialog.getByRole('textbox',{name:'Backup JSON'}).inputValue();
 const backup=JSON.parse(raw);
 expect(backup.collections.plannerV2Checkins.some(r=>r.recordType==='note'&&r.title==='QA private note'&&r.body==='Updated note body')).toBe(true);
 expect(backup.devicePreferences.appearance).toBeTruthy();
 await exportDialog.getByRole('button',{name:'Close export',exact:true}).click();
 await nav('More').click();
 await page.locator('.more-links').getByRole('button',{name:'Notes',exact:true}).click();
 await page.getByRole('button',{name:'Delete note: QA private note',exact:true}).click();
 await page.locator('.note-delete-confirm').getByRole('button',{name:'Delete',exact:true}).click();
 await expect(page.getByRole('button',{name:'Edit note: QA private note',exact:true})).toHaveCount(0);
 // Review each preset with actual populated screens in both appearance modes.
 // Validate individual card bounds as well as document overflow: a global
 // scroll-width check alone misses clipped or overlapping inner cards.
 const assertThemeGeometry=async(label)=>{
   await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),{message:label+' document width'}).toBe(true);
   await expect.poll(()=>page.evaluate(()=>{
     const content=document.querySelector('.page-today');
     if(!content)return false;
     const outer=content.getBoundingClientRect();
     const cards=[...content.querySelectorAll('.today-progress-card,.glance-panel,.now-next-card,.gita-compact')].filter(el=>el.getClientRects().length).map(el=>el.getBoundingClientRect());
     if(cards.some(r=>r.width<=0||r.left<outer.left-2||r.right>outer.right+2))return false;
     for(let i=0;i<cards.length;i++)for(let j=i+1;j<cards.length;j++){
       const a=cards[i],b=cards[j];
       if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>2&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>2)return false;
     }
     return true;
   }),{message:label+' dashboard card geometry'}).toBe(true);
 };
 const themeViewport=testInfo.project.name==='mobile'?{width:360,height:780}:{width:1440,height:900};
 await page.setViewportSize(themeViewport);
 for(const [name,preset,first] of [['Studio','studio','glance-tasks'],['Forest','forest','glance-tasks'],['Midnight','midnight','today-agenda'],['Paper','paper','today-agenda'],['Atlas','atlas','glance-tasks'],['Midnight Emerald','emerald','glance-tasks'],['Royal Sapphire','sapphire','glance-tasks'],['Cyber Lime','cyber-lime','glance-tasks'],['Sunset','sunset','glance-tasks']]){
   await nav('More').click();
   await page.locator('.more-links').getByRole('button',{name:'Settings',exact:true}).click();
   await page.locator('.visual-theme-choice').filter({has:page.getByText(name,{exact:true})}).click();
   await expect(page.locator('html')).toHaveAttribute('data-kram-visual',preset);
   for(const mode of ['light','dark']){
     await page.getByRole('group',{name:'Theme',exact:true}).getByRole('button',{name:mode==='light'?'Light':'Dark',exact:true}).click();
     await nav('Today').click();
     await expect(page.locator('.page-today .glance-grid > .glance-panel').first()).toHaveClass(new RegExp(first));
     await assertThemeGeometry(preset+' '+mode);
     const paletteBackgrounds={emerald:['#D6F7E8','#071D16'],sapphire:['#E6F0FF','#091747'],'cyber-lime':['#EAFED6','#0B1405']};
     if(paletteBackgrounds[preset])await expect.poll(()=>page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--paper').trim().toUpperCase())).toBe(paletteBackgrounds[preset][mode==='light'?0:1]);
     if(preset==='forest'){
       // Read all three rectangles in the same rendering frame. Separate
       // boundingBox calls can sample different points of the page entrance animation.
       await expect.poll(()=>page.evaluate(()=>{
         const progress=document.querySelector('.forest-primary > .today-progress-card')?.getBoundingClientRect();
         const priorities=document.querySelector('.forest-primary > .glance-tasks')?.getBoundingClientRect();
         const schedule=document.querySelector('.forest-secondary > .today-agenda')?.getBoundingClientRect();
         if(!progress||!priorities||!schedule)return false;
         return priorities.top>=progress.bottom-1
           && Math.abs(priorities.left-progress.left)<=2
           && (window.innerWidth<1100||Math.abs(schedule.top-progress.top)<=2);
       }),{message:'Forest priorities below progress and desktop schedule aligned'}).toBe(true);
     }
     await capture('theme-'+preset+'-'+mode+'-today',true);
     for(const screen of ['Planner','To-do','Habits','Progress']){
       if(screen==='Progress')await navigateProgress();else await nav(screen).click();
       await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),{message:preset+' '+mode+' '+screen}).toBe(true);
     }
     await nav('More').click();
     await page.locator('.more-links').getByRole('button',{name:'Settings',exact:true}).click();
   }
 }
 await page.getByRole('group',{name:'Theme',exact:true}).getByRole('button',{name:'Light',exact:true}).click();
 // Check actual horizontal document overflow on each screen, at the requested sizes.

 for(const width of [360,390,768,1024,1100,1440]){
   await page.setViewportSize({width,height:900});
   await nav('Today').click();
   // Check the actual shell geometry, not merely the presence of CSS tokens.
   if(width<=900){
     const bottom=page.locator('.floating-dock .bottom-nav');
     await expect(bottom).toBeVisible();
     await expect(bottom.locator('.bottom-item')).toHaveCount(5);
     const bounds=await bottom.boundingBox();
     const dock=await page.locator('.floating-dock').boundingBox();
     expect(Math.abs(dock.width-width)).toBeLessThanOrEqual(1);
     expect(Math.abs(bounds.y+bounds.height-900)).toBeLessThanOrEqual(1);
     const fab=await page.locator('.floating-add').boundingBox();
     expect(Math.round(fab.width)).toBe(56);
      expect(Math.round(fab.height)).toBe(56);
     expect(fab.x).toBeGreaterThanOrEqual(0);
     expect(fab.x+fab.width).toBeLessThanOrEqual(width+1);
     expect(fab.y).toBeGreaterThanOrEqual(0);
     expect(fab.y+fab.height).toBeLessThanOrEqual(bounds.y-1);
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
       if(name==='Settings'){await nav('More').click();await page.locator('.more-links').getByRole('button',{name,exact:true}).click();}
       else if(name==='Workout'){await nav('Habits').click();await page.locator('.page-habits .page-heading').getByRole('button',{name:'Workout',exact:true}).click();}
       else if(name==='Progress')await navigateProgress();
       else await nav(name).click();
       const screen=({Today:'today',Planner:'schedule',Habits:'habits',More:'more','To-do':'tasks',Progress:'progress',Settings:'settings',Workout:'fitness'})[name];
       await expect(page.locator('.page-'+screen)).toBeVisible();
       if(name==='Habits'||name==='To-do')await expect.poll(()=>page.locator('.page-'+screen+' .page-heading h1').evaluate(el=>el.getBoundingClientRect().height<=parseFloat(getComputedStyle(el).lineHeight)*1.2)).toBe(true);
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
