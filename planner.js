import {findRoute} from './routing.js';
import {edge,road,bearing,distance} from './tracks.js?v=2';
const $=s=>document.querySelector(s);
const city={home:[1.277718,103.848236],cross:[1.276382,103.847017],west:[51.500805,-.120579]};
const compass=h=>['N','NE','E','SE','S','SW','W','NW'][(Math.round(h*4/Math.PI)+8)%8];
export function planner(net,drive){
  const dialog=$('#picker'),status=$('#status'),go=$('#go'),flip=$('#flip'),coords=$('#coordinates');
  let goal=null,placing=false,plan=null;
  let map,overlay,pin,radius=100,selection,dir=1,request=0;
  function render(){
    plan=null;
    $('#finish-pin').setAttribute('aria-pressed',String(placing));
    $('#finish-pin').textContent=placing?'Click a finish point…':goal?'Move finish':'Set finish';
    $('#clear-finish').hidden=!goal&&!placing;
    const paths=net.around(pin,radius);
    if(!paths.some(x=>x.near.seq===selection))selection=paths[0]?.near.seq;
    if(!paths.length)selection=null;
    go.disabled=!selection;flip.disabled=true;
    $('#paths').replaceChildren();overlay.clearLayers();
    L.circle(pin,{radius,color:'#344661',dashArray:'5 6',fillOpacity:.07,weight:2}).addTo(overlay);
    let starting;
    for(const {near,segment,dist} of paths){
      const chosen=near.seq===selection;
      const select=()=>{if(!chosen){selection=near.seq;dir=1;render();}};
      const line=L.polyline(segment.map(f=>[f.lat,f.lng]),{color:chosen?'#172132':'#2861b8',weight:chosen?9:5,opacity:chosen?1:.78,bubblingMouseEvents:false}).addTo(overlay);
      line.on('click',event=>{
        const spot=event.latlng.wrap();
        if(placing){finish(spot);return;}
        lookup(spot,false,false,near.seq,chosen?dir:1);
      });
      if(chosen){
        if(!near.wide)dir=1;
        starting=edge(near,dir)||edge(dir===1?near.prev:near.next,dir);
        flip.disabled=!near.wide;
        go.disabled=!starting;
        L.polyline(line.getLatLngs(),{color:'#ffcb14',weight:5,interactive:false}).addTo(overlay);
        if(starting){
          const f=starting.a;
          L.circleMarker([f.lat,f.lng],{color:'#102133',fillColor:'#ffdd3e',radius:7,fillOpacity:1,interactive:false}).addTo(overlay);
          const head=starting.heading;
          const pt=[f.lat+Math.cos(head)*.00015,f.lng+Math.sin(head)*.00015/Math.cos(f.lat*Math.PI/180)];
          L.marker(pt,{interactive:false,icon:L.divIcon({className:'route-heading',iconSize:[22,22],html:'<div style="text-align:center;color:#101820;font-size:19px;line-height:22px;transform:rotate('+head+'rad)">▲</div>'})}).addTo(overlay);
        }
      }
      const btn=document.createElement('button');
      btn.setAttribute('aria-pressed',String(chosen));btn.onclick=select;
      const f=near.next?near:near.prev;
      const direction=chosen&&starting?starting.heading:bearing(f,f.next);
      btn.textContent=road(near)+' · '+compass(direction);
      const sub=document.createElement('small');
      sub.textContent=Math.round(dist)+' m from pin · '+(near.wide?'360°':'Forward only')+' · '+near.date.slice(0,4);
      btn.append(sub);$('#paths').append(btn);
    }
    L.circleMarker(pin,{color:'#fff',weight:2,fillColor:'#f34a42',radius:6,fillOpacity:1,interactive:false}).addTo(overlay);
    if(goal&&starting){
      plan=findRoute(net,starting,goal);
      L.circleMarker(goal,{fillColor:'#11aa81',fillOpacity:1,radius:8,color:'#fff',weight:3,interactive:false}).addTo(overlay);
      if(plan){
        const route=[plan[0].a,...plan.map(s=>s.b)];
        L.polyline(route.map(f=>[f.lat,f.lng]),{weight:7,color:'#07755e',interactive:false}).addTo(overlay);
        $('#planned').textContent=Math.round(plan.reduce((d,s)=>d+s.len,0))+' m to finish · follows the green route';
      }else{
        $('#planned').textContent='No connected path. Try another finish, start path or direction.';
        go.disabled=true;
      }
    }else $('#planned').textContent=placing?'Click a highlighted path to place your finish.':'';
    if(placing)go.disabled=true;
    go.onclick=()=>{if(!starting)return;request++;dialog.close();drive(starting,radius,plan);};
  }
  async function finish(spot){
    placing=false;goal=spot;render();
    if(plan)return;
    const id=++request;
    status.textContent='Checking photo paths near the finish…';
    try{
      await net.search(spot,radius,()=>{if(id===request)render();});
      if(id===request){status.textContent='';render();}
    }catch{if(id===request)status.textContent='Could not load additional photos.';}

  }
  async function lookup(pos,center=true,more=false,preferred=null,direction=1){
    if(center&&!preferred){goal=null;placing=false;}
    const id=++request;
    pin={lat:pos.lat,lng:pos.lng};selection=preferred;dir=direction;
    coords.value=pin.lat.toFixed(6)+', '+pin.lng.toFixed(6);
    if(center)map.setView(pin,radius===500?15:radius===100?17:18,{animate:false});
    for(const b of document.querySelectorAll('[data-radius]'))b.setAttribute('aria-pressed',String(+b.dataset.radius===radius));
    render();
    status.textContent=selection?'Ready to drive. Searching for more paths…':'Finding nearby street photos…';
    try{
      const update=()=>{if(request===id)render();};
      const found=await net.search(pin,radius,update,more);
      if(id!==request)return;
      render();
      status.textContent=selection?'Yellow marks your path. Other paths are blue.':'No connected photos here. Move the pin or increase the radius.';
      if(!more&&found.length>5){
        const btn=document.createElement('button');btn.textContent='More paths';btn.onclick=()=>lookup(pin,false,true,selection,dir);status.append(' ',btn);
      }
    }catch(err){
      if(id===request)status.textContent=selection?'Showing available paths. Online search is unavailable.':'Could not reach the photo service. Retry or choose Robinson Road.';
    }
  }
  function open(pos,r=100){
    goal=null;placing=false;radius=r;dialog.showModal();
    if(!map){
      map=L.map('planner',{attributionControl:true,zoomControl:true,worldCopyJump:true});
      map.attributionControl.setPrefix(false);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'}).addTo(map);
      overlay=L.layerGroup().addTo(map);
      map.on('click',e=>placing?finish(e.latlng.wrap()):lookup(e.latlng.wrap(),false));
    }
    map.invalidateSize();lookup(pos);
  }
  $('#close').onclick=()=>dialog.close();
  dialog.onclose=()=>{request++;document.activeElement.blur();};
  $('#finish-pin').onclick=()=>{placing=!placing;goal=null;render();};
  $('#clear-finish').onclick=()=>{goal=null;placing=false;render();};
  flip.onclick=()=>{dir=-dir;render();};
  for(const [id,[lat,lng]] of Object.entries(city))$('#'+id).onclick=()=>lookup({lat,lng});
  for(const btn of document.querySelectorAll('[data-radius]'))btn.onclick=()=>{radius=+btn.dataset.radius;lookup(pin,true,false,selection,dir);};
  $('#pin-form').onsubmit=e=>{
    e.preventDefault();
    const value=coords.value.trim().replace(/%2C/ig,',');
    const pair=value.match(/!3d(-?[\d.]+)!4d(-?[\d.]+)/)||value.match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
    if(!pair||!(Math.abs(+pair[1])<=85&&Math.abs(+pair[2])<=180)){status.textContent='Use latitude, longitude or a full Maps link with coordinates.';return;}
    lookup({lat:+pair[1],lng:+pair[2]});
  };
  return open;
}
