import {elevations} from './architecture.js';
// Static geometry is merged by material and road section. Units are metres.
export const point=(n,x,h=0,d=0)=>[n.x+n.nx*x+n.tx*d,n.y+h+n.slope*d,n.z+n.nz*x+n.tz*d];
export const seed=i=>{const x=Math.sin(i*52.613+7.23)*13457.11;return x-Math.floor(x)};
export const lerp=(a,b,f)=>a+(b-a)*f;
export function batch(parent,material){
  const pos=[],col=[],uv=[],indices=[],c=new THREE.Color();
  function quad(a,b,d,e,tint=0xffffff,u=0,v=0,r=1,t=1){
    const k=pos.length/3;
    pos.push(...a,...b,...d,...e);
    c.setHex(tint).convertSRGBToLinear();
    for(let j=0;j<4;j++)col.push(c.r,c.g,c.b);
    uv.push(u,v,r,v,r,t,u,t);
    indices.push(k,k+1,k+2,k,k+2,k+3);
  }
  function finish(){
    if(!indices.length)return;
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    g.setIndex(indices);
    if(!material.isMeshBasicMaterial)g.computeVertexNormals();
    const m=new THREE.Mesh(g,material);
    m.receiveShadow=true;
    m.castShadow=!!material.userData.castsShadow;
    parent.add(m);
    return m;
  }
  return {quad,finish};
}
function surface(draw,w=512,h=w){
  const el=document.createElement('canvas');el.width=w;el.height=h;
  draw(el.getContext('2d'),w,h);
  const t=new THREE.CanvasTexture(el);
  t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=4;t.encoding=THREE.sRGBEncoding;
  return t;
}
function asphalt(g,w,h){
  const img=g.createImageData(w,h);
  for(let i=0;i<w*h;i++){
    const x=i%w,y=i>>9;
    const a=84+seed(i)*36-18+seed((x>>3)+(y>>3)*64)*5-8*Math.cos(4*Math.PI*x/w);
    img.data.set([a,a+2,a+5,255],i*4);
  }
  g.putImageData(img,0,0);
  for(let i=0;i<2600;i++){
    g.fillStyle=i%3===0?'#ffffff15':'#14182445';
    g.fillRect(seed(41*i)*w,seed(17*i)*h,1.5,1.4);
  }
  g.strokeStyle='#181a2466';g.lineWidth=1.3;
  g.beginPath();g.moveTo(12,92);
  for(let i=0;i<36;i++)g.lineTo(12+i*1.8,92+i*5+seed(i)*11);g.stroke();
}
// Crossed cutout planes cost four triangles per crown, also in rear view.
function canopy(g){
  for(let k=0;k<65;k++){
    const a=k*2.4,r=Math.sqrt(seed(k))*.97;
    const x=128+Math.sin(a)*r*91,y=117+Math.cos(a)*r*83;
    const light=32-y*.073+seed(k+88)*12;
    for(let j=0;j<120;j++){
      const i=k*150+j,b=i*2.4,s=Math.sqrt(seed(i+18))*34;
      const u=x+Math.sin(b)*s,v=y+Math.cos(b)*s;
      g.fillStyle='hsl('+(73+seed(i+31)*28)+',23%,'+(light+seed(i)*10-(v-y)*.37)+'%)';
      g.fillRect(u,v,1+seed(i+7)*4,1+seed(i+2)*3);
    }
  }
}
function facade(g,w,h){
  g.fillStyle='#dfddd4';g.fillRect(0,0,w,h);
  g.fillStyle='#abaea8';g.fillRect(0,0,w,4);
  g.fillStyle='#797f7f';g.fillRect(24,47,206,135);
  const glass=g.createLinearGradient(0,40,0,190);
  glass.addColorStop(0,'#668392');glass.addColorStop(.6,'#425663');glass.addColorStop(1,'#303c42');
  g.fillStyle=glass;g.fillRect(30,53,194,123);
  for(const x of [92,157]){g.fillStyle='#b1b6ad';g.fillRect(x,50,5,130)}
  g.fillStyle='#2c33364a';g.fillRect(30,54,192,17);g.fillRect(19,181,218,11);
  g.fillStyle='#fafaf6';g.fillRect(18,179,220,5);
}
export function resources(data){
  const shared={vertexColors:true,side:THREE.DoubleSide};
  const lambert=map=>new THREE.MeshLambertMaterial({...shared,map});
  const walls=lambert(surface(facade,256));
  walls.emissive.setHex(0x1b2125).convertSRGBToLinear();
  const elevation=lambert(surface(elevations,1024));
  elevation.emissive.setHex(0x090c10);
  elevation.userData.castsShadow=true;
  const tiles=new Map();
  const labels=surface(g=>{
    const put=(key,draw)=>{
      if(tiles.has(key))return;
      const k=tiles.size,x=k%4*512,y=(k>>2)*104;
      if(y+104>4096)return;
      tiles.set(key,[(x+2)/2048,1-(y+102)/4096,(x+510)/2048,1-(y+2)/4096]);
      g.save();g.translate(x,y);draw();g.restore();
    };
    function rect(bg,fg){
      g.fillStyle=bg;g.fillRect(0,0,512,104);
      g.strokeStyle=fg;g.lineWidth=3;g.strokeRect(8,8,496,88);
      g.fillStyle=fg;g.textAlign='center';g.textBaseline='middle';
    }
    put('route10',()=>{
      g.beginPath();
      g.moveTo(256,2);g.bezierCurveTo(521,2,552,10,430,55);
      g.quadraticCurveTo(256,148,82,55);g.bezierCurveTo(-40,10,-9,2,256,2);
      g.fillStyle='#0959b7';g.fill();
      g.fillStyle='#fff';g.textAlign='center';g.textBaseline='middle';
      g.scale(5,1);g.font='bold 14px sans-serif';g.fillText('国道',51,15);
      g.font='bold 45px sans-serif';g.fillText('10',51,46);
      g.font='bold 10px sans-serif';g.fillText('ROUTE',51,75);
    });
    for(const name of [...Object.keys(data.names),...Object.keys(data.bridges)])put(name,()=>{
      rect('#fafbf5','#164282');g.font='bold 59px sans-serif';g.fillText(name,256,52,470);
    });
    for(const dir of ['右','左']){
      put('turn'+dir,()=>{
        rect('#0753a6','#ffffff');g.font='bold 64px sans-serif';
        g.fillText(dir==='右'?'鹿児島　10　→':'←　10　加治木',256,50,455);
      });
    }
    for(const dir of ['鹿児島','姶良','加治木','霧島','磯','帖佐','鹿児島市街','鹿児島駅']){
      put('to'+dir,()=>{
        rect('#0753a6','#ffffff');g.font='bold 66px sans-serif';g.fillText('↑',61,49);
        g.font='bold 54px sans-serif';g.fillText(dir,238,51,248);
        g.beginPath();g.moveTo(368,17);g.lineTo(476,17);g.lineTo(454,87);g.lineTo(390,87);g.closePath();g.stroke();
        g.font='bold 44px sans-serif';g.fillText('10',422,50);
      });
    }
    put('鳥越トンネル',()=>{rect('#28363b','#fcf8ea');g.font='bold 54px sans-serif';g.fillText('鳥 越 ト ン ネ ル',256,51)});
    for(const side of [-1,1])put('parking'+side,()=>{
      rect('#faf9ee','#203e74');g.font='bold 72px sans-serif';
      g.fillText(side<0?'←  P   駐車場':'駐車場   P  →',256,52,465);
    });
    for(const [k,txt] of [['schoolZone','通 学 路'],['schoolEnd','走行区間ここまで']])put(k,()=>{
      rect('#124875','#fffdf0');g.font='bold 62px sans-serif';g.fillText(txt,256,50,456);
    });
    put('access',()=>{
      rect('#134d83','#f5f4e9');g.font='bold 66px sans-serif';g.fillText('入 口   ＩＮ',256,52,465);
    });
    for(const [i,,label] of data.shops)put('shop'+label,()=>{
      const colors=['#b62d1a','#074683','#087155','#dd5522','#233244'];
      const brand={'すき家':'#c3241a','Honda Cars 鹿児島北 姶良店':'#bb202b','ダイハツ':'#ba211a','薩摩蒸氣屋':'#735339','セブン-イレブン':'#137959','モスバーガー':'#136143','Eneos':'#ec4415','ほっともっと':'#c82919','メガネのヨネザワ':'#184a96'};
      rect(brand[label]||colors[i%5],'#fffbf0');g.font='bold 63px sans-serif';g.fillText(label==='Eneos'?'ENEOS':label,256,52,465);
    });
  },2048,4096);
  labels.wrapS=labels.wrapT=THREE.ClampToEdgeWrapping;
  const signal=surface(g=>{
    for(let i=0;i<3;i++){
      g.fillStyle='#1d2526';g.fillRect(0,i*80,240,80);
      for(let k=0;k<3;k++){
        g.beginPath();g.arc(40+k*80,i*80+40,30,0,Math.PI*2);
        g.fillStyle=k===i?['#10ffd1','#ffbe16','#ff2320'][i]:'#080e14';g.fill();
      }
    }
  },240,240);
  const lights=[0,1,2].map(k=>{
    const tex=signal.clone();tex.repeat.set(1,1/3);tex.offset.y=(2-k)/3;tex.needsUpdate=true;
    return new THREE.MeshBasicMaterial({...shared,map:tex,toneMapped:false});
  });
  const leaves=new THREE.MeshLambertMaterial({...shared,map:surface(canopy,256),alphaTest:.38,emissive:0x0f100d});
  leaves.emissiveMap=leaves.map;leaves.emissiveIntensity=9;
  walls.userData.castsShadow=leaves.userData.castsShadow=true;
  return {tiles,lights,materials:{
    road:lambert(surface(asphalt)),wall:walls,elevation,
    leaves,
    solid:lambert(null),paint: new THREE.MeshLambertMaterial({...shared,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2}),
    terrain:lambert(null),label:new THREE.MeshBasicMaterial({...shared,map:labels,alphaTest:.44}),
    lamp:new THREE.MeshBasicMaterial(shared)
  }};
}
export function panels(B,res){
  return (p,x,h,d,w,height,dir,label)=>{
    const tile=res.tiles.get(label);
    if(!tile)return;
    const corner=(u,v)=>point(p,x+u*w*dir,h+v*height,d);
    B.label.quad(corner(-.5,-.5),corner(.5,-.5),corner(.5,.5),corner(-.5,.5),0xffffff,...tile);
  };
}
