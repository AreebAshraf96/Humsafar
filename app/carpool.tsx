'use client';
import {apiFetch} from '@/lib/client-fetch';

import { enablePushNotifications } from "@/lib/firebase-notifications";

import { saveNotificationSubscription } from "@/lib/notification-subscriptions";

import {useCallback,useEffect,useRef,useState, type FormEvent} from 'react';

import {CarFront,Plus,UserRound,Navigation} from 'lucide-react';



import {Select,SelectTrigger,SelectValue,SelectContent,SelectItem} from '@/components/ui/select';



import {Toaster,toast} from 'sonner';

import {pakistanToday} from '@/lib/domain';


import BookingJourney from './booking-journey';
import DriverDashboard from './driver-dashboard';
import DriverOffer from './driver-offer';
import TripWorkspace,{TripLoading} from './trip-workspace';
import type {Ride,TripDetail as Detail} from '@/lib/trip';
import type {Place} from '@/lib/locations';






import {AdminRequestsLink} from './verification-nav';
import Link from 'next/link';
import {useRouter} from 'next/navigation';





import { validSession } from '@/lib/supabase-auth';

type Me={user:{id:string;name:string}|null;profile:{name:string;gender:string;phone:string}|null};

type ApiResult = Me & Detail & { nextOffset?:number|null; rides: Ride[]; token: string; count: number; error?: string };

const genders=['Not specified','Woman','Man','Non-binary'];

async function api(action:string,payload?:Record<string,unknown>){const session=typeof window!=='undefined'?await validSession():null;const headers:Record<string,string>={...(payload?{'Content-Type':'application/json'}:{}),...(session?{Authorization:`Bearer ${session.access_token}`}:{})};const r=await apiFetch(payload?'/api/carpool':'/api/carpool?'+action,payload?{method:'POST',headers,body:JSON.stringify({action,...payload})}:{headers,cache:'no-store'});const data=await r.json() as ApiResult;if(r.status===401){sessionStorage.setItem('humsafar.returnTo','/'+location.search+location.hash);location.replace('/auth');throw new Error('Please sign in again.')}if(!r.ok)throw new Error(data.error||'Something went wrong. Please try again.');return data;}

function SelectField({label,value,onChange,options}: {label:string;value:string;onChange:(s:string)=>void;options:string[]}){return <div className="field"><span>{label}</span><Select value={value} onValueChange={onChange}><SelectTrigger className="w-full min-h-11" aria-label={label}><SelectValue/></SelectTrigger><SelectContent>{options.map(s=><SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent></Select></div>;}

function Field({label,name,type='text',value,defaultValue,onChange,required=true,placeholder,min,max}: {label:string;name?:string;type?:string;value?:string|number;defaultValue?:string;onChange?:(s:string)=>void;required?:boolean;placeholder?:string;min?:string|number;max?:string|number}){return <label className="field">{label}<input name={name} type={type} value={value} defaultValue={defaultValue} onChange={onChange?e=>onChange(e.target.value):undefined} required={required} placeholder={placeholder} min={min} max={max} maxLength={250}/></label>;}

function SharedTracker({token,onBack}:{token:string;onBack:()=>void}){const [ride,setRide]=useState<Ride|null>(null),[error,setError]=useState('');useEffect(()=>{let active=true;async function refresh(){try{const d=await api('track',{token});if(active){setRide(d.ride);setError('')}}catch(e){if(active){setRide(null);setError((e as Error).message)}}}void refresh();const timer=setInterval(()=>void refresh(),10000);return()=>{active=false;clearInterval(timer)}},[token]);return ride?<><header className="topbar booking-topbar"><Link href="/" className="brand"><span className="brand-icon"><CarFront/></span>humsafar</Link><span className="shared-trip-header">Private trip tracking</span></header><TripWorkspace shared detail={{ride,own:false,booking:null,passengers:[],requests:[]}} onBack={onBack}/></>:<TripLoading error={error} onBack={onBack}/>;}

export default function Carpool(){

 const router=useRouter();

 const [view,setView]=useState('find'),[from,setFrom]=useState(''),[to,setTo]=useState(''),[date,setDate]=useState(pakistanToday()),[rides,setRides]=useState<Ride[]>([]),[trips,setTrips]=useState<Ride[]>([]),[me,setMe]=useState<Me>({user:null,profile:null}),[loading,setLoading]=useState(true),[error,setError]=useState(''),[busy,setBusy]=useState(false),[selected,setSelected]=useState<string|null>(null),[detail,setDetail]=useState<Detail|null>(null),[gender,setGender]=useState('Not specified'),[days,setDays]=useState<number[]>([]),[shareLink,setShareLink]=useState(''),[tracking,setTracking]=useState(false),[trackingId,setTrackingId]=useState<string|null>(null),[chatTarget,setChatTarget]=useState<string|null>(null),[token,setToken]=useState('');

 const [fromPoint,setFromPoint]=useState<Place|null>(null),[toPoint,setToPoint]=useState<Place|null>(null),[offerFrom,setOfferFrom]=useState(''),[offerTo,setOfferTo]=useState(''),[offerFromPoint,setOfferFromPoint]=useState<Place|null>(null),[offerToPoint,setOfferToPoint]=useState<Place|null>(null);

 const [earliest,setEarliest]=useState(''),[latest,setLatest]=useState(''),[maxDetour,setMaxDetour]=useState('15'),[corridorKm,setCorridorKm]=useState('3'),[nextOffset,setNextOffset]=useState<number|null>(null),[,setSearchNotice]=useState(''),[bookingMode,setBookingMode]=useState(false);

 const selectedRef=useRef<string|null>(null),locationPending=useRef<Promise<ApiResult>|null>(null);
 useEffect(()=>{selectedRef.current=selected},[selected]);
 const watch=useRef<number|null>(null),lastSent=useRef(0),trackingRide=useRef<string|null>(null),versions=useRef<Record<string,string>>({});

 const refreshMe=useCallback(async()=>{const d=await api('action=me');setMe(d);setGender(d.profile?.gender||'Not specified');return d as Me},[]);

 const search=useCallback(async(offset=0)=>{setLoading(true);setError('');setSearchNotice('');try{
  if(fromPoint&&toPoint){const session=await validSession();const params=new URLSearchParams({date,fromPoint:JSON.stringify(fromPoint),toPoint:JSON.stringify(toPoint),maxDetour,corridorKm,earliest,latest,offset:String(offset)});const response=await apiFetch('/api/route-matches?'+params,{headers:session?{Authorization:`Bearer ${session.access_token}`}:{}});const data=await response.json() as {rides:Ride[];nextOffset:number|null;notice?:string;unavailable?:number;checked:number;totalCandidates:number;error?:string};if(!response.ok)throw new Error(data.error||'Route search failed');setRides(previous=>offset?[...new Map([...previous,...data.rides].map(r=>[r.id,r])).values()].sort((a,b)=>(a.match?.rankingScore??a.match?.score??Infinity)-(b.match?.rankingScore??b.match?.score??Infinity)):data.rides);setNextOffset(data.nextOffset);setSearchNotice(data.notice||'');if(data.unavailable&&!data.rides.length)setError('We couldn’t check routes right now. Please try again in a moment.')}
  else{if(fromPoint||toPoint)throw new Error('Confirm both journey pins to search along road routes, or clear both to browse.');const d=await api('action=rides&'+new URLSearchParams({date,offset:String(offset),limit:'20'}));setRides(previous=>offset?[...new Map([...previous,...d.rides].map(r=>[r.id,r])).values()]:d.rides);setNextOffset(typeof d.nextOffset==='number'?d.nextOffset:null)}
 }catch(e){if(!offset)setRides([]);setNextOffset(null);setError((e as Error).message)}finally{setLoading(false)}},[date,fromPoint,toPoint,maxDetour,corridorKm,earliest,latest]);

 const loadTrips=useCallback(async()=>{try{const d=await api('action=trips');setTrips(d.rides);for(const r of d.rides){const sig=r.version+':'+(r.booking?.status||'');if(versions.current[r.id]&&versions.current[r.id]!==sig)toast.info(`Your ${r.origin} → ${r.destination} ride has changed. Review its status and passenger list.`);versions.current[r.id]=sig}}catch(e){setError((e as Error).message)}},[]);

 const loadDetail=useCallback(async(id:string)=>{const d=await api('action=detail&id='+encodeURIComponent(id));if(selectedRef.current===id)setDetail(d);return d as Detail},[]);

 useEffect(()=>{
  const timer=setTimeout(()=>{
   const params=new URLSearchParams(location.hash.slice(1));const trip=params.get('trip');
   if(trip){setToken(trip);return;}
   const paramsQuery=new URLSearchParams(location.search);const chatRide=paramsQuery.get('chat');if(chatRide){setSelected(chatRide);setChatTarget(chatRide);setView('trips')}else if(paramsQuery.get('view')==='driver')setView('driver');
   void refreshMe().catch(e=>setError(e.message));
   void api('action=rides&'+new URLSearchParams({date:pakistanToday()})).then(data=>{setRides(data.rides);setNextOffset(typeof data.nextOffset==='number'?data.nextOffset:null)}).catch(e=>setError(e.message)).finally(()=>setLoading(false));
  },0);
  return()=>clearTimeout(timer);
 },[refreshMe]);

 const userId=me.user?.id;
 useEffect(()=>{if(!['trips','driver'].includes(view)||!userId)return;const start=setTimeout(()=>void loadTrips(),0);const interval=setInterval(()=>void loadTrips(),12000);return()=>{clearTimeout(start);clearInterval(interval)}},[view,userId,loadTrips]);

 useEffect(()=>{
  if(!selected)return;
  let active=true;
  async function refresh(){try{const data=await api('action=detail&id='+selected);if(active)setDetail(data)}catch(e){if(active)setError((e as Error).message)}}
  void refresh();const interval=setInterval(()=>void refresh(),10000);
  return()=>{active=false;clearInterval(interval)};
 },[selected]);

 useEffect(()=>()=>{if(watch.current!==null)navigator.geolocation.clearWatch(watch.current)},[]);

 useEffect(()=>{if(detail&&trackingRide.current===detail.ride.id&&['ended','cancelled'].includes(detail.ride.status)){if(watch.current!==null)navigator.geolocation.clearWatch(watch.current);watch.current=null;trackingRide.current=null;const timer=setTimeout(()=>{setTracking(false);setTrackingId(null)},0);return()=>clearTimeout(timer)}},[detail]);

 useEffect(()=>{const context=(document as Document & {modelContext?: {registerTool: (tool: unknown, options: {signal: AbortSignal}) => Promise<unknown>}}).modelContext;if(!context?.registerTool)return;const lifecycle=new AbortController();Promise.resolve(context.registerTool({name:'search_rides',description:'Search saved carpool rides by departure, destination and date; updates the visible search results.',inputSchema:{type:'object',properties:{from:{type:'string'},to:{type:'string'},date:{type:'string',pattern:'^\\\d{4}-\\\d{2}-\\\d{2}$'}},required:['from','to','date'],additionalProperties:false},annotations:{readOnlyHint:true,untrustedContentHint:true},execute:async(input:Record<string,string>)=>{if(typeof input.from!=='string'||typeof input.to!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(input.date))throw new Error('Valid route and date required');const d=await api('action=rides&'+new URLSearchParams(input));setFrom(input.from);setTo(input.to);setFromPoint(null);setToPoint(null);setDate(input.date);setRides(d.rides);setView('find');return {count:d.rides.length,rides:d.rides.map((r:Ride)=>({id:r.id,from:r.origin,to:r.destination,time:r.time,fare:r.fare}))}}},{signal:lifecycle.signal})).catch(()=>{});return()=>lifecycle.abort()},[]);

 async function mutate(action:string,data:Record<string,unknown>,success:string){setBusy(true);setError('');try{const d=await api(action,data);toast.success(success);if(selected)await loadDetail(selected);if(['trips','driver'].includes(view))await loadTrips();return d}catch(e){setError((e as Error).message);toast.error((e as Error).message);return null}finally{setBusy(false)}}

 function changeView(next:string){setSelected(null);setDetail(null);setBookingMode(false);setChatTarget(null);setView(next);const url=new URL(location.href);if(url.searchParams.has('chat')){url.searchParams.delete('chat');history.replaceState(null,'',url)}}
 function needProfile(next:string){if(!me.user){changeView('profile');return false}if(!me.profile){changeView('profile');toast.info('Save your profile to continue.');return false}changeView(next);return true}

 async function openRideOffer(){
  if(!needProfile('offer'))return;
  try{
   const session=await validSession();
   if(!session)throw new Error('Please sign in again.');
   const response=await apiFetch('/api/driver-verification',{headers:{Authorization:`Bearer ${session.access_token}`},cache:'no-store'});
   const data=await response.json() as {error?:string;status?:string};
   if(!response.ok)throw new Error(data.error||'Could not check driver verification.');
   if(data.status==='approved')setView('offer');
   else router.push('/driver-verification');
  }catch(error){toast.error((error as Error).message);setView('find')}
 }

 async function openRide(id:string,asJourney=false){setBookingMode(asJourney);if(!me.user){setView('profile');return}setDetail(null);setShareLink('');setSelected(id);}

 async function saveProfile(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=new FormData(e.currentTarget);const d=await mutate('profile',{name:f.get('name'),phone:f.get('phone'),gender},'Profile saved');if(d){await refreshMe();setView('find')}}

 async function enableNotifications(){if(process.env.NEXT_PUBLIC_PREVIEW_MODE==='true'){toast.info('Notifications are disabled in this review demo. No real passengers will be notified.');return}try{setBusy(true);const deviceToken=await enablePushNotifications();await saveNotificationSubscription(deviceToken);toast.success('Notifications enabled on this device.')}catch(e){toast.error(e instanceof Error?e.message:'Could not enable notifications.')}finally{setBusy(false)}}

 async function publishRide(e:FormEvent<HTMLFormElement>){e.preventDefault();if(!offerFromPoint||!offerToPoint){toast.error('Choose and confirm both Karachi locations.');return}const f=new FormData(e.currentTarget),data=Object.fromEntries(f);const d=await mutate('create',{...data,originPoint:offerFromPoint,destinationPoint:offerToPoint,maxDetourMinutes:Number(data.maxDetourMinutes),seats:Number(data.seats),fare:data.fare===''?null:Number(data.fare),days},'Your ride is listed');if(d){setDays([]);setOfferFrom('');setOfferTo('');setOfferFromPoint(null);setOfferToPoint(null);setView('driver');await loadTrips()}}

 async function share(){if(!detail)return;const d=await mutate('share',{id:detail.ride.id},'Private trip link created');if(d)setShareLink(location.origin+'/#trip='+d.token)}

 async function stopTracking(){
  if(watch.current!==null)navigator.geolocation.clearWatch(watch.current);watch.current=null;
  const id=trackingRide.current;trackingRide.current=null;setTracking(false);setTrackingId(null);setBusy(true);
  try{await locationPending.current?.catch(()=>{});if(id)await mutate('location',{id,stop:true},'Location sharing stopped')}finally{setBusy(false)}
 }
 async function startTracking(){
  if(!detail)return;if(!navigator.geolocation){toast.error('Location is unavailable in this browser.');return}
  if(watch.current!==null){toast.error('Stop sharing your other trip first.');return}
  const id=detail.ride.id;trackingRide.current=id;setTracking(true);setTrackingId(id);lastSent.current=0;toast.info('Allow location access when your browser asks.');
  watch.current=navigator.geolocation.watchPosition(async position=>{
   if(trackingRide.current!==id||locationPending.current||Date.now()-lastSent.current<8000)return;
   lastSent.current=Date.now();const update=api('location',{id,lat:position.coords.latitude,lng:position.coords.longitude,accuracy:position.coords.accuracy});locationPending.current=update;
   try{await update;if(trackingRide.current===id&&selectedRef.current===id)await loadDetail(id)}
   catch(e){if(trackingRide.current===id){toast.error((e as Error).message);if(watch.current!==null)navigator.geolocation.clearWatch(watch.current);watch.current=null;trackingRide.current=null;setTracking(false);setTrackingId(null)}}
   finally{if(locationPending.current===update)locationPending.current=null}
  },error=>{if(trackingRide.current!==id)return;toast.error(error.code===1?'Location permission denied. Enable it in browser settings to share.':'Unable to get a location. Check your signal and try again.');void stopTracking()},{enableHighAccuracy:true,timeout:20000,maximumAge:5000});
 }

 if(token)return <><SharedTracker token={token} onBack={()=>{setToken('');router.replace('/');void refreshMe();void search()}}/><Toaster richColors/></>;

 const signIn=<div className="emptycard"><UserRound size={38}/><h2>Sign in to travel together</h2><p>Create a verified Humsafar account or sign in to continue.</p><a className="primary" href="/auth">Sign in or create account</a></div>;

 return <><Toaster richColors position="top-center"/><header className="topbar booking-topbar"><Link className="brand" href="/"><span className="brand-icon"><CarFront/></span>humsafar<span className="urdu">ہم سفر</span></Link><nav><button className={view==='find'?'navactive':''} onClick={()=>changeView('find')}>Ride</button><button className={view==='trips'?'navactive':''} onClick={()=>needProfile('trips')}>My trips</button><button className={['driver','offer'].includes(view)?'navactive':''} onClick={()=>needProfile('driver')}>Drive</button><Link className="nav-link" href="/driver-verification">Driver checks</Link><AdminRequestsLink/><button className={view==='profile'?'navactive':''} onClick={()=>changeView('profile')}>Account</button></nav><button className="outline" onClick={openRideOffer}><Plus size={18}/>Offer a ride</button></header><main className={selected&&!bookingMode||['find','offer'].includes(view)?'booking-shell':['driver','trips'].includes(view)?'driver-hub-shell':'shell'}>
 {selected&&!bookingMode?(detail?<TripWorkspace key={detail.ride.id} detail={detail} userId={me.user?.id} busy={busy} error={error} initialTab={chatTarget===selected?'chat':'trip'} tracking={tracking&&trackingId===detail.ride.id} shareLink={shareLink} onBack={()=>changeView(detail.own?'driver':'trips')} onAction={async(action,data,message)=>{if(action==='status'&&['ended','cancelled'].includes(String(data.status))&&trackingRide.current===detail.ride.id)await stopTracking();return mutate(action,data,message)}} onTracking={()=>void(tracking&&trackingRide.current===detail.ride.id?stopTracking():startTracking())} onShare={()=>void share()} onRevoke={()=>{void mutate('revokeShare',{id:detail.ride.id},'Your links are disabled');setShareLink('')}} onCopy={async()=>{try{await navigator.clipboard.writeText(shareLink);toast.success('Link copied')}catch{toast.info('Select the link and copy it.')}}}/>:<TripLoading error={error} onBack={()=>changeView('trips')}/>):<>
 {view!=='find'&&view!=='offer'&&error&&<div className="banner error" role="alert">{error}<button className="subtle" onClick={()=>setError('')}>Dismiss</button></div>}
 {tracking&&<div className="global-location-banner"><Navigation size={16}/>Your location is being shared.<button onClick={()=>void stopTracking()}>Stop sharing</button></div>}
 {view==='find'&&<BookingJourney from={from} to={to} fromPoint={fromPoint} toPoint={toPoint} date={date} earliest={earliest} latest={latest} maxDetour={maxDetour} corridorKm={corridorKm} rides={rides} loading={loading} busy={busy} error={error} nextOffset={nextOffset} selected={bookingMode?selected:null} detail={bookingMode?detail:null} onFrom={(text,place)=>{setFrom(text);setFromPoint(place)}} onTo={(text,place)=>{setTo(text);setToPoint(place)}} onDate={setDate} onEarliest={setEarliest} onLatest={setLatest} onMaxDetour={setMaxDetour} onCorridor={setCorridorKm} onSearch={search} onChoose={id=>{void openRide(id,true)}} onBack={()=>{setBookingMode(false);setSelected(null);setDetail(null);setError('')}} onRequest={async value=>{if(!detail)return false;if(!me.profile){setSelected(null);setBookingMode(false);setView('profile');toast.info('Add your name to request this ride.');return false}const result=await mutate('request',{id:detail.ride.id,...value},'Request sent');return !!result}} onTrips={()=>{setSelected(null);setBookingMode(false);needProfile('trips')}} onCancel={async()=>{if(detail)await mutate('cancelBooking',{id:detail.ride.id},'Request cancelled')}}/>}

 {view==='profile'&&(!me.user?signIn:<form className="formcard" onSubmit={saveProfile} key={me.profile?.name||'new'}><h2>Your traveller profile</h2><div className="formgrid"><Field label="Public display name" name="name" placeholder="Your first name" defaultValue={me.profile?.name}/><SelectField label="Gender (optional, self-described)" value={gender} onChange={setGender} options={genders}/><Field label="Phone (optional)" name="phone" placeholder="+923001234567" defaultValue={me.profile?.phone} required={false}/><p className="muted">Your display name and gender appear to signed-in travellers. Your phone is shared only with your driver, or approved passengers on rides you drive.</p></div>{me.profile&&<p className="muted" style={{marginTop:16}}>Current profile: {me.profile.name} · {me.profile.gender} · {me.profile.phone||'No phone added'}</p>}<div className="actions"><button disabled={busy} className="primary">Save profile</button><button type="button" disabled={busy} className="outline" onClick={enableNotifications}>Enable notifications</button><a className="subtle" href="/auth?logout=1">Sign out</a></div></form>)}

 {view==='offer'&&<DriverOffer from={offerFrom} to={offerTo} fromPoint={offerFromPoint} toPoint={offerToPoint} days={days} busy={busy} error={error} onFrom={(text,point)=>{setOfferFrom(text);setOfferFromPoint(point)}} onTo={(text,point)=>{setOfferTo(text);setOfferToPoint(point)}} onDays={setDays} onSubmit={publishRide} onBack={()=>changeView('driver')}/>}

 {['trips','driver'].includes(view)&&<DriverDashboard key={view} driverOnly={view==='driver'} rides={trips} userId={me.user?.id} name={me.profile?.name||'driver'} busy={busy} onOpen={id=>void openRide(id)} onOffer={()=>void openRideOffer()} onFind={()=>changeView('find')} onRefresh={()=>void loadTrips()}/>}
 </>}
 </main>{!selected&&!['find','offer','driver','trips'].includes(view)&&<footer><span>humsafar · Shared journeys across Karachi</span><span>Fares in PKR · Times in Pakistan Standard Time</span></footer>}</>;
}
