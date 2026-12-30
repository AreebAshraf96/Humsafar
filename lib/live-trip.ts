import {parsePlace} from './locations';
import {isDrivingRoute,projections,type DrivingRoute} from './route-matching';
export type TrackingTrip={passengerJourney?:'waiting'|'picked_up'|'dropped_off';navigationAfter?:number;navigationKey?:string;nextStopKind?:string;itineraryPoints?:{lat:number;lng:number}[];route_plan?:DrivingRoute|null;id:string;origin_point?:string|null;destination_point?:string|null;lat?:number|null;lng?:number|null;sharing?:number;status:string;updated?:number|null;accuracy?:number};
export function trackingContext(ride:TrackingTrip|undefined,now:number){
 const origin=parsePlace(ride?.origin_point),destination=parsePlace(ride?.destination_point);
 const active=!!ride&&['enroute','arrived','started'].includes(ride.status);
 const afterMilestone=!ride?.navigationAfter||(typeof ride.updated==='number'&&ride.updated>ride.navigationAfter);
 const hasPosition=active&&afterMilestone&&ride?.sharing===1&&typeof ride.lat==='number'&&typeof ride.lng==='number'&&Number.isFinite(ride.lat)&&Number.isFinite(ride.lng)&&Math.abs(ride.lat)<=90&&Math.abs(ride.lng)<=180;
 const position=hasPosition?{lat:ride.lat!,lng:ride.lng!}:null;
 const age=now>0&&typeof ride?.updated==='number'&&Number.isFinite(ride.updated)?Math.max(0,Math.floor((now-ride.updated)/1000)):null;
 const fresh=!!position&&active&&age!==null&&age<=45&&(ride?.updated??0)<=now+10000;
 const accurate=ride?.accuracy!==undefined&&Number.isFinite(ride.accuracy)&&ride.accuracy>=0&&ride.accuracy<=200;
 const live=fresh&&accurate;
 const pickup=live&&ride?.itineraryPoints===undefined&&(ride?.passengerJourney?ride.passengerJourney==='waiting':ride?.status==='enroute');
 const from=live?position:origin,target=pickup?origin:destination,plan=ride?.route_plan;let via:{lat:number;lng:number}[]=[];
 if(from&&target&&isDrivingRoute(plan)){const start=projections(from,plan.coordinates).sort((a,b)=>a.distance-b.distance)[0],end=projections(target,plan.coordinates).sort((a,b)=>a.distance-b.distance)[0];if(start&&end&&end.offset>start.offset)via=[...(Array.isArray(plan.viaPoints)?plan.viaPoints:[]),...(Array.isArray(plan.anchors)?plan.anchors:[])].map(parsePlace).filter(p=>!!p).map(point=>({point,offset:projections(point,plan.coordinates).sort((a,b)=>a.distance-b.distance)[0].offset})).filter(p=>p.offset>start.offset+25&&p.offset<end.offset-25).sort((a,b)=>a.offset-b.offset).slice(0,7).map(p=>({lat:p.point.lat,lng:p.point.lng}))}
 if(ride?.itineraryPoints!==undefined){via=ride.itineraryPoints.filter(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lng)).slice(0,23)}
 return {via,nextStopKind:ride?.nextStopKind,status:ride?.status,origin,destination,position,active,age,fresh,accurate,live,pickup,accuracy:ride?.accuracy,from,target,identity:ride?`${ride.id}:${ride.status}:${pickup?'pickup':'destination'}:${live?'live':'planned'}:${ride.navigationKey||''}:${ride.navigationAfter||0}:${ride.passengerJourney||''}:${JSON.stringify(ride.itineraryPoints||[])}:${destination?.lat}:${destination?.lng}`:''};
}
export function canShowArrival(context:ReturnType<typeof trackingContext>,calculated:number,now:number,hasError:boolean){return context.live&&!!calculated&&now>=calculated&&now-calculated<=60000&&!hasError}
