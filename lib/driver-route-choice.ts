import {drivingAlternatives} from './driving-router';
import {distanceKm,validatePlace,type Place} from './locations';
import {departureMs,projections,type DrivingRoute} from './route-matching';
import {cacheGet,cacheSet} from './server-cache';
import {ApiError} from './supabase-server';
export type RouteChoice={id:string;label:string;route:DrivingRoute;anchors:Place[]};
const saved=new Map<string,{expires:number;key:string;choice:RouteChoice}>();
function key(points:Place[]){return JSON.stringify(points.map(p=>[p.lat,p.lng]))}
export function readDriverPoints(input:Record<string,unknown>){let via:unknown;try{via=typeof input.viaPoints==='string'?JSON.parse(input.viaPoints):input.viaPoints||[]}catch{throw new ApiError('Confirm your planned stops.',400)}if(!Array.isArray(via)||via.length>4)throw new ApiError('Choose up to four planned stops.',400);try{return [validatePlace(input.originPoint),...via.map(validatePlace),validatePlace(input.destinationPoint)]}catch{throw new ApiError('Confirm your pickup, destination and planned stops.',400)}}
export function choiceAnchors(route:DrivingRoute,points:Place[]){let total=0;const offsets=[0];for(let i=1;i<route.coordinates.length;i++){total+=distanceKm({lng:route.coordinates[i-1][0],lat:route.coordinates[i-1][1]},{lng:route.coordinates[i][0],lat:route.coordinates[i][1]})*1000;offsets.push(total)}return [.25,.5,.75].flatMap((fraction,i)=>{const index=offsets.findIndex(v=>v>=total*fraction),p={id:'route-anchor-'+i,label:'Selected route waypoint '+(i+1),address:'Keeps your chosen route',lat:route.coordinates[index][1],lng:route.coordinates[index][0],source:'pin' as const};return points.some(v=>distanceKm(p,v)<.15)?[]:[p]})}
export async function driverChoices(input:Record<string,unknown>){const points=readDriverPoints(input);const parsed=departureMs({date:String(input.date||''),time:String(input.time||'')});const departure=new Date(Number.isFinite(parsed)?parsed:Date.now()+60000).toISOString();const choices:RouteChoice[]=[];
 for(const [index,route] of (await drivingAlternatives(points,departure)).entries()){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key(points)+JSON.stringify(route.coordinates)));const id=Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');const choice={id,label:index?'Alternative '+index:'Suggested route',route,anchors:choiceAnchors(route,points)};
  const value={key:key(points),choice,expires:Date.now()+900000};if(saved.size>=128)saved.delete(saved.keys().next().value!);saved.set(id,value);await cacheSet('driver-route-choice',id,value,900);choices.push(choice);
 }return choices;
}
export async function selectedDriverChoice(input:Record<string,unknown>){if(input.routeChoiceId===undefined||input.routeChoiceId==='')return null;if(typeof input.routeChoiceId!=='string'||!/^[a-f0-9]{64}$/.test(input.routeChoiceId))throw new ApiError('Choose one of the suggested road routes.',400);
 const id=input.routeChoiceId,points=readDriverPoints(input);const cached=saved.get(id)||await cacheGet<{key:string;choice:RouteChoice;expires:number}>('driver-route-choice',id);if(cached&&cached.expires>Date.now()&&cached.key===key(points))return cached.choice;
 const choices=await driverChoices(input),choice=choices.find(v=>v.id===id);if(!choice)throw new ApiError('This route changed. Preview the routes again and choose your path.',409);return choice;
}
/** Keep the selected corridor instead of silently reverting to the fastest alternative. */
export function sameRouteCorridor(selected:DrivingRoute,route:DrivingRoute,tolerance=180){const covered=(a:DrivingRoute,b:DrivingRoute)=>{const stride=Math.max(1,Math.floor(a.coordinates.length/64));return a.coordinates.filter((_,i)=>i%stride===0||i===a.coordinates.length-1).every(([lng,lat])=>projections({lng,lat},b.coordinates).some(p=>p.distance<=tolerance))};return covered(selected,route)&&covered(route,selected)}
