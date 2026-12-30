import {ApiError,supabaseRpc} from './supabase-server';
import {parsePlace} from './locations';
import {isDrivingRoute} from './route-matching';
import {resilientFetch} from './resilient-fetch';
// The token must pass the existing authenticated RPC before any privileged lookup.
// Only route presentation fields are added; contact and passenger data stay private.
export async function readSharedTrip(request:Request,token:unknown){
 const result=await supabaseRpc(request,'humsafar_api',{p_action:'track',p_input:{token}});
 const key=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY,url=process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/,'');
 if(!key||!url||process.env.HUMSAFAR_PREVIEW_RPC_URL)return result;
 if(typeof token!=='string'||token.length>128||!result.ride||typeof result.ride!=='object')throw new ApiError('This tracking link is unavailable.',404);
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));const hash=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
 const query=new URLSearchParams({select:'ride,rides!inner(id,origin_point,destination_point,date,time,pickup,dropoff,status,route_plan)',token:'eq.'+hash,expires:'gt.'+Date.now(),'rides.status':'eq.started',limit:'1'});
 let response:Response;try{response=await resilientFetch('supabase-tracking',url+'/rest/v1/shares?'+query,{headers:{apikey:key,...(key.startsWith('sb_secret_')?{}:{Authorization:'Bearer '+key})},cache:'no-store',signal:AbortSignal.timeout(8000)})}catch{throw new ApiError('Tracking could not refresh. Try again shortly.',503)}
 if(!response.ok)throw new ApiError('Tracking could not refresh. Try again shortly.',503);
 const rows=await response.json() as {rides:{id:string;origin_point:string|null;destination_point:string|null;date:string;time:string;pickup:string;dropoff:string;route_plan?:import('./route-matching').DrivingRoute}}[];
 const route=rows[0]?.rides;if(!route)throw new ApiError('This shared trip link is unavailable or expired.',404);
 return {...result,ride:{...result.ride,id:route.id,origin_point:route.origin_point,destination_point:route.destination_point,date:route.date,time:route.time,pickup:route.pickup,dropoff:route.dropoff,...(route.route_plan&&isDrivingRoute(route.route_plan)?{route_plan:{coordinates:route.route_plan.coordinates,distance:route.route_plan.distance,duration:route.route_plan.duration,legs:route.route_plan.legs,provider:route.route_plan.provider,traffic:route.route_plan.traffic,calculatedAt:route.route_plan.calculatedAt,viaPoints:Array.isArray(route.route_plan.viaPoints)?route.route_plan.viaPoints.map(parsePlace).filter(Boolean):[],anchors:Array.isArray(route.route_plan.anchors)?route.route_plan.anchors.map(parsePlace).filter(Boolean):[]}}:{})}};
}
