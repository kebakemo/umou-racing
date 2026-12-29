// Layered evergreen silhouettes on intersecting planes. The texture is shared
// between courses, with per-instance colour, height and rotation.
let canopy;
export function pines(count) {
  if(!canopy){
    const c=document.createElement('canvas');
    c.width=384;c.height=768;
    const g=c.getContext('2d');
    let seed=241;
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    g.fillStyle='#42392e';
    g.beginPath();g.moveTo(183,768);g.lineTo(192,6);g.lineTo(202,768);g.fill();
    for(let i=0;i<340;i++){
      const y=650-i*1.87,side=i%2?1:-1;
      const width=(y/650)**.77*155*(.4+random()*.66)+3;
      const rise=width*(random()*.5+.16);
      const light=random();
      for(let j=0;j<36;j++){
        const u=random(),x=192+side*width*u;
        const h=y+rise*u+random()*12;
        const len=(.35+random())*(9+width*.14);
        g.fillStyle=light+random()*.6>1.19?'#729058':light>.43?'#416448':'#203e37';
        g.beginPath();g.moveTo(x-side*10,h+6);
        g.lineTo(x+side*len,h-len*random());g.lineTo(x,h+len*.6);g.fill();
      }
    }
    const map=new THREE.CanvasTexture(c);
    map.encoding=THREE.sRGBEncoding;
    canopy=new THREE.MeshBasicMaterial({map,side:THREE.DoubleSide,alphaTest:.42});
  }
  const geom=new THREE.BufferGeometry(),pos=[],uv=[],idx=[];
  for(let i=0;i<3;i++){
    const x=Math.cos(i*Math.PI/3)*3.3,z=Math.sin(i*Math.PI/3)*3.3,k=4*i;
    pos.push(-x,-7,z,x,-7,-z,x,7,-z,-x,7,z);
    uv.push(0,0,1,0,1,1,0,1);
    idx.push(k,k+1,k+2,k,k+2,k+3);
  }
  geom.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geom.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geom.setIndex(idx);
  const mesh=new THREE.InstancedMesh(geom,canopy,count);
  for(let i=0;i<count;i++){
    const f=.66+.32*Math.sin(i*16.34);
    mesh.setColorAt(i,new THREE.Color(f+.12,f,f*.93));
  }
  return mesh;
}

export function foothills(parent){
  // Two irregular ridgelines behind the driving area.
  for(let tier=0;tier<2;tier++){
    const pos=[],colors=[],index=[],r=385+tier*156;
    for(let i=0;i<=192;i++){
      const a=i*Math.PI/96;
      const h=37+tier*31+13*Math.sin(5*a+tier)+8*Math.cos(13*a)+4*Math.sin(27*a)+2*Math.sin(71*a);
      for(const [radius,y] of [[r-70,-6],[r,h]]){
        pos.push(radius*Math.cos(a),y,radius*Math.sin(a));
        const light=(y>0?.12:.055)+tier*.067+.022*Math.sin(12*a);
        colors.push(light*.73,light*1.23,light*1.28);
      }
      const k=i*2;
      if(i)index.push(k-2,k-1,k,k,k-1,k+1);
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    g.setIndex(index);
    parent.add(new THREE.Mesh(g,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide})));
  }
}
