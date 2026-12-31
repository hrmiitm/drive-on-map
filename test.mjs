import assert from 'node:assert/strict';
import {readFileSync, existsSync, statSync} from 'node:fs';
import vm from 'node:vm';
import {Network,edge,distance,road} from './tracks.js';
import {findRoute} from './routing.js';
const load=path=>JSON.parse(readFileSync(path,'utf8'));
const network=new Network(),local=load('robinson/local.json');
network.add(local);
assert.equal(local.length,65);
for(const photo of local)assert.ok(existsSync('robinson/wide/'+photo.n+'.jpg'));
const {frames,rows,cols}=load('robinson/route.json');
assert.equal(statSync('robinson/depth.bin').size,(frames.length-1)*rows*cols*2);
const first=edge(network.tracks.get(8342345)[0],1);
const turns=network.turns(first);
assert.deepEqual(turns.map(c=>c.side).sort(),[-1,1]);
for(const turn of turns){
  assert.ok(distance(turn.at,turn.next.a)<13);
  assert.equal(network.opposite(turn.next,turn.next.a).b,turn.next.a);
}
for(const n of [1726,1748]){
  const goal=network.tracks.get(8358329).find(f=>f.n===n);
  const plan=findRoute(network,first,goal);
  assert.equal(plan.at(-1).b,goal);
  assert.ok(plan.some(step=>step.a.seq!==first.a.seq));
}
assert.equal(findRoute(network,first,{lat:0,lng:0}),null);
assert.equal(network.around({lat:0,lng:0},500).length,0);
const london=load('london/local.json');
network.add(london);
assert.equal(london.length,39);
assert.equal(road(london[0]),'Westminster Bridge');
assert.equal(road(london.at(-1)),'Parliament Square');
const bridge=findRoute(network,edge(london[0],1),london.at(-1));
assert.equal(bridge.length,london.length-1);
assert.ok(bridge.reduce((d,s)=>d+s.len,0)>520);
for(const f of london){
  assert.equal(f.wide,false);
  assert.ok(f.local&&statSync('london/'+f.n+'.jpg').size>10000);
}
assert.match(readFileSync('index.html','utf8'),/href="play.html\?city=london"/);
const base='https://hrmiitm.github.io/drive-on-map/';
const elements={};
vm.runInNewContext(readFileSync('setup.js','utf8'),{
  document:{querySelector:q=>elements[q]??={addEventListener(){}}},location:{href:base},URL,URLSearchParams
});
const source=elements['#bookmarklet'].href;
assert.ok(source.startsWith('javascript:'));
for(const [href,lat] of [
  ['https://www.google.com/maps/place/Office/@1.27,103.84,17z/data=!3d1.27804!4d103.84833','1.27804'],
  ['https://maps.google.com/?q=40.73,-73.9','40.73'],
  ['https://www.google.co.uk/maps/@51.5,-0.12,3a,75y,215h,88t','51.5'],
  ['https://www.google.com/maps/@-33.123,18.246,15z','-33.123'],
  ['https://www.google.com/maps/place/example/@51.51,-0.13,3a,75y,90h,90t/data=!3d51.5!4d-0.12','51.51'],
  ['https://www.google.com/maps/search/?api=1&query=91,200',null],
  ['https://www.google.com/maps/',null]
]){
  let dest;
  vm.runInNewContext(decodeURIComponent(source.slice(11)),{URL,URLSearchParams,location:{href,assign:u=>dest=new URL(u)}});
  assert.equal(dest.origin+dest.pathname,base+'play.html');
  assert.equal(dest.searchParams.get('lat'),lat);assert.equal(dest.searchParams.get('pick'),'1');
}
// Missing photos on one forward-only track should leave another option.
const mock=new Network();
const pair=(seq,lat,lng,increment,year)=>[0,1].map(n=>({
  id:seq+'-'+n,seq,n,lat,lng:lng+increment*n,date:String(year),wide:false
}));
mock.add([...pair(1,51,0,.00015,2018),...pair(2,51,.00016,-.00015,2018),...pair(3,51,.00017,-.00015,2013)]);
const out=edge(mock.tracks.get(1)[0],1);
assert.equal(mock.opposite(out,out.b).a.seq,2);
assert.equal(mock.opposite(out,out.b,new Set([2])).a.seq,3);
assert.equal(mock.opposite(out,out.b,new Set([2,3])),null);
const {api}=await import('./imagery.js');
const items=[1,1,2,3,4,5,6,7,8,9,10].map((sequenceId,i)=>({
  autoImgProcessingResult:'BLURRED',visibility:'public',id:100+i,sequenceId,
  sequenceIndex:i,lat:1,lng:103+i*.00001,shotDate:'2023',imageProcUrl:'https://cdn.kartaview.org/pr:sharp/sample'
}));
items[2].visibility='private';
items[3].autoImgProcessingResult='PENDING';
items[4].imageProcUrl='https://example.com/other';
const originalFetch=globalThis.fetch;
try{
  globalThis.fetch=async()=>Response.json({status:{apiCode:600},result:{data:items}});
  const paths=await api('near',{lat:1,lng:103,radius:100});
  assert.deepEqual(paths.map(f=>f.seq),[1,5,6,7,8,9,10]);
}finally{globalThis.fetch=originalFetch;}
console.log('Passed asset, junction, U-turn, finish, coverage and bookmarklet checks.');
