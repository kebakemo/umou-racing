import { fittings, point, runout, strip } from './structures.js';
import { closedLength, dashSpans } from './profile.js';
import "./manager.js";
import { liveSetup, resetLiveSetupForCar, CAR_ENGINE_SPECS, computeTheoreticalGearMaxSpeeds, CAR_PARAMS } from "../physics/tire.js";
import { scene, docksWorldGroup, circuitWorldGroup, tougeWorldGroup, corkscrewWorldGroup, activeWorld, rendererState } from "../graphics/renderer.js";
import { wipCircuitWorldGroup, warpToWipCircuit } from "./wip.js";
import { nringWorldGroup } from "./nring.js";
import { syncCarRigOffsets, jdmGroup } from "../vehicles/factory.js";
import { keiGroup } from "../vehicles/coupe.js";
import { hatchGroup, coupeGroup, crownGroup, mitsuIGroup, mitsuICupAeroGroup, wagonrGroup } from "../vehicles/truck.js";
import { r33Group } from "../vehicles/compact.js";
import { cc0Group, cc0Loaded, modelStatusEl, selectCarEl } from "../vehicles/cad.js";
import { clearTireEffects } from "../graphics/effects.js";
import { builderStartedAt, shiftLapTimersBy, inputState } from "../core/input.js";
import { startRaceTest100 } from "./raceTest.js";
import { state, resetDynamicState, warpToDragStart } from "../core/state.js";
import { baylineWorldGroup } from "./bayline.js";
import { warpToBayline } from "../ai/traffic.js";
import { shutoWorldGroup } from "./shuto.js";
import { warpToShuto } from "./spawn.js";
import { warpToGridmap } from "./gridmap.js";
import { road } from "./r10/road.js";
import { syncWorldVisibilityAndPanels, warpToR10, warpToDriftCircuit, warpToTouge, warpToCorkscrew, warpToNring } from "./manager.js";
import { spatialWarpPending, hudState } from "../ui/hud.js";
import { menuActive, menuState } from "../ui/menu.js";
import { renderTuningDrawer } from "../ui/settings.js";
import { mpState } from "../network/multiplayer.js";

export const customState = {
  get customClosestIdx() { return customClosestIdx; }, set customClosestIdx(value) { customClosestIdx = value; },
  get customStartTime() { return customStartTime; }, set customStartTime(value) { customStartTime = value; },
  get customLastIdx() { return customLastIdx; }, set customLastIdx(value) { customLastIdx = value; },
  get customBestSec() { return customBestSec; }, set customBestSec(value) { customBestSec = value; },
  get setupCacheVersion() { return setupCacheVersion; }, set setupCacheVersion(value) { setupCacheVersion = value; },
};

const customWorldGroup = new THREE.Group();
      customWorldGroup.visible = false;
      scene.add(customWorldGroup);
      const customNodes = [];
      let customClosestIdx = 0;
      let customClosed = true;
      let customRoadWidth = 11.0;
      let customTotalLen = 0;
      let customStartTime = 0;
      let customLastIdx = 0;
      let customBestSec = null, lastLayout='';

      const CUSTOM_PRESETS = {
        oval: {
          closed: true, width: 13.0,
          pts: [
            { x: -120, z: -180, y: 0, bank: 0 },
            { x: 120, z: -180, y: 0, bank: 0 },
            { x: 240, z: -90, y: 2, bank: 7.0 },
            { x: 240, z: 90, y: 2, bank: 7.0 },
            { x: 120, z: 180, y: 0, bank: 0 },
            { x: -120, z: 180, y: 0, bank: 0 },
            { x: -240, z: 90, y: 2, bank: 7.0 },
            { x: -240, z: -90, y: 2, bank: 7.0 }
          ]
        },
        tech: {
          closed: true, width: 11.0,
          pts: [
            { x: -180, z: -220, y: 0, bank: 0 },
            { x: 40, z: -220, y: 0, bank: 0 },
            { x: 220, z: -180, y: 3, bank: 5.5 },
            { x: 260, z: -40, y: 6, bank: 6.0 },
            { x: 120, z: 20, y: 4, bank: -5.0 },
            { x: 180, z: 170, y: 2, bank: 6.0 },
            { x: 20, z: 240, y: 0, bank: 4.0 },
            { x: -110, z: 110, y: 3, bank: -4.5 },
            { x: -240, z: 160, y: 5, bank: 6.5 },
            { x: -280, z: -40, y: 2, bank: 5.0 }
          ]
        },
        touge: {
          closed: false, width: 10.5,
          pts: [
            { x: -320, z: -320, y: 48, bank: 0 },
            { x: -160, z: -300, y: 42, bank: 4.5 },
            { x: -60, z: -200, y: 35, bank: -5.5 },
            { x: -180, z: -90, y: 28, bank: 6.5 },
            { x: -40, z: 10, y: 21, bank: -5.0 },
            { x: 140, z: -20, y: 15, bank: 5.5 },
            { x: 220, z: 110, y: 10, bank: 6.0 },
            { x: 100, z: 220, y: 5, bank: -5.0 },
            { x: 240, z: 320, y: 0, bank: 2.0 },
            { x: 380, z: 330, y: 0, bank: 0 }
          ]
        },
        megahill: {
          closed: true, width: 12.0,
          pts: [
            { x: -240, z: -260, y: 0, bank: 0 },
            { x: 40, z: -260, y: 80, bank: 0 },
            { x: 260, z: -180, y: 210, bank: 9.0 },
            { x: 300, z: 20, y: 120, bank: 10.0 },
            { x: 140, z: 160, y: -60, bank: -8.0 },
            { x: -40, z: 260, y: 150, bank: 8.5 },
            { x: -260, z: 160, y: 40, bank: 9.0 },
            { x: -320, z: -80, y: -20, bank: 6.0 }
          ]
        }
      };
      let builderActive = false;
      let builderCamFocus = 'overview'; // 'overview' | 'point'
      const builderCam = { yaw: 0.65, pitch: 0.48, dist: 520, look: new THREE.Vector3(0, 20, 0) };

      let builderPts = JSON.parse(JSON.stringify(CUSTOM_PRESETS.tech.pts));
      let builderClosed = true;
      let builderWidth = 11.0;
      let builderSelectedIdx = 0;
      try {
        const saved = localStorage.getItem('drift_sim_custom_track_v1');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed.pts) && parsed.pts.length >= 3) {
            builderPts = parsed.pts;
            builderClosed = !!parsed.closed;
            builderWidth = Number(parsed.width) || 11.0;
          }
        }
      } catch (_) {}

      function saveBuilderToStorage() {
        try {
          localStorage.setItem('drift_sim_custom_track_v1', JSON.stringify({ pts: builderPts, closed: builderClosed, width: builderWidth }));
        } catch (_) {}
      }

      function hideCustom() {
        customWorldGroup.visible = false;
        const cp = document.getElementById('custom-panel');
        if (cp) cp.classList.add('hidden');
      }

      function buildCustomWorld() {
        // Dispose old meshes
        while (customWorldGroup.children.length > 0) {
          const ch = customWorldGroup.children.pop();
          ch.traverse(obj => {
            if (obj.geometry && typeof obj.geometry.dispose === 'function' && !(obj.userData && obj.userData.sharedGeo)) {
              obj.geometry.dispose();
            }
            if (obj.material && !(obj.userData && obj.userData.sharedMat)) {
              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              mats.forEach(m => { if (m && typeof m.dispose === 'function') m.dispose(); });
            }
          });
        }
        customNodes.length = 0;
        if (builderPts.length < 3) return;
        const layout=JSON.stringify([builderClosed,builderWidth,builderPts]);
        if(layout!==lastLayout){
          customBestSec=null;
          const label=document.getElementById('custom-best');
          if(label)label.textContent='BEST --:--.--';
          lastLayout=layout;
        }
        state.customFinishAt=null;
        state.customCp=0;
        customClosed = builderClosed;
        customRoadWidth = builderWidth;

        const K = builderPts.length;
        const vecs = builderPts.map(p => new THREE.Vector3(p.x, p.y || 0, p.z));
        const curve = new THREE.CatmullRomCurve3(vecs, customClosed, 'centripetal', 0.5);
        const approxLen = curve.getLength();
        const SPACING = 3.0;
        const N = Math.max(40, Math.round(approxLen / SPACING));

        // Build arc-length-aligned bank samples from control points
        const ctrlU = new Float64Array(K);
        for (let i = 0; i < K; i++) {
          // Find closest u on curve for control point i
          let bestU = customClosed ? (i / K) : (i / (K - 1));
          let bestD = Infinity;
          for (let s = 0; s <= 120; s++) {
            const tu = s / 120;
            const tp = curve.getPointAt(tu);
            const d = (tp.x - builderPts[i].x) ** 2 + (tp.z - builderPts[i].z) ** 2;
            if (d < bestD) { bestD = d; bestU = tu; }
          }
          ctrlU[i] = bestU;
        }

        let distAcc = 0;
        for (let j = 0; j < N; j++) {
          const u = customClosed ? (j / N) : (j / (N - 1));
          const pt = curve.getPointAt(u);
          // Smoothly interpolate bank from nearest bracketing control points in u
          let bankDeg = 0;
          let wSum = 0;
          for (let i = 0; i < K; i++) {
            let du = Math.abs(u - ctrlU[i]);
            if (customClosed) du = Math.min(du, 1 - du);
            const wgt = Math.exp(-(du * du) / Math.max(0.004, (0.7 / K) ** 2));
            bankDeg += (builderPts[i].bank || 0) * wgt;
            wSum += wgt;
          }
          bankDeg = wSum > 1e-6 ? (bankDeg / wSum) : 0;
          if (j > 0) distAcc += Math.hypot(pt.x - customNodes[j - 1].x, pt.z - customNodes[j - 1].z);
          customNodes.push({
            x: pt.x, z: pt.z, y: pt.y,
            w: customRoadWidth,
            bank: (bankDeg * Math.PI) / 180,
            dist: distAcc,
            tx: 0, tz: 1, nx: 1, nz: 0, kap: 0
          });
        }
        customTotalLen = customClosed ? closedLength(customNodes) : distAcc;
        const NW = (i) => customClosed ? customNodes[((i % N) + N) % N] : customNodes[Math.max(0, Math.min(N - 1, i))];
        for (let j = 0; j < N; j++) {
          const a = NW(j - 1), b = NW(j + 1), nd = customNodes[j];
          const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz) || 1;
          nd.tx = dx / len; nd.tz = dz / len;
          nd.nx = -nd.tz; nd.nz = nd.tx;
        }
        for (let j = 0; j < N; j++) {
          const a = NW(j - 2), b = NW(j + 2), nd = customNodes[j];
          nd.kap = Math.atan2(a.tx * b.tz - a.tz * b.tx, a.tx * b.tx + a.tz * b.tz) / (4 * SPACING);
        }

        // Build Road Ribbon + White Edge Lines + Armco Guardrails + Ground Plane
        const segCount = customClosed ? N : (N - 1);
        const roadPos = [], roadIdx = [], linePos = [], lineIdx = [], railPos = [], railIdx = [], skirtPos = [], skirtIdx = [];
        const hw = customRoadWidth * 0.5;
        const railW = hw + 2.4;
        const skirtW = railW + .22;
        for (let j = 0; j < N; j++) {
          const nd = customNodes[j];
          const bH = Math.sin(nd.bank) * hw * 0.85;
          // Road left / right
          roadPos.push(nd.x - nd.nx * hw, nd.y - bH, nd.z - nd.nz * hw);
          roadPos.push(nd.x + nd.nx * hw, nd.y + bH, nd.z + nd.nz * hw);
          // Grass shoulder & terrain skirt at road level (prevents floating highway look!)
          const bR = Math.sin(nd.bank) * railW * 0.85;
          skirtPos.push(nd.x - nd.nx * skirtW, nd.y - bR - .62, nd.z - nd.nz * skirtW);
          skirtPos.push(nd.x - nd.nx * railW, nd.y - bR - 0.04, nd.z - nd.nz * railW);
          skirtPos.push(nd.x - nd.nx * hw, nd.y - bH, nd.z - nd.nz * hw);
          skirtPos.push(nd.x + nd.nx * hw, nd.y + bH, nd.z + nd.nz * hw);
          skirtPos.push(nd.x + nd.nx * railW, nd.y + bR - 0.04, nd.z + nd.nz * railW);
          skirtPos.push(nd.x + nd.nx * skirtW, nd.y + bR - .62, nd.z + nd.nz * skirtW);
          // Armco rails
          railPos.push(nd.x - nd.nx * railW, nd.y - bR, nd.z - nd.nz * railW);
          railPos.push(nd.x - nd.nx * railW, nd.y - bR + 0.72, nd.z - nd.nz * railW);
          railPos.push(nd.x + nd.nx * railW, nd.y + bR, nd.z + nd.nz * railW);
          railPos.push(nd.x + nd.nx * railW, nd.y + bR + 0.72, nd.z + nd.nz * railW);
        }
        for (let j = 0; j < segCount; j++) {
          const a = j, b = customClosed ? ((j + 1) % N) : (j + 1);
          const ra = a * 2, rb = b * 2;
          roadIdx.push(ra, rb, ra + 1, ra + 1, rb, rb + 1);
          const p=customNodes[a],q=customNodes[b];
          for(const span of dashSpans(p.dist,b===0?customTotalLen:q.dist,customTotalLen)){
            const offset=linePos.length/3;
            for(const t of span)for(const x of [-.14,.14]){
              const h=.025+.85*x*((1-t)*Math.sin(p.bank)+t*Math.sin(q.bank));
              linePos.push(p.x+(q.x-p.x)*t+x*(p.nx+(q.nx-p.nx)*t),
                p.y+(q.y-p.y)*t+h,p.z+(q.z-p.z)*t+x*(p.nz+(q.nz-p.nz)*t));
            }
            lineIdx.push(offset,offset+2,offset+1,offset+1,offset+2,offset+3);
          }
          const wa = a * 4, wb = b * 4;
          railIdx.push(wa, wb, wa + 1, wa + 1, wb, wb + 1);
          railIdx.push(wa + 2, wa + 3, wb + 2, wa + 3, wb + 3, wb + 2);
          const sa = a * 6, sb = b * 6;
          skirtIdx.push(sa, sb, sa + 1, sa + 1, sb, sb + 1);
          skirtIdx.push(sa + 1, sb + 1, sa + 2, sa + 2, sb + 1, sb + 2);
          skirtIdx.push(sa + 3, sb + 3, sa + 4, sa + 4, sb + 3, sb + 4);
          skirtIdx.push(sa + 4, sb + 4, sa + 5, sa + 5, sb + 4, sb + 5);
        }
        const mkMesh = (pos, idx, mat) => {
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
          g.setIndex(idx);
          g.computeVertexNormals();
          return new THREE.Mesh(g, mat);
        };
        const roadMat = new THREE.MeshStandardMaterial({ color: 0x262930, roughness: 0.85, metalness: 0.05, side: THREE.DoubleSide });
        const lineMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide });
        const railMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.45, metalness: 0.6, side: THREE.DoubleSide });
        const grassMat = new THREE.MeshStandardMaterial({ color: 0x1e3a24, roughness: 0.95 });
        const ground = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), grassMat);
        ground.rotation.x = -Math.PI * 0.5;
        let minNodeY = 0;
        for (let j = 0; j < N; j++) if (customNodes[j].y < minNodeY) minNodeY = customNodes[j].y;
        ground.position.y = minNodeY - 6;
        const rMesh = mkMesh(roadPos, roadIdx, roadMat);
        const lMesh = mkMesh(linePos, lineIdx, lineMat);
        const wMesh = mkMesh(railPos, railIdx, railMat);
        rMesh.receiveShadow = true;

        // Start/Finish Gantry
        const n0 = customNodes[0];
        const gantry = new THREE.Group();
        const pillarGeo = new THREE.BoxGeometry(0.45, 5.2, 0.45);
        const gantryMat = new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.5 });
        const pL = new THREE.Mesh(pillarGeo, gantryMat);
        pL.position.set(-hw - 0.5, 2.6, 0);
        const pR = new THREE.Mesh(pillarGeo, gantryMat);
        pR.position.set(hw + 0.5, 2.6, 0);
        const beam = new THREE.Mesh(new THREE.BoxGeometry(customRoadWidth + 1.5, 0.7, 0.5), gantryMat);
        beam.position.set(0, 5.1, 0);
        gantry.add(pL, pR, beam);
        gantry.position.set(n0.x, n0.y, n0.z);
        gantry.rotation.y = Math.atan2(n0.tx, n0.tz);

        for(let i=0;i<skirtIdx.length;i+=3) [skirtIdx[i],skirtIdx[i+1]]=[skirtIdx[i+1],skirtIdx[i]];
        const sMesh = mkMesh(skirtPos, skirtIdx, grassMat);
        sMesh.receiveShadow = true;
        customWorldGroup.add(ground, sMesh, rMesh, lMesh, wMesh, gantry);
        const frames=fittings(customWorldGroup), underside=[];
        for(let i=0;i<=segCount;i++){
          const n=NW(i),rise=.85*Math.sin(n.bank)*railW;
          underside.push([point(n,-skirtW,-rise-.62),point(n,skirtW,rise-.62)]);
          if(i===segCount)continue;
          for(const side of [-1,1]){
            const pos=point(n,side*railW,side*rise+.27);
            frames.box(pos.x,pos.y,pos.z,.12,.84,.12,0x566169);
          }
          if(i%10)continue;
          // Do not run a column through a lower road at a crossover.
          if(customNodes.some(m=>m.y<n.y-3 && Math.hypot(m.x-n.x,m.z-n.z)<railW+2))continue;
          const h=n.y-ground.position.y-.55;
          const yaw=Math.atan2(n.tx,n.tz);
          frames.box(n.x,n.y-.55-h/2,n.z,2.2,h,2.4,0x646e70,yaw);
          frames.box(n.x,n.y-.82,n.z,n.w,.66,2.6,0x7a8281,yaw);
        }
        strip(customWorldGroup,underside,0x525b60);
        frames.build();
        if(!customClosed)runout(customWorldGroup,NW(N-1),.85,2.4);
        if (builderActive && builderPts[builderSelectedIdx]) {
          const sp = builderPts[builderSelectedIdx];
          const beacon = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 34, 12), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
          beacon.position.set(sp.x, (sp.y || 0) + 17, sp.z);
          const ring = new THREE.Mesh(new THREE.RingGeometry(5.5, 8.0, 24), new THREE.MeshBasicMaterial({ color: 0xf97316, side: THREE.DoubleSide }));
          ring.rotation.x = -Math.PI * 0.5;
          ring.position.set(sp.x, (sp.y || 0) + 0.6, sp.z);
          customWorldGroup.add(beacon, ring);
        }
      }

      function warpToCustom() {
        if (builderPts.length < 3) return;
        hudState.spatialWarpPending = true;
        clearTireEffects();
        buildCustomWorld();
        if (customNodes.length === 0) return;
        rendererState.activeWorld = 'custom';
        syncWorldVisibilityAndPanels('custom');
        scene.fog.density = 0.0015;
        const lenEl = document.getElementById('custom-len-label');
        if (lenEl) lenEl.textContent = `${(customTotalLen / 1000).toFixed(2)} km (${customClosed ? '周回' : '一本道'})`;

        customClosestIdx = 0;
        const n0 = customNodes[0];
        state.x = n0.x; state.z = n0.z; state.y = n0.y;
        state.vx = 0; state.vz = 0;
        state.yaw = Math.atan2(n0.tx, n0.tz);
        state.yawRate = 0;
        state.heave = 0; state.heaveVel = 0; state.heaveFzDelta = 0; state.prevRoadYValid = false; state.smoothRoadVyInit = false;
        state.airborne = false; state.vy = 0; state.physY = state.y; state.contactScale = 1.0;
        state.steerAngle = 0;
        state.wheelOmega = [0, 0, 0, 0];
        state.wheelLatForce = [0, 0, 0, 0]; state.wheelLonForce = [0, 0, 0, 0];
        state.wasInGutter = false;
        customStartTime = performance.now();
        customLastIdx = 0;
      }

      // Builder Studio UI Interactions
      const builderModal = document.getElementById('course-builder-modal');
      const builderCanvas = document.getElementById('builder-canvas');
      const builderStatsEl = document.getElementById('builder-stats');
      const chkBuilderClosed = document.getElementById('chk-builder-closed');
      const rngBuilderWidth = document.getElementById('rng-builder-width');
      const valBuilderWidth = document.getElementById('val-builder-width');
      const rngBuilderElev = document.getElementById('rng-builder-elev');
      const valBuilderElev = document.getElementById('val-builder-elev');
      const rngBuilderBank = document.getElementById('rng-builder-bank');
      const valBuilderBank = document.getElementById('val-builder-bank');
      const lblBuilderSel = document.getElementById('lbl-builder-sel');
      const BUILDER_RANGE = 500; // +-500m (1000x1000m)

      function syncBuilderInputs() {
        chkBuilderClosed.checked = builderClosed;
        rngBuilderWidth.value = builderWidth;
        valBuilderWidth.textContent = `${builderWidth.toFixed(1)} m`;
        if (builderPts.length > 0) {
          builderSelectedIdx = Math.max(0, Math.min(builderPts.length - 1, builderSelectedIdx));
          const p = builderPts[builderSelectedIdx];
          lblBuilderSel.textContent = `選択ポイント: #${builderSelectedIdx + 1} / ${builderPts.length}`;
          rngBuilderElev.value = p.y;
          valBuilderElev.textContent = `${p.y} m`;
          rngBuilderBank.value = p.bank || 0;
          valBuilderBank.textContent = `${(p.bank || 0).toFixed(1)}°`;
        } else {
          lblBuilderSel.textContent = 'ポイントをクリックして配置';
        }
        drawBuilderCanvas();
        if (builderActive) refreshBuilder3D(false);
      }
      function refreshBuilder3D(recenter) {
        if (builderPts.length >= 3) {
          buildCustomWorld();
        }
        if (builderCamFocus === 'point' && builderPts[builderSelectedIdx]) {
          const sp = builderPts[builderSelectedIdx];
          builderCam.look.set(sp.x, sp.y || 0, sp.z);
          if (recenter) builderCam.dist = 150;
        } else if (builderPts.length > 0) {
          let sx = 0, sy = 0, sz = 0;
          for (const p of builderPts) { sx += p.x; sy += (p.y || 0); sz += p.z; }
          builderCam.look.set(sx / builderPts.length, sy / builderPts.length, sz / builderPts.length);
          if (recenter) builderCam.dist = 520;
        }
      }

      function drawBuilderCanvas() {
        if (!builderCanvas) return;
        const ctx = builderCanvas.getContext('2d');
        const W = builderCanvas.width, H = builderCanvas.height;
        const toPx = (wx, wz) => [W * 0.5 + (wx / BUILDER_RANGE) * (W * 0.46), H * 0.5 + (wz / BUILDER_RANGE) * (H * 0.46)];
        ctx.clearRect(0, 0, W, H);
        ctx.fillStyle = '#020617';
        ctx.fillRect(0, 0, W, H);

        // 100m grid
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
        ctx.lineWidth = 1;
        for (let m = -500; m <= 500; m += 100) {
          const [gx, gy] = toPx(m, m);
          ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke();
        }

        let lenMeters = 0;
        if (builderPts.length >= 2) {
          const vecs = builderPts.map(p => new THREE.Vector3(p.x, 0, p.z));
          const curve = new THREE.CatmullRomCurve3(vecs, builderClosed && builderPts.length >= 3, 'centripetal', 0.5);
          lenMeters = curve.getLength();
          const samples = curve.getPoints(Math.max(60, builderPts.length * 16));
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.strokeStyle = '#334155';
          ctx.lineWidth = Math.max(6, builderWidth * 0.65);
          ctx.beginPath();
          samples.forEach((pt, idx) => {
            const [px, py] = toPx(pt.x, pt.z);
            idx === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
          });
          ctx.stroke();

          ctx.strokeStyle = '#10b981';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          samples.forEach((pt, idx) => {
            const [px, py] = toPx(pt.x, pt.z);
            idx === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
          });
          ctx.stroke();
        }

        // Control points
        builderPts.forEach((p, idx) => {
          const [px, py] = toPx(p.x, p.z);
          const isSel = idx === builderSelectedIdx;
          const isStart = idx === 0;
          ctx.fillStyle = isStart ? '#f97316' : (isSel ? '#38bdf8' : '#e2e8f0');
          ctx.beginPath();
          ctx.arc(px, py, isSel ? 7.5 : 5.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.fillStyle = '#94a3b8';
          ctx.font = 'bold 10px monospace';
          ctx.fillText(isStart ? 'S' : `${idx + 1}`, px + 8, py - 5);
        });
        builderStatsEl.textContent = `ポイント: ${builderPts.length} | 全長: ${(lenMeters / 1000).toFixed(2)} km | ${builderClosed ? '周回' : '一本道'}`;
      }

      let builderDragIdx = -1;
      const canvasToWorld = (e) => {
        const r = builderCanvas.getBoundingClientRect();
        const nx = ((e.clientX - r.left) / r.width - 0.5) / 0.46;
        const nz = ((e.clientY - r.top) / r.height - 0.5) / 0.46;
        return { x: Math.round(THREE.MathUtils.clamp(nx * BUILDER_RANGE, -480, 480)), z: Math.round(THREE.MathUtils.clamp(nz * BUILDER_RANGE, -480, 480)) };
      };
      builderCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
      builderCanvas.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        const w = canvasToWorld(e);
        let hit = -1, bestD = 26;
        builderPts.forEach((p, i) => {
          const d = Math.hypot(p.x - w.x, p.z - w.z);
          if (d < bestD) { bestD = d; hit = i; }
        });
        if (e.button === 2) {
          if (hit >= 0 && builderPts.length > 3) {
            builderPts.splice(hit, 1);
            builderSelectedIdx = Math.max(0, hit - 1);
            saveBuilderToStorage();
            syncBuilderInputs();
          }
          return;
        }
        if (hit >= 0) {
          builderSelectedIdx = hit;
          builderDragIdx = hit;
          try { builderCanvas.setPointerCapture(e.pointerId); } catch (_) {}
        } else {
          const prev = builderPts[builderPts.length - 1] || { y: 0, bank: 0 };
          builderPts.push({ x: w.x, z: w.z, y: prev.y, bank: 0 });
          builderSelectedIdx = builderPts.length - 1;
          builderDragIdx = builderSelectedIdx;
          saveBuilderToStorage();
        }
        syncBuilderInputs();
      });
      builderCanvas.addEventListener('pointermove', (e) => {
        if (builderDragIdx < 0) return;
        const w = canvasToWorld(e);
        builderPts[builderDragIdx].x = w.x;
        builderPts[builderDragIdx].z = w.z;
        drawBuilderCanvas();
        if (builderActive && builderPts.length >= 3) refreshBuilder3D(false);
      });
      const endBuilderDrag = () => {
        if (builderDragIdx >= 0) { builderDragIdx = -1; saveBuilderToStorage(); }
      };
      builderCanvas.addEventListener('pointerup', endBuilderDrag);
      builderCanvas.addEventListener('pointercancel', endBuilderDrag);

      chkBuilderClosed.addEventListener('change', () => { builderClosed = chkBuilderClosed.checked; saveBuilderToStorage(); syncBuilderInputs(); });
      rngBuilderWidth.addEventListener('input', () => { builderWidth = parseFloat(rngBuilderWidth.value); saveBuilderToStorage(); syncBuilderInputs(); });
      rngBuilderElev.addEventListener('input', () => {
        if (builderPts[builderSelectedIdx]) builderPts[builderSelectedIdx].y = parseFloat(rngBuilderElev.value);
        saveBuilderToStorage(); syncBuilderInputs();
      });
      rngBuilderBank.addEventListener('input', () => {
        if (builderPts[builderSelectedIdx]) builderPts[builderSelectedIdx].bank = parseFloat(rngBuilderBank.value);
        saveBuilderToStorage(); syncBuilderInputs();
      });
      document.getElementById('btn-builder-undo').addEventListener('click', () => {
        if (builderPts.length > 0) builderPts.pop();
        saveBuilderToStorage(); syncBuilderInputs();
      });
      document.getElementById('btn-builder-del').addEventListener('click', () => {
        if (builderPts.length > 1) builderPts.splice(builderSelectedIdx, 1);
        saveBuilderToStorage(); syncBuilderInputs();
      });
      document.getElementById('btn-builder-clear').addEventListener('click', () => {
        builderPts = []; builderSelectedIdx = 0; saveBuilderToStorage(); syncBuilderInputs();
      });
      const loadPreset = (key) => {
        const pr = CUSTOM_PRESETS[key];
        builderPts = JSON.parse(JSON.stringify(pr.pts));
        builderClosed = pr.closed; builderWidth = pr.width; builderSelectedIdx = 0;
        saveBuilderToStorage(); syncBuilderInputs();
      };
      document.getElementById('btn-preset-oval').addEventListener('click', () => loadPreset('oval'));
      document.getElementById('btn-preset-tech').addEventListener('click', () => loadPreset('tech'));
      document.getElementById('btn-preset-touge').addEventListener('click', () => loadPreset('touge'));
      document.getElementById('btn-builder-export').addEventListener('click', () => {
        const json = JSON.stringify({ pts: builderPts, closed: builderClosed, width: builderWidth });
        if (navigator.clipboard) navigator.clipboard.writeText(json).catch(() => {});
        prompt('コースJSON（コピーして保存できます）:', json);
      });
      document.getElementById('btn-builder-import').addEventListener('click', () => {
        const txt = prompt('コースJSONを貼り付けてください:');
        if (!txt) return;
        try {
          const parsed = JSON.parse(txt);
          if (!parsed || !Array.isArray(parsed.pts) || parsed.pts.length < 3) {
            alert('無効なコースデータです（3点以上のpts配列が必要）');
            return;
          }
          const cleanPts = parsed.pts.map(p => ({
            x: Number(p && p.x),
            y: Number((p && p.y !== undefined) ? p.y : 0),
            z: Number(p && p.z),
            bank: Number((p && p.bank !== undefined) ? p.bank : 0)
          }));
          if (!cleanPts.every(p => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z) && Number.isFinite(p.bank))) {
            alert('座標データに数値以外の値が含まれています');
            return;
          }
          let estLen = 0;
          for (let i = 1; i < cleanPts.length; i++) {
            estLen += Math.hypot(cleanPts[i].x - cleanPts[i - 1].x, cleanPts[i].z - cleanPts[i - 1].z);
          }
          if (parsed.closed && cleanPts.length > 2) {
            estLen += Math.hypot(cleanPts[0].x - cleanPts[cleanPts.length - 1].x, cleanPts[0].z - cleanPts[cleanPts.length - 1].z);
          }
          if (!(estLen >= 60)) {
            alert('コース全長が短すぎるため読み込めませんでした（60m以上必要）');
            return;
          }
          const cleanW = Number(parsed.width);
          builderPts = cleanPts;
          builderClosed = !!parsed.closed;
          builderWidth = (Number.isFinite(cleanW) && cleanW >= 5 && cleanW <= 30) ? cleanW : 11.0;
          saveBuilderToStorage(); syncBuilderInputs();
        } catch (_) { alert('JSONの形式が正しくありません'); }
      });

      const btnBuilderCamView = document.getElementById('btn-builder-cam-view');
      if (btnBuilderCamView) {
        btnBuilderCamView.addEventListener('click', () => {
          builderCamFocus = builderCamFocus === 'overview' ? 'point' : 'overview';
          btnBuilderCamView.textContent = builderCamFocus === 'overview' ? '視点: 全体俯瞰' : '視点: ポイント注目';
          refreshBuilder3D(true);
        });
      }
      const btnMegaHill = document.getElementById('btn-preset-megahill');
      if (btnMegaHill) btnMegaHill.addEventListener('click', () => loadPreset('megahill'));

      function openCourseBuilder() {
        if (!builderActive) inputState.builderStartedAt = performance.now();
        builderActive = true;
        docksWorldGroup.visible = false;
        circuitWorldGroup.visible = false;
        tougeWorldGroup.visible = false;
        if (typeof corkscrewWorldGroup !== 'undefined') corkscrewWorldGroup.visible = false;
        if (typeof wipCircuitWorldGroup !== 'undefined') wipCircuitWorldGroup.visible = false;
        if (typeof baylineWorldGroup !== 'undefined') baylineWorldGroup.visible = false;
        if (typeof shutoWorldGroup !== 'undefined') shutoWorldGroup.visible = false;
        nringWorldGroup.visible = false;
        customWorldGroup.visible = true;
        scene.fog.density = 0.00036;
        builderModal.classList.remove('hidden');
        syncBuilderInputs();
        refreshBuilder3D(true);
      }
      document.getElementById('btn-open-builder')?.addEventListener('click', openCourseBuilder);
      document.getElementById('btn-custom-edit-hud').addEventListener('click', openCourseBuilder);
      document.getElementById('btn-builder-close').addEventListener('click', () => {
        if (builderActive && builderStartedAt > 0) {
          shiftLapTimersBy(performance.now() - builderStartedAt);
          inputState.builderStartedAt = 0;
        }
        builderActive = false;
        builderModal.classList.add('hidden');
        if (activeWorld !== 'custom') {
          syncWorldVisibilityAndPanels(activeWorld);
        }
      });
      document.getElementById('btn-builder-drive').addEventListener('click', () => {
        if (builderPts.length < 3) { alert('最低3つのポイントを配置してください'); return; }
        if (builderActive && builderStartedAt > 0) {
          shiftLapTimersBy(performance.now() - builderStartedAt);
          inputState.builderStartedAt = 0;
        }
        builderActive = false;
        builderModal.classList.add('hidden');
        warpToCustom();
      });

      let dragTreeTimers = [];
      function clearDragTreeTimers() {
        while (dragTreeTimers.length) clearTimeout(dragTreeTimers.pop());
        if (typeof state !== 'undefined') state.dragHold = false;
      }
      document.getElementById('btn-drag-tree').addEventListener('click', () => {
        clearDragTreeTimers();
        warpToDragStart();
        state.dragRunning = false;
        state.dragHold = true;
        const lightEl = document.getElementById('drag-light');
        if (lightEl) {
          lightEl.textContent = '● 3';
          lightEl.className = 'mono text-[11px] font-black text-amber-400';
        }
        dragTreeTimers.push(setTimeout(() => { if (lightEl) lightEl.textContent = '●● 2'; }, 600));
        dragTreeTimers.push(setTimeout(() => { if (lightEl) lightEl.textContent = '●●● 1'; }, 1200));
        dragTreeTimers.push(setTimeout(() => {
          if (lightEl) {
            lightEl.textContent = 'GREEN GO!';
            lightEl.className = 'mono text-[11px] font-black text-emerald-400';
          }
          state.dragHold = false;
          state.dragRunning = true;
          state.dragStartTime = performance.now();
        }, 1800));
      });

      function resetCar() {
        hudState.spatialWarpPending = true;
        if (typeof mpState !== 'undefined' && mpState.active) {
          mpState.spawnGhostUntil = performance.now() + 2600;
          mpState.pendingWarpFlag = true;
          mpState.pendingHostWarpFlag = true;
        }
        if (activeWorld === 'circuit') { warpToDriftCircuit(); return; }
        if (activeWorld === 'r10') { return warpToR10(road.spawn); }
        if (activeWorld === 'touge') { warpToTouge(); return; }
        if (activeWorld === 'corkscrew') { warpToCorkscrew(); return; }
        if (activeWorld === 'wip_circuit') { warpToWipCircuit(); return; }
        if (activeWorld === 'bayline') { warpToBayline(); return; }
        if (activeWorld === 'shuto') { warpToShuto(); return; }
        if (activeWorld === 'nring') { warpToNring(); return; }
        if (activeWorld === 'custom') { warpToCustom(); return; }
        clearDragTreeTimers();
        if (activeWorld === 'test100' && typeof startRaceTest100 === 'function') { startRaceTest100(); return; }
        if (activeWorld === 'gridmap') { warpToGridmap(); return; }
        resetDynamicState();
        state.x = 0; state.y = 0; state.z = 12;
        state.vx = 0; state.vz = 0;
        state.yaw = 0; state.yawRate = 0;
        state.steerAngle = 0;
        state.wheelOmega = [0, 0, 0, 0];
        state.wheelLatForce = [0, 0, 0, 0]; state.wheelLonForce = [0, 0, 0, 0];
        state.axLocal = 0; state.azLocal = 0;
        state.pitch = 0; state.pitchVel = 0;
        state.roll = 0; state.rollVel = 0;
        state.heave = 0; state.heaveVel = 0; state.heaveFzDelta = 0; state.prevRoadY = state.y; state.prevRoadVy = 0; state.prevRoadYValid = false; state.smoothRoadVyInit = false;
        state.airborne = false; state.vy = 0; state.physY = state.y; state.contactScale = 1.0;
        state.wheelSurfaceMu = [1, 1, 1, 1]; state.wheelGroundOffset = [0, 0, 0, 0]; state.wheelOnKerb = [false, false, false, false]; state.wheelOnGrass = [false, false, false, false];
        state.trackBank = 0; state.roadPitch = 0; state.roadRoll = 0; state.groundOffPitch = 0; state.groundOffRoll = 0; state.ebrakePressure = 0; state.clutchBlend = 1; state.frontAlignTorque = 0;
        state.rpm = CAR_PARAMS.idleRpm; state.turboRpm = CAR_PARAMS.maxTurboRpm > 0 ? 12000 : 0; state.manifoldPressureKpa = 38; state.exhaustTempC = 320; state.bovVentFlow = 0; state.boost = -0.62; state.clutchState = 'LOCKED'; state.isReverseGear = false; state.absActive = [false, false, false, false]; state.tcsFactor = 1.0;
        state.revCutTimer = 0; state.revLimiterActive = false; state.pedalPos = 0; state.manifoldThrottle = 0; state.shiftTimer = 0; state.shiftDir = 0; state.downshiftTargetRpm = 0; state.atCooldown = 0; state.displaySpeedKmh = 0; state.dragLoopKm = 0; state.dragRunning = false; state.gear = 1;
        state.wheelSpin = [0, 0, 0, 0]; state.wheelSteer = [0, 0, 0, 0];
        state.currentCombo = 0; state.comboMult = 1.0; state.driftTimer = 0;
      }
      document.getElementById('btn-reset').addEventListener('click', resetCar);

      // Wheel positions in car local coords: (+X = left, +Z = forward)
      const WHEEL_OFFSETS = [
        { x:  CAR_PARAMS.trackWidth / 2, z:  CAR_PARAMS.lf, isFront: true,  isLeft: true },  // FL
        { x: -CAR_PARAMS.trackWidth / 2, z:  CAR_PARAMS.lf, isFront: true,  isLeft: false }, // FR
        { x:  CAR_PARAMS.trackWidth / 2, z: -CAR_PARAMS.lr, isFront: false, isLeft: true },  // RL
        { x: -CAR_PARAMS.trackWidth / 2, z: -CAR_PARAMS.lr, isFront: false, isLeft: false }  // RR
      ];

      const camPos = new THREE.Vector3(0, 4, 4);
      const camLook = new THREE.Vector3(0, 1, 12);
      const _camDesiredPos = new THREE.Vector3();
      const _camDesiredLook = new THREE.Vector3();
      const _droneRawPos = new THREE.Vector3();
      const _droneDesLook = new THREE.Vector3();
      const _droneFwd = new THREE.Vector3();
      const _droneRight = new THREE.Vector3();
      const _worldUpVec = new THREE.Vector3(0, 1, 0);

      const selectTireEl = document.getElementById('select-tire');
      const selectDriveEl = document.getElementById('select-drive');
      const liveSettings = {
        tireCompound: selectTireEl ? selectTireEl.value : 'drift',
        drivetrain: selectDriveEl ? selectDriveEl.value : 'awd',
        setup: liveSetup
      };
      let userManualTire = false;
      if (selectTireEl) selectTireEl.addEventListener('change', () => { userManualTire = true; liveSettings.tireCompound = selectTireEl.value; });
      if (selectDriveEl) selectDriveEl.addEventListener('change', () => { liveSettings.drivetrain = selectDriveEl.value; });
      let setupCacheVersion = 1;
      if (selectCarEl) selectCarEl.addEventListener('change', () => {
        const v = selectCarEl.value;
        cc0Group.visible = (v === 'cc0' && cc0Loaded);
        jdmGroup.visible = (v === 'jdm') || (v === 'cc0' && !cc0Loaded);
        r33Group.visible = (v === 'r33');
        keiGroup.visible = (v === 'kei');
        hatchGroup.visible = (v === 'hatch');
        coupeGroup.visible = (v === 'coupe');
        crownGroup.visible = (v === 'crown');
        mitsuIGroup.visible = (v === 'mitsu_i' || v === 'mitsu_i_cup');
        mitsuICupAeroGroup.visible = (v === 'mitsu_i_cup');
        wagonrGroup.visible = (v === 'wagonr_custom');

        if (typeof syncCarRigOffsets === 'function') syncCarRigOffsets(v);
        const spec = CAR_ENGINE_SPECS[v] || CAR_ENGINE_SPECS.jdm;
        Object.assign(CAR_PARAMS, spec, { gearRatios: spec.gearRatios.slice() });
        CAR_PARAMS.gearMaxSpeeds = computeTheoreticalGearMaxSpeeds(CAR_PARAMS);

        if (selectDriveEl) {
          if (v === 'r33' || v === 'wagonr_custom') selectDriveEl.value = 'awd';
          else if (v === 'hatch') selectDriveEl.value = 'fwd';
          else if (v === 'jdm' || v === 'cc0' || v === 'kei' || v === 'coupe' || v === 'crown' || v === 'mitsu_i' || v === 'mitsu_i_cup') selectDriveEl.value = 'rwd';
          liveSettings.drivetrain = selectDriveEl.value;
        }

        if (modelStatusEl) {
          modelStatusEl.textContent = (v === 'cc0' && cc0Loaded) ? 'Sports Concept読込完了 (CC BY 4.0)' : spec.statusText;
        }
        WHEEL_OFFSETS[0].x =  CAR_PARAMS.trackWidth / 2; WHEEL_OFFSETS[0].z =  CAR_PARAMS.lf;
        WHEEL_OFFSETS[1].x = -CAR_PARAMS.trackWidth / 2; WHEEL_OFFSETS[1].z =  CAR_PARAMS.lf;
        WHEEL_OFFSETS[2].x =  CAR_PARAMS.trackWidth / 2; WHEEL_OFFSETS[2].z = -CAR_PARAMS.lr;
        WHEEL_OFFSETS[3].x = -CAR_PARAMS.trackWidth / 2; WHEEL_OFFSETS[3].z = -CAR_PARAMS.lr;

        resetLiveSetupForCar(true);
        setupCacheVersion++;
        if (typeof activeWorld !== 'undefined' && (typeof menuActive === 'undefined' || !menuActive)) syncWorldVisibilityAndPanels(activeWorld);
        const drwEl = document.getElementById('tuning-drawer');
        if (drwEl && !drwEl.classList.contains('hidden')) renderTuningDrawer();
      });
      if (selectCarEl) selectCarEl.dispatchEvent(new Event('change'));

      const _pRawFz = new Float64Array(4);
      const _pFz = new Float64Array(4);
      const _pDriveW = new Float64Array(4);
      const _pWWFree = new Float64Array(4);
      const _pIWheel = new Float64Array(4);
      const _pWheelSpins = new Float64Array(4);
      const _pLsdBiasTorque = new Float64Array(4);
      const _pCollideCircles = [{ off: 0, r: 0 }, { off: 0, r: 0 }, { off: 0, r: 0 }];
      const _pSatAxesX = new Float64Array(4);
      const _pSatAxesZ = new Float64Array(4);

export { customWorldGroup, customNodes, customClosestIdx, customClosed, customStartTime, customLastIdx, customBestSec, builderActive, builderCam, hideCustom, openCourseBuilder, clearDragTreeTimers, resetCar, WHEEL_OFFSETS, camPos, camLook, _droneRawPos, _droneDesLook, _droneFwd, _droneRight, _worldUpVec, selectTireEl, liveSettings, userManualTire, setupCacheVersion, _pRawFz, _pFz, _pDriveW, _pWWFree, _pIWheel, _pWheelSpins, _pLsdBiasTorque, _pCollideCircles, _pSatAxesX, _pSatAxesZ };
