import {streetLightField} from './lighting.js';
import {loadFinishes} from './finish.js';
import {road,compile,startPose,spots} from './road.js';
import {batch,resources,panels,point} from './materials.js';
import {pavement,annotate} from './pavement.js';
import {relief} from './relief.js';
import {indexScenery,scenery} from './scenery.js';
import {fittings} from '../structures.js';

export const routeGroup=new THREE.Group();
routeGroup.visible=false;
const chunks=new Map(),size=128;
let sky,data,res,land,loading,lastKey;
async function prepare(scene){
  const response=await fetch(new URL('./kagoshima.json',import.meta.url));
  if(!response.ok)throw Error('国道10号 '+response.status);
  const map=await response.json();
  const ns=compile(map);
  annotate(map,ns);indexScenery(map,ns);
  res=resources(map);
  sky=await loadFinishes(routeGroup,res.materials);
  const mid=Math.round((map.names['森南']+map.names['姶良小入口'])/2);
  res.field=streetLightField(ns[mid],res.materials);
  land=relief(routeGroup,map,res.materials.terrain);
  road.nodes=ns;road.places=Object.entries(map.names).sort((a,b)=>a[1]-b[1]);
  scene.add(routeGroup);
  data=map;
}
function makeChunk(k){
  const ns=road.nodes,chunk=new THREE.Group(),parts=fittings(chunk);
  chunk.userData.lights=[];
  const B=Object.fromEntries(Object.entries(res.materials).map(([name,m])=>[name,batch(chunk,m)]));
  const ctx={ns,B,res,board:panels(B,res),chunk,parts,ground:land.ground};
  for(let i=k*size;i<Math.min((k+1)*size,ns.length-1);i++){
    const p=ns[i],yaw=Math.atan2(p.tx,p.tz);
    const box=(x,h,d,w,height,depth,col)=>parts.box(...point(p,x,h,d),w,height,depth,col,yaw);
    pavement(ctx,i,box);scenery(ctx,i,box);
  }
  for(const b of Object.values(B))b.finish();
  parts.build();
  // r128 disables frustum culling on instanced batches by default. Bound the
  // actual fittings once so the rear view and the shadow camera can each
  // reject entire sections without per-instance work on the render loop.
  for(const mesh of chunk.children){
    if(!mesh.isInstancedMesh)continue;
    if(ns.slice(k*size,(k+1)*size).some(n=>n.district))res.field.fixtures(mesh.material);
    const bounds=new THREE.Box3(),m=new THREE.Matrix4(),part=new THREE.Box3();
    mesh.geometry.computeBoundingBox();
    for(let j=0;j<mesh.count;j++){
      mesh.getMatrixAt(j,m);
      bounds.union(part.copy(mesh.geometry.boundingBox).applyMatrix4(m));
    }
    mesh.geometry.boundingSphere=bounds.getBoundingSphere(new THREE.Sphere());
    mesh.frustumCulled=true;
  }
  chunks.set(k,chunk);routeGroup.add(chunk);
}
function stream(){
  const key=Math.floor(road.index/size);
  if(lastKey===key)return;
  for(const [k,g] of chunks){
    g.visible=Math.abs(key-k)<=4;
    if(Math.abs(key-k)<=5)continue;
    g.traverse(m=>{
      m.geometry?.dispose();
      if(m.isInstancedMesh){m.material.dispose();m.dispose?.()}
    });
    routeGroup.remove(g);chunks.delete(k);
  }
  for(let k=Math.max(key-4,0);k<=key+4&&k*size<road.nodes.length-1;k++){
    if(!chunks.has(k))makeChunk(k);
  }
  lastKey=key;
}

export async function loadR10(scene,id,onStep){
  onStep?.({pct:16,detail:'国道10号の線形と標高を読み込み中',step:'1/2'});
  if(!data){
    loading??=prepare(scene).finally(()=>{loading=null});
    await loading;
  }
  onStep?.({pct:65,detail:'車線・交差点・沿道を生成中',step:'2/2'});
  const pose=startPose(data,road.nodes,id);
  road.index=pose.index;road.branch=pose.branch;road.dir=pose.dir;road.spawn=spots.some(s=>s.id===id)?id:'kajiki';
  stream();
  return pose;
}
function navigation(){
  const {nodes,index,dir,places}=road,n=nodes[index];
  const distance=dir>0?nodes.at(-1).dist-n.dist:n.dist;
  const dest=dir>0?'照国神社前':'加治木駅前';
  const [next,i]=(dir>0?places.find(([,j])=>j>index):places.findLast(([,j])=>j<index))||[dest,index];
  const m=Math.round(Math.abs(nodes[i].dist-n.dist)/5)*5;
  const main=document.getElementById('r10-route'),sub=document.getElementById('r10-next');
  const a='国道10号　'+dest+' 方面',b=distance<9?'区間終点 ・ 折り返し':next+'　'+(m<1000?m+' m':(m/1000).toFixed(1)+' km');
  if(road.branch!==undefined){
    const path=nodes.school.rows,d=path[road.branch].dist;
    const fromRoad=dir>0?'姶良小学校方面':'国道10号方面';
    const info=(dir>0?'走行区間の終点':'姶良小入口')+'　'+5*Math.round((dir>0?path.at(-1).dist-d:d)/5)+' m';
    if(main&&main.textContent!==fromRoad)main.textContent=fromRoad;
    if(sub&&sub.textContent!==info)sub.textContent=info;
    return;
  }
  if(main&&main.textContent!==a)main.textContent=a;
  if(sub&&sub.textContent!==b)sub.textContent=b;
}
// Two seconds of all-red clearance in both transitions.
export function signalColour(t,crossTraffic){
  if(crossTraffic)return t<41?2:t<62?0:t<65?1:2;
  return t<36?0:t<39?1:2;
}
export function updateR10(camera,scene,now,timeOfDay='day'){
  if(!data||!routeGroup.visible)return;
  if(sky){sky.position.copy(camera.position);sky.visible=timeOfDay==='day'}
  res.field.level.value=timeOfDay==='night'?1:timeOfDay==='dusk'?.43:0;
  res.materials.leaves.emissiveIntensity=timeOfDay==='day'?9:timeOfDay==='dusk'?3:.55;
  stream();land.update(camera,scene);navigation();
  for(const g of chunks.values())for(const m of g.userData.lights){
    const t=(now/1000+m.userData.signalPhase)%67;
    m.material=res.lights[signalColour(t,m.userData.crossTraffic)];
  }
}
