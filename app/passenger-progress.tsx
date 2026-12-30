'use client';
import {useState} from 'react';
import {Check,Users} from 'lucide-react';
import {Dialog,DialogContent,DialogDescription,DialogTitle} from '@/components/ui/dialog';
import {passengerJourneyLabels,type Booking} from '@/lib/trip';
type Passenger=Booking&{name:string};
export default function PassengerProgress({passenger,active,busy,onUpdate}:{passenger:Passenger;active:boolean;busy?:boolean;onUpdate:(passenger:Passenger,status:'picked_up'|'dropped_off')=>Promise<unknown>}){
 const [confirm,setConfirm]=useState(false),state=passenger.journey_status||'waiting',target=state==='waiting'?'picked_up':'dropped_off',verb=target==='picked_up'?'picked up':'dropped off';
 if(passenger.status!=='approved')return null;
 return <div className="passenger-progress"><p className="trip-small-note" role="status"><Users size={14}/> {passengerJourneyLabels[state]}{passenger.picked_up_at&&state==='picked_up'?' · '+new Date(passenger.picked_up_at).toLocaleTimeString('en-PK',{hour:'numeric',minute:'2-digit',timeZone:'Asia/Karachi'}):''}{passenger.dropped_off_at&&state==='dropped_off'?' · '+new Date(passenger.dropped_off_at).toLocaleTimeString('en-PK',{hour:'numeric',minute:'2-digit',timeZone:'Asia/Karachi'}):''}</p>{state!=='dropped_off'&&(typeof passenger.progress_version==='number'?<button className="journey-primary" disabled={busy||!active} aria-label={`Mark ${passenger.name} ${verb}`} onClick={()=>setConfirm(true)}><Check size={16}/>Mark {verb}</button>:<p className="trip-small-note">Passenger progress needs the latest database update.</p>)}
 <Dialog open={confirm} onOpenChange={open=>{if(!busy)setConfirm(open)}}><DialogContent showCloseButton={false} className="trip-confirm"><DialogTitle>Mark {passenger.name} {verb}?</DialogTitle><DialogDescription>{target==='picked_up'?'Confirm only when this passenger is in your car.':'Confirm only when this passenger has safely left your car at the agreed drop-off.'} The route will advance to the next remaining stop.</DialogDescription><button autoFocus className="journey-secondary" disabled={busy} onClick={()=>setConfirm(false)}>Go back</button><button className="journey-primary" disabled={busy||!active} onClick={async()=>{if(await onUpdate(passenger,target))setConfirm(false)}}>{busy?'Saving…':`Confirm ${verb}`}</button></DialogContent></Dialog></div>;
}
