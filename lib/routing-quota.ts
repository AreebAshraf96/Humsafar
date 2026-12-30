import {redisConfigured,redisCommand,distributedMode} from './server-cache';
let nextRequestAt=0;
export async function reserveRoutingRequest(){
 if(redisConfigured()){
  try{const delay=await redisCommand<number>(['EVAL',"local t=redis.call('TIME');local now=t[1]*1000+math.floor(t[2]/1000);local next=tonumber(redis.call('GET',KEYS[1]) or '0');local delay=math.max(0,next-now);if delay>6000 then return -1 end;redis.call('SET',KEYS[1],math.max(now,next)+1100,'PX',10000);return delay",1,'humsafar:routing:quota']);if(delay<0)throw new Error('Routing is busy.');if(delay)await new Promise(resolve=>setTimeout(resolve,delay));return}catch(e){if(distributedMode())throw e}
 }else if(distributedMode())throw new Error('Distributed routing requires a shared quota store.');
 const wait=Math.max(0,nextRequestAt-Date.now());
 if(wait>6000)throw new Error('Routing is busy. Please retry shortly.');
 nextRequestAt=Math.max(Date.now(),nextRequestAt)+1100;
 if(wait)await new Promise(resolve=>setTimeout(resolve,wait));
}
