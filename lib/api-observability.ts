import {waitUntil} from 'cloudflare:workers';
import {rateLimit,RateLimitError,redisCommand,redisConfigured} from './server-cache';
type Fields={route?:string;method?:string;status?:number;durationMs?:number;traceId?:string;spanId?:string;reason?:string};
export function logEvent(event:string,fields:Fields){console.info(JSON.stringify({timestamp:new Date().toISOString(),service:'humsafar',event,...fields}))}
const samples=new Map<string,{at:number;duration:number;status:number}[]>();
export const apiRoutes=['carpool','chat','places','road-route','route-matches','route-preview','driver-verification','admin-verification','verification-access'];
export async function recordLatency(route:string,duration:number,status:number){
 const now=Date.now();if(redisConfigured()){try{await redisCommand(['EVAL',"redis.call('ZADD',KEYS[1],ARGV[1],ARGV[2]);redis.call('ZREMRANGEBYSCORE',KEYS[1],'-inf',ARGV[3]);redis.call('EXPIRE',KEYS[1],600);return 1",1,'humsafar:latency:'+route,now,`${duration}:${status}:${crypto.randomUUID()}`,now-300000]);return}catch{/* Metrics never fail a request. */}}
 const values=(samples.get(route)||[]).filter(s=>s.at>now-300000);values.push({at:now,duration,status});samples.set(route,values.slice(-1000));
}
export async function latencyMetrics(){const result=[];for(const route of apiRoutes){let values:(number[])[];
 if(redisConfigured()){const raw=await redisCommand<string[]>(['ZRANGEBYSCORE','humsafar:latency:'+route,Date.now()-300000,'+inf']);values=raw.map(v=>v.split(':').slice(0,2).map(Number))}else values=(samples.get(route)||[]).filter(s=>s.at>Date.now()-300000).map(s=>[s.duration,s.status]);
 if(!values.length)continue;const durations=values.map(v=>v[0]).sort((a,b)=>a-b);result.push({route,count:values.length,p95Ms:durations[Math.max(0,Math.ceil(durations.length*.95)-1)],errorCount:values.filter(v=>v[1]>=500).length})}return result}
async function exportSpan(route:string,request:Request,status:number,traceId:string,spanId:string,start:number,end:number){
 const endpoint=process.env.OTEL_EXPORTER_OTLP_ENDPOINT;if(!endpoint)return;
 // OTLP/HTTP JSON: no URL query, headers, user IDs, bodies or credentials.
 try{const url=new URL(endpoint);if(url.protocol!=='https:'&&!['localhost','127.0.0.1'].includes(url.hostname))return;const attributes=[{key:'http.request.method',value:{stringValue:request.method}},{key:'http.route',value:{stringValue:'/api/'+route}},{key:'http.response.status_code',value:{intValue:status}}];
 await fetch(endpoint.replace(/\/$/,'')+'/v1/traces',{method:'POST',headers:{'Content-Type':'application/json',...(process.env.OTEL_EXPORTER_OTLP_TOKEN?{Authorization:'Bearer '+process.env.OTEL_EXPORTER_OTLP_TOKEN}:{})},signal:AbortSignal.timeout(1200),body:JSON.stringify({resourceSpans:[{resource:{attributes:[{key:'service.name',value:{stringValue:'humsafar'}}]},scopeSpans:[{scope:{name:'humsafar.http'},spans:[{traceId,spanId,name:request.method+' /api/'+route,kind:2,startTimeUnixNano:String(BigInt(start)*BigInt(1000000)),endTimeUnixNano:String(BigInt(end)*BigInt(1000000)),attributes,status:{code:status>=500?2:1}}]}]}]})})}catch{/* Optional exporter is best effort. */}
}
export function observeApi(route:string,handler:(request:Request)=>Promise<Response>){return async(request:Request)=>{
 const start=Date.now(),traceId=crypto.randomUUID().replaceAll('-',''),spanId=crypto.randomUUID().replaceAll('-','').slice(0,16);let response:Response;
 try{
  const credential=request.headers.get('authorization')||'anonymous';
  await rateLimit(route+':'+request.method,credential,request.method==='GET'?180:40);
  response=await handler(request);
 }catch(e){response=Response.json({error:e instanceof RateLimitError?e.message:'The service is temporarily unavailable.'},{status:e instanceof RateLimitError?e.status:503,headers:e instanceof RateLimitError?{'Retry-After':String(e.retryAfter)}:{}})}
 const duration=Math.max(0,Date.now()-start);response.headers.set('X-Request-ID',traceId);response.headers.set('Server-Timing',`app;dur=${duration}`);response.headers.set('X-Content-Type-Options','nosniff');response.headers.set('Referrer-Policy','no-referrer');
 logEvent('http.request',{route,method:request.method,status:response.status,durationMs:duration,traceId,spanId});
 const telemetry=Promise.allSettled([recordLatency(route,duration,response.status),exportSpan(route,request,response.status,traceId,spanId,start,Date.now())]);try{waitUntil(telemetry)}catch{await telemetry}return response;
}}
