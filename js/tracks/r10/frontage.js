import {point,seed} from './materials.js';
import {section} from './airaMesh.js';

// Parking layout and non-interactive vehicles are illustrative. All offsets
// are outside both the walking path and the short drivable side streets.
export const sites={
  '姶良小入口':{
    rows:[[-19,-34,6],[16.1,-43,8],[-23,13,5],[19,55,5],[16,80,7]],
    hedges:[[-13,-27,9],[13,-31,12],[13,55,9],[13,97,11]],
    trees:[[-14,-24],[14,-17],[-14,19],[14,60],[14,98]]
  },
  '森南':{
    rows:[[-17,-46,4],[17,-62,5],[16,26,4],[-17.6,22,3],[-21,47,6],[15,53,4]],
    hedges:[[-13,-42,7],[13,-62,9],[-13,31,6],[13,39,11],[-13,53,14]],
    trees:[[-14,-44],[14,-58],[-15,38],[15,40],[-14,56],[14,64]]
  },
  '宮島北':{
    rows:[[18,-54,8],[26,-49,6],[24,-26,4],[-20,-60,7],[-21,-29,5],[-24,18,7],[16.8,19,6]],
    hedges:[[13,-59,12],[13,-28,5],[-13,-39,8],[-13,27,8],[13,36,8],[-13,64,8]],
    trees:[[15,-49],[14,-26],[-15,-33],[-15,30],[15,38],[14,63]]
  }
};

// Ground reference follows the smoothed road profile, not the lowered DEM.
function plot(ctx,site,s,x){
  const p=section(ctx.ns,site,s),yaw=Math.atan2(p.tx,p.tz);
  const pt=(u,y,v)=>point(p,x+u,y-.17,v);
  const box=(u,y,v,w,h,d,c)=>ctx.parts.box(...pt(u,y,v),w,h,d,c,yaw);
  return {pt,box,p};
}

export function parked(ctx,plot,key){
  const {box,pt}=plot,{B}=ctx;
  const paint=[0xf1f2ed,0xc2c6cc,0x3e4855,0xe8eaed,0x733a3c,0x355377,0xeeeeea,0xbfc5c7][Math.floor(seed(key)*8)];
  const tall=seed(key+207)<.35,h=tall?1.72:1.44,glass=0x677882;
  const face=seed(key+37)<.54?-1:1;
  const q=(a,b,c,d,t)=>B.solid.quad(...[a,b,c,d].map(([u,y,v])=>pt(face*u,y,v)),t);
  box(0,.027,0,3.74,.035,1.58,0x1b2024);
  box(0,.48,0,3.74,.55,1.68,paint);
  box(0,.51,0,3.94,.47,1.51,paint);
  box(0,.23,0,3.67,.095,1.62,0x383b3c);
  box(.08*face,.81,0,3.68,.16,1.63,paint);
  const lo=.87,back=tall?-1.69:-1.48,front=tall?.93:.67;
  box(face*(back+front)*.5,h,0,front-back,.095,1.44,paint);
  for(const v of [-1,1]){
    q([-1.81,lo,.82*v],[1.48,lo,.82*v],[front,h,.715*v],[back,h,.715*v],glass);
    q([-.48,lo,.827*v],[-.34,lo,.827*v],[-.32,h,.72*v],[-.45,h,.72*v],0x151c24);
    q([1.4,lo,.83*v],[1.54,lo,.83*v],[front+.05,h,.72*v],[front-.04,h,.72*v],paint);
    for(const u of [-1.21,1.21]){
      // Ring, sidewall and inset metallic hub in the existing static batch.
      const rim=(j,r,d)=>[u+r*Math.sin(j*Math.PI/6),.309+r*Math.cos(j*Math.PI/6),d*v];
      for(let j=0;j<12;j++){
        q(rim(j,.31,.713),rim(j+1,.31,.713),rim(j+1,.31,.862),rim(j,.31,.862),0x15181b);
        q(rim(j,.31,.862),rim(j+1,.31,.862),rim(j+1,.184,.866),rim(j,.184,.866),0x202123);
        q(rim(j,.184,.866),rim(j+1,.184,.866),rim(j+1,.055,.875),rim(j,.055,.875),j%2?0xc2c6c8:0x606669);
      }
      box(u,.31,v*.87,.108,.108,.028,0x8d9398);
    }
    box(-.58*face,.773,v*.838,.21,.035,.04,0x62696b);
    box(.57*face,.773,v*.838,.21,.035,.04,0x62696b);
    box(1.97*face,.63,v*.59,.042,.15,.37,0xd0dbe0);
    box(-1.97*face,.64,v*.61,.042,.19,.33,0xbc281e);
    box(.91*face,1,v*.9,.19,.13,.19,paint);
  }
  for(const [a,b] of [[-1.81,back],[1.48,front]]){
    q([a,lo,-.82],[a,lo,.82],[b,h,.72],[b,h,-.72],a>0?0x596c7d:glass);
  }
  box(face*1.97,.39,0,.04,.23,.84,0x282e32);
  for(const u of [-1,1])box(u*1.997,.445,0,.032,.15,.32,tall?0xe8be51:0xe9e8df);
}
export function plant(ctx,pt,x,y,z,r,key){
  const tone=[0xbed3a0,0xe0df9e,0xbaced1,0xe5efc1][key%4];
  for(const a of [key,key+1.57]){
    const u=r*Math.sin(a),v=r*Math.cos(a);
    const corner=(j,h)=>pt(x+j*u,y+h*r,z+j*v);
    ctx.B.leaves.quad(corner(-1,0),corner(1,0),corner(1,1.92),corner(-1,1.92),tone);
  }
}

export function frontage(ctx,site){
  const layout=sites[site.name];
  for(const [x,start,count] of layout.rows){
    const side=Math.sign(x);
    for(let j=0;j<=count;j++){
      const station=start+j*2.57;
      const {box}=plot(ctx,site,station,x);
      box(0,.029,0,4.96,.025,.086,0xc9c8c0);
      if(j===count)continue;
      const space=plot(ctx,site,station+1.285,x);
      for(const d of [-.66,.66])space.box(1.73*side,.092,d,.18,.15,.59,0xabaaa2);
      const key=Math.round(site.index+x+station*5);
      if(seed(key+64)<.58)parked(ctx,space,key);
    }
  }
  for(const [x,s,l] of layout.hedges){
    const {pt,box}=plot(ctx,site,s,x);
    box(0,.265,0,.87,.26,l,0x8a877c);
    box(0,.39,0,.73,.07,l-.1,0x423929);
    for(let j=0;j<l*1.5;j++)plant(ctx,pt,0,.29,(j+.5)/1.5-l*.5,.48+seed(j)*.18,j);
  }
  for(const [x,s] of layout.trees){
    const {pt,box}=plot(ctx,site,s,x);
    box(0,1.89,0,.21,4,.21,0x493c30);
    const k=site.index+s;
    for(let j=0;j<6;j++){
      const a=2.4*j;
      plant(ctx,pt,Math.sin(a)*.96,1.94+seed(k+j)*1.38,Math.cos(a)*.96,1.22+seed(k-j)*.71,k+j);
    }
    plant(ctx,pt,0,3.29,0,1.94,k);
  }
}

export function station(ctx,n){
  const yaw=Math.atan2(n.tx,n.tz);
  const box=(x,y,z,w,h,d,col)=>ctx.parts.box(...point(n,x,y-.17,z),w,h,d,col,yaw);
  // Open-sided canopy above paired pump islands on the mapped footprint.
  box(-25.6,5.73,-1,19.4,.54,18.3,0xe2e2dc);
  box(-25.6,6.12,-1,19.48,.64,18.39,0xe64419);
  box(-25.6,5.83,-1,19.51,.095,18.41,0xffad2d);
  const [cx,cy,cz]=point(n,-15.8,5.99,-1);
  ctx.board({x:cx,y:cy,z:cz,tx:-n.nx,tz:-n.nz,nx:n.tx,nz:n.tz,slope:0},0,0,0,3,.54,1,'shopEneos');
  box(-25.6,6.48,-1,19.39,.12,18.25,0x969c9c);
  for(const d of [-6,3.6]){
    for(const x of [-18,-23,-28,-33]){
      box(x,5.43,d,1.4,.08,.43,0xe5e5dd);
      const v=(a,b)=>point(n,x+a,5.21,d+b);
      ctx.B.lamp.quad(v(-.65,-.18),v(.65,-.18),v(.65,.18),v(-.65,.18),0xfff8df);
    }
    for(const x of [-20,-30]){
      const [a,,b]=point(n,x,0,d);
      ctx.res.field?.pool(a,b,12);
      box(x,2.74,d,.54,5.55,.54,0xc9ccca);
      box(x,.095,d,1.27,.17,4.3,0x939799);
      box(x,.74,d+1.12,.72,1.23,1.08,0xcb3a15);
      box(x,1.63,d+1.12,.72,.74,1.08,0xc8cacc);
      box(x,1.67,d+1.12,.75,.39,.74,0x1b2533);
      box(x,2.08,d+1.12,.81,.16,1.23,0xe85316);
      for(const sign of [-1,1]){
        box(x+.42*sign,1.25,d+1,.045,1.55,.08,0x181d22);
        box(x+.42*sign,1.25,d+1.33,.045,1.55,.08,0x181d22);
        box(x+.42*sign,.5,d+1.16,.045,.065,.4,0x181d22);
      }
    }
  }
}
