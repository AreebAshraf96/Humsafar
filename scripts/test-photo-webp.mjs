import assert from 'node:assert/strict';
import {loadTs} from './testing/load-ts.mjs';
const originalBitmap=globalThis.createImageBitmap,originalDocument=globalThis.document;
let closed=false,width=0,height=0;
try{
 globalThis.createImageBitmap=async()=>({width:4000,height:3000,close(){closed=true}});
 globalThis.document={createElement:()=>({set width(v){width=v},get width(){return width},set height(v){height=v},get height(){return height},getContext:()=>({fillRect(){},drawImage(){}}),toBlob:callback=>callback(new Blob(['RIFF0000WEBP'],{type:'image/webp'}))})};
 const photo=await loadTs('lib/photo-webp.ts');const converted=await photo.photoToWebP(new File(['synthetic-fixture'],'unit-test.png',{type:'image/png'}));assert.equal(converted.type,'image/webp');assert.equal(converted.name,'unit-test.webp');assert.equal(width,2400);assert.equal(height,1800);assert.equal(closed,true);
 await assert.rejects(()=>photo.photoToWebP(new File(['x'],'bad.exe',{type:'application/octet-stream'})),/Choose a JPG/);
 console.log('Photo optimization checks passed: WebP output, bounded dimensions, image cleanup and invalid input rejection.');
}finally{globalThis.createImageBitmap=originalBitmap;globalThis.document=originalDocument}
