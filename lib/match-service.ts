import {ApiError,supabaseRpc} from './supabase-server';
import {validatePlace,type Place} from './locations';
import {drivingRoute} from './driving-router';
import {assessMatch,corridorMatch,departureMs,endpoints,isDrivingRoute,viaPoints,orderedVia,type MatchRide,type RouteMatch} from './route-matching';
export type MatchingOptions={maxDetourMinutes:number;corridorMetres:number;earliest?:number;latest?:number};
export async function matchRide(ride:MatchRide,pickup:Place,dropoff:Place,options:MatchingOptions):Promise<RouteMatch|null>{
 const points=endpoints(ride);if(!points)return null;
 const departure=new Date(departureMs(ride)).toISOString();
 // Persisted geometry is only a coarse index. Quotes use fresh provider costs.
 const saved=ride.route_plan;
 if(isDrivingRoute(saved)&&!corridorMatch(saved,pickup,dropoff,options.corridorMetres))return null;
 const via=viaPoints(ride);if(ride.stops?.trim()&&!via.length)throw new ApiError('This listing needs confirmed intermediate stops before route matching.',400);
 const base=await drivingRoute([points[0],...via,points[1]],departure);
 const projection=corridorMatch(base,pickup,dropoff,options.corridorMetres);if(!projection)return null;
 const stops=[...orderedVia(base,via).map(p=>({...p,kind:'via'})),{point:pickup,offset:projection.pickupOffset,kind:'pickup'},{point:dropoff,offset:projection.dropoffOffset,kind:'dropoff'}].sort((a,b)=>a.offset-b.offset);
 const inserted=await drivingRoute([points[0],...stops.map(s=>s.point),points[1]],departure);
 return assessMatch(ride,base,inserted,pickup,dropoff,{...options,pickupLegs:stops.findIndex(s=>s.kind==='pickup')+1,dropoffLegs:stops.findIndex(s=>s.kind==='dropoff')+1});
}
export function matchSummary(match:RouteMatch){const {coordinates:_,pickupPoint:__,dropoffPoint:___,...summary}=match;void _;void __;void ___;return summary}
export async function prepareRouteCreate(input:Record<string,unknown>){
 let a:Place,c:Place;try{a=validatePlace(input.originPoint);c=validatePlace(input.destinationPoint)}catch{throw new ApiError('Confirm both driver endpoints.',400)}
 const max=input.maxDetourMinutes===undefined?10:Number(input.maxDetourMinutes);
 if(!Number.isInteger(max)||max<0||max>60)throw new ApiError('Choose a detour allowance between 0 and 60 minutes.',400);
 const depart=departureMs({date:String(input.date),time:String(input.time)});if(!Number.isFinite(depart))throw new ApiError('Choose a valid departure date and time.',400);
 let via:Place[];try{const value=typeof input.viaPoints==='string'?JSON.parse(input.viaPoints):input.viaPoints||[];if(!Array.isArray(value)||value.length>4)throw new Error('Invalid stops');via=value.map(validatePlace)}catch{throw new ApiError('Confirm up to four intermediate driver stops.',400)}
 const plan=await drivingRoute([a,...via,c],new Date(depart).toISOString());
 // Geometry used for coarse indexing; full geometry is retained in router cache.
 const stride=Math.max(1,Math.ceil((plan.coordinates.length-1)/510));
 const coordinates=plan.coordinates.filter((_,i)=>i%stride===0||i===plan.coordinates.length-1);
 return {...input,stops:via.map(p=>p.label).join('|'),maxDetourMinutes:max,routePlan:{...plan,coordinates,viaPoints:via}};
}
export async function prepareRouteRequest(request:Request,input:Record<string,unknown>){
 // Old endpoint-to-endpoint bookings remain compatible. Route requests must
 // always carry both stops and be recalculated from the current ride version.
 if(!input.pickupPoint&&!input.dropoffPoint)return {...input,matchEstimate:undefined};
 let pickup:Place,dropoff:Place;try{pickup=validatePlace(input.pickupPoint);dropoff=validatePlace(input.dropoffPoint)}catch{throw new ApiError('Confirm both passenger meeting points.',400)}
 const detail=await supabaseRpc(request,'humsafar_api',{p_action:'detail',p_input:{id:input.id}});
 const ride=detail.ride as MatchRide;if(!ride||detail.own||ride.status!=='scheduled')throw new ApiError('Choose another available ride.',400);
 const match=await matchRide(ride,pickup,dropoff,{maxDetourMinutes:60,corridorMetres:10000});
 if(!match)throw new ApiError('These stops no longer fit the driver’s route or detour allowance. Search again.',400);
 return {...input,pickupPoint:pickup,dropoffPoint:dropoff,expectedVersion:ride.version,matchEstimate:matchSummary(match)};
}
export async function approvalPlan(request:Request,id:string,bookingId:string){
 const detail=await supabaseRpc(request,'humsafar_api',{p_action:'detail',p_input:{id}});
 if(!detail.own)throw new ApiError('Only the driver can preview passenger stops.',403);
 const ride=detail.ride as MatchRide,requests=detail.requests as {id:string;status:string;pickup_point?:unknown;dropoff_point?:unknown}[];
 const chosen=requests?.find(b=>b.id===bookingId&&b.status==='pending');if(!chosen)throw new ApiError('This request has changed.',400);
 const endpointsPair=endpoints(ride);if(!endpointsPair)throw new ApiError('Confirm the driver’s route endpoints first.',400);
 const via=viaPoints(ride);if(ride.stops?.trim()&&!via.length)throw new ApiError('This listing needs confirmed intermediate stops for a reliable preview.',400);
 const departure=new Date(departureMs(ride)).toISOString(),base=await drivingRoute([endpointsPair[0],...via,endpointsPair[1]],departure);
 const stops:{point:Place;offset:number;booking:string;kind:'pickup'|'dropoff'|'via'}[]=orderedVia(base,via).map((p,i)=>({...p,booking:'driver-via-'+i,kind:'via'}));
 for(const booking of requests.filter(b=>b.status==='approved'||b.id===bookingId)){
  // Legacy whole-trip passengers travel from the driver's origin to destination.
  const pickup=booking.pickup_point?validatePlace(booking.pickup_point):endpointsPair[0],dropoff=booking.dropoff_point?validatePlace(booking.dropoff_point):endpointsPair[1];
  const projection=corridorMatch(base,pickup,dropoff,10000);if(!projection)throw new ApiError('A passenger’s stops do not follow the driver’s route. Review their meeting points.',400);
  stops.push({point:pickup,offset:projection.pickupOffset,booking:booking.id,kind:'pickup'},{point:dropoff,offset:projection.dropoffOffset,booking:booking.id,kind:'dropoff'});
 }
 const order={dropoff:0,via:1,pickup:2};
 stops.sort((a,b)=>a.offset-b.offset||order[a.kind]-order[b.kind]||a.booking.localeCompare(b.booking));
 const inserted=await drivingRoute([endpointsPair[0],...stops.map(s=>s.point),endpointsPair[1]],departure);
 const detourSeconds=Math.max(0,inserted.duration-base.duration),allowed=detourSeconds<=(ride.max_detour_minutes??10)*60+1;
 let at=departureMs(ride);
 return {version:ride.version,detourSeconds,allowed,traffic:inserted.traffic,provider:inserted.provider,calculatedAt:inserted.calculatedAt,coordinates:inserted.coordinates,stops:stops.map((s,i)=>{at+=inserted.legs[i].duration*1000;return {label:s.point.label,kind:s.kind,booking:s.booking,at:new Date(at).toISOString()}})};
}
