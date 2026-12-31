import "../modes/race.js";
import { CAR_PARAMS } from "../physics/tire.js";
import { camera, activeWorld, rendererState } from "../graphics/renderer.js";
import { colliders, COLLIDER_CELL, colliderGrid } from "../tracks/yard.js";
import { circuitNodes, circuitClosestIdx, circuitState } from "../tracks/circuit.js";
import { tougeNodes, tougeClosestIdx, tougeState } from "../tracks/touge.js";
import { corkscrewNodes, corkscrewClosestIdx, corkscrewProgress } from "../tracks/corkscrewState.js";
import { nringNodes, nringAiCars, nringClosestIdx, nringState } from "../tracks/nring.js";
import { selectCarEl } from "../vehicles/cad.js";
import { audioCtx, isMuted, prevHandbrakeAudio, CAR_ACOUSTIC_PROFILES, spatialWetGain, tunnelWetGain, cabinFilter, updateSpatialIR, syncAudioListenerFromCamera, audioDebugState, playBovOrPop, playSuspThump, playAbsPulse, playHandbrakeClick, engineState } from "../audio/engine.js";
import { cameraMode, assistPct, absEnabled, tcsEnabled, indEbrk, pauseActive, shutoAutoMode, shutoAutoPlanState, inputState } from "../core/input.js";
import { steerAngleReadout } from "../tracks/raceTest.js";
import { state, BAYLINE_DATA } from "../core/state.js";
import { baylineNodes, baylineSameTrafficCars, baylineClosestIdx, baylineState } from "../tracks/bayline.js";
import { SHUTO_MAP } from "../tracks/expressway.js";
import { shutoRoadObj, shutoNodes, shutoQueryHint, shutoClosestIdx, shutoTrafficCars, shutoState } from "../tracks/shuto.js";
import { customNodes, customClosestIdx, customClosed, customStartTime, customLastIdx, customBestSec, builderActive, selectTireEl, liveSettings, customState } from "../tracks/custom.js";
import { UI, telemetry, setClassIfChanged } from "../graphics/vehicle.js";
import { spectateMode, raceState } from "../modes/race.js";
import { menuActive, carStudioOpen, menuState } from "./menu.js";
import { wrongWayStreak, wallHitUntilMs, wallHitLostPts, telemetryState } from "../core/telemetry.js";

export const hudState = {
  get spatialWarpPending() { return spatialWarpPending; }, set spatialWarpPending(value) { spatialWarpPending = value; },
};

function updateHUD(nowMs, dt) {
        const hudDt = (dt > 0 && dt < 0.25) ? dt : (1 / 60);
        // Every frame: smooth analog tachometer & speedometer needles
        const needleDeg = -135 + THREE.MathUtils.clamp(state.rpm / 9000, 0, 1) * 270;
        // GT7 Outer Sweeping Arcs (Speed=White, Tachometer=Red, Boost=White) + Segmented Curved Rev Bar
        if (window.__gt7TachoFrac === undefined) window.__gt7TachoFrac = 0;
        if (window.__gt7SpdFrac === undefined) window.__gt7SpdFrac = 0;
        if (window.__gt7BoostFrac === undefined) window.__gt7BoostFrac = 0;
        if (window.__gt7OdoKm === undefined) window.__gt7OdoKm = 0;

        // Build 38 curved rev-bar ticks once
        const revTicksGroup = UI.gt7RevTicks;
        if (revTicksGroup && revTicksGroup.childElementCount === 0) {
          const ns = 'http://www.w3.org/2000/svg';
          for (let ti = 0; ti < 38; ti++) {
            const frac = ti / 37;
            const x = 14 + frac * 192;
            const arch = Math.pow(frac - 0.5, 2) * 20;
            const rect = document.createElementNS(ns, 'rect');
            rect.setAttribute('x', (x - 1.6).toFixed(1));
            rect.setAttribute('y', (3 + arch).toFixed(1));
            rect.setAttribute('width', '3.2');
            rect.setAttribute('height', '8');
            rect.setAttribute('fill', 'rgba(255,255,255,0.18)');
            revTicksGroup.appendChild(rect);
          }
        }

        const ARC_270 = 414.69; // 2 * pi * 88 * (270/360)
        const targetTachoFrac = THREE.MathUtils.clamp(state.rpm / 9000, 0, 1);
        window.__gt7TachoFrac += (targetTachoFrac - window.__gt7TachoFrac) * (1 - Math.exp(-34.79 * hudDt));
        const gt7TachoArc = UI.gt7TachoArc;
        if (gt7TachoArc) gt7TachoArc.setAttribute('stroke-dasharray', `${(window.__gt7TachoFrac * ARC_270).toFixed(1)} 552.92`);

        const targetSpdFrac = THREE.MathUtils.clamp(state.displaySpeedKmh / 320, 0, 1);
        window.__gt7SpdFrac += (targetSpdFrac - window.__gt7SpdFrac) * (1 - Math.exp(-26.78 * hudDt));
        const gt7SpdArc = UI.gt7SpeedArc;
        if (gt7SpdArc) gt7SpdArc.setAttribute('stroke-dasharray', `${(window.__gt7SpdFrac * ARC_270).toFixed(1)} 552.92`);

        const targetBoostFrac = THREE.MathUtils.clamp((state.boost + 1.0) / 3.0, 0, 1); // -1 .. +2 bar
        window.__gt7BoostFrac += (targetBoostFrac - window.__gt7BoostFrac) * (1 - Math.exp(-23.14 * hudDt));
        const gt7BoostArc = UI.gt7BoostArc;
        if (gt7BoostArc) gt7BoostArc.setAttribute('stroke-dasharray', `${(window.__gt7BoostFrac * 115).toFixed(1)} 164`);

        const gt7SteerDot = UI.gt7SteerDot;
        if (gt7SteerDot) {
          const steerPct = 50 - THREE.MathUtils.clamp(state.steerAngle / Math.max(0.1, CAR_PARAMS.maxSteer), -1, 1) * 44;
          gt7SteerDot.style.left = `${steerPct.toFixed(1)}%`;
        }
        const redline = CAR_PARAMS.redlineRpm || 8000;
        const revStart = redline * 0.58;
        const revFill = THREE.MathUtils.clamp((state.rpm - revStart) / Math.max(500, redline * 0.98 - revStart), 0, 1);
        const isShiftFlash = state.rpm >= redline * 0.90;
        if (revTicksGroup) {
          const litCount = Math.round(revFill * revTicksGroup.childElementCount);
          const blinkOn = !isShiftFlash || (Math.floor(nowMs / 75) % 2 === 0);
          for (let ti = 0; ti < revTicksGroup.childElementCount; ti++) {
            const el = revTicksGroup.children[ti];
            if (ti < litCount) {
              el.setAttribute('fill', isShiftFlash ? (blinkOn ? '#ef4444' : '#fca5a5') : '#e879f9');
            } else {
              el.setAttribute('fill', 'rgba(255,255,255,0.18)');
            }
          }
        }
        const gt7BrkBar = UI.gt7BrkBar;
        const gt7AbsBar = UI.gt7AbsBar;
        const gt7ThrBar = UI.gt7ThrBar;
        const gt7TcsBar = UI.gt7TcsBar;
        const anyAbs = state.absActive && (state.absActive[0] || state.absActive[1] || state.absActive[2] || state.absActive[3]);
        const brkPct = THREE.MathUtils.clamp((state.brakePedalPos || 0) * 100, 0, 100);
        if (gt7BrkBar) gt7BrkBar.style.height = `${brkPct.toFixed(1)}%`;
        if (gt7AbsBar) gt7AbsBar.style.height = anyAbs ? `${(brkPct * 0.45).toFixed(1)}%` : '0%';
        const thrPct = THREE.MathUtils.clamp((state.pedalPos || 0) * 100, 0, 100);
        const tcsCut = Math.max(0, 1 - (state.tcsFactor !== undefined ? state.tcsFactor : 1));
        if (gt7ThrBar) gt7ThrBar.style.height = `${thrPct.toFixed(1)}%`;
        if (gt7TcsBar) gt7TcsBar.style.height = tcsCut > 0.03 ? `${(thrPct * Math.min(0.85, tcsCut * 1.4)).toFixed(1)}%` : '0%';

        // Throttled ~15Hz (66ms): numeric readouts, tire temps, telemetry bars & minimaps
        if (nowMs - telemetry.lastSlowHudMs < 66) return;
        telemetry.lastSlowHudMs = nowMs;

        if (telemetry.steerText) steerAngleReadout.textContent = telemetry.steerText;
        for (let i = 0; i < 4; i++) {
          if (UI.fz[i]) UI.fz[i].textContent = `${Math.round(telemetry.Fz[i])}N`;
          const pct = telemetry.gripPct[i];
          if (UI.grip[i]) {
            UI.grip[i].style.width = `${pct}%`;
            setClassIfChanged(`grip${i}`, UI.grip[i], `h-full transition-all duration-75 ${pct > 85 ? 'bg-rose-500' : pct > 55 ? 'bg-orange-400' : 'bg-emerald-400'}`);
          }
          if (UI.temp[i]) {
            const tcInt = Math.round(state.tireTemp[i]);
            UI.temp[i].textContent = `${tcInt}°`;
            setClassIfChanged(`temp${i}`, UI.temp[i], `mono ${tcInt > 106 ? 'text-rose-400' : tcInt >= 72 ? 'text-emerald-400' : 'text-sky-300'}`);
          }
        }

        if (UI.speed) UI.speed.textContent = Math.round(state.displaySpeedKmh);
        if (activeWorld === 'shuto' && shutoAutoMode !== 'off' && shutoAutoPlanState) {
          const _fsdNow = performance.now();
          if (!window._lastFsdVizMs || (_fsdNow - window._lastFsdVizMs) >= 50) {
            window._lastFsdVizMs = _fsdNow;
            const vizBox = document.getElementById('hud-fsd-viz');
            if (vizBox && vizBox.classList.contains('hidden')) vizBox.classList.remove('hidden');
            const badgeEl = document.getElementById('fsd-viz-badge');
            const capEl = document.getElementById('fsd-viz-cap');
            const ps = shutoAutoPlanState;
            if (badgeEl) {
              badgeEl.textContent = ps.status;
              badgeEl.className = ps.status === 'AEB BRAKE'
                ? 'mono text-[9px] font-black text-rose-400 tracking-wider'
                : (ps.status === 'LANE CHANGE' ? 'mono text-[9px] font-black text-amber-300 tracking-wider' : 'mono text-[9px] font-black text-sky-300 tracking-wider');
            }
            if (capEl) capEl.textContent = ps.tgtSpdKmh + 'km/h';
            const cv = document.getElementById('fsd-viz-canvas');
            if (cv) {
              const ctx = cv.getContext('2d');
              const W = cv.width, H = cv.height;
              ctx.clearRect(0, 0, W, H);
              const proj = (latM, fwdM) => {
                const depth = THREE.MathUtils.clamp(fwdM / 95.0, 0.0, 1.0);
                const y = H - 12 - depth * (H - 22);
                const scale = 1.0 - depth * 0.62;
                const curveOff = ps.kap * fwdM * fwdM * 0.48;
                const x = W * 0.5 + ((latM - ps.egoLat) + curveOff) * 7.2 * scale;
                return [x, y, scale];
              };
              // Road edges & lane lines
              ctx.strokeStyle = 'rgba(148,163,184,0.45)';
              ctx.lineWidth = 1.2;
              for (const edgeLat of [-ps.halfW, ps.halfW]) {
                ctx.beginPath();
                for (let d = 0; d <= 90; d += 15) {
                  const [px, py] = proj(edgeLat, d);
                  if (d === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
                }
                ctx.stroke();
              }
              ctx.setLineDash([4, 4]);
              ctx.strokeStyle = 'rgba(148,163,184,0.28)';
              for (const laneM of [-1.75, 1.75]) {
                ctx.beginPath();
                for (let d = 0; d <= 90; d += 15) {
                  const [px, py] = proj(laneM, d);
                  if (d === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
                }
                ctx.stroke();
              }
              ctx.setLineDash([]);
              // Blue FSD predicted trajectory ribbon
              const grad = ctx.createLinearGradient(0, H - 12, 0, 10);
              grad.addColorStop(0, ps.status === 'AEB BRAKE' ? 'rgba(244,63,94,0.85)' : 'rgba(56,189,248,0.85)');
              grad.addColorStop(1, 'rgba(56,189,248,0.08)');
              ctx.strokeStyle = grad;
              ctx.lineWidth = 8;
              ctx.lineCap = 'round';
              ctx.beginPath();
              for (let s = 0; s <= 1.001; s += 0.125) {
                const sJerk = s * s * s * (10 + s * (-15 + 6 * s));
                const latP = ps.egoLat + (ps.goalLat - ps.egoLat) * sJerk;
                const [px, py] = proj(latP, s * 88);
                if (s === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
              }
              ctx.stroke();
              // Perceived & predicted agents
              for (let ai = 0; ai < ps.agents.length; ai++) {
                const ag = ps.agents[ai];
                if (ag.fwd < -4 || ag.fwd > 95) continue;
                const [ax, ay, sc] = proj(ps.egoLat + ag.side, ag.fwd);
                const bw = Math.max(4, 13 * sc), bh = Math.max(4, 15 * sc);
                ctx.fillStyle = ag.isChangingLane ? 'rgba(251,146,60,0.92)' : (ag.fwd < 28 && Math.abs(ag.side) < 2.6 ? 'rgba(244,63,94,0.92)' : 'rgba(203,213,225,0.85)');
                ctx.fillRect(ax - bw * 0.5, ay - bh * 0.5, bw, bh);
              }
              // Ego vehicle
              ctx.fillStyle = '#38bdf8';
              ctx.fillRect(W * 0.5 - 6, H - 18, 12, 14);
            }
          }
        } else {
          const vizBox = document.getElementById('hud-fsd-viz');
          if (vizBox && !vizBox.classList.contains('hidden')) vizBox.classList.add('hidden');
        }
        if (UI.gear) {
          const nextGearTxt = telemetry.isReversing ? 'R' : String(state.gear);
          if (UI.gear.textContent !== nextGearTxt) {
            UI.gear.textContent = nextGearTxt;
            UI.gear.classList.remove('gear-pop');
            void UI.gear.offsetWidth;
            UI.gear.classList.add('gear-pop');
          }
          UI.gear.style.color = isShiftFlash ? '#ef4444' : '#ffffff';
        }
        if (UI.gt7RevTicks && UI.gt7RevTicks.parentElement) {
          UI.gt7RevTicks.parentElement.classList.toggle('shift-flash', !!isShiftFlash);
        }
        if (UI.gt7Odo) UI.gt7Odo.textContent = (window.__gt7OdoKm || 0).toFixed(1).padStart(7, '0');
        const compCode = liveSettings.tireCompound === 'semislick' ? 'RS' : liveSettings.tireCompound === 'street' ? 'SH' : 'DR';
        if (UI.gt7TireCompF) UI.gt7TireCompF.textContent = compCode;
        if (UI.gt7TireCompR) UI.gt7TireCompR.textContent = compCode;
        for (let tIdx = 0; tIdx < 4; tIdx++) {
          const tBox = UI.gt7Tires[tIdx];
          if (tBox) {
            const tc = state.tireTemp[tIdx] || 45;
            tBox.style.borderColor = tc > 102 ? '#ef4444' : tc > 85 ? '#f97316' : 'rgba(255,255,255,0.45)';
            tBox.style.backgroundColor = tc > 106 ? 'rgba(239,68,68,0.85)' : 'rgba(255,255,255,0.85)';
          }
        }
        if (UI.rpm) UI.rpm.textContent = `${Math.round(state.rpm)}`;
        if (UI.boost) {
          UI.boost.textContent = `${state.boost >= 0 ? '+' : ''}${state.boost.toFixed(2)}b`;
          setClassIfChanged('boost', UI.boost, state.boost > 0.2 ? 'mono text-[9px] text-orange-400 font-bold' : 'mono text-[9px] text-sky-400 font-bold');
        }

        if (UI.driftBadge) {
          if (telemetry.isDrifting) {
            UI.driftBadge.classList.remove('hidden');
            if (UI.driftPoints) UI.driftPoints.textContent = `+${Math.round(state.currentCombo)}`;
            if (UI.driftMult) UI.driftMult.textContent = `x${state.comboMult.toFixed(1)}`;
            if (UI.driftAngle) UI.driftAngle.textContent = `Angle: ${Math.round(telemetry.driftAngleDeg)}°`;
          } else {
            UI.driftBadge.classList.add('hidden');
          }
        }
        if (telemetry.scoreDirty) {
          telemetry.scoreDirty = false;
          if (UI.scoreTotal) UI.scoreTotal.textContent = state.totalScore.toLocaleString();
          if (UI.scoreBest) UI.scoreBest.textContent = state.bestCombo.toLocaleString();
        }
        if (UI.wallHitMsg) {
          if (nowMs < wallHitUntilMs && wallHitLostPts > 0) {
            UI.wallHitMsg.textContent = `WALL HIT -${wallHitLostPts}`;
            UI.wallHitMsg.classList.remove('hidden');
          } else {
            UI.wallHitMsg.classList.add('hidden');
          }
        }

        if (UI.dragPanel) {
          if (activeWorld === 'docks' && state.x >= 392) {
            UI.dragPanel.classList.remove('hidden');
            const totalDistM = Math.max(0, state.dragLoopKm * 1000 + (state.x - 430));
            if (UI.dragDist) UI.dragDist.textContent = Math.min(1000, totalDistM / 1000).toFixed(3);
            if (state.dragTime0100 && UI.drag0100) UI.drag0100.textContent = `${state.dragTime0100.toFixed(2)}s`;
            if (state.dragTime400 && UI.drag400) UI.drag400.textContent = `${state.dragTime400.toFixed(2)}s (${Math.round(telemetry.drag400Kmh)}km/h)`;
            if (state.dragTime1000 && UI.drag1000) UI.drag1000.textContent = `${state.dragTime1000.toFixed(2)}s (${Math.round(telemetry.drag1000Kmh)}km/h)`;
          } else {
            UI.dragPanel.classList.add('hidden');
          }
        }

        setClassIfChanged('ebrk', indEbrk, telemetry.handBrake > 0
          ? 'px-1.5 py-0 rounded text-[8px] mono font-black bg-rose-600/85 text-white border border-rose-400'
          : 'px-1.5 py-0 rounded text-[8px] mono font-black bg-slate-900/60 text-slate-600 border border-white/10');
        const assistEnabled = assistPct > 0;
        const absEngaged = state.absActive && (state.absActive[0] || state.absActive[1] || state.absActive[2] || state.absActive[3]);
        const tcsEngaged = (state.tcsFactor !== undefined && state.tcsFactor < 0.96) || !!state.escActive;
        const csaEngaged = assistEnabled && Math.abs(telemetry.bodySlipDeg || 0) > 6;
        setClassIfChanged('absInd', UI.indAbs, !absEnabled
          ? 'px-1.5 py-0 rounded text-[9px] mono font-black text-slate-500 bg-slate-950/60 border border-white/10'
          : (absEngaged ? 'px-1.5 py-0 rounded text-[9px] mono font-black text-white bg-rose-600 border border-rose-400' : 'px-1.5 py-0 rounded text-[9px] mono font-black text-white bg-slate-950/60 border border-white/20'));
        setClassIfChanged('tcsInd', UI.indTcs, !tcsEnabled
          ? 'px-1.5 py-0 rounded text-[9px] mono font-black text-slate-500 bg-slate-950/60 border border-white/10'
          : (tcsEngaged ? 'px-1.5 py-0 rounded text-[9px] mono font-black text-white bg-rose-600 border border-rose-400' : 'px-1.5 py-0 rounded text-[9px] mono font-black text-white bg-slate-950/60 border border-white/20'));
        setClassIfChanged('csaInd', UI.indCsa, !assistEnabled
          ? 'px-1.5 py-0 rounded text-[9px] mono font-black text-slate-500 bg-slate-950/60 border border-white/10'
          : (csaEngaged ? 'px-1.5 py-0 rounded text-[9px] mono font-black text-white bg-rose-600 border border-rose-400' : 'px-1.5 py-0 rounded text-[9px] mono font-black text-white bg-slate-950/60 border border-white/20'));
        if (UI.telSlip) UI.telSlip.textContent = `${telemetry.avgSlipDeg.toFixed(1)}°`;
        if (UI.telG) UI.telG.textContent = `${(Math.abs(state.axLocal) / 9.81).toFixed(2)}G`;
        if (UI.telWt) UI.telWt.textContent = `${telemetry.frontPct}/${100 - telemetry.frontPct}`;
        if (document.body.classList.contains('hud-non-touch')) {
          if (UI.tmComp) UI.tmComp.textContent = compCode;
          if (UI.tmG) UI.tmG.textContent = `${(Math.abs(state.axLocal) / 9.81).toFixed(2)}G`;
          if (UI.tmSlip) UI.tmSlip.textContent = `SLIP ${telemetry.avgSlipDeg.toFixed(1)}°`;
          if (UI.tmWt) UI.tmWt.textContent = `${telemetry.frontPct}/${100 - telemetry.frontPct}`;
          const steerVisDeg = THREE.MathUtils.clamp(-(state.steerAngle || 0) * (180 / Math.PI) * 0.72, -28, 28);
          for (let i = 0; i < 4; i++) {
            const tcInt = Math.round(state.tireTemp[i] || 45);
            const pct = telemetry.gripPct[i] || 0;
            const fzKn = ((telemetry.Fz[i] || 0) / 1000).toFixed(1);
            if (UI.tmTemp[i]) {
              UI.tmTemp[i].textContent = `${tcInt}°`;
              UI.tmTemp[i].className = tcInt > 106 ? 'text-rose-400 font-bold' : tcInt >= 72 ? 'text-emerald-400 font-bold' : 'text-sky-300 font-bold';
            }
            if (UI.tmFz[i]) UI.tmFz[i].textContent = `${fzKn}kN`;
            if (UI.tmGrip[i]) {
              UI.tmGrip[i].style.width = `${pct}%`;
              UI.tmGrip[i].className = `h-full ${pct > 85 ? 'bg-rose-500' : pct > 55 ? 'bg-orange-400' : 'bg-emerald-400'}`;
            }
            if (UI.tmBlock[i]) {
              const bCol = tcInt > 106 || pct > 88 ? '#f43f5e' : (tcInt >= 72 || pct > 60 ? '#fbbf24' : '#34d399');
              UI.tmBlock[i].style.backgroundColor = bCol;
              UI.tmBlock[i].style.borderColor = pct > 80 ? '#ffffff' : 'rgba(255,255,255,0.45)';
              if (i < 2) UI.tmBlock[i].style.transform = `rotate(${steerVisDeg.toFixed(1)}deg)`;
            }
          }
        }
        if (UI.hudWrongWay) {
          let isWrong = false;
          if (!menuActive && !builderActive && (activeWorld === 'nring' || activeWorld === 'touge' || activeWorld === 'corkscrew' || activeWorld === 'circuit' || activeWorld === 'custom' || activeWorld === 'bayline' || activeWorld === 'shuto')) {
            const shutoSeg = (activeWorld === 'shuto' && shutoQueryHint && shutoQueryHint.seg) ? shutoQueryHint.seg : 'main';
            const shutoArrW = (activeWorld === 'shuto' && typeof shutoRoadObj !== 'undefined' && shutoRoadObj && shutoRoadObj.nodes[shutoSeg]) ? shutoRoadObj.nodes[shutoSeg] : shutoNodes;
            const nodes = activeWorld === 'nring' ? nringNodes : activeWorld === 'touge' ? tougeNodes : activeWorld === 'corkscrew' ? corkscrewNodes : activeWorld === 'bayline' ? baylineNodes : activeWorld === 'shuto' ? shutoArrW : activeWorld === 'custom' ? customNodes : circuitNodes;
            const curIdx = activeWorld === 'nring' ? nringClosestIdx : activeWorld === 'touge' ? tougeClosestIdx : activeWorld === 'corkscrew' ? corkscrewClosestIdx : activeWorld === 'bayline' ? baylineClosestIdx : activeWorld === 'shuto' ? ((shutoQueryHint && shutoQueryHint.i !== undefined) ? Math.max(0, Math.min(shutoArrW.length - 1, shutoQueryHint.i)) : shutoClosestIdx) : activeWorld === 'custom' ? customClosestIdx : circuitClosestIdx;
            const inFreePaApron = (activeWorld === 'shuto' && shutoSeg === 'pa' && curIdx >= 150 && curIdx <= 270);
            const nd = (!inFreePaApron && nodes) ? nodes[curIdx] : null;
            if (nd && nd.tx !== undefined && nd.tz !== undefined) {
              const faceDot = Math.sin(state.yaw) * nd.tx + Math.cos(state.yaw) * nd.tz;
              const moveDot = state.vx * nd.tx + state.vz * nd.tz;
              if (moveDot < -2.2 || (faceDot < -0.55 && moveDot < -0.6)) {
                telemetryState.wrongWayStreak = Math.min(20, wrongWayStreak + 1);
              } else if (moveDot > 0.5 || faceDot > 0.25) {
                telemetryState.wrongWayStreak = 0;
              } else {
                telemetryState.wrongWayStreak = Math.max(0, wrongWayStreak - 1);
              }
              isWrong = wrongWayStreak >= 4;
            }
          } else {
            telemetryState.wrongWayStreak = 0;
          }
          UI.hudWrongWay.classList.toggle('hidden', !isWrong);
        }
        const tSpdEl = UI.tunTelSpd;
        if (tSpdEl) {
          tSpdEl.textContent = `${Math.round(telemetry.kmh)} km/h`;
          const tG = document.getElementById('tun-tel-g');
          const tSl = document.getElementById('tun-tel-slip');
          const tWt = document.getElementById('tun-tel-wt');
          if (tG) tG.textContent = `${(Math.abs(state.axLocal) / 9.81).toFixed(2)} G`;
          if (tSl) tSl.textContent = `Slip ${telemetry.bodySlipDeg.toFixed(1)}°`;
          if (tWt) tWt.textContent = `F ${telemetry.frontPct}%`;
        }

        if ((activeWorld === 'touge' && tougeNodes.length > 0) || (activeWorld === 'corkscrew' && corkscrewNodes.length > 0)) {
          if (UI.tougeGutter) UI.tougeGutter.classList.toggle('hidden', !(state.wasInGutter && telemetry.speed > 6));
          if (UI.tougeSector) UI.tougeSector.textContent = telemetry.tougeSector;
          if (UI.tougeAlt) UI.tougeAlt.textContent = `${telemetry.tougeAlt}m`;
          if (UI.tougeGrade) UI.tougeGrade.textContent = `${(telemetry.tougeSlope * 100).toFixed(1)}%`;
          const tSec = (nowMs - state.nurbStartTime) / 1000;
          if (UI.tougeTime) UI.tougeTime.textContent = `${Math.floor(tSec / 60)}:${(tSec % 60).toFixed(2).padStart(5, '0')}`;
          if (activeWorld === 'corkscrew' && UI.tougeBest && telemetry.circuitBestText) {
            UI.tougeBest.textContent = telemetry.circuitBestText;
          }
          if (false && window.__tougeMinimapBase && UI.tougeMinimap) {
            const mmX = UI.tougeMinimap.getContext('2d');
            mmX.putImageData(window.__tougeMinimapBase, 0, 0);
            mmX.fillStyle = '#f97316';
            mmX.beginPath();
            mmX.arc((state.x + 500) * (140 / 1000), (state.z + 460) * (110 / 880), 3.4, 0, Math.PI * 2);
            mmX.fill();
          }
        } else if (activeWorld === 'custom' && customNodes.length > 0) {
          const tEl = UI.customTime;
          const bEl = UI.customBest;
          const lapSec = ((customClosed ? nowMs : state.customFinishAt ?? nowMs) - customStartTime) / 1000;
          if (tEl) tEl.textContent = `${Math.floor(lapSec / 60)}:${(lapSec % 60).toFixed(2).padStart(5, '0')}`;
          const N = customNodes.length;
          if (customClosestIdx >= N * 0.4 && customClosestIdx <= N * 0.6) state.customCp = 1;
          const crossed = customClosed ? (state.customCp === 1 && customLastIdx > N * 0.9 && customClosestIdx < N * 0.1) : (state.customFinishAt!=null && state.customCp===1);
          if (crossed && lapSec > (customClosed?5:0)) {
            if (!customBestSec || lapSec < customBestSec) {
              customState.customBestSec = lapSec;
              if (bEl) bEl.textContent = `BEST ${Math.floor(lapSec / 60)}:${(lapSec % 60).toFixed(2).padStart(5, '0')}`;
            }
            if(customClosed) customState.customStartTime = nowMs;
            state.customCp = 0;
          }
          customState.customLastIdx = customClosestIdx;
        } else if (activeWorld === 'nring' && nringNodes.length > 0) {
          if (UI.nringSector) UI.nringSector.textContent = telemetry.nringSector;
          if (UI.nringKm) UI.nringKm.textContent = `${telemetry.nringKm.toFixed(2)}km`;
          if (UI.nringAlt) UI.nringAlt.textContent = `${telemetry.nringAlt}m`;
          if (UI.nringGrade) UI.nringGrade.textContent = `${(telemetry.nringSlope * 100).toFixed(1)}%`;
          if (UI.nringBowl) UI.nringBowl.classList.toggle('hidden', !telemetry.nringInBowl);
          const lapSec = (nowMs - state.nurbStartTime) / 1000;
          if (UI.nringTime) UI.nringTime.textContent = `${Math.floor(lapSec / 60)}:${(lapSec % 60).toFixed(2).padStart(5, '0')}`;
          if (telemetry.nringBestText && UI.nringBest) { UI.nringBest.textContent = telemetry.nringBestText; telemetry.nringBestText = ''; }
          if (telemetry.nringLastText && UI.nringLast) { UI.nringLast.textContent = telemetry.nringLastText; telemetry.nringLastText = ''; }
          if (false && window.__nringMinimapBase && window.__nringMM && UI.nringMinimap && (!window.__lastMmMs || nowMs - window.__lastMmMs >= 50)) {
            window.__lastMmMs = nowMs;
            const mmX = UI.nringMinimap.getContext('2d');
            const mm = window.__nringMM;
            mmX.putImageData(window.__nringMinimapBase, 0, 0);
            for (let i = 0; i < nringAiCars.length; i++) {
              const ai = nringAiCars[i];
              if (!ai.active) continue;
              const j = ((Math.floor(ai.idxFloat) % nringNodes.length) + nringNodes.length) % nringNodes.length;
              const nd = nringNodes[j];
              mmX.fillStyle = '#38bdf8';
              mmX.beginPath();
              mmX.arc(nd.x * mm.sc + mm.ox, nd.z * mm.sc + mm.oz, 2.5, 0, Math.PI * 2);
              mmX.fill();
            }
            mmX.fillStyle = '#f97316';
            mmX.beginPath();
            mmX.arc(state.x * mm.sc + mm.ox, state.z * mm.sc + mm.oz, 3.4, 0, Math.PI * 2);
            mmX.fill();
          }
        } else if (activeWorld === 'circuit' && circuitNodes.length > 0) {
          if (UI.circuitSector) UI.circuitSector.textContent = telemetry.circuitSector;
          const lapSec = (nowMs - state.nurbStartTime) / 1000;
          if (UI.circuitLapTime) UI.circuitLapTime.textContent = `${Math.floor(lapSec / 60)}:${(lapSec % 60).toFixed(2).padStart(5, '0')}`;
          if (telemetry.circuitBestText && UI.circuitBestLap) {
            UI.circuitBestLap.textContent = telemetry.circuitBestText;
            telemetry.circuitBestText = '';
          }
          if (false && activeWorld === 'bayline' && UI.baylineMinimap) {
            if (!window.__baylineMinimapBase && typeof BAYLINE_DATA !== 'undefined') {
              const cv = UI.baylineMinimap, g = cv.getContext('2d');
              const W = cv.width, H = cv.height;
              g.clearRect(0, 0, W, H);
              const allPts = BAYLINE_DATA.pts.map(p => [p.x, p.z]);
              const rE = (BAYLINE_DATA.paExit || []).map(p => [p[0], p[1]]);
              const rM = (BAYLINE_DATA.paMerge || []).map(p => [p[0], p[1]]);
              const br5 = (BAYLINE_DATA.k5Branch || []).map(p => [p[0], p[1]]);
              const brE = (BAYLINE_DATA.eastExtend || []).map(p => [p[0], p[1]]);
              const br3 = (BAYLINE_DATA.k3Branch || []).map(p => [p[0], p[1]]);
              const comb = allPts.concat(rE, rM, br5, brE, br3);
              let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
              for (const [x, z] of comb) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (z < minZ) minZ = z; if (z > maxZ) maxZ = z; }
              const pad = 8, sc = Math.min((W - pad * 2) / Math.max(1, maxX - minX), (H - pad * 2) / Math.max(1, maxZ - minZ));
              const ox = pad + (W - pad * 2 - (maxX - minX) * sc) * 0.5, oy = pad + (H - pad * 2 - (maxZ - minZ) * sc) * 0.5;
              window.__baylineMM = { minX, minZ, sc, ox, oy };
              const drawPoly = (arr, col, lw, cl) => {
                g.strokeStyle = col; g.lineWidth = lw; g.beginPath();
                arr.forEach(([x, z], i) => { const px = ox + (x - minX) * sc, py = oy + (z - minZ) * sc; if (i === 0) g.moveTo(px, py); else g.lineTo(px, py); });
                if (cl) g.closePath();
                g.stroke();
              };
              drawPoly(br5, '#475569', 1.4, false);
              drawPoly(brE, '#475569', 1.4, false);
              drawPoly(br3, '#475569', 1.4, false);
              drawPoly(allPts, '#f97316', 2.4, true);
              drawPoly(rE, '#38bdf8', 1.7, false);
              drawPoly(rM, '#38bdf8', 1.7, false);
              const lot = BAYLINE_DATA.paLot;
              if (lot) {
                g.fillStyle = 'rgba(56,189,248,0.35)';
                g.fillRect(ox + (lot.xMin - minX) * sc, oy + (lot.zMin - minZ) * sc, (lot.xMax - lot.xMin) * sc, (lot.zMax - lot.zMin) * sc);
              }
              window.__baylineMinimapBase = g.getImageData(0, 0, W, H);
            }
            if (window.__baylineMinimapBase && window.__baylineMM) {
              const mmX = UI.baylineMinimap.getContext('2d');
              mmX.putImageData(window.__baylineMinimapBase, 0, 0);
              const mm = window.__baylineMM;
              const secEl = document.getElementById('bayline-sector');
              if (secEl) secEl.textContent = telemetry.circuitSector || 'BAYLINE';
              const bestEl = document.getElementById('bayline-best');
              if (bestEl && telemetry.circuitBestText) bestEl.textContent = telemetry.circuitBestText;
              // Draw nearby traffic dots
              const N = baylineNodes.length;
              if (N > 0) {
                mmX.fillStyle = '#38bdf8';
                for (let i = 0; i < baylineSameTrafficCars.length; i += 2) {
                  const nd = baylineNodes[Math.floor(baylineSameTrafficCars[i].nodeF) % N];
                  mmX.fillRect(mm.ox + (nd.x - mm.minX) * mm.sc - 0.8, mm.oy + (nd.z - mm.minZ) * mm.sc - 0.8, 1.6, 1.6);
                }
              }
              // Draw player arrow
              const px = mm.ox + (state.x - mm.minX) * mm.sc, py = mm.oy + (state.z - mm.minZ) * mm.sc;
              mmX.save();
              mmX.translate(px, py);
              mmX.rotate(-state.yaw + Math.PI);
              mmX.fillStyle = '#22c55e';
              mmX.beginPath(); mmX.moveTo(0, -4.5); mmX.lineTo(3.2, 3.5); mmX.lineTo(0, 1.8); mmX.lineTo(-3.2, 3.5); mmX.closePath(); mmX.fill();
              mmX.restore();
            }
          }
          if (activeWorld === 'bayline' || activeWorld === 'shuto') {
            if (UI.baylineSector) UI.baylineSector.textContent = telemetry.circuitSector || (activeWorld === 'shuto' ? '羽毛本線' : 'BAYLINE');
            if (UI.baylineBest) UI.baylineBest.textContent = telemetry.circuitBestText || 'BEST --:--.--';
            if (UI.baylineTime) {
              const tSec = Math.max(0, (nowMs - state.nurbStartTime) / 1000);
              UI.baylineTime.textContent = `${Math.floor(tSec / 60)}:${(tSec % 60).toFixed(2).padStart(5, '0')}`;
            }
          }
          if (false && activeWorld === 'shuto' && UI.baylineMinimap && typeof SHUTO_MAP !== 'undefined') {
            if (!window.__shutoMinimapBase && SHUTO_MAP.segments) {
              const cv = UI.baylineMinimap, g = cv.getContext('2d');
              const W = cv.width, H = cv.height;
              g.clearRect(0, 0, W, H);
              const mainSeg = SHUTO_MAP.segments.find(s => s.id === 'main');
              const paSeg = SHUTO_MAP.segments.find(s => s.id === 'pa');
              const wSeg = SHUTO_MAP.segments.find(s => s.id === 'wangan');
              let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
              [mainSeg, paSeg, wSeg].forEach(seg => {
                if (!seg) return;
                for (let i = 0; i < seg.n; i += 4) {
                  const x = seg.x[i], z = seg.z[i];
                  if (x < minX) minX = x; if (x > maxX) maxX = x;
                  if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
                }
              });
              const pad = 8, sc = Math.min((W - pad * 2) / Math.max(1, maxX - minX), (H - pad * 2) / Math.max(1, maxZ - minZ));
              const ox = pad + (W - pad * 2 - (maxX - minX) * sc) * 0.5, oy = pad + (H - pad * 2 - (maxZ - minZ) * sc) * 0.5;
              window.__shutoMM = { minX, minZ, sc, ox, oy };
              const drawSeg = (seg, col, lw) => {
                if (!seg) return;
                g.strokeStyle = col; g.lineWidth = lw; g.beginPath();
                for (let i = 0; i < seg.n; i += 3) {
                  const px = ox + (seg.x[i] - minX) * sc, py = oy + (seg.z[i] - minZ) * sc;
                  if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
                }
                if (seg.closed) g.closePath();
                g.stroke();
              };
              drawSeg(mainSeg, '#f97316', 2.4);
              drawSeg(wSeg, '#38bdf8', 2.0);
              drawSeg(paSeg, '#22c55e', 1.8);
              window.__shutoMinimapBase = g.getImageData(0, 0, W, H);
            }
            if (window.__shutoMinimapBase && window.__shutoMM) {
              const mmX = UI.baylineMinimap.getContext('2d');
              mmX.putImageData(window.__shutoMinimapBase, 0, 0);
              const mm = window.__shutoMM;
              const secEl = document.getElementById('bayline-sector');
              if (secEl) secEl.textContent = telemetry.circuitSector || '羽毛高速';
              const bestEl = document.getElementById('bayline-best');
              if (bestEl && telemetry.circuitBestText) bestEl.textContent = telemetry.circuitBestText;
              const N = shutoNodes.length;
              if (N > 0) {
                mmX.fillStyle = '#38bdf8';
                const wNdsMM = (typeof shutoRoadObj !== 'undefined' && shutoRoadObj && shutoRoadObj.nodes.wangan) || [];
                for (let i = 0; i < shutoTrafficCars.length; i += 2) {
                  const tc = shutoTrafficCars[i];
                  const nd = (tc.seg === 'wangan' && wNdsMM.length) ? wNdsMM[Math.min(wNdsMM.length - 1, Math.floor(tc.nodeF))] : shutoNodes[Math.floor(tc.nodeF) % N];
                  if (nd) mmX.fillRect(mm.ox + (nd.x - mm.minX) * mm.sc - 0.8, mm.oy + (nd.z - mm.minZ) * mm.sc - 0.8, 1.6, 1.6);
                }
              }
              const px = mm.ox + (state.x - mm.minX) * mm.sc, py = mm.oy + (state.z - mm.minZ) * mm.sc;
              mmX.save();
              mmX.translate(px, py);
              mmX.rotate(-state.yaw + Math.PI);
              mmX.fillStyle = '#22c55e';
              mmX.beginPath(); mmX.moveTo(0, -4.5); mmX.lineTo(3.2, 3.5); mmX.lineTo(0, 1.8); mmX.lineTo(-3.2, 3.5); mmX.closePath(); mmX.fill();
              mmX.restore();
            }
          }
          if (false && window.__circuitMinimapBase && UI.circuitMinimap) {
            const mmX = UI.circuitMinimap.getContext('2d');
            mmX.putImageData(window.__circuitMinimapBase, 0, 0);
            mmX.fillStyle = '#f97316';
            mmX.beginPath();
            mmX.arc((state.x + 280) * (140 / 560), (state.z + 200) * (110 / 400), 3.4, 0, Math.PI * 2);
            mmX.fill();
          }
        }
      }

      // v3.1 Spatial Acoustic Propagation Solver (343 m/s, Image Source Method, UTD Diffraction, Stereo Mic)
      const SPEED_OF_SOUND_AIR = 343.0;
      const EMITTER_LOCAL = [
        { x:  0.00, y: 0.30, z: -2.20, dx:  0.00, dy:  0.00, dz: -1.00, dirBias: 0.45 }, // 0: Exhaust
        { x:  0.22, y: 0.72, z:  1.45, dx:  0.00, dy:  0.25, dz:  0.97, dirBias: 0.40 }, // 1: Intake
        { x:  0.00, y: 0.62, z:  1.15, dx:  0.00, dy:  1.00, dz:  0.00, dirBias: 0.20 }, // 2: Engine Mech
        { x:  0.24, y: 0.60, z:  1.25, dx:  0.40, dy:  0.20, dz:  0.89, dirBias: 0.25 }, // 3: Turbo
        { x:  0.00, y: 0.32, z:  0.20, dx:  0.00, dy: -0.50, dz:  0.00, dirBias: 0.15 }  // 4: Gearbox
      ];
      const spatialPathState = {
        delL: new Float32Array(5), delR: new Float32Array(5),
        gainL: new Float32Array(5), gainR: new Float32Array(5),
        delGnd: new Float32Array(5), gainGnd: new Float32Array(5),
        delWall: new Float32Array(5), gainWall: new Float32Array(5),
        airAlpha: new Float32Array(5),
        warpReset: false
      };
      let spatialWarpPending = false;
      let prevCamPosAudio = { x: 0, y: 4, z: 4, tMs: 0 };
      let lastSpatialSolveMs = 0;

      function solveSpatialAcoustics(nowMs, sr) {
        const sinY = Math.sin(state.yaw), cosY = Math.cos(state.yaw);
        const camX = camera.position.x, camY = camera.position.y, camZ = camera.position.z;
        // Live camera forward & right vectors from actual camera.matrixWorld (never stale camLook!)
        camera.updateMatrixWorld();
        const me = camera.matrixWorld.elements;
        let fwdX = -me[8], fwdY = -me[9], fwdZ = -me[10];
        const fLen = Math.hypot(fwdX, fwdY, fwdZ) || 1;
        fwdX /= fLen; fwdY /= fLen; fwdZ /= fLen;
        let rgtX = -fwdZ, rgtZ = fwdX;
        const rLen = Math.hypot(rgtX, rgtZ) || 1;
        rgtX /= rLen; rgtZ /= rLen;

        // Stereo virtual camera mic pair (±0.11m spacing)
        const micHalf = 0.11;
        const micLX = camX - rgtX * micHalf, micLY = camY, micLZ = camZ - rgtZ * micHalf;
        const micRX = camX + rgtX * micHalf, micRY = camY, micRZ = camZ + rgtZ * micHalf;

        const refDist = 3.5, minDist = 1.2;
        const gndY = state.y;

        // Find nearest container/warehouse wall face in Docks for 1st-order Image Source Reflection & Occlusion
        let nearWall = null;
        if (activeWorld === 'docks' && colliderGrid) {
          const midX = (state.x + camX) * 0.5, midZ = (state.z + camZ) * 0.5;
          const bkt = colliderGrid.get(`${Math.floor(midX / COLLIDER_CELL)},${Math.floor(midZ / COLLIDER_CELL)}`);
          if (bkt && bkt.length > 0) {
            let bestD2 = 1600; // max 40m
            for (let bi = 0; bi < bkt.length; bi++) {
              const bx = colliders[bkt[bi]];
              const cx = (bx.minX + bx.maxX) * 0.5, cz = (bx.minZ + bx.maxZ) * 0.5;
              const d2 = (cx - midX) * (cx - midX) + (cz - midZ) * (cz - midZ);
              if (d2 < bestD2) { bestD2 = d2; nearWall = bx; }
            }
          }
        }

        for (let e = 0; e < 5; e++) {
          const em = EMITTER_LOCAL[e];
          const ex = state.x + em.x * cosY + em.z * sinY;
          const ey = state.y + em.y;
          const ez = state.z - em.x * sinY + em.z * cosY;
          const edx = em.dx * cosY + em.dz * sinY;
          const edy = em.dy;
          const edz = -em.dx * sinY + em.dz * cosY;

          // Direct path to Left & Right mic capsules
          const vLx = micLX - ex, vLy = micLY - ey, vLz = micLZ - ez;
          const dL = Math.hypot(vLx, vLy, vLz) || 0.1;
          const vRx = micRX - ex, vRy = micRY - ey, vRz = micRZ - ez;
          const dR = Math.hypot(vRx, vRy, vRz) || 0.1;
          const dMid = 0.5 * (dL + dR);

          spatialPathState.delL[e] = (dL / SPEED_OF_SOUND_AIR) * sr;
          spatialPathState.delR[e] = (dR / SPEED_OF_SOUND_AIR) * sr;

          const pGainL = refDist / Math.max(dL, minDist);
          const pGainR = refDist / Math.max(dR, minDist);

          // Emitter radiation directivity + Virtual Mic Cardioid (0.55 + 0.45 * cos(theta))
          const emitDotL = (edx * vLx + edy * vLy + edz * vLz) / dL;
          const emitDirL = (1 - em.dirBias) + em.dirBias * Math.max(-0.3, emitDotL);
          const micDotL = (-vLx * fwdX - vLy * fwdY - vLz * fwdZ) / dL;
          const cardL = 0.55 + 0.45 * micDotL;

          const emitDotR = (edx * vRx + edy * vRy + edz * vRz) / dR;
          const emitDirR = (1 - em.dirBias) + em.dirBias * Math.max(-0.3, emitDotR);
          const micDotR = (-vRx * fwdX - vRy * fwdY - vRz * fwdZ) / dR;
          const cardR = 0.55 + 0.45 * micDotR;

          // Car-body / hood occlusion + Obstacle UTD-lite edge diffraction
          let occGain = 1.0;
          let airAlpha = Math.exp(-dMid * 0.0045);
          if (e === 1 || e === 2 || e === 3) {
            // Front engine bay / intake occluded when mic is behind car
            const behindFactor = Math.max(0, -(sinY * (camX - state.x) + cosY * (camZ - state.z)) / Math.max(1, dMid));
            occGain *= (1.0 - behindFactor * 0.35);
            airAlpha *= (1.0 - behindFactor * 0.25);
          }
          if (nearWall && nearWall.minX !== undefined) {
            const tMid = 0.5;
            const px = ex + (camX - ex) * tMid, pz = ez + (camZ - ez) * tMid, py = ey + (camY - ey) * tMid;
            const wMaxY = nearWall.maxY || 8.0;
            if (px >= nearWall.minX && px <= nearWall.maxX && pz >= nearWall.minZ && pz <= nearWall.maxZ && py < wMaxY) {
              // Occluded by container/warehouse -> UTD-inspired edge diffraction over top edge
              const edgeClear = Math.max(0.2, wMaxY - py);
              occGain *= 0.32 / (1.0 + edgeClear * 0.25);
              airAlpha *= 0.45;
            }
          }

          spatialPathState.gainL[e] = pGainL * emitDirL * cardL * occGain;
          spatialPathState.gainR[e] = pGainR * emitDirR * cardR * occGain;
          spatialPathState.airAlpha[e] = Math.max(0.08, Math.min(0.98, airAlpha));

          // 1st-order Ground Reflection (Image Source y_img = 2*gndY - ey)
          const eyImg = 2 * gndY - ey;
          const dGnd = Math.hypot(camX - ex, camY - eyImg, camZ - ez);
          spatialPathState.delGnd[e] = (dGnd / SPEED_OF_SOUND_AIR) * sr;
          spatialPathState.gainGnd[e] = (refDist / Math.max(dGnd, minDist)) * 0.36 * occGain;

          // 1st-order Container Wall Reflection (Image Source across nearest finite face)
          let walGain = 0, walDel = spatialPathState.delGnd[e];
          if (nearWall && nearWall.minX !== undefined) {
            const wxC = (nearWall.minX + nearWall.maxX) * 0.5, wzC = (nearWall.minZ + nearWall.maxZ) * 0.5;
            const dxW = ex - wxC, dzW = ez - wzC;
            const wallX = dxW >= 0 ? nearWall.maxX : nearWall.minX;
            const wallZ = dzW >= 0 ? nearWall.maxZ : nearWall.minZ;
            if (Math.abs(ex - wallX) < Math.abs(ez - wallZ)) {
              const exImg = 2 * wallX - ex;
              const tHit = (wallX - exImg) / ((camX - exImg) || 1e-4);
              const zHit = ez + (camZ - ez) * tHit;
              const yHit = ey + (camY - ey) * tHit;
              if (tHit > 0 && tHit < 1 && zHit >= nearWall.minZ && zHit <= nearWall.maxZ && yHit >= 0 && yHit <= (nearWall.maxY || 8)) {
                const dW = Math.hypot(camX - exImg, camY - ey, camZ - ez);
                walDel = (dW / SPEED_OF_SOUND_AIR) * sr;
                walGain = (refDist / Math.max(dW, minDist)) * 0.28;
              }
            } else {
              const ezImg = 2 * wallZ - ez;
              const tHit = (wallZ - ezImg) / ((camZ - ezImg) || 1e-4);
              const xHit = ex + (camX - ex) * tHit;
              const yHit = ey + (camY - ey) * tHit;
              if (tHit > 0 && tHit < 1 && xHit >= nearWall.minX && xHit <= nearWall.maxX && yHit >= 0 && yHit <= (nearWall.maxY || 8)) {
                const dW = Math.hypot(camX - ex, camY - ey, camZ - ezImg);
                walDel = (dW / SPEED_OF_SOUND_AIR) * sr;
                walGain = (refDist / Math.max(dW, minDist)) * 0.28;
              }
            }
          }
          if (walGain === 0 && activeWorld === 'shuto' && typeof shutoQueryHint !== 'undefined' && shutoQueryHint && shutoQueryHint.nx !== undefined && shutoQueryHint.half) {
            const qH = shutoQueryHint;
            const wallSide = qH.lat >= 0 ? 1 : -1;
            const dToWall = Math.max(0.6, qH.half - Math.abs(qH.lat));
            if (dToWall < 7.5 || qH.inTunnel) {
              const wNx = qH.nx * wallSide, wNz = qH.nz * wallSide;
              const imgShift = 2 * dToWall;
              const exImg = ex + wNx * imgShift;
              const ezImg = ez + wNz * imgShift;
              const dW = Math.hypot(camX - exImg, camY - ey, camZ - ezImg);
              walDel = (dW / SPEED_OF_SOUND_AIR) * sr;
              const prox = THREE.MathUtils.clamp(1.0 - dToWall / 7.5, 0.15, 1.0);
              walGain = (refDist / Math.max(dW, minDist)) * (qH.inTunnel ? 0.34 : 0.24) * prox;
            }
          }
          spatialPathState.delWall[e] = walDel;
          spatialPathState.gainWall[e] = walGain;
        }
        spatialPathState.warpReset = spatialWarpPending;
        spatialWarpPending = false;
      }

      let lastAfterfireSimTime = -10;
      function updateAudio() {
        const carId = selectCarEl ? selectCarEl.value : 'r33';
        const profile = CAR_ACOUSTIC_PROFILES[carId] || CAR_ACOUSTIC_PROFILES.r33;
        updateSpatialIR(activeWorld || 'docks');
        if (audioCtx && !isMuted) {
          syncAudioListenerFromCamera(camera);
          const tNow = audioCtx.currentTime;
          const inTun = activeWorld === 'shuto' && typeof shutoQueryHint !== 'undefined' && shutoQueryHint && !!shutoQueryHint.inTunnel;
          let wallProx = 0;
          if (activeWorld === 'shuto' && typeof shutoQueryHint !== 'undefined' && shutoQueryHint && shutoQueryHint.half) {
            const dWall = Math.max(0, shutoQueryHint.half - Math.abs(shutoQueryHint.lat || 0));
            wallProx = THREE.MathUtils.clamp(1.0 - dWall / 3.8, 0, 1);
          }
          if (tunnelWetGain) {
            const tgtTunWet = inTun ? 0.34 : (wallProx * 0.085);
            tunnelWetGain.gain.setTargetAtTime(tgtTunWet, tNow, 0.11);
          }
          if (spatialWetGain) {
            const baseWet = activeWorld === 'docks' ? 0.10 : 0.04;
            const tgtOpenWet = inTun ? 0.03 : (baseWet + wallProx * 0.07);
            spatialWetGain.gain.setTargetAtTime(tgtOpenWet, tNow, 0.11);
          }
          if (cabinFilter) {
            const tgtCabHz = (typeof cameraMode !== 'undefined' && cameraMode === 'bumper') ? 3400 : (typeof cameraMode !== 'undefined' && cameraMode === 'hood') ? 9500 : 18500;
            cabinFilter.frequency.setTargetAtTime(tgtCabHz, tNow, 0.06);
          }
        }

        const nowMs = performance.now();
        const sr = audioCtx ? audioCtx.sampleRate : 48000;
        let camWindSpeed = 0;
        if (nowMs - prevCamPosAudio.tMs > 10) {
          const dtC = Math.max(0.01, (nowMs - prevCamPosAudio.tMs) / 1000);
          const camJump = Math.hypot(camera.position.x - prevCamPosAudio.x, camera.position.y - prevCamPosAudio.y, camera.position.z - prevCamPosAudio.z);
          camWindSpeed = (spatialWarpPending || camJump > 4.0) ? 0 : Math.min(95, camJump / dtC);
          prevCamPosAudio.x = camera.position.x; prevCamPosAudio.y = camera.position.y; prevCamPosAudio.z = camera.position.z;
          prevCamPosAudio.tMs = nowMs;
        }
        if (nowMs - lastSpatialSolveMs >= 32 || spatialWarpPending) {
          lastSpatialSolveMs = nowMs;
          solveSpatialAcoustics(nowMs, sr);
        }

        const spdMs = Math.hypot(state.vx || 0, state.vz || 0);
        const cScaleA = state.contactScale !== undefined ? state.contactScale : 1.0;
        const tCompA = (selectTireEl && selectTireEl.value) || liveSettings.tireCompound || 'street';
        const tirePitch = tCompA === 'semislick' ? 0.85 : (tCompA === 'street' ? 0.55 : 0.25);
        let tireL = 0, tireR = 0, wetAcc = 0, iceAcc = 0, kerbAcc = 0, kerbPanAcc = 0, grassAcc = 0;
        const wSqGains = [0, 0, 0, 0], wScGains = [0, 0, 0, 0], wRates = [1, 1, 1, 1];
        const compPitchMul = tCompA === 'semislick' ? 1.12 : (tCompA === 'street' ? 1.0 : 0.90);
        const baseDetune = [0.94, 1.03, 0.91, 1.07];
        const audioSilenced = isMuted || pauseActive || spectateMode || (menuActive && !carStudioOpen);
        if (!audioSilenced && cScaleA > 0.15 && spdMs > 1.8) {
          const aDegArr = telemetry.alphaDeg || [0,0,0,0];
          const kArr = telemetry.kappa || [0,0,0,0];
          const fzArr = telemetry.Fz || [3000,3000,3000,3000];
          const muArr = state.wheelSurfaceMu || [1,1,1,1];
          const kMask = state.wheelOnKerb || [false,false,false,false];
          const gMask = state.wheelOnGrass || [false,false,false,false];
          for (let wi = 0; wi < 4; wi++) {
            const muW = muArr[wi] !== undefined ? muArr[wi] : 1.0;
            const loadW = THREE.MathUtils.clamp((fzArr[wi] || 0) / 4200, 0.15, 1.35);
            const slipLat = Math.max(0, Math.abs(aDegArr[wi] || 0) - 4.2) / 16.0;
            const slipLon = Math.max(0, Math.abs(kArr[wi] || 0) - 0.11) / 0.50;
            const rawSlip = Math.min(1.0, Math.hypot(slipLat, slipLon) * cScaleA);
            const dryAsphalt = (muW > 0.68 && !gMask[wi]) ? 1.0 : (muW > 0.45 && !gMask[wi] ? 0.35 : 0.0);
            if (rawSlip > 0.04 && dryAsphalt > 0) {
              wScGains[wi] = Math.min(0.024, rawSlip * 0.028 * loadW * dryAsphalt);
            }
            if (rawSlip > 0.13 && dryAsphalt > 0) {
              const sqEnv = Math.min(1.0, (rawSlip - 0.13) / 0.55);
              wSqGains[wi] = sqEnv * 0.062 * Math.min(1.2, 0.55 + 0.65 * loadW) * dryAsphalt;
            }
            const wetPitch = (muW < 0.70) ? 1.12 : 1.0;
            wRates[wi] = THREE.MathUtils.clamp(
              baseDetune[wi] * compPitchMul * wetPitch * (0.94 + 0.16 * rawSlip + 0.05 * Math.min(1, spdMs / 45) - 0.03 * (loadW - 0.7)),
              0.72, 1.45
            );
            if (muW <= 0.40) iceAcc += Math.min(1, spdMs / 18) * 0.28 * (0.4 + Math.hypot(slipLat, slipLon));
            else if (muW < 0.70) wetAcc += Math.min(1, spdMs / 25) * 0.25;
            if (kMask[wi]) { kerbAcc += 0.35; kerbPanAcc += (wi === 0 || wi === 2) ? -0.35 : 0.35; }
            if (gMask[wi] && muW >= 0.65) grassAcc += Math.min(1, spdMs / 20) * 0.26;
          }
        }
        const scrapingNow = ((wallHitUntilMs - nowMs) > 60 && spdMs > 2.5) ? THREE.MathUtils.clamp(spdMs / 32, 0.12, 0.85) : 0;
        const brakeSqNow = (cScaleA > 0.4 && spdMs > 8 && (state.brakePedalPos || 0) > 0.65) ? THREE.MathUtils.clamp(((state.brakePedalPos || 0) - 0.65) / 0.35, 0, 1) * 0.6 : 0;

        const audioPayload = {
          rpm: state.rpm,
          throttle: telemetry.effThrottle,
          mapKpa: telemetry.manifoldPressureKpa,
          boost: state.boost,
          turboRpm: telemetry.turboRpm,
          engineLoad: telemetry.engineLoad,
          transRpm: telemetry.transRpm,
          transmittedTorque: telemetry.transmittedTorque,
          exhaustTempC: telemetry.exhaustTempC,
          bovVentFlow: telemetry.bovVentFlow,
          fuelCut: telemetry.fuelCut,
          gear: state.gear,
          isMuted: isMuted || pauseActive || spectateMode || (menuActive && !carStudioOpen),
          camWindSpeed,
          srcGains: {
            exh: audioDebugState.exh,
            int: audioDebugState.int * audioDebugState.intakeRelGain,
            mech: audioDebugState.mech,
            gear: audioDebugState.gear,
            turbo: audioDebugState.turbo
          },
          fx: {
            tireL: 0,
            tireR: 0,
            tirePitch,
            wet: Math.min(1.0, wetAcc),
            ice: Math.min(1.0, iceAcc),
            kerb: Math.min(1.0, kerbAcc),
            kerbPan: THREE.MathUtils.clamp(kerbPanAcc, -1, 1),
            kerbHz: THREE.MathUtils.clamp(spdMs / 0.42, 8, 95),
            grass: Math.min(1.0, grassAcc),
            scrape: scrapingNow,
            scrapePan: 0,
            brakeSq: brakeSqNow
          },
          spatial: spatialPathState,
          profile
        };

        if (window.__engineWorkletNode) {
          window.__engineWorkletNode.port.postMessage(audioPayload);
          spatialPathState.warpReset = false;
        } else if (window.__fallbackKernel) {
          window.__fallbackKernel.applyState(audioPayload);
          spatialPathState.warpReset = false;
        } else if (window.__fallbackOsc && audioCtx) {
          const { osc, g } = window.__fallbackOsc;
          const f = (state.rpm / 60) * (profile.cylinders * 0.5);
          osc.frequency.setTargetAtTime(Math.max(20, f), audioCtx.currentTime, 0.03);
          g.gain.setTargetAtTime(isMuted ? 0 : (0.08 + telemetry.effThrottle * 0.12), audioCtx.currentTime, 0.03);
        }

        if (telemetry.handBrakeRaw && !prevHandbrakeAudio) playHandbrakeClick();
        engineState.prevHandbrakeAudio = !!telemetry.handBrakeRaw;
        // Landing & big-bump suspension thump + ABS hydraulic solenoid pulses
        if (typeof window.__prevContactAudio === 'undefined') window.__prevContactAudio = 1.0;
        if (window.__prevContactAudio < 0.25 && cScaleA > 0.62 && Math.abs(state.vy || 0) > 1.8) {
          playSuspThump(THREE.MathUtils.clamp(Math.abs(state.vy || 0) / 9.5, 0.22, 1.0));
        }
        window.__prevContactAudio = cScaleA;
        if (state.absActive && (state.absActive[0] || state.absActive[1] || state.absActive[2] || state.absActive[3]) && spdMs > 2.5) {
          playAbsPulse();
        }

        if (audioCtx && !isMuted) {
          if (telemetry.throttle < 0.04 && state.rpm > 6200 && telemetry.exhaustEnergy > 0.28 && (state.simTime - lastAfterfireSimTime) > 3.2) {
            lastAfterfireSimTime = state.simTime;
            playBovOrPop(true);
          }
        }
      }

      // ============================================================
      // 8. CAMERA & OBSTACLE-AVOIDING DRONE CAM + RENDER LOOP
      // ============================================================

export { updateHUD, SPEED_OF_SOUND_AIR, spatialPathState, spatialWarpPending, prevCamPosAudio, solveSpatialAcoustics, updateAudio };
