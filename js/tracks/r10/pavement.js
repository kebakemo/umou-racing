import {airaPavement} from './airaMesh.js';
import {sag} from './aira.js';
import {batch,point as at,seed} from './materials.js';
const white=0xf6f5e9,yellow=0xe39222,metal=0x90999c;
const clamp=(a,lo,hi)=>Math.max(lo,Math.min(hi,a));
export function annotate(data,ns){
  for(const n of ns){n.open=[false,false];n.zebra=false;n.arms=[]}
  for(const [i,side,sin,width] of data.arms){
    const p=ns[i];
    if(p.tunnel)continue;
    const cos=Math.sqrt(1-sin*sin);
    const j=clamp(i+Math.round(sin*p.hw/cos/2),0,ns.length-1);
    if(ns[j].arms.some(a=>a.side===side&&Math.abs(a.sin-sin)<.15))continue;
    ns[j].arms.push({side,sin,cos,width});
    const range=Math.ceil((width/2+2)/cos/2);
    for(let k=Math.max(0,j-range);k<=Math.min(ns.length-1,j+range);k++)ns[k].open[side>0?1:0]=true;
  }
  for(const i of data.cross){
    ns[i].zebra=true;
    if(ns[i+1])ns[i+1].zebra=true;
  }
  for(const i of data.signals){
    const nearest=Object.entries(data.names).find(([_,j])=>Math.abs(j-i)<9);
    ns[i].signal=nearest?.[0]||'';
    for(const dir of [1,-1]){
      const approach=data.cross.filter(j=>(i-j)*dir>1&&(i-j)*dir<17);
      const stop=(approach.length?approach.at(dir>0?-1:0):i-dir*5)-dir*2;
      if(ns[stop])(ns[stop].stop??=[]).push(dir);
      for(const delta of [9,19]){
        const n=ns[stop-dir*delta];
        if(n&&n.gap>19&&!n.tunnel)(n.arrows??=[]).push(dir);
      }
    }
  }
}
function turn(B,p,x,dir,kind){
  const v=(u,d)=>at(p,x+dir*u,.036+sag(x+dir*u,p.fall||0),dir*d);
  const poly=(a,b,c,d)=>B.paint.quad(v(...a),v(...b),v(...c),v(...d),white);
  poly([-.09,-1.95],[.09,-1.95],[.09,.20],[-.09,.20]);
  if(kind.includes('through')||kind.includes('merge')||kind==='none'){
    poly([-.09,0],[.09,0],[.09,.96],[-.09,.96]);
    poly([-.49,.7],[.49,.7],[.058,2],[-.058,2]);
  }
  for(const sign of [-1,1])if(kind.includes(sign>0?'right':'left')){
    poly([-.09,-.12],[.09,-.12],[.78*sign+.1,.84],[.78*sign-.1,.84]);
    poly([.25*sign,1],[.96*sign,.26],[1.14*sign,1.45],[1.07*sign,1.48]);
  }
}
function junction(n,box,B,dir,res,board,chunk,i){
  const side=-dir,edge=side*(n.hw+(n.site ? .35 : .55)),arm=Math.min(4,n.hw*.62);
  const x=edge+dir*arm,head=5.26;
  if(n.site&&!n.crossTraffic){
    const [a,,b]=at(n,x);
    res.field?.pool(a,b,25);
    box(edge,6.99,0,.128,1.56,.128,0x4c5356);
    box(edge+dir,7.73,0,2.12,.105,.12,0x565f66);
    box(edge+dir*2,7.67,0,.96,.15,.46,0x555b61);
    const led=(u,d)=>at(n,edge+dir*2+u,7.588,d);
    B.lamp.quad(led(-.43,-.18),led(.43,-.18),led(.43,.18),led(-.43,.18),0xfff5da);
  }
  box(edge,3.14,0,.19,6.28,.19,0x414951);
  box(edge+dir*arm/2,head+.35,0,arm+.2,.13,.14,0x4c5356);
  box(x,head,0,1.52,.59,.28,0x2d3536);
  box(x,head+.31,-dir*.21,1.61,.08,.63,0x242c2e);
  const L=batch(chunk,res.lights[0]);
  const a=(u,h)=>at(n,x+u*dir,head+h,-dir*.153);
  L.quad(a(-.72,-.24),a(.72,-.24),a(.72,.24),a(-.72,.24));
  const face=L.finish();
  face.userData.signalPhase=i%67;
  if(n.crossTraffic)face.userData.crossTraffic=true;
  chunk.userData.lights.push(face);
  if(n.signal){
    box(x,head+.89,0,3.18,.69,.1,0x5b666b);
    board(n,x,head+.89,-dir*.06,3.15,.66,dir,n.signal);
  }
}
function tunnel(B,p,q,box,i,board,ns){
  const arch=(a,k)=>at(a,Math.cos(k*Math.PI/12)*(a.hw+.42),3.97+2.07*Math.sin(k*Math.PI/12));
  // A separate embankment caps the opening between the two DEM cut faces.
  for(const side of [-1,1]){
    const edge=a=>at(a,side*8,8.7),top=a=>at(a,side*27,14);
    B.terrain.quad(edge(p),top(p),top(q),edge(q),0x496035);
    B.terrain.quad(top(p),at(p,side*36,-4),at(q,side*36,-4),top(q),0x3e5538);
  }
  B.terrain.quad(at(p,-8,8.7),at(p,8,8.7),at(q,8,8.7),at(q,-8,8.7),0x496035);
  for(let k=0;k<12;k++){
    B.solid.quad(arch(p,k),arch(p,k+1),arch(q,k+1),arch(q,k),k%4?0x464b51:0x4e555b);
  }
  for(const side of [-1,1]){
    const w=(a,h)=>at(a,(a.hw+.42)*side,h);
    for(const [lo,hi,tint] of [[-.1,.73,0x66686c],[.73,.82,0x385373],[.82,3.98,0xacafa7]])
      B.solid.quad(w(p,lo),w(p,hi),w(q,hi),w(q,lo),tint);
    if(i%5===0){
      const x=side*p.hw*.7;
      box(x,5.22,0,.32,.17,2.65,0x2e343a);
      B.lamp.quad(at(p,x-.14,5.12,-1.2),at(p,x+.14,5.12,-1.2),at(p,x+.14,5.12,1.2),at(p,x-.14,5.12,1.2),0xfff3cc);
    }
    if(i%4===0)box(side*(p.hw+.4),1.97,0,.1,4,.035,0x454e55);
  }
  if(!ns[i-1].tunnel||!q.tunnel){
    const dir=q.tunnel?1:-1;
    for(const side of [-1,1])box(side*(p.hw+2.9),3,0,5,7,1.6,0x88877e);
    box(0,7.65,0,p.w+11,3.2,2,0x929089);
    for(let k=0;k<12;k++){
      const a=arch(p,k),b=arch(p,k+1);
      B.solid.quad(a,b,[b[0],p.y+6.3,b[2]],[a[0],p.y+6.3,a[2]],0x929089);
    }
    board(p,0,7.03,-dir*1.02,4,.8,dir,'鳥越トンネル');
  }
}
export function pavement(ctx,i,box){
  const {ns,B,res,board,chunk}=ctx;
  const p=ns[i],q=ns[i+1];
  if(p.site&&p.site===q.site)return airaPavement(ctx,i,box,junction,turn);
  const band=(a,b,c,d,h,col,mesh=B.solid)=>mesh.quad(at(p,a,h),at(p,b,h),at(q,d,h),at(q,c,h),col);
  const wall=(x,y,l,h,col)=>B.solid.quad(at(p,x,l),at(p,x,h),at(q,y,h),at(q,y,l),col);
  const paint=(x,y,width,color=white,h=.019)=>band(x-width/2,x+width/2,y-width/2,y+width/2,h,color,B.paint);
  const roadTint=p.tunnel?0x888888:(p.bridge?0xe1e1e2:0xffffff);
  B.road.quad(at(p,-p.hw),at(p,p.hw),at(q,q.hw),at(q,-q.hw),roadTint,
    -p.hw/3.3,0,p.hw/3.3,0);
  if(p.tunnel)tunnel(B,p,q,box,i,board,ns);
  if(p.bridge!==q.bridge || p.bridge&&i%16===0)box(0,.008,0,p.w,.014,.115,0x33353a);
  const cross=p.zebra;
  if(cross){
    const stripes=Math.floor((p.hw-.22)/.84);
    for(let j=-stripes;j<=stripes;j++){
      if(p.island>0&&Math.abs(j*.84-p.mid)<p.island+.18)continue;
      paint(j*.84,j*.84,.43,white,.031);
    }
  }
  if(p.island||q.island){
    const l=p.mid-p.island,r=p.mid+p.island,L=q.mid-q.island,R=q.mid+q.island;
    wall(l,L,0,.21,0xa09f97);wall(r,R,0,.21,0xa09f97);
    band(l,r,L,R,.21,0xc9c8b9);
    if(p.island>.79&&q.island>.79)band(l+.19,r-.19,L+.19,R-.19,.221,0x64704c);
    if(i%6===0&&p.island>.24){
      box(p.mid,.55,0,.09,.72,.09,metal);
      box(p.mid,.88,0,.17,.16,.1,0xffa62b);
    }
  }else if(!cross&&p.gap>9){
    if(p.coast||p.tunnel||p.f+p.b===2)paint(p.mid,q.mid,.16,yellow);
    else paint(p.mid,q.mid,.16);
  }
  for(const side of [-1,1]){
    const x=p.hw*side,y=q.hw*side,open=p.open[side>0?1:0];
    const inner=p.mid+side*p.island,next=q.mid+side*q.island;
    const outer=x-side*p.verge,end=y-side*q.verge;
    const count=side<0?p.f:p.b;
    const lane=(outer-inner)/count;
    if(!open&&!cross)paint(outer,end,.145);
    if(!cross&&p.gap>10){
      if(p.island>0)paint(inner+side*.22,next+side*.22,.14);
      for(let k=1;k<count;k++){
        if(p.dist%10<5 || p.gap<39)paint(inner+lane*k,next+(end-next)*k/count,.132);
      }
    }
    if(p.stop?.includes(-side)){
      const t=(outer+inner)/2;
      box(t,.026,0,Math.abs(outer-inner),.016,.43,white);
    }
    if(p.arrows?.includes(-side)&&!cross){
      const arrows=(side<0?p.out:p.incoming).split('|');
      for(let j=0;j<count;j++)turn(B,p,outer-lane*(j+.5),-side,Math.abs(i-763)<45?(-side>0?'right':'left'):arrows[j]||'through');
    }
    if(p.signal!==undefined)junction(p,box,B,-side,res,board,chunk,i);
    if(i===ns.length-2&&q.signal!==undefined){
      const endBox=(x,h,d,...args)=>box(x,h,d+q.dist-p.dist,...args);
      junction(q,endBox,B,-side,res,board,chunk,i+1);
    }
    if(!open){
      const w=p.coast||p.bridge?1.03:2.44;
      band(x,x+side*w,y,y+side*w,.134,i%4?0xa09b90:0x96948e);
      band(x,x+side*.22,y,y+side*.22,.145,0xd9d9cd);
      wall(x,y,-.08,.145,0xb8b6ae);
      if(i%9===0&&!p.tunnel){
        const off=x-side*.19;
        box(off,.006,0,.29,.01,.78,0x20282d);
        for(let j=0;j<7;j++)box(off,.014,j*.101-.30,.27,.008,.034,metal);
      }
      if((p.bridge||p.coast)&&!p.tunnel){
        const X=x+side*.63,Y=y+side*.63;
        if(p.bridge||side<0){
          wall(X,Y,.38,.54,metal);wall(X,Y,.62,.84,0xd6d8d7);
          band(X,X+side*.16,Y,Y+side*.16,.84,0xc5c9ca);
          if(i%2===0)box(X+side*.08,.48,0,.135,.96,.145,metal);
          if(i%7===0)box(X,.87,0,.13,.145,.09,side<0?white:yellow);
        }else wall(X,Y,.12,.57,0x747571);
      }
    }
  }
  if(p.tunnel)return;
  if(i===0||i===ns.length-2){
    const end=i===0?p:q,dir=i===0?-1:1;
    const finish=(x,d)=>at(end,x,-.02,dir*d);
    B.road.quad(finish(-end.hw,0),finish(end.hw,0),finish(end.hw,33),finish(-end.hw,33),0xe6e6e6,0,0,end.w/3.3,0);
    // The terminal signal doubles as the end marker. Keep the surface
    // beyond it continuous for the chase camera when turning around.
  }
  for(const {side,sin,cos,width} of p.arms){
    const corner=(u,v)=>{
      const a=at(p,side*(p.hw-.4+cos*v-sin*u),-.018,sin*v+cos*u);
      if(v>4)a[1]=ctx.ground(a[0],a[2])+.12;
      return a;
    };
    const w=width*.5;
    for(let d=-2;d<31;d+=6){
      B.road.quad(corner(-w,d),corner(w,d),corner(w,d+6),corner(-w,d+6),0xececec,0,0,width/3.3,0);
      for(const side of [-1,1]){
        const u=side*w,a=corner(u,d),b=corner(u,d+6);
        B.solid.quad(a,b,[b[0],b[1]-1.6,b[2]],[a[0],a[1]-1.6,a[2]],0x807d73);
      }
    }
    if(width>=6){
      const mark=(u,v)=>{const a=corner(u,v);a[1]+=.025;return a};
      B.paint.quad(mark(-w+1,3),mark(w-1,3),mark(w-1,3.36),mark(-w+1,3.36),white);
    }
  }
  if(i%19===5&&p.gap>32){
    const side=seed(i)>.5?1:-1,x=side*(p.hw-.39);
    band(x-.12,x+.12,x-.04,x+.28,.007,0x383b40,B.paint);
  }
}
