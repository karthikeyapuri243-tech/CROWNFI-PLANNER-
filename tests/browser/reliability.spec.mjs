import {test,expect} from '@playwright/test';
test('reliability: recurring records, queued writes and account extras survive server sync',async({page})=>{
 test.setTimeout(120000);
 await page.route('**/*',route=>{const url=new URL(route.request().url());return ['localhost','127.0.0.1'].includes(url.hostname)||['data:','blob:'].includes(url.protocol)?route.continue():route.abort();});
 await page.goto('/');
 await page.getByRole('button',{name:'Forgot password?'}).click();
 await expect(page.getByRole('alert')).toContainText('Enter your email');
 await expect(page.getByRole('button',{name:/Google/})).toHaveCount(0);
 await page.locator('.auth-tabs').getByRole('button',{name:'Create account'}).click();
 const email='reliability-'+Date.now()+'-'+Math.random().toString(36).slice(2)+'@example.test';
 await page.getByPlaceholder('Name',{exact:true}).fill('Reliability QA');
 await page.getByPlaceholder('you@example.com').fill(email);
 await page.getByPlaceholder('At least 6 characters').fill('demo-password-only');
 await page.locator('.auth-submit').click();
 await expect(page.locator('.app-shell')).toBeVisible({timeout:30000});
 const close=page.getByRole('button',{name:"Close what's new"});
 await close.waitFor({state:'visible',timeout:10000}).catch(()=>{});
 if(await close.isVisible())await close.click();
 // Use the same actual Firestore helpers as the UI, against disposable emulators.
 const dates=await page.evaluate(async()=>{
  const {auth}=await import('/src/lib/firebase.ts');
  const logic=await import('/src/lib/plannerLogic.ts');
  const store=await import('/src/lib/plannerDb.ts');
  const today=logic.localDateKey(new Date());
  const tomorrow=logic.nextRepeatDate(today,'daily');
  await store.createPlannerTask(auth.currentUser.uid,{title:'QA recurring missed',listKind:'todo',dueDate:today,scheduledDate:'',dueTime:'',priority:'Medium',repeat:'daily',completed:false});
  return {today,tomorrow};
 });
 await expect.poll(async()=>await page.evaluate(async(tomorrow)=>{
  const {auth}=await import('/src/lib/firebase.ts');
  const store=await import('/src/lib/plannerDb.ts');
  const data=await store.exportPlannerData(auth.currentUser.uid);
  return data.collections.plannerV2Tasks.filter(t=>t.title==='QA recurring missed'&&t.dueDate===tomorrow).length;
 },dates.tomorrow),{timeout:30000}).toBe(1);
 await page.evaluate(async()=>{
  const {auth,setEmulatorNetwork}=await import('/src/lib/firebase.ts');
  const store=await import('/src/lib/plannerDb.ts');
  await setEmulatorNetwork(false);
  try{
   await store.createPlannerTask(auth.currentUser.uid,{title:'QA queued offline',listKind:'todo',dueDate:'',scheduledDate:'',dueTime:'',priority:'Medium',completed:false});
  } finally {await setEmulatorNetwork(true);}
 });
 await expect.poll(async()=>await page.evaluate(async()=>{
  const {auth}=await import('/src/lib/firebase.ts');
  const store=await import('/src/lib/plannerDb.ts');
  const data=await store.exportPlannerData(auth.currentUser.uid);
  return data.collections.plannerV2Tasks.filter(t=>t.title==='QA queued offline').length;
 }),{timeout:30000}).toBe(1);
 await page.evaluate(async(today)=>{
  const {auth}=await import('/src/lib/firebase.ts');
  const store=await import('/src/lib/plannerDb.ts');
  await store.saveAccountPreferences(auth.currentUser.uid,{gymTime:'16:30',fitnessStart:today,wakeHour:7});
  await store.saveFitnessDay(auth.currentUser.uid,today,'QA exercise A',true);
  await store.saveFitnessDay(auth.currentUser.uid,today,'QA exercise B',true);
  await store.saveFitnessDay(auth.currentUser.uid,today,'QA exercise A',false);
 },dates.today);
 const backup=await page.evaluate(async()=>{
  const {auth}=await import('/src/lib/firebase.ts');
  const store=await import('/src/lib/plannerDb.ts');
  return store.exportPlannerData(auth.currentUser.uid);
 });
 const fitness=backup.collections.plannerV2Checkins.find(x=>x.recordType==='fitness-day');
 expect(fitness.exerciseDone).toEqual({'QA exercise A':false,'QA exercise B':true});
 expect(backup.collections.plannerV2Checkins.find(x=>x.recordType==='account-preferences').preferences.gymTime).toBe('16:30');
 // A second account on the same device must not inherit the previous account's records.
 const owner=await page.evaluate(async()=>{const {auth}=await import('/src/lib/firebase.ts');const uid=auth.currentUser.uid;await auth.signOut();return uid;});
 await expect(page.locator('.auth-page')).toBeVisible();
 await page.locator('.auth-tabs').getByRole('button',{name:'Create account'}).click();
 await page.getByPlaceholder('Name',{exact:true}).fill('Second QA user');
 await page.getByPlaceholder('you@example.com').fill('second-'+Date.now()+'-'+Math.random().toString(36).slice(2)+'@example.test');
 await page.getByPlaceholder('At least 6 characters').fill('demo-password-only');
 await page.locator('.auth-submit').click();
 await expect(page.locator('.app-shell')).toBeVisible({timeout:30000});
 const foreignTaskId=backup.collections.plannerV2Tasks.find(x=>x.title==='QA queued offline').id;
 const isolation=await page.evaluate(async({owner,foreignTaskId})=>{
  const {auth}=await import('/src/lib/firebase.ts');
  const store=await import('/src/lib/plannerDb.ts');
  const own=await store.exportPlannerData(auth.currentUser.uid);
  let exportDenied=false;try{await store.exportPlannerData(owner);}catch(error){exportDenied=error.message==='Account changed'||error.code==='permission-denied';}
  let writeDenied=false;try{await store.pinPlannerTasks(auth.currentUser.uid,[foreignTaskId],true);}catch(error){writeDenied=error.code==='permission-denied';}
  return {uid:auth.currentUser.uid,ownTasks:own.collections.plannerV2Tasks.length,exportDenied,writeDenied};
 },{owner,foreignTaskId});
 expect(isolation.uid).not.toBe(owner);
 expect(isolation.ownTasks).toBe(0);
 expect(isolation.exportDenied).toBe(true);
 expect(isolation.writeDenied).toBe(true);
});
