export async function testAira(){
 const {road,locate}=await import('../js/tracks/r10/road.js');
 const {createSimContext}=await import('../tests/physics.js');
 const {stepPhysicsCore}=await import('../js/physics/dynamics.js');
 const ns=road.nodes,results=[];
 for(const dir of [1,-1])for(const kmh of [30,50]){
   const c=createSimContext({tireCompound:'street'}),s=c.state;
   c.world.activeWorld='r10';
   const begin=ns.findIndex(n=>n.signal==='森南')-35,end=ns.findIndex(n=>n.signal==='宮島北')+38;
   const limit=dir>0?end:begin;
   road.index=dir>0?begin:end;
   const p=ns[road.index],speed=kmh/3.6;
   const offset=n=>-dir*(n.hw-n.verge-(n.lane||3.25)/2);
   const d=offset(p);
   Object.assign(s,{x:p.x+p.nx*d,z:p.z+p.nz*d,y:p.y,physY:p.y,prevRoadYValid:false,
     yaw:Math.atan2(dir*p.tx,dir*p.tz),vx:dir*speed*p.tx,vz:dir*speed*p.tz,
     wheelOmega:Array(4).fill(speed/c.carParams.wheelRadius)});
   let peak=0,air=0,vmin=kmh,vmax=kmh;
   for(let j=0;j<18000&&(limit-road.index)*dir>0;j++){
     const n=ns[road.index+dir*5],dx=n.x+n.nx*offset(n)-s.x,dz=n.z+n.nz*offset(n)-s.z;
     const err=Math.atan2(dx,dz)-s.yaw,v=Math.hypot(s.vx,s.vz);
     c.inputs.autopilotSteer=Math.max(-1,Math.min(1,1.12*Math.sin(err)-.145*s.yawRate));
     c.inputs.sliderThrottle=Math.min(.72,Math.max(0,.07+(speed-v)*.4));
     stepPhysicsCore(c,1/240);
     const q=locate(ns,road.index,s.x,s.z);
     peak=Math.max(peak,Math.abs(q.lat-offset(ns[road.index])));
     if(s.airborne)air++;
     vmin=Math.min(vmin,v*3.6);vmax=Math.max(vmax,v*3.6);
   }
   if(road.index!==limit||!(peak<.7&&air===0&&vmin>kmh*.75&&vmax<kmh*1.15)){
     throw Error('Aira run '+JSON.stringify({dir,kmh,at:road.index,limit,peak,air,vmin,vmax}));
   }
   results.push({dir,kmh,peak:+peak.toFixed(3),air});
 }
 return results;
}
