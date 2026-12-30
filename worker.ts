import handler from 'vinext/server/fetch-handler';
export function acceptsBrotli(value:string){return value.split(',').some(part=>{const [name,...options]=part.trim().toLowerCase().split(';');const q=options.find(v=>v.trim().startsWith('q='));return name.trim()==='br'&&(!q||Number(q.trim().slice(2))>0)})}
export function securityHeaders(response:Response,secure:boolean,precompressed=false){
 if(response.status===101)return response;
 const headers=new Headers(response.headers);headers.set('X-Content-Type-Options','nosniff');headers.set('X-Frame-Options','DENY');headers.set('Referrer-Policy','no-referrer');headers.set('Permissions-Policy','camera=(self), microphone=(), geolocation=(self)');if(secure)headers.set('Strict-Transport-Security','max-age=31536000');
 const init:ResponseInit&{encodeBody?:'manual'}={status:response.status,statusText:response.statusText,headers,...(precompressed?{encodeBody:'manual' as const}:{})};return new Response(response.body,init);
}
const worker={async fetch(request:Request,env:{ASSETS?:Fetcher},ctx:ExecutionContext){
 const url=new URL(request.url),staticFile=(url.pathname.startsWith('/assets/')||url.pathname.startsWith('/_next/static/'))&&/\.(js|mjs|css|svg|json)$/.test(url.pathname);
 if(env.ASSETS&&staticFile&&['GET','HEAD'].includes(request.method)&&!request.headers.has('range')&&acceptsBrotli(request.headers.get('accept-encoding')||'')){
  const compressedUrl=new URL(url);compressedUrl.pathname+='.br';
  const response=await env.ASSETS.fetch(new Request(compressedUrl,{method:request.method,headers:request.headers}));
  if(response.ok||response.status===304){const headers=new Headers(response.headers);headers.set('Content-Encoding','br');headers.set('Vary','Accept-Encoding');headers.set('Content-Type',url.pathname.endsWith('.css')?'text/css':url.pathname.endsWith('.svg')?'image/svg+xml':url.pathname.endsWith('.json')?'application/json':'text/javascript');headers.set('Cache-Control','public,max-age=31536000,immutable');return securityHeaders(new Response(response.body,{status:response.status,headers,encodeBody:'manual'} as ResponseInit),url.protocol==='https:',true)}
 }
 const response=await handler.fetch(request,env,ctx),secured=securityHeaders(response,url.protocol==='https:');if(staticFile&&secured.status!==101)secured.headers.set('Vary',[...new Set((secured.headers.get('Vary')||'').split(',').map(v=>v.trim()).filter(Boolean).concat('Accept-Encoding'))].join(', '));return secured;
}};

export default worker;
