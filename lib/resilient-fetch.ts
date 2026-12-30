import {redisCommand,redisConfigured,distributedMode} from './server-cache';
const circuits=new Map<string,{failures:number;openedUntil:number;probe:boolean}>();
export class DependencyUnavailable extends Error{constructor(){super('A required service is temporarily unavailable. Please retry shortly.')}}
async function acquire(name:string){
 if(distributedMode()&&!redisConfigured())throw new DependencyUnavailable();
 if(redisConfigured()){
  try{const allowed=await redisCommand<number>(['EVAL',"if redis.call('EXISTS',KEYS[1])==1 then return 0 end;if tonumber(redis.call('GET',KEYS[2]) or '0')>=5 then if not redis.call('SET',KEYS[3],'1','NX','EX',20) then return 0 end end;return 1",3,'humsafar:open:'+name,'humsafar:fail:'+name,'humsafar:probe:'+name]);if(!allowed)throw new DependencyUnavailable();return}
  catch(e){if(e instanceof DependencyUnavailable||distributedMode())throw new DependencyUnavailable()}
 }
 const state=circuits.get(name);if(!state)return;if(state.openedUntil>Date.now())throw new DependencyUnavailable();if(state.failures>=5){if(state.probe)throw new DependencyUnavailable();state.probe=true}
}
async function outcome(name:string,success:boolean){
 if(redisConfigured()){try{await redisCommand(['EVAL',success?"redis.call('DEL',KEYS[1],KEYS[2],KEYS[3]);return 1":"local n=redis.call('INCR',KEYS[2]);redis.call('EXPIRE',KEYS[2],60);if n>=5 then redis.call('SET',KEYS[1],'1','EX',30) end;redis.call('DEL',KEYS[3]);return n",3,'humsafar:open:'+name,'humsafar:fail:'+name,'humsafar:probe:'+name]);return}catch{/* Local protection still helps during cache failure. */}}
 if(success){circuits.delete(name);return}const prior=circuits.get(name)||{failures:0,openedUntil:0,probe:false};prior.failures++;prior.probe=false;if(prior.failures>=5)prior.openedUntil=Date.now()+30000;circuits.set(name,prior);
}
export async function resilientFetch(dependency:string,input:RequestInfo|URL,init:RequestInit={},timeoutMs=12000):Promise<Response>{
 // Names are fixed by application code, never URLs, tokens or user input.
 await acquire(dependency);
 try{const timeout=AbortSignal.timeout(timeoutMs),signal=init.signal?AbortSignal.any([init.signal,timeout]):timeout;const response=await fetch(input,{...init,signal});await outcome(dependency,response.status<500&&response.status!==429);return response}
 catch(e){await outcome(dependency,false);throw e}
}
