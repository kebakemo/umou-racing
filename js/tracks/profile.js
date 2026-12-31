export function orientedBox(x,z,w,d,maxY,rotY=0,y=0) {
  const cos=Math.cos(rotY),sin=Math.sin(rotY),hw=w/2,hd=d/2;
  const ex=Math.abs(cos)*hw+Math.abs(sin)*hd,ez=Math.abs(sin)*hw+Math.abs(cos)*hd;
  return {x,y,z,hw,hd,cos,sin,rotY,maxY,minX:x-ex,maxX:x+ex,minZ:z-ez,maxZ:z+ez};
}

// Distances across a track are measured from the centre, positive along its normal.
export function closedLength(nodes) {
  const a=nodes[0], b=nodes[nodes.length-1];
  return b.dist+Math.hypot(a.x-b.x,a.z-b.z);
}
export function lateralHeight(n, x) {
  return Math.sin(n.bank)*(.15*n.w+.7*x);
}
export function hasKerb(n) {
  return Math.abs(n.kap)>.0028 || (n.s>=2160 && n.s<=2310);
}
export function along(p,x,z) {
  return (x-p.x)*p.tx+(z-p.z)*p.tz;
}
// Cross a finite line in the forward direction. The nearest node switches before the stripe.
export function crosses(p,x,z,state) {
  const a=along(p,x,z),b=along(p,state.x,state.z);
  if(a>=0 || b<0)return false;
  const t=a/(a-b);
  return Math.abs((x+(state.x-x)*t-p.x)*p.nx+(z+(state.z-z)*t-p.z)*p.nz)<=p.w/2;
}
export function driftFinish(state,nodes,index,x,z) {
  const phase=state.driftPhase||0;
  const fraction=index/nodes.length;
  if(phase<3 && Math.abs(fraction-(phase+1)/4)<.04) state.driftPhase=phase+1;
  if(phase!==3 || (fraction>.03 && fraction<.97) || !crosses(nodes[0],x,z,state))return false;
  state.driftPhase=0;
  return true;
}
// Extra paved braking area after an open course's timing line.
export const RUNOUT=18;
export function endStop(state,p,limit=RUNOUT-2.4) {
  const d=along(p,state.x,state.z);
  if(d<=0)return;
  if(d>limit){
    state.x-=(d-limit)*p.tx;
    state.z-=(d-limit)*p.tz;
  }
  const outward=Math.max(0,state.vx*p.tx+state.vz*p.tz);
  const loss=Math.max(0,outward-Math.sqrt(2*9*Math.max(0,limit-d)));
  state.vx-=loss*p.tx;
  state.vz-=loss*p.tz;
}

// Clip each painted dash to one road segment. A lap ends with a complete gap.
export function dashSpans(start,end,length) {
  const visible=[];
  const pitch=length/Math.max(1,Math.round(length/9));
  if(!(end>start && pitch>0))return visible;
  for(let k=Math.floor(start/pitch);k*pitch<end;k++){
    const from=Math.max(start,k*pitch),to=Math.min(end,(k+2/3)*pitch);
    if(to-from>1e-6)visible.push([(from-start)/(end-start),(to-start)/(end-start)]);
  }
  return visible;
}
