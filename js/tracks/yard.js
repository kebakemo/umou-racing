import { orientedBox } from './profile.js';
import { fittings } from './structures.js';
import { detailPort, detailStrip } from "./details.js";
import "../graphics/renderer.js";
import { reportBootProgress } from "../config.js";
import { renderer, isMobileLike, scene, sunOffsetVec, docksWorldGroup, handleResize, postFxReady, postFxUseHalfFloat, sceneRT, brightRT, blurHRT, blurVRT, _postDrawSize } from "../graphics/renderer.js";

reportBootProgress(14, 'WebGL2 / HDRパイプライン構築完了', postFxReady ? (postFxUseHalfFloat ? 'HalfFloat HDR Bloom + 3帯域カラグレ有効' : 'LDR Bloom + 3帯域カラグレ有効') : '標準レンダラーで続行', 'STEP 02/10');

      function resizePostFX() {
        if (!postFxReady || !sceneRT) return;
        renderer.getDrawingBufferSize(_postDrawSize);
        const bw = Math.max(2, Math.floor(_postDrawSize.x));
        const bh = Math.max(2, Math.floor(_postDrawSize.y));
        const bloomDiv = isMobileLike ? 6 : 4;
        const qw = Math.max(2, Math.floor(bw / bloomDiv));
        const qh = Math.max(2, Math.floor(bh / bloomDiv));
        sceneRT.setSize(bw, bh);
        brightRT.setSize(qw, qh);
        blurHRT.setSize(qw, qh);
        blurVRT.setSize(qw, qh);
      }

      handleResize();

      // Lighting (Crisp Daytime / Moonlit Night with high-density car-centric shadows)
      const hemiLight = new THREE.HemisphereLight(0x9aa9b8, 0x1a1e24, 0.33);
      scene.add(hemiLight);

      const sunLight = new THREE.DirectionalLight(0xfff1dc, 1.95);
      sunLight.position.copy(sunOffsetVec);
      sunLight.castShadow = true;
      const SHADOW_RES = isMobileLike ? 1024 : 1536;
      sunLight.shadow.mapSize.width = SHADOW_RES;
      sunLight.shadow.mapSize.height = SHADOW_RES;
      sunLight.shadow.camera.near = 20;
      sunLight.shadow.camera.far = 290;
      const d = isMobileLike ? 56 : 85;
      sunLight.shadow.camera.left = -d;
      sunLight.shadow.camera.right = d;
      sunLight.shadow.camera.top = d;
      sunLight.shadow.camera.bottom = -d;
      sunLight.shadow.bias = -0.0005;
      sunLight.shadow.normalBias = 0.065;
      sunLight.shadow.radius = 1.0;
      scene.add(sunLight);
      scene.add(sunLight.target);
      const _sunUp = new THREE.Vector3(0, 1, 0);
      const _sunRight = new THREE.Vector3();
      const _sunOrthoUp = new THREE.Vector3();
      const _sunFwd = new THREE.Vector3();

      // Procedural Asphalt Texture
      function createAsphaltTexture() {
        const c = document.createElement('canvas');
        c.width = 512; c.height = 512;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#262a31';
        ctx.fillRect(0, 0, 512, 512);
        for (let p = 0; p < 3; p++) {
          const g = ctx.createRadialGradient(Math.random() * 512, Math.random() * 512, 8, Math.random() * 512, Math.random() * 512, 90);
          g.addColorStop(0, 'rgba(18,20,24,0.22)');
          g.addColorStop(1, 'rgba(18,20,24,0)');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, 512, 512);
        }
        for (let i = 0; i < 24000; i++) {
          const x = Math.random() * 512;
          const y = Math.random() * 512;
          const v = i < 4500 ? (46 + Math.floor(Math.random() * 28)) : (24 + Math.floor(Math.random() * 26));
          const sz = i < 4500 ? 2 : 1.5;
          ctx.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
          ctx.fillRect(x, y, sz, sz);
        }
        ctx.strokeStyle = 'rgba(10,12,15,0.38)';
        ctx.lineWidth = 1.4;
        for (let k = 0; k < 2; k++) {
          ctx.beginPath();
          let cx = Math.random() * 512, cy = Math.random() * 512;
          ctx.moveTo(cx, cy);
          for (let s = 0; s < 5; s++) { cx += (Math.random() - 0.5) * 44; cy += (Math.random() - 0.5) * 44; ctx.lineTo(cx, cy); }
          ctx.stroke();
        }
        // Subtle yard slab joints
        ctx.strokeStyle = 'rgba(255,255,255,0.045)';
        ctx.lineWidth = 2;
        ctx.strokeRect(0, 0, 512, 512);
        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(104, 104);
        tex.anisotropy = 4;
        return tex;
      }

      // Ground & Harbor Water (800m x 800m = ~8.16x area of previous 280m x 280m)
      const ARENA_HALF = 400;
      const groundGeo = new THREE.PlaneGeometry(ARENA_HALF * 2, ARENA_HALF * 2);
      const groundMat = new THREE.MeshStandardMaterial({
        map: createAsphaltTexture(),
        roughness: 0.88,
        metalness: 0.05
      });
      const ground = new THREE.Mesh(groundGeo, groundMat);
      ground.rotation.x = -Math.PI / 2;
      ground.receiveShadow = true;
      docksWorldGroup.add(ground);

      // Harbor Water surrounding the dockyard & running alongside the drag strip
      const waterGeo = new THREE.PlaneGeometry(6000, 6000);
      const waterMat = new THREE.MeshStandardMaterial({
        color: 0x0b1d2e,
        roughness: 0.22,
        metalness: 0.65
      });
      const water = new THREE.Mesh(waterGeo, waterMat);
      water.rotation.x = -Math.PI / 2;
      water.position.y = -1.2;
      docksWorldGroup.add(water);

      // Dock Concrete Edge
      const dockWallMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.9 });
      const dockBase = new THREE.Mesh(new THREE.BoxGeometry(ARENA_HALF * 2 + 2, 1.4, ARENA_HALF * 2 + 2), dockWallMat);
      dockBase.position.y = -0.71;
      docksWorldGroup.add(dockBase);

      // Corrugated Shipping Container Texture Generator
      function createContainerTexture(baseHex, stripeHex) {
        const c = document.createElement('canvas');
        c.width = 256; c.height = 128;
        const ctx = c.getContext('2d');
        ctx.fillStyle = baseHex;
        ctx.fillRect(0, 0, 256, 128);
        // Corrugated vertical ribs
        for (let x = 0; x < 256; x += 8) {
          ctx.fillStyle = 'rgba(0,0,0,0.22)';
          ctx.fillRect(x, 6, 3, 116);
          ctx.fillStyle = 'rgba(255,255,255,0.08)';
          ctx.fillRect(x + 3, 6, 2, 116);
        }
        // Top/bottom steel frame rails
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(0, 0, 256, 7);
        ctx.fillRect(0, 121, 256, 7);
        // Shipping company stripe / stencil
        ctx.fillStyle = stripeHex;
        ctx.fillRect(18, 22, 74, 24);
        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        ctx.font = 'bold 13px monospace';
        ctx.fillText('PORT-40', 24, 39);
        const tex = new THREE.CanvasTexture(c);
        tex.anisotropy = 4;
        return tex;
      }

      const CONTAINER_PALETTES = [
        ['#b91c1c', '#f8fafc'], // Cargo Red
        ['#1d4ed8', '#facc15'], // Maersk-style Blue
        ['#d97706', '#1e293b'], // Hapag Orange
        ['#0f766e', '#e2e8f0'], // Evergreen Teal
        ['#334155', '#38bdf8'], // Slate Steel
        ['#a16207', '#fef08a']  // Ochre Yellow
      ];
      const containerMaterials = CONTAINER_PALETTES.map(([bg, st]) =>
        new THREE.MeshStandardMaterial({
          map: createContainerTexture(bg, st),
          roughness: 0.62,
          metalness: 0.35
        })
      );

      // Colliders list: { minX, maxX, minZ, maxZ, height }
      const colliders = [];
      const port=fittings(docksWorldGroup);
      function obstacle(x,z,w,d,maxY,rotY=0) {
        colliders.push({...orientedBox(x,z,w,d,maxY,rotY),structure:true});
      }
      function fence(x,z,w,d,yaw=0) {
        port.box(x,.64,z,w,1.28,d,0x7b858a,yaw);
        port.box(x,1.2,z,w+.02,.11,d+.02,0xffb01a,yaw);
        obstacle(x,z,w,d,1.28,yaw);
      }
      for(const side of [-1,1]){
        fence(0,side*392.5,786,1);
        fence(392.5,side*206,1,373);
        const yaw=side*Math.atan2(22.2,46),l=Math.hypot(46,22.2);
        fence(367,side*29.9,l+.5,.55,yaw);
        port.box(366,.021,side*27.6,l,.015,.26,0xeee9ce,yaw);
        for(let i=0;i<8;i++)port.box(350+i*5,.018,side*(33-i*2.4),2.7,.012,.18,0xffb337,side*.86);
      }
      fence(-392.5,0,1,786);


      const _containerBatches = containerMaterials.map(() => []);
      function addContainer(x, z, w, h, d, rotY, colorIdx, stackLevel = 0) {
        const matIdx = colorIdx % containerMaterials.length;
        const y = stackLevel * h + h / 2;
        _containerBatches[matIdx].push({ x, y, z, w, h, d, rotY });

        // Register ground-level OBB collider (plus AABB bounds for coarse checks)
        if (stackLevel === 0) {
          const cosA = Math.abs(Math.cos(rotY));
          const sinA = Math.abs(Math.sin(rotY));
          const hwAabb = (w * cosA + d * sinA) / 2;
          const hdAabb = (w * sinA + d * cosA) / 2;
          colliders.push({
            x, z, hw: w / 2, hd: d / 2, rotY,
            cos: Math.cos(rotY), sin: Math.sin(rotY),
            minX: x - hwAabb, maxX: x + hwAabb, minZ: z - hdAabb, maxZ: z + hdAabb
          });
        }
      }

      function addContainerStack(x, z, rotY, levels, colorStart, is40ft = true) {
        // Larger, towering mega-port containers (1.55x scale)
        const len = is40ft ? 18.8 : 9.4;
        const wid = 3.8;
        const hgt = 4.0;
        const prevLen = colliders.length;
        for (let lv = 0; lv < levels; lv++) {
          addContainer(x, z, wid, hgt, len, rotY, colorStart + lv, lv);
        }
        if (colliders.length > prevLen) colliders[colliders.length - 1].maxY = levels * hgt;
      }

      // Places 2 or 3 rows of containers flush side-by-side and stacked high
      function addContainerCluster(x, z, rotY, rows, baseLevels, colorSeed, is40ft = true) {
        const wid = 3.82; // flush side-by-side (0.02m seam)
        const cos = Math.cos(rotY);
        const sin = Math.sin(rotY);
        for (let r = 0; r < rows; r++) {
          const offset = (r - (rows - 1) * 0.5) * wid;
          const rx = x + offset * cos;
          const rz = z - offset * sin;
          const lv = Math.max(2, baseLevels - (r % 2));
          addContainerStack(rx, rz, rotY, lv, colorSeed + r * 2, is40ft);
        }
      }

      // Build 800m x 800m Container Port Drift Park
      // 1. Outer Perimeter Container Walls (±390m)
      for (let i = -30; i <= 30; i += 2) {
        addContainerStack(i * 12.6, -390, Math.PI / 2, (Math.abs(i) % 3) + 1, Math.abs(i));
        addContainerStack(i * 12.6, 390, Math.PI / 2, (Math.abs(i + 1) % 3) + 1, Math.abs(i + 2));
        if (Math.abs(i) < 30) {
          addContainerStack(-390, i * 12.6, 0, (Math.abs(i) % 2) + 1, Math.abs(i + 3));
          // Leave wide open Access Gate at z in [-30, +30] on the East wall for the 1000km Drag Strip!
          if (Math.abs(i * 12.6) > 32) {
            addContainerStack(390, i * 12.6, 0, (Math.abs(i + 1) % 2) + 1, Math.abs(i + 4));
          }
        }
      }

      // 2. Central Mega Drift Plaza (surrounded by 3-row flush-stacked container islands)
      [[-76, -68], [76, 68], [-76, 72], [76, -72]].forEach(([ix, iz], idx) => {
        addContainerCluster(ix, iz, idx % 2 === 0 ? 0.35 : -0.45, 3, 5, idx);
      });

      // 3. Dense Port Container Terminal Blocks (2-3 flush side-by-side rows, 3-6 tiers high)
      // North-West & North-East Container Yard Grids (leaving Quay & Cranes clear at z < -340)
      for (let gx = -320; gx <= 320; gx += 46) {
        if (Math.abs(gx) < 55) continue;
        for (let gz = -310; gz <= -110; gz += 44) {
          const tiers = 4 + ((Math.abs(gx + gz)) % 3); // 4 to 6 containers high
          const rows = ((Math.abs(gx + gz)) % 2 === 0) ? 3 : 2;
          addContainerCluster(gx, gz, Math.PI / 2, rows, tiers, Math.abs(gx + gz));
        }
      }

      // South-West & South-East Dense Container Yard Grids (avoiding warehouses at x = +-245, z = 275)
      for (let gx = -320; gx <= 320; gx += 46) {
        if (Math.abs(gx) < 55) continue;
        for (let gz = 115; gz <= 325; gz += 44) {
          if (Math.abs(gx - (-250)) < 48 && Math.abs(gz - 275) < 34) continue;
          if (Math.abs(gx - 240) < 48 && Math.abs(gz - 275) < 34) continue;
          const tiers = 4 + ((Math.abs(gx * 2 + gz)) % 3);
          const rows = ((Math.abs(gx - gz)) % 2 === 0) ? 3 : 2;
          addContainerCluster(gx, gz, Math.PI / 2, rows, tiers, Math.abs(gx + gz) + 2);
        }
      }

      // North & South Sweeping Hairpin Container Walls (2-3 rows deep)
      for (let k = -3; k <= 3; k++) {
        addContainerCluster(k * 20, -215, Math.PI / 2, 3, 5, Math.abs(k));
        addContainerCluster(k * 20, 215, Math.PI / 2, 3, 5, Math.abs(k + 2));
      }

      // 4. West Technical Container Alley & Tight Slalom Zone (2-3 flush rows forming real container canyons)
      for (let row = -95; row <= 95; row += 30) {
        const offset = (Math.round(row / 30) % 2 === 0) ? -175 : -205;
        addContainerCluster(offset, row, Math.PI / 2, 2, 5, Math.abs(row));
        addContainerCluster(offset - 60, row + 15, Math.PI / 2, 3, 5, Math.abs(row) + 2);
        addContainerCluster(offset - 120, row, 0, 2, 4, Math.abs(row) + 4);
      }

      // 5. East Technical Gymkhana & Chicane Maze (2-3 flush rows — East Gate z in [-28, +28] stays clear)
      for (let row = -90; row <= 90; row += 34) {
        if (Math.abs(row) < 28) continue;
        addContainerCluster(180, row, 0, 2, 5, Math.abs(row));
        addContainerCluster(245, row + 12, 0.55, 2, 4, Math.abs(row) + 1, false);
        addContainerCluster(305, row, Math.PI / 2, 3, 5, Math.abs(row) + 3);
      }
      // Mid-East tight slalom islands (offset from center gate)
      addContainerStack(155, -36, 0.4, 3, 2, false);
      addContainerStack(155, 36, -0.4, 3, 4, false);
      addContainerStack(220, -42, -0.5, 4, 1, false);
      addContainerStack(220, 42, 0.5, 4, 5, false);

      // Flush all Docks containers into 6 InstancedMeshes (massive Draw Call reduction)
      (function flushContainerInstances() {
        const unitGeo = new THREE.BoxGeometry(1, 1, 1);
        const dmy = new THREE.Object3D();
        _containerBatches.forEach((items, matIdx) => {
          if (items.length === 0) return;
          const im = new THREE.InstancedMesh(unitGeo, containerMaterials[matIdx], items.length);
          im.castShadow = true;
          im.receiveShadow = true;
          for (let i = 0; i < items.length; i++) {
            const it = items[i];
            dmy.position.set(it.x, it.y, it.z);
            dmy.rotation.set(0, it.rotY, 0);
            dmy.scale.set(it.w, it.h, it.d);
            dmy.updateMatrix();
            im.setMatrixAt(i, dmy.matrix);
          }
          im.instanceMatrix.needsUpdate = true;
          docksWorldGroup.add(im);
        });
      })();

      // Painted Tarmac Drift Zone Rings & Yard Markings
      function addTarmacRing(x, z, innerR, outerR, color) {
        const geo = new THREE.RingGeometry(innerR, outerR, 64);
        const mat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.42 });
        const m = new THREE.Mesh(geo, mat);
        m.rotation.x = -Math.PI / 2;
        m.position.set(x, 0.02, z);
        docksWorldGroup.add(m);
      }
      // Mega Plaza Rings
      addTarmacRing(0, 0, 42, 43, 0x38bdf8);
      addTarmacRing(-78, -68, 22, 22.8, 0xf97316);
      addTarmacRing(78, 68, 22, 22.8, 0xf97316);
      addTarmacRing(-78, 74, 22, 22.8, 0xf97316);
      addTarmacRing(78, -74, 22, 22.8, 0xf97316);
      // North/South Hairpin Rings
      addTarmacRing(0, -220, 36, 37, 0x38bdf8);
      addTarmacRing(0, 220, 36, 37, 0x38bdf8);
      // Technical Zone Markers
      addTarmacRing(-230, 0, 12, 12.6, 0x10b981);
      addTarmacRing(255, 0, 14, 14.6, 0x10b981);

      // Harbor Floodlight Towers across the 800m port
      const poleMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.7, roughness: 0.4 });
      const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff3c4 });
      [[-340, -340], [340, -340], [-340, 340], [340, 340], [-160, -160], [160, 160]].forEach(([px, pz]) => {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.55, 24, 8), poleMat);
        pole.position.set(px, 12, pz);
        obstacle(px,pz,1.1,1.1,24);
        pole.castShadow = true;
        docksWorldGroup.add(pole);
        const head = new THREE.Mesh(new THREE.BoxGeometry(3.5, 1.2, 1.5), lampMat);
        head.position.set(px, 24.2, pz);
        head.lookAt(0, 0, 0);
        docksWorldGroup.add(head);
      });

      // --- ASSOLUTO DOCKS LANDMARKS: Giant Gantry Cranes, Warehouses & Cargo Ship ---
      const craneBlueMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.45, metalness: 0.55 });
      const craneOrangeMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.45, metalness: 0.45 });
      [-210, -45, 125].forEach((cx) => {
        const cz = -378;
        const g = new THREE.Group();
        g.position.set(cx, 0, cz);
        [[-10, -10], [10, -10], [-10, 10], [10, 10]].forEach(([lx, lz]) => {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(1.8, 34, 1.8), craneBlueMat);
          leg.position.set(lx, 17, lz);
          obstacle(cx+lx,cz+lz,1.8,1.8,34);
          leg.castShadow = true;
          g.add(leg);
        });
        const topBeam = new THREE.Mesh(new THREE.BoxGeometry(24, 3.2, 24), craneBlueMat);
        topBeam.position.set(0, 34, 0);
        g.add(topBeam);
        const boom = new THREE.Mesh(new THREE.BoxGeometry(5.5, 2.6, 72), craneOrangeMat);
        boom.position.set(0, 32, -18);
        boom.castShadow = true;
        g.add(boom);
        const cab = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.5, 4.5), lampMat);
        cab.position.set(0, 29, -24);
        g.add(cab);
        // Rails, trolley, suspension cables and container spreader.
        port.box(cx,30,-424,6,1.8,4.5,0x485668);
        for(const s of [-1,1]){
          port.box(cx+10*s,.08,cz,2,.16,31,0x333d44);
          port.box(cx+2*s,26,-424,.1,8,.1,0x252933);
          port.beam(new THREE.Vector3(cx,43,cz),new THREE.Vector3(cx,33,cz+s*16-31),.2,.2,0x536775);
        }
        port.box(cx,38,cz,1.2,10,1.4,0x0c76a2);
        port.box(cx,22,-424,14,.68,3.5,0xfdb020);
        docksWorldGroup.add(g);
      });

      // Moored Container Cargo Ship along the North Harbor Quay
      (function buildCargoShip() {
        const ship = new THREE.Group();
        ship.position.set(-40, 0, -448);
        const hullMat = new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.65 });
        const deckMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 });
        const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.4 });
        const hull = new THREE.Mesh(new THREE.BoxGeometry(210, 14, 34), hullMat);
        hull.position.y = 5;
        ship.add(hull);
        const deck = new THREE.Mesh(new THREE.BoxGeometry(206, 2, 32), deckMat);
        deck.position.y = 12.5;
        ship.add(deck);
        const bridge = new THREE.Mesh(new THREE.BoxGeometry(22, 22, 26), whiteMat);
        bridge.position.set(82, 24, 0);
        ship.add(bridge);
        for (let sx = -75; sx <= 45; sx += 18) {
          for (let sz = -9; sz <= 9; sz += 9) {
            const cMesh = new THREE.Mesh(new THREE.BoxGeometry(14, 5.2, 4.5), containerMaterials[Math.abs(sx + sz) % containerMaterials.length]);
            cMesh.position.set(sx, 16, sz);
            ship.add(cMesh);
          }
        }
        const bow=new THREE.Shape();
        bow.moveTo(-104,-17);bow.lineTo(-120,-8);bow.lineTo(-124,0);bow.lineTo(-120,8);bow.lineTo(-104,17);bow.closePath();
        const prow=new THREE.Mesh(new THREE.ExtrudeGeometry(bow,{depth:14,bevelEnabled:false}),hullMat);
        prow.rotation.x=-Math.PI/2;
        prow.position.y=-2;
        ship.add(prow);
        const cabin=fittings(ship);
        for(let k=-4;k<=4;k++){
          for(const s of [-1,1])cabin.box(82+k*2.3,31,s*13.06,1.84,2,.12,0x204453);
        }
        cabin.box(82,35.5,0,24,1,29,0xd5dbe2);
        for(const s of [-1,1]){
          cabin.beam(new THREE.Vector3(93*s,12,16),new THREE.Vector3(116*s,.5,49),.17,.17,0x554b36);
          port.box(-40+116*s,.4,-399,1,.8,1,0x303940);
        }
        cabin.build();
        docksWorldGroup.add(ship);
      })();

      // Large Port Warehouses (South-West & South-East Docks)
      const whMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.75, metalness: 0.25 });
      const whRoofMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6, metalness: 0.35 });
      [
        { x: -250, z: 275, w: 68, h: 14, d: 34 },
        { x: 240,  z: 275, w: 68, h: 14, d: 34 }
      ].forEach((wh) => {
        const body = new THREE.Mesh(new THREE.BoxGeometry(wh.w, wh.h, wh.d), whMat);
        body.position.set(wh.x, wh.h / 2, wh.z);
        body.castShadow = true;
        body.receiveShadow = true;
        docksWorldGroup.add(body);
        const roof = new THREE.Mesh(new THREE.BoxGeometry(wh.w + 2, 1.5, wh.d + 2), whRoofMat);
        roof.position.set(wh.x, wh.h + 0.75, wh.z);
        docksWorldGroup.add(roof);
        for(let k=-2;k<=2;k++){
          const x=wh.x+12*k,z=wh.z-17;
          port.box(x,4,z-.12,8,8,.24,0x24313d);
          port.box(x,3.8,z-.26,7.4,7.6,.12,0x758895);
          for(let i=1;i<12;i++)port.box(x,i*.61,z-.34,7.4,.055,.08,0x425163);
          port.box(x,8.4,z-1.2,9,.28,2.65,0x354755);
          for(const s of [-1,1])port.box(x+4*s,.02,z-5,.18,.02,9,0xf4bb43);
          port.box(x,11,z-.13,8.6,1.8,.24,0xaac6cc);
        }
        colliders.push({ minX: wh.x - wh.w / 2, maxX: wh.x + wh.w / 2, minZ: wh.z - wh.d / 2, maxZ: wh.z + wh.d / 2, maxY: wh.h });
      });

      const COLLIDER_CELL = 24;
      const colliderGrid = new Map();
      function buildColliderGrid(list, grid) {
        grid.clear();
        for (let i = 0; i < list.length; i++) {
          const b = list[i];
          const x0 = Math.floor((b.minX - 2.5) / COLLIDER_CELL);
          const x1 = Math.floor((b.maxX + 2.5) / COLLIDER_CELL);
          const z0 = Math.floor((b.minZ - 2.5) / COLLIDER_CELL);
          const z1 = Math.floor((b.maxZ + 2.5) / COLLIDER_CELL);
          for (let gx = x0; gx <= x1; gx++) {
            for (let gz = z0; gz <= z1; gz++) {
              const key = `${gx},${gz}`;
              let bucket = grid.get(key);
              if (!bucket) { bucket = []; grid.set(key, bucket); }
              bucket.push(i);
            }
          }
        }
      }
      port.build();
      const containerDetails=new THREE.Group();
      docksWorldGroup.add(containerDetails);
      detailPort(containerDetails,colliders.filter(b=>!b.structure));
      const yardObjects=docksWorldGroup.children.filter(o=>o!==water);

      // --- ADJACENT 1000km DRAG RACING STRIP (East Gate x >= 400, z in [-18, +18]) ---
      const dragStripGroup = new THREE.Group();
      docksWorldGroup.add(dragStripGroup);
      const dragAsphaltMat = new THREE.MeshStandardMaterial({ color: 0x151921, roughness: 0.75, metalness: 0.1 });
      const dragRoad = new THREE.Mesh(new THREE.PlaneGeometry(1590, 38), dragAsphaltMat);
      dragRoad.rotation.x = -Math.PI / 2;
      dragRoad.position.set(1195, 0, 0);
      dragRoad.receiveShadow = true;
      dragStripGroup.add(dragRoad);
      const base=new THREE.Mesh(new THREE.BoxGeometry(1590,3,38),dockWallMat);
      base.position.set(1195,-1.505,0);
      dragStripGroup.add(base);
      const approach=new THREE.Mesh(new THREE.PlaneGeometry(38,.35),new THREE.MeshBasicMaterial({color:0xdae1e4}));
      approach.rotation.x=-Math.PI/2;
      approach.rotation.z=Math.PI/2;
      approach.position.set(400,.025,0);
      dragStripGroup.add(approach);
      detailStrip(dragStripGroup,430,0,18,.036,1550);

      // Drag lane lines & Guardrails
      const lineMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.7 });
      const centerDash = new THREE.Mesh(new THREE.PlaneGeometry(1600, 0.35), new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
      centerDash.rotation.x = -Math.PI / 2;
      centerDash.position.set(1190, 0.025, 0);
      dragStripGroup.add(centerDash);

      const railMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7, roughness: 0.35 });
      [-18.8, 18.8].forEach((rz) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(1600, 1.1, 0.4), railMat);
        rail.position.set(1190, 0.55, rz);
        dragStripGroup.add(rail);
        obstacle(1190,rz,1600,.4,1.1);
      });

      // Christmas Tree Starting Gantry at x = 430
      const gantryMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.6 });
      const gantryLeft = new THREE.Mesh(new THREE.BoxGeometry(1.2, 8, 1.2), gantryMat);
      gantryLeft.position.set(430, 4, -18);
      const gantryRight = new THREE.Mesh(new THREE.BoxGeometry(1.2, 8, 1.2), gantryMat);
      gantryRight.position.set(430, 4, 18);
      const gantryTop = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.6, 38), gantryMat);
      gantryTop.position.set(430, 8, 0);
      const startLine = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 36), lineMat);
      startLine.rotation.x = -Math.PI / 2;
      startLine.position.set(430, 0.03, 0);
      const startGate=new THREE.Group();
      startGate.add(gantryLeft, gantryRight, gantryTop, startLine);
      dragStripGroup.add(startGate);
      for(const side of [-1,1]) obstacle(430,side*18,1.2,1.2,8);
      buildColliderGrid(colliders, colliderGrid);
      export const dragLoopColliders=colliders.filter(box=>box.maxX>=435);
      const tail=new THREE.Group();
      for(const part of [dragRoad,centerDash,base,...dragStripGroup.children.filter(m=>m.material===railMat)]){
        const model=part.clone();
        model.position.x-=part===base || part===dragRoad ? 1590 : 1600;
        tail.add(model);
      }
      // Continue the previous kilometre in the rear view, including its final board.
      detailStrip(tail,-570,0,18,.036,1000);
      tail.visible=false;
      dragStripGroup.add(tail);
      let looping=false;
      export function syncDragLoop(km){
        if(looping===!!km)return;
        looping=!!km;
        tail.visible=looping;
        startGate.visible=!looping;
        approach.visible=!looping;
        for(const o of yardObjects)o.visible=!looping;
      }

      // Distance Markers along Drag Strip (every 100m on the 1km repeating loop)
      const markerPostMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });
      for (let mx = -470; mx <= 1930; mx += 100) {
        const postL = new THREE.Mesh(new THREE.BoxGeometry(0.6, 3.2, 0.6), markerPostMat);
        postL.position.set(mx, 1.6, -19.5);
        const postR = new THREE.Mesh(new THREE.BoxGeometry(0.6, 3.2, 0.6), markerPostMat);
        postR.position.set(mx, 1.6, 19.5);
        (mx<=430?tail:dragStripGroup).add(postL, postR);
      }

      // ============================================================
      // 2B. DEDICATED DRIFT CIRCUIT (EBISU-STYLE: SWEEPERS, S-CURVES & HAIRPINS)
      // ============================================================
      // Non-intersecting closed Catmull-Rom control points (clockwise, ~1.42km lap)

export { resizePostFX, hemiLight, sunLight, SHADOW_RES, d, _sunUp, _sunRight, _sunOrthoUp, _sunFwd, ARENA_HALF, colliders, COLLIDER_CELL, colliderGrid, buildColliderGrid };
