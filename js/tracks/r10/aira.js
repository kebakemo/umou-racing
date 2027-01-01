// Aira: metres from a named junction, positive toward Kagoshima.
// Approximate kerbs and crossing centres read from GSI "ort" z18, with OSM
// crossing points as anchors. Radii, tapers, heights and camber are estimates.
// A branch is [approach end, departure end, two corner offsets, drift, crossing].
// Offsets are relative to the near edge of the main carriageway.
export const junctions=[
  {name:'森南',start:-77,end:108,shift:-1.05,half:8.76,walk:2.85,
   cross:[-23.9,22.65],skew:[.022,-.013],stop:[-27.8,27.1],taper:[-72,76],
   red:[[-50,-28.1,2],[27.4,72,3]],
   arms:[[-18.4,19.8,11.1,14.3,.28,10.3],[-20.4,17.6,12.9,15.5,-.36,9.2]]},
  {name:'宮島北',start:-108,end:106,shift:-.12,half:9.48,walk:3.1,
   cross:[-15.85,15.75],skew:[-.023,.022],stop:[-19.65,19.9],taper:[-83,76],
   red:[],arms:[[-13.4,14.1,7.7,8.9,.058,8.1],[-13.3,13.8,6.3,8.7,-.095,7.5]]},
  {name:'姶良小入口',start:-110,end:176,shift:0,half:9.55,walk:2.52,school:true,
   cross:[-15.8,28.65],skew:[-.014,.018],stop:[-19.7,32.65],taper:[-87,93],
   red:[],arms:[[-12.6,9.2,6.8,6.6,-.49,4.1],[4.7,23.6,4.4,5.7,.552,5.7]]}
];
const clip=x=>Math.max(0,Math.min(1,x));
const ease=x=>clip(x)**2*(3-2*clip(x));
export const mix=(a,b,t)=>a+(b-a)*t;
export const sag=(x,fall)=>-fall*(Math.hypot(x,.65)-.65);
export const bankAt=(x,fall)=>-fall*x/Math.hypot(x,.65);
export function branchLimits(arm,u){
  const [a,b,l,r,drift]=arm;
  const bend=radius=>Math.sqrt(Math.max(0,radius**2-Math.max(0,radius-u)**2));
  return [a+bend(l)+drift*u,b-bend(r)+drift*u];
}
export const endOfArm=16;
// Shared arc vertices for the kerbs and their collision planes.
export const cuts=[0,.01,.04,.09,.16,.25,.36,.49,.64,.81];
for(let i=4;i<=128;i++)cuts.push(i/4);
function corners(arm){
  return [-1,1].map((sign,k)=>{
    let prev=[0,sign*45];
    return cuts.map(u=>{
      const s=branchLimits(arm,u)[k],du=u-prev[0],ds=s-prev[1];
      const length=Math.hypot(du,ds);
      const segment={u:prev[0],s:prev[1],du:du/length,ds:ds/length,length,sign};
      prev=[u,s];
      return segment;
    });
  });
}

// A cross-section through a skewed branch is not necessarily contiguous.
// Project onto its two curved kerbs instead of snapping to the main road.
export function resolveMouth(site,q,resolve){
  const side=q.lat>0?1:-1,u=Math.abs(q.lat)-q.hw,s=q.dist-site.origin;
  const wall=(a,b,dist)=>{
    const x=q.nx*side*a+q.nz*b,z=q.nz*side*a-q.nx*b;
    const d=dist+40;
    resolve(q.cx+q.nx*q.lat-x*d,q.cz+q.nz*q.lat-z*d,x,z,d,40,0,false,true);
  };
  if(u>endOfArm-3&&!(site.school&&side>0))wall(1,0,u-endOfArm);
  for(const arc of site.corners[side<0?0:1]){
    let best=9,nearest;
    for(const e of arc){
      const dx=u-e.u,dz=s-e.s;
      const t=Math.max(0,Math.min(e.length,dx*e.du+dz*e.ds));
      const dist=(dx-e.du*t)**2+(dz-e.ds*t)**2;
      if(dist<best){best=dist;nearest=e}
    }
    if(nearest){
      const {sign,du,ds,s:z,u:x}=nearest;
      wall(-sign*ds,sign*du,sign*((s-z)*du-(u-x)*ds));
    }
  }
}
// Store calibration separately from the generated map. Indexing starts at
// the name rather than a magic node number, so regeneration keeps the edits.
export function calibrate(data,ns){
  for(const spec of junctions){
    const index=data.names[spec.name],origin=ns[index];
    if(!origin)continue;
    const site={...spec,index,origin:origin.dist,corners:spec.arms.map(corners)};
    for(const n of ns){
      const s=n.dist-site.origin;
      if(s<site.start-3||s>site.end+3)continue;
      const blend=ease(Math.min(s-site.start,site.end-s)/32);
      const bias=site.shift*blend;
      n.x+=bias*n.nx;n.z+=bias*n.nz;
      n.site=site;n.s=s;
      n.hw=mix(n.hw,site.half,blend);n.w=n.hw*2;
      const dir=s<0?1:-1,k=dir>0?0:1;
      const run=Math.abs(s),stop=Math.abs(spec.stop[k]);
      const open=ease((Math.abs(site.taper[k])-run)/31);
      const fade=ease((run-Math.abs(site.cross[k])-2.3)/5);
      const median=(n.hw-n.verge-6.4)*(1-open)+.26*open;
      n.island=mix(n.island,median*fade,blend);
      n.pocket=open*3.08*blend;
      n.mid=dir*n.pocket*.5*ease((run-1)/(stop-2));
      // Keep through lanes on their alignment as the median gives way to paint.
      n.lane=Math.min(3.32,(n.hw-n.verge-n.island-n.pocket*.5)/2);
      if(n.pocket>2.88&&run>=stop-1){
        if(dir>0){n.f=3;n.out='left;through|through|right'}
        else {n.b=3;n.incoming='left;through|through|right'}
      }
      n.left=n.hw+n.mid;n.right=n.hw-n.mid;
      // Drainage crown eases through all four pedestrian crossings.
      n.fall=blend*(.003+.011*ease((run-stop)/27));
      n.walk=mix(2.44,spec.walk,blend);
    }
  }
  for(let i=1;i<ns.length-1;i++){
    const n=ns[i];if(!n.site)continue;
    const a=ns[i-1],b=ns[i+1],dx=b.x-a.x,dz=b.z-a.z,l=Math.hypot(dx,dz);
    n.tx=dx/l;n.tz=dz/l;n.nx=-n.tz;n.nz=n.tx;
  }
  for(let i=2;i<ns.length-2;i++){
    const n=ns[i];if(!n.site)continue;
    const a=ns[i-2],b=ns[i+2];
    n.kap=((b.tx-a.tx)*n.nx+(b.tz-a.tz)*n.nz)/(b.dist-a.dist);
  }
}
