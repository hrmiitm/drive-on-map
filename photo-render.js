import {photoTexture} from './imagery.js';
import * as T from './three.module.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';

// Each ring samples rays around the travel axis. Stereo disparity gives
// the radius of the surface in metres. The two calibrated cameras see the
// same vertex from different directions, so both textures follow the mesh.
function streetSurface({cols,rows}) {
  const points=[], indices=[];
  for(let j=0;j<rows;j++) for(let i=0;i<cols;i++){
    const a = i*2*Math.PI/cols;
    points.push(Math.cos(a),Math.sin(a),j ? Math.sinh(5.8-j*.04) : 100000);
    if(j>0){
      const k=j*cols+i, l=j*cols+(i+1)%cols;
      indices.push(k,l,l-cols,k,l-cols,k-cols);
    }
  }
  const shape=new T.BufferGeometry();
  shape.setAttribute('position',new T.Float32BufferAttribute(points,3));
  shape.setIndex(indices);
  const uniforms={};
  for (const k of ['start','end','spin','wide','A','B','t','baseline','lean','look','pitch','height','focal','aspect']){
    uniforms[k]={value:null};
  }
  uniforms.A.value=new T.Matrix3(); uniforms.B.value=new T.Matrix3();
  const surface=new T.Mesh(shape, new T.ShaderMaterial({
    uniforms,side:T.DoubleSide,depthWrite:false,depthTest:false,
    vertexShader:`
      uniform mat3 A,B;
      uniform float spin,wide,t,baseline,lean,look,pitch,height,focal,aspect;
      attribute float disparity;
      varying vec2 uvA,uvB;
      varying float weight;
      vec2 pano(vec3 ray){
        return vec2(.5+atan(ray.x,ray.z)/3.141593,.5-atan(ray.y,length(ray.xz))*.63662);
      }
      void main(){
        float delta=max(disparity*.01,.025);
        // A forward-facing camera cannot show the sides behind it. Bound
        // parallax near the screen edges on long gaps between flat photos.
        if(wide<.5)delta=clamp(delta,.025,max(.025,position.z*.36));
        vec3 r1=vec3(position.xy,position.z+delta);
        vec3 r2=position;
        uvA=pano(A*r1);
        uvB=pano(B*r2);
        float valid=smoothstep(.02,.14,min(uvB.x,1.-uvB.x))*smoothstep(.17,.213,uvB.y)*smoothstep(.04,.115,1.-uvB.y)*smoothstep(0.,.3,(B*r2).z);
        float center=.44+.14*smoothstep(.2,3.,position.z);
        float startMix=center-.18+(.94-center+.18)*(1.-valid);
        weight=smoothstep(startMix,mix(.989,center+.18,valid),t)*valid;
        if(wide>.5){
          uvA.x=.25+uvA.x*.5+spin;
          uvB.x=.25+uvB.x*.5+spin;
        }else{
          uvA=vec2(.5,.391)+vec2(.432,-.561)*r1.xy/max(.05,r1.z);
          uvB=vec2(.5,.391)+vec2(.432,-.561)*r2.xy/max(.05,r2.z);
          float border=min(min(uvB.x,1.-uvB.x),min(uvB.y,1.-uvB.y));
          weight=smoothstep(.30,.78,t)*smoothstep(0.,.08,border);
        }
        vec3 p=(A*(1.-t)+B*t)*mix(r1,r2,t);
        p.xy+=vec2(-lean,height-2.32)*delta/baseline;
        p.xz=mat2(cos(look),sin(look),-sin(look),cos(look))*p.xz;
        p.yz=mat2(cos(pitch),sin(pitch),-sin(pitch),cos(pitch))*p.yz;
        gl_Position=vec4(p.x*focal/aspect,-p.y*focal,0.,p.z);
      }`,
    fragmentShader:`
      uniform sampler2D start,end;
      varying vec2 uvA,uvB;
      varying float weight;
      void main(){
        vec3 a=texture2D(start,uvA).rgb;
        vec3 b=texture2D(end,uvB).rgb;
        gl_FragColor=vec4(mix(a,b,weight),1.);
      }`
  }));
  surface.renderOrder=-1;
  surface.frustumCulled=false;
  return surface;
}

function contactShadow(){
  const image=document.createElement('canvas');
  image.width=image.height=128;
  const ctx=image.getContext('2d');
  const fade=ctx.createRadialGradient(64,64,17,64,64,64);
  fade.addColorStop(0,'#000d');fade.addColorStop(.46,'#0009');fade.addColorStop(1,'#0000');
  ctx.fillStyle=fade;ctx.fillRect(0,0,128,128);
  const mesh=new T.Mesh(new T.PlaneGeometry(4.1,7.1),
    new T.MeshBasicMaterial({map:new T.CanvasTexture(image),depthWrite:false,transparent:true}));
  mesh.rotation.x=-Math.PI/2;
  return mesh;
}

function finishCar(car,vehicle) {
  const lamps=new T.MeshBasicMaterial({color:0xff3626});
  const black=new T.MeshStandardMaterial({color:0x101621,roughness:.36,metalness:.25});
  const metal=new T.MeshStandardMaterial({color:0x999ea2,roughness:.25,metalness:.45});
  const red=new T.MeshStandardMaterial({color:0x590608,roughness:.28});
  const mesh=(geo,material,x,y,z)=>{
    const m=new T.Mesh(geo,material); m.position.set(x,y,-z);car.add(m);return m;
  };
  const plate=document.createElement('canvas');
  plate.width=512;plate.height=128;
  const ctx=plate.getContext('2d');
  ctx.fillStyle='#0b1017';ctx.fillRect(0,0,512,128);
  ctx.strokeStyle='#99a2ad';ctx.lineWidth=5;ctx.strokeRect(6,6,500,116);
  ctx.font='bold 87px sans-serif';ctx.textAlign='center';ctx.fillStyle='#f2f3ee';ctx.fillText('SD  77',256,94);
  const label=new T.CanvasTexture(plate);label.colorSpace=T.SRGBColorSpace;
  mesh(new T.BoxGeometry(.52,.14,.055),black,0,.525,2.177);
  mesh(new T.PlaneGeometry(.51,.133),new T.MeshBasicMaterial({map:label}),0,.525,2.208).rotation.y=Math.PI;
  for(const sign of [-1,1]){
    for(const [h,r,mat] of [[.797,.047,black],[.799,.034,red],[.816,.013,lamps],[.778,.007,lamps]]){
      const line=new T.CatmullRomCurve3([[.31,h,2.129],[.57,h+.008,2.078],[.77,h+.025,2.027],[.831,h+.058,1.968]].map(([x,y,z])=>new T.Vector3(sign*x,y,-z)));
      mesh(new T.TubeGeometry(line,16,r,8,false),mat,0,0,mat===lamps?.062:mat===red?.018:0);
    }
    mesh(new T.TorusGeometry(.066,.013,8,24),metal,sign*.618,.413,2.072);
    mesh(new T.CircleGeometry(.066,24),black,sign*.618,.413,2.069).rotation.y=Math.PI;
  }
  mesh(new T.BoxGeometry(.68,.035,.02),black,0,.817,2.136);
  mesh(new T.BoxGeometry(.66,.012,.021),lamps,0,.817,2.139);
  mesh(new T.BoxGeometry(.084,.053,.025),metal,0,.743,2.179);
  // Darken the rear glass and give the bodywork a clear-coat highlight.
  vehicle.traverse(m=>{
    if(!m.isMesh)return;
    m.material.metalness=.19;
    m.material.roughness=.51;
    m.material.color.setRGB(1.2,.57,.52);
    m.material.onBeforeCompile=shader=>{
      shader.vertexShader='varying vec3 localPos;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nlocalPos=position;');
      shader.fragmentShader='varying vec3 localPos;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
        if(localPos.y>.61 && localPos.y<1.825 && abs(localPos.x)<.508+.042*(localPos.y-.65) && localPos.z>.998){
          outgoingLight=mix(vec3(.014,.024,.038),vec3(.075,.106,.145),smoothstep(.61,1.68,localPos.y));
          outgoingLight+=.015*step(.94,fract(localPos.y*10.));
        }
        #include <opaque_fragment>`);
    };
  });
  return braking=>lamps.color.setHex(braking?0xffead1:0xff3526);
}

export async function createPhotoRenderer(host,route,depth,asset){
  const renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(48,1,.1,120);
  host.append(renderer.domElement);
  const surface=streetSurface(route),u=surface.material.uniforms;
  const {cols,rows,frames}=route;
  const slices=frames.slice(1).map((_,i)=>new T.BufferAttribute(depth.subarray(i*cols*rows,(i+1)*cols*rows),1));
  const car=new T.Group(),light=new T.DirectionalLight(0xfff3e5,2.1);
  light.position.set(-5,10,5);
  scene.add(surface,light,new T.HemisphereLight(0xf0f7ff,0x91959e,1.9),car);
  const model=new GLTFLoader().loadAsync(asset);
  const loader=new T.TextureLoader(), textures=new Map(), loading=new Set(), errors=new Map();
  let queue=[],wanted=new Set();
  function pump(){
    while(queue.length&&loading.size<3){
      const f=queue.shift();
      if(textures.has(f.id)||loading.has(f.id)||errors.has(f.id))continue;
      loading.add(f.id);
      const job=f.local?loader.loadAsync((f.seq===1123901?'london/':'robinson/wide/')+f.n+'.jpg'):photoTexture(f).then(bitmap=>new T.Texture(bitmap));
      job.then(texture=>{
        if(!wanted.has(f.id)){texture.image.close?.();texture.dispose();return;}
        texture.needsUpdate=true;
        texture.generateMipmaps=false;
        texture.minFilter=T.LinearFilter;
        if(f.wide)texture.wrapS=T.RepeatWrapping;
        renderer.initTexture(texture);
        textures.set(f.id,texture);
      }).catch(()=>errors.set(f.id,true)).finally(()=>{loading.delete(f.id);pump();});
    }
  }
  function buffer(list){
    queue=[...new Set(list.filter(Boolean))].slice(0,8);
    wanted=new Set(queue.map(f=>f.id));
    for(const [id,tex] of textures)if(!wanted.has(id)){tex.dispose();tex.image.close?.();textures.delete(id);}
    pump();
  }
  const fallback=new T.BufferAttribute(new Uint16Array(cols*rows),1);
  const points=surface.geometry.attributes.position;
  const fillGeneric=d=>{
    for(let j=0;j<points.count;j++){
      const x=points.getX(j),y=points.getY(j);
      fallback.array[j]=Math.round(d*100*Math.max(.023,Math.abs(x)/13,y/2.32));
    }
    fallback.needsUpdate=true;
  };
  const vehicle=(await model).scene;
  vehicle.rotation.x=-Math.PI/2;
  car.add(vehicle,contactShadow());
  const brakeLights=finishCar(car,vehicle);
  let last=-1,scale=1;
  function resize(){
    const w=host.clientWidth||innerWidth,h=host.clientHeight||innerHeight;
    camera.aspect=w/h;
    renderer.setPixelRatio(Math.min(devicePixelRatio,Math.sqrt(1320000/(w*h)))*scale);
    renderer.setSize(w,h,false);
  }
  resize();
  return {
    resize,
    reduce(){if(scale>.7){scale*=.82;resize();}},
    buffer,
    ready:f=>textures.has(f.id),
    failed:f=>errors.has(f.id),
    retry(){errors.clear();},
    draw({segment,t,offset,steer,km,view,braking,turn=0,spin=0}){
      const {a,b,dir,len}=segment;
      const index=a.local&&a.seq===8342345&&dir===1&&a.n<27?a.n:-1;
      if(segment!==last){
        if(index>=0){
          surface.geometry.setAttribute('disparity',slices[index]);
          u.A.value.set(...frames[index].a);u.B.value.set(...frames[index].b);
        }else{
          fillGeneric(len);surface.geometry.setAttribute('disparity',fallback);
          u.A.value.identity();u.B.value.identity();
        }
        u.baseline.value=len;
        u.wide.value=a.wide?1:0;
        last=segment;
      }
      u.start.value=textures.get(a.id);u.end.value=textures.get(b.id);
      u.spin.value=(dir===-1?.5:0)+spin/(2*Math.PI);
      const driver=view===2, close=view===1;
      offset*=Math.min(1,camera.aspect/1.26);
      const height=driver?1.82:close?1.94:2.39;
      const back=close?6.45:8.1;
      const pitch=driver?.04:close?.084:.08;
      const lean=offset*(driver?.85:close?.62:.38);
      const look=steer*.024;
      camera.fov=(driver?45:close?43:47)+km*.031;
      camera.updateProjectionMatrix();
      u.t.value=t;u.pitch.value=pitch;u.look.value=look;
      u.height.value=height;u.lean.value=lean;
      u.focal.value=camera.projectionMatrix.elements[5];
      u.aspect.value=camera.aspect;
      camera.position.set(lean,height,0);
      camera.rotation.set(-pitch,-look,0,'YXZ');
      car.visible=!driver;
      brakeLights(braking);
      car.position.set(offset,0,-back);
      car.rotation.set(braking?-.018:0,Math.PI-steer*.13-turn,steer*.028,'YXZ');
      renderer.render(scene,camera);
    }
  };
}
