import {parsePlace} from './locations';
export type TrackingTrip={id:string;origin_point?:string|null;destination_point?:string|null;lat?:number|null;lng?:number|null;sharing?:number;status:string;updated?:number|null;accuracy?:number};
export function trackingContext(ride:TrackingTrip|undefined,now:number){
 const origin=parsePlace(ride?.origin_point),destination=parsePlace(ride?.destination_point);
 const active=!!ride&&['enroute','arrived','started'].includes(ride.status);
 const hasPosition=active&&ride?.sharing===1&&typeof ride.lat==='number'&&typeof ride.lng==='number'&&Number.isFinite(ride.lat)&&Number.isFinite(ride.lng)&&Math.abs(ride.lat)<=90&&Math.abs(ride.lng)<=180;
 const position=hasPosition?{lat:ride.lat!,lng:ride.lng!}:null;
 const age=now>0&&typeof ride?.updated==='number'&&Number.isFinite(ride.updated)?Math.max(0,Math.floor((now-ride.updated)/1000)):null;
 const fresh=!!position&&active&&age!==null&&age<=45&&(ride?.updated??0)<=now+10000;
 const accurate=ride?.accuracy!==undefined&&Number.isFinite(ride.accuracy)&&ride.accuracy>=0&&ride.accuracy<=200;
 const live=fresh&&accurate;
 const pickup=ride?.status==='enroute'&&live;
 return {status:ride?.status,origin,destination,position,active,age,fresh,accurate,live,pickup,accuracy:ride?.accuracy,from:live?position:origin,target:pickup?origin:destination,identity:ride?`${ride.id}:${ride.status}:${pickup?'pickup':'destination'}:${live?'live':'planned'}`:''};
}
export function canShowArrival(context:ReturnType<typeof trackingContext>,calculated:number,now:number,hasError:boolean){return context.live&&!!calculated&&now>=calculated&&now-calculated<=60000&&!hasError}
