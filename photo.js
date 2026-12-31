import {createPhotoRenderer} from './photo-render.js?v=2';
import {bindDrivingInput} from './driving-input.js';
import {Network,point,road,edge,distance,angle,closest,split,rad} from './tracks.js?v=2';
import {planner} from './planner.js?v=2';
import {requestedPoint} from './roads.js';

const $=s=>document.querySelector(s);
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
const net=new Network(),params=new URLSearchParams(location.search);
const picker=$('#picker'),loading=$('#loading'),notice=$('#notice');
const turnButtons={'-1':$('#left'),'1':$('#right')};
let returnCheck=null;
let guide=null,originalGuide=null;
const guidedAfter=s=>guide?.get(s.a.id+'/'+s.dir);
let mode=0,segment,origin,choices=[],queued=0,t=0,v=0,offset=0,lateral=0,steer=0;
let radius=100,last=0,rotation,dirty=true,bufferDirty=true,renderer,openMap;
let lastBuffer,frames=0,seconds=0,ready=false,history=[],lastSearch,waiting=false,lastMini=0,reverseDelay=0;
let mapData,miniBase,returnTrack;
const pos=()=>point(segment.a,segment.b,t);
function tell(text){
  if(notice.textContent!==text)notice.textContent=text;
  notice.hidden=!text;
}
function routeName(f){
  $('#road').textContent=road(f);
  $('#subtitle').textContent=f.local?(f.seq===1123901?'London':'Singapore'):f.date+' · '+(f.wide?'360°':'Forward only');
  if(window.drivePack)$('#credit').href='https://kartaview.org/details/'+f.seq+'/'+f.n;
  else $('#credit').href='credits.html?seq='+f.seq+'&n='+f.n;
  $('#lab').href='experimental.html?map=google&lat='+f.lat+'&lng='+f.lng;
}
function mini(){
  const ctx=$('#mini').getContext('2d'),p=pos();
  const xy=f=>[226+(f.lng-p.lng)*222640*Math.cos(p.lat*rad),144+(p.lat-f.lat)*222640];
  ctx.fillStyle='#151e2b';ctx.fillRect(0,0,452,266);
  if(mapData&&distance(p,mapData.originPoint)<800){
    const [x,y]=xy(mapData.originPoint);
    ctx.drawImage(miniBase,Math.round(x-740),Math.round(y-1000));
  }
  ctx.lineCap='round';ctx.lineJoin='round';
  function line(list,color,size){
    ctx.strokeStyle=color;ctx.lineWidth=size;ctx.beginPath();
    for(const f of list)ctx.lineTo(...xy(f));
    ctx.stroke();
  }
  for(const [seq,track] of net.tracks){
    if(seq===segment.a.seq)continue;
    for(const list of split(track.filter(f=>distance(f,p)<160&&(f.next||f.prev))))line(list,'#53667e',8);
  }
  const path=[p];
  let next=segment,ahead=segment.len*(1-t),usedTurn=false;
  for(let i=0;next&&i<150;i++){
    path.push(next.b);
    const branch=!usedTurn&&choices.find(c=>c.side===queued&&c.at===next.b);
    if(branch)usedTurn=true;
    next=guide?guidedAfter(next):branch?.next||edge(next.b,next.dir);
    if(next)ahead+=next.len;
  }
  line(path,'#111927',14);line(path,'#ffdb3e',7);
  $('#remaining').textContent=Math.round(ahead)+' m';
  ctx.save();ctx.translate(226,144);ctx.rotate(segment.heading);
  ctx.beginPath();ctx.moveTo(0,-23);ctx.lineTo(18,18);ctx.lineTo(0,10);ctx.lineTo(-18,18);ctx.closePath();
  ctx.fillStyle='white';ctx.strokeStyle='#141924';ctx.lineWidth=5;ctx.stroke();ctx.fill();ctx.restore();
}
// Load the detailed minimap only for the area currently being driven.
let activeBase;
const centers={};
async function updateBase(p){
  const city=Object.keys(centers).find(name=>distance(p,centers[name])<1300)??null;
  if(city===activeBase)return;
  activeBase=city;mapData=miniBase=null;
  if(!city)return;
  const path='data/'+city+'.json';
  try{
    const data=window.drivePack?.[path]??await fetch(path).then(r=>r.json());
    if(city!==activeBase)return;
    mapData=data;
    base(centers[city]);
    dirty=true;
  }catch{if(city===activeBase)activeBase=mapData=miniBase=null;} // The route still renders without a basemap.
}
function base(center){
  miniBase=document.createElement('canvas');miniBase.width=1480;miniBase.height=2000;
  const pen=miniBase.getContext('2d');
  mapData.originPoint=center;
  const draw=([x,y])=>pen.lineTo(740+2*(x+(mapData.origin[1]-center.lng)*111320*Math.cos(center.lat*rad)),1000+2*(y+(center.lat-mapData.origin[0])*111320));
  pen.fillStyle='#27303e';
  for(const poly of mapData.buildings){pen.beginPath();poly.slice(0,-2).forEach(draw);pen.fill();}
  pen.strokeStyle='#3f5066';pen.lineCap='round';
  for(const [a,b,w] of mapData.roads){pen.beginPath();draw(mapData.points[a]);draw(mapData.points[b]);pen.lineWidth=w*1.4;pen.stroke();}
}
function showChoices(){
  for(const [side,btn] of Object.entries(turnButtons)){
    const choice=choices.find(c=>c.side===+side);
    btn.hidden=!choice;
    if(choice){
      const txt=(side==='1'?'E  ↱ ':'Q  ↰ ')+road(choice.next.a)+' · '+Math.max(0,Math.round(choice.meters-t*segment.len))+' m';
      if(btn.textContent!==txt)btn.textContent=txt;
      btn.setAttribute('aria-pressed',String(queued===+side));
    }
  }
  $('#uturn').disabled=!returnTrack;
  $('#uturn').title=returnTrack?'Turn around (U)':'This track has no rear imagery. Hold Down to reverse.';
}
function select(side){
  if(!choices.some(c=>c.side===side))return;
  guide=null;queued=queued===side?0:side;bufferDirty=dirty=true;
}
function discover(){
  const p=pos();
  if(waiting||lastSearch&&distance(lastSearch,p)<Math.min(150,radius*.76))return;
  lastSearch=p;waiting=true;
  net.search(p,radius,()=>{bufferDirty=dirty=true;}).catch(()=>{}).finally(()=>{waiting=false;dirty=true;});
}
const pageChecks=new Set();
function extend(end,dir){
  const key=end.id+'/'+dir;
  if(window.drivePack||pageChecks.has(key))return;
  pageChecks.add(key);
  (async()=>{
    if(end.local)await net.search(end,100,()=>{bufferDirty=dirty=true;});
    if(!edge(end,dir)){
      await net.page(end.seq,Math.max(0,end.n+dir*10));
      bufferDirty=dirty=true;
    }
  })().catch(()=>pageChecks.delete(key));
}
function buffer(){
  bufferDirty=false;lastBuffer=pos();
  returnTrack=net.opposite(segment,pos());
  choices=net.turns(segment,Math.min(65,radius));
  if(!choices.some(c=>c.side===queued))queued=0;
  const list=[segment.a,segment.b];
  if(returnCheck)list.push(returnCheck.edge.a,returnCheck.edge.b);
  if(rotation)list.push(rotation.to.a,rotation.to.b);
  const back=history.at(-1)||edge(segment.dir===1?segment.a.prev:segment.a.next,segment.dir);
  const selected=choices.find(c=>c.side===queued);
  if(selected&&selected.meters-t*segment.len<=radius)list.push(selected.next.a,selected.next.b);
  if(back)list.push(back.a,back.b);
  let f=segment.b,d=segment.len*(1-t),cursor=segment;
  for(let k=0;k<100&&d<radius;k++){
    const turn=selected?.at===f?selected:null;
    const next=guide?guidedAfter(cursor):turn?.next||edge(f,segment.dir);
    if(guide&&!next)break;
    if(!next){if(d<Math.min(80,radius)&&v>0&&!selected)extend(f,segment.dir);break;}
    list.push(next.a,next.b);cursor=next;f=next.b;d+=next.len;
    if(turn)break;
  }
  for(const c of choices)if(c.meters<Math.min(radius,42)&&c.next.a.local)list.push(c.next.a,c.next.b);
  if(v<0){
    let cur=segment.a;
    for(let k=0;k<6;k++){
      cur=segment.dir===1?cur.prev:cur.next;
      if(!cur||distance(cur,pos())>radius)break;
      list.splice(3+k,0,cur);
    }
  }
  renderer.buffer(list);
  if(v!==0&&!window.drivePack&&(!segment.a.local||distance(origin.a,pos())>65))discover();
  routeName(segment.a);showChoices();mini();
}
function drive(start,r,plan=null){
  returnCheck=null;originalGuide=plan;
  guide=plan?new Map(plan.map((s,i)=>[s.a.id+'/'+s.dir,plan[i+1]||null])):null;
  radius=r;origin=start;segment=start;updateBase(start.a);
  t=v=offset=lateral=steer=queued=reverseDelay=0;history=[];rotation=null;lastSearch=null;
  tell('');renderer.retry();dirty=bufferDirty=true;ready=false;
  if(document.activeElement)document.activeElement.blur();
}
function turnAround(){
  if(!segment||!ready||rotation||picker.open)return;
  if(returnCheck){returnCheck=null;tell('');bufferDirty=dirty=true;return;}
  const opposite=net.opposite(segment,pos());
  if(!opposite){tell('No return photos nearby · Hold ↓ to reverse');return;}
  v=lateral=steer=0;
  returnCheck={edge:opposite,avoid:new Set()};
  bufferDirty=dirty=true;
}
function prepareReturn(){
  const target=returnCheck.edge;
  if(renderer.failed(target.a)||renderer.failed(target.b)){
    returnCheck.avoid.add(target.a.seq);
    const other=segment.a.wide?null:net.opposite(segment,pos(),returnCheck.avoid);
    if(other){returnCheck.edge=other;bufferDirty=true;return;}
    returnCheck=null;
    tell('No usable return photos · Hold ↓ to reverse');
    bufferDirty=dirty=true;
    return;
  }
  if(!isReady(target)){
    tell('Checking the return view… Press U to cancel.');
    return;
  }
  returnCheck=null;guide=null;queued=0;tell('');
  rotation={from:segment,to:target,angle:Math.PI,time:0,u:true};
  dirty=true;
}
function change(next,forward){
  if(forward){
    history.push(segment);
    if(history.length>250)history.shift();
  }else if(history.length)history.pop();
  const diff=angle(segment.heading,next.heading);
  if(segment.a.seq!==next.a.seq){
    rotation={from:segment,to:next,angle:diff,time:0,forward};
    v=0;queued=0;offset=0;
  }else{
    segment=next;t=forward?0:1;
    bufferDirty=true;
  }
  dirty=true;
}
const isReady=s=>renderer.ready(s.a)&&renderer.ready(s.b);
function move(dt){
  const braking=keys.handbrake||keys.reversing&&v>0||keys.accelerating&&v<0;
  if(braking){
    v=Math.sign(v)*Math.max(0,Math.abs(v)-dt*12);
    if(!v&&keys.reversing)reverseDelay=.38;
  }else if(keys.accelerating)v+=4.8*dt;
  else if(keys.reversing&&reverseDelay<=0)v-=3.6*dt;
  else v=Math.sign(v)*Math.max(0,Math.abs(v)-1.9*dt);
  reverseDelay=keys.reversing?Math.max(0,reverseDelay-dt):0;
  v=clamp(v,-6.4,16.7);
  const choice=choices.find(c=>c.side===queued);
  if(choice)v=Math.min(v,Math.sqrt(14+8*Math.max(0,choice.meters-segment.len*t-2)));
  const next=guide?guidedAfter(segment):choice?.at===segment.b?choice.next:edge(segment.b,segment.dir);
  const prev=history.at(-1)||(guide?null:edge(segment.dir===1?segment.a.prev:segment.a.next,segment.dir));
  if(next&&Math.abs(angle(segment.heading,next.heading))>.45)v=Math.min(v,Math.sqrt(18+9*segment.len*(1-t)));
  if(guide&&next&&next.a.seq!==segment.a.seq)v=Math.min(v,Math.sqrt(12+8*segment.len*(1-t)));
  if(!next)v=Math.min(v,Math.sqrt(15*segment.len*(1-t)));
  if(!prev)v=Math.max(v,-Math.sqrt(15*segment.len*t));
  const rate=keys.steering*Math.sign(v)*Math.min(Math.abs(v)*.48,2.6);
  lateral+=(rate-lateral)*(1-Math.exp(-dt*9));
  const x=offset+lateral*dt;
  offset=clamp(x,-1.85,1.85);
  if(offset!==x||!v)lateral=0;
  steer+=(lateral/2.65-steer)*(1-Math.exp(-dt*12));
  t=clamp(t+v*dt/segment.len,0,1);
  const forward=t>=1&&(v>0||keys.accelerating);
  const backward=t<=0&&(v<0||keys.reversing);
  if(forward||backward){
    const candidate=forward?next:prev;
    if(!candidate){
      v=0;
      if(guide&&forward){tell('Finish reached · R to replay or M for another route');return false;}
      if(guide&&backward){tell('Start of route · Drive forward or turn around');return false;}
      extend(forward?segment.b:segment.a,forward?segment.dir:-segment.dir);
      tell('End of available photos · Reverse or choose another route');
    }else if(!isReady(candidate)){
      v=0;bufferDirty=true;
      const failed=renderer.failed(candidate.a)||renderer.failed(candidate.b);
      tell(failed?'Photo unavailable · R to retry or choose Route':'Loading the next street photo…');
    }else{tell('');change(candidate,forward);}
  }else if(v)tell('');
  return braking;
}
function tick(time){
  const dt=last?clamp((time-last)/1000,0,.1):0;last=time;
  requestAnimationFrame(tick);
  if(!segment||picker.open)return;
  if(bufferDirty)buffer();
  if(!isReady(segment)){
    ready=false;
    const failed=renderer.failed(segment.a)||renderer.failed(segment.b);
    loading.hidden=false;
    const text=failed?'Photo unavailable. Press R to retry or choose Route.':'Loading street photos…';
    if(loading.textContent!==text)loading.textContent=text;
    return;
  }
  if(!ready){ready=dirty=true;loading.hidden=true;}
  if(returnCheck){prepareReturn();if(returnCheck)return;}
  if(!dirty&&!rotation&&!v&&!keys.accelerating&&!keys.reversing&&Math.abs(steer)<.002)return;
  dirty=false;
  let turn=0,spin=0,braking=false;
  if(rotation){
    const rot=rotation;
    rot.time+=dt;
    const progress=Math.min(1,rot.time/(rot.u?1.2:.88));
    const ease=progress*progress*(3-2*progress);
    spin=rot.angle*ease;turn=.5*Math.sin(Math.PI*ease)*Math.sign(rot.angle);
    if(progress===1){
      if(rot.u){t=rot.from.a.wide?1-t:0;offset*=-1;history=[];}
      else t=rot.forward?0:1;
      segment=rot.to;rotation=null;dirty=bufferDirty=true;spin=0;tell('');
    }
  }else braking=move(dt);
  if(!isReady(segment)){ready=false;return;}
  const km=Math.round(Math.abs(v)*3.6);
  renderer.draw({segment,t,offset,steer,km,view:mode,braking,turn,spin});
  if($('#speed').textContent!==String(km)){
    $('#speed').textContent=km;$('#dial').style.strokeDasharray=km*1.25+' 100';
  }
  const gear=v<0?'R':v>0?'D':'N';
  if($('#gear').textContent!==gear)$('#gear').textContent=gear;
  if(time-lastMini>95||!v){mini();showChoices();lastMini=time;}
  if(v){
    if(distance(lastBuffer,pos())>Math.min(18,radius*.35))bufferDirty=true;
    seconds+=dt;if(++frames===40){if(seconds>1.7)renderer.reduce();frames=seconds=0;}
  }
}
const cams=[...document.querySelectorAll('[data-camera]')];
function camera(i){mode=i;dirty=true;cams.forEach((btn,k)=>btn.setAttribute('aria-pressed',String(k===i)));}
const keys=bindDrivingInput({reset(){if(origin&&!picker.open)drive(origin,radius,originalGuide);},cycleCamera(){if(!picker.open)camera((mode+1)%3);}});
function choose(){
  if(!segment)return;
  returnCheck=null;tell('');v=lateral=steer=0;dirty=true;openMap(pos(),radius);
}
async function fullscreen(){
  if(!document.fullscreenEnabled)return;
  try{
    if(document.fullscreenElement)await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  }catch{tell('Fullscreen is unavailable in this browser.');}
}
async function start(){
  const json=async path=>window.drivePack?.[path]??(await fetch(path)).json();
  const [route,depth,local,london]=await Promise.all([json('robinson/route.json'),fetch(window.drivePack?.depth||'robinson/depth.bin').then(r=>r.arrayBuffer()),json('robinson/local.json'),window.drivePack?[]:json('london/local.json')]);
  net.add(local);net.add(london);
  centers.singapore=local[17];
  if(london.length)centers.london=london[20];
  renderer=await createPhotoRenderer($('#stage'),route,new Uint16Array(depth),window.drivePack?.model||'car.glb');
  openMap=window.drivePack?()=>{}:planner(net,drive);
  if(window.drivePack){
    $('#choose').hidden=true;
    $('#map').disabled=true;
    $('#map').style.opacity=1;
    $('#lab').hidden=true;
    $('#credit').href='https://kartaview.org/';
  }
  const action=(btn,fn)=>btn.onclick=()=>{btn.blur();fn();};
  cams.forEach((btn,i)=>action(btn,()=>camera(i)));
  action($('#uturn'),turnAround);action($('#choose'),choose);action($('#map'),choose);
  for(const [side,btn] of Object.entries(turnButtons))action(btn,()=>select(+side));
  if(!document.fullscreenEnabled)$('#full').hidden=true;
  action($('#full'),fullscreen);
  document.addEventListener('keydown',e=>{
    if(picker.open||e.repeat||e.altKey||e.metaKey||e.ctrlKey)return;
    const fn={u:turnAround,q:()=>select(-1),e:()=>select(1),m:choose,f:fullscreen}[e.key.toLowerCase()];
    if(fn)fn();
  });
  window.addEventListener('resize',()=>{renderer.resize();dirty=true;});
  document.addEventListener('visibilitychange',()=>{last=0;v=lateral=steer=0;dirty=true;});
  const request=requestedPoint(params);
  const first=params.get('city')==='london'&&london.length?london[0]:local[0];
  drive(edge(first,1),radius);
  requestAnimationFrame(tick);
  if(!request&&params.has("pick")&&!window.drivePack)openMap(first,radius);
  if(request&&!window.drivePack){
    const pin={lat:request[0],lng:request[1]};
    openMap(pin,radius);
  }
}
start().catch(err=>{console.error(err);loading.textContent='Drive could not start. Check your connection and enable WebGL, then reload.';});
