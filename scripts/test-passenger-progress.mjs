import assert from 'node:assert/strict';
import {createRideScenario} from './testing/ride-scenario.mjs';
const s=await createRideScenario();
try{
 const driver=s.drivers[0],otherDriver=s.drivers[1],travellers=s.passengers.slice(0,4),ride=await s.publish(driver,{maxDetourKm:0});
 for(const [i,id] of travellers.entries()){await s.api(id,'/api/carpool',{method:'POST',body:{action:'request',id:ride.id,pickupPoint:s.point(`Pickup ${i+1}`,67.01+i*.01),dropoffPoint:s.point(`Drop-off ${i+1}`,67.07+i*.006)}});const d=await s.rpc(driver,'detail',{id:ride.id}),b=d.requests.find(b=>b.status==='pending');await s.api(driver,'/api/carpool',{method:'POST',body:{action:'approve',id:ride.id,bookingId:b.id}})}
 const detail=()=>s.rpc(driver,'detail',{id:ride.id}),plan=async()=> (await s.api(driver,`/api/route-preview?id=${ride.id}&confirmed=1`)).plan;
 let manifest=(await detail()).requests;const first=manifest[0];
 const progress=(id,b,status,extra={})=>s.dispatch(id,'/api/carpool',{method:'POST',body:{action:'passengerProgress',id:ride.id,bookingId:b.id,journeyStatus:status,expectedProgressVersion:b.progress_version,...extra}});
 assert.equal((await plan()).stops.length,8);assert.equal((await progress(driver,first,'picked_up')).status,400,'Cannot mark pickup before heading out');
 await s.api(driver,'/api/carpool',{method:'POST',body:{action:'status',id:ride.id,status:'enroute'}});
 assert.equal((await progress(travellers[0],first,'picked_up')).status,403);assert.equal((await progress(otherDriver,first,'picked_up')).status,403);assert.equal((await progress('anonymous',first,'picked_up')).status,401);
 assert.equal((await progress(driver,first,'dropped_off')).status,400,'Cannot skip pickup');assert.equal((await progress(driver,first,'picked_up',{expectedProgressVersion:undefined})).status,400);assert.equal((await progress(driver,first,'picked_up',{expectedProgressVersion:first.progress_version-1})).status,400);
 await s.api(driver,'/api/carpool',{method:'POST',body:{action:'location',id:ride.id,lat:24.85,lng:67.09,accuracy:10}});
 assert.equal((await plan()).nextStop.booking,first.id,'GPS passing a waiting pickup never marks it complete');
 let response=await progress(driver,first,'picked_up');assert.equal(response.status,200);let current=(await detail()).requests.find(b=>b.id===first.id);assert.equal(current.journey_status,'picked_up');assert.equal(current.progress_version,first.progress_version+1);assert.ok(current.picked_up_at>0);assert.equal((await detail()).ride.status,'started','First pickup starts the shared trip');
 const pickedTime=current.picked_up_at;assert.equal((await progress(driver,first,'picked_up')).status,200,'Safe retry after lost response');current=(await detail()).requests.find(b=>b.id===first.id);assert.equal(current.picked_up_at,pickedTime);assert.equal(current.progress_version,first.progress_version+1);
 assert.equal((await plan()).stops.length,7);assert.equal((await plan()).stops.some(stop=>stop.booking===first.id&&stop.kind==='pickup'),false);assert.notEqual((await plan()).nextStop.booking,first.id);
 assert.equal((await progress(driver,first,'dropped_off')).status,400,'Stale version cannot advance to drop-off');assert.equal((await s.dispatch(travellers[0],'/api/carpool',{method:'POST',body:{action:'cancelBooking',id:ride.id}})).status,400,'On-board passenger cannot silently cancel');
 assert.equal((await s.dispatch(driver,'/api/carpool',{method:'POST',body:{action:'status',id:ride.id,status:'ended'}})).status,400,'Cannot finish with outstanding passengers');
 for(const b of (await detail()).requests.filter(b=>b.journey_status==='waiting'))assert.equal((await progress(driver,b,'picked_up')).status,200);
 let p=await plan();assert.equal(p.stops.length,4);assert.equal(p.nextStop.kind,'dropoff');assert.ok(p.stops.every(stop=>stop.kind==='dropoff'));
 const share=await s.api(travellers[0],'/api/carpool',{method:'POST',body:{action:'share',id:ride.id}});assert.ok(share.token);
 await s.api(driver,'/api/carpool',{method:'POST',body:{action:'location',id:ride.id,lat:24.85,lng:67.07,accuracy:10}});
 manifest=(await detail()).requests;
 for(const [i,b] of manifest.entries()){assert.equal((await progress(driver,b,'dropped_off')).status,200);const updated=(await detail()).requests.find(x=>x.id===b.id);assert.equal(updated.journey_status,'dropped_off');assert.ok(updated.dropped_off_at>=updated.picked_up_at);assert.equal((await progress(driver,b,'picked_up')).status,400,'No reversal after completed drop-off');assert.equal((await plan()).stops.length,3-i)}
 p=await plan();assert.equal(p.nextStop,null);assert.equal(p.navigationWaypoints.length,0);assert.equal((await detail()).ride.occupied,4,'Completed journeys do not silently resell reserved seats');
 const personal=await s.rpc(travellers[0],'detail',{id:ride.id});assert.equal(personal.booking.journey_status,'dropped_off');assert.equal(personal.ride.lat,undefined,'Completed passenger loses live driver location');assert.equal(personal.requests.length,0);assert.equal((await s.rpc(travellers[0],'trips')).rides[0].booking.journey_status,'dropped_off');
 assert.equal((await s.db.query('select count(*)::int n from public.shares where owner=$1',[travellers[0]])).rows[0].n,0,'Drop-off revokes personal shared links');
 await s.api(driver,'/api/carpool',{method:'POST',body:{action:'status',id:ride.id,status:'ended'}});assert.equal((await progress(driver,manifest[0],'dropped_off')).status,400,'Terminal trip cannot change');
 console.log('Passenger progress passed: 4 independent pickup/drop-off lifecycles, driver-only authorization, stage/version guards, retry-safe timestamps, no skipped GPS stops, route advancement, finish guard, private passenger progress and drop-off tracking revocation.');
}finally{await s.close()}
