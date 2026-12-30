import type {Plugin} from 'vite';
import {brotliCompressSync,constants} from 'node:zlib';
export function brotliAssets():Plugin{return {name:'humsafar-brotli-assets',apply:'build',generateBundle(_options,bundle){
 if(this.environment.name!=='client')return;
 for(const [name,file] of Object.entries(bundle)){
  if(!/\.(js|mjs|css|svg|json)$/.test(name))continue;
  const source=file.type==='chunk'?file.code:file.source;if(source===undefined)continue;
  const bytes=typeof source==='string'?Buffer.from(source):Buffer.from(source);
  if(bytes.length<1024)continue;const compressed=brotliCompressSync(bytes,{params:{[constants.BROTLI_PARAM_QUALITY]:5}});
  if(compressed.length<bytes.length*.95)this.emitFile({type:'asset',fileName:name+'.br',source:compressed});
 }
}}}
