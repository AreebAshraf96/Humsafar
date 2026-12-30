import {distanceKm,parsePlace,type Place} from './locations';
export type RoutingPoint={lat:number;lng:number};
export type DrivingRoute={coordinates:[number,number][];distance:number;duration:number;legs:{distance:number;duration:number}[];provider:'osrm'|'mapbox';traffic:'none'|'provider';calculatedAt:string;viaPoints?:Place[];anchors?:Place[];maxDetourKm?:number;choiceId?:string};
export type MatchRide={id:string;driver:string;date:string;time:string;status:string;seats:number;occupied:number;stops?:string;origin_point?:string|null;destination_point?:string|null;max_detour_minutes?:number;route_plan?:DrivingRoute|null;version:number};
export type WalkingRoute={coordinates:[number,number][];distance:number;duration:number;provider:'osrm'|'mapbox'};
export type RouteMatch={matchingPolicy?:'distance-v2';meetingMode?:'door'|'on_route';requestedPickupPoint?:Place;requestedDropoffPoint?:Place;pickupWalk?:WalkingRoute;dropoffWalk?:WalkingRoute;pickupAccessMetres?:number;dropoffAccessMetres?:number;pickupAlongRouteMetres?:number;baselineMetres?:number;totalMetres?:number;pickupPoint?:Place;dropoffPoint?:Place;rankingScore?:number;detourSeconds:number;detourMetres:number;pickupAt:string;dropoffAt:string;pickupDistanceMetres:number;dropoffDistanceMetres:number;score:number;traffic:DrivingRoute['traffic'];provider:DrivingRoute['provider'];calculatedAt:string;coordinates:[number,number][];baselineSeconds:number;totalSeconds:number};
export function departureMs(ride:Pick<MatchRide,'date'|'time'>):number{return Date.parse(`${ride.date}T${ride.time.slice(0,5)}:00+05:00`)}

/** Project onto every segment, preserving route order and loop alternatives. */
export function projections(point:RoutingPoint,coordinates:[number,number][]){
 const out:{offset:number;distance:number;point:RoutingPoint}[]=[];let offset=0;
 const scale=Math.cos(point.lat*Math.PI/180),metres=111195;
 for(let i=1;i<coordinates.length;i++){
  const a=coordinates[i-1],b=coordinates[i];const ax=(a[0]-point.lng)*scale*metres,ay=(a[1]-point.lat)*metres,bx=(b[0]-point.lng)*scale*metres,by=(b[1]-point.lat)*metres;
  const dx=bx-ax,dy=by-ay,length=Math.hypot(dx,dy),t=length?Math.max(0,Math.min(1,-(ax*dx+ay*dy)/(length*length))):0;
  out.push({offset:offset+t*length,distance:Math.hypot(ax+t*dx,ay+t*dy),point:{lng:a[0]+(b[0]-a[0])*t,lat:a[1]+(b[1]-a[1])*t}});offset+=length;
 }
 return out;
}
export function corridorMatch(route:DrivingRoute,pickup:RoutingPoint,dropoff:RoutingPoint,maxMetres:number){
 const starts=projections(pickup,route.coordinates),ends=projections(dropoff,route.coordinates);
 let best:{pickupOffset:number;dropoffOffset:number;pickupDistance:number;dropoffDistance:number;pickupProjection:RoutingPoint;dropoffProjection:RoutingPoint}|null=null;
 // A running best pickup makes long route geometries linear rather than quadratic.
 const events=[...starts.filter(p=>p.distance<=maxMetres).map(p=>({...p,start:true})),...ends.filter(p=>p.distance<=maxMetres).map(p=>({...p,start:false}))].sort((a,b)=>a.offset-b.offset||Number(a.start)-Number(b.start));
 let start:typeof starts[number]|null=null;
 for(const event of events){if(event.start){if(!start||event.distance<start.distance)start=event}else if(start&&event.offset-start.offset>=50&&(!best||event.distance+start.distance<best.pickupDistance+best.dropoffDistance))best={pickupOffset:start.offset,dropoffOffset:event.offset,pickupDistance:start.distance,dropoffDistance:event.distance,pickupProjection:start.point,dropoffProjection:event.point}}
 return best;
}
export function isDrivingRoute(value:unknown):value is DrivingRoute {
 if(!value||typeof value!=='object')return false;const r=value as DrivingRoute;
 return Array.isArray(r.coordinates)&&r.coordinates.length>=2&&r.coordinates.length<=5000&&r.coordinates.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90)&&Number.isFinite(r.duration)&&r.duration>=0&&Number.isFinite(r.distance)&&r.distance>=0&&Array.isArray(r.legs)&&r.legs.length>0&&r.legs.length<=24&&r.legs.every(l=>Number.isFinite(l.distance)&&l.distance>=0&&Number.isFinite(l.duration)&&l.duration>=0)&&['osrm','mapbox'].includes(r.provider)&&['none','provider'].includes(r.traffic)&&Number.isFinite(Date.parse(r.calculatedAt));
}
export function endpoints(ride:MatchRide):[Place,Place]|null{const a=parsePlace(ride.origin_point),c=parsePlace(ride.destination_point);return a&&c?[a,c]:null}
export function viaPoints(ride:MatchRide):Place[]{const values=ride.route_plan?.viaPoints;if(!Array.isArray(values)||values.length>4)return [];return values.map(parsePlace).filter((p):p is Place=>p!==null)}
export function orderedVia(base:DrivingRoute,places:Place[]){let last=0;return places.map(point=>{const projection=projections(point,base.coordinates).filter(p=>p.offset>=last-1).sort((a,b)=>a.distance-b.distance||a.offset-b.offset)[0];if(!projection)throw new Error('Planned stop order unavailable');last=projection.offset;return {point,offset:projection.offset}})}
export function assessMatch(ride:MatchRide,base:DrivingRoute,inserted:DrivingRoute,pickup:Place,dropoff:Place,options:{earliest?:number;latest?:number;maxDetourKm?:number;maxDetourMinutes?:number;corridorMetres:number;pickupLegs?:number;dropoffLegs?:number}):RouteMatch|null{
 if(base.provider!==inserted.provider||base.traffic!==inserted.traffic||inserted.legs.length<3||distanceKm(pickup,dropoff)<0.05)return null;
 const projection=corridorMatch(base,pickup,dropoff,options.corridorMetres);if(!projection)return null;
 const detourSeconds=Math.max(0,inserted.duration-base.duration),detourMetres=Math.max(0,inserted.distance-base.distance),limit=Math.min(driverDetourKm(ride),options.maxDetourKm??3)*1000;
 if(detourMetres>limit+1)return null;
 const pickupTime=departureMs(ride)+inserted.legs.slice(0,options.pickupLegs??1).reduce((n,l)=>n+l.duration*1000,0),dropoffTime=departureMs(ride)+inserted.legs.slice(0,options.dropoffLegs??2).reduce((n,l)=>n+l.duration*1000,0);
 if(!Number.isFinite(pickupTime)||!Number.isFinite(dropoffTime)||(options.earliest!==undefined&&pickupTime<options.earliest)||(options.latest!==undefined&&pickupTime>options.latest))return null;
 const score=distancePriority(detourMetres,0,0,projection.pickupOffset);
 return {matchingPolicy:'distance-v2',meetingMode:'door',pickupAccessMetres:0,dropoffAccessMetres:0,pickupAlongRouteMetres:projection.pickupOffset,baselineMetres:base.distance,totalMetres:inserted.distance,pickupPoint:pickup,dropoffPoint:dropoff,detourSeconds,detourMetres:Math.max(0,inserted.distance-base.distance),pickupAt:new Date(pickupTime).toISOString(),dropoffAt:new Date(dropoffTime).toISOString(),pickupDistanceMetres:Math.round(projection.pickupDistance),dropoffDistanceMetres:Math.round(projection.dropoffDistance),score,traffic:inserted.traffic,provider:inserted.provider,calculatedAt:inserted.calculatedAt,coordinates:inserted.coordinates,baselineSeconds:base.duration,totalSeconds:inserted.duration};
}

/** Kilometres are the policy. The legacy minute column is not a matching limit. */
export function driverDetourKm(ride:Pick<MatchRide,'route_plan'>){const value=ride.route_plan?.maxDetourKm;return typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=25?value:3}
/** Lexicographic at one-metre precision: extra road, passenger access, pickup along route. */
export function distancePriority(detourMetres:number,pickupAccessMetres=0,dropoffAccessMetres=0,pickupAlongRouteMetres=0){return Math.round(Math.max(0,detourMetres))+Math.min(40000,Math.round(Math.max(0,pickupAccessMetres)+Math.max(0,dropoffAccessMetres)))/100000+Math.min(1000000,Math.round(Math.max(0,pickupAlongRouteMetres)))/1e12}
export function routeAnchors(ride:MatchRide){const values=ride.route_plan?.anchors;return Array.isArray(values)?values.slice(0,3).map(parsePlace).filter((p):p is Place=>!!p):[]}

export function isWalkingRoute(value:unknown):value is WalkingRoute{if(!value||typeof value!=='object')return false;const r=value as WalkingRoute;return Array.isArray(r.coordinates)&&r.coordinates.length>=2&&r.coordinates.length<=5000&&r.coordinates.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90)&&Number.isFinite(r.distance)&&r.distance>=0&&Number.isFinite(r.duration)&&r.duration>=0&&['osrm','mapbox'].includes(r.provider)}
