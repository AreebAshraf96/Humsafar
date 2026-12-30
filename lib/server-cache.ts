/** Server-only Redis REST adapter; never cache sessions, roles or documents. */
const memory=new Map<string,{value:string;expires:number}>();
export function redisConfigured(){return !!(process.env.UPSTASH_REDIS_REST_URL&&process.env.UPSTASH_REDIS_REST_TOKEN)}
export function distributedMode(){return process.env.HUMSAFAR_REPLICA_MODE==='distributed'}
export async function redisCommand<T=unknown>(command:(string|number)[]):Promise<T>{
 const endpoint=process.env.UPSTASH_REDIS_REST_URL,token=process.env.UPSTASH_REDIS_REST_TOKEN;
 if(!endpoint||!token)throw new Error('Shared cache is not configured.');
 const url=new URL(endpoint);if(url.protocol!=='https:'&&!(['localhost','127.0.0.1'].includes(url.hostname)&&process.env.NODE_ENV!=='production'))throw new Error('Redis requires HTTPS.');
 const response=await fetch(url,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify(command),signal:AbortSignal.timeout(1800),cache:'no-store'});
 if(!response.ok)throw new Error('Shared cache is unavailable.');const data=await response.json() as {result:T;error?:string};if(data.error)throw new Error('Shared cache command failed.');return data.result;
}
export async function opaqueKey(namespace:string,value:string){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
 return 'humsafar:v1:'+namespace+':'+Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
export async function cacheGet<T>(namespace:string,input:string):Promise<T|null>{
 const key=await opaqueKey(namespace,input);
 if(redisConfigured()){try{const value=await redisCommand<string|null>(['GET',key]);return value?JSON.parse(value) as T:null}catch{/* Provider caches may safely miss. */}}
 const found=memory.get(key);if(!found)return null;if(found.expires<=Date.now()){memory.delete(key);return null}return JSON.parse(found.value) as T;
}
export async function cacheSet(namespace:string,input:string,value:unknown,ttlSeconds:number){
 const key=await opaqueKey(namespace,input),serialized=JSON.stringify(value);if(serialized.length>250000)return;
 if(redisConfigured()){try{await redisCommand(['SET',key,serialized,'EX',ttlSeconds]);return}catch{/* A cache failure must not lose a successful request. */}}
 if(memory.size>=128)memory.delete(memory.keys().next().value!);memory.set(key,{value:serialized,expires:Date.now()+ttlSeconds*1000});
}
export class RateLimitError extends Error{constructor(public retryAfter:number,public status=429){super(status===429?'Too many requests. Please wait and try again.':'Shared request protection is temporarily unavailable.')}}
const counters=new Map<string,{count:number;expires:number}>();
const limitScript="local n=redis.call('INCR',KEYS[1]);if n==1 then redis.call('PEXPIRE',KEYS[1],ARGV[1]) end;return {n,redis.call('PTTL',KEYS[1])}";
export async function rateLimit(scope:string,identity:string,maximum:number,windowMs=60000){
 const key=await opaqueKey('limit:'+scope,identity);let count:number,remaining:number;
 if(redisConfigured()){
  try{const result=await redisCommand<[number,number]>(['EVAL',limitScript,1,key,windowMs]);[count,remaining]=result}
  catch{if(distributedMode())throw new RateLimitError(5,503);[count,remaining]=localLimit(key,windowMs)}
 }else{if(distributedMode())throw new RateLimitError(5,503);[count,remaining]=localLimit(key,windowMs)}
 if(count>maximum)throw new RateLimitError(Math.max(1,Math.ceil(remaining/1000)));
}
function localLimit(key:string,windowMs:number):[number,number]{
 const now=Date.now(),prior=counters.get(key),item=prior&&prior.expires>now?prior:{count:0,expires:now+windowMs};item.count++;
 if(counters.size>=2048&&!counters.has(key))counters.delete(counters.keys().next().value!);counters.set(key,item);return [item.count,item.expires-now];
}
