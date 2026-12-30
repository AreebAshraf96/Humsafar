// Isolated accounts + actual migrations/RPC/API handlers. Only external roads/auth
// are adapters; results, requests, fares, approval and capacity use real app code.
import {createTestDatabase} from './database.mjs';
import {loadTs} from './load-ts.mjs';
import model from '../../lib/route-ranking-model.json' with {type:'json'};
export async function createRideScenario(){
 const {db,rpc}=await createTestDatabase();
 const locations=await loadTs('lib/locations.ts'),matching=await loadTs('lib/route-matching.ts',locations),{ApiError}=await loadTs('lib/supabase-server.ts');
 const ids=Array.from({length:8},(_,i)=>`00000000-0000-4000-8000-${String(i+1).padStart(12,'0')}`),drivers=ids.slice(0,3),passengers=ids.slice(3),names=['Direct Driver','Nearby Driver','Further Driver','Passenger One','Passenger Two','Passenger Three','Passenger Four','Passenger Five'];
 const date=new Date(Date.now()+86400000).toISOString().slice(0,10);
 const point=(label,lng,lat=24.85)=>({id:'test:'+label,label,address:'Isolated test street',source:'pin',lat,lng});
 const origin=point('Driver start',67),destination=point('Driver end',67.1);
 for(let i=0;i<ids.length;i++){await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[ids[i],`route-test-${i}@example.test`]);await rpc(ids[i],'profile',{name:names[i],gender:'Not specified',phone:''});if(i<3)await db.query("insert into public.driver_verifications(user_id,vehicle_registration_number,status,licence_expiry_date) values($1,$2,'approved',current_date+365)",[ids[i],`TEST-${i}`])}
 let routingCalls=0;
 async function drivingRoute(points){routingCalls++;if(points.length>25)throw new Error('Too many road waypoints');const coordinates=[[points[0].lng,points[0].lat]],legs=[];for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],corner={lat:a.lat,lng:b.lng},distance=(locations.distanceKm(a,corner)+locations.distanceKm(corner,b))*1000;coordinates.push([b.lng,a.lat],[b.lng,b.lat]);legs.push({distance,duration:distance/10})}return {coordinates,distance:legs.reduce((n,l)=>n+l.distance,0),duration:legs.reduce((n,l)=>n+l.duration,0),legs,provider:'osrm',traffic:'none',calculatedAt:new Date().toISOString()}}
 async function walkingRoute(a,b){const distance=locations.distanceKm(a,b)*1000;return {coordinates:[[a.lng,a.lat],[b.lng,b.lat]],distance,duration:distance/1.2,provider:'osrm'}}
 async function supabaseRpc(request,_name,{p_action,p_input}){const id=request.headers.get('authorization')?.replace(/^Bearer /,'');if(!ids.includes(id))throw new ApiError('Sign in with a test account.',401);try{return await rpc(id,p_action,p_input)}catch(e){throw new ApiError(e.message,e.code==='42501'?403:e.code==='P0002'?404:400)}}
 const choices=await loadTs('lib/driver-route-choice.ts',{...locations,...matching,ApiError,drivingAlternatives:async p=>[await drivingRoute(p)]});
 const service=await loadTs('lib/match-service.ts',{...locations,...matching,...choices,ApiError,drivingRoute,walkingRoute,supabaseRpc});
 const grid=await loadTs('lib/route-grid.ts',{...locations,...matching}),ranker=await loadTs('lib/route-ranker.ts',{model});
 const search=await loadTs('app/api/route-matches/route.ts',{...locations,...matching,...grid,...ranker,...service,ApiError,supabaseRpc});
 const carpool=await loadTs('app/api/carpool/route.ts',{...locations,...service,ApiError,supabaseRpc,searchRouteMatches:search.GET,routeMatches:()=>true,waitUntil:()=>{},sendHumsafarNotification:async()=>false,readSharedTrip:()=>{throw new Error('Not part of this scenario')}});
 const preview=await loadTs('app/api/route-preview/route.ts',{...service,ApiError}),driverRoutes=await loadTs('app/api/driver-routes/route.ts',{...choices,ApiError,supabaseRpc});
 async function dispatch(id,path,{method='GET',body}={}){const request=new Request('http://localhost:5173'+path,{method,headers:{Authorization:'Bearer '+id,'Content-Type':'application/json',Origin:'http://localhost:5173'},...(body?{body:JSON.stringify(body)}:{})});if(path.startsWith('/api/route-matches'))return search.GET(request);if(path.startsWith('/api/route-preview'))return preview.GET(request);if(path.startsWith('/api/driver-routes'))return driverRoutes.POST(request);return carpool[method](request)}
 async function api(id,path,options){const response=await dispatch(id,path,options),body=await response.json();if(!response.ok)throw new Error(`${response.status}: ${body.error}`);return body}
 async function publish(driver,{seats=4,maxDetourKm=3,lat=24.85}={}){const input={originPoint:{...origin,lat},destinationPoint:{...destination,lat},date,time:'12:00',seats,maxDetourKm,car:names[ids.indexOf(driver)]+' test car',plate:'TEST-CAR',pickup:'Test public gate',dropoff:'Test public exit',days:[],fare:300};const {choices}=await api(driver,'/api/driver-routes',{method:'POST',body:input});await api(driver,'/api/carpool',{method:'POST',body:{action:'create',...input,routeChoiceId:choices[0].id}});return (await rpc(driver,'trips')).rides[0]}
 async function find(id,from,to,preferences={}){return api(id,'/api/route-matches?'+new URLSearchParams({date,fromPoint:JSON.stringify(from),toPoint:JSON.stringify(to),maxDetourKm:'3',maxWalkMetres:'500',corridorKm:'3',...preferences}))}
 return {db,rpc,ids,drivers,passengers,names,date,point,origin,destination,drivingRoute,walkingRoute,dispatch,api,publish,find,service,matching,get routingCalls(){return routingCalls},close:()=>db.close()};
}
