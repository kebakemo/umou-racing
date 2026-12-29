import test from 'node:test';
import assert from 'node:assert/strict';
import { applyPlane, followRoad, verticalSpeed } from '../js/physics/road.js';
import { bowlSurface } from '../js/tracks/bowl.js';
import { boxHit, cameraGuard, railLimit } from '../js/graphics/clearance.js';
function car(yaw=0){return {x:0,y:0,z:0,vx:0,vz:0,roadPitch:0,roadRoll:0,yaw};}
function close(a,b,eps=1e-8){assert.ok(Math.abs(a-b)<eps,a+' vs '+b)}
test('flat driving is unchanged by surface projection',()=>{
  const s=car(.7);
  s.vx=2;s.vz=31;
  applyPlane(s,0,0,1/240,16);
  assert.deepEqual([s.vx,s.vz,s.normalY,verticalSpeed(s)],[2,31,1,0]);
});
test('uphill, reverse and across a compound slope',()=>{
  for(let i=0;i<360;i+=5){
    const s=car(i*Math.PI/180);
    followRoad(s,0,1,1,0,.4,-.08,1/240,16);
    close(-Math.tan(s.roadPitch),.4*Math.cos(s.yaw)-.08*Math.sin(s.yaw));
    close(Math.tan(s.roadRoll)/Math.cos(s.roadPitch),-.08*Math.cos(s.yaw)-.4*Math.sin(s.yaw));
    close(s.vz,-9.81*.4/(240*(1+.16+.0064)));
    s.vx=10;s.vz=2;close(verticalSpeed(s),0);
    s.vz=-10;close(verticalSpeed(s),-4.8);
  }
});
test('no slope force on unloaded wheels',()=>{
  const s=car();s.contactScale=0;
  applyPlane(s,.4,-.15,1/240,16);
  close(s.vx,0);close(s.vz,0);
});
test('skidpad surface and derivative agree through crest, fade and runoff',()=>{
  const h=(x,z)=>bowlSurface(x,z)?.y??0, e=.0001;
  for(let r=91;r<=147;r+=.5)for(const theta of [.1,.45,1.57]){
    const x=r*Math.cos(theta),z=r*Math.sin(theta),g=bowlSurface(x,z);
    close((h(x+e,z)-h(x-e,z))/(2*e),g?.slopeX??0,1e-5);
    close((h(x,z+e)-h(x,z-e))/(2*e),g?.slopeZ??0,1e-5);
  }
});
test('thin rotated barriers are detected even past the camera endpoint crossing',()=>{
  const a={x:0,y:1,z:0},b={x:0,y:1,z:10};
  const box={x:0,z:5,hw:2,hd:.03,yaw:.71,maxY:4};
  assert.ok(boxHit(a,b,box,.45)<.45);
  assert.equal(boxHit({...a,y:6},{...b,y:6},box,.45),1);
  close(boxHit(a,b,{minX:-1,maxX:1,minZ:5,maxZ:6},.5),.45);
});
test('one-sided rail preserves ramp exits',()=>{
  const p={x:7,z:0},r={cx:0,cz:0,nx:1,nz:0,halfW:6,wallL:true,wallR:false};
  railLimit(p,r,.6);close(p.x,7);
  p.x=-7;railLimit(p,r,.6);close(p.x,-5.4);
});
test('camera retracts immediately but releases gradually',()=>{
  const protect=cameraGuard(),s=car(),p={x:0,y:2,z:6};
  const guard=boxes=>protect(p,s,s,'chase','docks',1/60,false,boxes,null,5.6,.5);
  guard([{minX:-1,maxX:1,minZ:4,maxZ:5}]);close(p.z,3.5);
  p.z=6;guard([]);assert.ok(p.z>3.5&&p.z<4);
});
test('negative elevation and tunnel roof',()=>{
  const protect=cameraGuard(),s=car(),p={x:0,y:8,z:-6};
  s.y=-9;s._camRoad={cx:0,cz:0,nx:1,nz:0,halfW:6,y:-9,isTunnel:true};
  protect(p,s,s,'orbit','shuto',1/60,true,null,null,5.6,.5);
  assert.ok(p.y<-4&&p.y>-9);
});
