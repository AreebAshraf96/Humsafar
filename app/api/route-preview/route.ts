import {observeApi} from '@/lib/api-observability';
import {approvalPlan,confirmedPassengerPlan} from '@/lib/match-service';
import {ApiError} from '@/lib/supabase-server';
export const dynamic='force-dynamic';
async function handleGET(request:Request){try{const p=new URL(request.url).searchParams;const plan=p.get('confirmed')==='1'?await confirmedPassengerPlan(request,p.get('id')||''):await approvalPlan(request,p.get('id')||'',p.get('bookingId')||'');return Response.json({plan},{headers:{'Cache-Control':'no-store'}})}catch(e){return Response.json({error:e instanceof ApiError?e.message:'Road routing is unavailable. Try the preview again.'},{status:e instanceof ApiError?e.status:503,headers:{'Cache-Control':'no-store'}})}}

export const GET=observeApi('route-preview',handleGET);
