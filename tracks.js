import {api} from './imagery.js';
export const rad=Math.PI/180;
export const distance=(a,b)=>111320*Math.hypot(a.lat-b.lat,(a.lng-b.lng)*Math.cos(a.lat*rad));
export const bearing=(a,b)=>Math.atan2((b.lng-a.lng)*Math.cos(a.lat*rad),b.lat-a.lat);
export const angle=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
export const point=(a,b,t)=>({lat:a.lat+(b.lat-a.lat)*t,lng:a.lng+(b.lng-a.lng)*t});
export function road(f){
  if(f.seq===8342345 && f.n<=33)return f.n<4?'Anson Road':'Robinson Road';
  if(f.seq===8358329 && f.n>=1724&&f.n<=1754)return 'Maxwell Road';
  if(f.seq===1123901 && f.n>=640 && f.n<=678){
    if(f.n<654)return 'Westminster Bridge';
    return f.n<666?'Bridge Street':'Parliament Square';
  }
  return 'Track '+f.seq;
}
export function edge(a,dir){
  if(!a)return null;
  const b=dir===1?a.next:a.prev;
  if(!b||dir<0&&(!a.wide||!b.wide))return null;
  return {a,b,dir,len:distance(a,b),heading:bearing(a,b)};
}
export function closest(list,p){
  return list.reduce((best,f)=>!best||distance(p,f)<distance(p,best)?f:best,null);
}
export function split(list){
  const parts=[];
  for(const f of list){
    if(!parts.length||parts.at(-1).at(-1).next!==f)parts.push([]);
    parts.at(-1).push(f);
  }
  return parts.filter(x=>x.length>1);
}
export class Network {
  tracks=new Map();
  pages=new Map();
  nodes=new Map();
  add(frames){
    const affected=new Set();
    for(const f of frames){
      if(this.nodes.has(f.id)||f.seq===8342345&&f.n===34)continue;
      this.nodes.set(f.id,f);
      if(!this.tracks.has(f.seq))this.tracks.set(f.seq,[]);
      this.tracks.get(f.seq).push(f);affected.add(f.seq);
    }
    for(const seq of affected){
      const track=this.tracks.get(seq).sort((a,b)=>a.n-b.n);
      let prev=null;
      for(const f of track){
        f.prev=f.next=null;
        if(prev&&f.n-prev.n<8&&distance(prev,f)<1.6)continue;
        if(prev&&f.n-prev.n<=8&&distance(prev,f)<39&&prev.wide===f.wide){
          prev.next=f;f.prev=prev;
        }
        prev=f;
      }
    }
  }
  page(seq,n){
    const key=seq+'/'+Math.floor(n/100);
    if(!this.pages.has(key)){
      const job=api('path',{seq,n}).then(rows=>this.add(rows)).catch(err=>{this.pages.delete(key);throw err;});
      this.pages.set(key,job);
    }
    return this.pages.get(key);
  }
  async search(p,radius,changed,more=false){
    const avail=await api('near',{lat:p.lat,lng:p.lng,radius});
    const tasks=avail.slice(0,more?9:5).map(async f=>{await this.page(f.seq,f.n);changed();});
    const done=await Promise.allSettled(tasks);
    if(done.length&&done.every(x=>x.status==='rejected'))throw Error('No photo tracks could be loaded. Try again.');
    return avail;
  }
  around(p,radius){
    const options=[];
    for(const list of this.tracks.values()){
      const clean=list.filter(f=>f.prev||f.next);
      const near=closest(clean,p);
      if(near&&distance(near,p)<=radius){
        const segment=split(clean).find(a=>a.includes(near));
        if(segment)options.push({near,segment,dist:distance(p,near)});
      }
    }
    return options.sort((a,b)=>(a.dist-(a.near.local?14:0))-(b.dist-(b.near.local?14:0)));
  }
  // Join only close, intersecting tracks. Estimate turn direction over a
  // few metres to avoid treating GPS jitter as an intersection.
  opposite(current,place,avoid=new Set()){
    if(current.a.wide)return edge(current.b,-current.dir);
    let result=null,score=Infinity;
    for(const list of this.tracks.values()){
      for(const f of list){
        if(f.seq===current.a.seq||!f.next||avoid.has(f.seq))continue;
        const d=distance(place,f);
        if(d>18)continue;
        const target=edge(f,1);
        const delta=Math.abs(angle(current.heading+Math.PI,target.heading));
        if(delta>.56)continue;
        const rank=d+delta*10+Math.abs(Number(current.a.date.slice(0,4))-Number(f.date.slice(0,4)))*3;
        if(rank<score){
          result=target;
          score=rank;
        }
      }
    }
    return result;
  }
  turns(current,max=60){
    const found=new Map();
    let step=current,along=0;
    while(step&&along<=max){
      const end=step.b;
      for(const [seq,list] of this.tracks){
        if(seq===current.a.seq)continue;
        const p=closest(list,end);
        if(!p||distance(p,end)>13)continue;
        for(const dir of [1,-1]){
          const next=edge(p,dir);
          if(!next)continue;
          const delta=angle(step.heading,next.heading);
          if(Math.abs(delta)<.74||Math.abs(delta)>2.35)continue;
          const side=Math.sign(delta);
          const score=distance(p,end)+Math.abs(Math.abs(delta)-Math.PI/2)*4+along*.09-(p.local?3:0);
          if(!found.has(side)||found.get(side).score>score)
            found.set(side,{next,score,delta,side,at:end,meters:along+step.len});
        }
      }
      along+=step.len;
      step=edge(end,current.dir);
    }
    return [...found.values()];
  }
}
