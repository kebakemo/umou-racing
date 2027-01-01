// Branch to the public street south of Aira Elementary. The first section
// runs parallel to R10 so the entire skew seam meets the flared junction.
// Subsequent sections rotate progressively to the normal of the OSM line.
import {endOfArm,branchLimits,mix,sag} from './aira.js';
import {section,surface} from './airaMesh.js';

const clamp=x=>Math.max(0,Math.min(1,x));
const smooth=t=>clamp(t)**2*(3-2*clamp(t));
export const name='姶良小入口';
export function compileSchool(ns,data){
  const index=data.names[name],site=ns[index]?.site;
  if(!site||!data.school)return;
  const [a,b]=branchLimits(site.arms[1],endOfArm);
  const anchor=s=>{const n=section(ns,site,s);return surface(n,n.hw+endOfArm)};
  const [x,y,z]=anchor((a+b)*.5),A=anchor(a),B=anchor(b);
  const span=Math.hypot(B[0]-A[0],B[2]-A[2]);
  const ex=(B[0]-A[0])/span,ez=(B[2]-A[2])/span;
  const line=data.school.road.slice(24),rows=[];
  let dist=0;
  for(let i=0;i<line.length;i++){
    const f=smooth(i/22),h=smooth(i/32);
    const px=line[i][0]+(x-line[0][0])*(1-f),pz=line[i][1]+(z-line[0][1])*(1-f);
    const py=mix(y+((B[1]-A[1])/span)*((px-x)*ex+(pz-z)*ez)-.003*i,line[i][2],h);
    const p=rows.at(-1);
    if(p)dist+=Math.hypot(px-p.x,pz-p.z);
    rows.push({x:px,y:py,z:pz,dist,w:7.4,hw:3.7,fall:.013*f});
  }
  for(const [i,n] of rows.entries()){
    const p=rows[Math.max(0,i-1)],q=rows[Math.min(rows.length-1,i+1)];
    const l=Math.hypot(q.x-p.x,q.z-p.z);
    n.tx=(q.x-p.x)/l;n.tz=(q.z-p.z)/l;
    n.nx=-n.tz;n.nz=n.tx;
    // The road points to the right of the mainline. Its own right is -T.
    const f=smooth(i/16);
    n.rx=mix(-ex*span*.5,n.nx*n.hw,f);n.rz=mix(-ez*span*.5,n.nz*n.hw,f);
    n.ry=mix((A[1]-B[1])*.5,0,f);
    n.slope=(q.y-p.y)/l;
    n.kap=i?(n.tx-p.tx)*n.nx+(n.tz-p.tz)*n.nz:0;
  }
  ns.school={index,rows,x,z,ex,ez,site,model:data.school};
}

export function deck(n,d,h=0){
  const f=d/n.hw;
  return [n.x+n.rx*f,n.y+n.ry*f+sag(d,n.fall)+h,n.z+n.rz*f];
}

// Solve the same ruled surface that is drawn, including the oblique first
// cross-section. Binary search along monotone cross-sections, then interpolate.
export function schoolPoint(ns,idx,x,z){
  const branch=ns.school;
  if(!branch||Math.abs(x-branch.x)>340||Math.abs(z-branch.z)>340)return;
  const {ex,ez,rows,index}=branch;
  const along=(z-branch.z)*ex-(x-branch.x)*ez;
  if(along<0||along>rows.at(-1).dist+8)return;
  let lo=0,hi=rows.length-1;
  const side=n=>(x-n.x)*n.rz-(z-n.z)*n.rx;
  while(hi-lo>1){
    const mid=(lo+hi)>>1;
    if(side(rows[mid])>=0)lo=mid;else hi=mid;
  }
  const a=rows[lo],b=rows[hi],d0=side(a),t=clamp(d0/(d0-side(b)||1));
  const get=k=>mix(a[k],b[k],t);
  const cx=get('x'),cz=get('z'),rx=get('rx'),rz=get('rz');
  const f=((x-cx)*rx+(z-cz)*rz)/(rx*rx+rz*rz);
  const lat=f*a.hw;
  if(Math.abs(lat)>13)return;
  const y=get('y')+get('ry')*f+sag(lat,get('fall'));
  const dx=b.x-a.x+(b.rx-a.rx)*f,dz=b.z-a.z+(b.rz-a.rz)*f;
  const dh=b.y-a.y+(b.ry-a.ry)*f+sag(lat,b.fall-a.fall);
  const cross=get('ry')-get('fall')*a.hw*lat/Math.hypot(lat,.65);
  const det=dx*rz-dz*rx,gx=(dh*rz-dz*cross)/det,gz=(dx*cross-dh*rx)/det;
  const tx=get('tx'),tz=get('tz'),nx=-tz,nz=tx;
  // Project the skew edges onto the normal used by the guardrails.
  const hw=rx*nx+rz*nz;
  return {branch:lo,k:index,cx,cz,nx,nz,y,slope:tx*gx+tz*gz,bank:nx*gx+nz*gz,
    lat:hw*f,hw,mid:0,island:0,dist:get('dist')};
}

// Keep mapped footprints intact when the estimated pavement overlaps a lot.
// Translate the whole building, including its eaves, away from the sidewalk.
export function setback(rows,coords,margin=6.35){
  const start=rows[0];
  let closest=margin,shiftX=0,shiftZ=0;
  for(let i=0;i<coords.length;i+=2){
    const x=coords[i],z=coords[i+1];
    const along=(x-start.x)*start.tx+(z-start.z)*start.tz;
    if(along< -8||along>rows.length+4)continue;
    const p=rows[Math.max(0,Math.min(rows.length-1,Math.round(along)))];
    const lat=(x-p.x)*p.nx+(z-p.z)*p.nz;
    if(Math.abs(lat)>=closest)continue;
    closest=Math.abs(lat);
    shiftX=p.nx*(margin-closest)*Math.sign(lat);
    shiftZ=p.nz*(margin-closest)*Math.sign(lat);
  }
  return closest===margin?coords:coords.map((v,k)=>v+(k%2?shiftZ:shiftX));
}
