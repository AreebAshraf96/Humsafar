/** Browser-only upload optimization. Never sends documents to a third party. */
export async function photoToWebP(file:File):Promise<File>{
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size===0||file.size>5*1024*1024)throw new Error('Choose a JPG, PNG, or WebP image up to 5 MB.');
 if(typeof createImageBitmap!=='function')return file;
 const image=await createImageBitmap(file);
 try{
  if(image.width<64||image.height<64)throw new Error('Choose a larger, readable photo.');
  if(image.width*image.height>60000000)throw new Error('This photo is too large to process safely. Choose a smaller image.');
  const ratio=Math.min(1,2400/Math.max(image.width,image.height)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.width*ratio));canvas.height=Math.max(1,Math.round(image.height*ratio));
  const context=canvas.getContext('2d');if(!context)return file;context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(image,0,0,canvas.width,canvas.height);
  const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/webp',.94));
  if(!blob||blob.type!=='image/webp'||blob.size>5*1024*1024)return file;
  return new File([blob],file.name.replace(/\.[^.]+$/,'')+'.webp',{type:'image/webp',lastModified:file.lastModified});
 }finally{image.close()}
}
