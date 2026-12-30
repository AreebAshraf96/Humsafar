import {readSharedTrip} from '@/lib/shared-trip';
import {observeApi} from '@/lib/api-observability';
import { waitUntil } from 'cloudflare:workers';
import { supabaseRpc, ApiError } from '@/lib/supabase-server';
import { endpointMatches, validatePlace } from '@/lib/locations';
import { routeMatches } from '@/lib/domain';
import { sendHumsafarNotification } from '@/lib/notifications-server';
import {prepareRouteCreate,prepareRouteRequest,approvalPlan} from '@/lib/match-service';
import {GET as searchRouteMatches} from '@/app/api/route-matches/route';

export const dynamic = 'force-dynamic';
const json = (data: unknown, status = 200) => Response.json(data, {
  status, headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' },
});
const readActions = new Set(['me', 'rides', 'trips', 'detail']);
const writeActions = new Set(['profile', 'create', 'request', 'approve', 'decline', 'cancelBooking', 'seats', 'status', 'location', 'passengerProgress', 'share', 'revokeShare', 'track']);

function failure(error: unknown) {
  if (error instanceof ApiError) return json({ error: error.message }, error.status);
  if (error instanceof SyntaxError) return json({ error: 'Invalid request.' }, 400);
  console.error('Carpool request failed', error instanceof Error ? error.name : 'Unknown error');
  return json({ error: 'Could not complete the request. Please try again.' }, 503);
}

async function handleGET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const action = params.get('action') || 'rides';
    if (!readActions.has(action)) throw new ApiError('Unknown action.', 400);
    const input = Object.fromEntries(params);
    if(action==='rides'&&input.fromPoint&&input.toPoint)return searchRouteMatches(request);
    const result = await supabaseRpc(request, 'humsafar_api', { p_action: action, p_input: input });
    if (action === 'rides') {
      let from = null, to = null;
      try {
        if (input.fromPoint) from = validatePlace(JSON.parse(input.fromPoint));
        if (input.toPoint) to = validatePlace(JSON.parse(input.toPoint));
      } catch { throw new ApiError('Choose and confirm valid Karachi locations.', 400); }
      if (!Array.isArray(result.rides)) throw new ApiError('Invalid database response.', 503);
      const limit=Number(params.get('limit')||20),offset=Number(params.get('offset')||0);
      if(!Number.isInteger(limit)||limit<1||limit>50||!Number.isInteger(offset)||offset<0||offset>100000)throw new ApiError('Choose a valid ride page.',400);
      result.rides = result.rides.filter(r =>
        from || to ? endpointMatches(r.origin_point, from) && endpointMatches(r.destination_point, to)
          : routeMatches(r.origin, r.destination, r.stops, input.from || '', input.to || ''));
      const more=result.rides.length>offset+limit;result.rides=result.rides.slice(offset,offset+limit);result.nextOffset=more?offset+limit:null;
    }
    return json(result);
  } catch (error) { return failure(error); }
}

async function handlePOST(request: Request) {
  try {
    const origin = request.headers.get('origin');
    if ((origin && origin !== new URL(request.url).origin) || request.headers.get('sec-fetch-site') === 'cross-site') {
      throw new ApiError('Cross-origin requests are not allowed.', 403);
    }
    if (Number(request.headers.get('content-length')) > 20000) throw new ApiError('Request too large.', 413);
    const text = await request.text();
    if (new TextEncoder().encode(text).length > 20000) throw new ApiError('Request too large.', 413);
    let input = JSON.parse(text);
    if (!input || typeof input !== 'object' || !writeActions.has(input.action)) throw new ApiError('Unknown action.', 400);
    if(input.action==='create'){
      await supabaseRpc(request,'humsafar_api',{p_action:'me',p_input:{}});
      input=await prepareRouteCreate(input);
    }
    if(input.action==='request')input=await prepareRouteRequest(request,input);
    if(input.action==='approve'&&input.id&&input.bookingId){
      const detail=await supabaseRpc(request,'humsafar_api',{p_action:'detail',p_input:{id:input.id}});
      const requests=detail.requests as {id:string;pickup_point?:unknown}[]|undefined;
      if(requests?.some(b=>b.pickup_point)){
        const plan=await approvalPlan(request,input.id,input.bookingId);
        if(!plan.allowed)throw new ApiError('The combined passenger route exceeds your extra-kilometre allowance. Decline this request or agree different meeting points.',400);
        input={...input,expectedVersion:plan.version};
      }
    }
    const result = input.action==='track'?await readSharedTrip(request,input.token):await supabaseRpc(request, 'humsafar_api', { p_action: input.action, p_input: input });
    const events = result._notifications || [];
    delete result._notifications;
    if (events.length) waitUntil(Promise.allSettled(events.map(sendHumsafarNotification)));
    return json(result);
  } catch (error) { return failure(error); }
}

export const GET=observeApi('carpool',handleGET);

export const POST=observeApi('carpool',handlePOST);
