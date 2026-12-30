'use client';
import {useEffect,useState} from 'react';
import {apiFetch} from '@/lib/client-fetch';
import {validSession} from '@/lib/supabase-auth';
import type {Place} from '@/lib/locations';
import {isDrivingRoute,type DrivingRoute} from '@/lib/route-matching';
import type {TripDetail} from '@/lib/trip';
import {tripExtraKm} from '@/lib/trip';
export type ConfirmedItinerary={version:number;route:DrivingRoute;coordinates:[number,number][];waypoints:Place[];detourMetres:number;stops:{label:string;kind:string;booking:string;at:string;point:Place}[]};
export function useConfirmedItinerary(detail:TripDetail,sample=false){
 const {ride,own,requests}=detail,needed=own&&!sample&&requests.some(r=>r.status==='approved')&&!['ended','cancelled'].includes(ride.status);
 const key=needed?JSON.stringify([ride.id,ride.origin_point,ride.destination_point,ride.route_plan,requests.filter(r=>r.status==='approved').map(r=>[r.id,r.pickup_point,r.dropoff_point])]):'';
 const [result,setResult]=useState<{key:string;plan?:ConfirmedItinerary;error?:string}|null>(null),[retry,setRetry]=useState(0);
 useEffect(()=>{if(!key)return;const controller=new AbortController();async function load(){try{const session=await validSession();if(!session)throw new Error('Sign in again to load passenger stops.');const response=await apiFetch('/api/route-preview?'+new URLSearchParams({id:ride.id,confirmed:'1'}),{signal:controller.signal,headers:{Authorization:`Bearer ${session.access_token}`}},60000);const data=await response.json() as {plan?:ConfirmedItinerary;error?:string};if(!response.ok||!data.plan||!isDrivingRoute(data.plan.route)||!Array.isArray(data.plan.waypoints)||!Array.isArray(data.plan.stops))throw new Error(data.error||'Could not load the confirmed passenger route.');if(!controller.signal.aborted)setResult({key,plan:data.plan})}catch(e){if(!controller.signal.aborted)setResult({key,error:(e as Error).message})}}void load();return()=>controller.abort()},[key,ride.id,retry]);
 return {needed,plan:result?.key===key?result.plan:undefined,error:result?.key===key?result.error:undefined,retry:()=>setRetry(n=>n+1)};
}
export function ConfirmedStops({itinerary}:{itinerary:ReturnType<typeof useConfirmedItinerary>}){
 if(!itinerary.needed)return null;
 return <section className="route-match" aria-label="Confirmed passenger stops"><h2>Pickup & drop-off order</h2>{itinerary.plan?<><p>{tripExtraKm(itinerary.plan.detourMetres)} for all confirmed passengers. Directions include these stops.</p><ol>{itinerary.plan.stops.map((stop,i)=><li key={i}>{stop.kind==='pickup'?'Pick up':stop.kind==='dropoff'?'Drop off':'Driver stop'} · {stop.label} · ~{new Date(stop.at).toLocaleTimeString('en-PK',{hour:'numeric',minute:'2-digit',timeZone:'Asia/Karachi'})} PKT</li>)}</ol><p className="trip-small-note">Times are planned from departure. Check each passenger is aboard at their pickup; trip progress applies to the whole car.</p></>:itinerary.error?<><p role="alert">{itinerary.error}</p><button className="journey-secondary" onClick={itinerary.retry}>Retry passenger route</button></>:<p role="status">Loading the route through your confirmed passenger stops…</p>}</section>;
}
