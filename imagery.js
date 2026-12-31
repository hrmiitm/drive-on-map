// Only public, processed photo records are eligible for a route.
const source='https://api.kartaview.org/2.0/photo/';
const safeUrl=url=>typeof url==='string'&&url.startsWith('https://cdn.kartaview.org/pr:sharp/');
function frame(p){
  if(p.autoImgProcessingResult!=='BLURRED'||p.visibility!=='public')return;
  const wide=p.projection==='SPHERE';
  const images=(wide?[p.imageProcUrl]:[p.imageLthUrl,p.imageProcUrl]).filter(safeUrl);
  if(!images.length||!/^\d+$/.test(p.id)||!/^\d+$/.test(p.sequenceId))return;
  const f={id:String(p.id),seq:+p.sequenceId,n:+p.sequenceIndex,wide,images,
    date:String(p.shotDate||'').slice(0,10),lat:+p.lat,lng:+p.lng,heading:+p.heading||0};
  if(!Number.isFinite(f.n)||!(Math.abs(f.lat)<=90&&Math.abs(f.lng)<=180))return;
  return f;
}

export async function api(action,p){
  const near=action==='near';
  const params=near?{lat:(+p.lat).toFixed(6),lng:(+p.lng).toFixed(6),radius:p.radius}:
    {sequenceId:p.seq,page:Math.floor(p.n/100)+1};
  const response=await fetch(source+'?'+new URLSearchParams({...params,itemsPerPage:100}),
    {signal:AbortSignal.timeout(26000),credentials:'omit',referrerPolicy:'no-referrer'});
  if(!response.ok)throw Error('Photo search returned '+response.status);
  const body=await response.json();
  if(+body.status?.apiCode!==600)throw Error('KartaView search unavailable');
  const frames=body.result.data.map(frame).filter(Boolean);
  if(!near)return frames.filter(f=>f.seq===p.seq).sort((a,b)=>a.n-b.n);
  const score=f=>f.distance*.5-25*Number(f.wide)-1.2*(Number(f.date.slice(0,4))||2015);
  for(const f of frames)f.distance=111320*Math.hypot(f.lat-p.lat,(f.lng-p.lng)*Math.cos(p.lat*Math.PI/180));
  const first=[],rest=[],bins=new Set();
  for(const f of frames.filter(f=>f.distance<=p.radius).sort((a,b)=>score(a)-score(b))){
    const bin=[Math.round(f.heading/45)%8,Math.round((f.lat-p.lat)*1500),Math.round((f.lng-p.lng)*1500)].join('/');
    (bins.has(bin)?rest:first).push(f);bins.add(bin);
  }
  // Several shots of the same trip may surround a single pin. Spend
  // each path slot on a distinct sequence, keeping its best-ranked shot.
  const trips=new Set();
  return [...first,...rest].filter(f=>{
    if(trips.has(f.seq))return false;
    trips.add(f.seq);
    return true;
  }).slice(0,12);
}

// Crop the central 90 degrees vertically, keeping the whole 360° horizon.
// Decode full panoramas one at a time to limit peak memory on phones.
let decoding=Promise.resolve();
async function decode(blob,wide){
  const options={imageOrientation:wide?'from-image':'flipY',resizeWidth:wide?3072:1280,resizeQuality:'medium'};
  const bitmap=await createImageBitmap(blob,options);
  if(!wide&&bitmap.width>400)return bitmap;
  try{
    const w=bitmap.width,h=bitmap.height;
    const canvas=document.createElement('canvas');
    canvas.width=2496;canvas.height=624;
    canvas.getContext('2d').drawImage(bitmap,0,h/4,w,h/2,0,0,2496,624);
    return canvas;
  }finally{bitmap.close();}
}
export async function photoTexture(f){
  for(const url of f.images){
    try{
      const response=await fetch(url,{signal:AbortSignal.timeout(28000),credentials:'omit',referrerPolicy:'no-referrer'});
      if(!response.ok)continue;
      const data=await response.blob();
      if(data.size>20000000||data.size<256)continue;
      const job=decoding.then(()=>decode(data,f.wide));
      decoding=job.catch(()=>{});
      return await job;
    }catch{ /* A missing thumbnail can still have a full processed photo. */ }
  }
  throw Error('No processed image available');
}
