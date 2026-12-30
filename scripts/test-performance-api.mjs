import assert from 'node:assert/strict';
import {loadTs} from './testing/load-ts.mjs';
const {ApiError}=await loadTs('lib/supabase-server.ts'),locations=await loadTs('lib/locations.ts'),domain=await loadTs('lib/domain.ts');
const rides=Array.from({length:55},(_,i)=>({id:String(i),origin:'A',destination:'C',stops:''}));
const carpool=await loadTs('app/api/carpool/route.ts',{ApiError,...locations,...domain,supabaseRpc:async()=>({rides:structuredClone(rides)}),searchRouteMatches:async()=>Response.json({rides:[]}),waitUntil(){},sendHumsafarNotification:async()=>{},prepareRouteCreate:async v=>v,prepareRouteRequest:async(_r,v)=>v,approvalPlan:async()=>({allowed:true,version:1})});
for(const [offset,count,next] of [[0,20,20],[20,20,40],[40,15,null]]){const response=await carpool.GET(new Request('https://test.local/api/carpool?action=rides&limit=20&offset='+offset));const data=await response.json();assert.equal(data.rides.length,count);assert.equal(data.nextOffset,next)}
assert.equal((await carpool.GET(new Request('https://test.local/api/carpool?action=rides&limit=1000'))).status,400);
const {DriverVerificationError}=await loadTs('lib/driver-verification-server.ts');let signedCalls=0,admin=true;
const adminRoute=await loadTs('app/api/admin/driver-verifications/route.ts',{DriverVerificationError,verificationContext:async()=>({url:'https://storage.invalid'}),verificationFailure:e=>Response.json({error:e.message},{status:e.status||503}),readVerificationJson:async()=>({}),supabaseRequest:async(_ctx,path,init)=>{
 if(path.includes('is_driver_verification_admin'))return admin;
 if(path.includes('humsafar_admin_driver_verifications'))return Array.from({length:20},(_,i)=>({id:String(i),licence_storage_path:`${i}/licence.webp`,selfie_storage_path:`${i}/selfie.webp`}));
 if(path==='/storage/v1/object/sign/driver-verification'){signedCalls++;const body=JSON.parse(init.body);assert.equal(body.paths.length,40);return body.paths.map(path=>({path,signedURL:'/object/sign/driver-verification/'+path+'?token=test'}))}
 throw new Error('Unexpected request '+path);
}});
let response=await adminRoute.GET(new Request('https://test.local/api/admin/driver-verifications?limit=20'));let data=await response.json();assert.equal(response.status,200);assert.equal(data.applications.length,20);assert.equal(signedCalls,1,'One batch signs all 40 private document URLs');assert.equal(data.applications[0].licence_storage_path,undefined);assert.match(data.applications[0].licence_url,/storage.invalid/);
admin=false;assert.equal((await adminRoute.GET(new Request('https://test.local/api/admin/driver-verifications'))).status,403);assert.equal(signedCalls,1,'Unauthorized user never signs private documents');
const oldFetch=globalThis.fetch;let stored=null,notifications=0;
const chat=await loadTs('app/api/chat/route.ts',{ApiError,waitUntil:p=>void p,sendManyHumsafarNotifications:async()=>{notifications++}});
process.env.NEXT_PUBLIC_SUPABASE_URL='https://test.supabase.invalid';process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY='test';
globalThis.fetch=async(input,init)=>{const url=new URL(input);if(url.pathname==='/auth/v1/user')return Response.json({id:'user',email_confirmed_at:'2026-01-01'});if(url.pathname==='/rest/v1/rpc/humsafar_chat_notification_targets')return Response.json([]);if(url.pathname==='/rest/v1/ride_messages'){if(init.method==='POST'){const body=JSON.parse(init.body);if(stored)return Response.json([]);stored={...body,created_at:new Date().toISOString()};return Response.json([stored])}return Response.json(stored?[stored]:[])}throw new Error('Unexpected upstream')};
const message={rideId:'00000000-0000-4000-8000-000000000001',clientId:'00000000-0000-4000-8000-000000000002',body:'Test message'};
const request=body=>new Request('https://test.local/api/chat',{method:'POST',headers:{Origin:'https://test.local',Authorization:'Bearer test'},body:JSON.stringify(body)});
try{assert.equal((await chat.POST(request(message))).status,201);assert.equal((await chat.POST(request(message))).status,200,'Retry returns the existing message');assert.equal((await chat.POST(request({...message,body:'different'}))).status,409,'Reused ID cannot change the original message');assert.equal(stored.id,message.clientId);assert.equal(notifications,0)}finally{globalThis.fetch=oldFetch}
console.log('API performance checks passed: bounded ride pages, batch URL signing, administrator authorization and idempotent chat retry/conflict.');
