import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import '../vendor/three.min.js';
import {compile,locate,startPose,spots,driveR10,road} from '../js/tracks/r10/road.js';
import {annotate,pavement} from '../js/tracks/r10/pavement.js';
import {indexScenery,scenery} from '../js/tracks/r10/scenery.js';

const data=JSON.parse(readFileSync(new URL('../js/tracks/r10/kagoshima.json',import.meta.url)));
const ns=compile(data);
annotate(data,ns);indexScenery(data,ns);
test('R10 anchors, distance, direction, 370 m Torigoe tunnel',()=>{
  let last=-1;
  for(const key of ['加治木駅前','東岩原','森南','宮島北','白銀橋北口','池島','脇元','竜ヶ水','仙巌園前','鶴丸城跡前','照国神社前']){
    const i=data.names[key];
    assert.ok(i>last,key);
    last=i;
  }
  assert.equal(last,ns.length-1);
  assert.ok(Math.abs(ns[last].dist-23780)<50);
  assert.ok(Math.abs(ns.filter(n=>n.tunnel).length*2-370)<5);
  for(const spot of spots){
    const q=startPose(data,ns,spot.id),p=q.branch===undefined?ns[q.index]:ns.school.rows[q.branch],r=locate(ns,0,q.x,q.z);
    assert.equal(r.k,q.index);
    assert.ok((r.mid-r.lat)*q.dir>r.island+1.3 && Math.abs(r.lat)<p.hw-1.3);
    assert.ok((Math.sin(q.yaw)*p.tx+Math.cos(q.yaw)*p.tz)*spot.dir>.99);
  }
});

test('R10 lane continuity, marker widths and contact across both carriageways',()=>{
  for(const [i,n] of ns.entries()){
    assert.ok(n.hw*Math.abs(n.kap)<.95 && Math.abs(n.slope)<.08,'curve '+i);
    if(i){
      const p=ns[i-1];
      assert.ok(n.dist>p.dist && Math.abs(n.hw-p.hw)<.27 && Math.abs(n.island-p.island)<.25,'taper '+i);
    }
    for(const side of [-1,1]){
      const width=(n.hw-side*n.mid-n.island-n.verge)/(side<0?n.f:n.b);
      assert.ok(width>=2.979,'lane '+i);
      const d=side*(n.hw-n.verge-width*.5);
      const q=locate(ns,i,n.x+n.nx*d,n.z+n.nz*d);
      assert.ok(Math.abs(d-q.lat)<.03 && Math.abs(n.y-(n.fall||0)*(Math.hypot(d,.65)-.65)-q.y)<.015,'projection '+i);
    }
  }
});

const tiles=new Map(data.terrain.map(row=>[row[0]*1024+row[1],row]));
function ground(x,z){
  const u=Math.floor(x/256),v=Math.floor(z/256),row=tiles.get(u*1024+v);
  const i=Math.floor(x/16),j=Math.floor(z/16),a=x/16-i,b=z/16-j;
  const k=2+17*(j-16*v)+i-16*u;
  return (a+b<1 ? row[k]*(1-a-b)+row[k+1]*a+row[k+17]*b :
    row[k+18]*(a+b-1)+row[k+1]*(1-b)+row[k+17]*(1-a))/10;
}
test('R10 DEM triangles stay below the deck including the tunnel portals',()=>{
  for(const [i,n] of ns.entries()){
    for(let j=-10;j<=10;j++){
      const d=n.hw*j/10;
      assert.ok(ground(n.x+n.nx*d,n.z+n.nz*d)<n.y-.1,'terrain '+i);
    }
  }
});

test('R10 generated bridge piers, poles, tunnel and signs leave the road clear',()=>{
  const chunk=new THREE.Group();
  chunk.userData.lights=[];
  const sink={quad(){}};
  const B=Object.fromEntries(['road','solid','wall','elevation','paint','leaves','lamp','terrain'].map(k=>[k,sink]));
  const ctx={ns,chunk,B,ground,board(){},parts:{box(){},beam(){}},res:{lights:[new THREE.MeshBasicMaterial()]}};
  for(let i=0;i<ns.length-1;i++){
    const p=ns[i];
    const box=(x,y,d,w,h)=>{
      if(y-h/2>3.5||y+h/2<.05)return;
      assert.ok(Math.abs(x)-w/2>=p.hw-.1||Math.abs(x-p.mid)+w/2<=p.island+.01,'obstacle '+i+' '+x);
    };
    pavement(ctx,i,box);scenery(ctx,i,box);
  }
  assert.equal(chunk.userData.lights.filter(m=>!m.userData.crossTraffic).length,2*data.signals.length);
  assert.equal(chunk.userData.lights.filter(m=>m.userData.crossTraffic).length,junctions.length*2);
});

test('R10 endpoints stop outward travel and permit a return',()=>{
  road.nodes=ns;
  for(const dir of [-1,1]){
    road.index=dir>0?ns.length-1:0;
    const p=ns[road.index],s={x:p.x,z:p.z,yaw:0,vx:dir*22*p.tx,vz:dir*22*p.tz};
    const step=()=>driveR10(s,()=>{},()=>{},1/240);
    step();
    assert.ok(Math.hypot(s.vx,s.vz)<.01&&Math.hypot(s.x-p.x,s.z-p.z)>2.59);
    s.vx=-dir*p.tx;s.vz=-dir*p.tz;
    step();assert.ok(Math.hypot(s.vx,s.vz)>.99);
  }
});

import {branchLimits,endOfArm,junctions,resolveMouth} from '../js/tracks/r10/aira.js';
import {section,surface} from '../js/tracks/r10/airaMesh.js';
import {signalColour} from '../js/tracks/r10/world.js';

test('Aira road mesh and tyre contact agree across all three junctions',()=>{
  for(const spec of junctions){
    const center=ns[data.names[spec.name]],site=center.site;
    assert.ok(center.island===0&&center.lane<=3.32);
    for(let s=-60;s<=60;s+=.25){
      const n=section(ns,site,s);
      for(const d of [-n.hw,-4,-.6,0,.6,4,n.hw]){
        const [x,y,z]=surface(n,d),q=locate(ns,site.index+Math.round(s/2),x,z);
        assert.ok(Math.abs(q.lat-d)<.02&&Math.abs(q.y-y)<.003,'surface '+s);
        assert.ok(ground(x,z)<y-.08,'terrain '+s);
      }
    }
    for(const side of [-1,1]){
      const atStop=section(ns,site,site.stop[side<0?0:1]);
      assert.ok(atStop.pocket>=2.95&&atStop.lane>=2.98);
      assert.ok(Math.abs(atStop.s)-Math.abs(site.cross[side<0?0:1])>2.5);
    }
  }
});

test('Aira branch mouths clear the lane and stop at visible bollards',()=>{
  for(const spec of junctions)for(const side of [-1,1]){
    const site=ns[data.names[spec.name]].site,arm=site.arms[side<0?0:1];
    function test(u,s){
      const hits=[];
      const q={cx:0,cz:0,nx:1,nz:0,dist:site.origin+s,lat:side*(site.half+u),hw:site.half};
      resolveMouth(site,q,(_x,_z,nx,nz,lat,limit)=>hits.push([nx,nz,lat-limit]));
      return hits;
    }
    for(let u=-1;u<13;u+=.25){
      const [a,b]=branchLimits(arm,u);
      assert.ok(test(u,(a+b)/2).every(([,,d])=>d<=-2.49),'open mouth '+u);
    }
    const [a,b]=branchLimits(arm,endOfArm);
    const closed=test(endOfArm,(a+b)/2).some(([nx,,d])=>nx===side&&d>=-.001);
    assert.equal(closed,!(site.school&&side>0));
    for(const s of branchLimits(arm,7))assert.ok(test(7,s).some(([,,d])=>Math.abs(d)<.01));
  }
});

test('Aira opposing movements have two all-red clearance intervals',()=>{
  let both=0;
  for(let i=0;i<670;i++){
    const a=signalColour(i/10,false),b=signalColour(i/10,true);
    assert.ok(a===2||b===2);
    if(a===2&&b===2)both++;
  }
  assert.equal(both,40);
});

import {sites} from '../js/tracks/r10/frontage.js';
test('Aira parking bays clear the road, branch mouths and nearby buildings',()=>{
  const labels=ns.flatMap(n=>(n.buildings||[]).map(b=>b.label).filter(Boolean));
  assert.equal(new Set(labels).size,16);
  for(const label of ['薩摩蒸氣屋','セブン-イレブン','Honda Cars 鹿児島北 姶良店'])assert.ok(labels.includes(label));
  // Test overlapping discs covering each parked body against footprint edges.
  function overlaps(coords,x,z,radius){
    let inside=false;
    for(let k=0,j=coords.length-2;k<coords.length;j=k,k+=2){
      const a=coords[k],b=coords[k+1],u=coords[j]-a,v=coords[j+1]-b;
      const t=Math.max(0,Math.min(1,((x-a)*u+(z-b)*v)/(u*u+v*v||1)));
      if(Math.hypot(x-a-t*u,z-b-t*v)<radius)return true;
      if((z<b)!==(z<b+v)&&x<a+(z-b)*u/v)inside=!inside;
    }
    return inside;
  }
  for(const [name,layout] of Object.entries(sites)){
    const pivot=data.names[name],{site}=ns[pivot];
    const buildings=ns.slice(pivot-48,pivot+49).flatMap(n=>n.buildings||[]);
    for(const [x,start,count] of layout.rows)for(let j=0;j<count;j++){
      const s=start+(j+.5)*2.57,n=section(ns,site,s);
      assert.ok(Math.abs(x)>n.hw+n.walk+2);
      for(const u of [-1,1]){
        const d=x+u*1.1;
        const [lo,hi]=branchLimits(site.arms[x<0?0:1],Math.abs(d)-n.hw);
        assert.ok(s<lo-1.1||s>hi+1.1);
        for(const {coords} of buildings)
          assert.ok(!overlaps(coords,n.x+n.nx*d,n.z+n.nz*d,1.1),name+' '+s);
      }
    }
  }
});

import {deck} from '../js/tracks/r10/schoolRoad.js';
test('Aira school street contact, map clearance, return pose and signed end stop',()=>{
  const {rows,index,model}=ns.school;
  assert.equal(model.campus.length,4);
  for(const [x,z] of model.boundary)assert.ok(ground(x,z)<model.level-.1);
  assert.ok(rows.at(-1).dist>310);
  for(const [i,n] of rows.entries()){
    for(let k=-4;k<=4;k++){
      const [x,y,z]=deck(n,n.hw*k/4),q=locate(ns,index,x,z);
      if(i>0)assert.ok(q.branch!==undefined,'branch '+i);
      assert.ok(Math.abs(y-q.y)<.004,'height '+i);
      assert.ok(ground(x,z)<y-.04,'terrain '+i);
      assert.ok(Math.abs(q.slope)<.055,'grade '+i);
      if(i>0&&k!==0)assert.ok(q.lat*k>0);
    }
  }
  road.nodes=ns;road.index=index;
  const end=rows.at(-1),s={x:end.x,z:end.z,vx:end.tx*14,vz:end.tz*14,yaw:Math.atan2(end.tx,end.tz)};
  driveR10(s,()=>{},()=>{},1/240);
  assert.ok(Math.hypot(s.vx,s.vz)<.01&&Math.hypot(end.x-s.x,end.z-s.z)>2.6);
});

import {setback} from '../js/tracks/r10/schoolRoad.js';
test('Aira school buildings clear both sidewalks, including between vertices',()=>{
  const {index,rows,model}=ns.school;
  const footprints=ns.slice(index-147,index+148).flatMap(n=>(n.buildings||[]).map(b=>b.coords));
  for(const ring of model.houses)footprints.push(setback(rows,ring.flat()));
  for(const poly of footprints){
    for(let k=0,j=poly.length-2;k<poly.length;j=k,k+=2){
      const x=poly[k],z=poly[k+1],dx=poly[j]-x,dz=poly[j+1]-z;
      const length2=dx*dx+dz*dz||1;
      for(const n of rows){
        const u=Math.min(1,Math.max(0,((n.x-x)*dx+(n.z-z)*dz)/length2));
        assert.ok(Math.hypot(n.x-x-u*dx,n.z-z-u*dz)>5.64,'setback at '+n.dist);
      }
    }
  }
});
