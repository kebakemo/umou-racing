// Separate fine rendering grid, tied to the same station/offset surface used by tyres.
import {branchLimits,endOfArm,cuts,mix,sag} from './aira.js';
import {point} from './materials.js';

const ivory=0xf3f1e8,kerb=0xc5c4bb,ochre=0xd9ac43;
const clamp=x=>Math.min(1,Math.max(0,x));
const properties=['x','y','z','nx','nz','tx','tz','hw','fall','lane','mid','island','walk','pocket','dist','s','verge','slope'];
function sample(a,b,t){
  const p={site:a.site};
  for(const k of properties)p[k]=mix(a[k],b[k],t);
  return p;
}
export function section(ns,site,s){
  let i=site.index+Math.floor(s/2);
  while(ns[i].s>s)i--;
  while(ns[i+1].s<s)i++;
  return sample(ns[i],ns[i+1],(s-ns[i].s)/(ns[i+1].s-ns[i].s));
}
export const surface=(n,x,h=0)=>point(n,x,h+sag(x,n.fall));
const drop=(a,h)=>[a[0],a[1]-h,a[2]];
function strip(mesh,p,q,a,b,c,d,h,tint){
  mesh.quad(surface(p,a,h),surface(p,b,h),surface(q,d,h),surface(q,c,h),tint);
}
function asphalt(B,p,q,l,r,L,R,red=false,band){
  // U runs across a lane for tyre wear. V tags the untravelled shoulder.
  const a=surface(p,l),b=surface(p,r),c=surface(q,R),d=surface(q,L);
  const shoulder=band===3;
  B.road.quad(a,b,c,d,red?0xe99b93:0xffffff,shoulder?.5:0,shoulder?1:0,shoulder?.5:1,shoulder?1:0);
}
function pavementEdge(B,p,q,side,ctx){
  const sideIndex=side<0?0:1,{cross,arms}=p.site;
  const [start,end]=arms[sideIndex],s=(p.s+q.s)/2;
  if(s>start&&s<end)return;
  const kerbTop=n=>.025+.12*clamp((Math.min(...cross.map(c=>Math.abs(n.s-c)))-2.15)/1.35);
  const x=side*p.hw,y=side*q.hw,lh=kerbTop(p),rh=kerbTop(q);
  const edge=(n,d,h)=>surface(n,side*(n.hw+d),h);
  const a=edge(p,0,lh),b=edge(q,0,rh),c=edge(p,p.walk,.136),d=edge(q,q.walk,.136);
  B.solid.quad(a,b,drop(b,rh+.1),drop(a,lh+.1),0xaaa9a1);
  B.solid.quad(a,b,edge(q,.20,rh),edge(p,.20,lh),kerb);
  B.solid.quad(edge(p,.20,lh-.008),edge(q,.20,rh-.008),d,c,Math.floor(s/3)%2?0xa19e94:0x9e9a91);
  const u=edge(p,p.walk+6,0),v=edge(q,q.walk+6,0);
  const level=(n,a)=>mix(ctx.ground(a[0],a[2])+.12,n.y-.165,clamp(Math.min(n.s-n.site.start,n.site.end-n.s)/19));
  u[1]=level(p,u);v[1]=level(q,v);
  B.solid.quad(c,d,v,u,0x797976);
  strip(B.solid,p,q,x,x-side*.29,y,y-side*.29,.004,0x6e7070);
  // Tactile strip, with a warning pad on each ramp.
  const pad=lh<.09;
  const w=pad?1.2:.90;
  B.solid.quad(edge(p,.57,.14),edge(q,.57,.14),edge(q,w,.14),edge(p,w,.14),ochre);
  if(Math.floor(p.s/2)!==Math.floor(q.s/2)){
    const seam=sample(p,q,.045);
    B.solid.quad(edge(p,.22,lh),edge(p,p.walk,.139),edge(seam,seam.walk,.139),edge(seam,.22,lh),0x6c6e69);
  }
  if(!pad&&Math.abs(s%14)<.46){
    strip(B.solid,p,q,x,x-side*.31,y,y-side*.31,.011,0x252e32);
    for(let j=0;j<4;j++){
      const t=j*.068;
      strip(B.solid,p,q,x-side*t,x-side*(t+.025),y-side*t,y-side*(t+.025),.015,0x939896);
    }
  }
}
function run(ctx,p,q){
  const {B}=ctx,site=p.site,s=(p.s+q.s)/2;
  const line=(x,y,w=.14,color=ivory)=>strip(B.paint,p,q,x-w/2,x+w/2,y-w/2,y+w/2,.014,color);
  for(const side of [-1,1]){
    const idx=side===-1?0:1;
    const x=side*(p.hw-p.verge),y=side*(q.hw-q.verge);
    const a=x-side*p.lane,b=y-side*q.lane;
    const l=a-side*p.lane,r=b-side*q.lane;
    const red=site.red.find(([start,end])=>s>=start&&s<end&&s*side>0);
    const bands=n=>[0,n.hw-n.verge-2*n.lane,n.hw-n.verge-n.lane,n.hw-n.verge,n.hw];
    const first=bands(p),last=bands(q);
    for(let j=0;j<4;j++){
      asphalt(B,p,q,side*first[j],side*first[j+1],side*last[j],side*last[j+1],red&&j>0&&j<=red[2],j);
    }
    pavementEdge(B,p,q,side,ctx);
    const [start,end]=site.arms[idx];
    const inCross=site.cross.some(z=>Math.abs(z-s)<2.18);
    const between=s>site.cross[0]&&s<site.cross[1];
    if(!inCross){
      if(s<start||s>end)line(x,y);
      if(between){
        if((s+40)%4<1.9){line(a,b,.145);line(l,r,.125)}
      }else{
        const dist=Math.abs(s-site.stop[s<0?0:1]);
        if(dist<30||p.dist%10<5)line(a,b);
        if(p.pocket>.2||p.island>.04)line(l,r,.13);
        if(p.pocket>.08&&p.pocket<2.6&&side*s>0&&p.dist%3<.65){
          strip(B.paint,p,q,l,p.mid+side*p.island,r,q.mid+side*q.island,.015,ivory);
        }
      }
    }
  }
  if(p.island||q.island){
    const l=p.mid-p.island,r=p.mid+p.island,L=q.mid-q.island,R=q.mid+q.island;
    for(const [x,y] of [[l,L],[r,R]]){
      B.solid.quad(surface(p,x),surface(p,x,.18),surface(q,y,.18),surface(q,y),0x969990);
    }
    strip(B.solid,p,q,l,r,L,R,.18,kerb);
    if(Math.min(p.island,q.island)>.55)strip(B.solid,p,q,l+.16,r-.16,L+.16,R-.16,.19,0x566743);
  }
}

function stripes(B,width,at){
  const n=Math.floor((width-.42)/.88);
  for(let i=0;i<n;i++){
    const x=(i-(n-1)/2)*.88;
    B.paint.quad(at(x-.225,-2),at(x+.225,-2),at(x+.225,2),at(x-.225,2),ivory);
  }
}

function branch(ctx,site,side,junction){
  const {B,ns}=ctx,arm=site.arms[side<0?0:1],cross=arm[5];
  const v=(u,s,h=0)=>{
    const n=section(ns,site,s);
    return surface(n,side*(n.hw+u),h);
  };
  const limits=u=>branchLimits(arm,u);
  // Share longitudinal sample positions with the main road. A single flat
  // quad across a flared approach would span up to 38 metres of vertical curve.
  const knots=ns.slice(site.index-16,site.index+17).map(n=>n.s);
  const mid=u=>{const [a,b]=limits(u);return (a+b)/2};
  // Run a rounded kerb around each mouth. Near the tangent use finer slices.
  for(let i=0;i<cuts.length-1;i++){
    const u=cuts[i],w=cuts[i+1],[a,b]=limits(u),[c,d]=limits(w);
    const h=u=>u>17?-.065*(u-17):0;
    if(site.school&&side>0&&u>=endOfArm)break;
    let l=a,r=c;
    for(const knot of knots){
      const L=Math.min(b,Math.max(a,knot)),R=Math.min(d,Math.max(c,knot));
      if(l===L&&r===R)continue;
      B.road.quad(v(u,l,h(u)),v(u,L,h(u)),v(w,R,h(w)),v(w,r,h(w)),
        0xeeeeee,Math.min(l,r)/3.3,0,Math.max(L,R)/3.3,0);
      l=L;r=R;
    }
    if(u>cross+2.5){
      B.paint.quad(v(u,mid(u)-.07,h(u)+.018),v(u,mid(u)+.07,h(u)+.018),
        v(w,mid(w)+.07,h(w)+.018),v(w,mid(w)-.07,h(w)+.018),ivory);
    }
    for(const [s,t,sign] of [[a,c,-1],[b,d,1]]){
      const ht=x=>.024+.12*clamp((Math.abs(x-cross)-2)/1.1);
      const p=v(u,s,ht(u)+h(u)),q=v(w,t,ht(w)+h(w));
      const offset=(x,y,d)=>{
        const slope=(limits(x+.001)[sign<0?0:1]-limits(Math.max(0,x-.001))[sign<0?0:1])/(x===0?.001:.002);
        const ds=sign*d/Math.hypot(1,slope);
        return v(x-slope*ds,y+ds,h(x)+.134);
      };
      const A=offset(u,s,2.3),C=offset(w,t,2.3);
      B.solid.quad(p,q,drop(q,ht(w)+.1),drop(p,ht(u)+.1),0xaaa99f);
      B.solid.quad(p,q,offset(w,t,.19),offset(u,s,.19),kerb);
      B.solid.quad(offset(u,s,.19),offset(w,t,.19),C,A,0xa29e95);
      const U=offset(u,s,5.5),V=offset(w,t,5.5);
      U[1]=section(ns,site,s).y-.16;V[1]=section(ns,site,t).y-.16;
      B.solid.quad(A,C,V,U,0x8e8d81);
    }
  }
  const [a,b]=limits(cross);
  stripes(B,b-a,(x,d)=>v(cross+d,mid(cross)+x+arm[4]*d,.03));
  const u=cross+3.3,t=mid(u);
  B.paint.quad(v(u,t,.024),v(u,t-side*4,.024),v(u+.42,t-side*4,.024),v(u+.42,t,.024),ivory);
  // A far-side mast faces the opposite approach. Local forward points
  // out of the junction, and positive offset runs along the main road.
  const station=cross-2.7,span=limits(station);
  const half=(span[1]-span[0])/2;
  const n=section(ns,site,mid(station));
  const [x,y,z]=v(station,mid(station));
  const mast={...n,x,y,z,hw:half,crossTraffic:true,signal:'',
    tx:side*n.nx,tz:side*n.nz,nx:-side*n.tx,nz:-side*n.tz,slope:0};
  const box=(u,h,d,w,height,depth,col)=>ctx.parts.box(...point(mast,u,h,d),w,height,depth,col,Math.atan2(mast.tx,mast.tz));
  junction(mast,box,B,1,ctx.res,ctx.board,ctx.chunk,site.index);
  // Visible limit for the short drivable approach. Cross streets are not through routes.
  if(site.school&&side>0)return;
  const [lo,hi]=limits(endOfArm);
  for(let j=0;j<6;j++){
    const s=mix(lo,hi,(j+.5)/6);
    const [x,y,z]=v(endOfArm,s);
    ctx.parts.box(x,y+.36,z,.13,.72,.13,0xe84a17);
    ctx.parts.box(x,y+.58,z,.14,.088,.14,0xffffff);
  }
}
function features(ctx,p,turn,junction){
  const {B,ns}=ctx,site=p.site;
  for(let k=0;k<2;k++){
    const dir=k?-1:1,side=-dir;
    const cross=site.cross[k],s=site.stop[k];
    const n=section(ns,site,cross),stop=section(ns,site,s);
    stripes(B,n.hw*2,(x,d)=>surface(section(ns,site,cross+d+site.skew[k]*x),x,.031));
    const edge=side*(stop.hw-stop.verge),inner=stop.mid+side*stop.island;
    for(let j=0;j<3;j++){
      const x=mix(edge,inner,j/3),y=mix(edge,inner,(j+1)/3);
      strip(B.paint,section(ns,site,s-.223),section(ns,site,s+.223),x,y,x,y,.025,ivory);
    }
    // Reflective bollards on the two ends of the lowered kerb.
    for(const sign of [-1,1]){
      const rim=section(ns,site,cross+sign*2.72);
      const [x,y,z]=surface(rim,side*(rim.hw+.35));
      ctx.parts.box(x,y+.52,z,.105,.87,.105,0x494741);
      ctx.parts.box(x,y+.82,z,.114,.046,.114,0xf6dd95);
    }
    for(const dist of [6.5,18.5]){
      const a=section(ns,site,s-dir*dist);
      for(let j=0;j<3;j++){
        if(j===2&&a.pocket<2.3)continue;
        const x=side*(a.hw-a.verge-(j+.5)*a.lane);
        turn(B,a,x,dir,['left;through','through','right'][j]);
      }
    }
    branch(ctx,site,side,junction);
  }
}

export function airaPavement(ctx,i,box,junction,turn){
  const {ns,B,res,board,chunk}=ctx,p=ns[i],q=ns[i+1],site=p.site;
  const count=Math.abs(p.s)<32?8:3;
  const steps=Array.from({length:count+1},(_,j)=>j/count);
  for(const arm of site.arms)for(const s of arm.slice(0,2)){
    if(s>p.s&&s<q.s)steps.push((s-p.s)/(q.s-p.s));
  }
  steps.sort((a,b)=>a-b);
  let first=p;
  for(const t of steps.slice(1)){
    const last=t===1?q:sample(p,q,t);
    run(ctx,first,last);first=last;
  }
  if(i===site.index)features(ctx,p,turn,junction);
  for(const dir of [-1,1]){
    const s=site.cross[dir>0?1:0]+dir*3.5;
    if(p.s<=s&&q.s>s)junction({...p,signal:site.name},box,B,dir,res,board,chunk,site.index);
  }
  if(i%6===0&&p.island>.21){
    const delta=sag(p.mid,p.fall);
    box(p.mid,.51+delta,0,.09,.66,.09,0x777d80);
    box(p.mid,.86+delta,0,.17,.17,.09,0xffaa2b);
  }
}
