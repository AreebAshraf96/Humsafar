'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {ArrowRight,ArrowUp,CornerUpLeft,CornerUpRight,MapPin,Navigation,RefreshCw,RotateCw,Route} from 'lucide-react';
import {apiFetch} from '@/lib/client-fetch';
import {validSession} from '@/lib/supabase-auth';
import {trackingContext,canShowArrival,type TrackingTrip} from '@/lib/live-trip';
import type {RoadRoute} from '@/lib/road-route';
import RideMap from './ride-map';
export function useTripDirections(ride?:TrackingTrip,sample?:RoadRoute){
 const [now,setNow]=useState(0),[result,setResult]=useState<{identity:string;route:RoadRoute;calculated:number}|null>(null),[busy,setBusy]=useState(false),[failure,setFailure]=useState<{identity:string;text:string}|null>(null);
 const ctx=trackingContext(ride,now),latest=useRef(ctx),abort=useRef<AbortController|null>(null),running=useRef(false),sampleRef=useRef(sample);
 useEffect(()=>{latest.current=ctx;sampleRef.current=sample},[ctx,sample]);
 useEffect(()=>{const tick=()=>setNow(Date.now());const initial=setTimeout(tick,0),timer=setInterval(tick,5000);window.addEventListener('focus',tick);document.addEventListener('visibilitychange',tick);return()=>{clearTimeout(initial);clearInterval(timer);window.removeEventListener('focus',tick);document.removeEventListener('visibilitychange',tick)}},[]);
 const refresh=useCallback(async()=>{
  const c=latest.current;if(!c.from||!c.target||!c.identity||running.current||sampleRef.current)return;
  running.current=true;setBusy(true);const controller=new AbortController();abort.current=controller;
  try{const session=await validSession();if(controller.signal.aborted)return;if(!session)throw new Error('Sign in again to load directions.');
   const query=new URLSearchParams({fromLat:String(c.from.lat),fromLng:String(c.from.lng),toLat:String(c.target.lat),toLng:String(c.target.lng),...(c.via.length?{via:JSON.stringify(c.via)}:{})});
   const response=await apiFetch('/api/road-route?'+query,{signal:controller.signal,headers:{Authorization:`Bearer ${session.access_token}`}});
   const data=await response.json() as {route:RoadRoute;error?:string};if(!response.ok)throw new Error(data.error||'Directions could not update.');
   if(!controller.signal.aborted&&latest.current.identity===c.identity){setResult({identity:c.identity,route:data.route,calculated:Date.now()});setFailure(null)}
  }catch(e){if(!controller.signal.aborted&&latest.current.identity===c.identity)setFailure({identity:c.identity,text:(e as Error).message})}
  finally{if(abort.current===controller){running.current=false;setBusy(false)}}
 },[]);
 const routeKey=ctx.identity+':'+(ctx.pickup?'pickup':'destination');
 useEffect(()=>{const initial=setTimeout(()=>{setBusy(false);void refresh()},200);const timer=setInterval(()=>{if(latest.current.active&&latest.current.live)void refresh()},30000);return()=>{clearTimeout(initial);clearInterval(timer);abort.current?.abort();abort.current=null;running.current=false}},[routeKey,refresh]);
 const current=result?.identity===ctx.identity?result:null,error=failure?.identity===ctx.identity?failure.text:'';
 return {ctx,route:sample||current?.route,calculated:sample?0:current?.calculated||0,now,busy,error,refresh,arrival:!sample&&canShowArrival(ctx,current?.calculated||0,now,!!error)};
}
export type TripDirections=ReturnType<typeof useTripDirections>;
export function RouteGuidance({directions,sample=false,departure}:{directions:TripDirections;sample?:boolean;departure?:string}){
 const {ctx,route,busy,error,calculated,arrival}=directions;
 const planned=departure&&route&&(sample||ctx.status==='scheduled')?Date.parse(departure)+route.duration*1000:NaN;
 const arrivalTime=arrival?calculated+(route?.duration||0)*1000:planned;
 const turnIndex=route?.steps.findIndex(s=>!/^Start\b|^Arrive\b/i.test(s.instruction))??-1;
 const turn=route?.steps[turnIndex>=0?turnIndex:0];
 const untilTurn=turnIndex>=0?route?.steps.slice(0,turnIndex).reduce((sum,s)=>sum+s.distance,0):0;
 const TurnIcon=turn&&/roundabout|rotary/i.test(turn.instruction)?RotateCw:turn&&/left/i.test(turn.instruction)?CornerUpLeft:turn&&/right/i.test(turn.instruction)?CornerUpRight:ArrowUp;
 const arrivalLabel=sample&&Number.isFinite(planned)?'Sample arrival':arrival?ctx.status==='arrived'?'If leaving now':'Estimated arrival':Number.isFinite(planned)?'Planned arrival':'Arrival not available';
 return <section className="trip-guidance" aria-label="Route guidance"><div className="trip-section-heading"><h2><Route size={17}/>{sample?'Planned road route':ctx.nextStopKind==='pickup'?'Road to next pickup':ctx.nextStopKind==='dropoff'?'Road to next drop-off':ctx.pickup?'Road to pickup':'Your road route'}</h2>{!sample&&<button aria-label="Refresh directions" disabled={busy||!ctx.from||!ctx.target} onClick={()=>void directions.refresh()}><RefreshCw size={16} className={busy?'spin':''}/></button>}</div>
 {route&&route.coordinates.length>1?<><div className="trip-route-numbers"><div><strong>{Math.max(1,Math.ceil(route.duration/60))}<small>min</small></strong><span>{ctx.live&&!sample?arrival?'Estimated drive':'Last road estimate':'Planned drive'}</span></div><div><strong>{(route.distance/1000).toFixed(1)}<small>km</small></strong><span>Road distance</span></div><div><strong className="trip-arrival">{Number.isFinite(arrivalTime)?new Date(arrivalTime).toLocaleTimeString('en-PK',{hour:'numeric',minute:'2-digit',timeZone:'Asia/Karachi'}):'—'}</strong><span>{arrivalLabel}</span></div></div>
 <p className="trip-small-note">{sample?'Sample road route and planned arrival · no live GPS':arrival?'Direct road estimate · other stops may add time · no live traffic data':Number.isFinite(planned)?'Planned arrival from the scheduled departure · no live traffic data':'A fresh, accurate shared location is needed for an arrival estimate.'}</p>
 {turn&&<><div className="trip-turn"><span><TurnIcon size={24}/></span><p><small>{ctx.live&&!sample?'Next turn · latest road estimate':'First turn on the planned route'}</small><strong>{turn.instruction}</strong><span>~{Math.round(untilTurn||0)} m from {ctx.live&&!sample?'the last routed position':'route start'}</span></p></div><details className="trip-turns"><summary>View all turns <span>{route.steps.length}<ArrowRight size={14}/></span></summary><ol>{route.steps.map((s,i)=><li key={i}><span>{i+1}</span><p>{s.instruction}<small>{s.distance>=1000?(s.distance/1000).toFixed(1)+' km':Math.round(s.distance)+' m'}</small></p></li>)}</ol></details></>}
 <p className="trip-provider-note">Routing: OSRM · © OpenStreetMap contributors{calculated?' · Updated '+new Date(calculated).toLocaleTimeString('en-PK',{hour:'numeric',minute:'2-digit',timeZone:'Asia/Karachi'}):''}. Suggested roads, not a recording of the trip.</p></>:<div className="trip-route-empty"><MapPin size={22}/><p>{busy?'Finding the road route…':ctx.from&&ctx.target?sample?'Road preview is available for the preset sample journey.':'Road directions aren’t available yet. Try refreshing.':'This ride needs confirmed pickup and destination pins for directions.'}</p></div>}
 {error&&<p role="alert" className="journey-error">{error}</p>}
 </section>;
}
export function LocationPulse({directions,sample=false}:{directions:TripDirections;sample?:boolean}){
 const {ctx}=directions;
 const title=sample?(ctx.position&&!ctx.fresh?'Sample: location delayed':'Sample location'):!ctx.active?'Location sharing is off':!ctx.position?'Waiting for a shared location':!ctx.fresh?'Location update delayed':!ctx.accurate?'Approximate location':'Location is updating';
 return <div className={'trip-location-pulse '+(ctx.live&&!sample?'is-live':'')}><span><Navigation size={16}/></span><p><strong>{title}</strong><small>{sample?'Design preview · the car is not moving':!ctx.active?'Available while the driver is on the way or travelling':!ctx.position?'The driver needs to allow location sharing':ctx.age===null?'Waiting for a timestamp':`Last update ${ctx.age<60?ctx.age+' sec':Math.floor(ctx.age/60)+' min'} ago${ctx.accurate?' · about '+Math.round(directions.ctx.position?0:0)+'':''}`}</small></p></div>;
}
export default function TripMap({ride}:{ride?:TrackingTrip}){const directions=useTripDirections(ride);return <div className="detailstack"><RideMap end={directions.ctx.target} lat={(directions.ctx.position||directions.ctx.origin)?.lat} lng={(directions.ctx.position||directions.ctx.origin)?.lng} active={!!(directions.ctx.position||directions.ctx.origin)} route={directions.route?.coordinates}/><LocationPulse directions={directions}/><RouteGuidance directions={directions}/></div>}
