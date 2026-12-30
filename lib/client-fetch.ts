/** Bounded browser requests; writes are never retried automatically. */
export async function apiFetch(input:RequestInfo|URL,init:RequestInit={},timeoutMs=45000){
 const deadline=AbortSignal.timeout(timeoutMs),signal=init.signal?AbortSignal.any([init.signal,deadline]):deadline;
 try{return await fetch(input,{...init,signal})}catch(error){if(deadline.aborted&&!init.signal?.aborted)throw new Error('The request timed out. Check your connection and try again.');throw error}
}
