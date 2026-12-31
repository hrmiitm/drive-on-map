import {createPhotoRenderer} from './photo-render.js';
// Reuse the actual car and camera for a still preview. The CSS photo remains
// visible if WebGL isn't available or the browser is conserving bandwidth.
async function preview(){
  if(navigator.connection?.saveData)return;
  const host=document.querySelector('#preview');
  const renderer=await createPhotoRenderer(host,{cols:96,rows:221,frames:[]},new Uint16Array(),'car.glb');
  const a={local:true,id:'preview',n:17,seq:0,wide:true};
  const segment={a,b:a,dir:1,len:10};
  renderer.buffer([a]);
  function draw(){
    if(renderer.failed(a))return;
    if(!renderer.ready(a))return requestAnimationFrame(draw);
    renderer.draw({segment,t:0,offset:0,steer:0,km:0,view:0});
  }
  window.addEventListener('resize',draw);
  draw();
}
preview().catch(()=>document.querySelector('#preview').replaceChildren());
