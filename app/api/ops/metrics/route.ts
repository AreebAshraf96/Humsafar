import {latencyMetrics} from '@/lib/api-observability';
import {timingSafeEqual} from 'node:crypto';
export const dynamic='force-dynamic';
export async function GET(request:Request){
 const expected=process.env.HUMSAFAR_OPS_TOKEN;
 const supplied=Buffer.from(request.headers.get('authorization')||''),required=Buffer.from('Bearer '+(expected||''));
 if(!expected||supplied.length!==required.length||!timingSafeEqual(supplied,required))return Response.json({error:'Not found'},{status:404});
 try{return Response.json({windowSeconds:300,metrics:await latencyMetrics()},{headers:{'Cache-Control':'no-store'}})}catch{return Response.json({error:'Metrics unavailable'},{status:503})}
}
