import "../core/input.js";
import { REAL_SETUP_DEFAULTS, CAR_ENGINE_SPECS, computeTheoreticalGearMaxSpeeds, CAR_PARAMS, getEnginePhysics } from "../physics/tire.js";
import { scene, timeOfDay, camera, activeWorld, rendererState } from "../graphics/renderer.js";
import { carRoot } from "../vehicles/factory.js";
import { coupeGroup } from "../vehicles/truck.js";
import { audioCtx, isMuted } from "../audio/engine.js";
import { shutoAutoMode, syncShutoAutoUi, inputState } from "../core/input.js";
import { stopRaceTest100, closePauseMenu } from "../tracks/raceTest.js";
import { state } from "../core/state.js";
import { shutoBuilt, shutoRoadObj, shutoQueryHint, shutoTrafficCars, shutoState } from "../tracks/shuto.js";
import { stepPhysicsCore } from "../physics/dynamics.js";
import { prevRenderPose, telemetry } from "../graphics/vehicle.js";
import { nringRaceMode, exitNringSpecialModes } from "../modes/race.js";
import { menuActive, syncHudVisibilityForMenu, menuSubMode, renderMainMenu, preDriveStage, menuState } from "../ui/menu.js";
import { createSimContext } from "../../tests/physics.js";
import { logRecording, logPoliceMode } from "../core/telemetry.js";
import { mpState } from "../network/multiplayer.js";

export const policeState = {
  get shutoPoliceWatchMode() { return shutoPoliceWatchMode; }, set shutoPoliceWatchMode(value) { shutoPoliceWatchMode = value; },
  get shutoPoliceWatchCamIdx() { return shutoPoliceWatchCamIdx; }, set shutoPoliceWatchCamIdx(value) { shutoPoliceWatchCamIdx = value; },
  get shutoPoliceWatchTime() { return shutoPoliceWatchTime; }, set shutoPoliceWatchTime(value) { shutoPoliceWatchTime = value; },
  get shutoPoliceWatchMeterVisible() { return shutoPoliceWatchMeterVisible; }, set shutoPoliceWatchMeterVisible(value) { shutoPoliceWatchMeterVisible = value; },
  get shutoPoliceCruising() { return shutoPoliceCruising; }, set shutoPoliceCruising(value) { shutoPoliceCruising = value; },
  get shutoPoliceIntroActive() { return shutoPoliceIntroActive; }, set shutoPoliceIntroActive(value) { shutoPoliceIntroActive = value; },
  get shutoPoliceModeGoalSec() { return shutoPoliceModeGoalSec; }, set shutoPoliceModeGoalSec(value) { shutoPoliceModeGoalSec = value; },
  get raceFinishEntries() { return raceFinishEntries; }, set raceFinishEntries(value) { raceFinishEntries = value; },
};

let shutoPoliceActive = false;
      let shutoPoliceWatchMode = false;
      let shutoPoliceWatchCamIdx = 0; // 0=chase, 1=high, 2=front
      let shutoPoliceWatchTime = 0;
      let shutoPoliceWatchMeterVisible = true;
      const _pwCamPos = { x: 0, y: 5, z: 0, ready: false };
      let shutoPoliceUnits = []; // array of up to 4 police coupe units
      let shutoPoliceLightT = 0;
      let shutoPoliceCooldown = 0;
      let shutoPoliceSirenTimer = 0;
      let shutoPoliceBustPct = 0;
      let shutoPoliceBusted = false;
      let shutoPoliceCleared = false;
      let shutoPoliceCruising = false; // true after ESCAPED: patrol cars turn lights off & act as normal traffic!
      let shutoPoliceIntroActive = false;
      let shutoPoliceIntroT = 0;
      let shutoPoliceIntroSavedFov = 60;
      let shutoPoliceIntroGoalText = '';
      const SHUTO_POLICE_INTRO_DUR = 9.5;
      let shutoPoliceIntroCamPos = null;
      let shutoPoliceIntroLookPos = null;
      let shutoPoliceIntroSideSign = 1;
      let shutoPoliceIntroWhipOrigin = null; // camera offset retained during Act 2 whip-pan!
      let shutoPoliceIntroHoldY = 1.65;

      function startShutoPoliceIntro(goalSec) {
        shutoPoliceIntroActive = true;
        shutoPoliceIntroT = 0;
        shutoPoliceIntroGoalText = goalSec > 0 ? (goalSec + '秒 逃げ切れ!') : 'ENDLESS ESCAPE';
        shutoPoliceIntroSavedFov = (typeof camera !== 'undefined' && camera) ? camera.fov : 60;
        shutoPoliceIntroCamPos = null;
        shutoPoliceIntroLookPos = null;
        shutoPoliceIntroWhipOrigin = null;
        shutoPoliceIntroHoldY = 1.65;
        shutoPoliceIntroSideSign = 1;
        // Auto-weave player smoothly through traffic during the cinematic intro
        if (typeof shutoAutoMode !== 'undefined') inputState.shutoAutoMode = 'overtake';
        if (typeof syncShutoAutoUi === 'function') syncShutoAutoUi();
        // Rolling-start initial velocity (~145 km/h) aligned with road tangent
        if (Math.hypot(state.vx, state.vz) < 28 && typeof shutoRoadObj !== 'undefined' && shutoRoadObj) {
          const q0 = shutoRoadObj.query(state.x, state.z, shutoQueryHint, state.y);
          if (q0 && shutoRoadObj.nodes[q0.seg]) {
            const arr0 = shutoRoadObj.nodes[q0.seg];
            const n0 = arr0[q0.i];
            if (n0) {
              const tL = Math.hypot(n0.tx, n0.tz) || 1;
              state.vx = (n0.tx / tL) * 40.0;
              state.vz = (n0.tz / tL) * 40.0;
              state.yaw = Math.atan2(n0.tx, n0.tz);
            }
          }
        }
        // β14.14: Clear congested traffic directly ahead of player (-18..120m) so intro opens cleanly
        if (typeof shutoRoadObj !== 'undefined' && shutoRoadObj && typeof shutoTrafficCars !== 'undefined' && shutoTrafficCars.length) {
          const _qClr = shutoRoadObj.query(state.x, state.z, shutoQueryHint, state.y);
          const _arrClr = _qClr && shutoRoadObj.nodes && shutoRoadObj.nodes[_qClr.seg];
          if (_arrClr && _arrClr.length > 4) {
            const _Nc = _arrClr.length;
            const _closedC = (_qClr.seg === 'main' || _qClr.seg === 'main_in' || _qClr.seg === 'oval_pa');
            const _cn0 = _arrClr[_qClr.i];
            const _cn1 = _arrClr[_closedC ? ((_qClr.i + 1) % _Nc) : Math.min(_Nc - 1, _qClr.i + 1)] || _cn0;
            const _segLenC = (_cn0 && _cn1) ? Math.max(0.5, Math.hypot(_cn1.x - _cn0.x, _cn1.z - _cn0.z)) : 2.0;
            let _pushed = 0;
            const _pushLanes = [-3.5, 3.5, 0.0];
            for (let _ti = 0; _ti < shutoTrafficCars.length; _ti++) {
              const _tc = shutoTrafficCars[_ti];
              if (_tc.seg !== _qClr.seg) continue;
              let _dI = ((typeof _tc.nodeF === 'number') ? _tc.nodeF : 0) - _qClr.i;
              if (_closedC) { if (_dI < -_Nc * 0.5) _dI += _Nc; if (_dI > _Nc * 0.5) _dI -= _Nc; }
              const _dsC = _dI * _segLenC;
              if (_dsC > -110.0 && _dsC < 120.0) {
                const _pushM = 148.0 + (_pushed % 5) * 26.0 + Math.floor(_pushed / 5) * 18.0;
                const _pushN = Math.round(_pushM / _segLenC);
                _tc.nodeF = _closedC ? ((_qClr.i + _pushN) % _Nc) : Math.min(_Nc - 4, _qClr.i + _pushN);
                const _pLane = _pushLanes[_pushed % _pushLanes.length];
                _tc.laneOff = _pLane;
                _tc.targetLaneOff = _pLane;
                _tc._actualLat = _pLane;
                _tc.hitLat = 0;
                _tc.hitLatVel = 0;
                _tc.hitYaw = 0;
                _tc.hitTimer = 0;
                _pushed++;
              }
            }
          }
        }
        const ov = document.getElementById('hud-police-intro');
        if (ov) ov.classList.remove('hidden');
        const tag = document.getElementById('hud-police-intro-tag');
        if (tag) tag.textContent = '';
        const msg = document.getElementById('hud-police-intro-msg');
        if (msg) msg.textContent = '';
      }

      function finishShutoPoliceIntro() {
        if (!shutoPoliceIntroActive) return;
        shutoPoliceIntroActive = false;
        shutoPoliceIntroT = 0;
        shutoPoliceIntroCamPos = null;
        shutoPoliceIntroLookPos = null;
        shutoPoliceIntroWhipOrigin = null;
        if (typeof shutoAutoMode !== 'undefined') inputState.shutoAutoMode = 'off';
        if (typeof syncShutoAutoUi === 'function') syncShutoAutoUi();
        if (typeof camera !== 'undefined' && camera) {
          camera.fov = shutoPoliceIntroSavedFov;
          camera.updateProjectionMatrix();
        }
        const ov = document.getElementById('hud-police-intro');
        if (ov) ov.classList.add('hidden');
        shutoPoliceChaseTime = 0;
        shutoPoliceBustPct = 0;
        showPoliceRadio(shutoPoliceIntroGoalText);
      }

      // Compute safe camera height & lateral offset avoiding highway walls and nearby traffic cars
      function getSafeIntroCamOffset(carX, carY, carZ, fx, fz, rx, rz, desFwd, desSide, desH) {
        let side = desSide;
        let h = desH;
        let wx = carX + fx * desFwd + rx * side;
        let wz = carZ + fz * desFwd + rz * side;
        // 1. Clamp inside highway guardrail corridor
        if (typeof shutoRoadObj !== 'undefined' && shutoRoadObj && typeof shutoRoadObj.query === 'function') {
          const qc = shutoRoadObj.query(wx, wz, shutoQueryHint, carY);
          if (qc && shutoRoadObj.nodes[qc.seg]) {
            const safeHalf = Math.max(1.8, (qc.half || 6.0) - 1.55);
            if (Math.abs(qc.lat) > safeHalf) {
              const push = Math.abs(qc.lat) - safeHalf;
              side -= Math.sign(qc.lat) * push;
              wx = carX + fx * desFwd + rx * side;
              wz = carZ + fz * desFwd + rz * side;
            }
          }
        }
        // 2. Lift camera smoothly if a traffic car passes close to the camera lens
        if (typeof shutoTrafficCars !== 'undefined' && shutoTrafficCars.length && typeof shutoRoadObj !== 'undefined' && shutoRoadObj) {
          for (let ti = 0; ti < shutoTrafficCars.length; ti++) {
            const tc = shutoTrafficCars[ti];
            const arrT = shutoRoadObj.nodes[tc.seg];
            if (!arrT) continue;
            const i0 = Math.floor(tc.nodeF) % arrT.length;
            const nT = arrT[i0];
            if (!nT) continue;
            const nL = Math.hypot(nT.nx, nT.nz) || 1;
            const txW = nT.x + (nT.nx / nL) * tc.laneOff;
            const tzW = nT.z + (nT.nz / nL) * tc.laneOff;
            const dCam = Math.hypot(wx - txW, wz - tzW);
            if (dCam < 3.6) {
              const lift = (1.0 - dCam / 3.6) * 2.1;
              if (h < 2.2 + lift) h = 2.2 + lift;
            }
          }
        }
        return { x: wx, y: carY + h, z: wz, side, h };
      }

      function applyShutoPoliceIntroCamera(dt) {
        if (!shutoPoliceIntroActive || typeof camera === 'undefined' || !camera) return;
        shutoPoliceIntroT += dt;
        const t = shutoPoliceIntroT;
        const msgEl = document.getElementById('hud-police-intro-msg');
        const tagEl = document.getElementById('hud-police-intro-tag');

        // Compute silky-smooth road-spline rail anchor (completely decoupled from physics/auto-steer wobbles!)
        let rX = state.x, rY = state.y, rZ = state.z;
        let fx = Math.sin(state.yaw), fz = Math.cos(state.yaw);
        let rx = Math.cos(state.yaw), rz = -Math.sin(state.yaw);
        if (typeof shutoRoadObj !== 'undefined' && shutoRoadObj) {
          const qr = shutoRoadObj.query(state.x, state.z, shutoQueryHint, state.y);
          if (qr && shutoRoadObj.nodes[qr.seg]) {
            const arrR = shutoRoadObj.nodes[qr.seg];
            const nR = arrR[qr.i];
            if (nR) {
              const tL = Math.hypot(nR.tx, nR.tz) || 1;
              fx = nR.tx / tL; fz = nR.tz / tL;
              const nL = Math.hypot(nR.nx, nR.nz) || 1;
              rx = nR.nx / nL; rz = nR.nz / nL;
              rX = state.x; rY = nR.y; rZ = state.z;
            }
          }
        }
        // Choose clearer side ONCE at start (never flips mid-shot!)
        if (t < 0.08 && typeof shutoRoadObj !== 'undefined' && shutoRoadObj) {
          const qp0 = shutoRoadObj.query(state.x, state.z, shutoQueryHint, state.y);
          if (qp0) shutoPoliceIntroSideSign = (qp0.lat > 0.3) ? -1 : 1;
        }
        const sgn = shutoPoliceIntroSideSign;

        // Smoothly damped anchor on the rendered car body center
        const carObj = (typeof carRoot !== 'undefined' && carRoot) ? carRoot : null;
        const rawCarX = carObj ? carObj.position.x : state.x;
        const rawCarY = carObj ? carObj.position.y : state.y;
        const rawCarZ = carObj ? carObj.position.z : state.z;
        if (!shutoPoliceIntroLookPos) {
          shutoPoliceIntroLookPos = { x: rawCarX, y: rawCarY + 0.85, z: rawCarZ };
        }
        const smoothK = 1 - Math.exp(-9.0 * dt);
        let tgtCamX, tgtCamY, tgtCamZ, tgtLookX, tgtLookY, tgtLookZ, tgtFov = 52;

        if (t < 3.5) {
          // ACT 1 (0.0 -> 3.5s): Steady low front-side/rear-side cinema rail framing full car
          const u = t / 3.5;
          const e = u * u * (3 - 2 * u);
          const fwdOff = -5.8 + e * 1.4;
          const sideOff = sgn * (3.7 - e * 0.5);
          const hOff = 1.48 + e * 0.18;
          tgtCamX = rX + fx * fwdOff + rx * sideOff;
          tgtCamY = rY + hOff;
          tgtCamZ = rZ + fz * fwdOff + rz * sideOff;
          tgtLookX = rawCarX + fx * 2.0;
          tgtLookY = rawCarY + 0.82;
          tgtLookZ = rawCarZ + fz * 2.0;
          tgtFov = 52 + e * 2;
          shutoPoliceIntroWhipOrigin = { fwd: fwdOff, side: sideOff, h: hOff };
          if (tagEl) tagEl.textContent = '';
          if (msgEl) msgEl.textContent = '';
        } else if (t < 7.0) {
          // ACT 2 (3.5 -> 7.0s): Stay on SAME rail spot, whip-pan back -> fast telephoto zoom (18°)
          const u2 = t - 3.5;
          const orig = shutoPoliceIntroWhipOrigin || { fwd: -4.4, side: sgn * 3.2, h: 1.66 };
          tgtCamX = rX + fx * orig.fwd + rx * orig.side;
          tgtCamY = rY + orig.h;
          tgtCamZ = rZ + fz * orig.fwd + rz * orig.side;

          const pol = (shutoPoliceUnits && shutoPoliceUnits[0] && shutoPoliceUnits[0].vis) ? shutoPoliceUnits[0].vis.grp : null;
          const pX = pol ? pol.position.x : (rawCarX - fx * 36.0);
          const pY = pol ? (pol.position.y + 0.90) : (rawCarY + 0.92);
          const pZ = pol ? pol.position.z : (rawCarZ - fz * 36.0);

          const wU = THREE.MathUtils.clamp(u2 / 0.52, 0, 1);
          const wEase = wU < 0.5 ? (4 * wU * wU * wU) : (1 - Math.pow(-2 * wU + 2, 3) / 2);
          const cLX = rawCarX + fx * 2.0, cLY = rawCarY + 0.82, cLZ = rawCarZ + fz * 2.0;
          tgtLookX = cLX + (pX - cLX) * wEase;
          tgtLookY = cLY + (pY - cLY) * wEase;
          tgtLookZ = cLZ + (pZ - cLZ) * wEase;

          const zU = THREE.MathUtils.clamp((u2 - 0.50) / 0.65, 0, 1);
          const zEase = 1 - Math.pow(1 - zU, 3);
          tgtFov = 54 - zEase * 36; // sharp telephoto zoom to 18°
          if (tagEl) tagEl.textContent = '';
          if (msgEl) msgEl.textContent = '';
        } else if (t < SHUTO_POLICE_INTRO_DUR) {
          // ACT 3 (7.0 -> 9.5s): Smooth swoop behind car + 3-2-1-GO!
          const u3 = (t - 7.0) / (SHUTO_POLICE_INTRO_DUR - 7.0);
          const swoop = THREE.MathUtils.clamp(u3 / 0.45, 0, 1);
          const sEase = swoop * swoop * (3 - 2 * swoop);
          const orig = shutoPoliceIntroWhipOrigin || { fwd: -4.4, side: sgn * 3.2, h: 1.66 };
          const fwdOff = orig.fwd + (-6.6 - orig.fwd) * sEase;
          const sideOff = orig.side * (1 - sEase);
          const hOff = orig.h + (2.35 - orig.h) * sEase;
          tgtCamX = rX + fx * fwdOff + rx * sideOff;
          tgtCamY = rY + hOff;
          tgtCamZ = rZ + fz * fwdOff + rz * sideOff;
          tgtLookX = rawCarX + fx * 10.5;
          tgtLookY = rawCarY + 1.0;
          tgtLookZ = rawCarZ + fz * 10.5;
          tgtFov = 18 + (shutoPoliceIntroSavedFov - 18) * sEase;
          if (tagEl) tagEl.textContent = '';
          if (msgEl) {
            if (u3 < 0.34) msgEl.textContent = '';
            else if (u3 < 0.56) msgEl.textContent = '3';
            else if (u3 < 0.76) msgEl.textContent = '2';
            else if (u3 < 0.92) msgEl.textContent = '1';
            else msgEl.textContent = 'GO';
          }
        } else {
          finishShutoPoliceIntro();
          return;
        }

        // β13.8: Zero-jitter gimbal lock (car-locked position eliminates dt-lag jitter at 145+ km/h!)
        if (!shutoPoliceIntroCamPos) {
          shutoPoliceIntroCamPos = { x: tgtCamX, y: tgtCamY, z: tgtCamZ };
          shutoPoliceIntroLookPos = { x: tgtLookX, y: tgtLookY, z: tgtLookZ };
        }
        shutoPoliceIntroCamPos.x = tgtCamX;
        shutoPoliceIntroCamPos.y += (tgtCamY - shutoPoliceIntroCamPos.y) * smoothK;
        shutoPoliceIntroCamPos.z = tgtCamZ;
        // Look target tracks tightly without lag oscillation
        shutoPoliceIntroLookPos.x = tgtLookX;
        shutoPoliceIntroLookPos.y += (tgtLookY - shutoPoliceIntroLookPos.y) * smoothK;
        shutoPoliceIntroLookPos.z = tgtLookZ;

        // Smooth FOV transition
        const nextFov = camera.fov + (tgtFov - camera.fov) * (1 - Math.exp(-(t >= 3.5 && t < 7.0 ? 12.0 : 8.5) * dt));
        if (Math.abs(nextFov - camera.fov) > 0.03) {
          camera.fov = nextFov;
          camera.updateProjectionMatrix();
        }

        // Pure stabilized gimbal (handheld shake removed so car stays razor-sharp)
        camera.position.set(
          shutoPoliceIntroCamPos.x,
          shutoPoliceIntroCamPos.y,
          shutoPoliceIntroCamPos.z
        );
        camera.lookAt(
          shutoPoliceIntroLookPos.x,
          shutoPoliceIntroLookPos.y,
          shutoPoliceIntroLookPos.z
        );
      }

      // β14.11: Global intro skip removed so driving inputs/taps never force-start during countdown
      let shutoPoliceModeGoalSec = 0; // 0 = endless / free chase, >0 = timed survival challenge
      let shutoPoliceChaseTime = 0;
      let shutoPoliceWrongWayT = 0;
      let shutoPoliceBranchCd = 0;
      let shutoPoliceLastPlayerSeg = '';
      let shutoPoliceHighSpdT = 0;
      let shutoPoliceHits = 0;
      let shutoPoliceMaxKmh = 0;
      let shutoPoliceMaxUnits = 1;
      let shutoPoliceNearMisses = 0;
      let shutoPoliceNearMissSet = new Set();
      let shutoPoliceRadioMsg = '';
      let shutoPoliceRadioT = 0;
      let shutoPoliceUnitPool = [];

      function getPoliceEndlessBest() {
        try { return Math.max(0, parseFloat(localStorage.getItem('umou_police_endless_best') || '0') || 0); } catch (_) { return 0; }
      }
      function setPoliceEndlessBest(sec) {
        try { localStorage.setItem('umou_police_endless_best', sec.toFixed(1)); } catch (_) {}
      }
      function formatPoliceClock(sec) {
        const s = Math.max(0, sec);
        const m = Math.floor(s / 60);
        const r = s - m * 60;
        return String(m).padStart(2, '0') + ':' + r.toFixed(1).padStart(4, '0');
      }
      function playPoliceEscapedChime() {
        if (typeof audioCtx === 'undefined' || !audioCtx || audioCtx.state !== 'running') return;
        if (typeof isMuted !== 'undefined' && isMuted) return;
        try {
          const now = audioCtx.currentTime;
          [523.25, 659.25, 783.99, 1046.50].forEach((freq, idx) => {
            const osc = audioCtx.createOscillator();
            const g = audioCtx.createGain();
            osc.type = 'triangle';
            const t0 = now + idx * 0.085;
            osc.frequency.setValueAtTime(freq, t0);
            g.gain.setValueAtTime(0.0001, t0);
            g.gain.linearRampToValueAtTime(0.075, t0 + 0.02);
            g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.45);
            osc.connect(g); g.connect(audioCtx.destination);
            osc.start(t0); osc.stop(t0 + 0.48);
          });
        } catch (_) {}
      }

      function computePoliceRank(cleared) {
        if (cleared) {
          if (shutoPoliceHits === 0 && (shutoPoliceNearMisses >= 4 || shutoPoliceMaxKmh >= 200)) return 'S';
          if (shutoPoliceHits <= 1) return 'A';
          if (shutoPoliceHits <= 3) return 'B';
          return 'C';
        }
        if (shutoPoliceChaseTime >= 90) return 'A';
        if (shutoPoliceChaseTime >= 45) return 'B';
        return 'C';
      }

      function getNextPoliceGoalSec(cur) {
        if (cur === 60) return 120;
        if (cur === 120) return 180;
        if (cur === 180) return 0;
        return 60;
      }

      function showPoliceResultModal(kind) {
        const bm = document.getElementById('hud-police-busted');
        const box = document.getElementById('hud-busted-box');
        const title = document.getElementById('hud-busted-title');
        const sub = document.getElementById('hud-busted-sub');
        const rankEl = document.getElementById('hud-busted-rank');
        const stats = document.getElementById('hud-busted-stats');
        const tEl = document.getElementById('hud-res-time');
        const gEl = document.getElementById('hud-res-goal');
        const mEl = document.getElementById('hud-res-maxspd');
        const uEl = document.getElementById('hud-res-units');
        const nEl = document.getElementById('hud-res-nearmiss');
        const hEl = document.getElementById('hud-res-hits');
        const retryBtn = document.getElementById('btn-busted-retry');
        const nextBtn = document.getElementById('btn-busted-next');
        const closeBtn = document.getElementById('btn-busted-close');

        const isEsc = (kind === 'escaped');
        if (box) box.className = isEsc
          ? 'w-full max-w-[620px] bg-[#0b0d11] border border-white/25 border-t-4 border-t-white rounded-[2px] p-6 sm:p-7 flex flex-col gap-5'
          : 'w-full max-w-[620px] bg-[#0b0d11] border border-white/20 border-t-4 border-t-[#e11d2a] rounded-[2px] p-6 sm:p-7 flex flex-col gap-5';
        if (title) {
          title.textContent = isEsc ? 'ESCAPED' : 'BUSTED';
          title.className = isEsc
            ? 'text-4xl sm:text-5xl font-black tracking-[0.06em] text-white leading-none'
            : 'text-4xl sm:text-5xl font-black tracking-[0.06em] text-[#e11d2a] leading-none';
        }
        if (sub) sub.textContent = isEsc ? '振り切り成功 — パトカーは通常巡航へ移行' : '確保されました';
        if (rankEl) rankEl.textContent = computePoliceRank(isEsc);
        if (tEl) tEl.textContent = formatPoliceClock(shutoPoliceChaseTime);
        if (gEl) gEl.textContent = shutoPoliceModeGoalSec > 0 ? (shutoPoliceModeGoalSec + ' 秒') : 'ENDLESS';
        if (mEl) mEl.textContent = Math.round(shutoPoliceMaxKmh) + ' km/h';
        if (uEl) uEl.textContent = shutoPoliceMaxUnits + ' 台';
        if (nEl) nEl.textContent = shutoPoliceNearMisses + ' 回';
        if (hEl) hEl.textContent = shutoPoliceHits + ' 回';

        if (stats) {
          let note = '';
          if (isEsc && shutoPoliceHits === 0) note = 'パトカー無接触ボーナス';
          if (!isEsc && shutoPoliceModeGoalSec === 0) {
            const prevBest = getPoliceEndlessBest();
            if (shutoPoliceChaseTime > prevBest) {
              setPoliceEndlessBest(shutoPoliceChaseTime);
              note = 'NEW RECORD (旧: ' + prevBest.toFixed(1) + '秒)';
            } else if (prevBest > 0) {
              note = 'BEST: ' + prevBest.toFixed(1) + '秒';
            }
          }
          stats.textContent = note;
        }
        if (retryBtn) {
          retryBtn.className = isEsc
            ? 'py-2.5 px-2 rounded-[2px] bg-white hover:bg-slate-200 text-black text-xs font-black tracking-[0.12em]'
            : 'py-2.5 px-2 rounded-[2px] bg-[#e11d2a] hover:bg-[#c81824] text-white text-xs font-black tracking-[0.12em]';
        }
        if (nextBtn) {
          const nSec = getNextPoliceGoalSec(shutoPoliceModeGoalSec);
          nextBtn.textContent = nSec > 0 ? ('NEXT ' + nSec + 's') : 'ENDLESS';
        }
        if (closeBtn) closeBtn.textContent = isEsc ? 'このまま流す' : '通常走行';
        if (bm) bm.classList.remove('hidden');
      }

      function showPoliceRadio(msg) {
        shutoPoliceRadioMsg = msg;
        shutoPoliceRadioT = 3.2;
      }

      document.getElementById('btn-busted-retry')?.addEventListener('click', () => {
        const bm = document.getElementById('hud-police-busted');
        if (bm) bm.classList.add('hidden');
        shutoPoliceBusted = false;
        shutoPoliceCleared = false;
        shutoPoliceCruising = false;
        shutoPoliceBustPct = 0;
        shutoPoliceChaseTime = 0;
        toggleShutoPoliceChase(true);
      });
      document.getElementById('btn-busted-close')?.addEventListener('click', () => {
        const bm = document.getElementById('hud-police-busted');
        if (bm) bm.classList.add('hidden');
        shutoPoliceBusted = false;
        shutoPoliceBustPct = 0;
        if (shutoPoliceCleared || shutoPoliceCruising) {
          shutoPoliceCruising = true;
          shutoPoliceModeGoalSec = 0;
          if (typeof stopPoliceSiren === 'function') stopPoliceSiren();
          const hud = document.getElementById('hud-police-alert');
          if (hud) hud.classList.add('hidden');
          syncShutoPoliceUi();
        } else {
          shutoPoliceCleared = false;
          shutoPoliceModeGoalSec = 0;
          toggleShutoPoliceChase(false);
        }
      });
      document.getElementById('btn-busted-next')?.addEventListener('click', () => {
        const bm = document.getElementById('hud-police-busted');
        if (bm) bm.classList.add('hidden');
        shutoPoliceModeGoalSec = getNextPoliceGoalSec(shutoPoliceModeGoalSec);
        shutoPoliceBusted = false;
        shutoPoliceCleared = false;
        shutoPoliceCruising = false;
        shutoPoliceBustPct = 0;
        shutoPoliceChaseTime = 0;
        toggleShutoPoliceChase(true);
      });
      document.getElementById('btn-busted-menu')?.addEventListener('click', () => {
        const bm = document.getElementById('hud-police-busted');
        if (bm) bm.classList.add('hidden');
        shutoPoliceBusted = false;
        shutoPoliceCleared = false;
        shutoPoliceCruising = false;
        shutoPoliceBustPct = 0;
        shutoPoliceModeGoalSec = 0;
        toggleShutoPoliceChase(false);
        menuState.menuActive = true;
        if (typeof preDriveStage !== 'undefined') preDriveStage.active = false;
        menuState.menuSubMode = 'police';
        if (typeof renderMainMenu === 'function') renderMainMenu();
        if (typeof syncHudVisibilityForMenu === 'function') syncHudVisibilityForMenu();
      });

      function buildShutoPoliceVisual() {
        const grp = new THREE.Group();

        // Reuse the already-built Coupe 2.0FR model via fast clone (0 shader stall, 0 material mutation!)
        if (typeof coupeGroup !== 'undefined' && coupeGroup && coupeGroup.children.length > 0) {
          const bodyClone = coupeGroup.clone(true);
          bodyClone.visible = true;
          const origPaint = coupeGroup.userData && coupeGroup.userData.paintMat;
          const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f6f9, roughness: 0.18, metalness: 0.18, side: THREE.DoubleSide });
          bodyClone.traverse((o) => {
            if (o.isMesh && origPaint && o.material === origPaint) {
              o.material = whiteMat;
            }
          });
          grp.add(bodyClone);
        } else {
          const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f6f9, roughness: 0.22, metalness: 0.15 });
          const body = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.56, 4.16), whiteMat);
          body.position.set(0, 0.58, 0);
          const cab = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.44, 1.85), new THREE.MeshStandardMaterial({ color: 0x0b101b, roughness: 0.12, metalness: 0.7 }));
          cab.position.set(0, 1.04, -0.05);
          grp.add(body, cab);
        }

        // Panda black lower livery
        const blkMat = new THREE.MeshStandardMaterial({ color: 0x0f1217, roughness: 0.30, metalness: 0.22 });
        [
          [1.76, 0.34, 4.18, 0, 0.34, 0.02],
          [1.46, 0.07, 1.05, 0, 0.72, 1.56],
          [1.79, 0.20, 1.75, 0, 0.56, -0.05],
          [1.72, 0.16, 0.58, 0, 0.48, -1.86],
        ].forEach(([w, h, d, x, y, z]) => {
          const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), blkMat);
          m.position.set(x, y, z);
          grp.add(m);
        });

        // Gold side badge stripe
        const badgeMat = new THREE.MeshBasicMaterial({ color: 0xd4af37 });
        [-0.905, 0.905].forEach(sx => {
          const b = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.055, 1.15), badgeMat);
          b.position.set(sx, 0.72, 0.05);
          grp.add(b);
        });

        // Roof Patrol Lightbar (パトランプ / 赤色灯) — zero PointLight!
        const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.06, 0.26), new THREE.MeshStandardMaterial({ color: 0x1e232c, roughness: 0.4, metalness: 0.6 }));
        barBase.position.set(0, 1.33, 0.04);
        grp.add(barBase);
        const legGeo = new THREE.BoxGeometry(0.06, 0.10, 0.08);
        [-0.42, 0.42].forEach(lx => {
          const leg = new THREE.Mesh(legGeo, blkMat);
          leg.position.set(lx, 1.27, 0.04);
          grp.add(leg);
        });
        const redMatL = new THREE.MeshBasicMaterial({ color: 0xff2222, transparent: true, opacity: 0.96 });
        const redMatR = new THREE.MeshBasicMaterial({ color: 0x660000, transparent: true, opacity: 0.96 });
        const lensGeo = new THREE.BoxGeometry(0.42, 0.13, 0.24);
        const lensL = new THREE.Mesh(lensGeo, redMatL); lensL.position.set(-0.29, 1.40, 0.04);
        const lensR = new THREE.Mesh(lensGeo, redMatR); lensR.position.set(0.29, 1.40, 0.04);
        const centerBox = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.22), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.7, roughness: 0.2 }));
        centerBox.position.set(0, 1.40, 0.04);
        grp.add(lensL, lensR, centerBox);

        // Zero-cost additive red bloom halos
        const glowGeo = new THREE.SphereGeometry(0.58, 8, 8);
        const glowMatL = new THREE.MeshBasicMaterial({ color: 0xff2020, transparent: true, opacity: 0.36, blending: THREE.AdditiveBlending, depthWrite: false });
        const glowMatR = new THREE.MeshBasicMaterial({ color: 0xff2020, transparent: true, opacity: 0.03, blending: THREE.AdditiveBlending, depthWrite: false });
        const glowL = new THREE.Mesh(glowGeo, glowMatL); glowL.position.set(-0.29, 1.42, 0.04);
        const glowR = new THREE.Mesh(glowGeo, glowMatR); glowR.position.set(0.29, 1.42, 0.04);
        grp.add(glowL, glowR);

        // Front grille red LED strobes + Rear active brake lights
        const grilleStrobeMatL = new THREE.MeshBasicMaterial({ color: 0xff2222 });
        const grilleStrobeMatR = new THREE.MeshBasicMaterial({ color: 0x550000 });
        const stGeo = new THREE.BoxGeometry(0.14, 0.06, 0.04);
        const stL = new THREE.Mesh(stGeo, grilleStrobeMatL); stL.position.set(-0.24, 0.56, 2.13);
        const stR = new THREE.Mesh(stGeo, grilleStrobeMatR); stR.position.set(0.24, 0.56, 2.13);
        const brakeMat = new THREE.MeshBasicMaterial({ color: 0x660000 });
        const brkGeo = new THREE.BoxGeometry(0.38, 0.11, 0.05);
        const brkL = new THREE.Mesh(brkGeo, brakeMat); brkL.position.set(-0.56, 0.72, -2.11);
        const brkR = new THREE.Mesh(brkGeo, brakeMat); brkR.position.set(0.56, 0.72, -2.11);
        grp.add(stL, stR, brkL, brkR);

        // === NIGHT-ONLY REALISTIC HEADLIGHTS (lenses + dual ground beams + crisp flares) ===
        const hlGroup = new THREE.Group();
        const hlLensMat = new THREE.MeshBasicMaterial({ color: 0xf4f9ff });
        const hlLensGeo = new THREE.BoxGeometry(0.32, 0.11, 0.05);
        const hlL = new THREE.Mesh(hlLensGeo, hlLensMat); hlL.position.set(-0.58, 0.63, 2.11);
        const hlR = new THREE.Mesh(hlLensGeo, hlLensMat); hlR.position.set(0.58, 0.63, 2.11);
        const flareGeo = new THREE.SphereGeometry(0.32, 8, 8);
        const flareMat = new THREE.MeshBasicMaterial({ color: 0xfff6dd, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false });
        const flL = new THREE.Mesh(flareGeo, flareMat); flL.position.set(-0.58, 0.63, 2.22);
        const flR = new THREE.Mesh(flareGeo, flareMat); flR.position.set(0.58, 0.63, 2.22);
        const beamMat = new THREE.MeshBasicMaterial({ color: 0xfff4d4, transparent: true, opacity: 0.13, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
        const beamGeo = new THREE.ConeGeometry(2.15, 16.5, 10, 1, true);
        beamGeo.rotateX(-Math.PI * 0.5);
        beamGeo.scale(1.0, 0.24, 1.0); // flat realistic low-beam throw hugging the road
        const bmL = new THREE.Mesh(beamGeo, beamMat); bmL.position.set(-0.58, 0.38, 10.3);
        const bmR = new THREE.Mesh(beamGeo, beamMat); bmR.position.set(0.58, 0.38, 10.3);
        // Ground light pool
        const poolGeo = new THREE.PlaneGeometry(5.2, 16.0);
        poolGeo.rotateX(-Math.PI * 0.5);
        const poolMat = new THREE.MeshBasicMaterial({ color: 0xffefc2, transparent: true, opacity: 0.11, blending: THREE.AdditiveBlending, depthWrite: false });
        const pool = new THREE.Mesh(poolGeo, poolMat); pool.position.set(0, 0.06, 10.5);
        hlGroup.add(hlL, hlR, flL, flR, bmL, bmR, pool);
        hlGroup.visible = false; // toggled ON strictly at night!
        grp.add(hlGroup);

        grp.visible = false;
        scene.add(grp);
        return { grp, redMatL, redMatR, glowMatL, glowMatR, grilleStrobeMatL, grilleStrobeMatR, brakeMat, hlGroup };
      }

      function acquirePoliceVisual() {
        for (let i = 0; i < shutoPoliceUnitPool.length; i++) {
          if (!shutoPoliceUnitPool[i].inUse) {
            shutoPoliceUnitPool[i].inUse = true;
            return shutoPoliceUnitPool[i];
          }
        }
        const v = buildShutoPoliceVisual();
        v.inUse = true;
        shutoPoliceUnitPool.push(v);
        return v;
      }

      function releaseAllPoliceVisuals() {
        if (typeof stopPoliceSiren === 'function') stopPoliceSiren();
        if (typeof shutoPoliceIntroActive !== 'undefined' && shutoPoliceIntroActive) {
          shutoPoliceIntroActive = false;
          shutoPoliceIntroT = 0;
          if (typeof shutoAutoMode !== 'undefined') inputState.shutoAutoMode = 'off';
          if (typeof syncShutoAutoUi === 'function') syncShutoAutoUi();
          const ovI = document.getElementById('hud-police-intro');
          if (ovI) ovI.classList.add('hidden');
        }
        for (let i = 0; i < shutoPoliceUnitPool.length; i++) {
          shutoPoliceUnitPool[i].inUse = false;
          shutoPoliceUnitPool[i].grp.visible = false;
        }
      }

      function spawnPoliceUnit(qP, offsetNodes, dir, role, flankSide, msg) {
        if (shutoPoliceUnits.length >= 4) return null;
        const arr = shutoRoadObj && shutoRoadObj.nodes && shutoRoadObj.nodes[qP.seg];
        if (!arr || arr.length < 4) return null;
        const N_s = arr.length;
        const closed = (qP.seg === 'main' || qP.seg === 'main_in' || qP.seg === 'oval_pa');
        let idxF = closed ? (((qP.i + offsetNodes) % N_s) + N_s) % N_s : THREE.MathUtils.clamp(qP.i + offsetNodes, 0, N_s - 2);
        const _spNode0 = arr[Math.max(0, Math.min(N_s - 1, Math.floor(idxF)))];
        const _spOwnHalf = (_spNode0 && typeof _spNode0.w === 'number' && _spNode0.w > 2.0) ? (_spNode0.w * 0.5) : qP.half;
        const halfSafe = Math.max(1.2, _spOwnHalf - 1.5);
        let initLat = dir < 0
          ? THREE.MathUtils.clamp(qP.lat + (flankSide * 0.4), -halfSafe, halfSafe)
          : THREE.MathUtils.clamp(qP.lat + flankSide * 1.6, -halfSafe, halfSafe);
        // β14.14: Safe slot scan on spawn so patrol car never spawns overlapping traffic
        if (typeof shutoTrafficCars !== 'undefined' && shutoTrafficCars.length) {
          const _si0 = Math.max(0, Math.min(N_s - 1, Math.floor(idxF)));
          const _si1 = closed ? ((_si0 + 1) % N_s) : Math.min(N_s - 1, _si0 + 1);
          const _segLenSp = Math.max(0.5, Math.hypot(arr[_si1].x - arr[_si0].x, arr[_si1].z - arr[_si0].z));
          const _spLanes = [initLat, 3.45, 0, -3.45, 1.75, -1.75].map(v => THREE.MathUtils.clamp(v, -halfSafe, halfSafe));
          const _spStep = Math.max(1, Math.round(10.0 / _segLenSp));
          let _bestSpIdx = idxF, _bestSpLat = initLat, _bestSpClr = -1, _foundSp = false;
          for (let _shift = 0; _shift <= Math.round(50.0 / _segLenSp) && !_foundSp; _shift += _spStep) {
            const _cIdx = closed ? (((Math.floor(idxF) - _shift) % N_s) + N_s) % N_s : THREE.MathUtils.clamp(Math.floor(idxF) - _shift, 0, N_s - 2);
            for (let _sl = 0; _sl < _spLanes.length; _sl++) {
              const _cLat = _spLanes[_sl];
              let _clr = 999;
              for (let _ti = 0; _ti < shutoTrafficCars.length; _ti++) {
                const _tc = shutoTrafficCars[_ti];
                if (_tc.seg !== qP.seg) continue;
                let _dI = ((typeof _tc.nodeF === 'number') ? _tc.nodeF : 0) - _cIdx;
                if (closed) { if (_dI < -N_s * 0.5) _dI += N_s; if (_dI > N_s * 0.5) _dI -= N_s; }
                const _dsS = Math.abs(_dI * _segLenSp);
                const _tcL = (typeof _tc._actualLat === 'number') ? _tc._actualLat : (_tc.laneOff || 0);
                if (_dsS < 22.0 && Math.abs(_tcL - _cLat) < 2.55 && _dsS < _clr) _clr = _dsS;
              }
              for (let _oj = 0; _oj < shutoPoliceUnits.length; _oj++) {
                const _o = shutoPoliceUnits[_oj];
                if (_o.seg !== qP.seg) continue;
                let _dIO = _o.idxF - _cIdx;
                if (closed) { if (_dIO < -N_s * 0.5) _dIO += N_s; if (_dIO > N_s * 0.5) _dIO -= N_s; }
                const _dsSO = Math.abs(_dIO * _segLenSp);
                if (_dsSO < 16.0 && Math.abs(_o.lat - _cLat) < 2.55 && _dsSO < _clr) _clr = _dsSO;
              }
              if (_clr > _bestSpClr) { _bestSpClr = _clr; _bestSpIdx = _cIdx; _bestSpLat = _cLat; }
              if (_clr >= 999) { _foundSp = true; break; }
            }
          }
          idxF = _bestSpIdx;
          initLat = _bestSpLat;
        }
        const sn = arr[Math.floor(idxF)];
        const initYaw = Math.atan2(sn.tx * dir, sn.tz * dir);
        const vis = acquirePoliceVisual();
        vis.grp.visible = true;
        const _uIdx = shutoPoliceUnits.length;
        const _initSpd = dir < 0 ? 34.0 : Math.max(24.0, Math.hypot(state.vx, state.vz) * 0.96);
        const _polGears = [3.42, 2.16, 1.54, 1.19, 0.96, 0.78];
        let _initGear = 2;
        for (let _gi = _polGears.length - 1; _gi >= 0; _gi--) {
          const _r = (_initSpd / 0.33) * (60 / (2 * Math.PI)) * _polGears[_gi] * 3.25;
          if (_r >= 2400 && _r <= 6200) { _initGear = _gi; break; }
        }
        const _persRole = (dir < 0) ? 'oncoming' : (['tail', 'left_wing', 'right_wing', 'cover'][_uIdx] || role);
        const unit = {
          vis, seg: qP.seg, idxF,
          lat: initLat, latVel: 0, goalLat: initLat,
          spd: _initSpd,
          prevSpd: _initSpd, yaw: initYaw, roll: 0, pitch: 0,
          dir, role: _persRole, flankSide, flankTimer: 2.5,
          phaseOffset: _uIdx * 1.15,
          // β13.9: Tier 1 Dynamic Bicycle state + humanized per-unit variance (±4%)
          _vLat: 0, _yawRate: 0, _yawOff: 0, _steer: 0, _axPrev: 0,
          _gear: _initGear, _shiftT: 0, _rpm: 3200, _polCd: 0, _polPlayerCd: 0,
          _targetLatLag: initLat, _planLat: initLat, _planHoldT: 0.40,
          pwrMul: 0.96 + Math.random() * 0.08,
          gripMul: 0.96 + Math.random() * 0.08,
          steerMul: 0.96 + Math.random() * 0.08,
          reactTau: 0.14 + _uIdx * 0.06 + Math.random() * 0.04
        };
        shutoPoliceUnits.push(unit);
        if (msg) showPoliceRadio(msg);
        return unit;
      }

      function syncShutoPoliceUi() {
        const stEl = document.getElementById('pause-shuto-police-status');
        const btn = document.getElementById('btn-shuto-police');
        const hud = document.getElementById('hud-police-alert');
        if (stEl) {
          stEl.textContent = shutoPoliceActive ? ('追跡中 ' + shutoPoliceUnits.length + '台') : 'OFF';
          stEl.className = shutoPoliceActive
            ? 'mono text-[10px] font-bold text-red-400 tabular-nums'
            : 'mono text-[10px] font-bold text-slate-400 tabular-nums';
        }
        if (btn) {
          const lbl = document.getElementById('btn-shuto-police-label');
          if (lbl) lbl.textContent = shutoPoliceActive ? '追跡を終了' : '警察追跡モード';
          btn.className = shutoPoliceActive
            ? 'w-full px-3.5 py-2.5 rounded-[3px] bg-[#1f2735] border border-white/25 flex items-center justify-between text-xs font-bold text-white transition'
            : 'w-full px-3.5 py-2.5 rounded-[3px] bg-[#151a23] hover:bg-[#1f2735] border border-white/10 border-t-white/15 flex items-center justify-between text-xs font-bold text-slate-200 transition';
        }
        if (hud) hud.classList.toggle('hidden', !shutoPoliceActive || activeWorld !== 'shuto');
      }

      // Authentic Japanese patrol car continuous electronic wail siren ("ウー〜", 4.0s chase cycle, peak ~870Hz)
      let shutoPoliceSirenNodes = null;
      let shutoPoliceSirenPhase = 0;
      function stopPoliceSiren() {
        if (!shutoPoliceSirenNodes) return;
        try {
          const now = (typeof audioCtx !== 'undefined' && audioCtx) ? audioCtx.currentTime : 0;
          const { osc1, osc2, gain } = shutoPoliceSirenNodes;
          gain.gain.setTargetAtTime(0.0001, now, 0.06);
          setTimeout(() => {
            try { osc1.stop(); osc2.stop(); osc1.disconnect(); osc2.disconnect(); gain.disconnect(); } catch (_) {}
          }, 260);
        } catch (_) {}
        shutoPoliceSirenNodes = null;
      }
      function updatePoliceSiren(dt, dist, vClose) {
        if (typeof audioCtx === 'undefined' || !audioCtx || audioCtx.state !== 'running') return;
        if (typeof isMuted !== 'undefined' && isMuted) {
          if (shutoPoliceSirenNodes) shutoPoliceSirenNodes.gain.gain.setTargetAtTime(0.0001, audioCtx.currentTime, 0.05);
          return;
        }
        try {
          const now = audioCtx.currentTime;
          if (!shutoPoliceSirenNodes) {
            const osc1 = audioCtx.createOscillator();
            const osc2 = audioCtx.createOscillator();
            const bp = audioCtx.createBiquadFilter();
            const lp = audioCtx.createBiquadFilter();
            const gain = audioCtx.createGain();
            osc1.type = 'sawtooth';
            osc2.type = 'triangle';
            // Grill-mounted horn speaker resonance
            bp.type = 'bandpass';
            bp.frequency.setValueAtTime(920, now);
            bp.Q.setValueAtTime(1.55, now);
            lp.type = 'lowpass';
            lp.frequency.setValueAtTime(2200, now);
            const g1 = audioCtx.createGain(); g1.gain.value = 0.52;
            const g2 = audioCtx.createGain(); g2.gain.value = 0.62;
            gain.gain.setValueAtTime(0.0001, now);
            osc1.connect(g1); g1.connect(bp);
            osc2.connect(g2); g2.connect(bp);
            bp.connect(lp); lp.connect(gain); gain.connect(audioCtx.destination);
            osc1.start(now); osc2.start(now);
            shutoPoliceSirenNodes = { osc1, osc2, bp, lp, gain };
          }
          // 4.0s Japanese patrol-car automatic chase cycle: asymmetric rise -> peak ~870Hz -> slow fall
          shutoPoliceSirenPhase = (shutoPoliceSirenPhase + dt) % 4.0;
          const p = shutoPoliceSirenPhase / 4.0;
          let curve = 0;
          if (p < 0.42) {
            const t = p / 0.42;
            curve = t * t * (3 - 2 * t); // smoothspin-up
          } else if (p < 0.50) {
            curve = 1.0 - 0.03 * Math.sin((p - 0.42) / 0.08 * Math.PI); // brief peak hold near 870Hz
          } else {
            const t = (p - 0.50) / 0.50;
            curve = 1.0 - Math.pow(t, 0.78); // natural motor-like decay
          }
          const baseFreq = 335 + curve * (870 - 335);
          const doppler = THREE.MathUtils.clamp(1.0 + (vClose / 343.0), 0.86, 1.16);
          const freq = baseFreq * doppler;
          const distAtten = THREE.MathUtils.clamp(Math.pow(1.0 - dist / 165.0, 1.45), 0, 1);
          const swell = 0.42 + 0.58 * curve; // louder at high "ウー" peak, softer in trough
          const targetVol = Math.max(0.0001, distAtten * swell * 0.068);
          const { osc1, osc2, bp, gain } = shutoPoliceSirenNodes;
          osc1.frequency.setTargetAtTime(freq, now, 0.025);
          osc2.frequency.setTargetAtTime(freq * 1.004, now, 0.025);
          bp.frequency.setTargetAtTime(680 + curve * 520, now, 0.04);
          gain.gain.setTargetAtTime(targetVol, now, 0.04);
        } catch (_) {}
      }

      function toggleShutoPoliceChase(forceState) {
        try {
          const next = (typeof forceState === 'boolean') ? forceState : !shutoPoliceActive;
          shutoPoliceActive = next && (activeWorld === 'shuto');
          shutoPoliceBustPct = 0;
          shutoPoliceBusted = false;
          shutoPoliceCleared = false;
          shutoPoliceCruising = false;
          shutoPoliceChaseTime = 0;
          shutoPoliceWrongWayT = 0;
          shutoPoliceBranchCd = 0;
          shutoPoliceLastPlayerSeg = '';
          shutoPoliceHighSpdT = 0;
          shutoPoliceHits = 0;
          shutoPoliceMaxKmh = 0;
          shutoPoliceMaxUnits = 1;
          shutoPoliceNearMisses = 0;
          shutoPoliceNearMissSet.clear();
          shutoPoliceRadioMsg = '';
          shutoPoliceRadioT = 0;
          const bm = document.getElementById('hud-police-busted'); if (bm) bm.classList.add('hidden');
          releaseAllPoliceVisuals();
          shutoPoliceUnits = [];
          if (shutoPoliceActive && typeof shutoRoadObj !== 'undefined' && shutoRoadObj && typeof shutoRoadObj.query === 'function') {
            const qP = shutoRoadObj.query(state.x, state.z, shutoQueryHint, state.y);
            if (qP && shutoRoadObj.nodes[qP.seg]) {
              const _arrInit = shutoRoadObj.nodes[qP.seg];
              const _nA = _arrInit[qP.i];
              const _nB = _arrInit[Math.min(_arrInit.length - 1, qP.i + 1)] || _nA;
              const _segLenInit = (_nA && _nB) ? Math.max(0.5, Math.hypot(_nB.x - _nA.x, _nB.z - _nA.z)) : 2.0;
              const _initBackNodes = Math.max(20, Math.round(72.0 / _segLenInit));
              spawnPoliceUnit(qP, -_initBackNodes, 1, 'chase', 1, '1号車 追跡開始!');
              closePauseMenu();
            }
          }
          if (!shutoPoliceActive) {
            shutoPoliceWatchMode = false;
            shutoPoliceWatchTime = 0;
            _pwCamPos.ready = false;
            document.body.classList.remove('police-watch-active', 'police-watch-hide-meter');
            if (typeof carRoot !== 'undefined' && carRoot) carRoot.visible = true;
            const _pwEl = document.getElementById('hud-police-watch');
            if (_pwEl) _pwEl.classList.add('hidden');
          }
          syncShutoPoliceUi();
        } catch (err) {
          console.warn('Police chase toggle error:', err);
          shutoPoliceActive = false;
          shutoPoliceWatchMode = false;
          if (typeof carRoot !== 'undefined' && carRoot) carRoot.visible = true;
          const _pwEl = document.getElementById('hud-police-watch');
          if (_pwEl) _pwEl.classList.add('hidden');
          syncShutoPoliceUi();
        }
      }
      document.getElementById('btn-shuto-police')?.addEventListener('click', () => toggleShutoPoliceChase());

      // β14.3: Zero-allocation 2D Oriented Bounding Box overlap test (4-axis SAT) in road (s, lat) frame
    function _polObbOverlap2D(ds, dLat, yawA, yawB, hLA, hWA, hLB, hWB) {
      const cA = Math.cos(yawA), sA = Math.sin(yawA);
      const cB = Math.cos(yawB), sB = Math.sin(yawB);
      let dist = Math.abs(ds * cA + dLat * sA);
      let rad = hLA + hLB * Math.abs(cB * cA + sB * sA) + hWB * Math.abs(-sB * cA + cB * sA);
      if (dist > rad) return false;
      dist = Math.abs(-ds * sA + dLat * cA);
      rad = hWA + hLB * Math.abs(-cB * sA + sB * cA) + hWB * Math.abs(sB * sA + cB * cA);
      if (dist > rad) return false;
      dist = Math.abs(ds * cB + dLat * sB);
      rad = hLB + hLA * Math.abs(cA * cB + sA * sB) + hWA * Math.abs(-sA * cB + cA * sB);
      if (dist > rad) return false;
      dist = Math.abs(-ds * sB + dLat * cB);
      rad = hWB + hLA * Math.abs(-cA * sB + sA * cB) + hWA * Math.abs(sA * sB + cA * cB);
      if (dist > rad) return false;
      return true;
    }

      // UMOU15-BEGIN
      function makePatrol15(road, speed = 36) {
        const cp = {...CAR_PARAMS,...CAR_ENGINE_SPECS.r33, carId:'r33_patrol', maxBoostBar:2.2,
          gearRatios:[3.05,2.02,1.48,1.13,0.90], finalDrive:3.6, brakeTorque:4200};
        // Calibrate the nominal full-boost crank power, leaving the turbo dynamics intact.
        const map = 101.325 + cp.maxBoostBar * 100;
        let lo=8, hi=20;
        for(let pass=0;pass<16;pass++){
          cp.baseBmepBar=(lo+hi)/2;
          let peak=0;
          for(let r=3000;r<=8000;r+=100)peak=Math.max(peak,getEnginePhysics(cp,r,map,true).powerKw);
          if(peak<750*0.73549875)lo=cp.baseBmepBar;else hi=cp.baseBmepBar;
        }
        cp.gearMaxSpeeds=computeTheoreticalGearMaxSpeeds(cp);
        const setup={...REAL_SETUP_DEFAULTS,physicsMode:'real',maxBoostBar:cp.maxBoostBar,finalDrive:cp.finalDrive,
          brakeTorqueNm:cp.brakeTorque,clutchMaxTorque:1200,turboResponseMul:1.45};
        cp.gearRatios.forEach((g,i)=>setup['gear'+(i+1)]=g);
        const n=road[0], yaw=Math.atan2(n.tx,n.tz);
        const ctx=createSimContext({carParams:cp,setup,drivetrain:'awd',tireCompound:'semislick',
          tcsEnabled:true,absEnabled:true,gear0:3,vz0:speed,rpm0:speed/cp.wheelRadius*setup.gear3*cp.finalDrive*30/Math.PI});
        ctx.isAi=true;
        Object.assign(ctx.world,{activeWorld:'nring',isShutoRace:true,nringNodes:road.map(p=>({...p,e:p.e||0,crown:0,bowl:0})),nringClosestIdx:0,nringYBase:0});
        Object.assign(ctx.state,{x:n.x,y:n.y,z:n.z,physY:n.y,prevRoadY:n.y,yaw,vx:n.tx*speed,vz:n.tz*speed});
        ctx.inputs.wheelDragActive=true;
        return ctx;
      }
      function prepare15(ctx, tune={"preview":0.25,"bound":3,"fit":0.7681,"damp":0.0086}) {
        const a=ctx.world.nringNodes, N=a.length;
        const cap=new Float64Array(N), curve=new Float64Array(N);
        for(let i=0;i<N;i++){
          const p=a[(i+N-4)%N],q=a[(i+4)%N];
          const k=Math.atan2(p.tz*q.tx-p.tx*q.tz,p.tx*q.tx+p.tz*q.tz)/16;
          curve[i]=k;
          cap[i]=Math.min(82,Math.sqrt((tune.grip||10.5)/Math.max(.0001,Math.abs(k))));
        }
        // Backward braking envelope, twice for the seam of the closed circuit.
        for(let i=2*N-1;i>=0;i--){
          const next=cap[(i+1)%N];
          cap[i%N]=Math.min(cap[i%N],Math.sqrt(next*next+4*(tune.decel||8)));
        }
        Object.assign(ctx,{cap,curve,tune,goal:0,limit:82,planTick:0,index:0,lat:0});
      }
      function drive15(ctx,cars){
        const st=ctx.state,a=ctx.world.nringNodes,N=a.length,i=ctx.world.nringClosestIdx,n=a[i];
        const v=Math.hypot(st.vx,st.vz),dx=st.x-n.x,dz=st.z-n.z;
        const y=dx*n.nx+dz*n.nz,vy=st.vx*n.nx+st.vz*n.nz;
        const index=i+(dx*n.tx+dz*n.tz)*.5;
        const look=Math.round(v*.085),k=ctx.curve[(i+look)%N];
        const tangent=Math.atan2(n.tx,n.tz);
        const heading=Math.atan2(Math.sin(st.yaw-tangent),Math.cos(st.yaw-tangent));
        if(ctx.planTick++%12===0)plan15(ctx,cars,index,y,vy,v);
        const target=Math.min(ctx.limit,ctx.cap[(i+Math.round(v*.12))%N]);
        // Optional anticipatory countersteer, no access to future traffic.
        const offset=ctx.goal-y;
        const adjust=offset*vy>0?Math.sign(vy)*Math.min(Math.abs(offset),Math.abs(vy)*(ctx.tune.returnTime||0)):0;
        const err=Math.max(-1.43,Math.min(1.43,y-ctx.goal+adjust));
        // Counter lateral momentum when approaching a target, including the short steering lag.
        const toward=(ctx.goal-y)*vy>0;
        const brakingDistance=vy*vy/18+.12*Math.abs(vy);
        const residual=brakingDistance-Math.abs(y-ctx.goal);
        const weight=toward?Math.max(0,Math.min(1,(residual+.45)/.9)):Math.abs(err)<.6?.5:0;
        const counter=weight*vy*(ctx.tune.damp||0);
        const steer=(2.72+.0008*v*v)*k+(.039*err+.011*vy+counter)*Math.min(1,32/Math.max(v,1))
          -.36*heading-.09*(st.yawRate-v*k);
        const input=ctx.inputs;
        input.wheelManualDeg=-450*Math.sign(steer)*Math.pow(Math.min(1,Math.abs(steer)/ctx.carParams.maxSteer),1/1.15);
        const dv=target-v;
        input.sliderThrottle=Math.min(1,Math.max(0,(dv+.25)/(ctx.tune.ramp||2.5)));
        input.brakeAnalog=Math.min(v < 1 ? .35 : Math.abs(st.yawRate)*v > 10 ? .55 : 1,Math.max(0,(-dv-.25)/2.1));
        // Offline counterfactual probes only. No recorded inputs in normal evaluation.
        const probe=ctx.tune.probe;
        if(probe && ctx.planTick>probe.from && ctx.planTick<=probe.until){
          const phase=(ctx.planTick-probe.from)/(probe.until-probe.from);
          input.wheelManualDeg=Math.max(-450,Math.min(450,input.wheelManualDeg+probe.wheel*Math.sin(Math.PI*phase)));
          input.sliderThrottle*=probe.gas;
        }
        stepPhysicsCore(ctx,1/240);
        const j=ctx.world.nringClosestIdx,m=a[j];
        ctx.lat=(st.x-m.x)*m.nx+(st.z-m.z)*m.nz;
        ctx.index=j+((st.x-m.x)*m.tx+(st.z-m.z)*m.tz)*.5;
      }
      function plan15(c,cars,index,y,vy,v){
        const N=c.curve.length, obs=[],limit=c.cap[(Math.floor(index)+N)%N];
        const edge=Math.min(3.2,c.world.nringNodes[c.world.nringClosestIdx].w/2-1.5);
        const clamp=x=>Math.max(-edge,Math.min(edge,x));
        const prev=clamp(c.goal);
        const options=[prev,0,clamp(3.45),clamp(-3.45),clamp(y+vy*.35)];
        for(let i=0;i<cars.length;i++){
          const o=cars[i];
          if(o.seg!=='main'||(c.night?i%9>=4:i%3===2))continue;
          const s=2*((o.nodeF-index+1.5*N)%N-.5*N);
          if(s< -30||s>230)continue;
          const l=o._actualLat??o.laneOff;
          obs.push({s,l,d:o.targetLaneOff-l,v:o.speedMps});
          if(s>0&&s<110){
            const time=Math.min(1.3,s/Math.max(1,v-o.speedMps));
            const pass=l+(c.tune.lead||0)*(o.targetLaneOff-l)*Math.min(1,time*.75);
            options.push(clamp(pass-2.55),clamp(pass+2.55));
          }
        }
        let best=-Infinity, selected=prev, velocity=limit;
        // Short-horizon model fitted to 0.20 s deltas; taper to the old model for the unobserved tail.
        const ka=v<30?3.14:v<45?4.91:4.80, kd=v<30?1.81:v<45?2.74:2.29;
        const fit=c.tune.fit??1;
        const latAccel=(e,u,t)=>{
          const a=9.5*e-5.6*u;
          const b=ka*Math.max(-1.43,Math.min(1.43,e))-kd*u;
          const f=fit*Math.max(0,Math.min(1,1-(t-.2)/(c.tune.fade||.6)));
          return Math.max(-10,Math.min(10,a))*(1-f)+Math.max(-10,Math.min(10,b))*f;
        };
        const paths=[]; const pad=c.tune.pad||2.24;
        for(let b=0;b<options.length;b++){
          const goal=options[b];
          if(options.some((x,k)=>k<b&&Math.abs(x-goal)<.18))continue;
          const change=Math.abs(goal-prev);
          if(change>.15 && (Math.abs(goal-y)>6.4||obs.some(o=>Math.abs(o.s)<7&&
            (o.l-y)*Math.sign(goal-y)>0&&Math.abs(o.l-y)<Math.abs(goal-y)+2.15)))continue;
          let cap=limit,risk=0,exit=82,lat=y,dy=vy;
          for(let k=1;k<=24;k++){
            const t=k*.1,last=lat;
            dy+=.1*latAccel(goal-lat,dy,t);
            lat+=.1*dy;
            for(const o of obs){
              const l=o.l+o.d*Math.min(1,t*.75);
              if(l<Math.min(last,lat)-pad||l>Math.max(last,lat)+pad)continue;
              const dv=v-o.v,gap=o.s-dv*t;
              if(Math.abs(gap)<5.3+.05*Math.abs(dv))risk=Math.max(risk,62*Math.max(0,1.5-t));
              if(o.s<=0)continue;
              // Only discount a car behind us if the projected gap also withstands a braking margin.
              if(c.tune.past && dv>0 && gap < -8-2.5*t*t)continue;
              if(k===24||gap<6+3*t*t){
                const room=o.s-7.3-Math.max(0,dv)*.23;
                const safe=o.v+(room>0?Math.sqrt(17*room):room*1.3);
                cap=Math.min(cap,safe);
                if(k===24)exit=Math.min(exit,safe);
              }
            }
          }
          const bias=c.tune.bias??.48;
          const carry=(c.tune.carry||0)*Math.min(12,Math.max(-12,exit-v));
          // Compare likely closing speed to the remaining space at the end of the current maneuver.
          const headroom=Math.max(-15,Math.min(10,Math.min(limit,exit)-v));
          const clear=(c.tune.flow||0)*Math.min(0,headroom);
          const score=clear+carry+cap+.5*Math.min(exit,v+20)+bias*goal-risk-change*(Math.abs(prev-y)>.8?2.2:.08)-.22*Math.abs(goal-y)-.55*Math.max(0,-vy*Math.sign(goal-y));
          paths.push({goal,cap,score});if(score>best){best=score;selected=goal;velocity=cap;}
        }

        // Two-stage preview. Keep the original immediate speed envelope and vetoes.
        if(c.tune.preview!==0 && obs.some(o=>o.s>0 && o.s<125)){
          const gain=c.tune.preview??0.65;
          let top=-Infinity;
          const base=selected;
          let baseForecast=-Infinity;
          const forecasts=[];
          for(const a of paths){
            if(a.score<best-10 && a.goal!==prev)continue;
            let future=-Infinity;
            // Future lane changes are hypotheses. Only the first action is applied before replanning.
            const multi=c.tune.timing;
            const goals=multi?[...new Set([a.goal,0,edge,-edge])]:[a.goal,0,edge,-edge];
            for(const exitGoal of goals){
             const cuts=multi && exitGoal!==a.goal?[multi,6,9]:[6];
             for(const cut of cuts){
              let x=y,u=vy,s=0,w=v,cost=0,blocked=false;
              for(let k=1;k<=15;k++){
                const t=k*.2, aim=k<=cut?a.goal:exitGoal;
                const before=x, oldS=s;
                u+=.2*latAccel(aim-x,u,t);
                x+=u*.2;
                let target=c.cap[(Math.floor(index+s*.5)+N)%N];
                if(k<=cut)target=Math.min(target,a.cap);
                let accel=Math.max(-9,Math.min(4,(target-w)*2));
                s+=.2*w+.02*accel;w=Math.max(0,w+.2*accel);
                cost+=.012*u*u+.012*Math.max(0,-accel);
                for(const o of obs){
                  const left=o.l+o.d*Math.min(1,(t-.2)*.75)-before;
                  const right=o.l+o.d*Math.min(1,t*.75)-x;
                  if(Math.min(left,right)>pad||Math.max(left,right)<-pad)continue;
                  const g0=o.s+o.v*(t-.2)-oldS,g1=o.s+o.v*t-s;
                  if(Math.min(g0,g1)<5.6 && Math.max(g0,g1)>-5.6){blocked=true;break}
                  if(k===15 && g1>0)cost+=Math.max(0,w-o.v-Math.sqrt(14*Math.max(0,g1-6)));
                }
                if(blocked)break;
              }
              if(!blocked)future=Math.max(future,s+.7*w-cost);
             }
            }
            if(a.goal===base)baseForecast=future;
            forecasts.push({a,future});
          }
          // A prediction discontinuity must never override a large immediate safety cost.
          for(const {a,future} of forecasts){
            const bound=c.tune.bound??4;
            const blend=Number.isFinite(baseForecast)?Math.min(bound,Math.max(-bound,gain*(future-baseForecast))):Number.isFinite(future)?bound:0;
            const reversal=(a.goal-y)*vy<0 && Math.abs(prev-y)>.9 && Math.abs(a.goal-prev)>.7;
            const penalty=reversal?(c.tune.lock||0)*Math.min(1,Math.abs(vy)):0;
            const moving=Math.abs(y-prev)>.8;
            // A lead car that would force a speed cut overrides the anti-weave preference.
            const stable=paths[0].goal===prev && paths[0].cap>=v-1 && paths[0].score>=best-3;
            const redirect=moving && stable && Math.abs(a.goal-prev)>.7;
            const value=a.score+blend-penalty-(redirect?(c.tune.keep||0):0);
            if(value>top){top=value;selected=a.goal;velocity=a.cap}
          }
        }
        c.limit=Math.max(0,velocity);c.goal=selected;
      }
      // UMOU15-END
      // The traffic pass has just resolved player/traffic OBB contacts on the
      // watch anchor. Import its impulse once; do not run legacy patrol physics.
      function tickPatrol15(u,dt,night) {
        const ctx=u._driver15,st=ctx.state,road=ctx.world.nringNodes;
        if(ctx.started && (state.x!==st.x || state.z!==st.z)) {
          Object.assign(st,{x:state.x,z:state.z,vx:state.vx,vz:state.vz,yawRate:state.yawRate});
          u._logTrafHit=true;
        }
        ctx.started=true;
        ctx.night=night;
        ctx.phase=(ctx.phase||0)+dt*240;
        const ticks=Math.floor(ctx.phase+1e-9);
        ctx.phase-=ticks;
        for(let t=0;t<ticks;t++) {
          drive15(ctx,shutoTrafficCars);
          if(Math.abs(ctx.lat)>road[ctx.world.nringClosestIdx].w*.5-1.4)u._logWallHit=true;
        }
        const n=road[ctx.world.nringClosestIdx];
        u.idxF=(ctx.index+road.length)%road.length;
        u.lat=ctx.lat;
        u._planLat=u._targetLatLag=ctx.goal;
        u.spd=Math.hypot(st.vx,st.vz);
        u.yaw=st.yaw;u._yawRate=st.yawRate;
        u._yawOff=st.yaw-Math.atan2(n.tx,n.tz);
        u._vLat=st.vx*Math.cos(st.yaw)-st.vz*Math.sin(st.yaw);
        u._steer=st.steerAngle;u._rpm=st.rpm;
        u._gear=st.gear-1;u._dispGear=st.gear;
        u._dispThrottle=ctx.telemetry.effThrottle;
        u._dispBrake=st.brakePedalPos||0;
        u.pitch=st.pitch+st.roadPitch;u.roll=st.roll+st.roadRoll;
        const v=u.vis;
        v.grp.visible=true;
        v.grp.position.set(st.x,st.y+.02,st.z);
        v.grp.rotation.order='YXZ';
        v.grp.rotation.set(u.pitch,u.yaw,u.roll);
        v.hlGroup.visible=night;
        const flash=Math.sin(shutoPoliceLightT*15.5)>0;
        v.redMatL.color.setHex(flash ? 0xff2a2a:0x550000);
        v.redMatR.color.setHex(flash ? 0x550000:0xff2a2a);
        v.glowMatL.opacity=flash ? .38:.03;
        v.glowMatR.opacity=flash ? .03:.38;
        v.grilleStrobeMatL.color.setHex(flash ? 0xff2222:0x440000);
        v.grilleStrobeMatR.color.setHex(flash ? 0x440000:0xff2222);
        v.brakeMat.color.setHex(u._dispBrake>.18?0xff2020:0x660000);
      }
    function stepShutoPoliceChase(dt) {
        if (!shutoPoliceActive || activeWorld !== 'shuto' || !shutoRoadObj || typeof shutoRoadObj.query !== 'function') {
          if (shutoPoliceUnits.length > 0) { releaseAllPoliceVisuals(); shutoPoliceUnits = []; }
          const hud = document.getElementById('hud-police-alert');
          if (hud) hud.classList.add('hidden');
          return;
        }
        const lapLeader = shutoPoliceWatchMode && shutoPoliceUnits[0];
        const qP = lapLeader && lapLeader._lap
          ? { seg: 'main', i: Math.floor(lapLeader.idxF), lat: lapLeader.lat, half: 6 }
          : shutoRoadObj.query(state.x, state.z, shutoQueryHint, state.y);
        if (!qP || !shutoRoadObj.nodes[qP.seg]) return;

        if (shutoPoliceWatchMode) {
          if (typeof carRoot !== 'undefined' && carRoot) carRoot.visible = false;
          shutoPoliceWatchTime += dt;
          shutoPoliceBusted = false;
          shutoPoliceCleared = false;
          shutoPoliceIntroActive = false;
          shutoPoliceCruising = false;
          shutoPoliceBustPct = 0;
          const _al = document.getElementById('hud-police-alert');
          if (_al) _al.classList.add('hidden');
        }
        if (shutoPoliceBusted) {
          state.vx *= Math.exp(-8.0 * dt);
          state.vz *= Math.exp(-8.0 * dt);
          return;
        }

        if (!shutoPoliceIntroActive && !shutoPoliceCruising && !shutoPoliceBusted && !shutoPoliceCleared) {
          shutoPoliceChaseTime += dt;
        }
        shutoPoliceLightT += dt;
        if (shutoPoliceRadioT > 0) shutoPoliceRadioT -= dt;
        if (shutoPoliceCooldown > 0) shutoPoliceCooldown -= dt;

        const pSpd = Math.hypot(state.vx, state.vz);
        const pKmh = pSpd * 3.6;
        if (!shutoPoliceIntroActive && !shutoPoliceCruising && !shutoPoliceBusted && !shutoPoliceCleared) {
          if (pKmh > shutoPoliceMaxKmh) shutoPoliceMaxKmh = pKmh;
          if (shutoPoliceUnits.length > shutoPoliceMaxUnits) shutoPoliceMaxUnits = shutoPoliceUnits.length;
          // Near-miss detection against traffic cars at >100 km/h
          if (pKmh > 100 && typeof shutoTrafficCars !== 'undefined' && shutoTrafficCars.length) {
            for (let nmi = 0; nmi < shutoTrafficCars.length; nmi++) {
              const tc = shutoTrafficCars[nmi];
              if (tc.seg !== qP.seg) continue;
              const arrT = shutoRoadObj.nodes[tc.seg];
              if (!arrT) continue;
              const nT = arrT[Math.floor(tc.nodeF) % arrT.length];
              if (!nT) continue;
              const dN = Math.hypot(state.x - nT.x, state.z - nT.z);
              if (dN < 7.5 && Math.abs(qP.lat - tc.laneOff) > 1.75 && Math.abs(qP.lat - tc.laneOff) < 4.2) {
                const nmKey = nmi + '_' + Math.floor(shutoPoliceChaseTime * 0.5);
                if (!shutoPoliceNearMissSet.has(nmKey)) {
                  shutoPoliceNearMissSet.add(nmKey);
                  shutoPoliceNearMisses++;
                }
              }
            }
          }
        }
        const pArr = shutoRoadObj.nodes[qP.seg];
        const pNode = pArr[qP.i];
        const pSin = Math.sin(state.yaw), pCos = Math.cos(state.yaw);
        const fwdDot = pNode ? (pSin * pNode.tx + pCos * pNode.tz) : 1;
        const isNightNow = (typeof timeOfDay !== 'undefined' && timeOfDay === 'night');

        // === ESCALATING DISPATCH LOGIC (When to add reinforcement units!) ===
        // 1) Wrong-way driving (逆走検知) -> dispatch oncoming unit ahead!
        if (fwdDot < -0.45 && pKmh > 14) shutoPoliceWrongWayT += dt;
        else shutoPoliceWrongWayT = Math.max(0, shutoPoliceWrongWayT - dt * 0.5);
        shutoPoliceBranchCd = Math.max(0, shutoPoliceBranchCd - dt);
        const hasOncoming = shutoPoliceUnits.some(u => u.dir < 0);
        // Trigger 1 ONLY: Wrong-way driving -> +1 oncoming intercept unit from ahead (active chase only)
        if (!(lapLeader && lapLeader._driver15) && !shutoPoliceCruising && shutoPoliceWrongWayT > 1.1 && shutoPoliceUnits.length < 4 && !hasOncoming) {
          spawnPoliceUnit(qP, -82, -1, 'oncoming', -1, '無線: 逆走車確認! 迎撃車接近中!');
        }
        // Trigger 2 ONLY: Branch / junction split onto a different road segment -> +1 reinforcement
        if (!shutoPoliceLastPlayerSeg) {
          shutoPoliceLastPlayerSeg = qP.seg;
        } else if (qP.seg !== shutoPoliceLastPlayerSeg) {
          const separated = shutoPoliceUnits.some(u => u.seg !== qP.seg);
          shutoPoliceLastPlayerSeg = qP.seg;
          if (!shutoPoliceCruising && separated && shutoPoliceBranchCd <= 0 && shutoPoliceUnits.length < 4) {
            shutoPoliceBranchCd = 6.0;
            const nextNo = shutoPoliceUnits.length + 1;
            spawnPoliceUnit(qP, -34, 1, 'flank', (nextNo % 2 === 0 ? -1 : 1), '無線: 分岐進入! ' + nextNo + '号車 増援!');
          }
        }

        let minDist = 1e9, closestVClose = 0, closestSpd = 0;

        for (let ui = 0; ui < shutoPoliceUnits.length; ui++) {
          const u = shutoPoliceUnits[ui];
          if (shutoPoliceWatchMode && u._driver15) { tickPatrol15(u,dt,isNightNow); continue; }
          // Re-sync road segment if player took a branch ramp or PA loop (preserve gap & stagger)
          if (u.seg !== qP.seg) {
            const arrOld = shutoRoadObj.nodes[u.seg];
            let prevDistM = 52;
            if (arrOld && arrOld.length > 1) {
              const oldI = THREE.MathUtils.clamp(Math.floor(u.idxF), 0, arrOld.length - 1);
              prevDistM = THREE.MathUtils.clamp(Math.hypot(state.x - arrOld[oldI].x, state.z - arrOld[oldI].z), 44, 360);
            }
            const arrNew = shutoRoadObj.nodes[qP.seg];
            const N_n = arrNew.length;
            const closedN = (qP.seg === 'main' || qP.seg === 'main_in' || qP.seg === 'oval_pa');
            const _sn0 = arrNew[Math.max(0, Math.min(N_n - 1, qP.i))];
            const _sn1 = arrNew[closedN ? ((qP.i + 1) % N_n) : Math.min(N_n - 1, qP.i + 1)] || _sn0;
            const _segLenN = (_sn0 && _sn1) ? Math.max(0.5, Math.hypot(_sn1.x - _sn0.x, _sn1.z - _sn0.z)) : 2.0;
            const keepNodes = Math.max(20, Math.round(prevDistM / _segLenN)) + ui * Math.max(4, Math.round(16.0 / _segLenN));
            u.seg = qP.seg;
            u.idxF = closedN
              ? (((qP.i + (u.dir < 0 ? -Math.max(Math.round(165.0 / _segLenN), keepNodes) : -keepNodes)) % N_n) + N_n) % N_n
              : Math.max(0, qP.i - keepNodes);
            const _sOwnNode = arrNew[closedN ? (((Math.floor(u.idxF) % N_n) + N_n) % N_n) : Math.max(0, Math.min(N_n - 1, Math.floor(u.idxF)))];
            const _sOwnHalf = (_sOwnNode && typeof _sOwnNode.w === 'number' && _sOwnNode.w > 2.0) ? (_sOwnNode.w * 0.5) : qP.half;
            const _sHalf = Math.max(1.2, _sOwnHalf - 1.6);
            const _sLanes = [qP.lat, 0, -3.45, 3.45].map(v => THREE.MathUtils.clamp(v, -_sHalf, _sHalf));
            let _bestSLat = _sLanes[0], _bestSClr = -1;
            for (let _sl = 0; _sl < _sLanes.length; _sl++) {
              let _clr = 999;
              if (typeof shutoTrafficCars !== 'undefined' && shutoTrafficCars.length) {
                for (let _ti = 0; _ti < shutoTrafficCars.length; _ti++) {
                  const _tc = shutoTrafficCars[_ti];
                  if (_tc.seg !== u.seg) continue;
                  let _dI = ((typeof _tc.nodeF === 'number') ? _tc.nodeF : 0) - u.idxF;
                  if (closedN) { if (_dI < -N_n * 0.5) _dI += N_n; if (_dI > N_n * 0.5) _dI -= N_n; }
                  const _dsS = Math.abs(_dI * _segLenN);
                  const _tcL = (typeof _tc._actualLat === 'number') ? _tc._actualLat : (_tc.laneOff || 0);
                  if (_dsS < 22.0 && Math.abs(_tcL - _sLanes[_sl]) < 2.55 && _dsS < _clr) _clr = _dsS;
                }
              }
              if (_clr > _bestSClr) { _bestSClr = _clr; _bestSLat = _sLanes[_sl]; }
              if (_clr >= 999) break;
            }
            u.lat = _bestSLat;
            u._planLat = _bestSLat;
            u._planHoldT = 0.45;
            u._planFails = [];
            u._polCd = 0;
            u._polPlayerCd = 0;
            u.latVel = 0;
            u._vLat = 0;
            u._yawRate = 0;
            u._yawOff = 0;
            u._steer = 0;
            u._axPrev = 0;
            u._targetLatLag = u.lat;
          }

          const arr = shutoRoadObj.nodes[u.seg];
          const N_s = arr.length;
          const closed = (u.seg === 'main' || u.seg === 'main_in' || u.seg === 'oval_pa');
          const idxI = closed ? (((Math.floor(u.idxF) % N_s) + N_s) % N_s) : Math.max(0, Math.min(N_s - 2, Math.floor(u.idxF)));
          const idxN = closed ? ((idxI + 1) % N_s) : Math.min(N_s - 1, idxI + 1);
          const segLen = Math.max(0.5, Math.hypot(arr[idxN].x - arr[idxI].x, arr[idxN].z - arr[idxI].z));

          let dIdx = qP.i - u.idxF;
          if (closed) {
            if (dIdx < -N_s * 0.5) dIdx += N_s;
            if (dIdx > N_s * 0.5) dIdx -= N_s;
          }
          const dsToPlayer = dIdx * segLen; // positive = player ahead in road forward dir

          // β14.9.1: 380 km/h AWD Interceptor (AWD traction circle, curve-only trail braking, high-speed curve tracking, weaveAvg 240.2 km/h)
          let vCurveCap = 105.6;
          const latGCap = 15.18; // β14.54: RL-optimized pursuit cornering limit (<230s main lap)
          for (const offK of [0, 4, 8, 13, 19, 27, 37, 49, 63, 78]) {
            const kk = closed ? (((idxI + offK * u.dir) % N_s) + N_s) % N_s : THREE.MathUtils.clamp(idxI + offK * u.dir, 0, N_s - 1);
            const kn = arr[kk];
            if (kn) {
              const kAbs = Math.abs(kn.kap || 0);
              const vCorner = Math.sqrt(latGCap / Math.max(0.00035, kAbs));
              const vAllow = Math.sqrt(vCorner * vCorner + 2.0 * 15.82 * Math.max(0, offK * segLen));
              if (vAllow < vCurveCap) vCurveCap = vAllow;
            }
          }

          let tgtSpd = pSpd;
          if (shutoPoliceCruising) {
            u.dir = 1;
            const cruiseLane = (ui % 3 === 0) ? -3.6 : (ui % 3 === 1 ? 0 : 3.6);
            tgtSpd = Math.min(22.0 + (ui % 3) * 3.0, vCurveCap);
            u.flankSide = 0;
            u.targetCruiseLat = cruiseLane;
          } else if (u.dir < 0) {
            // β13.8: ONCOMING intercept unit — never flips 180° in view; recycles cleanly out of sight!
            tgtSpd = Math.min(44.0, vCurveCap);
            if (dsToPlayer > 140) {
              const _onBack = Math.max(24, Math.round(190.0 / Math.max(0.5, segLen)));
              if (shutoPoliceWrongWayT > 0.4) {
                // Re-stage well ahead in wrong-way direction
                u.idxF = closed ? ((qP.i - _onBack + N_s) % N_s) : Math.max(0, qP.i - _onBack);
              } else {
                // Player corrected heading: re-enter as normal chaser out of sight behind player
                u.dir = 1;
                u.role = 'chase';
                u.idxF = closed ? ((qP.i - _onBack + N_s) % N_s) : Math.max(0, qP.i - _onBack);
              }
              u._vLat = 0;
              u._yawRate = 0;
              u._yawOff = 0;
              u._steer = 0;
              u._axPrev = 0;
              u.latVel = 0;
              u._targetLatLag = u.lat;
              const _ri = closed ? (((Math.floor(u.idxF) % N_s) + N_s) % N_s) : THREE.MathUtils.clamp(Math.floor(u.idxF), 0, N_s - 1);
              if (arr[_ri]) u.yaw = Math.atan2(arr[_ri].tx * u.dir, arr[_ri].tz * u.dir);
            }
          } else {
            // β14.4: High-speed de-rubberbanded real pursuit envelope (~320 km/h top, ~220 km/h avg weave!)
            if (!(typeof shutoPoliceWatchMode !== 'undefined' && shutoPoliceWatchMode) && dsToPlayer > 360) {
              // β14.10: Safe warp respawn — scan for clear longitudinal & lateral slot, reset posture
              const _wOwnNode = arr[closed ? (((qP.i - 96) % N_s + N_s) % N_s) : Math.max(0, Math.min(N_s - 1, qP.i - 96))];
              const _wOwnHalf = (_wOwnNode && typeof _wOwnNode.w === 'number' && _wOwnNode.w > 2.0) ? (_wOwnNode.w * 0.5) : qP.half;
              const _wHalf = Math.max(1.4, _wOwnHalf - 1.38);
              const _wLanes = [3.45, 0, -3.45, 1.75, -1.75].map(v => THREE.MathUtils.clamp(v, -_wHalf, _wHalf));
              let _bestWarpIdx = closed ? ((qP.i - 96 + N_s) % N_s) : Math.max(0, qP.i - 96);
              let _bestWarpLat = 0;
              let _bestWarpClear = -1;
              let _foundWarp = false;
              const _wStep = Math.max(1, Math.round(8.0 / Math.max(0.5, segLen)));
              const _wMin = Math.max(12, Math.round(180.0 / Math.max(0.5, segLen)));
              const _wMax = Math.max(_wMin + _wStep * 4, Math.round(290.0 / Math.max(0.5, segLen)));
              for (let _wOff = _wMin; _wOff <= _wMax && !_foundWarp; _wOff += _wStep) {
                const _candIdx = closed ? ((qP.i - _wOff + N_s) % N_s) : Math.max(0, qP.i - _wOff);
                for (let _wl = 0; _wl < _wLanes.length; _wl++) {
                  const _cLat = _wLanes[_wl];
                  let _minCl = 999;
                  let _fwdRunway = 85.0;
                  if (typeof shutoTrafficCars !== 'undefined' && shutoTrafficCars.length) {
                    for (let _ti = 0; _ti < shutoTrafficCars.length; _ti++) {
                      const _tc = shutoTrafficCars[_ti];
                      if (_tc.seg !== u.seg) continue;
                      let _dI = ((typeof _tc.nodeF === 'number') ? _tc.nodeF : 0) - _candIdx;
                      if (closed) { if (_dI < -N_s * 0.5) _dI += N_s; if (_dI > N_s * 0.5) _dI -= N_s; }
                      const _dsSigned = _dI * segLen;
                      const _dsW = Math.abs(_dsSigned);
                      const _tcL = (typeof _tc._actualLat === 'number') ? _tc._actualLat : (_tc.laneOff || 0);
                      if (Math.abs(_tcL - _cLat) < 2.65) {
                        if (_dsW < 24.0 && _dsW < _minCl) _minCl = _dsW;
                        if (_dsSigned > 0 && _dsSigned < _fwdRunway) _fwdRunway = _dsSigned;
                      }
                    }
                  }
                  if (_minCl >= 24.0) _minCl = 24.0 + _fwdRunway;
                  for (let _oj = 0; _oj < shutoPoliceUnits.length; _oj++) {
                    if (_oj === ui) continue;
                    const _o = shutoPoliceUnits[_oj];
                    if (_o.seg !== u.seg) continue;
                    let _dIO = _o.idxF - _candIdx;
                    if (closed) { if (_dIO < -N_s * 0.5) _dIO += N_s; if (_dIO > N_s * 0.5) _dIO -= N_s; }
                    const _dsWO = Math.abs(_dIO * segLen);
                    if (_dsWO < 18.0 && Math.abs(_o.lat - _cLat) < 2.65) {
                      if (_dsWO < _minCl) _minCl = _dsWO;
                    }
                  }
                  // β14.11: Prefer warp slots with open 24..95m forward sightline
                  let _fwdOpen = 95.0;
                  if (_minCl >= 999 && typeof shutoTrafficCars !== 'undefined' && shutoTrafficCars.length) {
                    for (let _ti2 = 0; _ti2 < shutoTrafficCars.length; _ti2++) {
                      const _tc2 = shutoTrafficCars[_ti2];
                      if (_tc2.seg !== u.seg) continue;
                      let _dI2 = ((typeof _tc2.nodeF === 'number') ? _tc2.nodeF : 0) - _candIdx;
                      if (closed) { if (_dI2 < -N_s * 0.5) _dI2 += N_s; if (_dI2 > N_s * 0.5) _dI2 -= N_s; }
                      const _dsW2 = _dI2 * segLen;
                      const _tcL2 = (typeof _tc2._actualLat === 'number') ? _tc2._actualLat : (_tc2.laneOff || 0);
                      if (_dsW2 >= 24.0 && _dsW2 < _fwdOpen && Math.abs(_tcL2 - _cLat) < 2.35) {
                        _fwdOpen = _dsW2;
                      }
                    }
                  }
                  const _slotScore = (_minCl >= 999 ? 1000.0 + _fwdOpen : _minCl);
                  if (_slotScore > _bestWarpClear) {
                    _bestWarpClear = _slotScore;
                    _bestWarpIdx = _candIdx;
                    _bestWarpLat = _cLat;
                  }
                  if (_minCl >= 999 && _fwdOpen >= 90.0) { _foundWarp = true; break; }
                }
              }
              u.idxF = _bestWarpIdx;
              u.lat = _bestWarpLat;
              u._planLat = _bestWarpLat;
              u._targetLatLag = _bestWarpLat;
              u._planHoldT = 0.48;
              u._planFails = [];
              u._vLat = 0;
              u._yawRate = 0;
              u._yawOff = 0;
              u._steer = 0;
              u._axPrev = 0;
              u.latVel = 0;
              u._polCd = 0;
              u._polPlayerCd = 0;
              // β14.26: Give warped interceptor a catch-up speed margin to prevent post-warp stall loop
              u.spd = Math.min(Math.max(pSpd + 10.0, 44.0), 62.0, vCurveCap);
              const _wRi = closed ? (((Math.floor(u.idxF) % N_s) + N_s) % N_s) : THREE.MathUtils.clamp(Math.floor(u.idxF), 0, N_s - 1);
              if (arr[_wRi]) u.yaw = Math.atan2(arr[_wRi].tx * u.dir, arr[_wRi].tz * u.dir);
              tgtSpd = Math.min(105.6, vCurveCap);
            } else if (typeof shutoPoliceIntroActive !== 'undefined' && shutoPoliceIntroActive) {
              // β14.11: Hold realistic trailing gap (55..65m) during countdown intro
              if (dsToPlayer > 68.0) tgtSpd = Math.min(105.6, pSpd + 10.0, vCurveCap);
              else if (dsToPlayer > 52.0) tgtSpd = pSpd;
              else tgtSpd = Math.max(10.0, pSpd - (52.0 - dsToPlayer) * 0.45);
            } else if (dsToPlayer > 48.0) {
              tgtSpd = Math.min(105.6, vCurveCap);
            } else if (dsToPlayer > 14.0) {
              const _vMatch = Math.sqrt(Math.max(0, (pSpd + 2.0) * (pSpd + 2.0) + 2.0 * 9.5 * (dsToPlayer - 11.5)));
              tgtSpd = Math.min(105.6, _vMatch);
            } else if (dsToPlayer > 0) {
              tgtSpd = Math.max(8.0, pSpd * 0.96);
            } else if (dsToPlayer < -18) {
              tgtSpd = Math.max(8.0, pSpd * 0.72);
            } else {
              tgtSpd = Math.max(12.0, pSpd * 0.95);
            }
            tgtSpd = (typeof shutoPoliceWatchMode !== 'undefined' && shutoPoliceWatchMode) ? Math.min(105.6, vCurveCap) : Math.min(tgtSpd, vCurveCap, 105.6);
          }

          // β13.9: Persistent role separation (no synchronized Math.sin!) + humanized reaction delay
          const _polNodeW = (arr[idxI] && typeof arr[idxI].w === 'number' && arr[idxI].w > 2.0) ? (arr[idxI].w * 0.5) : qP.half;
          const halfSafe = Math.max(1.2, _polNodeW - 1.38);
          if (u.lat > halfSafe) u.lat = halfSafe;
          else if (u.lat < -halfSafe) u.lat = -halfSafe;
          let _roleLatOff = 0;
          if (!shutoPoliceCruising && !(typeof shutoPoliceWatchMode !== 'undefined' && shutoPoliceWatchMode) && u.dir > 0) {
            if (ui === 0) {
              // 1号車 (tail): disciplined rear pressure
              _roleLatOff = (qP.lat > halfSafe * 0.55) ? -0.5 : (qP.lat < -halfSafe * 0.55 ? 0.5 : 0.25);
            } else if (ui === 1) {
              // 2号車 (left_wing): closes from left flank
              _roleLatOff = (dsToPlayer < 32 && dsToPlayer > -8) ? (qP.lat < -halfSafe + 2.1 ? 2.1 : -2.05) : -1.1;
            } else if (ui === 2) {
              // 3号車 (right_wing): closes from right flank
              _roleLatOff = (dsToPlayer < 32 && dsToPlayer > -8) ? (qP.lat > halfSafe - 2.1 ? -2.1 : 2.05) : 1.1;
            } else {
              // 4号車 (cover): sweeps wide opposite player lane
              _roleLatOff = qP.lat >= 0 ? -3.15 : 3.15;
            }
          }
          // β14.9.1: Compute exact spline tangent curvature first for Out-In-Out Apexing + feedforward
          const _kStep = 5;
          const _iPrevK = closed ? (((idxI - _kStep * u.dir) % N_s) + N_s) % N_s : THREE.MathUtils.clamp(idxI - _kStep * u.dir, 0, N_s - 1);
          const _iNextK = closed ? (((idxI + _kStep * u.dir) % N_s) + N_s) % N_s : THREE.MathUtils.clamp(idxI + _kStep * u.dir, 0, N_s - 1);
          const _iLookOff = Math.round(THREE.MathUtils.clamp(u.spd * (shutoPoliceWatchMode ? 0.21 : 0.55), shutoPoliceWatchMode ? 3 : 10, 30));
          const _iLookA = closed ? (((idxI + _iLookOff * u.dir) % N_s) + N_s) % N_s : THREE.MathUtils.clamp(idxI + _iLookOff * u.dir, 0, N_s - 1);
          const _iLookB = closed ? (((_iLookA + _kStep * u.dir) % N_s) + N_s) % N_s : THREE.MathUtils.clamp(_iLookA + _kStep * u.dir, 0, N_s - 1);
          const _wrapAng = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
          const _yawPrevN = Math.atan2(arr[_iPrevK].tx * u.dir, arr[_iPrevK].tz * u.dir);
          const _yawNextN = Math.atan2(arr[_iNextK].tx * u.dir, arr[_iNextK].tz * u.dir);
          const _dsNowK = Math.max(2.0, _kStep * 2 * segLen);
          const _kapNowExact = _wrapAng(_yawNextN - _yawPrevN) / _dsNowK;
          const _yawLookA = Math.atan2(arr[_iLookA].tx * u.dir, arr[_iLookA].tz * u.dir);
          const _yawLookB = Math.atan2(arr[_iLookB].tx * u.dir, arr[_iLookB].tz * u.dir);
          const _kapLookExact = _wrapAng(_yawLookB - _yawLookA) / Math.max(1.5, _kStep * segLen);
          const _kapFF = _kapNowExact * 0.65 + _kapLookExact * 0.35;

          // [Technique 3] Out-In-Out Apexing: shift target line toward inside apex on curves to enlarge effective turn radius R
          const _apexBias = shutoPoliceCruising ? 0 : THREE.MathUtils.clamp(-u.dir * _kapFF * 110.0, -1.20, 1.20);
          const _apexLim = Math.max(1.2, halfSafe - 0.65 - Math.abs(_kapFF) * 80.0);
          const rawDesiredLat = shutoPoliceCruising
            ? THREE.MathUtils.clamp((typeof u.targetCruiseLat === 'number' ? u.targetCruiseLat : 0), -halfSafe, halfSafe)
            : ((typeof shutoPoliceWatchMode !== 'undefined' && shutoPoliceWatchMode)
              ? THREE.MathUtils.clamp(_apexBias, -_apexLim, _apexLim)
              : THREE.MathUtils.clamp(qP.lat + _roleLatOff + _apexBias, -_apexLim, _apexLim));

          // β14.2: High-speed zero-collision gap-splitting planner + teammate crossing guard + decoupled braking
          const _reactTau = Math.max(0.05, (u.reactTau || 0.16) * 0.35);
          let desiredLat = THREE.MathUtils.clamp((typeof u._targetLatLag === 'number' ? u._targetLatLag : u.lat), -halfSafe, halfSafe);

          // β14.55: Option A — 2-stage, 2.35s-horizon Lattice trajectory planner (V6-A) + kinematic stopping-distance guard
          if (!arr._kTanArr || arr._kTanArr.length !== N_s) {
            const _kt = new Float64Array(N_s);
            const _wrapK = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
            for (let _ki = 0; _ki < N_s; _ki++) {
              const _kP = closed ? ((_ki - 4 + N_s) % N_s) : Math.max(0, _ki - 4);
              const _kN = closed ? ((_ki + 4) % N_s) : Math.min(N_s - 1, _ki + 4);
              const _span = Math.max(1, _kN - _kP + (closed && _kN < _kP ? N_s : 0));
              const _da = _wrapK(Math.atan2(arr[_kN].tx, arr[_kN].tz) - Math.atan2(arr[_kP].tx, arr[_kP].tz));
              const _kAbs = Math.abs(_da) / Math.max(2.0, _span * segLen);
              _kt[_ki] = Math.max(Math.abs((arr[_ki] && arr[_ki].kap) || 0), _kAbs);
            }
            arr._kTanArr = _kt;
          }
          const _kTanArr = arr._kTanArr;
          const _isWatch = (typeof shutoPoliceWatchMode !== 'undefined' && shutoPoliceWatchMode);
          const _latGCapL = 13.5, _lookDecelL = 15.0;
          // Recompute vCurveCap using tangent curvature (prevents overspeed on kinked/high-G corners)
          let _vCurveTan = 90.5;
          const _lookOffs = [0, 4, 8, 13, 19, 27, 37, 49, 63, 78];
          for (let _li = 0; _li < _lookOffs.length; _li++) {
            const _ok = _lookOffs[_li];
            const _kIdx = closed ? (((idxI + _ok * u.dir) % N_s) + N_s) % N_s : THREE.MathUtils.clamp(idxI + _ok * u.dir, 0, N_s - 1);
            const _vC = Math.sqrt(_latGCapL / Math.max(0.00035, _kTanArr[_kIdx]));
            const _vA = Math.sqrt(_vC * _vC + 2.0 * _lookDecelL * Math.max(0, _ok * segLen));
            if (_vA < _vCurveTan) _vCurveTan = _vA;
          }
          vCurveCap = Math.min(vCurveCap, _vCurveTan);
          tgtSpd = Math.min(tgtSpd, vCurveCap);

          // Match stepShutoTraffic's population mask: parked data slots have no
          // simulated vehicle. Network guests receive their own active snapshot.
          const localWatch = _isWatch && typeof shutoBuilt !== 'undefined' && shutoBuilt &&
            !(typeof mpState !== 'undefined' && mpState.active && mpState.role === 'guest');
          const maskedRoad = localWatch && (u.seg === 'main' || u.seg === 'main_in');
          const nightTraffic = typeof timeOfDay !== 'undefined' && timeOfDay === 'night';
          const inactiveSlot = i => maskedRoad && (nightTraffic ? i % 9 >= 4 : i % 3 === 2);
          let _polHardBrake = false;
          if (!shutoPoliceCruising && typeof shutoTrafficCars !== 'undefined' && shutoTrafficCars.length) {
            const _scanRange = Math.max(165.0, u.spd * 2.65 + 28.0);
            const _obs = [];
            for (let ti = 0; ti < shutoTrafficCars.length; ti++) {
              const tc = shutoTrafficCars[ti];
              if (tc.seg !== u.seg || inactiveSlot(ti)) continue;
              const tcNodeF = (typeof tc.nodeF === 'number') ? tc.nodeF : 0;
              let dtIdx = tcNodeF - u.idxF;
              if (closed) {
                if (dtIdx < -N_s * 0.5) dtIdx += N_s;
                if (dtIdx > N_s * 0.5) dtIdx -= N_s;
              }
              const ds = dtIdx * segLen * u.dir;
              if (ds > -22.0 && ds < _scanRange) {
                const lat0 = (typeof tc._actualLat === 'number') ? tc._actualLat : (tc.laneOff || 0);
                const latTgt = (typeof tc.targetLaneOff === 'number') ? tc.targetLaneOff : lat0;
                const _tcSpd = (typeof tc.speedMps === 'number') ? tc.speedMps : ((typeof tc.spd === 'number') ? tc.spd : 22);
                const spdR = _tcSpd * (u.dir > 0 ? 1 : -1);
                _obs.push({ ds, lat0, latTgt, spd: spdR, isPol: false, isPlayer: false });
              }
            }
            for (let oj = 0; oj < shutoPoliceUnits.length; oj++) {
              if (oj === ui) continue;
              const o = shutoPoliceUnits[oj];
              if (o.seg !== u.seg) continue;
              let dIdxO = o.idxF - u.idxF;
              if (closed) {
                if (dIdxO < -N_s * 0.5) dIdxO += N_s;
                if (dIdxO > N_s * 0.5) dIdxO -= N_s;
              }
              const dsO = dIdxO * segLen * u.dir;
              if (dsO > -22.0 && dsO < _scanRange * 0.85) {
                const oPlan = (typeof o._latL1 === 'number') ? o._latL1 : o.lat;
                _obs.push({ ds: dsO, lat0: o.lat, latTgt: oPlan, spd: o.spd * (o.dir === u.dir ? 1 : -1), isPol: true, isPlayer: false });
              }
            }
            if (!_isWatch && u.dir > 0 && dsToPlayer > -6.0 && dsToPlayer < 65.0) {
              _obs.push({ ds: dsToPlayer, lat0: qP.lat, latTgt: qP.lat, spd: pSpd, isPol: false, isPlayer: true });
            }

            if (_isWatch && u.dir > 0) {
              // Evaluate the whole lane change, including the longitudinal exit gap.
              const edge = Math.max(1, halfSafe - 1.45);
              const lane = Math.min(edge, halfSafe < 4 ? 2.1 : 3.5);
              const prev = THREE.MathUtils.clamp(u._latL1 ?? u.lat, -lane, lane);
              const vy = -(u.spd * Math.sin(u._yawOff || 0) + (u._vLat || 0) * Math.cos(u._yawOff || 0));
              for (let off = 0; off <= 125; off += 3) {
                const j = closed ? (idxI + off) % N_s : Math.min(N_s - 1, idxI + off);
                const bend = 10.2 / Math.max(0.00035, _kTanArr[j]);
                vCurveCap = Math.min(vCurveCap, Math.sqrt(bend + 21 * off * segLen));
              }
              let best = -Infinity, bestCap = 0;
              for (const goal of [prev, lane, 0, -lane]) {
                const change = Math.abs(goal - prev);
                if (change > 0.7 && _obs.some(ob => {
                  const side = (ob.lat0 - u.lat) * Math.sign(goal - u.lat);
                  return side > 0 && side < Math.abs(goal - u.lat) + 2.15 && Math.abs(ob.ds) < 6.0;
                })) continue;
                if (Math.abs(goal - u.lat) > 4.8 && change > 0.1) continue;
                let cap = vCurveCap, risk = 0, exit = 85;
                let y = u.lat, dy = vy;
                for (let k = 1; k <= 22; k++) {
                  const t = k * 0.1, oldY = y;
                  dy += THREE.MathUtils.clamp(13 * (goal - y) - 7 * dy, -11, 11) * 0.1;
                  y += dy * 0.1;
                  for (const ob of _obs) {
                    const other = ob.lat0 + (ob.latTgt - ob.lat0) * Math.min(1, t * 0.75);
                    if (other < Math.min(oldY,y) - 2.28 || other > Math.max(oldY,y) + 2.28) continue;
                    const closing = u.spd - ob.spd;
                    const gap = ob.ds - closing * t;
                    if (Math.abs(gap) < 5.5 + Math.abs(closing) * 0.05) {
                      risk = Math.max(risk, 58 * Math.max(0, 1.65 - t));
                    }
                    if (ob.ds <= 0) continue;
                    const room = ob.ds - 7 - Math.max(0, closing) * 0.18;
                    if (k === 22 || gap < 6.2 + 2.8 * t * t) {
                      const safe = ob.spd + (room > 0 ? Math.sqrt(18 * room) : room * 1.2);
                      cap = Math.min(cap, safe);
                      if (k === 22) exit = Math.min(exit, safe);
                    }
                  }
                }
                const commitment = Math.abs(prev - u.lat) > 0.9 ? 3.5 : 0.5;
                const score = cap + Math.min(exit, u.spd + 18) * 0.4 + goal * 1.0 - risk - change * commitment - Math.abs(goal - u.lat) * 0.18;
                if (score > best) { best = score; desiredLat = goal; bestCap = cap; }
              }
              u._latL1 = u._targetLatLag = u._planLat = desiredLat;
              tgtSpd = Math.min(vCurveCap, bestCap);
              _polHardBrake = bestCap < u.spd - 4;
            } else {
              const _calcLaneSafeSpd = (latChk) => {
                let vLim = vCurveCap;
                for (let _i = 0; _i < _obs.length; _i++) {
                  const ob = _obs[_i];
                  if (ob.isPlayer || ob.ds <= 0.0) continue;
                  const _fGap = ob.isPol ? 9.5 : 5.5;
                  const _fLat = ob.isPol ? 2.25 : 1.95;
                  if (Math.abs(ob.lat0 - latChk) < _fLat || Math.abs(ob.latTgt - latChk) < _fLat) {
                    const _gap = Math.max(0.0, ob.ds - _fGap);
                    const _dec = ob.isPol ? 8.2 : 9.8;
                    const _vSafe = Math.sqrt(Math.max(0, ob.spd * ob.spd + 2.0 * _dec * _gap));
                    if (_vSafe < vLim) vLim = _vSafe;
                  }
                }
                return vLim;
              };

              u._replanT = (u._replanT || 0) - dt;
              if (!u._latPlan || u._replanT <= 0 || u._latPlan.hit || (u._polCd || 0) > 0.14) {
                let _maxKapAhead = _kTanArr[idxI];
                const _dkList = [6, 14, 24, 36, 48];
                for (let _di = 0; _di < _dkList.length; _di++) {
                  const _ki = closed ? (((idxI + _dkList[_di] * u.dir) % N_s) + N_s) % N_s : THREE.MathUtils.clamp(idxI + _dkList[_di] * u.dir, 0, N_s - 1);
                  if (_kTanArr[_ki] > _maxKapAhead) _maxKapAhead = _kTanArr[_ki];
                }
                const _curvePad = Math.min(2.00, _maxKapAhead * 180.0);
                const _safeLim = Math.max(1.2, halfSafe - 0.35 - _curvePad);
                // β14.58: Continuous Free-Gap Corridor candidates (human-style straddle gap-splitting!)
                const _baseAnch = halfSafe >= 4.2 ? [-3.5, 0.0, 3.5] : [-2.4, 0.0, 2.4];
                const _anchors = _baseAnch.map(v => THREE.MathUtils.clamp(v, -_safeLim, _safeLim));
                const _curCl = THREE.MathUtils.clamp(u.lat, -_safeLim, _safeLim);
                const _prevL1 = (typeof u._latL1 === 'number') ? THREE.MathUtils.clamp(u._latL1, -_safeLim, _safeLim) : _curCl;
                const _stage1 = _anchors.slice();
                if (_stage1.every(v => Math.abs(v - _curCl) > 0.25)) _stage1.push(_curCl);
                if (_stage1.every(v => Math.abs(v - _prevL1) > 0.25)) _stage1.push(_prevL1);
                // β14.66: Unified gap-corridor builder & shared trajectory evaluator (eliminates 2-stage/3-stage duplication)
                const _nearIntervals = [];
                const _addWinGaps = (dsLo, dsHi, gHalfCar, outArr, minW, minSep) => {
                  const _ivs = [];
                  for (let _gi = 0; _gi < _obs.length; _gi++) {
                    const _go = _obs[_gi];
                    if (_go.isPlayer || _go.ds < dsLo || _go.ds > dsHi) continue;
                    const _gHalf = _go.isPol ? 2.15 : gHalfCar;
                    _ivs.push([_go.lat0 - _gHalf, _go.lat0 + _gHalf]);
                    if (dsLo < 10) _nearIntervals.push([_go.lat0 - _gHalf, _go.lat0 + _gHalf]);
                  }
                  if (!_ivs.length) return;
                  _ivs.sort((a, b) => a[0] - b[0]);
                  const _mg = [];
                  for (let _mi = 0; _mi < _ivs.length; _mi++) {
                    const _iv = _ivs[_mi];
                    if (!_mg.length || _iv[0] > _mg[_mg.length - 1][1]) _mg.push([_iv[0], _iv[1]]);
                    else if (_iv[1] > _mg[_mg.length - 1][1]) _mg[_mg.length - 1][1] = _iv[1];
                  }
                  let _cur = -_safeLim;
                  for (let _fi = 0; _fi <= _mg.length; _fi++) {
                    const _hi = _fi < _mg.length ? Math.min(_safeLim, _mg[_fi][0]) : _safeLim;
                    if (_hi - _cur >= minW) {
                      const _mid = THREE.MathUtils.clamp((_cur + _hi) * 0.5, -_safeLim, _safeLim);
                      if (outArr.every(v => Math.abs(v - _mid) > minSep)) outArr.push(_mid);
                    }
                    if (_fi < _mg.length) _cur = Math.max(_cur, _mg[_fi][1]);
                  }
                };
                _addWinGaps(-1.0, 42.0, 2.15, _stage1, 0.50, 0.35);
                _addWinGaps(30.0, 82.0, 2.15, _stage1, 0.50, 0.35);
                const _stage3 = _anchors.slice();
                _addWinGaps(70.0, 155.0, 2.08, _stage3, 0.55, 0.45);

                const _latGripUsed = Math.min(_latGCapL * 0.80, u.spd * u.spd * _maxKapAhead);
                const _latBudget = Math.max(4.0, _latGCapL - _latGripUsed);
                const _maxLatSpd = THREE.MathUtils.clamp(2.9 * Math.sqrt(_latBudget / _latGCapL), 1.9, 2.9);
                const _accelOpts = [9.5, 2.5, -4.5, -10.5];
                const _sT = [0.00, 0.14, 0.28, 0.44, 0.62, 0.84, 1.10, 1.42, 1.82, 2.35, 3.05];
                const _sT3 = [0.00, 0.16, 0.34, 0.56, 0.82, 1.12, 1.46, 1.88, 2.38, 2.95, 3.58, 4.25];
                const _smooth01 = (x) => { const _t = THREE.MathUtils.clamp(x, 0, 1); return _t * _t * (3 - 2 * _t); };
                const _yawPad = Math.min(0.42, Math.abs(u._yawOff || 0) * 2.2);
                const _sBuf = new Float64Array(_sT3.length), _lBuf = new Float64Array(_sT3.length);
                const _evalTraj = (tArr, l1, l2, l3, t1, t2, t3, acc) => {
                  const nT = tArr.length;
                  let sCur = 0, vCur = u.spd;
                  for (let si = 0; si < nT; si++) {
                    const ts = tArr[si];
                    if (si > 0) {
                      const dtS = ts - tArr[si - 1];
                      const pIdx = closed ? (((idxI + Math.round(sCur / segLen) * u.dir) % N_s) + N_s) % N_s : THREE.MathUtils.clamp(idxI + Math.round(sCur / segLen) * u.dir, 0, N_s - 1);
                      const vCapLoc = Math.min(vCurveCap, Math.sqrt(_latGCapL / Math.max(0.00035, _kTanArr[pIdx])));
                      const vNext = THREE.MathUtils.clamp(vCur + acc * dtS, 0, vCapLoc);
                      sCur += 0.5 * (vCur + vNext) * dtS;
                      vCur = vNext;
                    }
                    _sBuf[si] = sCur;
                    if (ts <= t1) _lBuf[si] = u.lat + (l1 - u.lat) * _smooth01(ts / t1);
                    else if (l3 === null || ts <= t2) _lBuf[si] = l1 + (l2 - l1) * _smooth01((ts - t1) / Math.max(0.22, t2 - t1));
                    else _lBuf[si] = l2 + (l3 - l2) * _smooth01((ts - t2) / Math.max(0.28, t3 - t2));
                  }
                  let hit = false, hitTime = 99, minLatClear = 99;
                  for (let oi = 0; oi < _obs.length && !hit; oi++) {
                    const ob = _obs[oi];
                    if (ob.isPlayer) continue;
                    const lPadBase = ob.isPol ? 6.0 : 4.85;
                    const lPadNear = ob.isPol ? 6.5 : 5.15;
                    const wPadBase = (ob.isPol ? 2.30 : 2.18) + _yawPad;
                    const wPadNear = (ob.isPol ? 2.40 : 2.28) + _yawPad;
                    for (let si = 1; si < nT; si++) {
                      const tA = tArr[si - 1], tB = tArr[si];
                      const relA = (ob.ds + ob.spd * tA) - _sBuf[si - 1];
                      const relB = (ob.ds + ob.spd * tB) - _sBuf[si];
                      const lPad = tB < 0.85 ? lPadNear : lPadBase;
                      if (Math.max(relA, relB) >= -lPad && Math.min(relA, relB) <= lPad) {
                        const obLatA = ob.lat0 + (ob.latTgt - ob.lat0) * Math.min(1.0, tA * 0.80);
                        const obLatB = ob.lat0 + (ob.latTgt - ob.lat0) * Math.min(1.0, tB * 0.80);
                        const dA = obLatA - _lBuf[si - 1], dB = obLatB - _lBuf[si];
                        let dMin = Math.min(Math.abs(dA), Math.abs(dB), Math.abs((dA + dB) * 0.5));
                        if (dA * dB < 0) dMin = 0;
                        if (dMin < minLatClear) minLatClear = dMin;
                        if (dMin < (tB < 1.0 ? wPadNear : wPadBase)) { hit = true; hitTime = tA; break; }
                      }
                    }
                  }
                  return { s: sCur, v: vCur, hit, hitTime, minLatClear };
                };

                let _bestScore = -1e9;
                const _curSafeSpd = _calcLaneSafeSpd(u.lat);
                let _bestPlan = { l1: _curCl, l2: _curCl, tgtSpd: Math.min(vCurveCap, _curSafeSpd), accel: -10.5, hit: true, hitTime: 0.1, safeSpd: _curSafeSpd };
                const _topCands = [];
                const _safeCache = new Map();
                const _getSafeSpd = (lat) => {
                  const k = Math.round(lat * 20);
                  if (_safeCache.has(k)) return _safeCache.get(k);
                  const v = _calcLaneSafeSpd(lat);
                  _safeCache.set(k, v);
                  return v;
                };

                for (let _i1 = 0; _i1 < _stage1.length; _i1++) {
                  const _l1 = _stage1[_i1];
                  const _d1 = Math.abs(_l1 - u.lat);
                  if (_d1 > 4.25) continue;
                  const _t1 = THREE.MathUtils.clamp(Math.max(0.45, _d1 / _maxLatSpd), 0.45, 1.00);
                  const _candSafeV = _getSafeSpd(_l1);
                  const _dEdge = halfSafe - Math.abs(_l1);
                  const _edgePen = _dEdge < 0.85 ? (0.85 - _dEdge) * 45.0 : 0.0;
                  const _isLaneCtr = _anchors.some(a => Math.abs(_l1 - a) < 0.35);
                  const _ctrPen = !_isLaneCtr ? (_nearIntervals.length === 0 ? 1.2 : 0.0) : 0.0;
                  const _prevBonus = Math.abs(_l1 - _prevL1) < 0.35 ? ((u._polCd || 0) > 0.08 ? 0.0 : 6.0) : 0.0;
                  const _watchPen = !_isWatch ? Math.abs(_l1 - rawDesiredLat) * 0.25 : 0.0;
                  for (let _i2 = 0; _i2 < _anchors.length; _i2++) {
                    const _l2 = _anchors[_i2];
                    const _d2 = Math.abs(_l2 - _l1);
                    if (_d2 > 4.1) continue;
                    const _t2 = _t1 + THREE.MathUtils.clamp(Math.max(0.54, _d2 / _maxLatSpd), 0.54, 1.20);
                    for (let _ia = 0; _ia < _accelOpts.length; _ia++) {
                      const _acc = _accelOpts[_ia];
                      const _ev = _evalTraj(_sT, _l1, _l2, null, _t1, _t2, 0, _acc);
                      let _score = _ev.s * 1.50 + _ev.v * 1.25 + _candSafeV * 2.0;
                      if (_ev.hit) _score -= 2800.0 + (2.5 - Math.min(2.5, _ev.hitTime)) * 800.0 - Math.min(2.2, _ev.minLatClear) * 180.0;
                      if (_ev.minLatClear < 2.45) _score -= (2.45 - Math.max(1.85, _ev.minLatClear)) * 16.0;
                      _score -= _d1 * 0.40 + _d2 * 0.20 + Math.abs(_l1 - _prevL1) * 1.2 + _edgePen + _ctrPen + _watchPen;
                      _score += _prevBonus;
                      if (_score > _bestScore) {
                        _bestScore = _score;
                        _bestPlan = { l1: _l1, l2: _l2, tgtSpd: THREE.MathUtils.clamp(u.spd + _acc * 0.45, 4.0, vCurveCap), accel: _acc, hit: _ev.hit, hitTime: _ev.hitTime, safeSpd: _candSafeV };
                      }
                      if (_topCands.length < 6 || _score > _topCands[_topCands.length - 1].sc) {
                        _topCands.push({ sc: _score, l1: _l1, l2: _l2, t1: _t1, t2: _t2, acc: _acc, d1: _d1, d2: _d2, safeV: _candSafeV, edgePen: _edgePen, ctrPen: _ctrPen, watchPen: _watchPen, prevBonus: Math.abs(_l1 - _prevL1) < 0.35 ? ((u._polCd || 0) > 0.08 ? 0.0 : 5.5) : 0.0 });
                        _topCands.sort((a, b) => b.sc - a.sc);
                        if (_topCands.length > 6) _topCands.length = 6;
                      }
                    }
                  }
                }
                // 3-stage smooth-curve overtake planner (70-155m, up to 4.25s) sharing _evalTraj
                let _best3 = -1e9, _bestPlan3 = null;
                for (let _ci = 0; _ci < _topCands.length; _ci++) {
                  const _c = _topCands[_ci];
                  for (let _i3 = 0; _i3 < _stage3.length; _i3++) {
                    const _l3 = _stage3[_i3];
                    const _d3 = Math.abs(_l3 - _c.l2);
                    if (_d3 > 4.2) continue;
                    const _t3 = _c.t2 + THREE.MathUtils.clamp(Math.max(0.65, _d3 / _maxLatSpd), 0.65, 1.45);
                    const _ev3 = _evalTraj(_sT3, _c.l1, _c.l2, _l3, _c.t1, _c.t2, _t3, _c.acc);
                    let _sc3 = _ev3.s * 1.50 + _ev3.v * 1.50 + _c.safeV * 1.80;
                    if (_ev3.hit) _sc3 -= 2800.0 + (4.25 - Math.min(4.25, _ev3.hitTime)) * 600.0 - Math.min(2.2, _ev3.minLatClear) * 160.0;
                    _sc3 -= _c.d1 * 0.35 + _c.d2 * 0.20 + _d3 * 0.12;
                    if ((_c.l2 - _c.l1) * (_l3 - _c.l2) < -1.0) _sc3 -= 3.5;
                    _sc3 -= Math.abs(_c.l1 - _prevL1) * 1.2 + _c.edgePen + _c.ctrPen + _c.watchPen;
                    _sc3 += _c.prevBonus;
                    // β14.69: Ultra-lightweight Residual MLP Ranker (18->8->1 tanh, 161 floats / ~0.6KB)
                    if (!globalThis._polRankW) {
                      globalThis._polRankW = new Float32Array([0,0,-0.3665,0,-0.2569,0,0,0,0,0,0,-0.0315,0,0,-0.0896,0.0157,0,0.1097,0,0,0,0.2421,0,0.3901,0.3269,0,0,0.192,0,0,0,-0.2365,0,-0.3089,0.0038,0,0,-0.1476,0,-0.0992,0.1958,-0.1245,0,0,0,0,0,0,-0.0406,0.0689,0,0,0,0,0,0,0.0922,0,0,0,-0.1291,0.1701,0,0.0306,0,-0.128,0,0,-0.1222,0,0,0,-0.1604,-0.2264,0,0,0,0,0,0,0,0,0,0,-0.0754,0,0.0619,0,0.1982,0,0,-0.2021,0.2076,0.3695,0,0.1343,0,0,0,0,0,0,0,0,-0.0035,0,0,0,0,0,0,0,-0.1549,0.0336,-0.0742,-0.1989,0,0.0818,0,0,0.1116,-0.0543,-0.0601,0.1883,0,-0.3748,0,0,-0.1519,0.1235,0,0.0603,0,-0.1618,0,0,0.0073,0,0.1802,0,0,-0.4122,0.4505,0,0,0.1868,0,-0.2102,0.1469,0,0,0.2408,-0.0987,0.1393,0,0,0,0,0,0.012,0.262]);
                      globalThis._polRankH = new Float32Array(8);
                    }
                    {
                      const _w = globalThis._polRankW, _h = globalThis._polRankH;
                      const _f0 = _ev3.s * 0.004, _f1 = _ev3.v * 0.0125, _f2 = _c.safeV * 0.0125;
                      const _f3 = _ev3.hit ? 1.0 : 0.0, _f4 = Math.min(4.25, _ev3.hitTime) * 0.235;
                      const _f5 = Math.min(4.0, _ev3.minLatClear) * 0.25;
                      const _f6 = _c.d1 * 0.235, _f7 = _c.d2 * 0.235, _f8 = _d3 * 0.235;
                      const _f9 = ((_c.l2 - _c.l1) * (_l3 - _c.l2) < -1.0) ? 1.0 : 0.0;
                      const _f10 = Math.abs(_c.l1 - _prevL1) * 0.235;
                      const _f11 = Math.abs(_c.l1 - _prevL1) < 0.35 ? 1.0 : 0.0;
                      const _f12 = _c.edgePen * 0.025, _f13 = _c.ctrPen;
                      const _f14 = _c.acc * 0.095, _f15 = u.spd * 0.0125;
                      const _f16 = Math.min(1.0, _maxKapAhead * 33.3);
                      const _f17 = Math.min(1.0, _obs.length * 0.04);
                      let _out = _w[160];
                      for (let _hi = 0; _hi < 8; _hi++) {
                        const _o = _hi * 19;
                        const _z = _w[_o]*_f0 + _w[_o+1]*_f1 + _w[_o+2]*_f2 + _w[_o+3]*_f3 + _w[_o+4]*_f4 + _w[_o+5]*_f5
                          + _w[_o+6]*_f6 + _w[_o+7]*_f7 + _w[_o+8]*_f8 + _w[_o+9]*_f9 + _w[_o+10]*_f10 + _w[_o+11]*_f11
                          + _w[_o+12]*_f12 + _w[_o+13]*_f13 + _w[_o+14]*_f14 + _w[_o+15]*_f15 + _w[_o+16]*_f16 + _w[_o+17]*_f17 + _w[_o+18];
                        _h[_hi] = Math.tanh(_z);
                        _out += _w[152 + _hi] * _h[_hi];
                      }
                      _sc3 += _out * 14.0;
                    }
                    if (_sc3 > _best3) { _best3 = _sc3; _bestPlan3 = { l1: _c.l1, l2: _c.l2, l3: _l3, tgtSpd: THREE.MathUtils.clamp(u.spd + _c.acc * 0.45, 4.0, vCurveCap), accel: _c.acc, hit: _ev3.hit, hitTime: _ev3.hitTime, safeSpd: _c.safeV }; }
                  }
                }
                if (_bestPlan3) _bestPlan = _bestPlan3;
                u._latPlan = _bestPlan;
                u._replanT = 0.04;
              }

              const _plan = u._latPlan;
              u._latL1 = _plan.l1;
              u._planLat = _plan.l1;
              desiredLat = THREE.MathUtils.clamp(_plan.l1, -halfSafe, halfSafe);
              u._targetLatLag = desiredLat;

              // Real kinematic stopping-distance guard for current lane
              let _curLaneSafe = vCurveCap, _immThreat = false;
              for (let _i = 0; _i < _obs.length; _i++) {
                const ob = _obs[_i];
                if (ob.isPlayer || ob.ds <= 0.0 || ob.ds >= 140.0) continue;
                const _gLat = ob.isPol ? 2.25 : 1.95;
                const _gGap = ob.isPol ? 9.5 : 5.5;
                if (Math.abs(ob.lat0 - u.lat) < _gLat && (Math.abs(desiredLat - u.lat) < 0.85 || Math.sign(desiredLat - u.lat) !== Math.sign(u.lat - ob.lat0) || ob.ds < 8.5)) {
                  const _gap = Math.max(0.0, ob.ds - _gGap);
                  const _dec = ob.isPol ? 8.2 : 9.8;
                  const _vSafe = Math.sqrt(Math.max(0, ob.spd * ob.spd + 2.0 * _dec * _gap));
                  if (_vSafe < _curLaneSafe) _curLaneSafe = _vSafe;
                  const _dv = u.spd - ob.spd;
                  if (_dv > 0 && ob.ds < (_dv * _dv) / (2.0 * 10.2) + _gGap + 0.8) _immThreat = true;
                }
              }
              // β14.68: Flat-out judgment when planned path is clear and real curve/lane stopping cap allows speed
              const _realSafe = Math.min(vCurveCap, _curLaneSafe);
              const _latePlanTgt = (!_plan.hit && _realSafe > u.spd + 1.5 && !_immThreat) ? vCurveCap : _plan.tgtSpd;
              tgtSpd = Math.min(tgtSpd, _latePlanTgt);
              if (_plan.hit && _plan.hitTime < 1.10) tgtSpd = Math.min(tgtSpd, _curLaneSafe, _plan.safeSpd);
              else if (_plan.hit) tgtSpd = Math.min(tgtSpd, Math.max(_curLaneSafe, u.spd - 2.5));
              else if (Math.abs(desiredLat - u.lat) < 0.35 && Math.abs(_plan.l1 - u.lat) < 0.35) tgtSpd = Math.min(tgtSpd, _curLaneSafe);
              _polHardBrake = (_plan.hit && _plan.hitTime < 0.58) || (_immThreat && _plan.hit);
            }
          } else {
            desiredLat = THREE.MathUtils.clamp(desiredLat + (rawDesiredLat - desiredLat) * Math.min(1.0, dt / _reactTau), -halfSafe, halfSafe);
            u._targetLatLag = desiredLat;
            u._planLat = desiredLat;
            u._latL1 = desiredLat;
          }

          // β14.0: Tier 1 Lightweight Dynamic Bicycle Model (Pacejka tanh tires, 6-speed gearbox, 440Nm, load transfer)
          u.prevSpd = u.spd;
          const _pM = 1520, _pIz = 2450, _pLf = 1.24, _pLr = 1.41, _pL = 2.65, _pHcg = 0.50, _pG = 9.81;
          const _pGears = [3.42, 2.16, 1.54, 1.19, 0.96, 0.78];
          const _pFd = 3.25, _pRw = 0.33;
          const _pMu = 2.09 * (u.gripMul || 1.0); // β14.54: RL-tuned pursuit grip (0 wall hits)
          const _pCf = 12.6, _pCr = 15.2;
          const _pTqPeak = 1920 * (u.pwrMul || 1.0); // β14.54: RL-tuned pursuit torque
          const _pSteerMul = u.steerMul || 1.0;

          const _pFzF0 = _pM * _pG * (_pLr / _pL);
          const _pFzR0 = _pM * _pG * (_pLf / _pL);
          const _pCyF = _pFzF0 * _pMu * _pCf;
          const _pCyR = _pFzR0 * _pMu * _pCr;
          const _pKus = (_pM / _pL) * (_pLr / _pCyF - _pLf / _pCyR);

          // Speed controller -> smooth throttle / brake pedals
          // β14.9.1: [Technique 1] Moose-Test / ISO 3888 rapid lane-change snap (curvature-scaled for hairline curve stability)
          const _pVspd = Math.max(5.0, u.spd);
          const _pYawOff = u._yawOff || 0;
          const _pVlat = u._vLat || 0;
          const _pYr = u._yawRate || 0;
          const _pVlatRoad = -u.dir * (u.spd * Math.sin(_pYawOff) + _pVlat * Math.cos(_pYawOff));
          const _pLatErr = desiredLat - u.lat;
          const _kCurvCalm = Math.abs(_kapFF) > 0.004 ? 1.05 : 1.0;
          const _pKpLat = (shutoPoliceCruising ? 1.50 : (_isWatch ? 13 : 6.40) * _kCurvCalm) * _pSteerMul;
          const _pKdLat = (shutoPoliceCruising ? 2.55 : (_isWatch ? 7 : 8.20)) * Math.sqrt(_pSteerMul);
          const _pAmax = shutoPoliceCruising ? 4.6 : 16.5; // β14.58: balanced lateral accel ceiling // β14.54: RL-tuned lateral accel ceiling
          const _pAlatRoadDes = THREE.MathUtils.clamp(_pKpLat * _pLatErr - _pKdLat * _pVlatRoad, -_pAmax, _pAmax);
          const _pAyDes = -u.dir * _pAlatRoadDes;
          const _pOmegaRoadFF = _pVspd * _kapFF;
          const _pYrDes = _pOmegaRoadFF + _pAyDes / _pVspd;
          const _pSteerFF = (_pL / _pVspd + _pKus * _pVspd) * _pYrDes;
          const _pKdYr = 0.18 + 0.0028 * _pVspd;
          // ESC counter-steer + heading stabilizer (β14.52)
          const _pBeta = Math.atan2(_pVlat, _pVspd);
          const _pEscActive = Math.abs(_pBeta) > 0.102 || Math.abs(_pYawOff) > 0.44;
          const _pEscMag = Math.max(0, Math.abs(_pBeta) - 0.025) * Math.sign(_pBeta);
          const _pSteerEsc = 0.58 * _pEscMag;
          // β14.52: Speed-sensitive steering envelope aligned to human reference telemetry
          const _pStraight = Math.abs(_kapFF) < 0.003;
          const _pMaxSteerCap = shutoPoliceCruising ? 0.30 : (_pStraight ? 0.256 : 0.318);
          const _pMaxSteer = THREE.MathUtils.clamp(Math.abs(_pL * _kapFF) + 11.2 / (_pVspd * 0.52 + 8.8), 0.08, _pMaxSteerCap);
          const _pSteerCmd = THREE.MathUtils.clamp(_pSteerFF - _pKdYr * (_pYr - _pYrDes) + _pSteerEsc, -_pMaxSteer, _pMaxSteer);
          const _pSteerRate = (shutoPoliceCruising ? 2.0 : (_pStraight ? 8.80 : 10.80)) * _pSteerMul;

          // [Technique 2] Trail Braking: load front tires gently on turn-in understeer; release immediately on oversteer!
          const _spdErr = tgtSpd - u.spd;
          u._brkT = Math.max(0, (u._brkT || 0) - dt);
          u._coastT = Math.max(0, (u._coastT || 0) - dt);
          const _wasBrk = (u._brkHold || false);
          let _wantBrk = _polHardBrake;
          if (!_wantBrk) {
            if (_wasBrk) _wantBrk = (u._brkT > 0) || (_spdErr < -0.85);
            else _wantBrk = (_spdErr < -2.20);
          }
          if (_wantBrk && !_wasBrk) u._brkT = _isWatch ? 0.16 : 0.30;
          if (!_wantBrk && _wasBrk) u._coastT = 0.25;
          u._brkHold = _wantBrk;
          let _brake = _polHardBrake ? 1.0 : (_wantBrk ? THREE.MathUtils.clamp(-(_spdErr + 0.20) * 0.72, 0.30, 1.0) : 0);
          let _throttle = (!_polHardBrake && !_wantBrk && u._coastT <= 0 && _spdErr > -1.00) ? 1.0 : 0;
          if (_isWatch && !_wantBrk && _spdErr > 1.5) _throttle = 1;
          const _yrDeficit = Math.abs(_pYrDes) - Math.abs(_pYr);
          if (!shutoPoliceCruising && Math.abs(_kapFF) > 0.004 && Math.abs(_pYrDes) > 0.12 && Math.abs(_pBeta) < 0.038 && _yrDeficit > 0.05) {
            const _tb = THREE.MathUtils.clamp(_yrDeficit * 2.2, 0, 0.08);
            _brake = Math.max(_brake, _tb);
            _throttle *= (1.0 - _tb * 1.4);
          } else if (Math.abs(_pBeta) > 0.055) {
            _brake *= 0.45;
          }
          if (_pEscActive) {
            _brake = Math.max(_brake, THREE.MathUtils.clamp((Math.abs(_pBeta) - 0.05) * 4.0 + (Math.abs(_pYawOff) - 0.22) * 2.5, 0, 0.13));
            _throttle *= 0.35;
          }
          u._steer = (u._steer || 0) + THREE.MathUtils.clamp(_pSteerCmd - (u._steer || 0), -_pSteerRate * dt, _pSteerRate * dt);

          // 4-substep integration for rock-solid high-speed tire slip, curve coupling & load transfer
          const _polSubN = Math.max(4, Math.ceil(dt / 0.0045)); // β14.55: dt-independent substeps (30fps≈60fps)
          const _polSubDt = dt / _polSubN;
          let _polGear = (typeof u._gear === 'number') ? u._gear : 2;
          let _polShiftT = u._shiftT || 0;
          let _polAxPrev = u._axPrev || 0;
          let _polAyLast = 0;
          let _polDsLongTotal = 0;

          for (let _ps = 0; _ps < _polSubN; _ps++) {
            if (_polShiftT > 0) _polShiftT = Math.max(0, _polShiftT - _polSubDt);
            const _wheelRpm = (u.spd / _pRw) * (60 / (2 * Math.PI));
            const _gr = _pGears[_polGear] * _pFd;
            const _rpm = THREE.MathUtils.clamp(_wheelRpm * _gr, 950, 7800);
            u._rpm = _rpm;
            // β14.14: Hardcore pursuit AT map (keep engine in 4200..7000 RPM power band with kickdown & over-rev guard)
            if (_polShiftT <= 0 && _rpm > 7000 && _polGear < _pGears.length - 1) {
              _polGear++; _polShiftT = 0.09;
            } else if (_polShiftT <= 0 && _polGear > 0) {
              const _downThr = (_throttle > 0.65 || tgtSpd > u.spd + 1.5) ? 4800 : 4200;
              if (_rpm < _downThr) {
                const _nextRpm = _wheelRpm * _pGears[_polGear - 1] * _pFd;
                if (_nextRpm < 6900) { _polGear--; _polShiftT = 0.07; }
              }
            }

            const _rn = (_rpm - 4800) / 3800;
            const _tqFac = Math.max(0.50, 1.0 - 0.50 * _rn * _rn);
            const _fxDrive = (_polShiftT > 0 ? 0 : (_throttle * _pTqPeak * _tqFac * _gr * 0.90)) / _pRw;
            const _fxBrake = _brake * (_pM * _pG * 1.12);
            const _fxDrag = 0.5 * 1.225 * 0.29 * 2.25 * u.spd * u.spd + 0.013 * _pM * _pG;
            const _fxNet = _fxDrive - _fxBrake - _fxDrag;

            const _dFz = THREE.MathUtils.clamp((_pM * _polAxPrev * _pHcg) / _pL, -0.28 * _pM * _pG, 0.28 * _pM * _pG);
            const _FzF = Math.max(1200, _pFzF0 - _dFz);
            const _FzR = Math.max(1200, _pFzR0 + _dFz);

            const _vxSafe = Math.max(2.5, u.spd);
            const _alphaF = Math.atan2((u._vLat || 0) + _pLf * (u._yawRate || 0), _vxSafe) - u._steer;
            const _alphaR = Math.atan2((u._vLat || 0) - _pLr * (u._yawRate || 0), _vxSafe);

            const _FyF = -_FzF * _pMu * Math.tanh(_pCf * _alphaF);
            const _FyR = -_FzR * _pMu * Math.tanh(_pCr * _alphaR);

            const _fxCapF = Math.sqrt(Math.max(0, (_FzF * _pMu) * (_FzF * _pMu) - _FyF * _FyF));
            const _fxCapR = Math.sqrt(Math.max(0, (_FzR * _pMu) * (_FzR * _pMu) - _FyR * _FyR));
            const _fxClamped = THREE.MathUtils.clamp(_fxNet, -(_FzF + _FzR) * _pMu, _fxCapF + _fxCapR);

            const _ax = (_fxClamped - _FyF * Math.sin(u._steer)) / _pM;
            _polAxPrev = _ax;
            const _ay = (_FyF * Math.cos(u._steer) + _FyR) / _pM;
            _polAyLast = _ay;

            // [Technique 4] Active Yaw-Moment Control (torque-vectoring / asymmetric brake yaw stabilization)
            const _yrErrAyc = _pYrDes - (u._yawRate || 0);
            const _mzAyc = shutoPoliceCruising ? 0 : (THREE.MathUtils.clamp(_yrErrAyc * 8000, -5400, 5400) * (Math.abs(_kapNowExact) > 0.005 ? 0.35 : 1.0));
            const _dvx = _ax + (u._vLat || 0) * (u._yawRate || 0);
            const _dvLat = _ay - u.spd * (u._yawRate || 0);
            const _dYr = (_pLf * _FyF * Math.cos(u._steer) - _pLr * _FyR + _mzAyc) / _pIz;

            if (u.spd > 0.05 || _throttle > 0.01) {
              u.spd = THREE.MathUtils.clamp(u.spd + _dvx * _polSubDt, 0, 90.5);
              u._vLat = THREE.MathUtils.clamp((u._vLat || 0) + _dvLat * _polSubDt, -14.0, 14.0);
              u._yawRate = THREE.MathUtils.clamp((u._yawRate || 0) + _dYr * _polSubDt, -4.0, 4.0);
              if (u.spd < 1.8) {
                u._vLat *= Math.exp(-8.0 * _polSubDt);
                u._yawRate *= Math.exp(-6.0 * _polSubDt);
              }
              // Subtract road tangent rotation (u.spd * _kapNowExact) so car tracks curves naturally!
              u._yawOff = THREE.MathUtils.clamp((u._yawOff || 0) + (u._yawRate - u.spd * _kapNowExact) * _polSubDt, -0.55, 0.55);
              const _dLong = (u.spd * Math.cos(u._yawOff) - u._vLat * Math.sin(u._yawOff)) * _polSubDt;
              const _dLat = -u.dir * (u.spd * Math.sin(u._yawOff) + u._vLat * Math.cos(u._yawOff)) * _polSubDt;
              _polDsLongTotal += _dLong;
              u.lat += _dLat;
              if (u.lat > halfSafe) { u.lat = halfSafe; if (typeof logRecording !== 'undefined' && logRecording && logPoliceMode) u._logWallHit = true; if (u.dir * u._vLat < 0) u._vLat *= 0.2; u._yawRate *= 0.5; u._yawOff *= 0.6; }
              else if (u.lat < -halfSafe) { u.lat = -halfSafe; if (typeof logRecording !== 'undefined' && logRecording && logPoliceMode) u._logWallHit = true; if (u.dir * u._vLat > 0) u._vLat *= 0.2; u._yawRate *= 0.5; u._yawOff *= 0.6; }
            } else {
              u._vLat = 0; u._yawRate = 0;
            }
          }
          u._gear = _polGear;
          u._dispGear = _polGear + 1;
          u._dispThrottle = _throttle;
          u._dispBrake = _brake;
          u._dispAy = _polAyLast;
          u._shiftT = _polShiftT;
          u._axPrev = _polAxPrev;
          u.latVel = u._vLat;
          const _polYawRate = u._yawRate;
          const longAccel = _polAxPrev;
          const isBraking = (_brake > 0.18 || longAccel < -2.4);

          // Advance along spline using exact forward velocity component
          u.idxF += (_polDsLongTotal * u.dir) / segLen;
          if (closed) u.idxF = ((u.idxF % N_s) + N_s) % N_s;
          else u.idxF = Math.min(N_s - 2, Math.max(0, u.idxF));

          // β13.9: Real physical collision between police units and shutoTrafficCars!
          if (typeof shutoTrafficCars !== 'undefined' && shutoTrafficCars.length) {
            if (u._polCd > 0) u._polCd = Math.max(0, u._polCd - dt);
            for (let ti = 0; ti < shutoTrafficCars.length; ti++) {
              const tc = shutoTrafficCars[ti];
              if (tc.seg !== u.seg || inactiveSlot(ti)) continue;
              const tcNodeF = (typeof tc.nodeF === 'number') ? tc.nodeF : 0;
              let dtIdx = tcNodeF - u.idxF;
              if (closed) {
                if (dtIdx < -N_s * 0.5) dtIdx += N_s;
                if (dtIdx > N_s * 0.5) dtIdx -= N_s;
              }
              const ds = dtIdx * segLen; // positive = traffic ahead in road forward dir
              const tcLat = (typeof tc._actualLat === 'number') ? tc._actualLat : (tc.laneOff || 0);
              const dLat = u.lat - tcLat;
              const _tcYawCol = (tc.hitYaw || 0);
              if (Math.abs(ds) < 5.6 && Math.abs(dLat) < 3.6 && _polObbOverlap2D(ds, dLat, u._yawOff || 0, _tcYawCol, 2.22, 0.94, 2.22, 0.94)) {
                const _latRatio = Math.abs(dLat) / 1.98;
                const _longRatio = Math.abs(ds) / 4.45;
                tc.hitTimer = Math.max(tc.hitTimer || 0, 1.35);
                if (typeof logRecording !== 'undefined' && logRecording && logPoliceMode) u._logTrafHit = true;
                // β14.10: Always apply positional separation, but gate velocity/yaw impulses with u._polCd
                const _applyImp = !(u._polCd > 0);
                if (_applyImp) u._polCd = 0.22;
                if (_latRatio >= _longRatio) {
                  // Side-swipe / flank shove
                  const sgn = Math.abs(dLat) > 0.05 ? Math.sign(dLat) : (ui % 2 === 0 ? 1 : -1);
                  const pen = Math.min(0.24, 1.98 - Math.abs(dLat));
                  u.lat = THREE.MathUtils.clamp(u.lat + sgn * pen * 0.45, -halfSafe, halfSafe);
                  tc.hitLat = THREE.MathUtils.clamp((tc.hitLat || 0) - sgn * pen * 0.55, -2.6, 2.6);
                  if (_applyImp) {
                    tc.hitLatVel = THREE.MathUtils.clamp((tc.hitLatVel || 0) - sgn * 4.2, -7.5, 7.5);
                    tc.hitYaw = THREE.MathUtils.clamp((tc.hitYaw || 0) + sgn * 0.08, -0.32, 0.32);
                    u._vLat = THREE.MathUtils.clamp((u._vLat || 0) - u.dir * sgn * 1.4, -10, 10);
                    u._yawRate = THREE.MathUtils.clamp((u._yawRate || 0) + sgn * 0.25, -3.0, 3.0);
                    u.spd = Math.max(4.0, u.spd * 0.96);
                  } else if (Math.abs(u._yawOff || 0) > 0.25) {
                    u._yawOff *= 0.85;
                  }
                } else {
                  // Rear-end / front-to-rear shunt with real momentum transfer (sedan vs sedan)
                  if (_applyImp) {
                    const polVxRoad = u.spd * u.dir;
                    const tcVxRoad = tc.speedMps || 20;
                    const relV = (ds >= 0) ? (polVxRoad - tcVxRoad) : (tcVxRoad - polVxRoad);
                    if (relV > 0.4) {
                      const j = Math.min(14.0, relV * 0.52);
                      if (ds >= 0) {
                        u.spd = Math.max(4.0, (polVxRoad - j * 0.85) * u.dir);
                        tc.speedMps = THREE.MathUtils.clamp(tcVxRoad + j * 1.05, 4.0, 60.0);
                      } else {
                        u.spd = Math.max(4.0, (polVxRoad + j * 0.85) * u.dir);
                        tc.speedMps = THREE.MathUtils.clamp(tcVxRoad - j * 0.95, 4.0, 60.0);
                      }
                      const shuntSgn = Math.abs(dLat) > 0.12 ? Math.sign(dLat) : 1;
                      tc.hitLatVel = THREE.MathUtils.clamp((tc.hitLatVel || 0) - shuntSgn * Math.min(4.8, relV * 0.25), -7.5, 7.5);
                      tc.hitYaw = THREE.MathUtils.clamp((tc.hitYaw || 0) + shuntSgn * Math.min(0.18, relV * 0.012), -0.35, 0.35);
                      u._yawRate = THREE.MathUtils.clamp((u._yawRate || 0) - shuntSgn * 0.22, -3.0, 3.0);
                    }
                  } else if (Math.abs(u._yawOff || 0) > 0.25) {
                    u._yawOff *= 0.85;
                  }
                  const sepLong = Math.min(0.28, (4.45 - Math.abs(ds)) * 0.45);
                  const pushDir = ds >= 0 ? -1 : 1;
                  u.idxF += (pushDir * sepLong) / Math.max(0.5, segLen);
                  if (closed) u.idxF = ((u.idxF % N_s) + N_s) % N_s;
                  else u.idxF = Math.min(N_s - 2, Math.max(0, u.idxF));
                }
              }
            }
          }

          const i0 = closed ? (((Math.floor(u.idxF) % N_s) + N_s) % N_s) : Math.max(0, Math.min(N_s - 2, Math.floor(u.idxF)));
          const i1 = closed ? ((i0 + 1) % N_s) : Math.min(N_s - 1, i0 + 1);
          const f = u.idxF - Math.floor(u.idxF);
          // Anti-overlap: police-to-police spacing & lateral push-apart (prevents stacking!)
          for (let oj = 0; oj < shutoPoliceUnits.length; oj++) {
            if (oj === ui) continue;
            const o = shutoPoliceUnits[oj];
            if (o.seg !== u.seg) continue;
            let dIdxO = o.idxF - u.idxF;
            if (closed) {
              if (dIdxO < -N_s * 0.5) dIdxO += N_s;
              if (dIdxO > N_s * 0.5) dIdxO -= N_s;
            }
            const dsPair = dIdxO * segLen;
            const dLatPair = u.lat - o.lat;
            if (Math.abs(dsPair) < 6.8 && Math.abs(dLatPair) < 2.28) {
              const pushSign = (Math.abs(dLatPair) > 0.08) ? Math.sign(dLatPair) : (ui < oj ? -1 : 1);
              const latPen = 2.28 - Math.abs(dLatPair);
              u.lat = THREE.MathUtils.clamp(u.lat + pushSign * Math.min(0.28, latPen * 0.35), -halfSafe, halfSafe);
              if (dsPair > 0 && dsPair < 6.2 && u.dir === o.dir) {
                u.spd = Math.min(u.spd, Math.max(0, o.spd * 0.88));
                u.idxF -= u.dir * Math.min(0.25, (6.2 - dsPair) * 0.14) / Math.max(0.5, segLen);
                if (closed) u.idxF = ((u.idxF % N_s) + N_s) % N_s;
                else u.idxF = THREE.MathUtils.clamp(u.idxF, 0, N_s - 1);
              }
            }
          }
          const p0 = arr[i0], p1 = arr[i1];
          const rx = p0.x + (p1.x - p0.x) * f, ry = p0.y + (p1.y - p0.y) * f, rz = p0.z + (p1.z - p0.z) * f;
          const tx = p0.tx + (p1.tx - p0.tx) * f, tz = p0.tz + (p1.tz - p0.tz) * f;
          const tLen = Math.hypot(tx, tz) || 1;
          const nx = p0.nx + (p1.nx - p0.nx) * f, nz = p0.nz + (p1.nz - p0.nz) * f;
          const nLen = Math.hypot(nx, nz) || 1;
          const bank = (Math.atan(p0.e || 0) * (1 - f)) + (Math.atan(p1.e || 0) * f);
          const kap = (p0.kap || 0) * (1 - f) + (p1.kap || 0) * f;
          const slope = (p1.y - p0.y) / Math.max(0.5, Math.hypot(p1.x - p0.x, p1.z - p0.z));

          const px = rx + (nx / nLen) * u.lat;
          const pz = rz + (nz / nLen) * u.lat;
          const py = ry + Math.tan(bank) * u.lat;

          const tgtYaw = Math.atan2((tx / tLen) * u.dir, (tz / tLen) * u.dir) + (u._yawOff || 0);
          let dYaw = tgtYaw - u.yaw;
          while (dYaw > Math.PI) dYaw -= Math.PI * 2;
          while (dYaw < -Math.PI) dYaw += Math.PI * 2;
          u.yaw += dYaw * Math.min(1, dt * 16.0);

          const aLat = u.spd * u.spd * kap * u.dir + _polAyLast;
          u.roll += (THREE.MathUtils.clamp(-aLat * 0.0085, -0.095, 0.095) - u.roll) * Math.min(1, dt * 9.0);
          u.pitch += (THREE.MathUtils.clamp(-longAccel * 0.0042, -0.055, 0.045) - u.pitch) * Math.min(1, dt * 9.0);

          const v = u.vis;
          v.grp.visible = true;
          v.grp.position.set(px, py + 0.02, pz);
          v.grp.rotation.order = 'YXZ';
          v.grp.rotation.set(-Math.atan(slope) * u.dir + u.pitch, u.yaw, -bank * u.dir + u.roll);

          // Night-only headlights!
          v.hlGroup.visible = isNightNow;

          // Flashing red patrol lightbar + grille strobes (OFF when cruising as ambient traffic!)
          if (shutoPoliceCruising) {
            v.redMatL.color.setHex(0x4a0000);
            v.redMatR.color.setHex(0x4a0000);
            v.glowMatL.opacity = 0.0;
            v.glowMatR.opacity = 0.0;
            v.grilleStrobeMatL.color.setHex(0x220000);
            v.grilleStrobeMatR.color.setHex(0x220000);
          } else {
            const flip = Math.sin(shutoPoliceLightT * 15.5 + u.phaseOffset) > 0;
            v.redMatL.color.setHex(flip ? 0xff2a2a : 0x550000);
            v.redMatR.color.setHex(flip ? 0x550000 : 0xff2a2a);
            v.glowMatL.opacity = flip ? 0.38 : 0.03;
            v.glowMatR.opacity = flip ? 0.03 : 0.38;
            v.grilleStrobeMatL.color.setHex(flip ? 0xff2222 : 0x440000);
            v.grilleStrobeMatR.color.setHex(flip ? 0x440000 : 0xff2222);
          }
          v.brakeMat.color.setHex(isBraking ? 0xff2020 : 0x660000);

          // Solid OBB collision physics (player <-> this police unit)
          const polCos = Math.cos(u.yaw), polSin = Math.sin(u.yaw);
          const dxW = state.x - px, dzW = state.z - pz;
          const distWorld = Math.hypot(dxW, dzW);
          if (distWorld < minDist) {
            minDist = distWorld;
            closestVClose = u.spd * u.dir - pSpd * Math.sign(fwdDot || 1);
            closestSpd = u.spd;
          }
          if (u._polPlayerCd > 0) u._polPlayerCd = Math.max(0, u._polPlayerCd - dt);
          const locX = dxW * polCos - dzW * polSin;
          const locZ = dxW * polSin + dzW * polCos;
          const ovX = 1.94 - Math.abs(locX);
          const ovZ = 4.48 - Math.abs(locZ);
          if (!(typeof shutoPoliceWatchMode !== 'undefined' && shutoPoliceWatchMode) && ovX > 0 && ovZ > 0) {
            let nLocX = 0, nLocZ = 0, pen = 0;
            if (ovX < ovZ) { nLocX = locX >= 0 ? 1 : -1; pen = ovX; }
            else { nLocZ = locZ >= 0 ? 1 : -1; pen = ovZ; }
            const nxW = nLocX * polCos + nLocZ * polSin;
            const nzW = -nLocX * polSin + nLocZ * polCos;
            // β14.11: Full bounded separation so police cars never stay interpenetrated with player
            const safePen = Math.min(pen, 0.90);
            state.x += nxW * (safePen * 0.30 + 0.01);
            state.z += nzW * (safePen * 0.30 + 0.01);
            const _sepPolX = -nxW * (safePen * 0.70 + 0.02);
            const _sepPolZ = -nzW * (safePen * 0.70 + 0.02);
            const _tNx = nx / nLen, _tNz = nz / nLen;
            const _tTx = (tx / tLen) * u.dir, _tTz = (tz / tLen) * u.dir;
            u.lat = THREE.MathUtils.clamp(u.lat + (_sepPolX * _tNx + _sepPolZ * _tNz), -halfSafe, halfSafe);
            u.idxF += ((_sepPolX * _tTx + _sepPolZ * _tTz) * u.dir) / Math.max(0.5, segLen);
            if (closed) u.idxF = ((u.idxF % N_s) + N_s) % N_s;
            else u.idxF = THREE.MathUtils.clamp(u.idxF, 0, N_s - 1);
            if (!shutoPoliceWatchMode && !(u._polPlayerCd > 0)) {
              const polVxW = _tTx * u.spd;
              const polVzW = _tTz * u.spd;
              const relVn = (state.vx - polVxW) * nxW + (state.vz - polVzW) * nzW;
              if (relVn < 0) {
                u._polPlayerCd = 0.22;
                const rest = 0.04;
                const jImp = Math.min(4.2, -(1.0 + rest) * relVn * 0.36);
                state.vx += nxW * jImp;
                state.vz += nzW * jImp;
                u.spd = Math.max(0, u.spd - jImp * 0.55);
                if (shutoPoliceCooldown <= 0) {
                  shutoPoliceCooldown = 0.32;
                  shutoPoliceHits++;
                  state.yawRate += THREE.MathUtils.clamp(nLocX !== 0 ? -nLocX * 0.10 : (locX >= 0 ? 0.07 : -0.07), -0.12, 0.12);
                }
              }
            }
          }
        }

        // β14.35: In Watch Mode, keep player anchor, prevRenderPose & full HUD/meter telemetry synced to P0
        if (shutoPoliceWatchMode && shutoPoliceUnits.length > 0) {
          const _u0 = shutoPoliceUnits[0];
          const _p0g = (_u0 && _u0.vis && _u0.vis.grp) ? _u0.vis.grp.position : null;
          if (_p0g) {
            prevRenderPose.x = state.x; prevRenderPose.y = state.y; prevRenderPose.z = state.z;
            prevRenderPose.yaw = state.yaw; prevRenderPose.pitch = state.pitch; prevRenderPose.roll = state.roll;
            prevRenderPose.valid = true;
            state.x = _p0g.x;
            state.y = _p0g.y;
            state.z = _p0g.z;
            const _wSpd = _u0.spd || 0;
            const _wYaw = _u0.yaw || 0;
            state.vx = Math.sin(_wYaw) * _wSpd;
            state.vz = Math.cos(_wYaw) * _wSpd;
            if (_u0._driver15) { state.vx=_u0._driver15.state.vx; state.vz=_u0._driver15.state.vz; }
            state.displaySpeedKmh = _wSpd * 3.6;
            state.yaw = _wYaw;
            state.yawRate = _u0._yawRate || 0;
            state.pitch = _u0.pitch || 0;
            state.roll = _u0.roll || 0;
            const _wThr = THREE.MathUtils.clamp(_u0._dispThrottle || 0, 0, 1);
            const _wBrk = THREE.MathUtils.clamp(_u0._dispBrake || 0, 0, 1);
            const _wSteer = _u0._steer || 0;
            state.throttle = _wThr;
            state.pedalPos = _wThr;
            state.brake = _wBrk;
            state.brakePedalPos = _wBrk;
            state.steer = _wSteer;
            state.steerAngle = _wSteer;
            state.gear = (typeof _u0._dispGear === 'number' && _u0._dispGear >= 1) ? _u0._dispGear : ((typeof _u0._gear === 'number') ? (_u0._gear + 1) : 1);
            const _wRpm = (typeof _u0._rpm === 'number') ? _u0._rpm : 950;
            state.rpm += (_wRpm - state.rpm) * Math.min(1, dt * 18.0);
            const _rpmSpool = THREE.MathUtils.clamp((state.rpm - 2200) / 5200, 0, 1);
            const _tgtBoost = _wThr > 0.12 ? (-0.30 + 1.45 * _wThr * _rpmSpool) : -0.62;
            state.boost += (_tgtBoost - state.boost) * Math.min(1, dt * (_wThr > 0.12 ? 4.0 : 8.0));
            state.tcsFactor = 1.0;
            if (_u0._driver15) {
              const phy=_u0._driver15.state;
              state.boost=phy.boost; state.rpm=phy.rpm; state.tcsFactor=phy.tcsFactor;
              if (state.absActive && phy.absActive) for(let w=0;w<4;w++) state.absActive[w]=phy.absActive[w];
            } else if (state.absActive) {
              const _absOn = _wBrk > 0.72 && _wSpd > 8.0;
              state.absActive[0] = _absOn; state.absActive[1] = _absOn;
              state.absActive[2] = _absOn; state.absActive[3] = _absOn;
            }
            if (typeof telemetry !== 'undefined' && telemetry) {
              telemetry.isReversing = false;
              telemetry.effThrottle = _wThr;
              telemetry.handBrake = 0;
              telemetry.engineLoad = 0.08 + _wThr * 0.88;
              telemetry.manifoldPressureKpa = 101.3 + state.boost * 100;
              telemetry.transRpm = state.rpm;
              telemetry.steerText = `${(_wSteer * 57.2958).toFixed(1)}°`;
            }
            window.__gt7OdoKm = (window.__gt7OdoKm || 0) + (_wSpd * dt) / 1000.0;
            if (typeof shutoQueryHint !== 'undefined' && shutoQueryHint) {
              shutoQueryHint.seg = _u0.seg;
              shutoQueryHint.i = Math.floor(_u0.idxF || 0);
            }
          }
          const lap = _u0._lap;
          if (lap) {
            const length = shutoRoadObj.nodes.main.length;
            const advance = (_u0.idxF - lap.last + 1.5 * length) % length - 0.5 * length;
            lap.distance += advance;
            lap.last = _u0.idxF;
            lap.time += dt;
            if (lap.distance >= length) {
              lap.distance -= length;
              const remainder = dt * lap.distance / Math.max(advance, 1e-6);
              lap.previous = lap.time - remainder;
              lap.best = Math.min(lap.best, lap.previous);
              lap.time = remainder;
              lap.count++;
            }
          }
          const _pwEl = document.getElementById('hud-police-watch');
          if (_pwEl) {
            _pwEl.classList.toggle('hidden', menuActive);
            const _kEl = document.getElementById('pw-kmh');
            const _lEl = document.getElementById('pw-lat');
            const _tEl = document.getElementById('pw-time');
            const _gEl = document.getElementById('pw-gear');
            if (_kEl) _kEl.textContent = Math.round((_u0.spd || 0) * 3.6);
            if (_gEl) _gEl.textContent = (typeof _u0._dispGear === 'number' ? _u0._dispGear : ((_u0._gear || 0) + 1)) + '速';
            if (_lEl) _lEl.textContent = 'lat ' + ((_u0.lat || 0) >= 0 ? '+' : '') + (_u0.lat || 0).toFixed(2) + 'm';
            if (_tEl) _tEl.textContent = lap && lap.count ? 'BEST ' + lap.best.toFixed(2) + 's' : shutoPoliceWatchTime.toFixed(1) + 's';
            const badge = document.getElementById('pw-label');
            if (badge) badge.textContent = lap ? (lap.previous && lap.time < 8 ? 'LAST ' + lap.previous.toFixed(2) + 's' : 'L' + (lap.count + 1) + ' ' + lap.time.toFixed(1) + 's') : 'POLICE WATCH';
          }
        }
        // Arrest / BUSTED gauge based on closest patrol unit
        if (!shutoPoliceWatchMode && !shutoPoliceIntroActive && !shutoPoliceCruising && !shutoPoliceBusted && !shutoPoliceCleared) {
          if (minDist < 11.5 && pKmh < 42.0) {
            const fillRate = (pKmh < 12.0 ? 52.0 : 32.0) * (1.0 + (shutoPoliceUnits.length - 1) * 0.18);
            shutoPoliceBustPct = Math.min(100, shutoPoliceBustPct + fillRate * dt);
          } else {
            shutoPoliceBustPct = Math.max(0, shutoPoliceBustPct - 24.0 * dt);
          }
          if (shutoPoliceBustPct >= 100) {
            shutoPoliceBusted = true;
            showPoliceResultModal('busted');
          } else if (shutoPoliceModeGoalSec > 0 && shutoPoliceChaseTime >= shutoPoliceModeGoalSec) {
            shutoPoliceCleared = true;
            shutoPoliceCruising = true;
            if (typeof stopPoliceSiren === 'function') stopPoliceSiren();
            playPoliceEscapedChime();
            showPoliceRadio('対象車両を見失った… 全車、追跡を打ち切る!');
            showPoliceResultModal('escaped');
          }
        }

        // Siren (continuous authentic Japanese patrol car wail — stops when cruising!)
        if (shutoPoliceCruising || shutoPoliceBusted || shutoPoliceCleared) {
          if (typeof stopPoliceSiren === 'function') stopPoliceSiren();
        } else {
          const _sirenDist = shutoPoliceWatchMode ? (shutoPoliceWatchCamIdx === 1 ? 36 : (shutoPoliceWatchCamIdx === 2 ? 18 : 22)) : minDist;
          const _sirenVClose = shutoPoliceWatchMode ? 0 : closestVClose;
          updatePoliceSiren(dt, _sirenDist, _sirenVClose);
        }

        // HUD update (hide alert banner once patrol cars return to calm cruising)
        const hud = document.getElementById('hud-police-alert');
        if (hud && (shutoPoliceCruising || shutoPoliceIntroActive || shutoPoliceWatchMode)) {
          hud.classList.add('hidden');
        } else if (hud) {
          hud.classList.remove('hidden');
          const dEl = document.getElementById('hud-police-dist');
          const sEl = document.getElementById('hud-police-spd');
          const uEl = document.getElementById('hud-police-units');
          const tEl = document.getElementById('hud-police-timer');
          const dot = document.getElementById('hud-police-dot');
          const lbl = document.getElementById('hud-police-label');
          const bar = document.getElementById('hud-police-bust-bar');
          const flipHud = Math.sin(shutoPoliceLightT * 15.5) > 0;
          if (dEl) dEl.textContent = (minDist < 9999 ? minDist.toFixed(0) : '--') + 'm';
          if (sEl) sEl.textContent = (closestSpd * 3.6).toFixed(0) + 'km/h';
          if (uEl) uEl.textContent = shutoPoliceUnits.length + '台';
          if (tEl) {
            if (shutoPoliceModeGoalSec > 0) {
              const rem = Math.max(0, shutoPoliceModeGoalSec - shutoPoliceChaseTime);
              tEl.textContent = '残 ' + rem.toFixed(1) + 's';
              tEl.className = rem <= 10.0 ? 'font-bold text-[#e11d2a]' : 'font-bold text-white';
            } else {
              tEl.textContent = formatPoliceClock(shutoPoliceChaseTime);
              tEl.className = 'font-bold text-white';
            }
          }
          if (dot) dot.className = flipHud ? 'w-1.5 h-1.5 bg-[#e11d2a] shrink-0' : 'w-1.5 h-1.5 bg-white/75 shrink-0';
          if (lbl) {
            if (shutoPoliceRadioT > 0 && shutoPoliceRadioMsg) lbl.textContent = shutoPoliceRadioMsg;
            else if (shutoPoliceBustPct > 5) lbl.textContent = '確保ゲージ ' + shutoPoliceBustPct.toFixed(0) + '%';
            else lbl.textContent = minDist < 20 ? '接近注意!' : (minDist > 130 ? '逃走優勢' : '高速隊 追跡中');
          }
          if (bar) {
            bar.style.width = shutoPoliceBustPct.toFixed(1) + '%';
            bar.className = 'h-full bg-[#e11d2a]';
          }
        }
      }

      // === REUSABLE RACE FINISH OVERLAY (No sound, GPU transform/opacity only, returns to Main Menu) ===
      let rfActive = false;
      let rfCanDismiss = false;
      let rfTimerIds = [];
      let rfEntries = [];
      let rfRowEls = [];

      let raceFinishEntries = [];
      function rfCarLabel(ai) {
        if (!ai) return 'RIVAL';
        const t = ai.carType || '';
        if (t === 'r33') return 'R33 GT-R';
        if (t === 'jdm') return 'JDM COUPE';
        if (t === 'hatch') return 'HOT HATCH';
        if (t === 'coupe') return 'COUPE 2.0FR';
        if (t === 'crown') return 'CROWN SEDAN';
        if (t === 'wagonr_custom') return 'WAGON-R';
        if (t === 'mitsu_i') return ai.cupAero ? 'MITSU i CUP' : 'MITSU i';
        if (t === 'kei') return 'KEI SPORT';
        return (t || 'RIVAL').toUpperCase();
      }
      function rfClearTimers() {
        while (rfTimerIds.length) { clearTimeout(rfTimerIds.pop()); }
      }
      function rfOrdinal(n) {
        if (n === 1) return '1ST';
        if (n === 2) return '2ND';
        if (n === 3) return '3RD';
        return n + 'TH';
      }
      function rfFmtTime(sec) {
        const s = Math.max(0, sec);
        const m = Math.floor(s / 60);
        const r = s - m * 60;
        const whole = Math.floor(r);
        const ms = Math.round((r - whole) * 1000);
        return String(m).padStart(2, '0') + ':' + String(whole).padStart(2, '0') + '.' + String(Math.min(999, ms)).padStart(3, '0');
      }
      function hideRaceFinishOverlay() {
        rfClearTimers();
        rfActive = false;
        rfCanDismiss = false;
        const ov = document.getElementById('rf-finish-overlay');
        if (ov) {
          ov.classList.add('hidden');
          ov.classList.remove('rf-show-finish', 'rf-show-panel', 'rf-clickable');
        }
        // rf-content stays laid out (opacity:0) so #rf-hero glides without snapping
        const posEl = document.getElementById('rf-hero-pos');
        if (posEl) posEl.classList.add('hidden');
        const tapEl = document.getElementById('rf-tap');
        if (tapEl) tapEl.classList.remove('rf-in');
      }
      function dismissRaceFinishToMenu() {
        if (!rfActive || !rfCanDismiss) return;
        hideRaceFinishOverlay();
        if (typeof stopRaceTest100 === 'function') stopRaceTest100();
        if (typeof nringRaceMode !== 'undefined' && nringRaceMode && typeof exitNringSpecialModes === 'function') {
          exitNringSpecialModes(false);
        }
        menuState.menuActive = true;
        if (typeof preDriveStage !== 'undefined') preDriveStage.active = false;
        menuState.menuSubMode = null;
        if (typeof renderMainMenu === 'function') renderMainMenu();
        if (typeof syncHudVisibilityForMenu === 'function') syncHudVisibilityForMenu();
      }
      document.getElementById('rf-finish-overlay')?.addEventListener('click', dismissRaceFinishToMenu);
      document.addEventListener('keydown', (e) => {
        if (rfActive && rfCanDismiss && (e.code === 'Space' || e.code === 'Enter')) {
          dismissRaceFinishToMenu();
        }
      });

      function showRaceFinishOverlay(subtitleText, entries) {
        hideRaceFinishOverlay();
        rfActive = true;
        rfCanDismiss = false;
        rfEntries = entries;
        rfRowEls = [];

        const ov = document.getElementById('rf-finish-overlay');
        const content = document.getElementById('rf-content');
        const rowsBox = document.getElementById('rf-rows');
        const posEl = document.getElementById('rf-hero-pos');
        const subEl = document.getElementById('rf-subtitle');
        const myTimeEl = document.getElementById('rf-my-time');
        const tapEl = document.getElementById('rf-tap');
        if (!ov || !rowsBox) return;

        if (subEl) subEl.textContent = subtitleText || 'RACE RESULT';
        const sorted = [...entries].sort((a, b) => {
          if (a.finished && b.finished) return a.time - b.time;
          if (a.finished) return -1;
          if (b.finished) return 1;
          return a.remM - b.remM;
        });
        const leadTime = (sorted[0] && sorted[0].finished) ? sorted[0].time : null;
        const me = sorted.find(e => e.isPlayer);
        const myRank = me ? (sorted.indexOf(me) + 1) : 1;
        if (posEl) posEl.textContent = rfOrdinal(myRank);
        if (myTimeEl) myTimeEl.textContent = (me && me.finished) ? rfFmtTime(me.time) : '--:--.---';

        rowsBox.innerHTML = '';
        sorted.forEach((entry, idx) => {
          const row = document.createElement('div');
          row.className = 'rf-row' + (entry.isPlayer ? ' rf-me' : '');
          const gapTxt = (entry.finished && leadTime !== null)
            ? (idx === 0 ? 'LEADER' : ('+' + (entry.time - leadTime).toFixed(3)))
            : (Math.max(0, Math.round(entry.remM)) + 'm');
          const timeTxt = entry.finished ? rfFmtTime(entry.time) : 'RACING';
          row.innerHTML = `
            <span class="mono text-sm sm:text-lg font-black ${idx === 0 ? 'text-[#e11d2a]' : 'text-slate-300'}">${rfOrdinal(idx + 1)}</span>
            <span class="text-sm sm:text-base font-bold ${entry.isPlayer ? 'text-white' : 'text-slate-200'} truncate pr-3">${entry.name}</span>
            <span data-rf-time class="mono text-sm sm:text-lg tabular-nums text-right ${entry.finished ? 'font-bold text-white' : 'text-slate-400'}">${timeTxt}</span>
            <span data-rf-gap class="mono text-xs sm:text-sm tabular-nums text-right text-slate-400">${gapTxt}</span>
          `;
          rowsBox.appendChild(row);
          entry._rowEl = row;
          rfRowEls.push(row);
        });

        // 0.00s: Big FINISH impact
        ov.classList.remove('hidden');
        requestAnimationFrame(() => ov.classList.add('rf-show-finish'));

        // 1.10s: Fade in dark translucent backdrop + shrink FINISH to header + show ranking table
        rfTimerIds.push(setTimeout(() => {
          if (posEl) posEl.classList.remove('hidden');
          ov.classList.add('rf-show-panel');
        }, 1100));

        // 1.55s+: Stagger rows top-to-bottom every 120ms (slide from left)
        const baseDelay = 1550;
        const stepDelay = 120;
        rfRowEls.forEach((row, i) => {
          rfTimerIds.push(setTimeout(() => {
            row.classList.add('rf-in');
          }, baseDelay + i * stepDelay));
        });

        // After all rows finished appearing + 0.9s pause: reveal TAP TO CONTINUE and unlock dismissal
        const tapAt = baseDelay + rfRowEls.length * stepDelay + 900;
        rfTimerIds.push(setTimeout(() => {
          if (tapEl) tapEl.classList.add('rf-in');
          ov.classList.add('rf-clickable');
          rfCanDismiss = true;
        }, tapAt));
      }

      function updateRaceFinishLiveEntries(entries) {
        if (!rfActive) return;
        const sorted = [...entries].sort((a, b) => {
          if (a.finished && b.finished) return a.time - b.time;
          if (a.finished) return -1;
          if (b.finished) return 1;
          return a.remM - b.remM;
        });
        const leadTime = (sorted[0] && sorted[0].finished) ? sorted[0].time : null;
        sorted.forEach((e, idx) => {
          const row = e._rowEl;
          if (!row) return;
          const tEl = row.querySelector('[data-rf-time]');
          const gEl = row.querySelector('[data-rf-gap]');
          if (e.finished) {
            if (!e._flashed) {
              e._flashed = true;
              row.classList.add('rf-flash');
              setTimeout(() => row.classList.remove('rf-flash'), 200);
            }
            if (tEl) { tEl.textContent = rfFmtTime(e.time); tEl.className = 'mono text-sm sm:text-lg tabular-nums text-right font-bold text-white'; }
            if (gEl && leadTime !== null) gEl.textContent = (idx === 0 ? 'LEADER' : ('+' + (e.time - leadTime).toFixed(3)));
          } else {
            if (tEl) tEl.textContent = 'RACING';
            if (gEl) gEl.textContent = Math.max(0, Math.round(e.remM)) + 'm';
          }
        });
      }

      // === 100M STRAIGHT FINISH DEMO COURSE (Self-contained, ZERO PointLight!) ===

export { shutoPoliceActive, shutoPoliceWatchMode, shutoPoliceWatchCamIdx, shutoPoliceWatchTime, shutoPoliceWatchMeterVisible, _pwCamPos, shutoPoliceUnits, shutoPoliceCruising, shutoPoliceIntroActive, startShutoPoliceIntro, applyShutoPoliceIntroCamera, shutoPoliceModeGoalSec, shutoPoliceUnitPool, getPoliceEndlessBest, releaseAllPoliceVisuals, syncShutoPoliceUi, stopPoliceSiren, toggleShutoPoliceChase, makePatrol15, prepare15, stepShutoPoliceChase, raceFinishEntries, rfCarLabel, hideRaceFinishOverlay, showRaceFinishOverlay, updateRaceFinishLiveEntries };
