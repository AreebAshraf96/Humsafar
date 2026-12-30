import assert from 'node:assert/strict';
import {loadTs} from './testing/load-ts.mjs';
import {createRideScenario} from './testing/ride-scenario.mjs';
const locations=await loadTs('lib/locations.ts'),matching=await loadTs('lib/route-matching.ts',locations),{trackingContext}=await loadTs('lib/live-trip.ts',{...locations,...matching});
const point=(label,lng)=>({id:'test:'+label,label,address:'Public test road',source:'pin',lat:24.85,lng}),now=Date.now();
const waiting={id:'passenger',status:'started',sharing:1,lat:24.85,lng:67.015,accuracy:10,updated:now,origin_point:JSON.stringify(point('Pickup',67.02)),destination_point:JSON.stringify(point('Drop-off',67.08)),passengerJourney:'waiting'};
assert.equal(trackingContext(waiting,now).target.lng,67.02,'Waiting passengers must keep tracking their pickup after someone else boards');
assert.equal(trackingContext({...waiting,passengerJourney:'picked_up'},now).target.lng,67.08,'An on-board passenger tracks their own drop-off');
const s=await createRideScenario();
try{
 const driver=s.drivers[0],ride=await s.publish(driver,{maxDetourKm:0});
 for(let i=0;i<4;i++){await s.api(s.passengers[i],'/api/carpool',{method:'POST',body:{action:'request',id:ride.id,pickupPoint:point(`Pickup ${i+1}`,67.01+i*.01),dropoffPoint:point(`Drop-off ${i+1}`,67.07+i*.005)}});const booking=(await s.rpc(driver,'detail',{id:ride.id})).requests.find(b=>b.status==='pending');await s.api(driver,'/api/carpool',{method:'POST',body:{action:'approve',id:ride.id,bookingId:booking.id}})}
 await s.api(driver,'/api/carpool',{method:'POST',body:{action:'status',id:ride.id,status:'enroute'}});
 const plan=async()=>(await s.api(driver,`/api/route-preview?id=${ride.id}&confirmed=1`)).plan;
 const completed=new Set();let last=point('Driver start',67);
 for(let i=0;i<8;i++){
  const before=await plan(),next=before.nextStop;assert.ok(next);assert.equal(before.stops.length,8-i);assert.equal(next.kind,i<4?'pickup':'dropoff');
  // A pre-stop GPS fix can still be recent after the driver confirms arrival.
  await s.api(driver,'/api/carpool',{method:'POST',body:{action:'location',id:ride.id,lat:last.lat,lng:last.lng,accuracy:10}});
  const booking=(await s.rpc(driver,'detail',{id:ride.id})).requests.find(b=>b.id===next.booking);
  await s.api(driver,'/api/carpool',{method:'POST',body:{action:'passengerProgress',id:ride.id,bookingId:booking.id,journeyStatus:next.kind==='pickup'?'picked_up':'dropped_off',expectedProgressVersion:booking.progress_version}});
  completed.add(`${next.booking}:${next.kind}`);const after=await plan();assert.equal(after.stops.length,7-i);assert.ok(after.stops.every(stop=>!completed.has(`${stop.booking}:${stop.kind}`)));
  assert.ok(locations.distanceKm(after.from,next.point)<.001,'A GPS fix recorded before the completed stop must not rewind the route origin');
  const target=after.nextStop?.point||s.destination,context=trackingContext({...(await s.rpc(driver,'detail',{id:ride.id})).ride,origin_point:JSON.stringify(after.from),destination_point:JSON.stringify(target),route_plan:after.route,itineraryPoints:after.navigationWaypoints,navigationKey:String(after.version),navigationAfter:after.lastCompletedAt},Date.now());
  assert.equal(context.target.lng,target.lng);assert.ok(locations.distanceKm(context.from,next.point)<.001,'Client and server must agree on the post-stop origin');last=next.point;
 }
 assert.equal((await plan()).nextStop,null);await s.api(driver,'/api/carpool',{method:'POST',body:{action:'status',id:ride.id,status:'ended'}});
 console.log('Journey routing passed: four bookings, all eight progress transitions, each next target, no completed stops returning, pre-stop GPS isolation and per-passenger pickup/drop-off tracking.');
}finally{await s.close()}
