export async function testAira(){
 const {road,locate}=await import('../js/tracks/r10/road.js');
 const {createSimContext}=await import('../tests/physics.js');
 const {stepPhysicsCore}=await import('../js/physics/dynamics.js');
 const ns=road.nodes,results=[];
 const school=ns.school.index;
 for(const [segment,track,begin,end,look] of [
   ['mori',ns,ns.findIndex(n=>n.signal==='森南')-35,ns.findIndex(n=>n.signal==='宮島北')+38,5],
   ['school',ns,school-48,school+76,5],
   ['branch',ns.school.rows,14,ns.school.rows.length-15,10]
 ])for(const dir of [1,-1])for(const kmh of (track===ns?[30,50]:[25])){
   const position=()=>track===ns?road.index:road.branch;
   const c=createSimContext({tireCompound:'street'}),s=c.state;
   c.world.activeWorld='r10';

   const limit=dir>0?end:begin;
   const start=dir>0?begin:end;
   road.index=track===ns?start:school;
   road.branch=track===ns?undefined:start;
   const p=track[start],speed=kmh/3.6;
   const offset=n=>track!==ns?-dir*1.63:-dir*(n.hw-n.verge-(n.lane||3.25)/2);
   const d=offset(p);
   Object.assign(s,{x:p.x+p.nx*d,z:p.z+p.nz*d,y:p.y,physY:p.y,prevRoadYValid:false,
     yaw:Math.atan2(dir*p.tx,dir*p.tz),vx:dir*speed*p.tx,vz:dir*speed*p.tz,
     wheelOmega:Array(4).fill(speed/c.carParams.wheelRadius)});
   let peak=0,air=0,vmin=kmh,vmax=kmh;
   for(let j=0;j<18000&&(limit-position())*dir>0;j++){
     const n=track[position()+dir*look],dx=n.x+n.nx*offset(n)-s.x,dz=n.z+n.nz*offset(n)-s.z;
     const err=Math.atan2(dx,dz)-s.yaw,v=Math.hypot(s.vx,s.vz);
     c.inputs.autopilotSteer=Math.max(-1,Math.min(1,1.12*Math.sin(err)-.145*s.yawRate));
     c.inputs.sliderThrottle=Math.min(.72,Math.max(0,.07+(speed-v)*.4));
     stepPhysicsCore(c,1/240);
     const q=locate(ns,road.index,s.x,s.z);
     peak=Math.max(peak,Math.abs(q.lat-offset(track[position()])));
     if(s.airborne)air++;
     vmin=Math.min(vmin,v*3.6);vmax=Math.max(vmax,v*3.6);
   }
   if(position()!==limit||!(peak<.7&&air===0&&vmin>kmh*.75&&vmax<kmh*1.15)){
     throw Error('Aira run '+JSON.stringify({segment,dir,kmh,at:position(),limit,peak,air,vmin,vmax}));
   }
   results.push({segment,dir,kmh,peak:+peak.toFixed(3),air});
 }
 // Cross the oblique join in both directions under power, starting in
 // the junction mouth or on the side street. Neither rail may stop the car.
 const p=ns.school.rows[0];
 for(const dir of [1,-1]){
   const c=createSimContext({tireCompound:'street'}),s=c.state,speed=5;
   c.world.activeWorld='r10';
   road.index=school;
   road.branch=dir===1?undefined:8;
   const x=p.x-dir*(p.tx*8+p.nx*1.5),z=p.z-dir*(p.tz*8+p.nz*1.5);
   const {y}=locate(ns,school,x,z);
   Object.assign(s,{x,z,y,physY:y,prevRoadYValid:false,yaw:Math.atan2(dir*p.tx,dir*p.tz),
     vx:dir*speed*p.tx,vz:dir*speed*p.tz,wheelOmega:Array(4).fill(speed/c.carParams.wheelRadius)});
   let air=0;
   for(let j=0;j<720;j++){
     const v=Math.hypot(s.vx,s.vz);
     c.inputs.sliderThrottle=Math.min(.72,Math.max(0,.07+(speed-v)*.4));
     stepPhysicsCore(c,1/240);
     if(s.airborne)air++;
   }
   const travel=dir*((s.x-x)*p.tx+(s.z-z)*p.tz);
   if(!(travel>12&&air===0&&(road.branch!==undefined)===(dir===1)))
     throw Error('School join '+JSON.stringify({dir,travel,air,branch:road.branch}));
   results.push({segment:'join',dir,travel:+travel.toFixed(2),air});
 }
 return results;
}
