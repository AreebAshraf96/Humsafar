import type {Place} from './locations';
import type {RouteMatch,DrivingRoute} from './route-matching';
export type Person={name:string;gender:string};
export type PassengerJourney='waiting'|'picked_up'|'dropped_off';
export const passengerJourneyLabels:Record<PassengerJourney,string>={waiting:'Waiting for pickup',picked_up:'Picked up',dropped_off:'Dropped off'};
export type Booking={journey_status?:PassengerJourney;progress_version?:number;picked_up_at?:number|null;dropped_off_at?:number|null;pickup_point?:Place|null;dropoff_point?:Place|null;offered_fare?:number|null;match_estimate?:RouteMatch|null;id:string;status:string;message:string;reply:string};
export type Ride={route_plan?:DrivingRoute|null;match?:RouteMatch;max_detour_minutes?:number;id:string;origin_point?:string|null;destination_point?:string|null;driver:string;origin:string;destination:string;stops:string;date:string;time:string;seats:number;car:string;fare:number|null;notes:string;pickup:string;dropoff:string;status:string;version:number;driverName:string;driverGender:string;occupied:number;passengers?:Person[];booking?:Booking|null;plate?:string;phone?:string;lat?:number|null;lng?:number|null;accuracy?:number;updated?:number|null;sharing?:number};
export type TripDetail={ride:Ride;own:boolean;booking:Booking|null;passengers:Person[];requests:(Person&Booking&{phone:string})[]};
export const tripLabels:Record<string,string>={scheduled:'Scheduled',enroute:'On the way to pickup',arrived:'At pickup',started:'Trip in progress',ended:'Completed',cancelled:'Cancelled',pending:'Waiting for driver',approved:'Seat confirmed',declined:'Request declined'};
export const tripSteps=[{status:'scheduled',label:'Scheduled'},{status:'enroute',label:'On the way'},{status:'arrived',label:'At pickup'},{status:'started',label:'In progress'},{status:'ended',label:'Complete'}];
export const nextTripAction:Record<string,{status:string;label:string}>={scheduled:{status:'enroute',label:'Head to pickup'},enroute:{status:'arrived',label:'I’m at pickup'},arrived:{status:'started',label:'Start trip'},started:{status:'ended',label:'Finish trip'}};
export const tripFare=(fare:number|null)=>fare===null?'Agree a fare':`Rs ${fare.toLocaleString('en-PK')}`;
export const tripInitials=(name:string)=>name.split(' ').filter(Boolean).slice(0,2).map(n=>n[0]).join('').toUpperCase();
export const tripDate=(date:string)=>new Date(date+'T12:00:00+05:00').toLocaleDateString('en-PK',{day:'numeric',month:'short'});

export const tripExtraKm=(metres:unknown)=>typeof metres!=='number'||!Number.isFinite(metres)?'Distance not checked':metres<1?'No extra driving':metres<10?'<0.01 km extra':(metres/1000).toFixed(2)+' km extra';
