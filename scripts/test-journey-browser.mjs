// Optional browser integration: real application UI/handlers/PostgreSQL, isolated
// authentication and road adapters. No live accounts, rides or notifications.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {mkdir,writeFile} from 'node:fs/promises';
import {createRideScenario} from './testing/ride-scenario.mjs';
const require=createRequire(resolve(process.env.PLAYWRIGHT_PACKAGE_JSON||'package.json'));
const {chromium}=require('playwright-core');
const baseUrl=process.env.JOURNEY_TEST_URL||'http://localhost:5173';
const s=await createRideScenario(),browser=await chromium.launch({executablePath:process.env.JOURNEY_BROWSER_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true,args:['--enable-unsafe-swiftshader']});
const errors=[],writes=[],roads=[],evidence=[],places=new Map(),contexts=[];
const names=['One','Two','Three','Four'];let ride;
async function until(test,label,timeout=30000){const deadline=Date.now()+timeout;while(Date.now()<deadline){if(await test())return;await new Promise(r=>setTimeout(r,80))}throw new Error('Timed out: '+label)}
const same=(a,b)=>a&&b&&Math.abs(a.lat-b.lat)<.000001&&Math.abs(a.lng-b.lng)<.000001;
async function session(id,mobile=false){
 const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1440,height:1000},permissions:['geolocation'],geolocation:{latitude:24.85,longitude:67,accuracy:10}});contexts.push(context);const page=await context.newPage();
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(id=>localStorage.setItem('humsafar.supabase.session',JSON.stringify({access_token:id,refresh_token:'isolated-test',expires_at:4102444800,user:{id,email:id+'@example.test',email_confirmed_at:'2026-01-01'}})),id);
 await page.route('**/auth/v1/**',r=>r.fulfill({json:{id,email:id+'@example.test',email_confirmed_at:'2026-01-01'}}));
 await page.route('**/api/**',async r=>{try{
  const req=r.request(),url=new URL(req.url()),path=url.pathname+url.search;
  if(url.pathname==='/api/verification-access')return r.fulfill({json:{isAdmin:false}});
  if(url.pathname==='/api/driver-verification')return r.fulfill({json:{status:'approved'}});
  if(url.pathname==='/api/firebase-config')return r.fulfill({json:{enabled:false}});
  if(url.pathname==='/api/places')return r.fulfill({json:{places:[places.get(url.searchParams.get('q'))].filter(Boolean)}});
  if(url.pathname==='/api/chat')return r.fulfill({json:{messages:[],nextCursor:null}});
  if(url.pathname==='/api/road-route'){
   const from={lat:Number(url.searchParams.get('fromLat')),lng:Number(url.searchParams.get('fromLng'))},target={lat:Number(url.searchParams.get('toLat')),lng:Number(url.searchParams.get('toLng'))},via=JSON.parse(url.searchParams.get('via')||'[]');
   const route=await s.drivingRoute([from,...via,target]);roads.push({actor:id,from,target,via,at:Date.now()});return r.fulfill({json:{route:{...route,steps:[{instruction:'Continue to '+target.lng.toFixed(6),distance:route.distance,duration:route.duration}]}}});
  }
  if(!['/api/carpool','/api/driver-routes','/api/route-matches','/api/route-preview'].includes(url.pathname))throw new Error('Unexpected API: '+path);
  const body=req.method()==='POST'?req.postDataJSON():undefined;if(body)writes.push({actor:id,...body,recordedAt:Date.now()});
  const response=await s.dispatch(id,path,{method:req.method(),body});return r.fulfill({status:response.status,contentType:'application/json',body:await response.text()});
 }catch(error){errors.push(error.message);return r.fulfill({status:503,json:{error:error.message}})}});
 return {context,page,id};
}
async function pick(page,label,query,point){places.set(query,point);await page.getByRole('combobox',{name:label,exact:true}).fill(query);await page.getByRole('option').first().click();await page.getByRole('button',{name:'Confirm location',exact:true}).click()}
async function openTrip(account,past=false){await account.page.goto(baseUrl+'/?view='+(account.id===s.drivers[0]?'driver':'trips'),{waitUntil:'networkidle',timeout:120000});if(past)await account.page.getByRole('button',{name:'Past trips',exact:true}).click();await account.page.locator('.driver-trip-card').filter({hasText:'Direct Driver test car'}).click()}
async function state(account,label){await until(async()=>await account.page.locator('.trip-panel-top .trip-state').innerText()===label,account.id+' status '+label)}
async function driverTarget(page,target,after=0){await until(()=>roads.some(q=>q.actor===s.drivers[0]&&q.at>=after&&same(q.target,target)),'driver road target '+target.lng);await until(async()=>await page.locator('.trip-turn strong').innerText()==='Continue to '+target.lng.toFixed(6),'displayed directions '+target.lng)}
try{
 await mkdir('work/full-journey',{recursive:true});
 await s.publish(s.drivers[1],{lat:24.856});await s.publish(s.drivers[2],{lat:24.86});
 const driver=await session(s.drivers[0]),dp=driver.page,passengers=[];
 await dp.goto(baseUrl+'/?view=driver',{waitUntil:'networkidle',timeout:120000});await dp.getByRole('button',{name:'Offer a ride',exact:true}).first().click();
 await pick(dp,'Pickup location','Driver start',s.origin);await pick(dp,'Drop-off location','Driver end',s.destination);
 await dp.getByLabel('Pickup instructions',{exact:true}).fill('Public test gate');await dp.getByLabel('Drop-off instructions',{exact:true}).fill('Public test exit');await dp.getByRole('button',{name:'Preview road routes',exact:true}).click();await dp.getByRole('button',{name:/Suggested route/}).waitFor();await dp.getByRole('button',{name:'Continue',exact:true}).click();
 await dp.getByLabel('Departure date',{exact:true}).fill(s.date);await dp.getByLabel('Departure time · PKT',{exact:true}).fill('12:00');await dp.getByLabel('Passenger seats',{exact:true}).fill('4');await dp.getByLabel('Maximum extra driving · km',{exact:true}).fill('0');await dp.getByRole('button',{name:'Continue',exact:true}).click();await dp.getByLabel('Car make, model and colour',{exact:true}).fill('Direct Driver test car');await dp.getByLabel('Registration plate',{exact:true}).fill('TEST-CAR');await dp.getByRole('button',{name:'Publish ride',exact:true}).click();await dp.getByRole('heading',{name:/Let’s go/}).waitFor();ride=(await s.rpc(driver.id,'trips')).rides[0];
 console.log('Full journey: four-seat driver offer published through the UI.');
 for(let i=0;i<4;i++){
  const passenger=await session(s.passengers[i],i%2===1),pp=passenger.page;passengers.push(passenger);
  await pp.goto(baseUrl,{waitUntil:'networkidle',timeout:120000});await pick(pp,'Pickup','Side street '+i,s.point('Side street '+names[i],67.02+i*.008,24.851));await pick(pp,'Destination','Destination '+i,s.point('Destination '+names[i],67.08+i*.003));await pp.getByRole('button',{name:'Schedule',exact:true}).click();await pp.getByLabel('Travel date',{exact:true}).fill(s.date);await pp.getByRole('button',{name:'Find rides',exact:true}).click();await pp.getByRole('button',{name:/Direct Driver/}).waitFor();assert.match(await pp.locator('.journey-ride').first().innerText(),/Direct Driver/);await pp.getByRole('button',{name:/Direct Driver/}).click();await pp.getByText('Meet the driver on their route',{exact:true}).waitFor();
  if(i===0){await pp.getByRole('button',{name:'Send ride request',exact:true}).click();assert.equal(writes.some(w=>w.actor===passenger.id&&w.action==='request'),false,'Unconfirmed on-route request cannot be sent')}
  await pp.getByRole('checkbox',{name:'I can reach these pickup and drop-off points.',exact:true}).check();await pp.getByRole('spinbutton',{name:'Your fare offer',exact:true}).fill(String(275+i*25));await pp.getByRole('button',{name:'Send ride request',exact:true}).click();await pp.getByRole('heading',{name:'Request sent.'}).waitFor();
  await openTrip(driver);await dp.getByRole('button',{name:/Passengers/}).click();await dp.getByRole('button',{name:'Preview all passenger stops & detour',exact:true}).click();await dp.getByText(/for all passengers · within your allowance/).waitFor();await dp.getByRole('button',{name:'Accept',exact:true}).click();await dp.getByText(`${i+1} confirmed`,{exact:true}).waitFor();await dp.getByRole('button',{name:'Trip',exact:true}).click();await until(()=>dp.locator('[aria-label="Confirmed passenger stops"] li').count().then(n=>n===(i+1)*2),'approved stop count');
  await pp.getByRole('button',{name:'View my trips',exact:true}).click();await pp.locator('.driver-trip-card').click();await state(passenger,'Waiting for pickup');
  assert.equal((await s.rpc(passenger.id,'detail',{id:ride.id})).booking.offered_fare,275+i*25);console.log(`Full journey: passenger ${i+1} searched, confirmed on-route pickup, offered a fare and was accepted.`);
 }
 let plan=(await s.api(driver.id,`/api/route-preview?id=${ride.id}&confirmed=1`)).plan;await driverTarget(dp,plan.nextStop.point);await dp.getByRole('button',{name:'Head to pickup',exact:true}).click();await dp.getByRole('button',{name:'Share my live location',exact:true}).click();await until(async()=> (await s.rpc(driver.id,'detail',{id:ride.id})).ride.sharing===1,'initial browser GPS sharing');await driver.context.setGeolocation(null);await dp.getByText('Location update delayed. Keep this page open; sharing will resume when your device gets a fix.',{exact:true}).waitFor();assert.equal(await dp.getByRole('button',{name:'Stop location sharing',exact:true}).count(),1,'Temporary GPS failure must keep the watch alive');await driver.context.setGeolocation({latitude:24.85,longitude:67,accuracy:10});
 for(let step=0;step<8;step++){
  plan=(await s.api(driver.id,`/api/route-preview?id=${ride.id}&confirmed=1`)).plan;const stop=plan.nextStop;assert.ok(stop);assert.equal(stop.kind,step<4?'pickup':'dropoff');
  const section=dp.locator('[aria-label="Next passenger stop"]'),verb=stop.kind==='pickup'?'picked up':'dropped off';await section.getByRole('heading',{name:`${stop.kind==='pickup'?'Pick up':'Drop off'} ${stop.name}`,exact:true}).waitFor();const since=Date.now();
  await section.getByRole('button',{name:`Mark ${stop.name} ${verb}`,exact:true}).click();await dp.getByRole('button',{name:'Confirm '+verb,exact:true}).click();await until(()=>dp.locator('[aria-label="Confirmed passenger stops"] li').count().then(n=>n===7-step),'stop removed '+step);
  const next=(await s.api(driver.id,`/api/route-preview?id=${ride.id}&confirmed=1`)).plan,target=next.nextStop?.point||s.destination;await driverTarget(dp,target,since);await until(()=>dp.locator('.passenger-stop-marker').count().then(n=>n===7-step),'map markers after stop '+step);
  const driverRoad=roads.filter(q=>q.actor===driver.id).at(-1);assert.ok(same(driverRoad.from,stop.point),'Pre-stop GPS must not rewind the driver route');
  const index=step%4;await state(passengers[index],step<4?'Picked up':'Dropped off');
  if(step<4){const lastGps=writes.filter(w=>w.actor===driver.id&&w.action==='location'&&!w.stop).at(-1);await until(()=>Date.now()-(lastGps?.recordedAt||since)>=8100,'GPS sending interval',12000);await driver.context.setGeolocation({latitude:stop.point.lat,longitude:stop.point.lng+.00005,accuracy:10});await until(async()=>Math.abs((await s.rpc(driver.id,'detail',{id:ride.id})).ride.lng-(stop.point.lng+.00005))<.000001,'browser GPS after pickup');
   for(let p=0;p<4;p++){if(p<=step)continue;const own=(await s.rpc(passengers[p].id,'detail',{id:ride.id})).booking;await until(()=>roads.some(q=>q.actor===passengers[p].id&&q.at>=since&&same(q.target,own.pickup_point)),'waiting passenger still tracks pickup '+p,45000);await state(passengers[p],'Waiting for pickup')}
  }else{assert.equal(await passengers[index].page.getByRole('heading',{name:'Your road route',exact:true}).count(),0,'Dropped-off passenger cannot keep tracking the car')}
  const record={step:step+1,action:verb,passenger:stop.name,remaining:next.stops.length,nextTarget:target.label,from:driverRoad.from,to:driverRoad.target};evidence.push(record);console.log('Full journey stop: '+JSON.stringify(record));
 }
 assert.equal((await s.api(driver.id,`/api/route-preview?id=${ride.id}&confirmed=1`)).plan.nextStop,null);assert.equal((await s.rpc(driver.id,'detail',{id:ride.id})).ride.occupied,4);
 await dp.getByRole('button',{name:'Finish trip',exact:true}).click();await dp.getByRole('button',{name:'Finish trip',exact:true}).last().click();await dp.getByRole('heading',{name:'You’ve arrived.',exact:true}).waitFor();const ended=(await s.rpc(driver.id,'detail',{id:ride.id})).ride;assert.equal(ended.status,'ended');assert.equal(ended.sharing,0);assert.equal(ended.lat,null);
 for(const p of passengers){await openTrip(p,true);await p.page.getByRole('heading',{name:'You’ve arrived.',exact:true}).waitFor();assert.equal(await p.page.locator('.trip-panel-top .trip-state').innerText(),'Dropped off');assert.equal(await p.page.getByRole('button',{name:/Mark .*picked up/}).count(),0);assert.equal(await p.page.locator('.passenger-stop-marker').count(),0)}
 await dp.locator('.journey-panel').evaluate(el=>el.scrollTo({top:0,behavior:'instant'}));await dp.screenshot({path:'work/full-journey/driver-finished.png',fullPage:true});await passengers[3].page.screenshot({path:'work/full-journey/passenger-finished.png',fullPage:true});await writeFile('work/full-journey/evidence.json',JSON.stringify({scenario:'Isolated PostgreSQL, browser login/road adapters',stops:evidence},null,2));assert.deepEqual(errors,[]);console.log('Full journey passed: driver publish, 4 on-route bookings/fares/approvals, 8 milestones with automatic next targets/map updates, live GPS and passenger-specific tracking, all personal histories and final location cleanup.');
}catch(error){await mkdir('work/full-journey',{recursive:true});for(const [i,c] of contexts.entries())for(const p of c.pages()){console.error((await p.locator('body').innerText()).slice(0,3200));await p.screenshot({path:`work/full-journey/failure-${i}.png`,fullPage:true})}await writeFile('work/full-journey/failure-evidence.json',JSON.stringify({writes,roads,evidence,errors},null,2));console.error('Browser errors:',errors);throw error}finally{await browser.close();await s.close()}
