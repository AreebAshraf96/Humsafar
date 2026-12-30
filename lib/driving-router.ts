import {cacheGet,cacheSet} from '@/lib/server-cache';
import {resilientFetch} from '@/lib/resilient-fetch';
import {inKarachi} from './locations';
import {isDrivingRoute,isWalkingRoute,type DrivingRoute,type RoutingPoint,type WalkingRoute} from './route-matching';
import {reserveRoutingRequest} from './routing-quota';
const cache=new Map<string,{expires:number;value:DrivingRoute[]}>(),pending=new Map<string,Promise<DrivingRoute[]>>();
export class RoutingUnavailable extends Error{}
async function routes(points:RoutingPoint[],departure:string,alternatives:boolean):Promise<DrivingRoute[]>{
 if(points.length<2||points.length>25||points.some(p=>!inKarachi(p.lat,p.lng))||!Number.isFinite(Date.parse(departure)))throw new RoutingUnavailable('Invalid route endpoints or departure.');
 const key=JSON.stringify([process.env.MAPBOX_ROUTING_TOKEN?'mapbox':process.env.ROAD_ROUTING_URL||'osrm',alternatives,points.map(p=>[p.lat,p.lng]),departure.slice(0,16)]),saved=cache.get(key);
 if(saved&&saved.expires>Date.now())return saved.value;const shared=await cacheGet<DrivingRoute[]>('driving-options',key);if(Array.isArray(shared)&&shared.length&&shared.every(isDrivingRoute))return shared;if(pending.has(key))return pending.get(key)!;
 const task=calculate(points,departure,alternatives).then(async value=>{await cacheSet('driving-options',key,value,120);if(cache.size>=256)cache.delete(cache.keys().next().value!);cache.set(key,{value,expires:Date.now()+120000});return value}).finally(()=>pending.delete(key));pending.set(key,task);return task;
}
export async function drivingRoute(points:RoutingPoint[],departure:string){return (await routes(points,departure,false))[0]}
export async function drivingAlternatives(points:RoutingPoint[],departure:string){return routes(points,departure,true)}
type ResponseData={code:string;waypoints?:{distance:number}[];routes?:{geometry:{coordinates:[number,number][]};distance:number;duration:number;legs:{distance:number;duration:number}[]}[]};
async function calculate(points:RoutingPoint[],departure:string,alternatives:boolean):Promise<DrivingRoute[]>{
 try{await reserveRoutingRequest();const token=process.env.MAPBOX_ROUTING_TOKEN;
  const endpoint=token?'https://api.mapbox.com/directions/v5/mapbox/driving-traffic/':process.env.ROAD_ROUTING_URL||'https://routing.openstreetmap.de/routed-car/route/v1/driving/';
  const url=new URL(endpoint.replace(/\/$/,'')+'/'+points.map(p=>`${p.lng},${p.lat}`).join(';'));
  url.search=new URLSearchParams({overview:'full',geometries:'geojson',steps:'false',alternatives:String(alternatives),continue_straight:'true',radiuses:points.map(()=>'100').join(';'),...(token?{access_token:token,depart_at:new Date(Math.max(Date.now()+60000,Date.parse(departure))).toISOString().replace(/\.\d{3}Z$/,'Z')}: {})}).toString();
  const response=await resilientFetch(token?'mapbox-routing':'osrm-routing',url,{headers:{Accept:'application/json','User-Agent':'Humsafar/1.0 (https://github.com/AreebAshraf96/Humsafar)'},signal:AbortSignal.timeout(15000)});if(!response.ok)throw new Error('Unavailable');
  const data=await response.json() as ResponseData;if(data.code!=='Ok'||!data.routes?.length||data.waypoints?.some(p=>p.distance>100))throw new Error('No nearby road');
  const result:DrivingRoute[]=data.routes.slice(0,alternatives?3:1).map(r=>({coordinates:r.geometry.coordinates,distance:r.distance,duration:r.duration,legs:r.legs.map(l=>({distance:l.distance,duration:l.duration})),provider:token?'mapbox':'osrm',traffic:token?'provider':'none',calculatedAt:new Date().toISOString()}));
  if(result.some(r=>!isDrivingRoute(r)||r.legs.length!==points.length-1))throw new Error('Invalid route');return result;
 }catch{throw new RoutingUnavailable('Road routing is temporarily unavailable. Please try again.')}
}
const walks=new Map<string,{expires:number;route:WalkingRoute}>();
export async function walkingRoute(from:RoutingPoint,to:RoutingPoint):Promise<WalkingRoute>{
 if(!inKarachi(from.lat,from.lng)||!inKarachi(to.lat,to.lng))throw new RoutingUnavailable('Invalid walking endpoints.');
 const token=process.env.MAPBOX_ROUTING_TOKEN,key=JSON.stringify([!!token,from,to]),saved=walks.get(key);if(saved&&saved.expires>Date.now())return saved.route;
 const shared=await cacheGet<WalkingRoute>('walking-route',key);if(isWalkingRoute(shared))return shared;
 try{await reserveRoutingRequest();const endpoint=token?'https://api.mapbox.com/directions/v5/mapbox/walking/':process.env.WALK_ROUTING_URL||'https://routing.openstreetmap.de/routed-foot/route/v1/driving/';
  const url=new URL(endpoint.replace(/\/$/,'')+`/${from.lng},${from.lat};${to.lng},${to.lat}`);url.search=new URLSearchParams({overview:'full',geometries:'geojson',steps:'false',radiuses:'35;35',...(token?{access_token:token}:{})}).toString();
  const response=await resilientFetch(token?'mapbox-walking':'osrm-walking',url,{headers:{Accept:'application/json','User-Agent':'Humsafar/1.0 (https://github.com/AreebAshraf96/Humsafar)'},signal:AbortSignal.timeout(12000)});if(!response.ok)throw new Error('Unavailable');
  const data=await response.json() as ResponseData,r=data.routes?.[0];if(data.code!=='Ok'||!r||data.waypoints?.some(p=>p.distance>35)||!isDrivingRoute({...r,coordinates:r.geometry.coordinates,provider:'osrm',traffic:'none',calculatedAt:new Date().toISOString()}))throw new Error('No walking route');
  const route:WalkingRoute={coordinates:r.geometry.coordinates,distance:r.distance,duration:r.duration,provider:token?'mapbox':'osrm'};if(walks.size>=256)walks.delete(walks.keys().next().value!);walks.set(key,{expires:Date.now()+600000,route});await cacheSet('walking-route',key,route,600);return route;
 }catch{throw new RoutingUnavailable('We could not confirm a walking route to these meeting points.')}
}
