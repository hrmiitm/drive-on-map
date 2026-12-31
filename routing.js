import {edge,distance,angle} from './tracks.js?v=2';

// Shortest path through camera positions. Track changes need both proximity
// and compatible headings. A penalty discourages unnecessary changes.
export function findRoute(network,first,goal){
  if(!first)return null;
  const key=s=>s.a.id+'/'+s.dir;
  const open=new Map(),best=new Map(),parent=new Map();
  const candidates=[...network.nodes.values()].filter(p=>p.next||p.prev);
  const nearest=candidates.reduce((d,p)=>Math.min(distance(p,goal),d),Infinity);
  if(nearest>35)return null;
  function push(segment,prev,cost){
    if(!segment)return;
    const k=key(segment);
    const length=cost+segment.len;
    if((best.get(k)??Infinity)<=length)return;
    best.set(k,length);parent.set(k,prev);
    open.set(k,{segment,length,priority:length+distance(segment.b,goal)});
  }
  push(first,null,0);
  let reached=null,cost=Infinity;
  while(open.size){
    let cur;
    for(const node of open.values())if(!cur||node.priority<cur.priority)cur=node;
    const {segment:s,length,priority}=cur;
    if(priority>cost)break;
    open.delete(key(s));
    const gap=distance(s.b,goal);
    if(gap<=nearest+3&&length+gap*2<cost){
      reached=s;cost=length+gap*2;
    }
    push(edge(s.b,s.dir),s,length);
    for(const p of candidates){
      if(p.seq===s.a.seq||Math.abs(p.lat-s.b.lat)>.00012)continue;
      const join=distance(p,s.b);
      if(join>12)continue;
      for(const dir of [1,-1]){
        const n=edge(p,dir);if(!n)continue;
        const delta=Math.abs(angle(s.heading,n.heading));
        if(delta>2.35||delta<.65)continue;
        push(n,s,length+join+23);
      }
    }
  }
  if(!reached)return null;
  const path=[];
  for(let s=reached;s;s=parent.get(key(s)))path.push(s);
  return path.reverse();
}
