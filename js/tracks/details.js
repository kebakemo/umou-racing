// One texture atlas and one indexed batch per stretch. Positions are in metres.
let material;
function roadsideMaterial() {
  if (material) return material;
  const atlas = document.createElement('canvas');
  atlas.width = atlas.height = 1024;
  const c = atlas.getContext('2d');
  c.fillStyle = 'white';
  c.fillRect(0,0,1024,1024);
  const labels = ['','››','‹‹','SOS','P','100','50','200','300','400','500','600','700','800','900','1000'];
  labels.forEach((label,i)=>{
    if (!i) return;
    c.save();
    c.translate((i%4)*256, Math.floor(i/4)*256);
    c.fillStyle = i<3 ? '#ffb312' : i<5 ? '#097961' : '#e5e7df';
    c.fillRect(0,0,256,256);
    c.fillStyle = c.strokeStyle = i===3||i===4 ? 'white' : '#151e27';
    c.lineWidth=8;
    c.strokeRect(10,10,236,236);
    c.textAlign='center';
    c.textBaseline='middle';
    c.font='900 '+(i<3?224:112)+'px sans-serif';
    c.fillText(label,128,126,212);
    c.restore();
  });
  const map = new THREE.CanvasTexture(atlas);
  map.encoding = THREE.sRGBEncoding;
  map.anisotropy = 4;
  material = new THREE.MeshBasicMaterial({map, vertexColors:true,side:THREE.DoubleSide});
  return material;
}

function batch(parent) {
  const pos=[], colors=[], uv=[], index=[];
  const color = new THREE.Color();
  function quad(a,b,c,d,tint,tile=0) {
    const i=pos.length/3;
    pos.push(...a,...b,...c,...d);
    color.setHex(tint).convertSRGBToLinear();
    for(let k=0;k<4;k++) colors.push(color.r,color.g,color.b);
    const u=(tile%4)*.25+.004,v=1-Math.floor(tile/4)*.25-.004;
    uv.push(u,v-.242,u+.242,v-.242,u+.242,v,u,v);
    index.push(i,i+1,i+2,i,i+2,i+3);
  }
  function finish(){
    if(!pos.length)return;
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    g.setIndex(index);
    g.computeBoundingSphere();
    const mesh=new THREE.Mesh(g,roadsideMaterial());
    mesh.name='Roadside details';
    parent.add(mesh);
    stretches.push(mesh);
  }
  return {quad,finish};
}
const stretches=[];
export function cullDetails(camera) {
  for (const mesh of stretches) {
    if (!mesh.parent.visible) continue;
    const {center,radius}=mesh.geometry.boundingSphere;
    mesh.visible=center.distanceToSquared(camera.position)<(radius+255)**2;
  }
}

export function detailRoute(parent,nodes,kind,cross) {
  const urban=kind==='shuto', mountain=kind==='touge';
  let b=batch(parent), distance=0, next=0, count=0, chunk=0;
  for(let i=1;i<nodes.length;i++){
    const a=nodes[i-1], n=nodes[i];
    const dx=n.x-a.x,dz=n.z-a.z,len=Math.hypot(dx,dz);
    if(!len||len>30)continue;
    distance+=len;
    if(distance<next) continue;
    if(distance-chunk>325){ b.finish(); b=batch(parent); chunk=distance; }
    next=distance+(urban?9:6);
    count++;
    const tx=dx/len,tz=dz/len,slope=(n.y-a.y)/len;
    const half=n.w/2;
    const point=(x,h,z)=>[n.x+x*n.nx+z*tx,n.y+cross(n,x)+h+slope*z,n.z+x*n.nz+z*tz];
    const strip=(x,w,z,l,h,col)=>b.quad(point(x-w,h,z),point(x+w,h,z),point(x+w,h,z+l),point(x-w,h,z+l),col);
    for(const side of [-1,1]){
      if(urban && !(side>0?n.wallR:n.wallL))continue;
      const edge=side*(half-.65);
      // Narrow repairs and worn tar seams, staggered independently of the lane markings.
      if((i*7+count+side*5)%17===0 && half>3){
        const x=side*(half-1.16),w=.12+.1*Math.abs(Math.sin(i));
        const z=-.7-.36*Math.sin(i*4.2);
        const tint=urban?0x32363a:mountain?0x45484a:0x36393d;
        b.quad(point(x-w,.015,z),point(x+w,.015,z+.15),point(x+w*.8,.015,.8),point(x-w*1.1,.015,.74),tint);
        strip(x-w,.016,z+.02,.65,.019,0x282a2b);
        strip(x+w,.021,.13,.56,.019,0x2a2d30);
      }
      // Cast iron storm drains with six slots and a concrete rim.
      if(count%3===0){
        strip(edge,.132,-.38,.76,.018,0x62666a);
        for(let j=0;j<6;j++)strip(edge,.102,-.33+j*.115,.066,.023,0x21272c);
      }
      const offset=urban?-.16:mountain?.91:kind==='circuit'?2.64:kind==='nring'?2.28:4.7;
      const x=side*(half+offset);
      const post=(h,w,y,col,tile=0,z=0)=>{
        const s=(tz*n.nx-tx*n.nz)>0?1:-1;
        b.quad(point(x+s*w,y,z),point(x-s*w,y,z),point(x-s*w,y+h,z),point(x+s*w,y+h,z),col,tile);
      };
      const base=urban?.64:0;
      post(1.12,.065,base,0x9ca7ad);
      post(.24,.07,base+.81,0x1a222b,0,-.012);
      post(.112,.051,base+.88,side>0?0xff822c:0xfff7c5,0,-.024);
      if(urban){
        // Wall reflectors, expansion joints and tunnel evacuation markers.
        const face=(h,w,y,col)=>b.quad(point(x,y,-w),point(x,y,w),point(x,y+h,w),point(x,y+h,-w),col);
        if(count%3===0) face(.89,.017,.05,0x42454a);
        face(.24,.26,.55,0x283138);
        face(.08,.19,.80,n.tun?0x58ffc1:0xffac40);
        if(side===-1 && count%24===0)post(.84,.5,1.52,0xffffff,3,-.05);
      }else{
        const ahead=nodes[Math.min(i+Math.max(1,Math.round(14/len)),nodes.length-1)];
        const bend=((ahead.x-n.x)*n.nx+(ahead.z-n.z)*n.nz);
        if(bend*side < -1.1 && count%2===0){
          post(.71,.48,1.04,0xffffff,(tx*(ahead.z-n.z)-tz*(ahead.x-n.x))>0?1:2,-.04);
        }
        if(mountain||kind==='nring'){
          // Seeded grass clumps outside the drivable edge.
          for(let k=0;k<12;k++){
            const p=x+side*(.24+.11*(k%4)),z=(k-6)*.31;
            const h=.14+.25*Math.abs(Math.sin(i*7+k));
            b.quad(point(p,-.06,z),point(p,.01,z+.18),point(p+.06,h,z+.14),point(p+.06,h,z+.12),[0x647340,0x758547,0x455b34][k%3]);
          }
        }
      }
    }
    if(urban && count%8===0 && n.wallL && n.wallR){
      strip(0,half-.25,-.08,.16,.016,0x272b31);
      strip(0,half-.25,-.018,.036,.022,0x707780);
    }
  }
  b.finish();
}

export function detailPort(parent,boxes) {
  const b=batch(parent);
  for(const box of boxes){
    if(!box.hd) continue;
    const {x,z,hw,hd,cos,sin,maxY}=box;
    for(const side of [-1,1]){
      const p=(u,y,depth=.035)=>[x+cos*u+sin*side*(hd+depth),y,z-sin*u+cos*side*(hd+depth)];
      const panel=(u,y,w,h,col,d)=>b.quad(p(u,y,d),p(u+w,y,d),p(u+w,y+h,d),p(u,y+h,d),col);
      for(let y=0;y<Math.min(maxY,8);y+=4){
        panel(-.026,y+.12,.052,3.76,0x252a32);
        for(const u of [-1.42,-.46,.46,1.42]){
          panel(u,y+.2,.061,3.6,0x949fa5,.06);
          panel(u-.12,y+1,.27,.1,0x353940,.075);
        }
        panel(.62,y+2.86,.59,.38,0xe0d9bf,.08);
        for(let j=0;j<3;j++)panel(.68,y+2.91+j*.1,.4,.04,0x394052,.09);
        panel(-1.17,y+.48,.46,.31,0xf5ac27,.08);
      }
    }
  }
  b.finish();
}
export function detailStrip(parent,start,z,width,height,length){
  const b=batch(parent);
  for(let distance=width===18?10:0;distance<=length;distance+=10)for(const s of [-1,1]){
    const d=distance>1000?distance-1000:distance;
    const x=start+distance,edge=z+s*width;
    const l=s*(d%100===0?1.7:d%50===0?.92:.45);
    b.quad([x,height,edge],[x+.13,height,edge],[x+.13,height,edge-l],[x,height,edge-l],d%100?0xc1c3be:0xffb229);
    if(d>0&&d%100===0 && d<=1000){
      const y=height+.25;
      // Clamp to the wall, leaving the test pad's flat markers unchanged.
      if(width===18){
        for(const h of [.52,.93]){
          b.quad([x-.08,h,edge],[x+.08,h,edge],[x+.08,h,edge+s*.7],[x-.08,h,edge+s*.7],0x5e6570);
        }
        b.quad([x-.01,.015,edge-.06],[x-.01,.015,edge+.06],[x-.01,y,edge+.06],[x-.01,y,edge-.06],0x505860);
      }
      b.quad([x,y,edge-.65],[x,y,edge+.65],[x,y+.85,edge+.65],[x,y+.85,edge-.65],0xffffff,d===100?5:5+d/100);
    }
  }
  b.finish();
}
