import "./corkscrewState.js";
import { liveSetup } from "../physics/tire.js";
import { scene, patchSceneMaterialsForAtmos, activeWorld, rendererState } from "../graphics/renderer.js";
import { clearTireEffects } from "../graphics/effects.js";
import { setTcsEnabled } from "../core/input.js";
import { state, restoreNringOverrides, resetDynamicState } from "../core/state.js";
import { hideNring } from "./spawn.js";
import { syncWorldVisibilityAndPanels } from "./manager.js";
import { selectTireEl, liveSettings } from "./custom.js";
import { spatialWarpPending, hudState } from "../ui/hud.js";
import { handlingStyle, setTransmissionMode, menuState } from "../ui/menu.js";

const wipCircuitWorldGroup = new THREE.Group();
      wipCircuitWorldGroup.visible = false;
      scene.add(wipCircuitWorldGroup);
      let wipCircuitBuilt = false;
      const wipCircuitNodes = [];
      let wipCircuitClosestIdx = 0;

      function buildWipCircuitWorld() {
        if (wipCircuitBuilt) return;
        wipCircuitBuilt = true;
        wipCircuitNodes.length = 0;

        // Parametric segments: { len, turnDeg (+left / -right), dy, w, bank, tun, name }
        const segs = [
          { len: 300, turnDeg:   0, dy:  0.0, w: 13.0, bank:  0.000, tun: false, noGrass: true, name: 'ホームストレート' },
          { len: 310, turnDeg:  58, dy: 28.0, w: 13.0, wEnd: 11.8, wFrom: 0.35, bank: -0.038, tun: false, curveEase: true, yFastEntry: true, name: 'T1 急登り大R左' },
          { len:  55, turnDeg:   0, dy:  0.0, w: 11.8, bank:  0.000, tun: false, name: '平坦連絡ストレート' },
          { len: 155, turnDeg: -36, dy: -4.2, w: 11.8, bank:  0.022, tun: false, name: 'T2 下り緩右' },
          { len: 310, turnDeg:   0, dy: -1.0, w: 11.8, bank:  0.000, tun: false, name: 'ミドルストレート' },
          { len:  90, turnDeg:  76, dy:  0.0, w: 12.2, bank: -0.030, tun: false, curveEase: true, name: 'T3 急左 (76°)' },
          { len:  32, turnDeg:   0, dy:  0.2, w: 11.2, bank:  0.000, tun: false, name: 'トンネル進入' },
          { len: 230, turnDeg:  24, dy:  0.8, w: 10.8, bank: -0.016, tun: true,  curveEase: true, name: '第1トンネル (緩左)' },
          { len:  28, turnDeg:   0, dy:  0.0, w: 11.4, bank:  0.000, tun: false, name: 'トンネル出口' },
          { len: 102, turnDeg: -90, dy: -2.0, w: 11.8, bank:  0.068, tun: false, curveEase: true, name: 'T4 出口急右90°' },
          { len: 820, turnDeg:   0, dy:  0.0, sag: 12.0, w: 11.8, bank: 0.000, tun: false, bridge: true, noGrass: true, name: '大吊橋ロングストレート (820m)' },
          { len: 105, turnDeg:  45, dy:  0.0, w: 11.8, bank: -0.036, tun: false, curveEase: true, name: '橋出口 45°左' },
          { len:  80, turnDeg:   0, dy: -0.8, w: 11.8, bank:  0.000, tun: false, name: 'カルッセル進入ストレート (80m)' },
          { len:  98, turnDeg: 180, dy:  0.0, w: 11.6, bank: -0.340, tun: false, karussell: true, name: 'カルッセル (左お椀U字180°)' },
          { len: 115, turnDeg:  -45, dy:  4.5, w: 11.6, bank:  0.036, tun: false, curveEase: true, name: 'いろは導入 緩右' },
          { len: 145, turnDeg:    0, dy:  7.5, w: 11.6, bank:  0.000, tun: false, name: '登坂ストレート1 (5.2%)' },
          { len: 112, turnDeg: -162, dy:  5.5, w: 12.4, bank:  0.068, tun: false, name: 'いろは第1カーブ (右R40)' },
          { len: 135, turnDeg:    0, dy:  7.0, w: 11.6, bank:  0.000, tun: false, name: '登坂ストレート2 (5.2%)' },
          { len: 112, turnDeg:  162, dy:  5.5, w: 12.4, bank: -0.068, tun: false, name: 'いろは第2カーブ (左R40)' },
          { len: 150, turnDeg:    0, dy:  7.8, w: 11.6, bank:  0.000, tun: false, name: '登坂ストレート3 (5.2%)' },
          { len: 112, turnDeg: -162, dy:  5.5, w: 12.4, bank:  0.068, tun: false, name: 'いろは第3カーブ (右R40)' },
          { len: 135, turnDeg:    0, dy:  7.0, w: 11.6, bank:  0.000, tun: false, name: '登坂ストレート4 (5.2%)' },
          { len: 112, turnDeg:  162, dy:  5.5, w: 12.4, bank: -0.068, tun: false, name: 'いろは第4カーブ (左R40)' },
          { len: 105, turnDeg:   82, dy:  4.2, w: 11.8, bank: -0.048, tun: false, curveEase: true, name: '断崖アプローチ 左' },
          { len: 220, turnDeg:    0, dy:  3.0, w: 11.6, bank:  0.000, tun: false, name: '渓谷断崖ストレート (橋一望)' },
          { len: 135, turnDeg: -102, dy:  7.0, w: 11.8, bank:  0.056, tun: false, curveEase: true, name: '山頂アプローチ 右' },
          { len: 200, turnDeg:    0, dy: 12.0, w: 11.4, bank:  0.000, tun: false, name: '山頂登坂ストレート' },
          { len: 135, turnDeg:   36, dy:  5.5, w: 11.6, bank: -0.036, tun: false, curveEase: true, name: '稜線カーブ 左' },
          { len: 185, turnDeg:    0, dy:  1.5, w: 11.4, bank:  0.000, tun: false, name: '山頂尾根ストレート' },
          { len: 125, turnDeg:  -48, dy: -2.5, w: 11.6, bank:  0.042, tun: false, curveEase: true, name: '山頂スイーパー 右' },
          { len: 150, turnDeg:    0, dy: -1.0, w: 11.4, bank:  0.000, tun: false, name: '展望尾根ストレート' },
          { len:  60, turnDeg:    0, dy:  0.0, w: 11.8, bank:  0.000, tun: false, name: 'WIP出口 (制作途中)' }
        ];

        const step = 2.0;
        let x = 0, z = 0, y = 2.0, heading = 0, sAcc = 0; // heading=0 faces +Z
        const smoothStep = (t) => t * t * (3 - 2 * t);
        let prevW = segs[0].w;

        segs.forEach((seg, sIdx) => {
          const steps = Math.max(2, Math.round(seg.len / step));
          const ds = seg.len / steps;
          const totalRad = seg.turnDeg * Math.PI / 180;
          const nextW = (sIdx + 1 < segs.length) ? segs[sIdx + 1].w : seg.w;
          let easeSum = 0;
          if (seg.curveEase) {
            for (let j = 0; j < steps; j++) easeSum += Math.sin(((j + 0.5) / steps) * Math.PI);
          }
          let yProf = null, sProf = null;
          if (seg.yFastEntry) {
            yProf = new Array(steps + 1); sProf = new Array(steps + 1);
            yProf[0] = 0;
            let acc = 0;
            const a = 0.14, b = 0.89; // crisp onset (first 14%), steady climb, crisp crest (last 11%)
            for (let j = 0; j < steps; j++) {
              const tj = (j + 0.5) / steps;
              const up = tj < a ? smoothStep(tj / a) : 1.0;
              const dn = tj > b ? smoothStep((1.0 - tj) / (1.0 - b)) : 1.0;
              const wt = up * dn;
              sProf[j] = wt;
              acc += wt;
              yProf[j + 1] = acc;
            }
            sProf[steps] = 0;
            for (let j = 0; j <= steps; j++) {
              yProf[j] /= Math.max(1e-6, acc);
              sProf[j] /= Math.max(1e-6, acc / steps);
            }
          }

          for (let k = 0; k < steps; k++) {
            const t = k / steps;
            const tMid = (k + 0.5) / steps;
            const dRad = seg.curveEase ? (totalRad * (Math.sin(tMid * Math.PI) / easeSum)) : (totalRad / steps);
            const curKap = dRad / ds;
            const eY = yProf ? yProf[k] : smoothStep(t);
            const sagDip = seg.sag ? (-seg.sag * 0.5 * (1.0 - Math.cos(2.0 * Math.PI * t))) : 0;
            const sagSlope = seg.sag ? (-seg.sag * Math.PI * Math.sin(2.0 * Math.PI * t) / seg.len) : 0;
            const curY = y + seg.dy * eY + sagDip;
            const slopeNext = (seg.dy / seg.len) * (sProf ? sProf[k] : (6 * t * (1 - t))) + sagSlope;
            let curW = seg.w;
            if (seg.wEnd !== undefined) {
              const wf = seg.wFrom !== undefined ? seg.wFrom : 0.0;
              curW = t <= wf ? seg.w : seg.w + (seg.wEnd - seg.w) * smoothStep((t - wf) / Math.max(1e-4, 1 - wf));
            } else {
              if (t < 0.12 && sIdx > 0) curW = prevW + (seg.w - prevW) * smoothStep(t / 0.12);
              else if (t > 0.88 && sIdx + 1 < segs.length) curW = seg.w + (nextW - seg.w) * smoothStep((t - 0.88) / 0.12);
            }
            const bankEnv = seg.bank * Math.sin(Math.min(1, t) * Math.PI);
            const tx = Math.sin(heading), tz = Math.cos(heading);
            // Match touge/corkscrew convention: left normal = (+tz, -tx)
            const lnx = tz, lnz = -tx;
            wipCircuitNodes.push({
              x, y: curY, z, tx, tz, nx: lnx, nz: lnz, w: curW, bank: bankEnv,
              kap: curKap, s: sAcc, tun: !!seg.tun, bridge: !!seg.bridge, bridgeT: seg.bridge ? t : -1, karussell: !!seg.karussell, noGrass: !!seg.noGrass, name: seg.name,
              slope: slopeNext
            });
            heading += dRad * 0.5;
            x += Math.sin(heading) * ds;
            z += Math.cos(heading) * ds;
            heading += dRad * 0.5;
            sAcc += ds;
          }
          y += seg.dy;
          prevW = seg.wEnd !== undefined ? seg.wEnd : seg.w;
        });

        let _ws = 1337;
        const _wr = () => { _ws = (_ws * 1664525 + 1013904223) >>> 0; return _ws / 4294967296; };
        const _wTex = (w, h, fn) => {
          const c = document.createElement('canvas'); c.width = w; c.height = h;
          fn(c.getContext('2d'), w, h);
          const t = new THREE.CanvasTexture(c);
          t.wrapS = t.wrapT = THREE.RepeatWrapping;
          return t;
        };
        const gTex = _wTex(256, 256, (g, w, h) => {
          g.fillStyle = '#8b9870'; g.fillRect(0, 0, w, h);
          for (let k = 0; k < 280; k++) {
            const v = 115 + Math.floor(_wr() * 44);
            g.fillStyle = `rgba(${v - 16},${v + 8},${Math.max(58, v - 32)},0.24)`;
            const r = 10 + _wr() * 26;
            g.beginPath(); g.arc(_wr() * w, _wr() * h, r, 0, Math.PI * 2); g.fill();
          }
        });
        gTex.repeat.set(22, 22);
        const roadTex = _wTex(256, 512, (g, w, h) => {
          g.fillStyle = '#2b2e34'; g.fillRect(0, 0, w, h);
          for (let k = 0; k < 24; k++) {
            const tone = 24 + Math.floor(_wr() * 14);
            g.fillStyle = `rgba(${tone},${tone + 1},${tone + 3},0.28)`;
            g.fillRect(_wr() * w, _wr() * h, 40 + _wr() * 65, 50 + _wr() * 110);
          }
          for (let k = 0; k < 10000; k++) {
            const v = 26 + Math.floor(_wr() * 48);
            g.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
            g.fillRect(_wr() * w, _wr() * h, 1.6, 1.6);
          }
          [w * 0.28, w * 0.72].forEach(gx => {
            const grd = g.createLinearGradient(gx - 34, 0, gx + 34, 0);
            grd.addColorStop(0, 'rgba(18,20,24,0)');
            grd.addColorStop(0.5, 'rgba(18,20,24,0.28)');
            grd.addColorStop(1, 'rgba(18,20,24,0)');
            g.fillStyle = grd; g.fillRect(gx - 34, 0, 68, h);
          });
        });
        const roadBumpTex = _wTex(256, 256, (g, w, h) => {
          g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
          for (let k = 0; k < 6000; k++) {
            const v = 64 + Math.floor(_wr() * 128);
            g.fillStyle = `rgb(${v},${v},${v})`;
            g.fillRect(_wr() * w, _wr() * h, 1.5, 1.5);
          }
        });
        const wipVergeTex = _wTex(256, 256, (g, w, h) => {
          g.fillStyle = '#445a39'; g.fillRect(0, 0, w, h);
          const eg = g.createLinearGradient(0, 0, w, 0);
          eg.addColorStop(0, 'rgba(72,60,44,0.62)');
          eg.addColorStop(0.24, 'rgba(32,52,22,0.32)');
          eg.addColorStop(1, 'rgba(14,38,14,0.18)');
          g.fillStyle = eg; g.fillRect(0, 0, w, h);
          for (let k = 0; k < 16; k++) {
            const px = _wr() * w, py = _wr() * h, pr = 14 + _wr() * 34;
            const mg = g.createRadialGradient(px, py, 2, px, py, pr);
            mg.addColorStop(0, _wr() < 0.6 ? 'rgba(14,44,14,0.42)' : 'rgba(54,48,30,0.32)');
            mg.addColorStop(1, 'rgba(14,44,14,0)');
            g.fillStyle = mg; g.fillRect(px - pr, py - pr, pr * 2, pr * 2);
          }
          for (let k = 0; k < 6500; k++) {
            g.fillStyle = `rgb(${24 + Math.floor(_wr() * 22)},${36 + Math.floor(_wr() * 32)},${20 + Math.floor(_wr() * 16)})`;
            g.fillRect(_wr() * w, _wr() * h, 1.5, 3.0);
          }
        });
        const wipArmcoTex = _wTex(256, 256, (g, w, h) => {
          const beam = g.createLinearGradient(0, 0, 0, h);
          beam.addColorStop(0.0, '#7d848c'); beam.addColorStop(0.22, '#cfd5dc');
          beam.addColorStop(0.50, '#687078'); beam.addColorStop(0.78, '#c6ccd4');
          beam.addColorStop(1.0, '#707780');
          g.fillStyle = beam; g.fillRect(0, 0, w, h);
          for (let k = 0; k < 700; k++) {
            g.fillStyle = _wr() < 0.65 ? 'rgba(255,255,255,0.07)' : 'rgba(24,28,34,0.16)';
            g.fillRect(_wr() * w, _wr() * h, 12 + _wr() * 32, 2);
          }
        });
        const wipConcTex = _wTex(256, 256, (g, w, h) => {
          g.fillStyle = '#7b7f84'; g.fillRect(0, 0, w, h);
          for (let k = 0; k < 4200; k++) {
            const v = 96 + Math.floor(_wr() * 54);
            g.fillStyle = `rgb(${v},${v + 1},${v + 2})`;
            g.fillRect(_wr() * w, _wr() * h, 2, 2);
          }
          for (let y = 0; y < h; y += 64) {
            g.fillStyle = '#34383d'; g.fillRect(0, y, w, 3);
            g.fillStyle = 'rgba(24,22,18,0.22)'; g.fillRect(0, y + 3, w, 8);
          }
        });
        const wipPineTex = _wTex(128, 128, (g, w, h) => {
          g.fillStyle = '#25391e'; g.fillRect(0, 0, w, h);
          for (let k = 0; k < 2200; k++) {
            g.fillStyle = _wr() < 0.58 ? 'rgba(14,24,12,0.75)' : 'rgba(56,82,42,0.55)';
            g.fillRect(_wr() * w, _wr() * h, 3, 3);
          }
        });
        const wipFenceTex = _wTex(128, 128, (g, w, h) => {
          g.clearRect(0, 0, w, h);
          g.strokeStyle = 'rgba(20,24,28,0.88)'; g.lineWidth = 2.0;
          for (let i = -h; i < w + h; i += 14) {
            g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke();
            g.beginPath(); g.moveTo(i, h); g.lineTo(i + h, 0); g.stroke();
          }
          g.strokeStyle = 'rgba(140,148,158,0.65)'; g.lineWidth = 3.0;
          g.beginPath(); g.moveTo(0, 4); g.lineTo(w, 4); g.moveTo(0, h - 4); g.lineTo(w, h - 4); g.stroke();
        });
        const wipRiverTex = _wTex(256, 256, (g, w, h) => {
          const rg = g.createLinearGradient(0, 0, w, 0);
          rg.addColorStop(0.00, '#5c7c7e'); rg.addColorStop(0.08, '#2d5c62');
          rg.addColorStop(0.32, '#1d444c'); rg.addColorStop(0.50, '#183c44');
          rg.addColorStop(0.68, '#1d444c'); rg.addColorStop(0.92, '#2d5c62');
          rg.addColorStop(1.00, '#5c7c7e');
          g.fillStyle = rg; g.fillRect(0, 0, w, h);
          for (let k = 0; k < 340; k++) {
            const fx = _wr() * w, fy = _wr() * h;
            const edge = Math.abs(fx - w * 0.5) / (w * 0.5);
            g.fillStyle = edge > 0.78 ? 'rgba(210,232,235,0.28)' : 'rgba(130,185,192,0.13)';
            g.fillRect(fx, fy, 1.5 + _wr() * 3.5, 18 + _wr() * 44);
          }
        });

        // === UNIFIED SINGLE-SOURCE-OF-TRUTH HEIGHTFIELD TERRAIN ===
        const N = wipCircuitNodes.length;
        const brNodes = wipCircuitNodes.filter(n => n.bridge);
        const tunNodes = wipCircuitNodes.filter(n => n.tun);
        const bFirst = brNodes.length > 4 ? brNodes[0] : null;
        const bLast = brNodes.length > 4 ? brNodes[brNodes.length - 1] : null;
        const bLen = bFirst ? (Math.hypot(bLast.x - bFirst.x, bLast.z - bFirst.z) || 1) : 1;
        const btx = bFirst ? (bLast.x - bFirst.x) / bLen : 0;
        const btz = bFirst ? (bLast.z - bFirst.z) / bLen : 1;
        const tStartS = tunNodes.length > 4 ? tunNodes[0].s : -1;
        const tEndS = tunNodes.length > 4 ? tunNodes[tunNodes.length - 1].s : -1;
        const tSpan = Math.max(1, tEndS - tStartS);
        const ss = (t) => t <= 0 ? 0 : (t >= 1 ? 1 : t * t * (3 - 2 * t));
        const riverY = -46.0;

        // Spatial hash grid for fast O(1) road-distance queries
        const GCELL = 72;
        const roadGrid = new Map();
        const addToGrid = (n) => {
          const cx = Math.floor(n.x / GCELL), cz = Math.floor(n.z / GCELL);
          const key = cx + ',' + cz;
          let arr = roadGrid.get(key);
          if (!arr) { arr = []; roadGrid.set(key, arr); }
          arr.push(n);
        };
        for (let i = 0; i < N; i += 2) addToGrid(wipCircuitNodes[i]);

        const wipCliffTex = _wTex(512, 512, (g, w, h) => {
          g.fillStyle = '#5f5d57'; g.fillRect(0, 0, w, h);
          // Fine sedimentary slate strata bands (sharp horizontal layering)
          for (let y = 0; y < h; y += 3) {
            const band = Math.sin(y * 0.085) * 14 + Math.sin(y * 0.27) * 9 + (_wr() - 0.5) * 16;
            const shade = Math.max(46, Math.min(138, Math.floor(86 + band)));
            const warm = Math.floor((_wr() - 0.45) * 12);
            g.fillStyle = `rgb(${shade + warm},${shade + Math.floor(warm * 0.4)},${shade - 4})`;
            g.fillRect(0, y, w, 2 + Math.floor(_wr() * 3));
          }
          // Fine mineral rock grain for crisp close-up detail
          for (let k = 0; k < 14000; k++) {
            const gx = _wr() * w, gy = _wr() * h;
            const v = 42 + Math.floor(_wr() * 108);
            g.fillStyle = `rgba(${v},${v - 1},${v - 4},0.28)`;
            g.fillRect(gx, gy, 1 + _wr() * 2.2, 1 + _wr() * 2.2);
          }
          // Crisp horizontal bedding cracks
          for (let k = 0; k < 46; k++) {
            const fy = _wr() * h;
            g.strokeStyle = `rgba(18,18,20,${0.32 + _wr() * 0.36})`;
            g.lineWidth = 0.8 + _wr() * 1.4;
            g.beginPath(); g.moveTo(0, fy);
            for (let x = 16; x <= w; x += 16) g.lineTo(x, fy + (_wr() - 0.5) * 4.5);
            g.stroke();
          }
          // Subtle vertical fracture cracks & moisture streaks
          for (let k = 0; k < 95; k++) {
            const sx = _wr() * w, sy = _wr() * h;
            if (_wr() < 0.28) {
              g.fillStyle = `rgba(44,64,34,${0.18 + _wr() * 0.22})`;
              g.fillRect(sx, sy, 6 + _wr() * 18, 2 + _wr() * 4);
            } else {
              g.fillStyle = `rgba(24,25,28,${0.12 + _wr() * 0.18})`;
              g.fillRect(sx, sy, 1 + _wr() * 2.2, 18 + _wr() * 58);
            }
          }
        });

        const queryRoad = (wx, wz) => {
          const cx = Math.floor(wx / GCELL), cz = Math.floor(wz / GCELL);
          let bestRoadD = 1e9, bestRoad = null;
          let bestTunD = 1e9, bestTun = null;
          let fillSum = 0, fillW = 0;
          for (let dx = -1; dx <= 1; dx++) {
            for (let dz = -1; dz <= 1; dz++) {
              const arr = roadGrid.get((cx + dx) + ',' + (cz + dz));
              if (!arr) continue;
              for (let k = 0; k < arr.length; k++) {
                const rn = arr[k];
                const d2 = (wx - rn.x) * (wx - rn.x) + (wz - rn.z) * (wz - rn.z);
                if (rn.tun) {
                  const d = Math.sqrt(d2);
                  if (d < bestTunD) { bestTunD = d; bestTun = rn; }
                } else if (!rn.bridge) {
                  const d = Math.sqrt(d2);
                  if (d < bestRoadD) { bestRoadD = d; bestRoad = rn; }
                  if (d < 46.0) {
                    const hw = rn.w * 0.5;
                    const lat = (wx - rn.x) * rn.nx + (wz - rn.z) * rn.nz;
                    const ry = rn.y + Math.max(-hw, Math.min(hw, lat)) * rn.bank - 0.72;
                    const w = 1.0 / (d2 + 18.0);
                    fillSum += w * ry; fillW += w;
                  }
                }
              }
            }
          }
          return { bestRoadD, bestRoad, bestTunD, bestTun, fillY: fillW > 0 ? fillSum / fillW : 0 };
        };

        // Single height function used by terrain, river, bridge piers, trees & canyon boulders
        const sampleTerrainH = (wx, wz) => {
          const q = queryRoad(wx, wz);
          const n1 = Math.sin(wx * 0.0045 + wz * 0.0033) * 14.0;
          const n2 = Math.cos(wx * 0.0092 - wz * 0.0071) * 7.5;
          const n3 = Math.sin(wx * 0.021 + wz * 0.017) * 2.8;
          let h = 1.2 + ss((wz - 180.0) / 360.0) * 22.0 + n1 + n2 + n3;

          // Deep dramatic gorge valley carved smoothly along the 820m bridge span
          if (bFirst) {
            const dx = wx - bFirst.x, dz = wz - bFirst.z;
            const along = dx * btx + dz * btz;
            if (along > -65 && along < bLen + 65) {
              const lat = -dx * btz + dz * btx;
              const aLat = Math.abs(lat);
              const uB = Math.max(0, Math.min(1, along / bLen));
              const eFade = Math.min(1, Math.sin(uB * Math.PI) / 0.22);
              const crag = Math.sin(along * 0.032 + lat * 0.018) * 5.2 + Math.cos(along * 0.072 - lat * 0.038) * 2.6;
              if (lat < -28) {
                const ridgeW = ss((-lat - 32) / 50) * ss((320 + lat) / 110);
                h += (ridgeW * 86.0 + crag * ridgeW) * (0.45 + 0.55 * eFade);
              }
              if (aLat < 98) {
                const vFade = aLat <= 24 ? 1.0 : ss((98 - aLat) / 74);
                const gDepth = vFade * eFade;
                const bed = -48.5 + n3 * 0.45 + (aLat > 26 ? crag * 0.35 : 0);
                h = h * (1.0 - gDepth) + bed * gDepth;
              }
            }
          }

          // Smooth continuous dome mountain cradling the tunnel (no razor-cut portals!)
          if (q.bestTun && tStartS >= 0) {
            const uT = (q.bestTun.s - tStartS) / tSpan;
            const alongBell = Math.sin(Math.max(0, Math.min(1, uT)) * Math.PI);
            const crossW = ss((92.0 - q.bestTunD) / 68.0);
            const edgeDrop = ss(uT / 0.14) * ss((1.0 - uT) / 0.14);
            const mPeak = q.bestTun.y + 9.5 + 30.0 * Math.pow(alongBell, 0.85) + n2 * 0.35;
            const blend = crossW * (0.35 + 0.65 * edgeDrop);
            h = h * (1.0 - blend) + Math.max(h, mPeak) * blend;
          }

          // Soft embankment blend beneath roads
          if (q.bestRoad && q.bestRoadD < 44.0) {
            const hw = q.bestRoad.w * 0.5;
            const flatW = q.bestRoadD <= hw + 4.0 ? 1.0 : ss((44.0 - q.bestRoadD) / (44.0 - (hw + 4.0)));
            h = h * (1.0 - flatW) + q.fillY * flatW;
          }
          return h;
        };

        // Tighter, higher-resolution unified heightfield (2160x2160m, 220x220 -> ~9.8m cells)
        const TSIZE = 2160, TSEG = 220, TCX = 820, TCZ = 860;
        const gStep = TSIZE / TSEG;
        const tGeo = new THREE.PlaneGeometry(TSIZE, TSIZE, TSEG, TSEG);
        tGeo.rotateX(-Math.PI * 0.5);
        const tp = tGeo.attributes.position;
        const tCols = new Float32Array(tp.count * 3);
        const tHeights = new Float32Array(tp.count);
        const minClamp = new Float32Array(tp.count);
        minClamp.fill(1e9);
        const locked = new Uint8Array(tp.count);
        for (let vi = 0; vi < tp.count; vi++) {
          const wx = tp.getX(vi) + TCX;
          const wz = tp.getZ(vi) + TCZ;
          tHeights[vi] = sampleTerrainH(wx, wz);
        }
        // Smooth quadratic cut-slope clamp feathered out to 36m (ZERO jagged steps, 0% clipping!)
        const clampR = 36.0;
        for (let i = 0; i < N; i++) {
          const rn = wipCircuitNodes[i];
          if (rn.tun || rn.bridge) continue;
          const hw = rn.w * 0.5;
          const reach = hw + clampR;
          const ix0 = Math.max(0, Math.floor((rn.x - reach - (TCX - TSIZE * 0.5)) / gStep));
          const ix1 = Math.min(TSEG, Math.ceil((rn.x + reach - (TCX - TSIZE * 0.5)) / gStep));
          const iz0 = Math.max(0, Math.floor((rn.z - reach - (TCZ - TSIZE * 0.5)) / gStep));
          const iz1 = Math.min(TSEG, Math.ceil((rn.z + reach - (TCZ - TSIZE * 0.5)) / gStep));
          for (let iz = iz0; iz <= iz1; iz++) {
            const wz = TCZ - TSIZE * 0.5 + iz * gStep;
            for (let ix = ix0; ix <= ix1; ix++) {
              const wx = TCX - TSIZE * 0.5 + ix * gStep;
              const dx = wx - rn.x, dz = wz - rn.z;
              const d = Math.hypot(dx, dz);
              if (d > reach) continue;
              const lat = dx * rn.nx + dz * rn.nz;
              const latCl = Math.max(-hw - 1.5, Math.min(hw + 1.5, lat));
              const ry = rn.y + latCl * rn.bank;
              const vIdx = iz * (TSEG + 1) + ix;
              if (d <= hw + 4.8) {
                const cap = ry - 0.68;
                if (cap < minClamp[vIdx]) minClamp[vIdx] = cap;
                locked[vIdx] = 1;
              } else {
                const t = (d - (hw + 4.8)) / (clampR - 4.8);
                const cap = ry - 0.68 + t * t * 18.0 + t * 5.0;
                if (cap < minClamp[vIdx]) minClamp[vIdx] = cap;
              }
            }
          }
        }
        for (let vi = 0; vi < tp.count; vi++) {
          if (tHeights[vi] > minClamp[vi]) tHeights[vi] = minClamp[vi];
        }
        // 2-pass gentle Laplacian smoothing on non-road vertices so hillsides flow naturally
        const smTmp = new Float32Array(tp.count);
        for (let pass = 0; pass < 2; pass++) {
          smTmp.set(tHeights);
          for (let iz = 1; iz < TSEG; iz++) {
            for (let ix = 1; ix < TSEG; ix++) {
              const vIdx = iz * (TSEG + 1) + ix;
              if (locked[vIdx]) continue;
              const avg = (tHeights[vIdx - 1] + tHeights[vIdx + 1] + tHeights[vIdx - (TSEG + 1)] + tHeights[vIdx + (TSEG + 1)]) * 0.25;
              let nh = tHeights[vIdx] * 0.5 + avg * 0.5;
              if (nh > minClamp[vIdx]) nh = minClamp[vIdx];
              smTmp[vIdx] = nh;
            }
          }
          tHeights.set(smTmp);
        }
        for (let vi = 0; vi < tp.count; vi++) {
          if (locked[vi] && tHeights[vi] > minClamp[vi]) tHeights[vi] = minClamp[vi];
          tp.setY(vi, tHeights[vi]);
        }

        // Slope-aware vertex colors on grass mesh
        tGeo.computeVertexNormals();
        const tn = tGeo.attributes.normal;
        for (let vi = 0; vi < tp.count; vi++) {
          const wx = tp.getX(vi) + TCX, wz = tp.getZ(vi) + TCZ;
          const hy = tHeights[vi];
          const vn = 0.90 + 0.10 * Math.sin(wx * 0.015 - wz * 0.012);
          let cr, cg, cb;
          if (hy > 58.0) {
            cr = 0.20 * vn; cg = 0.30 * vn; cb = 0.17 * vn;
          } else if (hy > 24.0) {
            cr = 0.24 * vn; cg = 0.35 * vn; cb = 0.19 * vn;
          } else {
            cr = 0.27 * vn; cg = 0.38 * vn; cb = 0.21 * vn;
          }
          tCols[vi * 3] = cr; tCols[vi * 3 + 1] = cg; tCols[vi * 3 + 2] = cb;
        }
        // Partition triangles into grass (on tGeo) vs steep rock cliff (dedicated cliffGeo with crisp horizontal strata UVs!)
        // Zero overlap between the two meshes -> 0% Z-fighting!
        const rawIdx = tGeo.index.array;
        const grassIdx = [];
        const cliffPos = [], cliffUv = [], cliffCol = [];
        for (let i = 0; i < rawIdx.length; i += 3) {
          const a = rawIdx[i], b = rawIdx[i + 1], c = rawIdx[i + 2];
          const cx = (tp.getX(a) + tp.getX(b) + tp.getX(c)) / 3 + TCX;
          const cz = (tp.getZ(a) + tp.getZ(b) + tp.getZ(c)) / 3 + TCZ;
          const q = queryRoad(cx, cz);
          if (q.bestTun && q.bestTunD < q.bestTun.w * 0.5 + 2.6) {
            const minH = Math.min(tHeights[a], tHeights[b], tHeights[c]);
            const maxH = Math.max(tHeights[a], tHeights[b], tHeights[c]);
            if (minH < q.bestTun.y + 6.6 && maxH > q.bestTun.y - 0.5) continue;
          }
          const avgNy = (tn.getY(a) + tn.getY(b) + tn.getY(c)) / 3;
          const avgY = (tHeights[a] + tHeights[b] + tHeights[c]) / 3;
          if (avgNy < 0.78 || avgY < -6.0) {
            const fnx = (tn.getX(a) + tn.getX(b) + tn.getX(c)) / 3;
            const fnz = (tn.getZ(a) + tn.getZ(b) + tn.getZ(c)) / 3;
            const useX = Math.abs(fnz) >= Math.abs(fnx);
            for (const vi of [a, b, c]) {
              const vx = tp.getX(vi), vy = tHeights[vi], vz = tp.getZ(vi);
              const wx = vx + TCX, wz = vz + TCZ;
              cliffPos.push(wx, vy, wz);
              cliffUv.push((useX ? wx : wz) * 0.028, vy * 0.042);
              const strata = 0.88 + 0.12 * Math.sin(vy * 0.36 + wx * 0.014);
              const wet = vy < -38.0 ? 0.62 : 1.0;
              cliffCol.push(0.96 * strata * wet, 0.94 * strata * wet, 0.90 * strata * wet);
            }
          } else {
            grassIdx.push(a, b, c);
          }
        }
        tGeo.setIndex(grassIdx);
        tGeo.setAttribute('color', new THREE.BufferAttribute(tCols, 3));
        const tMesh = new THREE.Mesh(tGeo, new THREE.MeshLambertMaterial({ map: gTex, vertexColors: true, side: THREE.DoubleSide }));
        tMesh.position.set(TCX, 0, TCZ);
        tMesh.receiveShadow = true;
        wipCircuitWorldGroup.add(tMesh);

        if (cliffPos.length > 0) {
          const cliffGeo = new THREE.BufferGeometry();
          cliffGeo.setAttribute('position', new THREE.Float32BufferAttribute(cliffPos, 3));
          cliffGeo.setAttribute('uv', new THREE.Float32BufferAttribute(cliffUv, 2));
          cliffGeo.setAttribute('color', new THREE.Float32BufferAttribute(cliffCol, 3));
          cliffGeo.computeVertexNormals();
          const cliffMesh = new THREE.Mesh(cliffGeo, new THREE.MeshLambertMaterial({ map: wipCliffTex, vertexColors: true, side: THREE.DoubleSide }));
          cliffMesh.receiveShadow = true;
          wipCircuitWorldGroup.add(cliffMesh);
        }

        // 4 outer horizon skirt strips strictly OUTSIDE the heightfield so the gorge stays 100% open!
        const skirtMat = new THREE.MeshLambertMaterial({ color: 0x324628 });
        const HSIZE = TSIZE * 0.5, PAD = 2800;
        const skirtSpecs = [
          [TSIZE + PAD * 2, PAD, TCX, TCZ - HSIZE - PAD * 0.5],
          [TSIZE + PAD * 2, PAD, TCX, TCZ + HSIZE + PAD * 0.5],
          [PAD, TSIZE, TCX - HSIZE - PAD * 0.5, TCZ],
          [PAD, TSIZE, TCX + HSIZE + PAD * 0.5, TCZ]
        ];
        skirtSpecs.forEach(([sw, sd, sx, sz]) => {
          const sk = new THREE.Mesh(new THREE.PlaneGeometry(sw, sd), skirtMat);
          sk.rotation.x = -Math.PI * 0.5;
          sk.position.set(sx, -2.5, sz);
          wipCircuitWorldGroup.add(sk);
        });

        // Rich canyon boulder clusters & rock outcrops grounded strictly into sampleTerrainH along the gorge
        if (bFirst) {
          const bMats = [
            new THREE.MeshLambertMaterial({ map: wipCliffTex, color: 0x8d8980 }),
            new THREE.MeshLambertMaterial({ map: wipCliffTex, color: 0x6c716a }),
            new THREE.MeshLambertMaterial({ map: wipCliffTex, color: 0x9b958b })
          ];
          const boulderGeo = new THREE.DodecahedronGeometry(1.0, 1);
          for (let i = 28; i < brNodes.length - 32; i += 7) {
            const bn = brNodes[i];
            for (const sgn of [-1, 1]) {
              const seed = i * 37 + (sgn > 0 ? 13 : 5);
              // Primary large riverside boulder
              const off1 = 18.0 + (seed % 26);
              const bx1 = bn.x + bn.nx * sgn * off1;
              const bz1 = bn.z + bn.nz * sgn * off1;
              const by1 = sampleTerrainH(bx1, bz1);
              if (by1 <= riverY + 28.0) {
                const rx = 4.2 + (seed % 6) * 1.4;
                const ry = 2.8 + (seed % 5) * 1.1;
                const rz = 3.8 + ((seed >> 2) % 6) * 1.3;
                const bm = new THREE.Mesh(boulderGeo, bMats[seed % 3]);
                bm.scale.set(rx, ry, rz);
                bm.position.set(bx1, by1 + ry * 0.30 - 0.9, bz1);
                bm.rotation.set((seed % 7) * 0.25, (seed % 13) * 0.45, (seed % 5) * 0.2);
                wipCircuitWorldGroup.add(bm);
              }
              // Secondary rock outcrop / lower canyon bank stone
              if (seed % 2 === 0) {
                const off2 = 42.0 + (seed % 24);
                const bx2 = bn.x + bn.nx * sgn * off2;
                const bz2 = bn.z + bn.nz * sgn * off2;
                const by2 = sampleTerrainH(bx2, bz2);
                if (by2 <= riverY + 46.0) {
                  const rx = 6.5 + (seed % 5) * 2.0;
                  const ry = 4.5 + (seed % 4) * 1.8;
                  const rz = 5.5 + ((seed >> 1) % 5) * 1.8;
                  const bm2 = new THREE.Mesh(boulderGeo, bMats[(seed + 1) % 3]);
                  bm2.scale.set(rx, ry, rz);
                  bm2.position.set(bx2, by2 + ry * 0.22 - 1.8, bz2);
                  bm2.rotation.set((seed % 9) * 0.22, (seed % 11) * 0.55, 0);
                  wipCircuitWorldGroup.add(bm2);
                }
              }
            }
          }
        }

        // === ROAD, LINES, KERBS, VERGE, GUARDRAIL, CATCH FENCE, TUNNEL, KARUSSELL & BRIDGE DECK ===
        const asphPos = [], asphUv = [], asphIdx = [];
        const linePos = [], lineIdx = [];
        const kerbPos = [], kerbCol = [], kerbIdx = [];
        const RAIL_OFF = 3.6;
        const vergePos = [], vergeUv = [], vergeIdx = [];
        const railPos = [], railUv = [], railIdx = [];
        const fencePos = [], fenceUv = [], fenceIdx = [];
        const tunWallPos = [], tunWallUv = [], tunWallIdx = [];
        const tunCeilPos = [], tunCeilUv = [], tunCeilIdx = [];
        const brDeckPos = [], brDeckUv = [], brDeckIdx = [];
        const karPos = [], karUv = [], karIdx = [];
        let av = 0, lv = 0, kv = 0, vv = 0, rv = 0, fv = 0, twv = 0, tcv = 0, bdv = 0, kav = 0;

        for (let i = 0; i < N - 1; i++) {
          const n0 = wipCircuitNodes[i], n1 = wipCircuitNodes[i + 1];
          const hw0 = n0.w * 0.5, hw1 = n1.w * 0.5;

          asphPos.push(
            n0.x - n0.nx * hw0, n0.y - hw0 * n0.bank, n0.z - n0.nz * hw0,
            n0.x + n0.nx * hw0, n0.y + hw0 * n0.bank, n0.z + n0.nz * hw0,
            n1.x - n1.nx * hw1, n1.y - hw1 * n1.bank, n1.z - n1.nz * hw1,
            n1.x + n1.nx * hw1, n1.y + hw1 * n1.bank, n1.z + n1.nz * hw1
          );
          asphUv.push(0, n0.s * 0.08, 1, n0.s * 0.08, 0, n1.s * 0.08, 1, n1.s * 0.08);
          asphIdx.push(av, av + 1, av + 2, av + 1, av + 3, av + 2);
          av += 4;

          if (n0.karussell && n1.karussell) {
            const kIn0 = hw0 - 0.15, kOut0 = -hw0 + 2.2;
            const kIn1 = hw1 - 0.15, kOut1 = -hw1 + 2.2;
            karPos.push(
              n0.x + n0.nx * kOut0, n0.y + kOut0 * n0.bank + 0.024, n0.z + n0.nz * kOut0,
              n0.x + n0.nx * kIn0,  n0.y + kIn0  * n0.bank + 0.024, n0.z + n0.nz * kIn0,
              n1.x + n1.nx * kOut1, n1.y + kOut1 * n1.bank + 0.024, n1.z + n1.nz * kOut1,
              n1.x + n1.nx * kIn1,  n1.y + kIn1  * n1.bank + 0.024, n1.z + n1.nz * kIn1
            );
            karUv.push(0, n0.s * 0.18, 1, n0.s * 0.18, 0, n1.s * 0.18, 1, n1.s * 0.18);
            karIdx.push(kav, kav + 1, kav + 2, kav + 1, kav + 3, kav + 2);
            kav += 4;
          }

          for (const sgn of [-1, 1]) {
            const o0 = sgn * (hw0 - 0.35), o1 = sgn * (hw1 - 0.35), wL = 0.16;
            linePos.push(
              n0.x + n0.nx * (o0 - wL), n0.y + o0 * n0.bank + 0.028, n0.z + n0.nz * (o0 - wL),
              n0.x + n0.nx * (o0 + wL), n0.y + o0 * n0.bank + 0.028, n0.z + n0.nz * (o0 + wL),
              n1.x + n1.nx * (o1 - wL), n1.y + o1 * n1.bank + 0.028, n1.z + n1.nz * (o1 - wL),
              n1.x + n1.nx * (o1 + wL), n1.y + o1 * n1.bank + 0.028, n1.z + n1.nz * (o1 + wL)
            );
            lineIdx.push(lv, lv + 1, lv + 2, lv + 1, lv + 3, lv + 2);
            lv += 4;
          }

          if (Math.abs(n0.kap) > 0.0022 && !n0.tun) {
            const isRed = Math.floor(n0.s / 2.2) % 2 === 0;
            const cr = isRed ? 0.56 : 0.74, cg = isRed ? 0.15 : 0.73, cb = isRed ? 0.14 : 0.70;
            for (const sgn of [-1, 1]) {
              const i0 = sgn * (hw0 - 0.25), o0 = sgn * (hw0 + 0.95);
              const i1 = sgn * (hw1 - 0.25), o1 = sgn * (hw1 + 0.95);
              kerbPos.push(
                n0.x + n0.nx * i0, n0.y + i0 * n0.bank + 0.035, n0.z + n0.nz * i0,
                n0.x + n0.nx * o0, n0.y + o0 * n0.bank + 0.052, n0.z + n0.nz * o0,
                n1.x + n1.nx * i1, n1.y + i1 * n1.bank + 0.035, n1.z + n1.nz * i1,
                n1.x + n1.nx * o1, n1.y + o1 * n1.bank + 0.052, n1.z + n1.nz * o1
              );
              for (let k = 0; k < 4; k++) kerbCol.push(cr, cg, cb);
              if (sgn > 0) kerbIdx.push(kv, kv + 1, kv + 2, kv + 1, kv + 3, kv + 2);
              else kerbIdx.push(kv, kv + 2, kv + 1, kv + 1, kv + 2, kv + 3);
              kv += 4;
            }
          }

          if (n0.bridge || n1.bridge) {
            const bw0 = hw0 + 0.72, bw1 = hw1 + 0.72, dDepth = 1.65;
            for (const sgn of [-1, 1]) {
              const bx0 = n0.x + n0.nx * sgn * bw0, bz0 = n0.z + n0.nz * sgn * bw0;
              const bx1 = n1.x + n1.nx * sgn * bw1, bz1 = n1.z + n1.nz * sgn * bw1;
              brDeckPos.push(
                bx0, n0.y + 0.18, bz0, bx0, n0.y - dDepth, bz0,
                bx1, n1.y + 0.18, bz1, bx1, n1.y - dDepth, bz1
              );
              brDeckUv.push(n0.s * 0.12, 0, n0.s * 0.12, 1, n1.s * 0.12, 0, n1.s * 0.12, 1);
              if (sgn > 0) brDeckIdx.push(bdv, bdv + 1, bdv + 2, bdv + 1, bdv + 3, bdv + 2);
              else brDeckIdx.push(bdv, bdv + 2, bdv + 1, bdv + 1, bdv + 2, bdv + 3);
              bdv += 4;
            }
            brDeckPos.push(
              n0.x - n0.nx * bw0, n0.y - dDepth, n0.z - n0.nz * bw0,
              n0.x + n0.nx * bw0, n0.y - dDepth, n0.z + n0.nz * bw0,
              n1.x - n1.nx * bw1, n1.y - dDepth, n1.z - n1.nz * bw1,
              n1.x + n1.nx * bw1, n1.y - dDepth, n1.z + n1.nz * bw1
            );
            brDeckUv.push(0, n0.s * 0.08, 1, n0.s * 0.08, 0, n1.s * 0.08, 1, n1.s * 0.08);
            brDeckIdx.push(bdv, bdv + 2, bdv + 1, bdv + 1, bdv + 2, bdv + 3);
            bdv += 4;
          }

          for (const sgn of [-1, 1]) {
            if (!n0.bridge && !n1.bridge) {
              const vOff = n0.tun ? 0.85 : (n0.noGrass ? 0.55 : RAIL_OFF);
              const vOff1 = n1.tun ? 0.85 : (n1.noGrass ? 0.55 : RAIL_OFF);
              const vi0 = sgn * hw0, vo0 = sgn * (hw0 + vOff);
              const vi1 = sgn * hw1, vo1 = sgn * (hw1 + vOff1);
              vergePos.push(
                n0.x + n0.nx * vi0, n0.y + vi0 * n0.bank - 0.02, n0.z + n0.nz * vi0,
                n0.x + n0.nx * vo0, n0.y + vo0 * n0.bank - 0.14, n0.z + n0.nz * vo0,
                n1.x + n1.nx * vi1, n1.y + vi1 * n1.bank - 0.02, n1.z + n1.nz * vi1,
                n1.x + n1.nx * vo1, n1.y + vo1 * n1.bank - 0.14, n1.z + n1.nz * vo1
              );
              vergeUv.push(0, n0.s / 6, 1, n0.s / 6, 0, n1.s / 6, 1, n1.s / 6);
              if (sgn > 0) vergeIdx.push(vv, vv + 1, vv + 2, vv + 1, vv + 3, vv + 2);
              else vergeIdx.push(vv, vv + 2, vv + 1, vv + 1, vv + 2, vv + 3);
              vv += 4;
            }
            if (!n0.tun && !n1.tun) {
              const rOff0 = n0.noGrass ? 0.55 : RAIL_OFF;
              const rOff1 = n1.noGrass ? 0.55 : RAIL_OFF;
              const gOff0 = sgn * (hw0 + rOff0), gOff1 = sgn * (hw1 + rOff1);
              for (const [yBot, yTop] of [[0.16, 0.66], [0.68, 1.18]]) {
                railPos.push(
                  n0.x + n0.nx * gOff0, n0.y + gOff0 * n0.bank + yBot, n0.z + n0.nz * gOff0,
                  n0.x + n0.nx * gOff0, n0.y + gOff0 * n0.bank + yTop, n0.z + n0.nz * gOff0,
                  n1.x + n1.nx * gOff1, n1.y + gOff1 * n1.bank + yBot, n1.z + n1.nz * gOff1,
                  n1.x + n1.nx * gOff1, n1.y + gOff1 * n1.bank + yTop, n1.z + n1.nz * gOff1
                );
                railUv.push(n0.s / 4, 0, n0.s / 4, 1, n1.s / 4, 0, n1.s / 4, 1);
                if (sgn > 0) railIdx.push(rv, rv + 1, rv + 2, rv + 1, rv + 3, rv + 2);
                else railIdx.push(rv, rv + 2, rv + 1, rv + 1, rv + 2, rv + 3);
                rv += 4;
              }
              const fOff0 = sgn * (hw0 + rOff0 + 0.14), fOff1 = sgn * (hw1 + rOff1 + 0.14);
              fencePos.push(
                n0.x + n0.nx * fOff0, n0.y + fOff0 * n0.bank + 1.18, n0.z + n0.nz * fOff0,
                n0.x + n0.nx * fOff0, n0.y + fOff0 * n0.bank + 3.25, n0.z + n0.nz * fOff0,
                n1.x + n1.nx * fOff1, n1.y + fOff1 * n1.bank + 1.18, n1.z + n1.nz * fOff1,
                n1.x + n1.nx * fOff1, n1.y + fOff1 * n1.bank + 3.25, n1.z + n1.nz * fOff1
              );
              fenceUv.push(n0.s / 3, 0, n0.s / 3, 1, n1.s / 3, 0, n1.s / 3, 1);
              if (sgn > 0) fenceIdx.push(fv, fv + 1, fv + 2, fv + 1, fv + 3, fv + 2);
              else fenceIdx.push(fv, fv + 2, fv + 1, fv + 1, fv + 2, fv + 3);
              fv += 4;
            }
          }

          if (n0.tun && n1.tun) {
            const wOff0 = hw0 + 0.85, wOff1 = hw1 + 0.85;
            const tH = 5.6, crown = 0.55;
            for (const sgn of [-1, 1]) {
              const ox0 = n0.x + n0.nx * sgn * wOff0, oz0 = n0.z + n0.nz * sgn * wOff0;
              const ox1 = n1.x + n1.nx * sgn * wOff1, oz1 = n1.z + n1.nz * sgn * wOff1;
              tunWallPos.push(ox0, n0.y - 0.15, oz0, ox0, n0.y + tH, oz0, ox1, n1.y - 0.15, oz1, ox1, n1.y + tH, oz1);
              tunWallUv.push(n0.s * 0.12, 0, n0.s * 0.12, 1, n1.s * 0.12, 0, n1.s * 0.12, 1);
              if (sgn < 0) tunWallIdx.push(twv, twv + 1, twv + 2, twv + 1, twv + 3, twv + 2);
              else tunWallIdx.push(twv, twv + 2, twv + 1, twv + 1, twv + 2, twv + 3);
              twv += 4;
            }
            const lx0 = n0.x - n0.nx * wOff0, lz0 = n0.z - n0.nz * wOff0;
            const rx0 = n0.x + n0.nx * wOff0, rz0 = n0.z + n0.nz * wOff0;
            const lx1 = n1.x - n1.nx * wOff1, lz1 = n1.z - n1.nz * wOff1;
            const rx1 = n1.x + n1.nx * wOff1, rz1 = n1.z + n1.nz * wOff1;
            tunCeilPos.push(
              lx0, n0.y + tH, lz0, n0.x, n0.y + tH + crown, n0.z,
              lx1, n1.y + tH, lz1, n1.x, n1.y + tH + crown, n1.z,
              n0.x, n0.y + tH + crown, n0.z, rx0, n0.y + tH, rz0,
              n1.x, n1.y + tH + crown, n1.z, rx1, n1.y + tH, rz1
            );
            tunCeilUv.push(0, n0.s * 0.1, 0.5, n0.s * 0.1, 0, n1.s * 0.1, 0.5, n1.s * 0.1,
                           0.5, n0.s * 0.1, 1, n0.s * 0.1, 0.5, n1.s * 0.1, 1, n1.s * 0.1);
            tunCeilIdx.push(tcv, tcv + 2, tcv + 1, tcv + 1, tcv + 2, tcv + 3,
                            tcv + 4, tcv + 6, tcv + 5, tcv + 5, tcv + 6, tcv + 7);
            tcv += 8;
          }
        }

        const addWipMesh = (pos, idx, mat, uv, col) => {
          if (!pos.length) return null;
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
          if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
          if (col) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
          g.setIndex(idx);
          g.computeVertexNormals();
          const m = new THREE.Mesh(g, mat);
          m.receiveShadow = true;
          wipCircuitWorldGroup.add(m);
          return m;
        };

        addWipMesh(asphPos, asphIdx, new THREE.MeshStandardMaterial({ map: roadTex, bumpMap: roadBumpTex, bumpScale: 0.04, roughness: 0.88, metalness: 0.03, side: THREE.DoubleSide }), asphUv);
        addWipMesh(linePos, lineIdx, new THREE.MeshBasicMaterial({ color: 0xd8dde4, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
        addWipMesh(kerbPos, kerbIdx, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), null, kerbCol);
        addWipMesh(vergePos, vergeIdx, new THREE.MeshLambertMaterial({ map: wipVergeTex, color: 0x5c734e, side: THREE.DoubleSide }), vergeUv);
        addWipMesh(railPos, railIdx, new THREE.MeshStandardMaterial({ map: wipArmcoTex, bumpMap: wipArmcoTex, bumpScale: 0.03, color: 0xd0d6de, roughness: 0.38, metalness: 0.62, side: THREE.DoubleSide }), railUv);
        addWipMesh(fencePos, fenceIdx, new THREE.MeshLambertMaterial({ map: wipFenceTex, transparent: true, opacity: 0.78, depthWrite: false, side: THREE.DoubleSide }), fenceUv);
        addWipMesh(tunWallPos, tunWallIdx, new THREE.MeshLambertMaterial({ map: wipConcTex, side: THREE.DoubleSide }), tunWallUv);
        addWipMesh(tunCeilPos, tunCeilIdx, new THREE.MeshLambertMaterial({ map: wipConcTex, color: 0x4b4f56, side: THREE.DoubleSide }), tunCeilUv);
        addWipMesh(brDeckPos, brDeckIdx, new THREE.MeshLambertMaterial({ map: wipConcTex, color: 0x8e939a, side: THREE.DoubleSide }), brDeckUv);
        addWipMesh(karPos, karIdx, new THREE.MeshStandardMaterial({ map: wipConcTex, color: 0xa4a6a8, roughness: 0.92, metalness: 0.02, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2, side: THREE.DoubleSide }), karUv);

        // === BRIDGE RIVER, PIERS, H-TOWERS, CABLES & ABUTMENTS (grounded to sampleTerrainH!) ===
        if (brNodes.length > 4) {
          const brMat = new THREE.MeshLambertMaterial({ map: wipConcTex, color: 0x9aa0a6 });
          const cabMat = new THREE.MeshBasicMaterial({ color: 0x3b424c });
          const brYaw = Math.atan2(bFirst.tx, bFirst.tz);
          // Concrete abutments anchoring both bridge ends into the terrain
          [bFirst, bLast].forEach((an, aIdx) => {
            const dir = aIdx === 0 ? -1 : 1;
            const abH = Math.max(10, an.y - sampleTerrainH(an.x + an.tx * dir * 4, an.z + an.tz * dir * 4) + 6);
            const ab = new THREE.Mesh(new THREE.BoxGeometry(an.w + 5.2, abH, 8.0), brMat);
            ab.position.set(an.x + an.tx * dir * 3.0, an.y - abH * 0.5 - 0.1, an.z + an.tz * dir * 3.0);
            ab.rotation.y = brYaw;
            wipCircuitWorldGroup.add(ab);
            for (const sgn of [-1, 1]) {
              const post = new THREE.Mesh(new THREE.BoxGeometry(1.4, 3.6, 2.0), brMat);
              post.position.set(an.x + an.nx * sgn * (an.w * 0.5 + 1.2), an.y + 1.6, an.z + an.nz * sgn * (an.w * 0.5 + 1.2));
              post.rotation.y = brYaw;
              wipCircuitWorldGroup.add(post);
            }
          });
          // Piers every ~82m reaching strictly to actual ground height
          for (let i = 0; i < brNodes.length; i += 41) {
            const bn = brNodes[i];
            for (const sgn of [-1, 1]) {
              const px = bn.x + bn.nx * sgn * (bn.w * 0.5 - 0.8);
              const pz = bn.z + bn.nz * sgn * (bn.w * 0.5 - 0.8);
              const botY = sampleTerrainH(px, pz) - 2.5;
              const pH = Math.max(3.0, (bn.y - 1.4) - botY);
              const pier = new THREE.Mesh(new THREE.BoxGeometry(2.4, pH, 2.8), brMat);
              pier.position.set(px, botY + pH * 0.5, pz);
              pier.rotation.y = brYaw;
              wipCircuitWorldGroup.add(pier);
            }
          }
          // Twin suspension H-towers + cables + hangers
          const tIdxA = Math.round(brNodes.length * 0.12);
          const tIdxB = Math.round(brNodes.length * 0.88);
          const towerTopY = Math.max(brNodes[tIdxA].y, brNodes[tIdxB].y) + 46.0;
          [brNodes[tIdxA], brNodes[tIdxB]].forEach(tn => {
            const legOff = tn.w * 0.5 + 1.2;
            for (const sgn of [-1, 1]) {
              const lx = tn.x + tn.nx * sgn * legOff, lz = tn.z + tn.nz * sgn * legOff;
              const botY = sampleTerrainH(lx, lz) - 2.5;
              const legH = towerTopY - botY;
              const leg = new THREE.Mesh(new THREE.BoxGeometry(2.6, legH, 3.4), brMat);
              leg.position.set(lx, botY + legH * 0.5, lz);
              leg.rotation.y = brYaw;
              wipCircuitWorldGroup.add(leg);
            }
            for (const cy of [tn.y + 18.0, towerTopY - 3.5]) {
              const beam = new THREE.Mesh(new THREE.BoxGeometry(legOff * 2 + 2.2, 2.6, 2.4), brMat);
              beam.position.set(tn.x, cy, tn.z);
              beam.rotation.y = brYaw;
              wipCircuitWorldGroup.add(beam);
            }
          });
          const cPtsL = [], cPtsR = [];
          const spanLen = brNodes[tIdxB].s - brNodes[tIdxA].s;
          for (let i = tIdxA; i <= tIdxB; i += 4) {
            const bn = brNodes[i];
            const u = (bn.s - brNodes[tIdxA].s) / Math.max(1, spanLen);
            const sagY = towerTopY - 32.0 * 4.0 * u * (1.0 - u);
            const cOff = bn.w * 0.5 + 1.2;
            cPtsL.push(new THREE.Vector3(bn.x - bn.nx * cOff, sagY, bn.z - bn.nz * cOff));
            cPtsR.push(new THREE.Vector3(bn.x + bn.nx * cOff, sagY, bn.z + bn.nz * cOff));
            if ((i - tIdxA) % 12 === 0 && i > tIdxA && i < tIdxB) {
              const hH = Math.max(1.0, sagY - bn.y);
              for (const sgn of [-1, 1]) {
                const hg = new THREE.Mesh(new THREE.BoxGeometry(0.18, hH, 0.18), cabMat);
                hg.position.set(bn.x + bn.nx * sgn * cOff, bn.y + hH * 0.5, bn.z + bn.nz * sgn * cOff);
                wipCircuitWorldGroup.add(hg);
              }
            }
          }
          [cPtsL, cPtsR].forEach(pts => {
            const geo = new THREE.BufferGeometry().setFromPoints(pts);
            wipCircuitWorldGroup.add(new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0x3b424c })));
          });

          // Winding river mesh strictly inside the gorge trough (y = -46.0m)
          const rPos = [], rUv = [], rIdx = [];
          let rvi = 0;
          for (let i = 36; i < brNodes.length - 40; i += 4) {
            const b0 = brNodes[i], b1 = brNodes[Math.min(brNodes.length - 1, i + 4)];
            const wR = 26.0;
            rPos.push(
              b0.x - b0.nx * wR, riverY, b0.z - b0.nz * wR,
              b0.x + b0.nx * wR, riverY, b0.z + b0.nz * wR,
              b1.x - b1.nx * wR, riverY, b1.z - b1.nz * wR,
              b1.x + b1.nx * wR, riverY, b1.z + b1.nz * wR
            );
            rUv.push(0, b0.s * 0.04, 1, b0.s * 0.04, 0, b1.s * 0.04, 1, b1.s * 0.04);
            rIdx.push(rvi, rvi + 1, rvi + 2, rvi + 1, rvi + 3, rvi + 2);
            rvi += 4;
          }
          addWipMesh(rPos, rIdx, new THREE.MeshStandardMaterial({
            map: wipRiverTex, roughness: 0.22, metalness: 0.32, side: THREE.DoubleSide
          }), rUv);
        }

        // === TUNNEL LEDS & CLEAN REINFORCED PORTALS ===
        const tunLedGeo = new THREE.BoxGeometry(0.45, 0.12, 3.6);
        const tunLedMat = new THREE.MeshBasicMaterial({ color: 0xffd28a });
        const portalMat = new THREE.MeshLambertMaterial({ map: wipConcTex });
        let prevTun = false;
        for (let i = 0; i < N; i++) {
          const nd = wipCircuitNodes[i];
          if (nd.tun && i % 10 === 0) {
            const lm = new THREE.Mesh(tunLedGeo, tunLedMat);
            lm.position.set(nd.x, nd.y + 5.95, nd.z);
            lm.rotation.y = Math.atan2(nd.tx, nd.tz);
            wipCircuitWorldGroup.add(lm);
          }
          if (nd.tun !== prevTun) {
            const yawP = Math.atan2(nd.tx, nd.tz);
            const pOff = nd.w * 0.5 + 1.0;
            const head = new THREE.Mesh(new THREE.BoxGeometry(pOff * 2 + 4.4, 2.8, 3.6), portalMat);
            head.position.set(nd.x, nd.y + 6.9, nd.z);
            head.rotation.y = yawP;
            wipCircuitWorldGroup.add(head);
            const trim = new THREE.Mesh(new THREE.BoxGeometry(pOff * 2 + 1.4, 0.32, 3.9), new THREE.MeshBasicMaterial({ color: nd.tun ? 0xf59e0b : 0x22c55e }));
            trim.position.set(nd.x, nd.y + 5.75, nd.z);
            trim.rotation.y = yawP;
            wipCircuitWorldGroup.add(trim);
            for (const sgn of [-1, 1]) {
              const pil = new THREE.Mesh(new THREE.BoxGeometry(2.2, 7.6, 4.0), portalMat);
              pil.position.set(nd.x + nd.nx * sgn * (pOff + 0.9), nd.y + 3.6, nd.z + nd.nz * sgn * (pOff + 0.9));
              pil.rotation.y = yawP;
              wipCircuitWorldGroup.add(pil);
            }
          }
          prevTun = nd.tun;
        }

        // Start/finish line, exit barrier & fence posts
        const sf0 = wipCircuitNodes[2];
        const sfMesh = new THREE.Mesh(new THREE.PlaneGeometry(sf0.w, 1.2), new THREE.MeshBasicMaterial({ color: 0xf8fafc, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
        sfMesh.rotation.order = 'YXZ';
        sfMesh.rotation.set(-Math.PI * 0.5, Math.atan2(sf0.tx, sf0.tz), 0);
        sfMesh.position.set(sf0.x, sf0.y + 0.04, sf0.z);
        wipCircuitWorldGroup.add(sfMesh);

        const endN = wipCircuitNodes[N - 1];
        const barMesh = new THREE.Mesh(new THREE.BoxGeometry(endN.w + 1.2, 1.6, 0.8), new THREE.MeshBasicMaterial({ color: 0xf97316 }));
        barMesh.position.set(endN.x, endN.y + 0.8, endN.z);
        barMesh.rotation.y = Math.atan2(endN.tx, endN.tz);
        wipCircuitWorldGroup.add(barMesh);

        const aPostGeo = new THREE.BoxGeometry(0.14, 3.4, 0.14);
        const aPostMat = new THREE.MeshLambertMaterial({ color: 0x7c848e });
        for (let i = 0; i < N; i += 3) {
          const nd = wipCircuitNodes[i];
          if (nd.tun) continue;
          const yawP = Math.atan2(nd.tx, nd.tz);
          for (const sgn of [-1, 1]) {
            const pOff = sgn * (nd.w * 0.5 + (nd.noGrass ? 0.55 : RAIL_OFF) + 0.14);
            const pm = new THREE.Mesh(aPostGeo, aPostMat);
            pm.position.set(nd.x + nd.nx * pOff, nd.y + pOff * nd.bank + 1.65, nd.z + nd.nz * pOff);
            pm.rotation.y = yawP;
            wipCircuitWorldGroup.add(pm);
          }
        }

        // === TREES: EVERY SINGLE TREE GROUNDED TO sampleTerrainH() (0% floating!) ===
        const wipTrunkMat = new THREE.MeshLambertMaterial({ color: 0x3b2c20 });
        const wipLeafMat = new THREE.MeshLambertMaterial({ map: wipPineTex, color: 0xffffff });
        const wipDecidMat = new THREE.MeshLambertMaterial({ color: 0x3e5c2c });
        const wipTrunkGeo = new THREE.CylinderGeometry(0.24, 0.36, 3.6, 5);
        const wipC1Geo = new THREE.ConeGeometry(2.8, 5.2, 6);
        const wipC2Geo = new THREE.ConeGeometry(2.2, 4.8, 6);
        const wipC3Geo = new THREE.ConeGeometry(1.5, 4.2, 6);
        const wipBGeo = new THREE.DodecahedronGeometry(2.6, 0);
        for (let i = 4; i < N - 4; i += 4) {
          const nd = wipCircuitNodes[i];
          if (nd.tun || nd.bridge) continue;
          for (const sgn of [-1, 1]) {
            for (const row of [0, 1]) {
              const seed = (i * 31 + row * 17 + (sgn > 0 ? 7 : 3));
              const dOff = nd.w * 0.5 + (nd.noGrass ? 4.5 : RAIL_OFF + 4.8) + row * 9.0 + (seed % 5);
              const tx = nd.x + nd.nx * sgn * dOff, tz = nd.z + nd.nz * sgn * dOff;
              // Skip if too close to any other road segment
              const q = queryRoad(tx, tz);
              if (q.bestRoad && q.bestRoadD < q.bestRoad.w * 0.5 + 4.2) continue;
              if (q.bestTun && q.bestTunD < q.bestTun.w * 0.5 + 6.0) continue;
              const groundY = sampleTerrainH(tx, tz);
              if (groundY < riverY + 1.0) continue;
              const sc = 0.85 + ((seed % 7) * 0.08);
              const baseY = groundY - 0.6;
              const tr = new THREE.Mesh(wipTrunkGeo, wipTrunkMat);
              tr.position.set(tx, baseY + 1.4 * sc, tz);
              tr.scale.set(sc, sc, sc);
              wipCircuitWorldGroup.add(tr);
              if (seed % 3 === 0) {
                const lf = new THREE.Mesh(wipBGeo, wipDecidMat);
                lf.position.set(tx, baseY + 4.5 * sc, tz);
                lf.scale.set(sc * 1.15, sc * 0.92, sc * 1.15);
                wipCircuitWorldGroup.add(lf);
              } else {
                const l1 = new THREE.Mesh(wipC1Geo, wipLeafMat); l1.position.set(tx, baseY + 4.0 * sc, tz); l1.scale.setScalar(sc);
                const l2 = new THREE.Mesh(wipC2Geo, wipLeafMat); l2.position.set(tx, baseY + 6.4 * sc, tz); l2.scale.setScalar(sc);
                const l3 = new THREE.Mesh(wipC3Geo, wipLeafMat); l3.position.set(tx, baseY + 8.6 * sc, tz); l3.scale.setScalar(sc);
                wipCircuitWorldGroup.add(l1, l2, l3);
              }
            }
          }
        }
        if (typeof patchSceneMaterialsForAtmos === 'function') patchSceneMaterialsForAtmos(wipCircuitWorldGroup);
      }

      function warpToWipCircuit() {
        hudState.spatialWarpPending = true;
        restoreNringOverrides();
        resetDynamicState();
        clearTireEffects();
        buildWipCircuitWorld();
        hideNring();
        rendererState.activeWorld = 'wip_circuit';
        liveSetup.physicsMode = 'real';
        menuState.handlingStyle = 'grip';
        if (typeof selectTireEl !== 'undefined' && selectTireEl) selectTireEl.value = 'street';
        if (typeof liveSettings !== 'undefined' && liveSettings) liveSettings.tireCompound = 'street';
        if (typeof setTransmissionMode === 'function') setTransmissionMode(false);
        if (typeof setTcsEnabled === 'function') setTcsEnabled(true);
        syncWorldVisibilityAndPanels('wip_circuit');
        wipCircuitClosestIdx = 2;
        const n0 = wipCircuitNodes[2];
        state.x = n0.x; state.z = n0.z; state.y = n0.y;
        state.vx = 0; state.vz = 0;
        state.yaw = Math.atan2(n0.tx, n0.tz);
        state.yawRate = 0;
        state.heave = 0; state.heaveVel = 0; state.heaveFzDelta = 0; state.prevRoadYValid = false; state.smoothRoadVyInit = false;
        state.airborne = false; state.vy = 0; state.physY = state.y; state.contactScale = 1.0;
        state.steerAngle = 0;
        state.wheelOmega = [0, 0, 0, 0];
        state.wheelLatForce = [0, 0, 0, 0]; state.wheelLonForce = [0, 0, 0, 0];
        state.nurbStartTime = performance.now();
        state.nurbLastIdx = 0;
      }

export { wipCircuitWorldGroup, wipCircuitNodes, wipCircuitClosestIdx, warpToWipCircuit };

export const wipState = {
  get wipCircuitClosestIdx() { return wipCircuitClosestIdx; }, set wipCircuitClosestIdx(value) { wipCircuitClosestIdx = value; },
};
