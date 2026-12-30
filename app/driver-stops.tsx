'use client';
import {useState} from 'react';
import type {Place} from '@/lib/locations';
import LocationPicker from './location-picker';
export default function DriverStops({onChange}:{onChange?:(points:(Place|null)[])=>void}={}){
 const [stops,setStops]=useState<{id:number;text:string;place:Place|null}[]>([]),[next,setNext]=useState(0);
 function change(values:typeof stops){setStops(values);onChange?.(values.map(v=>v.place))}
 return <div className="detailstack span2"><h3>Your planned intermediate stops (optional)</h3><p className="muted">Confirm stops in driving order so passenger matching follows the route you intend to take.</p><input type="hidden" name="viaPoints" value={JSON.stringify(stops.map(s=>s.place))}/>{stops.map(stop=><div key={stop.id} className="location-tools"><LocationPicker label={`Driver stop ${stops.indexOf(stop)+1}`} text={stop.text} selected={stop.place} onText={text=>change(stops.map(v=>v.id===stop.id?{...v,text,place:null}:v))} onSelect={place=>change(stops.map(v=>v.id===stop.id?{...v,text:place.label,place}:v))}/><button type="button" onClick={()=>change(stops.filter(v=>v.id!==stop.id))}>Remove stop</button></div>)}<button type="button" className="outline" disabled={stops.length>=4} onClick={()=>{change([...stops,{id:next,text:'',place:null}]);setNext(next+1)}}>Add planned stop</button></div>;
}
