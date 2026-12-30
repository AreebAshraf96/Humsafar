import assert from 'node:assert/strict';
import {loadTs} from './testing/load-ts.mjs';
const {ApiError}=await loadTs('lib/supabase-server.ts');const locations=await loadTs('lib/locations.ts'),matching=await loadTs('lib/route-matching.ts',locations);let authenticated=false,lookups=0,rpcCalls=0,empty=false;
const base={ride:{origin:'A',destination:'C',driverName:'Sample',status:'started',sharing:1}};
const {readSharedTrip}=await loadTs('lib/shared-trip.ts',{...locations,...matching,ApiError,supabaseRpc:async()=>{rpcCalls++;if(!authenticated)throw new ApiError('Sign in',401);return base}});
const original={...process.env},originalFetch=globalThis.fetch;
try{
 process.env.SUPABASE_SERVICE_ROLE_KEY='private-server-test-key';delete process.env.SUPABASE_SECRET_KEY;delete process.env.HUMSAFAR_PREVIEW_RPC_URL;process.env.NEXT_PUBLIC_SUPABASE_URL='https://database.invalid';
 globalThis.fetch=async(url,init)=>{lookups++;const u=new URL(url);assert.equal(authenticated,true);assert.match(u.searchParams.get('token'),/^eq\.[a-f0-9]{64}$/);assert.ok(!url.includes('raw-private-token'));assert.equal(u.searchParams.get('rides.status'),'eq.started');assert.ok(u.searchParams.get('expires').startsWith('gt.'));assert.equal(init.headers.apikey,'private-server-test-key');assert.equal(init.cache,'no-store');return Response.json(empty?[]:[{rides:{id:'sample-trip',origin_point:'pickup',destination_point:'destination',date:'2030-01-01',time:'18:20',pickup:'Gate',dropoff:'Entrance',phone:'SHOULD NOT LEAK',passengers:['PRIVATE'],route_plan:{coordinates:[[67.03,24.8],[67.04,24.85]],distance:1000,duration:500,legs:[{distance:1000,duration:500}],provider:'osrm',traffic:'none',calculatedAt:'2030-01-01T00:00:00Z',private_note:'MUST NOT LEAK',anchors:[{id:'anchor',label:'Route waypoint',address:'Public road',source:'pin',lat:24.83,lng:67.035,phone:'MUST NOT LEAK'}]}}}])};
 const request=new Request('https://app.invalid/api/carpool');
 await assert.rejects(()=>readSharedTrip(request,'raw-private-token'),e=>e.status===401);assert.equal(lookups,0,'No privileged lookup before authorization');
 authenticated=true;let result=await readSharedTrip(request,'raw-private-token');assert.equal(result.ride.id,'sample-trip');assert.equal(result.ride.origin_point,'pickup');assert.equal(result.ride.phone,undefined);assert.equal(result.ride.passengers,undefined);assert.equal(result.ride.route_plan.private_note,undefined);assert.equal(result.ride.route_plan.anchors[0].phone,undefined);assert.equal(result.ride.route_plan.anchors[0].lat,24.83);
 empty=true;await assert.rejects(()=>readSharedTrip(request,'raw-private-token'),e=>e.status===404,'Concurrent expiry/revocation must hide the trip');
 globalThis.fetch=async()=>{throw new Error('offline')};await assert.rejects(()=>readSharedTrip(request,'raw-private-token'),e=>e.status===503);
 delete process.env.SUPABASE_SERVICE_ROLE_KEY;result=await readSharedTrip(request,'raw-private-token');assert.deepEqual(result,base,'Legacy position-only tracking still works without the server key');
 assert.equal(rpcCalls,5,'Every request rechecks the link and authenticated viewer');
 console.log('Shared tracking checks passed: authentication first, hashed-token lookup, expiry/status checks, route-only field whitelist, offline failure and legacy fallback.');
}finally{globalThis.fetch=originalFetch;for(const key of Object.keys(process.env))if(!(key in original))delete process.env[key];Object.assign(process.env,original)}
