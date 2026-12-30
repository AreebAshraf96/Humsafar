'use client';
import {useEffect,useRef,useState} from 'react';
import type {Map as LibreMap,Marker,GeoJSONSource} from 'maplibre-gl';
import {KARACHI} from '@/lib/locations';
const journeyPadding=(width:number)=>width>640?{left:width>900?490:430,right:40,top:60,bottom:60}:50;

export default function RideMap({lat,lng,active=false,onPick,route,compact=false,end,vehicle=false,accessRoutes,stops}:{lat?:number|null;lng?:number|null;active?:boolean;onPick?:(lat:number,lng:number)=>void;route?:[number,number][];compact?:boolean;vehicle?:boolean;stops?:{point:{lat:number;lng:number};label:string;kind:string}[];accessRoutes?:[number,number][][];end?:{lat:number;lng:number}|null}){
 const element=useRef<HTMLDivElement>(null),map=useRef<LibreMap|null>(null),marker=useRef<Marker|null>(null),[failed,setFailed]=useState(false),[ready,setReady]=useState(false),[mapSize,setMapSize]=useState('');
 const vehicleRef=useRef(vehicle);
 const pickRef=useRef(onPick);useEffect(()=>{pickRef.current=onPick},[onPick]);
 useEffect(()=>{
  let disposed=false;let resizeObserver:ResizeObserver|undefined;
  import('maplibre-gl').then(L=>{
   if(disposed||!element.current)return;
   // Serve the vendor worker unchanged: Vite's dev transforms inject the
   // window-only HMR client into this library's dynamic worker imports.
   L.setWorkerUrl('/maplibre-worker.mjs');
   const view=new L.Map({container:element.current,style:process.env.NEXT_PUBLIC_MAP_STYLE||'https://tiles.openfreemap.org/styles/liberty',center:[KARACHI.lng,KARACHI.lat],zoom:11});map.current=view;
   resizeObserver=new ResizeObserver(()=>{if(!disposed){view.resize();setMapSize(view.getContainer().clientWidth+'x'+view.getContainer().clientHeight)}});resizeObserver.observe(element.current);
   view.scrollZoom.disable();view.addControl(new L.NavigationControl(),'top-right');
   if(pickRef.current)view.setMaxBounds([[KARACHI.west,KARACHI.south],[KARACHI.east,KARACHI.north]]).setMinZoom(10);
   view.on('click',e=>pickRef.current?.(e.lngLat.lat,e.lngLat.lng));
   view.on('load',()=>{if(!disposed){setReady(true);setFailed(false)}});
   view.on('error',()=>{if(!disposed)setFailed(true)});
  }).catch(()=>{if(!disposed)setFailed(true)});
  return()=>{disposed=true;resizeObserver?.disconnect();marker.current?.remove();marker.current=null;map.current?.remove();map.current=null};
 },[]);
 useEffect(()=>{
  const view=map.current;if(!view||!ready)return;
  if(!active||lat==null||lng==null){marker.current?.remove();marker.current=null;return}
  let disposed=false;
  import('maplibre-gl').then(L=>{if(disposed||map.current!==view)return;
   if(vehicleRef.current!==vehicle){marker.current?.remove();marker.current=null;vehicleRef.current=vehicle}
   const car=vehicle?document.createElement('div'):undefined;if(car){car.className='trip-vehicle-marker';car.setAttribute('aria-label','Last shared driver position');car.innerHTML='<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m5 8 1.5-4h11L19 8M4 8h16v10H4zM7 18v2m10-2v2M7 12h.01M17 12h.01M4 8l-2 1m18-1 2 1"/></svg>'}
   if(marker.current)marker.current.setLngLat([lng,lat]);else{marker.current=new L.Marker({color:'#087e82',...(car?{element:car}:{})}).setLngLat([lng,lat]).addTo(view);if(!compact||!end)view.easeTo({center:[lng,lat],zoom:15,duration:500,offset:compact&&view.getContainer().clientWidth>640?[180,0]:[0,0]})}
  });return()=>{disposed=true};
 },[lat,lng,active,ready,compact,end,vehicle]);
 useEffect(()=>{
  const view=map.current;if(!view||!ready)return;
  const data={type:'Feature' as const,properties:{},geometry:{type:'LineString' as const,coordinates:route||[]}};
  const source=view.getSource('road-route') as GeoJSONSource|undefined;
  if(source)source.setData(data);else if(route?.length){view.addSource('road-route',{type:'geojson',data});view.addLayer({id:'road-route',type:'line',source:'road-route',layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':'#087e82','line-width':5,'line-opacity':0.8}})}
  if(route?.length){let west=180,south=90,east=-180,north=-90;for(const [x,y] of [...route,...(accessRoutes||[]).flat()]){west=Math.min(west,x);east=Math.max(east,x);south=Math.min(south,y);north=Math.max(north,y)}view.fitBounds([[west,south],[east,north]],{padding:compact?journeyPadding(view.getContainer().clientWidth):35,maxZoom:16,duration:500})}
 },[route,accessRoutes,ready,compact,mapSize]);
 useEffect(()=>{const view=map.current;if(!view||!ready||!end)return;let disposed=false;let destination:Marker|undefined;void import('maplibre-gl').then(L=>{if(!disposed){destination=new L.Marker({color:'#172522'}).setLngLat([end.lng,end.lat]).addTo(view)}});return()=>{disposed=true;destination?.remove()}},[end,ready]);
 useEffect(()=>{const view=map.current;if(!compact||!view||!ready||lat==null||lng==null||!end||route?.length)return;view.fitBounds([[Math.min(lng,end.lng),Math.min(lat,end.lat)],[Math.max(lng,end.lng),Math.max(lat,end.lat)]],{padding:journeyPadding(view.getContainer().clientWidth),maxZoom:15,duration:500})},[compact,ready,lat,lng,end,route,mapSize]);
 useEffect(()=>{const view=map.current;if(!view||!ready)return;const lines=(accessRoutes||[]).filter(c=>c.length>1),data={type:'FeatureCollection' as const,features:lines.map(coordinates=>({type:'Feature' as const,properties:{},geometry:{type:'LineString' as const,coordinates}}))};const source=view.getSource('walking-access') as GeoJSONSource|undefined;if(source)source.setData(data);else if(lines.length){view.addSource('walking-access',{type:'geojson',data});view.addLayer({id:'walking-access',type:'line',source:'walking-access',paint:{'line-color':'#568b52','line-width':4,'line-dasharray':[1,1.6]}})}},[accessRoutes,ready]);
 useEffect(()=>{const view=map.current;if(!view||!ready)return;let disposed=false;const markers:Marker[]=[];void import('maplibre-gl').then(L=>{if(disposed)return;for(const [i,stop] of (stops||[]).entries()){const element=document.createElement('button');element.type='button';element.className='passenger-stop-marker';element.textContent=String(i+1);element.title=`${i+1}. ${stop.kind==='pickup'?'Pick up':stop.kind==='dropoff'?'Drop off':'Driver stop'}: ${stop.label}`;element.setAttribute('aria-label',element.title);Object.assign(element.style,{width:'28px',height:'28px',borderRadius:'50%',background:stop.kind==='pickup'?'#087e82':'#172522',color:'#fff',border:'2px solid #fff',fontWeight:'700',boxShadow:'0 2px 6px #0004',cursor:'pointer'});markers.push(new L.Marker({element}).setLngLat([stop.point.lng,stop.point.lat]).setPopup(new L.Popup({offset:18}).setText(element.title)).addTo(view))}});return()=>{disposed=true;markers.forEach(marker=>marker.remove())}},[stops,ready]);
 const location=active&&lat!=null&&lng!=null?`?mlat=${lat}&mlon=${lng}#map=16/${lat}/${lng}`:`#map=11/${KARACHI.lat}/${KARACHI.lng}`;
 return <div><div ref={element} className="mapframe" aria-label={onPick?'Click to choose a Karachi meeting point':active?'Selected location on the map':'Map of Karachi'}/>{!compact&&active&&lat!=null&&lng!=null&&<p className="muted">Exact pin: {lat.toFixed(6)}, {lng.toFixed(6)}</p>}{failed&&<p className="muted">The map could not fully load. Your pickup and destination are saved. Check your connection and try again.</p>}{!compact&&<a className="muted" style={{display:'inline-block',marginTop:8,textDecoration:'underline'}} href={'https://www.openstreetmap.org/'+location} target="_blank" rel="noreferrer">Open larger map / report a map error</a>}</div>;
}
