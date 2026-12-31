import { closedLength, lateralHeight, orientedBox } from './profile.js';
import { fittings, point } from './structures.js';
import { pines, foothills } from "./forest.js";
import { detailRoute } from "./details.js";
import "./yard.js";
import { circuitWorldGroup } from "../graphics/renderer.js";

export const tireBarriers=[];
export const circuitState = {
  get circuitClosestIdx() { return circuitClosestIdx; }, set circuitClosestIdx(value) { circuitClosestIdx = value; },
};

const CIRCUIT_CTRL = [
        { x:   0,   z: -155, y: 0.0,  bank: 0.00, name: 'Main Straight / Start' },
        { x:  95,   z: -155, y: 0.0,  bank: 0.00, name: 'Jump-Entry Straight' },
        { x: 185,   z: -145, y: 2.5,  bank: 0.04, name: '1st Sweeper Entry' },
        { x: 245,   z:  -85, y: 5.0,  bank: 0.08, name: 'Outer Wall Sweeper' },
        { x: 235,   z:   10, y: 5.5,  bank: 0.07, name: 'High-Speed Hairpin' },
        { x: 165,   z:   55, y: 4.0,  bank: 0.04, name: 'S-Curve Transition' },
        { x: 115,   z:   10, y: 3.0,  bank: -0.04, name: 'Inner Clip Apex' },
        { x:  45,   z:   35, y: 2.0,  bank: 0.05, name: 'Manji Mid-Bend' },
        { x:  25,   z:  115, y: 1.0,  bank: 0.06, name: 'South Hairpin Entry' },
        { x: -65,   z:  160, y: 0.0,  bank: 0.07, name: 'South Drift Bowl' },
        { x: -165,  z:  135, y: 1.5,  bank: 0.06, name: 'Back-Section Sweeper' },
        { x: -225,  z:   45, y: 3.5,  bank: 0.05, name: 'Technical Chicane In' },
        { x: -175,  z:  -25, y: 4.0,  bank: -0.05, name: 'Technical Chicane Out' },
        { x: -215,  z: -105, y: 2.5,  bank: 0.06, name: 'Final Hairpin' },
        { x: -135,  z: -155, y: 0.5,  bank: 0.02, name: 'Final Corner Exit' }
      ];

      const circuitNodes = [];
      let circuitBuilt = false;
      let circuitClosestIdx = 0;
      const CIRCUIT_WIDTH = 15.0; // Generous 15m drift tarmac width

      function buildDriftCircuitWorld() {
        if (circuitBuilt) return;
        circuitBuilt = true;

        // Closed Catmull-Rom Spline with Centripetal parameterization
        const vecs = CIRCUIT_CTRL.map(p => new THREE.Vector3(p.x, p.y, p.z));
        const spline = new THREE.CatmullRomCurve3(vecs, true, 'centripetal', 0.5);
        const N = 720; // ~2m per segment for ultra-smooth driving & visuals
        const totalLen = spline.getLength();

        const rawPts = [];
        let cumDist = 0;
        for (let i = 0; i < N; i++) {
          const u = i / N;
          const pt = spline.getPoint(u);
          if (i > 0) cumDist += Math.hypot(pt.x - rawPts[i - 1].x, pt.z - rawPts[i - 1].z);
          // Smoothly interpolate bank & sector name aligned to spline parameter t
          const fIdx = u * CIRCUIT_CTRL.length;
          const i0 = Math.floor(fIdx) % CIRCUIT_CTRL.length;
          const i1 = (i0 + 1) % CIRCUIT_CTRL.length;
          const frac = fIdx - Math.floor(fIdx);
          const sm = frac * frac * (3 - 2 * frac);
          const bank = CIRCUIT_CTRL[i0].bank + (CIRCUIT_CTRL[i1].bank - CIRCUIT_CTRL[i0].bank) * sm;
          rawPts.push({
            x: pt.x, y: pt.y, z: pt.z,
            bank,
            w: CIRCUIT_WIDTH,
            name: frac < 0.5 ? CIRCUIT_CTRL[i0].name : CIRCUIT_CTRL[i1].name,
            dist: cumDist
          });
        }

        for (let i = 0; i < N; i++) {
          const prev = rawPts[(i - 1 + N) % N];
          const next = rawPts[(i + 1) % N];
          const dx = next.x - prev.x;
          const dz = next.z - prev.z;
          const len = Math.hypot(dx, dz) || 1;
          rawPts[i].tx = dx / len;
          rawPts[i].tz = dz / len;
          rawPts[i].nx = -rawPts[i].tz;
          rawPts[i].nz = rawPts[i].tx;
          circuitNodes.push(rawPts[i]);
        }

        // Visual Polish 1: Procedural Track Asphalt Texture with Darker Rubber Drift Groove + Edge Lines
        function createTrackSurfaceTex() {
          const c = document.createElement('canvas');
          c.width = 512; c.height = 512;
          const ctx = c.getContext('2d');
          ctx.fillStyle = '#1f242c';
          ctx.fillRect(0, 0, 512, 512);
          // Subtle rubbered-in drift groove near center/outer
          const grad = ctx.createLinearGradient(0, 0, 512, 0);
          grad.addColorStop(0.0, 'rgba(15,18,24,0.35)');
          grad.addColorStop(0.25, 'rgba(38,44,54,0.1)');
          grad.addColorStop(0.5, 'rgba(12,14,18,0.45)');
          grad.addColorStop(0.75, 'rgba(38,44,54,0.1)');
          grad.addColorStop(1.0, 'rgba(15,18,24,0.35)');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, 512, 512);
          for (let g = 0; g < 12000; g++) {
            const v = 25 + Math.floor(Math.random() * 25);
            ctx.fillStyle = `rgb(${v},${v+2},${v+5})`;
            ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
          }
          // Crisp white edge lines & dashed center line
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(10, 0, 10, 512);
          ctx.fillRect(492, 0, 10, 512);
          ctx.fillStyle = 'rgba(250, 204, 21, 0.45)';
          for (let y = 0; y < 512; y += 64) ctx.fillRect(253, y, 6, 32);
          const tex = new THREE.CanvasTexture(c);
          tex.wrapS = THREE.ClampToEdgeWrapping;
          tex.wrapT = THREE.RepeatWrapping;
          tex.anisotropy = 4;
          return tex;
        }

        // Visual Polish 2: Alternating Red/White Curb Texture
        function createCurbTex() {
          const c = document.createElement('canvas');
          c.width = 64; c.height = 128;
          const ctx = c.getContext('2d');
          ctx.fillStyle = '#dc2626';
          ctx.fillRect(0, 0, 64, 64);
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(0, 64, 64, 64);
          const tex = new THREE.CanvasTexture(c);
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.RepeatWrapping;
          return tex;
        }

        // Build Road Ribbon, Curbs, Grass Runoff & Armco Barriers
        const roadPos = [], roadUv = [], roadIdx = [];
        const curbLPos = [], curbRPos = [], curbUv = [], curbIdx = [];
        const lap=closedLength(circuitNodes);
        const grassPos = [], grassIdx = [];
        const railLPos = [], railRPos = [], railIdx = [];

        for (let i = 0; i <= N; i++) {
          const nd = circuitNodes[i % N];
          const hw = nd.w * 0.5;
          const cw = hw + 1.1;
          const rw = hw + 2.8;
          const gw = hw + 38.0;
          const bankLift = Math.sin(nd.bank) * hw;

          roadPos.push(nd.x + nd.nx * hw, nd.y + bankLift, nd.z + nd.nz * hw);
          roadPos.push(nd.x - nd.nx * hw, nd.y - bankLift * 0.4, nd.z - nd.nz * hw);
          const station=i===N?lap:nd.dist;
          const v=station/lap*Math.round(lap/20);
          roadUv.push(0,v,1,v);

          // Red/White Curbs slightly raised
          curbLPos.push(nd.x + nd.nx * cw, nd.y + bankLift + 0.03, nd.z + nd.nz * cw);
          curbLPos.push(nd.x + nd.nx * hw, nd.y + bankLift + 0.01, nd.z + nd.nz * hw);
          curbRPos.push(nd.x - nd.nx * hw, nd.y - bankLift * 0.4 + 0.01, nd.z - nd.nz * hw);
          curbRPos.push(nd.x - nd.nx * cw, nd.y - bankLift * 0.4 + 0.03, nd.z - nd.nz * cw);
          const curbV=station/lap*Math.round(lap/5);
          curbUv.push(0,curbV,1,curbV);

          // Lush green grass terrain skirt
          for(const side of [1,-1]){
            const h=lateralHeight(nd,side*hw);
            for(const [offset,dy] of [[cw,h+.03],[rw,h-.04],[gw,-.8]]){
              grassPos.push(nd.x+side*nd.nx*offset,nd.y+dy,nd.z+side*nd.nz*offset);
            }
          }

          // Armco Steel Barriers
          railLPos.push(nd.x + nd.nx * rw, nd.y + bankLift, nd.z + nd.nz * rw);
          railLPos.push(nd.x + nd.nx * rw, nd.y + bankLift + 1.05, nd.z + nd.nz * rw);
          railRPos.push(nd.x - nd.nx * rw, nd.y - bankLift * 0.4, nd.z - nd.nz * rw);
          railRPos.push(nd.x - nd.nx * rw, nd.y - bankLift * 0.4 + 1.05, nd.z - nd.nz * rw);

          if (i < N) {
            const b = i * 2;
            roadIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
            curbIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
            for(const k of [0,1,3,4]){
              const g=i*6+k;
              grassIdx.push(g,g+1,g+6,g+6,g+1,g+7);
            }
            railIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
          }
        }

        const makeRibbon = (pos, idx, mat, uv = null, recvShadow = false) => {
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
          if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
          g.setIndex(idx);
          g.computeVertexNormals();
          const m = new THREE.Mesh(g, mat);
          m.receiveShadow = recvShadow;
          circuitWorldGroup.add(m);
          return m;
        };

        makeRibbon(roadPos, roadIdx, new THREE.MeshStandardMaterial({ map: createTrackSurfaceTex(), roughness: 0.82, metalness: 0.08, side: THREE.DoubleSide }), roadUv, true);
        const curbMat = new THREE.MeshStandardMaterial({ map: createCurbTex(), roughness: 0.75, side: THREE.DoubleSide });
        makeRibbon(curbLPos, curbIdx, curbMat, curbUv, true);
        makeRibbon(curbRPos, curbIdx, curbMat, curbUv, true);
        makeRibbon(grassPos, grassIdx, new THREE.MeshStandardMaterial({ color: 0x1d2b1e, roughness: 0.95, side: THREE.DoubleSide }), null, true);

        // Corrugated steel, overlapping sections and paired fixing bolts.
        const panel = document.createElement('canvas');
        panel.width=512; panel.height=128;
        const steel=panel.getContext('2d');
        const rib=steel.createLinearGradient(0,0,0,128);
        ['#71797e','#dce1e2','#82888a','#4a5358','#929da4','#e1e6e7','#858e91','#4c555b','#939b9c']
          .forEach((color,i)=>rib.addColorStop(i/8,color));
        steel.fillStyle=rib; steel.fillRect(0,0,512,128);
        steel.fillStyle='#505b60';steel.fillRect(4,0,3,128);
        for(const x of [15,27,271])for(const y of [24,91]){
          steel.beginPath();steel.arc(x,y,3,0,Math.PI*2);steel.fill();
        }
        const panelTex=new THREE.CanvasTexture(panel);
        panelTex.wrapS=THREE.RepeatWrapping;
        panelTex.encoding=THREE.sRGBEncoding;
        panelTex.anisotropy=4;
        const railUV=[];
        for(let i=0;i<=N;i++)railUV.push(i/3,0,i/3,1);
        const armcoMat = new THREE.MeshStandardMaterial({ map:panelTex, metalness:.34, roughness:.58, side:THREE.DoubleSide });
        makeRibbon(railLPos, railIdx, armcoMat,railUV);
        makeRibbon(railRPos, railIdx, armcoMat,railUV);

        // Large Base Ground Plane below circuit so there's never any void gap
        const basePlane = new THREE.Mesh(
          new THREE.PlaneGeometry(1400, 1400),
          new THREE.MeshStandardMaterial({ color: 0x152c1b, roughness: 0.96 })
        );
        basePlane.rotation.x = -Math.PI / 2;
        basePlane.position.y = -1.2;
        circuitWorldGroup.add(basePlane);

        // Visual Polish 3: Start/Finish DRIFT PARK Arch Gantry + Checkered Line
        const n0 = circuitNodes[0];
        const arch = new THREE.Group();
        arch.position.set(n0.x, n0.y, n0.z);
        arch.rotation.y = Math.atan2(n0.tx, n0.tz);
        const archMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.65, roughness: 0.35 });
        const bannerMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });
        const legL = new THREE.Mesh(new THREE.BoxGeometry(0.9, 7.5, 0.9), archMat);
        legL.position.set(CIRCUIT_WIDTH * 0.5 + 1.2, 3.75, 0);
        const legR = new THREE.Mesh(new THREE.BoxGeometry(0.9, 7.5, 0.9), archMat);
        legR.position.set(-(CIRCUIT_WIDTH * 0.5 + 1.2), 3.75, 0);
        const cross = new THREE.Mesh(new THREE.BoxGeometry(CIRCUIT_WIDTH + 3.4, 1.8, 1.2), bannerMat);
        cross.position.set(0, 7.2, 0);
        const startLineMesh = new THREE.Mesh(new THREE.PlaneGeometry(CIRCUIT_WIDTH, 1.4), new THREE.MeshBasicMaterial({ color: 0xffffff }));
        startLineMesh.rotation.x = -Math.PI / 2;
        startLineMesh.position.y = 0.04;
        arch.add(legL, legR, cross, startLineMesh);
        const lights=fittings(arch);
        lights.box(0,7.2,-.63,8,1.48,.1,0x182332);
        for(let i=-2;i<=2;i++)lights.box(i*1.38,7.2,-.72,.74,.74,.18,0xdc3525);
        lights.build();
        circuitWorldGroup.add(arch);

        // Visual Polish 4: Orange Drift Clipping Zone Boxes & Stacked Tire Barriers along outer sweepers
        const clipMat = new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.65 });
        const tireWallMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.9 });
        const tireRedMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.7 });
        const tireGeo=new THREE.TorusGeometry(.43,.145,6,16);
        const zones=[];
        for(let i=0;i<N;i+=24)if(Math.abs(circuitNodes[i].bank)>.045)zones.push(i);
        const stacks=new THREE.InstancedMesh(tireGeo,new THREE.MeshStandardMaterial({roughness:.89}),zones.length*3*4);
        const straps=fittings(circuitWorldGroup);
        tireBarriers.length=0;
        const wheel=new THREE.Object3D();
        wheel.rotation.x=Math.PI/2;
        let count=0;
        for(const i of zones){
          const n=circuitNodes[i];
          const side=Math.sign(n.bank);
          // Follow the same triangles as the road, including its longitudinal grade.
          const positions=[],indices=[];
          for(let k=-1;k<=1;k++){
            const p=circuitNodes[(i+k+N)%N];
            for(const w of [.401,.478]){
              const x=p.w*side*w;
              positions.push(...point(p,x,lateralHeight(p,x)+.026).toArray());
            }
            if(k>=0){
              const j=(k+1)*2;
              indices.push(j-2,j-1,j,j,j-1,j+1);
            }
          }
          const g=new THREE.BufferGeometry();
          g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
          g.setIndex(indices);
          clipMat.side=THREE.DoubleSide;
          circuitWorldGroup.add(new THREE.Mesh(g,clipMat));
          const edge=side*n.w/2;
          // Match the grass strip from +3 cm at 1.1 m to -4 cm at 2.8 m.
          const lift=lateralHeight(n,edge)+.03-.07/1.7;
          const base=point(n,edge+side*2.1,lift),yaw=Math.atan2(n.tx,n.tz);
          tireBarriers.push(orientedBox(base.x,base.z,1.15,3.47,base.y+1.16,yaw,base.y));
          for(let j=-1;j<=1;j++){
            const p=point(n,edge+side*1.53,lift+.58,j*1.16);
            straps.box(p.x,p.y,p.z,.035,1.13,.074,0x666971,yaw);
          }
          for(let j=-1;j<=1;j++)for(let k=0;k<4;k++){
            wheel.position.copy(point(n,edge+side*2.1,lift+.14+.29*k,j*1.16));
            wheel.updateMatrix();
            stacks.setMatrixAt(count,wheel.matrix);
            stacks.setColorAt(count++,(i%48===0 && k===2)?tireRedMat.color:tireWallMat.color);
          }
        }
        straps.build();
        stacks.count=count;
        circuitWorldGroup.add(stacks);

        // Visual Polish 5: Cypress / Pine Trees & Trackside Floodlights (InstancedMesh)
        foothills(circuitWorldGroup);
        const treeCount = 640;
        const treeInst = pines(treeCount);
        const tDummy = new THREE.Object3D();
        for (let t = 0; t < treeCount; t++) {
          const nd = circuitNodes[Math.floor((t / treeCount) * N)];
          const side = (t % 2 === 0) ? 1 : -1;
          const off = (nd.w * 0.5 + 10 + (t % 6) * 4.2) * side;
          tDummy.position.set(nd.x + nd.nx * off, nd.y + 4.6, nd.z + nd.nz * off);
          const sc = 0.84 + .58*Math.abs(Math.sin(t*5.4));
          // Keep the canopy clear of neighbouring switchbacks.
          const nearRoad = circuitNodes.some(n=> (n.x-tDummy.position.x)**2+(n.z-tDummy.position.z)**2 < (n.w/2+6)**2);
          tDummy.scale.setScalar(nearRoad?0:sc);
          tDummy.rotation.y=t*2.39996;
          tDummy.updateMatrix();
          treeInst.setMatrixAt(t, tDummy.matrix);
        }
        circuitWorldGroup.add(treeInst);

        // Draw Minimap Base Path
        const mmCanvas = document.getElementById('circuit-minimap');
        const mmCtx = mmCanvas.getContext('2d');
        mmCtx.clearRect(0, 0, 140, 110);
        mmCtx.strokeStyle = '#64748b';
        mmCtx.lineWidth = 3;
        mmCtx.beginPath();
        for (let i = 0; i < N; i += 4) {
          const mx = (circuitNodes[i].x + 280) * (140 / 560);
          const my = (circuitNodes[i].z + 200) * (110 / 400);
          if (i === 0) mmCtx.moveTo(mx, my);
          else mmCtx.lineTo(mx, my);
        }
        mmCtx.closePath();
        mmCtx.stroke();
        window.__circuitMinimapBase = mmCtx.getImageData(0, 0, 140, 110);
        detailRoute(circuitWorldGroup, circuitNodes, "circuit", (n,x)=>Math.sin(n.bank)*(.7*x+.15*n.w));
      }

      // ============================================================
      // 2C. TOUGE MOUNTAIN PASS (REAL ROAD STRUCTURE ORDINANCE: R>=19m, GRADE<=6.8%, CURVE WIDENING)
      // ============================================================

export { circuitNodes, circuitClosestIdx, buildDriftCircuitWorld };
