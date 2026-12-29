// Swept near-plane clearance. Transform the full camera boom into box space
// so a thin wall cannot be skipped even when the endpoint is beyond it.
export function boxHit(origin, end, box, pad) {
  const cx=box.x??(box.minX+box.maxX)/2, cz=box.z??(box.minZ+box.maxZ)/2;
  const hw=(box.hw??(box.wid??(box.maxX-box.minX))/2)+pad;
  const hd=(box.hd??(box.len??(box.maxZ-box.minZ))/2)+pad;
  if(Math.abs(origin.x-cx)>hw+hd+Math.abs(end.x-origin.x) ||
     Math.abs(origin.z-cz)>hw+hd+Math.abs(end.z-origin.z))return 1;
  const cos=box.cos??Math.cos(box.yaw||0),sin=box.sin??Math.sin(box.yaw||0);
  const x=origin.x-cx,z=origin.z-cz,dx=end.x-origin.x,dz=end.z-origin.z;
  let near=0,far=1;
  function slab(start,d,lo,hi){
    if(Math.abs(d)<1e-8) return start>=lo && start<=hi;
    const a=(lo-start)/d,b=(hi-start)/d;
    near=Math.max(near,Math.min(a,b));
    far=Math.min(far,Math.max(a,b));
    return near<=far;
  }
  if(!slab(x*cos-z*sin,dx*cos-dz*sin,-hw,hw)||
     !slab(x*sin+z*cos,dx*sin+dz*cos,-hd,hd)||
     !slab(origin.y,end.y-origin.y,(box.y??0)-pad,(box.maxY??((box.y??0)+(box.h??5)))+pad))return 1;
  return near;
}

export function railLimit(pos,rail,pad){
  const lat=(pos.x-rail.cx)*rail.nx+(pos.z-rail.cz)*rail.nz;
  const excess=Math.abs(lat)-Math.max(.5,rail.halfW-pad);
  if(excess>0 && (lat>0?rail.wallR:rail.wallL)){
    pos.x-=Math.sign(lat)*excess*rail.nx;
    pos.z-=Math.sign(lat)*excess*rail.nz;
  }
}

export function cameraGuard(){
  let scale=1;
  return function protect(pos,pose,st,mode,world,dt,reset,boxes,gridHeight,roof,pad){
    if(world==='wip_circuit')return;
    const bumper=mode==='bumper';
    const rail=world==='shuto'?st._camRoad:st.cameraRail;
    const originalX=pos.x,originalZ=pos.z;
    if(rail)railLimit(pos,rail,pad);
    const base=st.prevRoadYValid?st.prevGroundY:pose.y;
    const floor=(x,z)=>world==='gridmap'?gridHeight(x,z).y:
      base+(x-pose.x)*(st.gradeX||0)+(z-pose.z)*(st.gradeZ||0);
    const pivot={x:pose.x,y:pose.y+1.26,z:pose.z};
    // Check crests between the target and the eye as well as the eye itself.
    const steps=world==='gridmap'?12:1;
    for(let i=1;i<=steps;i++){
      const t=i/steps,x=pivot.x+(pos.x-pivot.x)*t,z=pivot.z+(pos.z-pivot.z)*t;
      pos.y=Math.max(pos.y,pivot.y+(floor(x,z)+pad+.14-pivot.y)/t);
    }
    let limit=1;
    if(boxes)for(const box of boxes)limit=Math.min(limit,boxHit(pivot,pos,box,pad));
    scale=reset?limit:Math.min(limit,scale+(1-scale)*(-Math.expm1(-5*dt)));
    pos.x=pivot.x+(pos.x-pivot.x)*scale;
    pos.z=pivot.z+(pos.z-pivot.z)*scale;
    pos.y=pivot.y+(pos.y-pivot.y)*scale;
    const dist=Math.hypot(pos.x-pivot.x,pos.z-pivot.z);
    // Lift over the roof when a wall forces the eye inside the car footprint.
    if(bumper){
      const inset=Math.hypot(originalX-pos.x,originalZ-pos.z);
      if(inset>.03)pos.y=Math.max(pos.y,pose.y+1.32);
    } else if(dist<3.35)pos.y=Math.max(pos.y,pose.y+2.45-.45*Math.max(0,dist-2));
    if(rail?.isTunnel)pos.y=Math.min(pos.y,rail.y+(rail.roof??roof)-pad-.12);
  };
}
