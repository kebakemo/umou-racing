import "../ai/race.js";
import { UmouSettings, formatBestLapText } from "../config.js";
import { CAR_PARAMS } from "../physics/tire.js";
import { scene, activeWorld, rendererState } from "../graphics/renderer.js";
import { nringNodes, nringAiIdealOffset, nringAiMaxSpeed, nringAiCount, nringAiCars, nringBuilt, nringClosestIdx, NRING_SPACING, nringCross, shutoRacingLineMesh, initShutoRacingLine, nringState } from "../tracks/nring.js";
import { carRoot } from "../vehicles/factory.js";
import { selectCarEl } from "../vehicles/cad.js";
import { applyTouchVisibility } from "../core/input.js";
import { raceFinishEntries, rfCarLabel, hideRaceFinishOverlay, showRaceFinishOverlay, updateRaceFinishLiveEntries, policeState } from "../ai/police.js";
import { state, resetDynamicState } from "../core/state.js";
import { shutoWorldGroup, shutoRoadObj, shutoQueryHint, shutoState } from "../tracks/shuto.js";
import { warpToShuto } from "../tracks/spawn.js";
import { warpToNring } from "../tracks/manager.js";
import { selectTireEl, liveSettings } from "../tracks/custom.js";
import { liveWorldRef } from "../physics/player.js";
import { telemetry } from "../graphics/vehicle.js";
import { nringRaceClass, initNringAiCars, syncAiPhysFromCourse, spawnNringAiBattle, navigationState } from "../ui/navigation.js";
import { spatialWarpPending, hudState } from "../ui/hud.js";
import { menuActive, openMainMenu, menuState } from "../ui/menu.js";

var activeRaceCourse = 'nring'; // 'nring' | 'shuto_loop' | 'shuto_wangan' | 'shuto_short' | 'shuto_full'
      var shutoRaceNodes = [];
      var shutoRaceMaxSpeed = null;
      var shutoRaceIdealOffset = null;
      var shutoRaceClosestIdx = 0;
      var shutoRaceBlockers = [];
      var shutoRaceBarriersGroup = null;

      const SHUTO_RACE_ROUTES = {
        shuto_loop: {
          id: 'shuto_loop',
          name: 'UMOU EXPRESSWAY - CITY LOOP',
          jp: '首都高：都心環状ルーレット',
          spec: '12.0 km • 周回',
          closed: true,
          startIdx: 1250,
          introSec: 6.0
        },
        shuto_wangan: {
          id: 'shuto_wangan',
          name: 'UMOU EXPRESSWAY - WANGAN SPRINT',
          jp: '首都高：湾岸最高速スプリント',
          spec: '9.5 km • 一本道',
          closed: false,
          startIdx: 65,
          finishMargin: 35,
          introSec: 6.0
        },
        shuto_short: {
          id: 'shuto_short',
          name: 'UMOU EXPRESSWAY - BRIDGE & TUNNEL',
          jp: '首都高：ベイブリッジ〜晴海ショート',
          spec: '4.9 km • 一本道',
          closed: false,
          startIdx: 65,
          finishMargin: 35,
          introSec: 5.5
        },
        shuto_full: {
          id: 'shuto_full',
          name: 'UMOU EXPRESSWAY - FULL LINE',
          jp: '首都高：ウモウ高速フルライン',
          spec: '18.3 km • 全線周回',
          closed: true,
          startIdx: 800,
          introSec: 6.5
        }
      };

      function getActiveRaceNodes() {
        return (activeRaceCourse !== 'nring' && shutoRaceNodes.length > 0) ? shutoRaceNodes : nringNodes;
      }
      function getActiveRaceMaxSpeed() {
        return (activeRaceCourse !== 'nring' && shutoRaceMaxSpeed) ? shutoRaceMaxSpeed : nringAiMaxSpeed;
      }
      function getActiveRaceIdealOffset() {
        return (activeRaceCourse !== 'nring') ? shutoRaceIdealOffset : nringAiIdealOffset;
      }
      function getActiveRaceClosestIdx() {
        return (activeRaceCourse !== 'nring') ? shutoRaceClosestIdx : nringClosestIdx;
      }
      function isActiveRaceClosed() {
        if (activeRaceCourse === 'nring') return true;
        const r = SHUTO_RACE_ROUTES[activeRaceCourse];
        return r ? !!r.closed : true;
      }
      function getActiveRaceFinTarget(N, rClosed) {
        if (rClosed) return raceTotalLaps * N;
        const r = (activeRaceCourse !== 'nring' && typeof SHUTO_RACE_ROUTES !== 'undefined') ? SHUTO_RACE_ROUTES[activeRaceCourse] : null;
        const startIdx = r ? (r.startIdx || 0) : 0;
        const margin = r ? (r.finishMargin || 35) : 35;
        return Math.max(100, (N - 1 - margin) - startIdx);
      }

      function clearShutoRaceVisuals() {
        if (shutoRaceBarriersGroup && shutoRaceBarriersGroup.parent) {
          shutoRaceBarriersGroup.parent.remove(shutoRaceBarriersGroup);
        }
        shutoRaceBarriersGroup = null;
        shutoRaceBlockers = [];
        if (typeof liveWorldRef !== 'undefined' && liveWorldRef) liveWorldRef.shutoRaceBlockers = null;
        if (shutoRacingLineMesh) {
          if (shutoRacingLineMesh.parent) shutoRacingLineMesh.parent.remove(shutoRacingLineMesh);
          shutoRacingLineMesh.geometry.dispose();
          shutoRacingLineMesh.material.dispose();
          nringState.shutoRacingLineMesh = null;
        }
        if (shutoWorldGroup && shutoWorldGroup.userData && shutoWorldGroup.userData.trafficPool) {
          const pool = shutoWorldGroup.userData.trafficPool;
          for (let ti = 0; ti < pool.length; ti++) {
            for (let ci = 0; ci < pool[ti].length; ci++) {
              // restore visibility; updateShutoTraffic will manage them
              pool[ti][ci].mesh.visible = true;
            }
          }
        }
      }

      function makeRaceBarrierTexture(text, isFinish) {
        const cv = document.createElement('canvas');
        cv.width = 512; cv.height = 128;
        const ctx = cv.getContext('2d');
        if (isFinish) {
          const sz = 32;
          for (let y = 0; y < 128; y += sz) {
            for (let x = 0; x < 512; x += sz) {
              ctx.fillStyle = ((x / sz + y / sz) % 2 === 0) ? '#f8fafc' : '#0f172a';
              ctx.fillRect(x, y, sz, sz);
            }
          }
          ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
          ctx.fillRect(110, 26, 292, 76);
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 4;
          ctx.strokeRect(110, 26, 292, 76);
          ctx.fillStyle = '#fbbf24';
          ctx.font = '900 42px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('FINISH', 256, 66);
        } else {
          ctx.fillStyle = '#dc2626';
          ctx.fillRect(0, 0, 512, 128);
          ctx.fillStyle = '#f8fafc';
          for (let x = -128; x < 640; x += 64) {
            ctx.beginPath();
            ctx.moveTo(x, 0); ctx.lineTo(x + 32, 0);
            ctx.lineTo(x - 32, 128); ctx.lineTo(x - 64, 128);
            ctx.closePath(); ctx.fill();
          }
          ctx.fillStyle = 'rgba(10, 12, 16, 0.88)';
          ctx.fillRect(76, 22, 360, 84);
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 5;
          ctx.strokeRect(76, 22, 360, 84);
          ctx.fillStyle = '#ffffff';
          ctx.font = '900 34px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(text || 'CLOSED // 進入禁止', 256, 66);
        }
        const tex = new THREE.CanvasTexture(cv);
        tex.anisotropy = 4;
        return tex;
      }

      function buildShutoRaceRoute(routeId) {
        clearShutoRaceVisuals();
        if (!shutoRoadObj || !shutoRoadObj.nodes) return false;
        const mNd = shutoRoadObj.nodes.main || [];
        const wNd = shutoRoadObj.nodes.wangan || [];
        const pNd = shutoRoadObj.nodes.pa || [];
        if (mNd.length < 5500) return false;

        const spec = SHUTO_RACE_ROUTES[routeId] || SHUTO_RACE_ROUTES.shuto_loop;
        const raw = [];
        const pushSlice = (arr, i0, i1) => {
          for (let i = i0; i <= i1; i++) {
            const s = arr[i];
            if (s) raw.push(s);
          }
        };

        const blockers = [];
        const addBlocker = (nd, label) => {
          if (!nd) return;
          blockers.push({
            x: nd.x, y: nd.y, z: nd.z,
            tx: nd.tx, tz: nd.tz, nx: nd.nx, nz: nd.nz,
            halfW: (nd.w || 10) * 0.5,
            bank: Math.atan(nd.e || 0),
            label
          });
        };

        if (routeId === 'shuto_loop') {
          pushSlice(mNd, 0, mNd.length - 1);
          if (wNd.length > 120) { addBlocker(wNd[95], 'WANGAN CLOSED'); addBlocker(wNd[wNd.length - 95], 'CLOSED'); }
          if (pNd.length > 80) { addBlocker(pNd[65], 'PA CLOSED'); addBlocker(pNd[pNd.length - 65], 'CLOSED'); }
        } else if (routeId === 'shuto_wangan') {
          pushSlice(mNd, 4820, 5375);
          pushSlice(wNd, 55, 4035);
          pushSlice(mNd, 232, 435);
          addBlocker(mNd[5415], 'MAIN CLOSED');
          addBlocker(mNd[190], 'CLOSED');
        } else if (routeId === 'shuto_short') {
          pushSlice(mNd, 1630, 4075);
          addBlocker(mNd[1620], 'CLOSED');
        } else if (routeId === 'shuto_full') {
          pushSlice(mNd, 350, 5375);
          pushSlice(wNd, 55, 4035);
          pushSlice(mNd, 232, 349);
          addBlocker(mNd[5415], 'MAIN CLOSED');
          addBlocker(mNd[190], 'CLOSED');
          if (pNd.length > 80) { addBlocker(pNd[65], 'PA CLOSED'); addBlocker(pNd[pNd.length - 65], 'CLOSED'); }
        }

        const N = raw.length;
        shutoRaceNodes = new Array(N);
        for (let i = 0; i < N; i++) {
          const iP = spec.closed ? ((i - 3 + N) % N) : Math.max(0, i - 3);
          const iN = spec.closed ? ((i + 3) % N) : Math.min(N - 1, i + 3);
          const pA = raw[iP], pB = raw[iN], pC = raw[i];
          const dx = pB.x - pA.x, dz = pB.z - pA.z;
          const len = Math.hypot(dx, dz) || 1;
          const tx = dx / len, tz = dz / len;
          const nx = -tz, nz = tx;
          shutoRaceNodes[i] = {
            x: pC.x, y: pC.y, z: pC.z,
            tx, tz, nx, nz,
            w: pC.w || 11.0,
            e: pC.e || 0,
            crown: 0,
            bowl: 0,
            dist: i * 2.0,
            bank: Math.atan(pC.e || 0),
            wallL: pC.wallL,
            wallR: pC.wallR,
            kerb: 0,
            kap: 0
          };
        }
        // Compute node curvature + Out-In-Out minimum-curvature racing line (shutoRaceIdealOffset)
        for (let i = 0; i < N; i++) {
          const iP = spec.closed ? ((i - 6 + N) % N) : Math.max(0, i - 6);
          const iN = spec.closed ? ((i + 6) % N) : Math.min(N - 1, i + 6);
          const a = shutoRaceNodes[iP], b = shutoRaceNodes[iN];
          const dPsi = Math.atan2(a.tx * b.tz - a.tz * b.tx, a.tx * b.tx + a.tz * b.tz);
          const dsSpan = Math.max(2.0, Math.hypot(b.x - a.x, b.z - a.z));
          shutoRaceNodes[i].kap = dPsi / dsSpan;
        }
        shutoRaceIdealOffset = new Float32Array(N);
        shutoRaceMaxSpeed = new Float32Array(N);
        const safeHalfArr = new Float32Array(N);
        const cornerGainArr = new Float32Array(N);
        const wrapB = (k) => spec.closed ? (((k % N) + N) % N) : Math.max(0, Math.min(N - 1, k));
        for (let j = 0; j < N; j++) {
          safeHalfArr[j] = Math.max(0.8, Math.min(2.15, shutoRaceNodes[j].w * 0.5 - 2.55));
          let maxK = 0;
          for (let d = -16; d <= 16; d += 4) {
            const ak = Math.abs(shutoRaceNodes[wrapB(j + d)].kap || 0);
            if (ak > maxK) maxK = ak;
          }
          // Only swing toward apex in real corners; keep straights & gentle sweepers calm
          cornerGainArr[j] = THREE.MathUtils.clamp((maxK - 0.0022) / 0.0055, 0.0, 1.0);
        }
        const bandSteps = [10, 5, 2, 1];
        const bandIters = [24, 24, 20, 16];
        for (let sIdx = 0; sIdx < bandSteps.length; sIdx++) {
          const step = bandSteps[sIdx];
          const step2 = step * 2;
          const iters = bandIters[sIdx];
          for (let it = 0; it < iters; it++) {
            for (let j = 0; j < N; j++) {
              if (!spec.closed && (j < 4 || j >= N - 4)) continue;
              const nd = shutoRaceNodes[j];
              const jP1 = wrapB(j - step), jN1 = wrapB(j + step);
              const jP2 = wrapB(j - step2), jN2 = wrapB(j + step2);
              const ndP1 = shutoRaceNodes[jP1], ndN1 = shutoRaceNodes[jN1];
              const ndP2 = shutoRaceNodes[jP2], ndN2 = shutoRaceNodes[jN2];
              const sP1 = shutoRaceIdealOffset[jP1], sN1 = shutoRaceIdealOffset[jN1];
              const sP2 = shutoRaceIdealOffset[jP2], sN2 = shutoRaceIdealOffset[jN2];
              const mx = (4.0 * ((ndP1.x + ndP1.nx * sP1) + (ndN1.x + ndN1.nx * sN1)) - ((ndP2.x + ndP2.nx * sP2) + (ndN2.x + ndN2.nx * sN2))) / 6.0;
              const mz = (4.0 * ((ndP1.z + ndP1.nz * sP1) + (ndN1.z + ndN1.nz * sN1)) - ((ndP2.z + ndP2.nz * sP2) + (ndN2.z + ndN2.nz * sN2))) / 6.0;
              const sTarget = ((mx - nd.x) * nd.nx + (mz - nd.z) * nd.nz) * cornerGainArr[j];
              const lim = safeHalfArr[j] * (0.25 + 0.75 * cornerGainArr[j]);
              shutoRaceIdealOffset[j] = Math.max(-lim, Math.min(lim, shutoRaceIdealOffset[j] + 0.34 * (sTarget - shutoRaceIdealOffset[j])));
            }
          }
        }
        const lineX = new Float32Array(N), lineZ = new Float32Array(N);
        for (let j = 0; j < N; j++) {
          const nd = shutoRaceNodes[j];
          lineX[j] = nd.x + nd.nx * shutoRaceIdealOffset[j];
          lineZ[j] = nd.z + nd.nz * shutoRaceIdealOffset[j];
        }
        const rawEffKap = new Float32Array(N);
        for (let j = 0; j < N; j++) {
          const jA = wrapB(j - 10), jB = wrapB(j + 10);
          const v1x = lineX[j] - lineX[jA], v1z = lineZ[j] - lineZ[jA];
          const v2x = lineX[jB] - lineX[j], v2z = lineZ[jB] - lineZ[j];
          const l1 = Math.hypot(v1x, v1z) || 1, l2 = Math.hypot(v2x, v2z) || 1;
          const cross = (v1x * v2z - v1z * v2x) / (l1 * l2);
          const dot = (v1x * v2x + v1z * v2z) / (l1 * l2);
          rawEffKap[j] = Math.abs(Math.atan2(cross, dot)) / (0.5 * (l1 + l2));
        }
        for (let j = 0; j < N; j++) {
          const nd = shutoRaceNodes[j];
          let kSum = 0;
          for (let d = -6; d <= 6; d += 3) kSum += rawEffKap[wrapB(j + d)];
          const smoothKap = kSum / 5;
          const absKap = Math.max(0.00045, smoothKap);
          const bankBonus = 1.0 + Math.min(0.22, Math.abs(nd.e || 0) * 1.45);
          const muAi = 1.22;
          const vCorner = Math.sqrt((muAi * 9.81 * bankBonus) / absKap);
          shutoRaceMaxSpeed[j] = THREE.MathUtils.clamp(vCorner, 18.0, 90.0);
        }
        // Backwards braking (9.0 m/s^2) & forwards acceleration (8.0 m/s^2) lookahead passes
        for (let pass = 0; pass < 3; pass++) {
          for (let i = N - 1; i >= 0; i--) {
            if (!spec.closed && i === N - 1) continue;
            const nxt = wrapB(i + 1);
            const vNext = shutoRaceMaxSpeed[nxt];
            const ds = Math.max(0.5, Math.hypot(lineX[nxt] - lineX[i], lineZ[nxt] - lineZ[i]));
            const vAllow = Math.sqrt(vNext * vNext + 2 * 9.0 * ds);
            if (vAllow < shutoRaceMaxSpeed[i]) shutoRaceMaxSpeed[i] = vAllow;
          }
          for (let i = 0; i < N; i++) {
            if (!spec.closed && i === 0) continue;
            const prv = wrapB(i - 1);
            const vPrev = shutoRaceMaxSpeed[prv];
            const ds = Math.max(0.5, Math.hypot(lineX[i] - lineX[prv], lineZ[i] - lineZ[prv]));
            const vAccel = Math.sqrt(vPrev * vPrev + 2 * 8.0 * ds);
            if (vAccel < shutoRaceMaxSpeed[i]) shutoRaceMaxSpeed[i] = vAccel;
          }
        }

        // Build 3D visual barricades + finish arch
        shutoRaceBlockers = blockers;
        if (typeof liveWorldRef !== 'undefined' && liveWorldRef) liveWorldRef.shutoRaceBlockers = blockers;
        shutoRaceBarriersGroup = new THREE.Group();
        const baseMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.75, metalness: 0.25 });
        const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
        const postMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.4, metalness: 0.3 });

        for (let bi = 0; bi < blockers.length; bi++) {
          const b = blockers[bi];
          const grp = new THREE.Group();
          grp.position.set(b.x, b.y, b.z);
          grp.rotation.y = Math.atan2(b.tx, b.tz);
          const span = b.halfW * 2 + 0.6;
          const baseMesh = new THREE.Mesh(new THREE.BoxGeometry(span, 0.75, 0.9), baseMat);
          baseMesh.position.y = 0.38;
          grp.add(baseMesh);
          const signTex = makeRaceBarrierTexture(b.label, false);
          const boardMat = new THREE.MeshBasicMaterial({ map: signTex });
          const board = new THREE.Mesh(new THREE.BoxGeometry(span, 1.45, 0.28), boardMat);
          board.position.y = 1.48;
          grp.add(board);
          for (let k = -1; k <= 1; k++) {
            const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 2.35, 8), postMat);
            post.position.set(k * (b.halfW * 0.65), 1.18, 0);
            grp.add(post);
            const light = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), beaconMat);
            light.position.set(k * (b.halfW * 0.65), 2.48, 0);
            grp.add(light);
          }
          shutoRaceBarriersGroup.add(grp);
        }

        if (!spec.closed && N > 50) {
          const finIdx = N - (spec.finishMargin || 35);
          const fn = shutoRaceNodes[finIdx];
          const arch = new THREE.Group();
          arch.position.set(fn.x, fn.y, fn.z);
          arch.rotation.y = Math.atan2(fn.tx, fn.tz);
          const span = fn.w + 1.2;
          const pL = new THREE.Mesh(new THREE.BoxGeometry(0.6, 6.2, 0.6), postMat);
          pL.position.set(-span * 0.5, 3.1, 0);
          const pR = new THREE.Mesh(new THREE.BoxGeometry(0.6, 6.2, 0.6), postMat);
          pR.position.set(span * 0.5, 3.1, 0);
          const bannerMat = new THREE.MeshBasicMaterial({ map: makeRaceBarrierTexture('FINISH', true) });
          const banner = new THREE.Mesh(new THREE.BoxGeometry(span + 0.6, 1.5, 0.4), bannerMat);
          banner.position.set(0, 5.6, 0);
          arch.add(pL, pR, banner);
          shutoRaceBarriersGroup.add(arch);
        }

        // Side-wall openings are handled cleanly by ShutoRoad wing-walls and gore-nose blockers above.
        shutoRaceBarriersGroup.userData.gapSegCount = 0;

        scene.add(shutoRaceBarriersGroup);
        if (shutoWorldGroup && shutoWorldGroup.userData && shutoWorldGroup.userData.trafficPool) {
          const pool = shutoWorldGroup.userData.trafficPool;
          for (let ti = 0; ti < pool.length; ti++) {
            for (let ci = 0; ci < pool[ti].length; ci++) pool[ti][ci].mesh.visible = false;
          }
        }
        if (typeof initShutoRacingLine === 'function') initShutoRacingLine();
        return true;
      }

      function updateShutoRacePlayerClosest() {
        if (activeRaceCourse === 'nring' || shutoRaceNodes.length === 0) return;
        const N = shutoRaceNodes.length;
        const closed = isActiveRaceClosed();
        const base = Math.max(0, Math.min(N - 1, shutoRaceClosestIdx || 0));
        let bestIdx = base, bestD2 = Infinity;
        for (let off = -45; off <= 45; off++) {
          const idx = closed ? ((base + off + N) % N) : THREE.MathUtils.clamp(base + off, 0, N - 1);
          const nd = shutoRaceNodes[idx];
          const dx = state.x - nd.x, dz = state.z - nd.z, dy = state.y - nd.y;
          if (Math.abs(dy) > 4.5) continue;
          const d2 = dx * dx + dz * dz + dy * dy * 4.0;
          if (d2 < bestD2) { bestD2 = d2; bestIdx = idx; }
        }
        if (bestD2 > 1600) {
          for (let idx = 0; idx < N; idx += 4) {
            const nd = shutoRaceNodes[idx];
            const dx = state.x - nd.x, dz = state.z - nd.z, dy = state.y - nd.y;
            if (Math.abs(dy) > 4.5) continue;
            const d2 = dx * dx + dz * dz + dy * dy * 4.0;
            if (d2 < bestD2) { bestD2 = d2; bestIdx = idx; }
          }
        }
        shutoRaceClosestIdx = bestIdx;
      }

      function startShutoRace(routeId) {
        const spec = SHUTO_RACE_ROUTES[routeId] || SHUTO_RACE_ROUTES.shuto_loop;
        activeRaceCourse = spec.id;
        window.__userDisabledNringAi = false;
        warpToShuto('pa1');
        if (selectTireEl && selectTireEl.value === 'drift') {
          selectTireEl.value = 'street';
          liveSettings.tireCompound = 'street';
        }
        if (!buildShutoRaceRoute(spec.id)) return;
        if (!spec.closed) raceTotalLaps = 1;
        if (nringAiCount === 0) {
          nringState.nringAiCount = 3;
          const btnAi = document.getElementById('btn-nring-ai');
          if (btnAi) btnAi.textContent = 'AI: 3台';
        }
        if (nringRaceClass === 'street' && selectCarEl) {
          const streetAllowed = ['hatch', 'coupe', 'crown', 'mitsu_i', 'mitsu_i_cup', 'wagonr_custom', 'kei'];
          if (!streetAllowed.includes(selectCarEl.value)) {
            selectCarEl.value = 'hatch';
            selectCarEl.dispatchEvent(new Event('change'));
          }
        }
        initNringAiCars();
        const N = shutoRaceNodes.length;
        const playerGridIdx = Math.max(0, Math.min(N - 1, spec.startIdx));
        shutoRaceClosestIdx = playerGridIdx;
        const pNd = shutoRaceNodes[playerGridIdx];
        const pLat = -1.85;
        const rollSpeed = 24.5;
        state.x = pNd.x + pNd.nx * pLat;
        state.z = pNd.z + pNd.nz * pLat;
        state.y = pNd.y + Math.sin(pNd.bank || 0) * pLat;
        state.physY = state.y;
        state.vy = 0;
        state.prevRoadYValid = false;
        state.smoothRoadVyInit = false;
        state.contactScale = 1.0;
        state.heave = 0; state.heaveVel = 0; state.heaveFzDelta = 0;
        state.pitch = 0; state.pitchVel = 0;
        state.roll = 0; state.rollVel = 0;
        state.yaw = Math.atan2(pNd.tx, pNd.tz);
        state.vx = Math.sin(state.yaw) * rollSpeed;
        state.vz = Math.cos(state.yaw) * rollSpeed;
        shutoState.shutoQueryHint = null;
        if (shutoRoadObj && shutoRoadObj.group && shutoRoadObj.group.userData && typeof shutoRoadObj.group.userData.updateChunks === 'function') {
          shutoRoadObj.group.userData.updateChunks(state.x, state.z, true);
        }
        hudState.spatialWarpPending = true;
        resetDynamicState();
        state.yawRate = 0;
        state.steerAngle = 0;
        state.isReverseGear = false;
        state.ebrakePressure = 0;
        state.brakePedalPos = 0;
        state.pedalPos = 0;
        state.tcsFactor = 1.0;
        state.wheelLatForce = [0, 0, 0, 0];
        state.wheelLonForce = [0, 0, 0, 0];
        state.dFzBumpFilt = [0, 0, 0, 0];
        window.__aiPaceTracker = { cornerRatio: 1.02, straightRatio: 1.03 };
        state.gear = 3;
        state.rpm = 4600;
        if (state.wheelOmega) state.wheelOmega.fill(rollSpeed / CAR_PARAMS.wheelRadius);
        state.nurbStartTime = performance.now();
        playerPrevRaceIdx = playerGridIdx;
        playerRaceProg = spec.closed ? -20 : 0;

        nringAiCars.forEach((ai, i) => {
          ai.active = i < nringAiCount;
          ai.root.visible = ai.active;
          if (!ai.active) return;
          const slotOffsetM = 13 + i * 11.5;
          const j = spec.closed
            ? ((playerGridIdx + Math.round(slotOffsetM / 2.0)) % N)
            : Math.min(N - 60, playerGridIdx + Math.round(slotOffsetM / 2.0));
          const nd = shutoRaceNodes[j];
          ai.idxFloat = j;
          ai.raceProg = playerRaceProg + Math.round(slotOffsetM / 2.0);
          ai.gridOffset = (i % 2 === 0 ? 1.85 : -1.85);
          const _shutoLaneBiases = [-1.15, 1.15, -0.45, 0.55, 0.0];
          ai.shutoLaneBias = _shutoLaneBiases[i % _shutoLaneBiases.length];
          ai.offset = ai.gridOffset;
          ai.avoidOffset = 0;
          ai.laneIdx = 0; ai.bestLaneDev = undefined; ai.stuckTimer = 0; ai.unstuckPhase = 0; ai.unstuckTimer = 0; ai.unstuckCount = 0; ai.postCrashTimer = 0;
          ai.vLat = 0;
          ai.speed = rollSpeed;
          ai.yaw = Math.atan2(nd.tx, nd.tz);
          ai.pitch = 0;
          ai.roll = 0;
          ai.brakeOn = false;
          ai.lap = 0;
          ai.finished = false;
          ai.finishTime = 0;
          syncAiPhysFromCourse(ai);
          const wx0 = nd.x + nd.nx * ai.offset;
          const wz0 = nd.z + nd.nz * ai.offset;
          const wy0 = nd.y + Math.sin(nd.bank || 0) * ai.offset;
          ai.root.position.set(wx0, wy0, wz0);
          ai.root.rotation.y = ai.yaw;
        });

        nringRaceMode = true;
        document.body.classList.add('race-active');
        racePhase = 'intro';
        racePhaseTimer = 0;
        raceLightsLit = 0;
        setRaceLights(0, false);
        if (raceStartOverlayEl) raceStartOverlayEl.classList.remove('hidden');
        if (raceLightsBoxEl) raceLightsBoxEl.classList.add('hidden');
        setRaceCinemaHud(true);
        const cinemaTitleEl = document.getElementById('race-cinema-title');
        if (cinemaTitleEl) cinemaTitleEl.textContent = spec.name;
        const cinemaSubEl = document.getElementById('race-cinema-sub');
        if (cinemaSubEl) cinemaSubEl.textContent = `${spec.spec.toUpperCase()}  •  ROLLING START FORMATION`;
        const cinemaSecEl = document.getElementById('race-cinema-sector');
        if (cinemaSecEl) cinemaSecEl.textContent = 'UMOU EXPRESSWAY  •  ROLLING';
        const finKickerEl = document.getElementById('race-finish-kicker');
        if (finKickerEl) finKickerEl.textContent = 'CHECKERED FLAG // UMOU EXPRESSWAY';
        const cinemaGridEl = document.getElementById('race-cinema-grid');
        if (cinemaGridEl) cinemaGridEl.textContent = `STARTING GRID  •  POS ${nringAiCount + 1} / ${nringAiCount + 1}`;
        if (raceStartBannerEl) {
          raceStartBannerEl.textContent = 'ROLLING START // AUTOPILOT';
          raceStartBannerEl.className = 'glass rounded-md px-4 py-1.5 text-[11px] mono font-bold tracking-[0.22em] text-amber-300 border border-amber-400/35 uppercase';
        }
        if (nringModeHudEl) nringModeHudEl.classList.remove('hidden');
        if (nringModeBadgeEl) { nringModeBadgeEl.textContent = 'SHUTO RACE'; nringModeBadgeEl.className = 'font-black text-emerald-300'; }
        if (btnWatchNextEl) btnWatchNextEl.classList.add('hidden');
      }

      var nringRaceMode = false;
      var racePhase = 'idle'; // 'idle' | 'intro' | 'countdown' | 'racing' | 'finished'
      var racePhaseTimer = 0;
      var raceTotalLaps = 1;
      var playerRaceProg = 0;
      var playerPrevRaceIdx = 0;
      var raceStartClockMs = 0;
      var raceFinishAnimId = 0;
      var raceLightsLit = 0;
      var spectateMode = false;
      var spectateCarIdx = 0;
      var spectateAngleIdx = 0;
      var spectateTimer = 0;
      var SPECTATE_ANGLE_NAMES = ['ローチェイス', 'フロント3/4', 'ヘリ俯瞰', 'ボンネット'];

      var raceStartOverlayEl = document.getElementById('race-start-overlay');
      var raceStartBannerEl = document.getElementById('race-start-banner');
      var raceLightsBoxEl = document.getElementById('race-lights-box');
      var nringModeHudEl = document.getElementById('nring-mode-hud');
      var nringModeBadgeEl = document.getElementById('nring-mode-badge');
      var nringModeInfoEl = document.getElementById('nring-mode-info');
      var btnWatchNextEl = document.getElementById('btn-watch-next');

      function setRaceLights(count, greenOut = false) {
        for (let i = 0; i < 5; i++) {
          const el = document.getElementById(`race-light-${i}`);
          if (!el) continue;
          if (greenOut) {
            el.style.background = '#22c55e';
            el.style.boxShadow = '0 0 14px #22c55e';
          } else if (i < count) {
            el.style.background = '#ef4444';
            el.style.boxShadow = '0 0 16px #ef4444';
          } else {
            el.style.background = '#1e293b';
            el.style.boxShadow = 'none';
          }
        }
      }

      function setRaceCinemaHud(inCinema) {
        const cTop = document.getElementById('race-cinema-top');
        const cBot = document.getElementById('race-cinema-bottom');
        if (cTop) cTop.classList.toggle('hidden', !inCinema);
        if (cBot) cBot.classList.toggle('hidden', !inCinema);
        if (inCinema) document.body.classList.remove('hud-non-touch');
        ['hud-top-left', 'hud-top-right', 'tacho-cluster', 'touch-controls-layer', 'nring-mode-hud', 'rearview-mirror-hud'].forEach(id => {
          const el = document.getElementById(id);
          if (!el) return;
          if (inCinema || (id === 'rearview-mirror-hud' && menuActive)) {
            if (id !== 'rearview-mirror-hud') el.classList.add('hidden');
            el.style.display = 'none';
          } else if (!menuActive) {
            if (id !== 'touch-controls-layer' && id !== 'nring-mode-hud' && id !== 'rearview-mirror-hud') el.classList.remove('hidden');
            el.style.display = '';
          }
        });
        if (!inCinema && !menuActive && typeof applyTouchVisibility === 'function') applyTouchVisibility();
      }

      function exitNringSpecialModes(clearAiCount = false) {
        nringRaceMode = false;
        if (typeof clearShutoRaceVisuals === 'function') clearShutoRaceVisuals();
        document.body.classList.remove('race-active');
        setRaceCinemaHud(false);
        racePhase = 'idle';
        spectateMode = false;
        if (clearAiCount) {
          nringState.nringAiCount = 0;
          const btnAi = document.getElementById('btn-nring-ai');
          if (btnAi) btnAi.textContent = 'AI: OFF';
        }
        for (const a of nringAiCars) { a.active = false; a.root.visible = false; }
        carRoot.visible = true;
        if (raceStartOverlayEl) raceStartOverlayEl.classList.add('hidden');
        if (typeof hideRaceFinishOverlay === 'function') hideRaceFinishOverlay();
        policeState.raceFinishEntries = [];
        const legacyFinEl = document.getElementById('race-finish-overlay');
        if (legacyFinEl) legacyFinEl.classList.add('hidden');
        if (raceFinishAnimId) { cancelAnimationFrame(raceFinishAnimId); raceFinishAnimId = 0; }
        if (nringModeHudEl) nringModeHudEl.classList.add('hidden');
        if (btnWatchNextEl) btnWatchNextEl.classList.add('hidden');
        const btnR = document.getElementById('btn-nring-race');
        const btnW = document.getElementById('btn-nring-watch');
        if (btnR) btnR.textContent = 'RACE';
        if (btnW) btnW.textContent = 'WATCH';
        if (!menuActive && typeof applyTouchVisibility === 'function') applyTouchVisibility();
      }

      function startNringRace() {
        activeRaceCourse = 'nring';
        window.__userDisabledNringAi = false;
        if (activeWorld !== 'nring' || !nringBuilt) {
          window.__pendingNringAction = 'race';
          warpToNring();
          return;
        }
        exitNringSpecialModes(false);
        if (nringAiCount === 0) {
          nringState.nringAiCount = 3;
          const btnAi = document.getElementById('btn-nring-ai');
          if (btnAi) btnAi.textContent = 'AI: 3台';
        }
        if (nringRaceClass === 'street' && selectCarEl) {
          const streetAllowed = ['hatch', 'coupe', 'crown', 'mitsu_i', 'mitsu_i_cup', 'wagonr_custom', 'kei'];
          if (!streetAllowed.includes(selectCarEl.value)) {
            selectCarEl.value = 'hatch';
            selectCarEl.dispatchEvent(new Event('change'));
          }
        }
        initNringAiCars();
        const N = nringNodes.length;
        const playerGridIdx = ((N - 125) % N + N) % N; // Rolling start shifted 1 corner forward: Final-Chicane -> T13 -> GO! at Queen's Corner
        nringState.nringClosestIdx = playerGridIdx;
        const pNd = nringNodes[playerGridIdx];
        const pLat = -1.85;
        const rollSpeed = 24.5; // ~88 km/h rolling start
        state.x = pNd.x + pNd.nx * pLat;
        state.z = pNd.z + pNd.nz * pLat;
        state.y = pNd.y + nringCross(pNd, pLat);
        state.physY = state.y;
        state.vy = 0;
        state.prevRoadYValid = false;
        state.smoothRoadVyInit = false;
        state.contactScale = 1.0;
        state.heave = 0; state.heaveVel = 0; state.heaveFzDelta = 0;
        state.pitch = 0; state.pitchVel = 0;
        state.roll = 0; state.rollVel = 0;
        state.yaw = Math.atan2(pNd.tx, pNd.tz);
        state.vx = Math.sin(state.yaw) * rollSpeed;
        state.vz = Math.cos(state.yaw) * rollSpeed;
        hudState.spatialWarpPending = true;
        resetDynamicState();
        state.yawRate = 0;
        state.steerAngle = 0;
        state.isReverseGear = false;
        state.ebrakePressure = 0;
        state.brakePedalPos = 0;
        state.pedalPos = 0;
        state.tcsFactor = 1.0;
        state.wheelLatForce = [0, 0, 0, 0];
        state.wheelLonForce = [0, 0, 0, 0];
        state.dFzBumpFilt = [0, 0, 0, 0];
        window.__aiPaceTracker = { cornerRatio: 0.92, straightRatio: 0.96 };
        state.gear = 3;
        state.rpm = 4600;
        if (state.wheelOmega) state.wheelOmega.fill(rollSpeed / CAR_PARAMS.wheelRadius);
        state.nurbStartTime = performance.now();
        state.nurbLastIdx = playerGridIdx;
        const _savedNringBest = UmouSettings.getBestLap('nring', (typeof CAR_PARAMS !== 'undefined' && CAR_PARAMS.carId) || 'r33');
        state.nurbBestLap = _savedNringBest > 0 ? _savedNringBest : null;
        state.nringBestSec = _savedNringBest > 0 ? _savedNringBest : 0;
        if (typeof telemetry !== 'undefined') telemetry.nringBestText = _savedNringBest > 0 ? formatBestLapText(_savedNringBest) : '';
        playerPrevRaceIdx = playerGridIdx;
        playerRaceProg = -245; // negative nodes before GO! line -> crosses 0 at Queen's Corner

        nringAiCars.forEach((ai, i) => {
          ai.active = i < nringAiCount;
          ai.root.visible = ai.active;
          if (!ai.active) return;
          const slotOffsetM = 11 + i * 9.5;
          const j = (playerGridIdx + Math.round(slotOffsetM / NRING_SPACING)) % N;
          const nd = nringNodes[j];
          ai.idxFloat = j;
          ai.raceProg = -245 + Math.round(slotOffsetM / NRING_SPACING);
          ai.gridOffset = (i % 2 === 0 ? 1.85 : -1.85);
          ai.offset = ai.gridOffset;
          ai.avoidOffset = 0;
          ai.laneIdx = 0; ai.bestLaneDev = undefined; ai.stuckTimer = 0; ai.unstuckPhase = 0; ai.unstuckTimer = 0; ai.unstuckCount = 0; ai.postCrashTimer = 0;
          ai.vLat = 0;
          ai.speed = rollSpeed;
          ai.yaw = Math.atan2(nd.tx, nd.tz);
          ai.pitch = 0;
          ai.roll = 0;
          ai.brakeOn = false;
          ai.lap = 0;
          ai.finished = false;
          ai.finishTime = 0;
          syncAiPhysFromCourse(ai);
          const wx0 = nd.x + nd.nx * ai.offset;
          const wz0 = nd.z + nd.nz * ai.offset;
          const wy0 = nd.y + nringCross(nd, ai.offset);
          ai.root.position.set(wx0, wy0, wz0);
          ai.root.rotation.y = ai.yaw;
        });

        nringRaceMode = true;
        document.body.classList.add('race-active');
        racePhase = 'intro';
        racePhaseTimer = 0;
        raceLightsLit = 0;
        setRaceLights(0, false);
        if (raceStartOverlayEl) raceStartOverlayEl.classList.remove('hidden');
        if (raceLightsBoxEl) raceLightsBoxEl.classList.add('hidden');
        setRaceCinemaHud(true);
        const cinemaTitleEl = document.getElementById('race-cinema-title');
        if (cinemaTitleEl) cinemaTitleEl.textContent = 'NYÜRÜNYÜRÜRING NORTH LOOP';
        const cinemaSubEl = document.getElementById('race-cinema-sub');
        if (cinemaSubEl) cinemaSubEl.textContent = '20.75 KM  •  ROLLING START FORMATION';
        const cinemaSecEl = document.getElementById('race-cinema-sector');
        if (cinemaSecEl) cinemaSecEl.textContent = 'ZOO-PARK S → T13';
        const finKickerEl = document.getElementById('race-finish-kicker');
        if (finKickerEl) finKickerEl.textContent = 'CHECKERED FLAG // NYÜRÜNYÜRÜRING';
        const cinemaGridEl = document.getElementById('race-cinema-grid');
        if (cinemaGridEl) cinemaGridEl.textContent = `STARTING GRID  •  POS ${nringAiCount + 1} / ${nringAiCount + 1}`;
        if (raceStartBannerEl) {
          raceStartBannerEl.textContent = 'ROLLING START // AUTOPILOT';
          raceStartBannerEl.className = 'glass rounded-md px-4 py-1.5 text-[11px] mono font-bold tracking-[0.22em] text-amber-300 border border-amber-400/35 uppercase';
        }
        if (nringModeHudEl) nringModeHudEl.classList.remove('hidden');
        if (nringModeBadgeEl) { nringModeBadgeEl.textContent = 'RACE'; nringModeBadgeEl.className = 'font-black text-emerald-300'; }
        if (btnWatchNextEl) btnWatchNextEl.classList.add('hidden');
        const btnR = document.getElementById('btn-nring-race');
        if (btnR) btnR.textContent = 'RESTART';
      }

      function startNringWatch() {
        if (activeWorld !== 'nring' || !nringBuilt) {
          window.__userDisabledNringAi = false;
          window.__pendingNringAction = 'watch';
          warpToNring();
          return;
        }
        if (spectateMode) {
          exitNringSpecialModes(true);
          return;
        }
        window.__userDisabledNringAi = false;
        exitNringSpecialModes(false);
        if (nringAiCount === 0) {
          nringState.nringAiCount = 3;
          const btnAi = document.getElementById('btn-nring-ai');
          if (btnAi) btnAi.textContent = 'AI: 3台';
        }
        initNringAiCars();
        const N = nringNodes.length;
        const spreadM = [20, 95, 185, 290, 410];
        nringAiCars.forEach((ai, i) => {
          ai.active = i < nringAiCount;
          ai.root.visible = ai.active;
          if (!ai.active) return;
          const j = Math.round(spreadM[i] / NRING_SPACING) % N;
          const nd = nringNodes[j];
          ai.idxFloat = j;
          ai.offset = (i % 2 === 0 ? -1.4 : 1.4);
          ai.avoidOffset = 0;
          ai.laneIdx = 0; ai.bestLaneDev = undefined; ai.stuckTimer = 0; ai.unstuckPhase = 0; ai.unstuckTimer = 0; ai.unstuckCount = 0; ai.postCrashTimer = 0;
          ai.laneTargetOff = ai.offset;
          ai.vLat = 0;
          ai.speed = Math.min(44, (nringAiMaxSpeed ? nringAiMaxSpeed[j] : 36) * 0.85);
          ai.yaw = Math.atan2(nd.tx, nd.tz);
          ai.pitch = 0;
          ai.roll = 0;
          ai.brakeOn = false;
          ai.lap = 0;
          syncAiPhysFromCourse(ai);
        });

        spectateMode = true;
        spectateCarIdx = 0;
        spectateAngleIdx = 0;
        spectateTimer = 0;
        carRoot.visible = false;
        if (nringModeHudEl) nringModeHudEl.classList.remove('hidden');
        if (nringModeBadgeEl) { nringModeBadgeEl.textContent = 'WATCH'; nringModeBadgeEl.className = 'font-black text-violet-300'; }
        if (btnWatchNextEl) btnWatchNextEl.classList.remove('hidden');
        const btnW = document.getElementById('btn-nring-watch');
        if (btnW) btnW.textContent = 'EXIT';
        if (typeof applyTouchVisibility === 'function') applyTouchVisibility();
      }

      function cycleSpectateTarget() {
        if (!spectateMode) return;
        const activeList = nringAiCars.filter(a => a.active);
        if (activeList.length === 0) return;
        spectateCarIdx = (spectateCarIdx + 1) % activeList.length;
        spectateAngleIdx = (spectateAngleIdx + 1) % SPECTATE_ANGLE_NAMES.length;
        spectateTimer = 0;
      }

      document.getElementById('btn-nring-race')?.addEventListener('click', startNringRace);
      document.getElementById('btn-nring-watch')?.addEventListener('click', startNringWatch);
      document.getElementById('btn-watch-next')?.addEventListener('click', cycleSpectateTarget);
      document.getElementById('btn-mode-exit')?.addEventListener('click', () => exitNringSpecialModes(true));

      function updateNringRaceAndSpectate(dt) {
        const isShutoRace = (activeWorld === 'shuto' && nringRaceMode && activeRaceCourse !== 'nring');
        if (activeWorld !== 'nring' && !isShutoRace) return;
        if (isShutoRace) updateShutoRacePlayerClosest();
        if (spectateMode) {
          spectateTimer += dt;
          if (spectateTimer >= 7.5) cycleSpectateTarget();
          const activeList = nringAiCars.filter(a => a.active);
          const targetAi = activeList[spectateCarIdx % Math.max(1, activeList.length)];
          if (targetAi && nringModeInfoEl) {
            const rem = Math.max(0, 7.5 - spectateTimer).toFixed(0);
            nringModeInfoEl.textContent = `CAR #${(spectateCarIdx % activeList.length) + 1} (${Math.round(targetAi.speed * 3.6)} km/h) • ${SPECTATE_ANGLE_NAMES[spectateAngleIdx]} • ${rem}s`;
          }
          return;
        }
        if (!nringRaceMode) return;
        if (racePhase === 'intro' || racePhase === 'countdown' || racePhase === 'racing') {
          const rNodes = getActiveRaceNodes();
          const Np = rNodes.length;
          const curPIdx = getActiveRaceClosestIdx();
          if (Np > 0) {
            let dP = curPIdx - playerPrevRaceIdx;
            if (isActiveRaceClosed()) {
              if (dP < -Np * 0.5) dP += Np;
              if (dP > Np * 0.5) dP -= Np;
            }
            playerRaceProg += dP;
            playerPrevRaceIdx = curPIdx;
          }
        }
        racePhaseTimer += dt;
        if (racePhase === 'intro') {
          const cSecEl = document.getElementById('race-cinema-sector');
          const cPosEl = document.getElementById('race-cinema-pos');
          const _secLbl = (activeRaceCourse !== 'nring') ? (telemetry.circuitSector || 'UMOU EXPRESSWAY') : (telemetry.nringSector || 'NÜRBURGRING');
          if (cSecEl) cSecEl.textContent = `${_secLbl.toUpperCase()}  •  ROLLING`;
          if (cPosEl) cPosEl.textContent = `${Math.round(Math.hypot(state.vx, state.vz) * 3.6)} KM/H`;
          const _introDur = (activeRaceCourse !== 'nring' && SHUTO_RACE_ROUTES[activeRaceCourse]) ? (SHUTO_RACE_ROUTES[activeRaceCourse].introSec || 6.0) : 16.5;
          if (racePhaseTimer >= _introDur) {
            racePhase = 'countdown';
            racePhaseTimer = 0;
            raceLightsLit = 0;
            setRaceCinemaHud(false);
            if (raceLightsBoxEl) raceLightsBoxEl.classList.remove('hidden');
            if (raceStartBannerEl) {
              raceStartBannerEl.textContent = '3';
              raceStartBannerEl.className = 'rounded-[2px] px-3 py-0.5 text-sm sm:text-base mono font-black tracking-[0.2em] text-white border border-white/25 bg-[#0b0d10]/70';
            }
          }
        } else if (racePhase === 'countdown') {
          const lit = Math.min(5, Math.floor(racePhaseTimer / 0.68) + 1);
          if (lit !== raceLightsLit) {
            raceLightsLit = lit;
            setRaceLights(lit, false);
          }
          if (raceStartBannerEl) {
            const secLeft = Math.max(1, Math.ceil(3.80 - racePhaseTimer));
            raceStartBannerEl.textContent = `${secLeft}`;
          }
          if (racePhaseTimer >= 3.80) {
            racePhase = 'racing';
            racePhaseTimer = 0;
            raceStartClockMs = performance.now();
            state.nurbStartTime = raceStartClockMs;
            playerPrevRaceIdx = getActiveRaceClosestIdx();
            setRaceLights(5, true);
            if (raceStartBannerEl) {
              raceStartBannerEl.textContent = 'START!';
              raceStartBannerEl.className = 'rounded-[2px] px-3.5 py-0.5 text-sm sm:text-base mono font-black tracking-[0.24em] text-emerald-300 border border-emerald-400/60 bg-emerald-950/75 uppercase';
            }
          }
        } else if (racePhase === 'racing') {
          if (racePhaseTimer > 0.85 && raceStartOverlayEl && !raceStartOverlayEl.classList.contains('hidden')) {
            raceStartOverlayEl.classList.add('hidden');
          }
          const rNodes = getActiveRaceNodes();
          const N = rNodes.length;
          const rClosed = isActiveRaceClosed();

          let pos = 1, total = 1;
          for (const ai of nringAiCars) {
            if (!ai.active) continue;
            total++;
            if ((ai.raceProg !== undefined ? ai.raceProg : -N) > playerRaceProg) pos++;
          }
          const curLap = Math.min(raceTotalLaps, Math.floor(Math.max(0, playerRaceProg) / Math.max(1, N)) + 1);
          if (nringModeInfoEl) {
            if (rClosed) {
              nringModeInfoEl.textContent = `POS ${pos} / ${total}  •  LAP ${curLap}/${raceTotalLaps}`;
            } else {
              const pct = Math.min(100, Math.max(0, Math.round((playerRaceProg / Math.max(1, getActiveRaceFinTarget(N, false))) * 100)));
              nringModeInfoEl.textContent = `POS ${pos} / ${total}  •  ${pct}%`;
            }
          }

          const finTarget = getActiveRaceFinTarget(N, rClosed);
          const curElapsed = (raceStartClockMs > 0) ? Math.max(0, (performance.now() - raceStartClockMs) / 1000) : 0;
          for (const ai of nringAiCars) {
            if (!ai.active) continue;
            if (!ai.finished && (ai.raceProg !== undefined ? ai.raceProg : -N) >= finTarget) {
              ai.finished = true;
              ai.finishTime = curElapsed;
            }
          }
          const _rSpecFin = (!rClosed && activeRaceCourse !== 'nring' && typeof SHUTO_RACE_ROUTES !== 'undefined') ? SHUTO_RACE_ROUTES[activeRaceCourse] : null;
          const _sprintEndIdx = _rSpecFin ? (N - 1 - (_rSpecFin.finishMargin || 35)) : (N - 36);
          if (playerRaceProg >= finTarget || (!rClosed && getActiveRaceClosestIdx() >= _sprintEndIdx)) {
            racePhase = 'finished';
            racePhaseTimer = 0;
            const totalSec = curElapsed;
            const bestSec = state.nurbBestLap ? state.nurbBestLap : totalSec;
            showGrandRaceFinish(pos, total, totalSec, bestSec);
          }
        } else if (racePhase === 'finished') {
          const rNodes = getActiveRaceNodes();
          const N = rNodes.length;
          const rClosed = isActiveRaceClosed();
          const finTarget = getActiveRaceFinTarget(N, rClosed);
          const curElapsed = (raceStartClockMs > 0) ? Math.max(0, (performance.now() - raceStartClockMs) / 1000) : 0;
          for (const ai of nringAiCars) {
            if (!ai.active) continue;
            if (!ai.finished && (ai.raceProg !== undefined ? ai.raceProg : -N) >= finTarget) {
              ai.finished = true;
              ai.finishTime = curElapsed;
            }
          }
          if (raceFinishEntries && raceFinishEntries.length > 0) {
            for (let i = 0; i < raceFinishEntries.length; i++) {
              const e = raceFinishEntries[i];
              if (e.isPlayer || !e._aiRef) continue;
              const ai = e._aiRef;
              e.remM = Math.max(0, (finTarget - (ai.raceProg !== undefined ? ai.raceProg : -N)) * NRING_SPACING);
              if (ai.finished && !e.finished) {
                e.finished = true;
                e.time = ai.finishTime;
              }
            }
            updateRaceFinishLiveEntries(raceFinishEntries);
          }
        }
      }

      function fmtRaceClock(sec) {
        const m = Math.floor(sec / 60);
        const s = (sec % 60).toFixed(3).padStart(6, '0');
        return `${m}:${s}`;
      }
      function showGrandRaceFinish(pos, total, totalSec, bestSec) {
        const rNodes = getActiveRaceNodes();
        const N = rNodes.length;
        const rClosed = isActiveRaceClosed();
        const finTarget = getActiveRaceFinTarget(N, rClosed);
        const _isShutoFin = (activeRaceCourse !== 'nring' && typeof SHUTO_RACE_ROUTES !== 'undefined' && SHUTO_RACE_ROUTES[activeRaceCourse]);
        const _finRoute = _isShutoFin ? SHUTO_RACE_ROUTES[activeRaceCourse].name : 'NYÜRÜNYÜRÜRING NORTH LOOP';
        const _finFmt = rClosed ? `${raceTotalLaps} ${raceTotalLaps === 1 ? 'LAP' : 'LAPS'}` : 'SPRINT';
        const playerEntry = {
          name: 'YOU',
          isPlayer: true,
          finished: true,
          time: totalSec,
          remM: 0,
          _flashed: true
        };
        policeState.raceFinishEntries = [playerEntry];
        for (const ai of nringAiCars) {
          if (!ai.active) continue;
          const prog = (ai.raceProg !== undefined) ? ai.raceProg : -N;
          const isFin = !!ai.finished || prog >= finTarget;
          if (isFin && !ai.finished) { ai.finished = true; ai.finishTime = totalSec; }
          raceFinishEntries.push({
            name: rfCarLabel(ai),
            isPlayer: false,
            finished: isFin,
            time: isFin ? (ai.finishTime || totalSec) : 0,
            remM: Math.max(0, (finTarget - prog) * NRING_SPACING),
            _flashed: isFin,
            _aiRef: ai
          });
        }
        if (raceStartOverlayEl) raceStartOverlayEl.classList.add('hidden');
        if (nringModeHudEl) nringModeHudEl.classList.add('hidden');
        const legacyFinEl = document.getElementById('race-finish-overlay');
        if (legacyFinEl) legacyFinEl.classList.add('hidden');
        if (raceFinishAnimId) { cancelAnimationFrame(raceFinishAnimId); raceFinishAnimId = 0; }
        showRaceFinishOverlay(`${_finRoute}  •  ${_finFmt}`, raceFinishEntries);
      }
      document.getElementById('btn-finish-retry')?.addEventListener('click', () => {
        if (activeRaceCourse && activeRaceCourse !== 'nring') startShutoRace(activeRaceCourse);
        else startNringRace();
      });
      document.getElementById('btn-finish-menu')?.addEventListener('click', () => {
        exitNringSpecialModes();
        openMainMenu();
      });

      document.getElementById('btn-nring-ai')?.addEventListener('click', () => {
        nringState.nringAiCount = nringAiCount === 3 ? 5 : (nringAiCount === 5 ? 0 : 3);
        window.__userDisabledNringAi = (nringAiCount === 0);
        const btn = document.getElementById('btn-nring-ai');
        if (btn) btn.textContent = nringAiCount === 0 ? 'AI: OFF' : `AI: ${nringAiCount}台`;
        if (activeWorld === 'nring') spawnNringAiBattle();
      });

export { activeRaceCourse, shutoRaceNodes, shutoRaceMaxSpeed, shutoRaceIdealOffset, shutoRaceClosestIdx, SHUTO_RACE_ROUTES, getActiveRaceNodes, getActiveRaceMaxSpeed, getActiveRaceIdealOffset, getActiveRaceClosestIdx, isActiveRaceClosed, updateShutoRacePlayerClosest, startShutoRace, nringRaceMode, racePhase, racePhaseTimer, raceTotalLaps, spectateMode, spectateCarIdx, spectateAngleIdx, exitNringSpecialModes, startNringRace, startNringWatch, cycleSpectateTarget, updateNringRaceAndSpectate };

export const raceState = {
  get raceTotalLaps() { return raceTotalLaps; }, set raceTotalLaps(value) { raceTotalLaps = value; },
  get spectateMode() { return spectateMode; }, set spectateMode(value) { spectateMode = value; },
};
