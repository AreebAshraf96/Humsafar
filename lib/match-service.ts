import {ApiError,supabaseRpc} from './supabase-server';
import {distanceKm,validatePlace,type Place} from './locations';
import {drivingRoute,walkingRoute} from './driving-router';
import {readDriverPoints,selectedDriverChoice,sameRouteCorridor} from './driver-route-choice';
import {assessMatch,corridorMatch,departureMs,distancePriority,driverDetourKm,endpoints,isDrivingRoute,viaPoints,orderedVia,projections,routeAnchors,type MatchRide,type RouteMatch,type WalkingRoute} from './route-matching';
export type MatchingOptions={maxDetourKm?:number;maxDetourMinutes?:number;corridorMetres:number;earliest?:number;latest?:number;meetingMode?:'door'|'on_route'|'either';maxWalkMetres?:number};
function plannedPoints(ride:MatchRide){const via=viaPoints(ride),anchors=routeAnchors(ride);if(ride.stops?.trim()&&!via.length)throw new ApiError('This listing needs confirmed intermediate stops.',400);if(!anchors.length||!isDrivingRoute(ride.route_plan))return via;const route=ride.route_plan;return [...orderedVia(route,via),...anchors.map(point=>({point,offset:projections(point,route.coordinates).sort((a,b)=>a.distance-b.distance)[0].offset}))].sort((a,b)=>a.offset-b.offset).map(s=>s.point)}
async function baseline(ride:MatchRide){const pair=endpoints(ride);if(!pair)return null;const planned=plannedPoints(ride),departure=new Date(departureMs(ride)).toISOString(),base=await drivingRoute([pair[0],...planned,pair[1]],departure);if(ride.route_plan?.choiceId&&isDrivingRoute(ride.route_plan)&&!sameRouteCorridor(ride.route_plan,base))throw new ApiError('The driver’s chosen route needs to be checked again.',409);return {pair,planned,departure,base}}
async function quote(ride:MatchRide,context:NonNullable<Awaited<ReturnType<typeof baseline>>>,pickup:Place,dropoff:Place,options:MatchingOptions){
 const {pair,base,planned,departure}=context,projection=corridorMatch(base,pickup,dropoff,options.corridorMetres);if(!projection)return null;
 const stops=[...orderedVia(base,planned).map(s=>({...s,kind:'via'})),{point:pickup,offset:projection.pickupOffset,kind:'pickup'},{point:dropoff,offset:projection.dropoffOffset,kind:'dropoff'}].sort((a,b)=>a.offset-b.offset);
 const inserted=await drivingRoute([pair[0],...stops.map(s=>s.point),pair[1]],departure);
 if(ride.route_plan?.choiceId){const radius=200+Math.min(1000,driverDetourKm(ride)*500),stride=Math.max(1,Math.floor(base.coordinates.length/64));const kept=base.coordinates.filter((_,i)=>i%stride===0).every(([lng,lat])=>distanceKm({lng,lat},pickup)*1000<=radius||distanceKm({lng,lat},dropoff)*1000<=radius||projections({lng,lat},inserted.coordinates).some(p=>p.distance<=180));if(!kept)return null}
 return assessMatch(ride,base,inserted,pickup,dropoff,{...options,pickupLegs:stops.findIndex(s=>s.kind==='pickup')+1,dropoffLegs:stops.findIndex(s=>s.kind==='dropoff')+1});
}
function meeting(point:{lat:number;lng:number},requested:Place,kind:string):Place{return {id:`route-${kind}:${point.lat.toFixed(6)},${point.lng.toFixed(6)}`,label:`On-route ${kind} near ${requested.label}`.slice(0,160),address:'Suggested meeting pin on the driver’s route. Confirm you can reach it.',lat:point.lat,lng:point.lng,source:'pin'}}
async function access(from:Place,to:Place):Promise<WalkingRoute>{if(distanceKm(from,to)*1000<=3)return {coordinates:[[from.lng,from.lat],[to.lng,to.lat]],distance:0,duration:0,provider:process.env.MAPBOX_ROUTING_TOKEN?'mapbox':'osrm'};return walkingRoute(from,to)}
export async function matchRide(ride:MatchRide,pickup:Place,dropoff:Place,options:MatchingOptions):Promise<RouteMatch|null>{
 const saved=ride.route_plan;if(isDrivingRoute(saved)&&!corridorMatch(saved,pickup,dropoff,options.corridorMetres))return null;
 const context=await baseline(ride);if(!context)return null;const mode=options.meetingMode||'door',maxWalk=options.maxWalkMetres??500;let best=mode==='on_route'?null:await quote(ride,context,pickup,dropoff,options);
 if(mode==='door'||maxWalk<=0)return best;
 const projection=corridorMatch(context.base,pickup,dropoff,Math.min(options.corridorMetres,maxWalk));if(!projection)return best;
 const a=meeting(projection.pickupProjection,pickup,'pickup'),c=meeting(projection.dropoffProjection,dropoff,'drop-off');
 try{
  const pickupWalk=await access(pickup,a),dropoffWalk=await access(c,dropoff);if(pickupWalk.distance>maxWalk+1||dropoffWalk.distance>maxWalk+1)return best;
  const candidate=await quote(ride,context,a,c,options);if(!candidate)return best;
  if(Date.now()+pickupWalk.duration*1000+60000>Date.parse(candidate.pickupAt))return best;
  const onRoute:RouteMatch={...candidate,meetingMode:'on_route',requestedPickupPoint:pickup,requestedDropoffPoint:dropoff,pickupWalk,dropoffWalk,pickupAccessMetres:pickupWalk.distance,dropoffAccessMetres:dropoffWalk.distance,score:distancePriority(candidate.detourMetres,pickupWalk.distance,dropoffWalk.distance,candidate.pickupAlongRouteMetres)};
  if(!best||onRoute.score<best.score)best=onRoute;return best;
 }catch(error){if(best)return best;throw error}
}
export function matchSummary(match:RouteMatch){const {coordinates:_,pickupPoint:__,dropoffPoint:___,requestedPickupPoint:____,requestedDropoffPoint:_____,pickupWalk:______,dropoffWalk:_______,...summary}=match;void _;void __;void ___;void ____;void _____;void ______;void _______;return summary}
export async function prepareRouteCreate(input:Record<string,unknown>){
 const points=readDriverPoints(input),a=points[0],c=points[points.length-1],via=points.slice(1,-1);
 const max=input.maxDetourKm===undefined?3:Number(input.maxDetourKm);if(!Number.isFinite(max)||max<0||max>25)throw new ApiError('Choose an extra-driving allowance between 0 and 25 km.',400);
 const departure=departureMs({date:String(input.date),time:String(input.time)});if(!Number.isFinite(departure))throw new ApiError('Choose a valid departure date and time.',400);
 const selected=await selectedDriverChoice(input);const anchors=selected?.anchors||[];
 let intermediate=via;if(selected){intermediate=[...orderedVia(selected.route,via),...anchors.map(point=>({point,offset:projections(point,selected.route.coordinates).sort((a,b)=>a.distance-b.distance)[0].offset}))].sort((x,y)=>x.offset-y.offset).map(s=>s.point)}
 const plan=await drivingRoute([a,...intermediate,c],new Date(departure).toISOString());if(selected&&!sameRouteCorridor(selected.route,plan))throw new ApiError('This route changed. Preview your road routes again before publishing.',409);
 const stride=Math.max(1,Math.ceil((plan.coordinates.length-1)/510)),coordinates=plan.coordinates.filter((_,i)=>i%stride===0||i===plan.coordinates.length-1);
 // Keep the existing schema compatible. Distance policy lives in the route plan.
 return {...input,stops:via.map(p=>p.label).join('|'),maxDetourMinutes:60,routePlan:{...plan,coordinates,viaPoints:via,anchors,maxDetourKm:max,...(selected?{choiceId:selected.id}:{})}};
}
export async function prepareRouteRequest(request:Request,input:Record<string,unknown>){
 if(!input.pickupPoint&&!input.dropoffPoint)return {...input,matchEstimate:undefined};
 let pickup:Place,dropoff:Place;try{pickup=validatePlace(input.pickupPoint);dropoff=validatePlace(input.dropoffPoint)}catch{throw new ApiError('Confirm both passenger meeting points.',400)}
 const detail=await supabaseRpc(request,'humsafar_api',{p_action:'detail',p_input:{id:input.id}}),ride=detail.ride as MatchRide;
 if(!ride||detail.own||ride.status!=='scheduled')throw new ApiError('Choose another available ride.',400);
 let match=await matchRide(ride,pickup,dropoff,{maxDetourKm:25,corridorMetres:10000,meetingMode:'door'});if(!match)throw new ApiError('These meeting points no longer fit the route or extra-kilometre allowance. Search again.',400);
 if(input.meetingMode==='on_route'){
  if(input.meetingAccepted!==true)throw new ApiError('Confirm you can reach the on-route pickup and drop-off.',400);
  let original:Place,goal:Place;try{original=validatePlace(input.requestedPickupPoint);goal=validatePlace(input.requestedDropoffPoint)}catch{throw new ApiError('Confirm the original passenger journey.',400)}
  const maxWalk=Number(input.maxWalkMetres);if(!Number.isFinite(maxWalk)||maxWalk<0||maxWalk>2000)throw new ApiError('Choose a walking allowance up to 2 km per meeting point.',400);
  const pickupWalk=await access(original,pickup),dropoffWalk=await access(dropoff,goal);if(pickupWalk.distance>maxWalk+1||dropoffWalk.distance>maxWalk+1)throw new ApiError('These meeting points are farther away than your walking limit. Search again.',409);
  if(Date.now()+pickupWalk.duration*1000+60000>Date.parse(match.pickupAt))throw new ApiError('There is not enough estimated time to reach this pickup. Choose a later ride or a closer meeting point.',409);
  match={...match,meetingMode:'on_route',pickupAccessMetres:pickupWalk.distance,dropoffAccessMetres:dropoffWalk.distance,score:distancePriority(match.detourMetres,pickupWalk.distance,dropoffWalk.distance,match.pickupAlongRouteMetres)};
 }
 return {...input,pickupPoint:pickup,dropoffPoint:dropoff,expectedVersion:ride.version,matchEstimate:matchSummary(match)};
}
export async function approvalPlan(request:Request,id:string,bookingId:string){
 if(!bookingId)throw new ApiError('Choose a passenger request to preview.',400);
 return passengerPlan(request,id,bookingId);
}
/** Driver-only itinerary. Passenger meeting pins never enter public ride cards. */
export async function confirmedPassengerPlan(request:Request,id:string){
 return passengerPlan(request,id);
}
async function passengerPlan(request:Request,id:string,bookingId?:string){
 const detail=await supabaseRpc(request,'humsafar_api',{p_action:'detail',p_input:{id}});if(!detail.own)throw new ApiError('Only the driver can preview passenger stops.',403);
 const ride=detail.ride as MatchRide,requests=detail.requests as {id:string;name?:string;status:string;journey_status?:string;progress_version?:number;picked_up_at?:number|null;dropped_off_at?:number|null;pickup_point?:unknown;dropoff_point?:unknown}[];
 if(bookingId&&!requests?.some(b=>b.id===bookingId&&b.status==='pending'))throw new ApiError('This request has changed.',400);
 const context=await baseline(ride);if(!context)throw new ApiError('Confirm the driver’s route endpoints first.',400);const {base,pair,planned,departure}=context;
 const stops:{point:Place;offset:number;booking:string;kind:'pickup'|'dropoff'|'via'|'anchor'}[]=orderedVia(base,planned).map((p,i)=>({...p,booking:'driver-via-'+i,kind:p.point.id.startsWith('route-anchor-')?'anchor':'via'}));
 for(const booking of (requests||[]).filter(b=>b.status==='approved'||b.id===bookingId)){
  const pickup=booking.pickup_point?validatePlace(booking.pickup_point):pair[0],dropoff=booking.dropoff_point?validatePlace(booking.dropoff_point):pair[1],projection=corridorMatch(base,pickup,dropoff,10000);if(!projection)throw new ApiError('A passenger’s meeting points do not follow the selected route.',400);
  stops.push({point:pickup,offset:projection.pickupOffset,booking:booking.id,kind:'pickup'},{point:dropoff,offset:projection.dropoffOffset,booking:booking.id,kind:'dropoff'});
 }
 const order={dropoff:0,via:1,anchor:1,pickup:2};stops.sort((a,b)=>a.offset-b.offset||order[a.kind]-order[b.kind]||a.booking.localeCompare(b.booking));
 const inserted=await drivingRoute([pair[0],...stops.map(s=>s.point),pair[1]],departure),detourSeconds=Math.max(0,inserted.duration-base.duration),detourMetres=Math.max(0,inserted.distance-base.distance),allowed=detourMetres<=driverDetourKm(ride)*1000+1;
 const people=new Map((requests||[]).map(b=>[b.id,b]));
 const allStops=stops.map(s=>({...s,name:people.get(s.booking)?.name||'Passenger',progressVersion:people.get(s.booking)?.progress_version??0}));
 let cursor=-1,from=pair[0],lastTime=0;
 if(!bookingId)for(const b of requests||[]){if(b.status!=='approved')continue;for(const [kind,time] of [['pickup',b.picked_up_at],['dropoff',b.dropped_off_at]] as const){const stop=allStops.find(s=>s.booking===b.id&&s.kind===kind);if(stop&&typeof time==='number'&&time>=lastTime){lastTime=time;cursor=stop.offset;from=stop.point}}}
 const live=ride as MatchRide&{lat?:number;lng?:number;accuracy?:number;updated?:number;sharing?:number};
 const fresh=!bookingId&&['enroute','arrived','started'].includes(ride.status)&&live.sharing===1&&typeof live.updated==='number'&&live.updated>lastTime&&Date.now()-live.updated<=45000&&live.updated<=Date.now()+10000&&typeof live.accuracy==='number'&&live.accuracy<=200&&live.accuracy>=0&&typeof live.lat==='number'&&typeof live.lng==='number';
 if(fresh){try{from=validatePlace({...pair[0],id:'driver-current',label:'Last shared driver position',lat:live.lat,lng:live.lng});cursor=Math.max(cursor,projections(from,base.coordinates).sort((a,b)=>a.distance-b.distance)[0].offset)}catch{/* Keep the last confirmed stop when a location cannot be used. */}}
 const remaining=bookingId?allStops:allStops.filter(s=>{if(s.kind==='anchor'||s.kind==='via')return s.offset>cursor+1;const b=people.get(s.booking);return s.kind==='pickup'?(b?.journey_status||'waiting')==='waiting':b?.journey_status!=='dropped_off'});
 const active=['enroute','arrived','started'].includes(ride.status),routeDeparture=!bookingId&&active?new Date().toISOString():departure;
 const route=bookingId||(!lastTime&&!fresh)?inserted:await drivingRoute([from,...remaining.map(s=>s.point),pair[1]],routeDeparture);
 let at=!bookingId&&active?Date.now():departureMs(ride);
 const timed=remaining.map((s,i)=>{at+=route.legs[i].duration*1000;return {point:s.point,label:s.point.label,kind:s.kind,booking:s.booking,name:s.name,progressVersion:s.progressVersion,at:new Date(at).toISOString()}});
 const nextIndex=remaining.findIndex(s=>s.kind==='pickup'||s.kind==='dropoff'),nextStop=nextIndex>=0?timed[nextIndex]:null;
 return {version:ride.version,lastCompletedAt:lastTime,progressSupported:(requests||[]).filter(b=>b.status==='approved').every(b=>typeof b.progress_version==='number'),detourSeconds,detourMetres,maxDetourKm:driverDetourKm(ride),allowed,traffic:route.traffic,provider:route.provider,calculatedAt:route.calculatedAt,from,nextStop,navigationWaypoints:(nextIndex>=0?remaining.slice(0,nextIndex):remaining).map(s=>s.point),route,coordinates:route.coordinates,waypoints:remaining.map(s=>s.point),stops:timed.filter(s=>s.kind!=='anchor')};
}
