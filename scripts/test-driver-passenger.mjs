import assert from 'node:assert/strict';
import {createRideScenario} from './testing/ride-scenario.mjs';
const s=await createRideScenario();
try{
 const [driver,near,far]=s.drivers,[p1,p2,p3,p4,p5]=s.passengers;
 const direct=await s.publish(driver,{maxDetourKm:0}),nearby=await s.publish(near,{lat:24.856}),further=await s.publish(far,{lat:24.86});
 const b=s.point('Passenger pickup',67.02),d=s.point('Passenger dropoff',67.08);
 let found=await s.find(p1,b,d,{maxWalkMetres:'0'});assert.equal(found.rides.length,3);assert.deepEqual(found.rides.map(r=>r.id),[direct.id,nearby.id,further.id]);assert.ok(found.rides[0].match.detourMetres<1);assert.ok(found.rides[1].match.detourMetres<found.rides[2].match.detourMetres);
 assert.equal((await s.find(p1,d,b)).rides.length,0,'Reverse journeys cannot match the forward route');
 const off=s.point('Passenger side street',67.02,24.851);found=await s.find(p1,off,d);const match=found.rides.find(r=>r.id===direct.id)?.match;assert.ok(match);assert.equal(found.rides[0].id,direct.id);assert.equal(match.meetingMode,'on_route');assert.ok(match.pickupAccessMetres>100&&match.pickupAccessMetres<150);assert.ok(match.detourMetres<1);assert.equal((await s.find(p1,off,d,{maxWalkMetres:'0'})).rides.some(r=>r.id===direct.id),false);
 const request={action:'request',id:direct.id,pickupPoint:match.pickupPoint,dropoffPoint:match.dropoffPoint,meetingMode:'on_route',requestedPickupPoint:off,requestedDropoffPoint:d,maxWalkMetres:500,offeredFare:275};
 assert.equal((await s.dispatch(p1,'/api/carpool',{method:'POST',body:request})).status,400,'Consent is mandatory');
 await s.api(p1,'/api/carpool',{method:'POST',body:{...request,meetingAccepted:true}});
 let detail=await s.rpc(driver,'detail',{id:direct.id});assert.equal(detail.requests[0].pickup_point.id,match.pickupPoint.id);assert.equal(detail.requests[0].offered_fare,275);assert.equal(detail.requests[0].match_estimate.pickupWalk,undefined);
 const preview=await s.api(driver,`/api/route-preview?id=${direct.id}&bookingId=${detail.requests[0].id}`);assert.equal(preview.plan.allowed,true);assert.equal(preview.plan.stops.length,2);
 await s.api(driver,'/api/carpool',{method:'POST',body:{action:'approve',id:direct.id,bookingId:detail.requests[0].id}});
 for(const [i,passenger] of [p2,p3,p4].entries()){const pickup=s.point(`Pickup ${i+2}`,67.025+i*.01),dropoff=s.point(`Dropoff ${i+2}`,67.085+i*.003);const results=await s.find(passenger,pickup,dropoff);assert.equal(results.rides[0].id,direct.id);await s.api(passenger,'/api/carpool',{method:'POST',body:{action:'request',id:direct.id,pickupPoint:pickup,dropoffPoint:dropoff,offeredFare:300+i*25}});detail=await s.rpc(driver,'detail',{id:direct.id});const pending=detail.requests.find(r=>r.status==='pending');const plan=await s.api(driver,`/api/route-preview?id=${direct.id}&bookingId=${pending.id}`);assert.equal(plan.plan.stops.length,(i+2)*2);assert.equal(plan.plan.allowed,true);await s.api(driver,'/api/carpool',{method:'POST',body:{action:'approve',id:direct.id,bookingId:pending.id}})}
 detail=await s.rpc(driver,'detail',{id:direct.id});assert.equal(detail.ride.occupied,4);assert.equal(detail.requests.filter(r=>r.status==='approved').length,4);
 const itinerary=(await s.api(driver,`/api/route-preview?id=${direct.id}&confirmed=1`)).plan;assert.equal(itinerary.stops.length,8);assert.ok(itinerary.detourMetres<1);assert.equal(itinerary.stops.filter(r=>r.kind==='pickup').length,4);for(const passenger of detail.requests){const pickup=itinerary.stops.findIndex(r=>r.booking===passenger.id&&r.kind==='pickup'),dropoff=itinerary.stops.findIndex(r=>r.booking===passenger.id&&r.kind==='dropoff');assert.ok(pickup<dropoff)}
 assert.equal((await s.dispatch(p1,`/api/route-preview?id=${direct.id}&confirmed=1`)).status,403,'Other passenger pins are driver-only');
 assert.equal((await s.find(p5,b,d)).rides.some(r=>r.id===direct.id),false,'Full car disappears from search');assert.equal((await s.dispatch(p5,'/api/carpool',{method:'POST',body:{action:'request',id:direct.id,pickupPoint:b,dropoffPoint:d}})).status,400);
 assert.equal((await s.dispatch(driver,'/api/carpool',{method:'POST',body:{action:'seats',id:direct.id,seats:3}})).status,400,'Capacity cannot shrink below confirmed passengers');
 await s.api(p2,'/api/carpool',{method:'POST',body:{action:'cancelBooking',id:direct.id}});assert.equal((await s.api(driver,`/api/route-preview?id=${direct.id}&confirmed=1`)).plan.stops.length,6);assert.equal((await s.find(p5,b,d)).rides[0].id,direct.id);
 for(const passenger of [p1,p3,p4]){const personal=await s.rpc(passenger,'detail',{id:direct.id});assert.equal(personal.booking.status,'approved');assert.equal(personal.requests.length,0);assert.ok(personal.booking.pickup_point);assert.ok(personal.booking.dropoff_point)}
 console.log('Driver/passenger integration passed: actual PostgreSQL accounts + API ranking, zero-km on-route consent, 4 confirmed passengers / 8 ordered stops, private pins, fares, capacity rejection and cancellation. External roads/auth are isolated test adapters.');
}finally{await s.close()}
