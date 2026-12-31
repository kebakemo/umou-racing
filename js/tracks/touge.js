import { fittings, point, strip, runout } from './structures.js';
import { pines, foothills } from "./forest.js";
import { detailRoute } from "./details.js";
import "./circuit.js";
import { tougeWorldGroup } from "../graphics/renderer.js";

export const tougeState = {
  get tougeClosestIdx() { return tougeClosestIdx; }, set tougeClosestIdx(value) { tougeClosestIdx = value; },
};

const TOUGE_CTRL = [
        { x: -130, z: -420, y: 118, w: 12.0, bank:  0.00, name: 'スタート (山頂)' },
        { x: -240, z: -405, y: 113, w: 11.5, bank:  0.02, name: '第1コーナー進入' },
        { x: -355, z: -365, y: 108, w: 12.4, bank:  0.04, name: '山頂ヘアピン進入' },
        { x: -380, z: -305, y: 104, w: 12.8, bank:  0.05, name: '山頂ヘアピン' },
        { x: -305, z: -260, y: 100, w: 11.8, bank:  0.03, name: '東向き立ち上がり' },
        { x: -160, z: -285, y: 94,  w: 11.4, bank: -0.03, name: '高速S字1' },
        { x: -10,  z: -250, y: 88,  w: 11.4, bank:  0.03, name: '高速S字2' },
        { x: 140,  z: -285, y: 82,  w: 11.4, bank: -0.03, name: '高速S字3' },
        { x: 290,  z: -275, y: 76,  w: 11.5, bank:  0.01, name: 'つづら折り進入' },
        { x: 415,  z: -250, y: 72,  w: 12.4, bank:  0.04, name: '第1ヘアピン進入' },
        { x: 445,  z: -195, y: 69,  w: 12.8, bank:  0.05, name: '第1ヘアピン (右)' },
        { x: 375,  z: -150, y: 66,  w: 12.0, bank:  0.03, name: '第1ヘアピン出口' },
        { x: 245,  z: -140, y: 60,  w: 11.4, bank: -0.01, name: '連絡ストレート1' },
        { x: 165,  z: -100, y: 57,  w: 12.6, bank: -0.04, name: '第2ヘアピン進入' },
        { x: 195,  z: -40,  y: 54,  w: 12.8, bank: -0.05, name: '第2ヘアピン (左)' },
        { x: 325,  z: -25,  y: 48,  w: 11.6, bank:  0.00, name: '連絡ストレート2' },
        { x: 425,  z: 5,    y: 45,  w: 12.6, bank:  0.04, name: '第3ヘアピン進入' },
        { x: 430,  z: 65,   y: 42,  w: 12.8, bank:  0.05, name: '第3ヘアピン (右)' },
        { x: 325,  z: 95,   y: 37,  w: 11.6, bank:  0.00, name: '連絡ストレート3' },
        { x: 205,  z: 115,  y: 33,  w: 12.6, bank: -0.04, name: '第4ヘアピン進入' },
        { x: 175,  z: 170,  y: 30,  w: 12.8, bank: -0.05, name: '第4ヘアピン (左)' },
        { x: 270,  z: 210,  y: 26,  w: 11.6, bank:  0.00, name: 'ロックシェッド進入' },
        { x: 385,  z: 225,  y: 22,  w: 12.4, bank:  0.04, name: 'ロックシェッド区間' },
        { x: 430,  z: 275,  y: 19,  w: 12.6, bank:  0.05, name: '第5ヘアピン (右)' },
        { x: 385,  z: 335,  y: 15,  w: 11.8, bank:  0.02, name: '通行止分岐 (行けない道)' },
        { x: 265,  z: 360,  y: 12,  w: 11.4, bank:  0.00, name: '谷越え橋アプローチ' },
        { x: 105,  z: 365,  y: 10,  w: 11.0, bank:  0.00, name: 'はし (渓谷ブリッジ)' },
        { x: -65,  z: 365,  y: 10,  w: 11.0, bank:  0.00, name: 'はし出口' },
        { x: -215, z: 345,  y: 6,   w: 11.4, bank:  0.02, name: '麓S字' },
        { x: -335, z: 365,  y: 3,   w: 11.6, bank: -0.02, name: '最終コーナー' },
        { x: -455, z: 340,  y: 0,   w: 13.0, bank:  0.00, name: 'フィニッシュ (麓)' }
      ];

      const tougeNodes = [];
      let tougeBuilt = false;
      let tougeClosestIdx = 0;

      function buildTougeWorld() {
        if (tougeBuilt) return;
        tougeBuilt = true;

        // Separate 2D horizontal spline (x,z) from vertical elevation (y) so tight hairpins never induce 3D vertical ripples!
        const vecs2D = TOUGE_CTRL.map(p => new THREE.Vector3(p.x, 0, p.z));
        const spline = new THREE.CatmullRomCurve3(vecs2D, false, 'centripetal', 0.5);
        const N = 2800; // ~1.2m smooth resolution over 3.4km
        const totalLen = spline.getLength();

        const rawPts = [];
        let cumDist = 0;
        for (let i = 0; i <= N; i++) {
          const u = i / N;
          const pt = spline.getPoint(u);
          if (i > 0) cumDist += Math.hypot(pt.x - rawPts[i - 1].x, pt.z - rawPts[i - 1].z);
          const fIdx = u * (TOUGE_CTRL.length - 1);
          const i0 = Math.min(TOUGE_CTRL.length - 2, Math.floor(fIdx));
          const i1 = i0 + 1;
          const frac = fIdx - i0;
          const sm = frac * frac * (3 - 2 * frac);
          rawPts.push({
            x: pt.x,
            y: TOUGE_CTRL[i0].y + (TOUGE_CTRL[i1].y - TOUGE_CTRL[i0].y) * sm,
            z: pt.z,
            w: TOUGE_CTRL[i0].w + (TOUGE_CTRL[i1].w - TOUGE_CTRL[i0].w) * sm,
            bank: TOUGE_CTRL[i0].bank + (TOUGE_CTRL[i1].bank - TOUGE_CTRL[i0].bank) * sm,
            name: frac < 0.5 ? TOUGE_CTRL[i0].name : TOUGE_CTRL[i1].name,
            dist: cumDist
          });
        }
        const tTitle = document.getElementById('touge-title');
        if (tTitle) tTitle.textContent = `TOUGE DOWNHILL ${(cumDist / 1000).toFixed(2)}km`;

        // Deep 48-pass Gaussian smoothing on elevation (y) and 24-pass on bank -> butter-smooth C2 slope with zero ripples or steps!
        for (let pass = 0; pass < 48; pass++) {
          const yCopy = rawPts.map(p => p.y);
          for (let i = 2; i < N - 1; i++) {
            rawPts[i].y = (yCopy[i - 2] + 2 * yCopy[i - 1] + 4 * yCopy[i] + 2 * yCopy[i + 1] + yCopy[i + 2]) / 10;
          }
        }
        for (let pass = 0; pass < 24; pass++) {
          const bCopy = rawPts.map(p => p.bank);
          for (let i = 2; i < N - 1; i++) {
            rawPts[i].bank = (bCopy[i - 2] + 2 * bCopy[i - 1] + 4 * bCopy[i] + 2 * bCopy[i + 1] + bCopy[i + 2]) / 10;
          }
        }

        for (let i = 0; i <= N; i++) {
          const prev = rawPts[Math.max(0, i - 1)];
          const next = rawPts[Math.min(N, i + 1)];
          const dx = next.x - prev.x;
          const dz = next.z - prev.z;
          const len = Math.hypot(dx, dz) || 1;
          rawPts[i].tx = dx / len;
          rawPts[i].tz = dz / len;
          rawPts[i].nx = -rawPts[i].tz;
          rawPts[i].nz = rawPts[i].tx;
          tougeNodes.push(rawPts[i]);
        }

        // Helper: find minimum 2D distance from (px, pz) to ANY non-local road node
        function minDistToAnyRoad(px, pz, ignoreIdx) {
          let minD2 = Infinity;
          for (let k = 0; k <= N; k += 5) {
            if (ignoreIdx !== undefined && Math.abs(k - ignoreIdx) < 56) continue;
            const dx = px - tougeNodes[k].x;
            const dz = pz - tougeNodes[k].z;
            const d2 = dx * dx + dz * dz;
            if (d2 < minD2) minD2 = d2;
          }
          return Math.sqrt(minD2);
        }

        // Japanese Touge Asphalt Texture (Yellow center line + white edge lines + rubber grooves)
        function createTougeRoadTex() {
          const c = document.createElement('canvas');
          c.width = 512; c.height = 512;
          const ctx = c.getContext('2d');
          ctx.fillStyle = '#20242b';
          ctx.fillRect(0, 0, 512, 512);
          for (let g = 0; g < 11000; g++) {
            const v = 26 + Math.floor(Math.random() * 22);
            ctx.fillStyle = `rgb(${v},${v+2},${v+4})`;
            ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
          }
          ctx.fillStyle = 'rgba(10,12,16,0.28)';
          ctx.fillRect(110, 0, 50, 512);
          ctx.fillRect(352, 0, 50, 512);
          ctx.fillStyle = '#f1f5f9';
          ctx.fillRect(14, 0, 8, 512);
          ctx.fillRect(490, 0, 8, 512);
          ctx.fillStyle = '#f59e0b';
          ctx.fillRect(252, 0, 8, 512);
          const tex = new THREE.CanvasTexture(c);
          tex.wrapS = THREE.ClampToEdgeWrapping;
          tex.wrapT = THREE.RepeatWrapping;
          tex.anisotropy = 4;
          return tex;
        }

        const roadPos = [], roadUv = [], roadIdx = [];
        const gutterLPos = [], gutterRPos = [], gutterIdx = [];
        const railLPos = [], railRPos = [], railIdx = [];
        const cliffPos = [], cliffIdx = [];
        const valleyPos = [], valleyIdx = [];

        for (let i = 0; i <= N; i++) {
          const nd = tougeNodes[i];
          const hw = nd.w * 0.5;
          const gw = hw + 0.65;
          const rw = hw + 1.05;
          // Symmetric banking around centerline (zero centerline wobble!)
          const bankHalf = Math.sin(nd.bank) * hw * 0.65;

          roadPos.push(nd.x + nd.nx * hw, nd.y + bankHalf, nd.z + nd.nz * hw);
          roadPos.push(nd.x - nd.nx * hw, nd.y - bankHalf, nd.z - nd.nz * hw);
          roadUv.push(0, i * 0.18, 1, i * 0.18);

          gutterLPos.push(nd.x + nd.nx * gw, nd.y + bankHalf - 0.12, nd.z + nd.nz * gw);
          gutterLPos.push(nd.x + nd.nx * hw, nd.y + bankHalf - 0.01, nd.z + nd.nz * hw);
          gutterRPos.push(nd.x - nd.nx * hw, nd.y - bankHalf - 0.01, nd.z - nd.nz * hw);
          gutterRPos.push(nd.x - nd.nx * gw, nd.y - bankHalf - 0.12, nd.z - nd.nz * gw);

          railLPos.push(nd.x + nd.nx * rw, nd.y + bankHalf + 0.15, nd.z + nd.nz * rw);
          railLPos.push(nd.x + nd.nx * rw, nd.y + bankHalf + 0.92, nd.z + nd.nz * rw);
          railRPos.push(nd.x - nd.nx * rw, nd.y - bankHalf + 0.15, nd.z - nd.nz * rw);
          railRPos.push(nd.x - nd.nx * rw, nd.y - bankHalf + 0.92, nd.z - nd.nz * rw);

          // Mountain cliff & valley skirts: clamp outward width when another hairpin leg is nearby so terrain NEVER pokes into road!
          const clX = nd.x + nd.nx * (rw + 11.0);
          const clZ = nd.z + nd.nz * (rw + 11.0);
          const clDist = minDistToAnyRoad(clX, clZ, i);
          const clHeight = clDist<14 ? -3 : (10 + 2*Math.sin(i*.038) + .45*Math.cos(i*.24))*Math.min(1,Math.max(0,(i-16)/18));
          nd.clHeight=clHeight; // Drop terrain below neighboring road if close!
          cliffPos.push(nd.x + nd.nx * gw, nd.y + bankHalf - 0.12, nd.z + nd.nz * gw);
          cliffPos.push(clX, nd.y + bankHalf + clHeight, clZ);

          const vlX = nd.x - nd.nx * (rw + 16.0);
          const vlZ = nd.z - nd.nz * (rw + 16.0);
          valleyPos.push(nd.x - nd.nx * gw, nd.y - bankHalf - 0.12, nd.z - nd.nz * gw);
          valleyPos.push(vlX, nd.y - 22.0, vlZ);

          if (i < N) {
            const b = i * 2;
            roadIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
            gutterIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
            if(i<2180 || i>=2188) railIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
            cliffIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
            valleyIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
          }
        }

        const addMesh = (pos, idx, mat, uv = null, shadow = false) => {
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
          if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
          g.setIndex(idx);
          g.computeVertexNormals();
          const m = new THREE.Mesh(g, mat);
          m.receiveShadow = shadow;
          tougeWorldGroup.add(m);
          return m;
        };

        addMesh(roadPos, roadIdx, new THREE.MeshStandardMaterial({ map: createTougeRoadTex(), roughness: 0.84, metalness: 0.06, side: THREE.DoubleSide }), roadUv, true);
        const gutterMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9, side: THREE.DoubleSide });
        addMesh(gutterLPos, gutterIdx, gutterMat, null, true);
        addMesh(gutterRPos, gutterIdx, gutterMat, null, true);

        const whiteRailMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.4, metalness: 0.35, side: THREE.DoubleSide });
        addMesh(railLPos, roadIdx, whiteRailMat);
        addMesh(railRPos, railIdx, whiteRailMat);

        const cliffMat = new THREE.MeshStandardMaterial({ color: 0x2c352d, roughness: 0.95, side: THREE.DoubleSide });
        addMesh(cliffPos, cliffIdx, cliffMat, null, true);
        const valleyMat = new THREE.MeshStandardMaterial({ color: 0x172e1e, roughness: 0.96, side: THREE.DoubleSide });
        addMesh(valleyPos, valleyIdx, valleyMat, null, true);

        // Valley River & Morning Mist Plane at base (-14m)
        const riverPlane = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), new THREE.MeshStandardMaterial({ color: 0x0f2942, roughness: 0.2, metalness: 0.7 }));
        riverPlane.rotation.x = -Math.PI / 2;
        riverPlane.position.y = -14;
        tougeWorldGroup.add(riverPlane);

        const mistPlane = new THREE.Mesh(new THREE.PlaneGeometry(1300, 1300), new THREE.MeshBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.14, depthWrite: false }));
        mistPlane.rotation.x = -Math.PI / 2;
        mistPlane.position.y = -4;
        tougeWorldGroup.add(mistPlane);

        const frame=fittings(tougeWorldGroup);
        const hut=new THREE.Group();
        const start=tougeNodes[7];
        hut.position.copy(point(start,start.w/2+6,.1));
        hut.rotation.y=Math.atan2(start.tx,start.tz);
        tougeWorldGroup.add(hut);
        const shop=fittings(hut);
        shop.box(0,-.35,0,9,.62,11,0x777872);
        shop.box(0,1.7,0,5,3.4,8,0x79533c);
        shop.box(0,3.48,0,6,.35,9,0x344149);
        shop.box(2.55,1.15,0,.15,2.3,1.3,0x302520);
        for(const s of [-1,1])shop.box(2.55,1.8,s*2.3,.16,1.35,2.3,0x9fc3cb);
        shop.box(3.1,1,-3.52,1,2,1.15,0xb02f20);
        shop.box(3.62,1.5,-3.52,.06,.76,.97,0xeaf6ff);
        shop.build();

        // Continuous shed on the mountain side and a pitched roof spanning both rails.
        const covered=tougeNodes.slice(Math.floor(N*.69),Math.floor(N*.74)+1);
        const shell=(s,y,t,h)=>strip(tougeWorldGroup,covered.map(n=>[
          point(n,s*(n.w/2+1.8),y),point(n,t*(n.w/2+1.8),h)
        ]),0x747b7d);
        shell(1,-.2,1,5.1);
        shell(1,5.1,-1,5.1);
        shell(1,5.6,-1,5.6);
        shell(-1,5.1,-1,5.6);
        shell(1,5.1,1,5.6);
        let nextPier=0;
        for(const n of covered){
          if(n.dist<nextPier && n!==covered.at(-1))continue;
          nextPier=n.dist+8;
          const width=n.w/2+1.65;
          frame.beam(point(n,-width,-.8),point(n,-width,5.1),.56,.68,0x727775);
          frame.beam(point(n,-width,5.28),point(n,width,5.28),.62,.66,0x667070);
          frame.beam(point(n,-width+1,5),point(n,-width+2.8,5),.18,.06,0xffefba);
        }

        // Follow each edge with a Warren truss rather than equally sized disconnected boxes.
        const span=tougeNodes.slice(Math.floor(N*.84),Math.floor(N*.90)+1);
        for(const side of [-1,1]){
          const girder=(n,h)=>point(n,side*(n.w/2+1.55),h);
          strip(tougeWorldGroup,span.map(n=>[girder(n,-.92),girder(n,.04)]),0x762b26);
          for(let k=0;k<span.length-1;k+=5){
            const a=span[k],b=span[Math.min(k+5,span.length-1)];
            frame.beam(girder(a,2.94),girder(b,2.94),.34,.32,0xb43929);
            frame.beam(girder(a,k%10?0:3),girder(b,k%10?3:0),.22,.24,0x9e3022);
            if(k%20===0)frame.beam(girder(a,-.5),girder(a,-a.y-16),1.4,1.8,0x77787a);
          }
        }

        // Closed maintenance bay. Share its lip with the gutter and retain the valley edge.
        const bay=tougeNodes.slice(2180,2189);
        const lip=(n,extra,h=0)=>point(n,-n.w/2-.65-extra,-Math.sin(n.bank)*n.w*.325-.12+h);
        strip(tougeWorldGroup,bay.map(n=>[lip(n,0),lip(n,7)]),0x474a4e);
        strip(tougeWorldGroup,bay.map(n=>[lip(n,7),lip(n,7,-20)]),0x575b59);
        for(const n of [bay[0],bay.at(-1)]){
          strip(tougeWorldGroup,[[lip(n,0),lip(n,7)],[lip(n,0,-20),lip(n,7,-20)]],0x5b6162);
          frame.beam(lip(n,1,0),lip(n,1,1.27),.18,.18,0xdadad6);
        }
        for(let k=1;k<bay.length;k++){
          frame.beam(lip(bay[k-1],.55,.78),lip(bay[k],.55,.78),.16,.35,k%2?0xd9372e:0xf9efe2);
          frame.beam(lip(bay[k-1],6.9,.35),lip(bay[k],6.9,.35),.22,.87,0x828684);
        }
        for(const n of [bay[0],bay.at(-1)])frame.beam(lip(n,.55,-.2),lip(n,.55,1.15),.2,.2,0x676765);
        runout(tougeWorldGroup,tougeNodes[N],.65,1.02);
        const ridge=new THREE.Group();
        ridge.scale.set(2.22,3.2,2.22);
        ridge.position.y=-5;
        foothills(ridge);
        tougeWorldGroup.add(ridge);

        // Chevron Warning Signs, Curve Mirrors & Sodium Streetlights on Hairpins
        const arrowMaterial=[-1,1].map(dir=>{
          const c=document.createElement('canvas');
          c.width=128;c.height=96;
          const g=c.getContext('2d');
          g.fillStyle='#ffb821';g.fillRect(0,0,128,96);
          g.strokeStyle='#1e242a';g.lineWidth=6;g.strokeRect(3,3,122,90);
          g.lineWidth=18;g.beginPath();g.moveTo(64-20*dir,13);g.lineTo(64+20*dir,48);g.lineTo(64-20*dir,83);g.stroke();
          return new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c),side:THREE.DoubleSide});
        });
        const mirrorMat = new THREE.MeshStandardMaterial({ color: 0xf97316, metalness: 0.5 });
        for (let i = 40; i < N - 40; i += 48) {
          const nd = tougeNodes[i];
          if (Math.abs(nd.bank) > 0.03) {
            const outSide = -Math.sign(nd.bank);
            const sx = nd.x + nd.nx * outSide * (nd.w * 0.5 + 1.45);
            const sz = nd.z + nd.nz * outSide * (nd.w * 0.5 + 1.45);
            if (minDistToAnyRoad(sx, sz) < nd.w * 0.5 + 0.8) continue;
            const yaw=Math.atan2(nd.tx,nd.tz);
            const light=(i-40)%96===0;
            frame.box(sx,nd.y+1.7,sz,.13,light?7:4,.13,0x596162);
            const ahead=tougeNodes[i+24];
            const turn=(ahead.x-nd.x)*nd.nx+(ahead.z-nd.z)*nd.nz;
            const board=new THREE.Mesh(new THREE.PlaneGeometry(1.1,.9),arrowMaterial[turn>0?1:0]);
            board.rotation.y=yaw+Math.PI;
            board.position.set(sx-nd.tx*.13,nd.y+2.4,sz-nd.tz*.13);
            tougeWorldGroup.add(board);
            if(light){
              const mirror=new THREE.Mesh(new THREE.CylinderGeometry(.5,.5,.14,20),
                [mirrorMat,new THREE.MeshStandardMaterial({color:0xbdd8dd,metalness:.65,roughness:.24}),mirrorMat]);
              mirror.rotation.order='YXZ';
              mirror.rotation.set(-Math.PI/2,yaw,0);
              mirror.position.set(sx-.14*nd.tx,nd.y+3.55,sz-.14*nd.tz);
              tougeWorldGroup.add(mirror);
              frame.box(sx,nd.y+5.1,sz,.94,.22,.42,0xffce80,yaw);
            }
          }
        }
        frame.build();

        // Dense Cedar Forest — STRICTLY filtered so NO tree is ever within 11.5m of ANY road segment!
        const treePts = [];
        // Stratify over the complete route. Place the foot of each tree on the actual slope.
        for(let t=0;t<860;t++){
          const i=Math.floor((t+.5)*N/860);
          const n=tougeNodes[i],side=t%2?1:-1;
          if(i<24 || (i>=2170 && i<=2198) || (i>=2350 && i<=2521))continue;
          const frac=.54+.44*(.5+.5*Math.sin(94.17*t));
          const half=n.w*.5;
          const x=side*(half+.65+frac*(side>0?11.4:16.4));
          const h0=side*Math.sin(n.bank)*half*.65;
          const y=h0-.12+frac*(side>0?n.clHeight+.12:-21.88-h0);
          const p=point(n,x,y);
          if(minDistToAnyRoad(p.x,p.z)<11.5)continue;
          const sc=.74+.56*(.5+.5*Math.sin(t*11.37));
          treePts.push({x:p.x,y:p.y+sc*6.84,z:p.z,sc});
        }
        const treeInst = pines(treePts.length);
        const tDummy = new THREE.Object3D();
        for (let t = 0; t < treePts.length; t++) {
          tDummy.position.set(treePts[t].x, treePts[t].y, treePts[t].z);
          tDummy.scale.set(treePts[t].sc, treePts[t].sc, treePts[t].sc);
          tDummy.rotation.y=t*2.39996;
          tDummy.updateMatrix();
          treeInst.setMatrixAt(t, tDummy.matrix);
        }
        tougeWorldGroup.add(treeInst);

        // Draw Sketch-Matched Touge Minimap
        const mmC = document.getElementById('touge-minimap');
        const mmX = mmC.getContext('2d');
        mmX.clearRect(0, 0, 140, 110);
        mmX.strokeStyle = '#64748b';
        mmX.lineWidth = 3;
        mmX.beginPath();
        for (let i = 0; i <= N; i += 4) {
          const mx = (tougeNodes[i].x + 500) * (140 / 1000);
          const my = (tougeNodes[i].z + 460) * (110 / 880);
          if (i === 0) mmX.moveTo(mx, my);
          else mmX.lineTo(mx, my);
        }
        mmX.stroke();
        window.__tougeMinimapBase = mmX.getImageData(0, 0, 140, 110);
        detailRoute(tougeWorldGroup, tougeNodes, "touge", (n,x)=>Math.sin(n.bank)*.65*x);
      }

      // ============================================================
      // 2C-2. CORKSCREW GP CIRCUIT (GT2 Laguna Seca-Inspired 3.60km Closed Loop, 11 Turns, 55m Elev, -18% Corkscrew)
      // ============================================================

export { tougeNodes, tougeClosestIdx, buildTougeWorld };
