import {observeApi} from '@/lib/api-observability';
import {supabaseRpc,ApiError} from '@/lib/supabase-server';
import {validatePlace} from '@/lib/locations';
import {departureMs,endpoints,type MatchRide} from '@/lib/route-matching';
import {matchRide} from '@/lib/match-service';
import {distanceCandidates} from '@/lib/route-grid';
import {rankMatch,rankingVersion} from '@/lib/route-ranker';
export const dynamic='force-dynamic';
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
async function handleGET(request:Request){
 try{
  const p=new URL(request.url).searchParams;
  // Verify before any provider requests, including malformed searches.
  const result=await supabaseRpc(request,'humsafar_api',{p_action:'rides',p_input:{date:p.get('date')}});
  let pickup,dropoff;try{pickup=validatePlace(JSON.parse(p.get('fromPoint')||'null'));dropoff=validatePlace(JSON.parse(p.get('toPoint')||'null'))}catch{throw new ApiError('Confirm both passenger pickup and drop-off pins for route matching.',400)}
  const maxDetourKm=Number(p.get('maxDetourKm')??p.get('maxDetour')??3),maxWalkMetres=Number(p.get('maxWalkMetres')??500),corridorKm=Number(p.get('corridorKm')??3),offset=Number(p.get('offset')??0);
  if(!Number.isFinite(maxDetourKm)||maxDetourKm<0||maxDetourKm>25||!Number.isFinite(maxWalkMetres)||maxWalkMetres<0||maxWalkMetres>2000||!Number.isFinite(corridorKm)||corridorKm<0.1||corridorKm>10||!Number.isInteger(offset)||offset<0||offset>10000)throw new ApiError('Invalid matching preferences.',400);
  const date=p.get('date')||'',time=(key:string)=>{const v=p.get(key);if(!v)return undefined;if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(v))throw new ApiError('Choose a valid pickup time.',400);return Date.parse(`${date}T${v}:00+05:00`)};
  const earliest=time('earliest'),latest=time('latest');if((earliest!==undefined&&!Number.isFinite(earliest))||(latest!==undefined&&!Number.isFinite(latest))||(earliest!==undefined&&latest!==undefined&&earliest>latest))throw new ApiError('Choose an ordered pickup time window.',400);
  const available=(result.rides as unknown as MatchRide[]||[]).filter(r=>r.driver!==result.viewer&&r.status==='scheduled'&&r.occupied<r.seats&&departureMs(r)>Date.now()&&endpoints(r));
  const candidates=distanceCandidates(available,pickup,dropoff,corridorKm*1000);
  const rides:unknown[]=[];let unavailable=0;
  for(const ride of candidates.slice(offset,offset+3)){try{const match=await matchRide(ride,pickup,dropoff,{maxDetourKm,maxWalkMetres,meetingMode:maxWalkMetres>0?'either':'door',corridorMetres:corridorKm*1000,earliest,latest});if(match)rides.push({...ride,match:{...match,rankingScore:rankMatch(match)}})}catch{unavailable++}}
  (rides as {match:Parameters<typeof rankMatch>[0]}[]).sort((a,b)=>rankMatch(a.match)-rankMatch(b.match));
  return json({rides,nextOffset:offset+3<candidates.length?offset+3:null,checked:Math.min(3,Math.max(0,candidates.length-offset)),totalCandidates:candidates.length,unavailable,ranking:rankingVersion,priority:'extra-road-kilometres',scope:'checked-candidates',notice:unavailable?'Some routes could not be checked. Listings may need confirmed stops, or routing may be unavailable. Browse all rides or retry this search.':null});
 }catch(e){if(e instanceof ApiError)return json({error:e.message},e.status);return json({error:'Could not search road routes. Please try again.'},503)}
}

export const GET=observeApi('route-matches',handleGET);
