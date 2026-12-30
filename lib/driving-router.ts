import {cacheGet,cacheSet} from '@/lib/server-cache';
import {resilientFetch} from '@/lib/resilient-fetch';
import {inKarachi} from './locations';
import {isDrivingRoute,type DrivingRoute,type RoutingPoint} from './route-matching';
import {reserveRoutingRequest} from './routing-quota';
const cache=new Map<string,{expires:number;value:DrivingRoute}>(),pending=new Map<string,Promise<DrivingRoute>>();
export class RoutingUnavailable extends Error{}
export async function drivingRoute(points:RoutingPoint[],departure:string):Promise<DrivingRoute>{
 if(points.length<2||points.length>22||points.some(p=>!inKarachi(p.lat,p.lng))||!Number.isFinite(Date.parse(departure)))throw new RoutingUnavailable('Invalid route endpoints or departure.');
 const key=JSON.stringify([process.env.MAPBOX_ROUTING_TOKEN?'mapbox':process.env.ROAD_ROUTING_URL||'osrm',points.map(p=>[p.lat,p.lng]),departure.slice(0,16)]),saved=cache.get(key);
 if(saved&&saved.expires>Date.now())return saved.value;const shared=await cacheGet<DrivingRoute>('driving-route',key);if(shared&&isDrivingRoute(shared))return shared;if(pending.has(key))return pending.get(key)!;
 const task=calculate(points,departure).then(async value=>{await cacheSet('driving-route',key,value,120);if(cache.size>=256)cache.delete(cache.keys().next().value!);cache.set(key,{value,expires:Date.now()+2*60*1000});return value}).finally(()=>pending.delete(key));pending.set(key,task);return task;
}
async function calculate(points:RoutingPoint[],departure:string):Promise<DrivingRoute>{
 // Public FOSSGIS permits one request/second. Keep a bounded process-wide queue.
 try{
  await reserveRoutingRequest();
  const key=process.env.MAPBOX_ROUTING_TOKEN;let result:DrivingRoute;
  {
   const endpoint=key?'https://api.mapbox.com/directions/v5/mapbox/driving-traffic/':process.env.ROAD_ROUTING_URL||'https://routing.openstreetmap.de/routed-car/route/v1/driving/';
   const url=new URL(endpoint.replace(/\/$/,'')+'/'+points.map(p=>`${p.lng},${p.lat}`).join(';'));
   url.search=new URLSearchParams({overview:'full',geometries:'geojson',steps:'false',alternatives:'false',radiuses:points.map(()=>'100').join(';'),...(key?{access_token:key,depart_at:new Date(Math.max(Date.now()+60000,Date.parse(departure))).toISOString().replace(/\.\d{3}Z$/,'Z')}: {})}).toString();
   const response=await resilientFetch(key?'mapbox-routing':'osrm-routing',url,{headers:{Accept:'application/json','User-Agent':'Humsafar-Karachi-Pilot/1.0 (https://github.com/AreebAshraf96/Humsafar)'},signal:AbortSignal.timeout(15000)});if(!response.ok)throw new Error('Provider unavailable');
   const data=await response.json() as {code:string;waypoints?:{distance:number}[];routes?:{geometry:{coordinates:[number,number][]};distance:number;duration:number;legs:{distance:number;duration:number}[]}[]};const r=data.routes?.[0];
   if(data.code!=='Ok'||!r||r.legs.length!==points.length-1||data.waypoints?.some(p=>p.distance>100))throw new Error('No nearby road');
   result={coordinates:r.geometry.coordinates,distance:r.distance,duration:r.duration,legs:r.legs.map(l=>({distance:l.distance,duration:l.duration})),provider:key?'mapbox':'osrm',traffic:key?'provider':'none',calculatedAt:new Date().toISOString()};
  }
  if(!isDrivingRoute(result))throw new Error('Invalid route');return result;
 }catch{throw new RoutingUnavailable('Road routing is temporarily unavailable. Please try again.')}
}
