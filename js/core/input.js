import "../audio/engine.js";
import { UmouSettings } from "../config.js";
import { liveSetup, computeTheoreticalGearMaxSpeeds, CAR_PARAMS } from "../physics/tire.js";
import { powerMode, canvas, renderer, scene, timeOfDay, sunOffsetVec, sunDirNorm, atmosUniforms, skyUniforms, rebuildEnvMap, patchSceneMaterialsForAtmos, freezeStaticGroup, docksWorldGroup, circuitWorldGroup, tougeWorldGroup, showcaseWorldGroup, activeWorld, postFxReady, rendererState } from "../graphics/renderer.js";
import { hemiLight, sunLight } from "../tracks/yard.js";
import { nringRacingLineEnabled, nringState } from "../tracks/nring.js";
import { headLightRig } from "../vehicles/factory.js";
import { audioCtx, isMuted, initAudio, playBovOrPop, playShiftClunk } from "../audio/engine.js";
import { shutoPoliceWatchMode, syncShutoPoliceUi, policeState } from "../ai/police.js";
import { openPauseMenu, closePauseMenu, wheelDragActive, wheelManualDeg, raceTestState } from "../tracks/raceTest.js";
import { state } from "./state.js";
import { baylineWorldGroup } from "../tracks/bayline.js";
import { shutoWorldGroup, shutoRoadObj } from "../tracks/shuto.js";
import { customStartTime, builderActive, builderCam, resetCar, setupCacheVersion, customState } from "../tracks/custom.js";
import { telemetry } from "../graphics/vehicle.js";
import { spectateMode, cycleSpectateTarget, raceState } from "../modes/race.js";
import { spatialWarpPending, hudState } from "../ui/hud.js";
import { menuActive, cycleShutoPoliceWatchCam, preDriveStage, triggerPreDriveCarSwitch, menuState } from "../ui/menu.js";
import { padPendingImpact, telemetryState } from "./telemetry.js";

export const inputState = {
  get tcsEnabled() { return tcsEnabled; }, set tcsEnabled(value) { tcsEnabled = value; },
  get sliderThrottle() { return sliderThrottle; }, set sliderThrottle(value) { sliderThrottle = value; },
  get touchGasAnalog() { return touchGasAnalog; }, set touchGasAnalog(value) { touchGasAnalog = value; },
  get manualTrans() { return manualTrans; }, set manualTrans(value) { manualTrans = value; },
  get mobileManualOverride() { return mobileManualOverride; }, set mobileManualOverride(value) { mobileManualOverride = value; },
  get mobileUiEnabled() { return mobileUiEnabled; }, set mobileUiEnabled(value) { mobileUiEnabled = value; },
  get pauseActive() { return pauseActive; }, set pauseActive(value) { pauseActive = value; },
  get pauseStartedAt() { return pauseStartedAt; }, set pauseStartedAt(value) { pauseStartedAt = value; },
  get builderStartedAt() { return builderStartedAt; }, set builderStartedAt(value) { builderStartedAt = value; },
  get shutoAutoMode() { return shutoAutoMode; }, set shutoAutoMode(value) { shutoAutoMode = value; },
  get shutoAutoPolState() { return shutoAutoPolState; }, set shutoAutoPolState(value) { shutoAutoPolState = value; },
  get shutoAutoTargetLat() { return shutoAutoTargetLat; }, set shutoAutoTargetLat(value) { shutoAutoTargetLat = value; },
  get shutoAutoWasActive() { return shutoAutoWasActive; }, set shutoAutoWasActive(value) { shutoAutoWasActive = value; },
  get shutoAutoThrSmooth() { return shutoAutoThrSmooth; }, set shutoAutoThrSmooth(value) { shutoAutoThrSmooth = value; },
  get shutoAutoSpdSmooth() { return shutoAutoSpdSmooth; }, set shutoAutoSpdSmooth(value) { shutoAutoSpdSmooth = value; },
  get shutoAutoPrevLat() { return shutoAutoPrevLat; }, set shutoAutoPrevLat(value) { shutoAutoPrevLat = value; },
  get shutoAutoGoalLane() { return shutoAutoGoalLane; }, set shutoAutoGoalLane(value) { shutoAutoGoalLane = value; },
  get shutoAutoLaneStartLat() { return shutoAutoLaneStartLat; }, set shutoAutoLaneStartLat(value) { shutoAutoLaneStartLat = value; },
  get shutoAutoLaneProg() { return shutoAutoLaneProg; }, set shutoAutoLaneProg(value) { shutoAutoLaneProg = value; },
  get shutoAutoLastDir() { return shutoAutoLastDir; }, set shutoAutoLastDir(value) { shutoAutoLastDir = value; },
  get shutoAutoLastSwitchMs() { return shutoAutoLastSwitchMs; }, set shutoAutoLastSwitchMs(value) { shutoAutoLastSwitchMs = value; },
  get shutoAutoLaneCooldown() { return shutoAutoLaneCooldown; }, set shutoAutoLaneCooldown(value) { shutoAutoLaneCooldown = value; },
  get shutoAutoPlanState() { return shutoAutoPlanState; }, set shutoAutoPlanState(value) { shutoAutoPlanState = value; },
};

const keys = { up: false, down: false, left: false, right: false, space: false, clutch: false };
      let cameraMode = 'chase'; // 'chase' | 'hood' | 'bumper' | 'drone' | 'orbit'
      let userCamFovBase = Number(UmouSettings.get('fov', 68));
      if (!Number.isFinite(userCamFovBase) || userCamFovBase < 50 || userCamFovBase > 95) userCamFovBase = 68;
      (function wireCamFovSlider() {
        const rng = document.getElementById('range-cam-fov');
        const val = document.getElementById('val-cam-fov');
        if (rng && val) {
          rng.value = String(userCamFovBase);
          val.textContent = userCamFovBase + '°';
          rng.addEventListener('input', () => {
            userCamFovBase = Number(rng.value) || 68;
            val.textContent = userCamFovBase + '°';
            UmouSettings.set('fov', userCamFovBase);
          });
        }
      })();
      (() => {
        const rngAi = document.getElementById('range-ai-pace');
        const valAi = document.getElementById('val-ai-pace');
        const hudAiBtn = document.getElementById('btn-hud-ai-pace');
        const savedPct = Number(UmouSettings.get('aiPace', 100));
        const applyAiPace = (pct) => {
          const p = Math.max(70, Math.min(140, Math.round(Number(pct) || 100)));
          window.__aiPaceScale = p / 100;
          if (rngAi) rngAi.value = String(p);
          if (valAi) valAi.textContent = `${p}%`;
          if (hudAiBtn) hudAiBtn.textContent = `AI ${p}%`;
          UmouSettings.set('aiPace', p);
        };
        applyAiPace(savedPct);
        if (rngAi) rngAi.addEventListener('input', () => applyAiPace(rngAi.value));
        if (hudAiBtn) {
          const presets = [80, 90, 100, 115, 130, 140, 70];
          hudAiBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const cur = Math.round((window.__aiPaceScale || 1) * 100);
            const next = presets.find(v => v > cur) || presets[0];
            applyAiPace(next);
          });
        }
        const rlBtn = document.getElementById('btn-toggle-racing-line');
        const syncRlBtn = () => {
          if (!rlBtn) return;
          rlBtn.textContent = `レコードライン: ${nringRacingLineEnabled ? 'ON' : 'OFF'}`;
          rlBtn.className = nringRacingLineEnabled
            ? 'hud-btn py-2 text-xs font-bold mono border-emerald-400/50 text-emerald-300 mt-1'
            : 'hud-btn py-2 text-xs font-bold mono border-white/15 text-slate-400 mt-1';
        };
        syncRlBtn();
        if (rlBtn) {
          rlBtn.addEventListener('click', () => {
            nringState.nringRacingLineEnabled = !nringRacingLineEnabled;
            UmouSettings.set('racingLine', !!nringRacingLineEnabled);
            syncRlBtn();
          });
        }
        window.__fxSpeedBlurEnabled = UmouSettings.get('fxSpeedBlur', true) !== false;
        window.__fxVignetteEnabled = UmouSettings.get('fxVignette', true) !== false;
        window.__fxGrainEnabled = UmouSettings.get('fxGrain', true) !== false;
        const wireFxBtn = (id, label, prop, settingKey) => {
          const el = document.getElementById(id);
          if (!el) return;
          const sync = () => {
            const on = !!window[prop];
            el.textContent = `${label}: ${on ? 'ON' : 'OFF'}`;
            el.className = on
              ? 'hud-btn py-1.5 text-[11px] font-bold mono border-emerald-400/50 text-emerald-300'
              : 'hud-btn py-1.5 text-[11px] font-bold mono border-white/15 text-slate-400';
          };
          sync();
          el.addEventListener('click', () => {
            window[prop] = !window[prop];
            UmouSettings.set(settingKey, !!window[prop]);
            sync();
          });
        };
        wireFxBtn('btn-toggle-fx-blur', 'ブラー', '__fxSpeedBlurEnabled', 'fxSpeedBlur');
        wireFxBtn('btn-toggle-fx-vignette', 'ビネット', '__fxVignetteEnabled', 'fxVignette');
        wireFxBtn('btn-toggle-fx-grain', 'グレイン', '__fxGrainEnabled', 'fxGrain');
      })();
            const freeCam = {
        yaw: 0.45,
        pitch: 0.28,
        dist: 5.2,
        dragging: false,
        ptrId: null,
        lastX: 0,
        lastY: 0,
        pinchDist: 0
      };
      const bumperCamOffset = { yaw: 0, pitch: 0 };

      function setCameraMode(mode) {
        if (cameraMode !== mode) hudState.spatialWarpPending = true;
        cameraMode = mode;
        const btn = document.getElementById('btn-cam');
        const topLabel = document.getElementById('btn-top-cam-label');
        const vig = document.getElementById('bumper-vignette');
        bumperCamOffset.yaw = 0;
        bumperCamOffset.pitch = 0;
        if (cameraMode === 'hood') {
          if (btn) btn.textContent = 'CAM: HOOD (C)';
          if (topLabel) topLabel.textContent = 'HOOD';
          vig.classList.add('hidden');
        } else if (cameraMode === 'bumper') {
          if (btn) btn.textContent = 'CAM: BUMPER (C)';
          if (topLabel) topLabel.textContent = 'BUMPER';
          vig.classList.remove('hidden');
        } else if (cameraMode === 'drone') {
          if (btn) btn.textContent = 'CAM: DRONE (C)';
          if (topLabel) topLabel.textContent = 'DRONE';
          vig.classList.add('hidden');
        } else if (cameraMode === 'orbit') {
          if (btn) btn.textContent = 'CAM: ORBIT (C)';
          if (topLabel) topLabel.textContent = 'ORBIT';
          vig.classList.add('hidden');
        } else {
          if (btn) btn.textContent = 'CAM: CHASE (C)';
          if (topLabel) topLabel.textContent = 'CHASE';
          vig.classList.add('hidden');
        }
      }
      function toggleCamera() {
        const next = cameraMode === 'chase' ? 'hood' : cameraMode === 'hood' ? 'bumper' : cameraMode === 'bumper' ? 'drone' : cameraMode === 'drone' ? 'orbit' : 'chase';
        setCameraMode(next);
      }
      document.getElementById('btn-cam')?.addEventListener('click', toggleCamera);
      document.getElementById('btn-top-cam')?.addEventListener('click', toggleCamera);

      // Orbit Camera Drag / Pinch / Wheel ONLY active when explicitly switched to 'orbit' or in Course Builder
      const activeCamPointers = new Map();
      canvas.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        const inBuilder = (typeof builderActive !== 'undefined' && builderActive);
        if (!inBuilder && cameraMode !== 'orbit') return;
        activeCamPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (activeCamPointers.size === 1) {
          freeCam.dragging = true;
          freeCam.ptrId = e.pointerId;
          freeCam.lastX = e.clientX;
          freeCam.lastY = e.clientY;
        } else if (activeCamPointers.size === 2) {
          const pts = Array.from(activeCamPointers.values());
          freeCam.pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        }
      });
      window.addEventListener('pointermove', (e) => {
        if (!activeCamPointers.has(e.pointerId)) return;
        const inBuilder = (typeof builderActive !== 'undefined' && builderActive);
        if (!inBuilder && cameraMode !== 'orbit') { activeCamPointers.clear(); freeCam.dragging = false; return; }
        activeCamPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (activeCamPointers.size === 2) {
          const pts = Array.from(activeCamPointers.values());
          const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          if (freeCam.pinchDist > 5) {
            freeCam.dist = THREE.MathUtils.clamp(freeCam.dist * (freeCam.pinchDist / Math.max(d, 10)), 2.4, 18.0);
          }
          freeCam.pinchDist = d;
        } else if (freeCam.dragging && e.pointerId === freeCam.ptrId) {
          const dx = e.clientX - freeCam.lastX;
          const dy = e.clientY - freeCam.lastY;
          freeCam.lastX = e.clientX;
          freeCam.lastY = e.clientY;
          if (inBuilder) {
            builderCam.yaw -= dx * 0.007;
            builderCam.pitch = THREE.MathUtils.clamp(builderCam.pitch + dy * 0.006, 0.06, 1.42);
          } else {
            freeCam.yaw -= dx * 0.0075;
            freeCam.pitch = THREE.MathUtils.clamp(freeCam.pitch + dy * 0.0065, 0.05, 1.38);
          }
        }
      });
      function endCamPointer(e) {
        activeCamPointers.delete(e.pointerId);
        if (e.pointerId === freeCam.ptrId) {
          freeCam.dragging = false;
          freeCam.ptrId = null;
        }
        if (activeCamPointers.size < 2) freeCam.pinchDist = 0;
      }
      window.addEventListener('pointerup', endCamPointer);
      window.addEventListener('pointercancel', endCamPointer);
      canvas.addEventListener('wheel', (e) => {
        const inBuilder = (typeof builderActive !== 'undefined' && builderActive);
        if (!inBuilder && cameraMode !== 'orbit') return;
        e.preventDefault();
        if (inBuilder) {
          builderCam.dist = THREE.MathUtils.clamp(builderCam.dist + e.deltaY * 0.35, 35, 1200);
          return;
        }
        freeCam.dist = THREE.MathUtils.clamp(freeCam.dist + e.deltaY * 0.004, 2.4, 18.0);
      }, { passive: false });

      const settingsPanel = document.getElementById('settings-panel');
      function syncLeftPanelsVisibility() {}
      function drawGearRatioGraph() {
        const cv = document.getElementById('gear-graph-canvas');
        const badgeEl = document.getElementById('gear-top-speed-badge');
        const listEl = document.getElementById('gear-speed-list');
        if (!cv || !CAR_PARAMS) return;
        const ctx = cv.getContext('2d');
        const W = cv.width, H = cv.height;
        ctx.clearRect(0, 0, W, H);
        ctx.fillStyle = '#070b12';
        ctx.fillRect(0, 0, W, H);

        const padL = 44, padR = 16, padT = 16, padB = 26;
        const gW = W - padL - padR, gH = H - padT - padB;
        const redRpm = CAR_PARAMS.redlineRpm || 8200;
        const idleRpm = CAR_PARAMS.idleRpm || 900;
        const ratios = CAR_PARAMS.gearRatios || [3.2, 1.9, 1.35, 1.0, 0.78];
        const fd = CAR_PARAMS.finalDrive || 4.10;
        const wr = CAR_PARAMS.wheelRadius || 0.329;
        const gearTops = ratios.map(r => (2 * Math.PI * wr * redRpm * 60) / (1000 * r * fd));
        const maxTop = gearTops[gearTops.length - 1] || 260;
        const yMax = Math.max(220, Math.ceil(maxTop / 40) * 40 + 20);

        ctx.strokeStyle = 'rgba(148,163,184,0.14)';
        ctx.lineWidth = 1;
        ctx.font = '10px JetBrains Mono, monospace';
        ctx.fillStyle = '#94a3b8';
        for (let spd = 0; spd <= yMax; spd += 60) {
          const y = padT + gH - (spd / yMax) * gH;
          ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + gW, y); ctx.stroke();
          ctx.fillText(`${spd}`, 6, y + 3);
        }
        for (let rpm = 0; rpm <= redRpm; rpm += 2000) {
          const x = padL + (rpm / redRpm) * gW;
          ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, padT + gH); ctx.stroke();
          ctx.fillText(`${rpm}`, x - 12, H - 8);
        }

        const colors = ['#f97316', '#f59e0b', '#10b981', '#38bdf8', '#a78bfa'];
        ratios.forEach((r, gi) => {
          const topSpd = gearTops[gi];
          const x0 = padL + (idleRpm / redRpm) * gW;
          const y0 = padT + gH - ((topSpd * (idleRpm / redRpm)) / yMax) * gH;
          const x1 = padL + gW;
          const y1 = padT + gH - (topSpd / yMax) * gH;
          ctx.strokeStyle = colors[gi % colors.length];
          ctx.lineWidth = 2.6;
          ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
          ctx.fillStyle = colors[gi % colors.length];
          ctx.fillText(`${gi + 1}G`, x1 - 22, Math.max(padT + 10, y1 - 5));
          if (gi < ratios.length - 1) {
            const nextRatio = ratios[gi + 1];
            const dropRpm = redRpm * (nextRatio / r);
            const xDrop = padL + (dropRpm / redRpm) * gW;
            ctx.save();
            ctx.setLineDash([4, 4]);
            ctx.strokeStyle = 'rgba(255,255,255,0.28)';
            ctx.lineWidth = 1.2;
            ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(xDrop, y1); ctx.stroke();
            ctx.restore();
          }
        });

        if (badgeEl) badgeEl.textContent = `理論最高速: ${Math.round(maxTop)} km/h (Final ${fd.toFixed(2)})`;
        if (listEl) {
          listEl.innerHTML = gearTops.map((spd, gi) =>
            `<div class="bg-slate-950/90 border border-white/10 rounded-lg py-1.5 px-1">
              <div class="text-[9px] text-slate-400">${gi + 1}速</div>
              <div class="font-black text-white">${Math.round(spd)}<span class="text-[9px] text-slate-400 ml-0.5">km/h</span></div>
            </div>`
          ).join('');
        }
      }

      document.querySelectorAll('.scat-btn').forEach(b => {
        b.addEventListener('click', () => {
          const cat = b.getAttribute('data-scat');
          document.querySelectorAll('.scat-btn').forEach(x => {
            const act = x === b;
            x.className = act
              ? 'scat-btn px-3 py-2.5 rounded-[2px] text-left text-xs font-bold border border-orange-500/50 bg-[#1e2634] text-white whitespace-nowrap'
              : 'scat-btn px-3 py-2.5 rounded-[2px] text-left text-xs font-bold border border-transparent text-zinc-400 hover:text-white hover:bg-white/[0.04] whitespace-nowrap';
          });
          document.querySelectorAll('.scat-pane').forEach(p => {
            const show = p.id === `scat-${cat}`;
            p.classList.toggle('hidden', !show);
            p.classList.toggle('flex', show);
          });
          if (cat === 'gear') drawGearRatioGraph();
        });
      });

      const bindFsStance = (id, valId, key, fmt) => {
        document.getElementById(id)?.addEventListener('input', (e) => {
          const v = parseFloat(e.target.value);
          liveSetup[key] = v;
          const vEl = document.getElementById(valId);
          if (vEl) vEl.textContent = fmt(v);
        });
      };
      bindFsStance('fs-rng-rh', 'fs-val-rh', 'rideHeightMm', v => `${v > 0 ? '+' : ''}${v} mm`);
      bindFsStance('fs-rng-wo', 'fs-val-wo', 'wheelOffsetMm', v => `${v > 0 ? '+' : ''}${v} mm`);
      bindFsStance('fs-rng-fc', 'fs-val-fc', 'frontCamberDeg', v => `${v.toFixed(1)}°`);
      bindFsStance('fs-rng-rc', 'fs-val-rc', 'rearCamberDeg', v => `${v.toFixed(1)}°`);
      document.getElementById('fs-rng-bb')?.addEventListener('input', (e) => {
        liveSetup.brakeBiasFrontPct = Math.round(parseFloat(e.target.value));
        if (typeof setupCacheVersion !== "undefined") customState.setupCacheVersion++;
        const vEl = document.getElementById('fs-val-bb');
        if (vEl) vEl.textContent = `${liveSetup.brakeBiasFrontPct}% F`;
      });

      document.getElementById('btn-settings-toggle').addEventListener('click', () => {
        const willOpen = settingsPanel.classList.contains('hidden');
        if (willOpen) {
          document.getElementById('tuning-drawer')?.classList.add('hidden');
          const syncVal = (id, valId, v, fmt) => {
            const el = document.getElementById(id), vEl = document.getElementById(valId);
            if (el) el.value = v;
            if (vEl) vEl.textContent = fmt(v);
          };
          syncVal('fs-rng-rh', 'fs-val-rh', liveSetup.rideHeightMm || 0, v => `${v > 0 ? '+' : ''}${v} mm`);
          syncVal('fs-rng-wo', 'fs-val-wo', liveSetup.wheelOffsetMm || 0, v => `${v > 0 ? '+' : ''}${v} mm`);
          syncVal('fs-rng-fc', 'fs-val-fc', liveSetup.frontCamberDeg ?? -2.2, v => `${Number(v).toFixed(1)}°`);
          syncVal('fs-rng-rc', 'fs-val-rc', liveSetup.rearCamberDeg ?? -1.6, v => `${Number(v).toFixed(1)}°`);
          syncVal('fs-rng-bb', 'fs-val-bb', Math.round(liveSetup.brakeBiasFrontPct ?? 66), v => `${v}% F`);
          drawGearRatioGraph();
        }
        settingsPanel.classList.toggle('hidden');
        syncLeftPanelsVisibility();
      });
      document.getElementById('btn-settings-close').addEventListener('click', () => {
        settingsPanel.classList.add('hidden');
        syncLeftPanelsVisibility();
      });

      function nextTimeOfDay(cur) {
        return cur === 'day' ? 'dusk' : (cur === 'dusk' ? 'night' : 'day');
      }
      function setTimeOfDay(mode) {
        rendererState.timeOfDay = mode === 'night' ? 'night' : (mode === 'dusk' ? 'dusk' : 'day');
        const isNight = timeOfDay === 'night';
        const isDusk = timeOfDay === 'dusk';
        const isLowLight = isNight || isDusk;
        skyUniforms.uNightMix.value = isNight ? 1.0 : 0.0;
        skyUniforms.uDuskMix.value = isDusk ? 1.0 : 0.0;

        if (isNight) {
          sunOffsetVec.set(-65, 115, -55);
          sunLight.color.setHex(0x8bb4ff);
          sunLight.intensity = 0.34;
          hemiLight.color.setHex(0x1e2e4d);
          hemiLight.groundColor.setHex(0x080b12);
          hemiLight.intensity = 0.24;
          scene.fog.color.setHex(0x080d17);
          scene.background.setHex(0x080d17);
          renderer.toneMappingExposure = 1.18;
          atmosUniforms.uAtmosScatterColor.value.setHex(0x3a5278);
        } else if (isDusk) {
          sunOffsetVec.set(-148, 28, 92);
          sunLight.color.setHex(0xff9c52);
          sunLight.intensity = 1.62;
          hemiLight.color.setHex(0x8a749c);
          hemiLight.groundColor.setHex(0x281c18);
          hemiLight.intensity = 0.45;
          scene.fog.color.setHex(0x76565c);
          scene.background.setHex(0x76565c);
          renderer.toneMappingExposure = 1.15;
          atmosUniforms.uAtmosScatterColor.value.setHex(0xc87858);
        } else {
          sunOffsetVec.set(-115, 118, 82);
          sunLight.color.setHex(0xfff3e0);
          sunLight.intensity = 1.85;
          hemiLight.color.setHex(0xc4d4e6);
          hemiLight.groundColor.setHex(0x303630);
          hemiLight.intensity = 0.56;
          scene.fog.color.setHex(0xa6b6c6);
          scene.background.setHex(0xa6b6c6);
          renderer.toneMappingExposure = 1.12;
          atmosUniforms.uAtmosScatterColor.value.setHex(0xb0bac4);
        }
        sunDirNorm.copy(sunOffsetVec).normalize();
        skyUniforms.uSunDir.value.copy(sunDirNorm);
        atmosUniforms.uAtmosSunDir.value.copy(sunDirNorm);

        for (const sp of headLightRig.spots) { sp.intensity = isNight ? 4.8 : (isDusk ? 2.1 : 0.0); sp.visible = true; }
        for (const cn of headLightRig.cones) cn.visible = isLowLight;
        for (const fl of (headLightRig.flares || [])) fl.visible = isLowLight;
        if (headLightRig.groundPool) headLightRig.groundPool.visible = isLowLight;
        if (typeof baylineWorldGroup !== 'undefined' && baylineWorldGroup.userData && baylineWorldGroup.userData.nightOnlyGroup) {
          baylineWorldGroup.userData.nightOnlyGroup.visible = isLowLight;
        }
        if (typeof shutoRoadObj !== 'undefined' && shutoRoadObj && typeof shutoRoadObj.setNight === 'function') {
          shutoRoadObj.setNight(isNight ? 1 : (isDusk ? 0.55 : 0));
        }
        if (typeof shutoWorldGroup !== 'undefined' && shutoWorldGroup.userData) {
          if (shutoWorldGroup.userData.nightOnlyGroup) shutoWorldGroup.userData.nightOnlyGroup.visible = isLowLight;
          if (shutoWorldGroup.userData.bldgMats) {
            const bIntens = isNight ? [0.82, 0.75, 0.65] : (isDusk ? [0.36, 0.30, 0.24] : [0.0, 0.0, 0.0]);
            shutoWorldGroup.userData.bldgMats.forEach((bm, idx) => { bm.emissiveIntensity = bIntens[idx] || 0; });
          }
        }

        rebuildEnvMap(timeOfDay);
        patchSceneMaterialsForAtmos(scene);
      freezeStaticGroup(docksWorldGroup);
      freezeStaticGroup(circuitWorldGroup);
      freezeStaticGroup(tougeWorldGroup);
        if (typeof applyCamColorGrade === 'function') applyCamColorGrade();
        renderer.shadowMap.needsUpdate = true;

        const btnTod = document.getElementById('btn-time-of-day');
        if (btnTod) {
          btnTod.textContent = isNight ? 'NIGHT' : (isDusk ? 'DUSK' : 'DAY');
          btnTod.classList.toggle('text-amber-300', !isNight && !isDusk);
          btnTod.classList.toggle('border-amber-400/35', !isNight && !isDusk);
          btnTod.classList.toggle('text-orange-300', isDusk);
          btnTod.classList.toggle('border-orange-400/40', isDusk);
          btnTod.classList.toggle('text-sky-300', isNight);
          btnTod.classList.toggle('border-sky-400/40', isNight);
        }
      }
      document.getElementById('btn-time-of-day')?.addEventListener('click', () => {
        setTimeOfDay(nextTimeOfDay(timeOfDay));
      });

      let camFilterMode = 'gt_real'; // 'gt_real' | 'wangan' | 'off'
      function getCamFilterLabel(mode) {
        return mode === 'gt_real' ? 'GT REAL' : (mode === 'wangan' ? 'WANGAN' : 'GRADE OFF');
      }
      function applyCamColorGrade() {
        const mode = camFilterMode;
        const cv = document.getElementById('game-canvas');
        const grd = document.getElementById('real-cam-grade');
        const vig = document.getElementById('real-cam-vignette');
        const inStudio = typeof showcaseWorldGroup !== 'undefined' && showcaseWorldGroup.visible;
        const isNight = typeof timeOfDay !== 'undefined' && timeOfDay === 'night';
        const webglPostActive = (typeof postFxReady !== 'undefined' && postFxReady) && (typeof powerMode === 'undefined' || powerMode !== 'ultra');
        if (webglPostActive) {
          // WebGLポストプロセス側でHDRカラグレを完結させるため、CSS側の二重掛けを無効化
          if (cv) cv.style.filter = 'none';
          if (grd) grd.style.opacity = '0.0';
          if (vig) vig.style.opacity = '0.0';
          return;
        }
        // Ultra省電力モード／非PostFX環境向けCSSフォールバック
        if (cv) {
          if (mode === 'off') {
            cv.style.filter = 'none';
          } else if (inStudio) {
            cv.style.filter = mode === 'wangan'
              ? 'contrast(1.10) saturate(0.92) brightness(1.01)'
              : 'contrast(1.07) saturate(0.96) brightness(1.02)';
          } else if (isNight) {
            cv.style.filter = mode === 'wangan'
              ? 'contrast(1.18) saturate(0.94) brightness(1.02) hue-rotate(-4deg)'
              : 'contrast(1.14) saturate(0.92) brightness(1.03)';
          } else {
            cv.style.filter = mode === 'wangan'
              ? 'contrast(1.16) saturate(0.88) brightness(0.98) sepia(0.08) hue-rotate(-3deg)'
              : 'contrast(1.12) saturate(0.94) brightness(0.99)';
          }
        }
        if (grd) {
          if (mode === 'off' || inStudio) {
            grd.style.opacity = '0.0';
          } else if (isNight) {
            grd.style.background = mode === 'wangan'
              ? 'linear-gradient(180deg, rgba(16,64,112,0.24) 0%, rgba(12,24,44,0.10) 58%, rgba(255,140,60,0.16) 100%)'
              : 'linear-gradient(180deg, rgba(35,75,135,0.16) 0%, rgba(15,25,45,0.08) 60%, rgba(8,14,26,0.20) 100%)';
            grd.style.opacity = mode === 'wangan' ? '0.85' : '0.55';
          } else {
            grd.style.background = mode === 'wangan'
              ? 'linear-gradient(180deg, rgba(45,115,150,0.20) 0%, rgba(255,176,102,0.20) 55%, rgba(16,28,40,0.26) 100%)'
              : 'linear-gradient(180deg, rgba(135,175,225,0.12) 0%, rgba(255,212,165,0.10) 54%, rgba(18,28,44,0.18) 100%)';
            grd.style.opacity = mode === 'wangan' ? '0.85' : '0.58';
          }
        }
        if (vig) {
          vig.style.opacity = mode === 'off' ? '0.0' : (inStudio ? '0.22' : (mode === 'wangan' ? '0.85' : '0.58'));
        }
      }
      function setCamFilter(mode) {
        if (mode === 'real') mode = 'gt_real';
        else if (mode === 'film') mode = 'wangan';
        camFilterMode = mode;
        applyCamColorGrade();
        const btn = document.getElementById('btn-cam-filter');
        if (btn) {
          btn.textContent = getCamFilterLabel(mode);
          btn.classList.toggle('text-emerald-300', mode === 'gt_real');
          btn.classList.toggle('border-emerald-400/35', mode === 'gt_real');
          btn.classList.toggle('text-amber-300', mode === 'wangan');
          btn.classList.toggle('border-amber-400/35', mode === 'wangan');
          btn.classList.toggle('text-slate-400', mode === 'off');
        }
      }
      function cycleCamFilter() {
        setCamFilter(camFilterMode === 'gt_real' ? 'wangan' : (camFilterMode === 'wangan' ? 'off' : 'gt_real'));
      }
      document.getElementById('btn-cam-filter')?.addEventListener('click', cycleCamFilter);
      setCamFilter('gt_real');

      document.getElementById('btn-telemetry').addEventListener('click', () => {
        const tp = document.getElementById('telemetry-panel');
        const ts = document.getElementById('gt7-tire-silhouette');
        const show = tp.classList.contains('hidden');
        [tp, ts].forEach((el) => {
          if (!el) return;
          if (show) { el.classList.remove('hidden', 'sm:flex'); el.classList.add('flex'); }
          else { el.classList.add('hidden'); el.classList.remove('flex', 'sm:flex'); }
        });
      });

      // Assoluto-style Tuning & Assist Controls
      let assistPct = 50;
      let lsdLockPct = 80;
      const GEAR_RATIO_PRESETS = [
        { label: '1 (超ショート 5.10)', finalDrive: 5.10 },
        { label: '2 (ショート 4.85)', finalDrive: 4.85 },
        { label: '3 (ジムカーナ 4.60)', finalDrive: 4.60 },
        { label: '4 (やや加速 4.35)', finalDrive: 4.35 },
        { label: '5 (標準 4.10)', finalDrive: 4.10 },
        { label: '6 (やや高速 3.85)', finalDrive: 3.85 },
        { label: '7 (高速ドリ 3.60)', finalDrive: 3.60 },
        { label: '8 (ロング 3.38)', finalDrive: 3.38 },
        { label: '9 (超ロング 3.15)', finalDrive: 3.15 },
        { label: '10 (最高速 2.92)', finalDrive: 2.92 }
      ];
      let gearPresetIdx = 4; // 0-indexed -> Preset 5 (4.10)
      let absEnabled = true;
      let tcsEnabled = false;
      let userManualTcs = false;
      let speedSteerEnabled = true;
      let sliderThrottle = 0;
      let touchGasAnalog = 0;

      const rangeAssist = document.getElementById('range-assist');
      const valAssist = document.getElementById('val-assist');
      rangeAssist.addEventListener('input', () => {
        assistPct = Number(rangeAssist.value);
        valAssist.textContent = `${assistPct}%`;
      });

      const rangeLsd = document.getElementById('range-lsd');
      const valLsd = document.getElementById('val-lsd');
      rangeLsd.addEventListener('input', () => {
        lsdLockPct = Number(rangeLsd.value);
        valLsd.textContent = `${lsdLockPct}%`;
      });

      const rangeGearPreset = document.getElementById('range-gear-preset');
      const valGearPreset = document.getElementById('val-gear-preset');
      rangeGearPreset.addEventListener('input', () => {
        gearPresetIdx = Number(rangeGearPreset.value) - 1;
        const preset = GEAR_RATIO_PRESETS[gearPresetIdx];
        CAR_PARAMS.finalDrive = preset.finalDrive;
        CAR_PARAMS.gearMaxSpeeds = computeTheoreticalGearMaxSpeeds(CAR_PARAMS);
        valGearPreset.textContent = preset.label;
        if (typeof drawGearRatioGraph === 'function') drawGearRatioGraph();
      });

      function togglePill(btn, label, active) {
        btn.textContent = `${label}: ${active ? 'ON' : 'OFF'}`;
        btn.className = active
          ? 'px-2 py-1 rounded-md bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[10px] font-bold'
          : 'px-2 py-1 rounded-md bg-slate-800 border border-white/15 text-slate-400 text-[10px] font-bold';
      }
      const indAbs = document.getElementById('ind-abs');
      const indTcs = document.getElementById('ind-tcs');
      const indEbrk = document.getElementById('ind-ebrk');
      document.getElementById('btn-abs').addEventListener('click', (e) => {
        absEnabled = !absEnabled;
        togglePill(e.currentTarget, 'ABS', absEnabled);
        indAbs.className = absEnabled
          ? 'px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 text-center'
          : 'px-1.5 py-0.5 rounded bg-slate-800/80 text-slate-500 border border-white/10 text-center';
      });
      function setTcsEnabled(on) {
        tcsEnabled = !!on;
        const btnTcsEl = document.getElementById('btn-tcs');
        if (btnTcsEl) togglePill(btnTcsEl, 'TCS', tcsEnabled);
        if (indTcs) {
          indTcs.className = tcsEnabled
            ? 'px-1.5 py-0.5 rounded bg-amber-500/25 text-amber-300 border border-amber-400/50 text-center'
            : 'px-1.5 py-0.5 rounded bg-slate-800/80 text-slate-500 border border-white/10 text-center';
        }
      }
      document.getElementById('btn-tcs').addEventListener('click', () => {
        userManualTcs = true;
        setTcsEnabled(!tcsEnabled);
      });
      let manualTrans = false;
      const btnMt = document.getElementById('btn-mt');
      const hudTransMode = document.getElementById('hud-trans-mode');
      btnMt.addEventListener('click', () => {
        manualTrans = !manualTrans;
        btnMt.textContent = manualTrans ? 'MT' : 'AT';
        btnMt.className = manualTrans
          ? 'px-1.5 py-1 rounded-md bg-orange-500/25 border border-orange-400/50 text-orange-300 text-[10px] font-bold'
          : 'px-1.5 py-1 rounded-md bg-sky-500/20 border border-sky-400/40 text-sky-300 text-[10px] font-bold';
        hudTransMode.textContent = manualTrans ? 'MT' : 'AT';
      });

      function shiftUp() {
        if (manualTrans && state.isReverseGear) {
          state.isReverseGear = false;
          state.reverseHoldTime = 0;
          state.gear = 1;
          playShiftClunk();
          return;
        }
        if (manualTrans && state.gear < 5) {
          state.gear++;
          state.shiftTimer = 0.14;
          state.shiftDir = 1;
          playShiftClunk();
          if (state.boost > 0.25 && state.rpm > 4800) playBovOrPop(true);
        }
      }
      function shiftDown() {
        if (manualTrans && !state.isReverseGear && state.gear === 1 && Math.hypot(state.vx, state.vz) < 3.2) {
          state.isReverseGear = true;
          state.reverseHoldTime = 0.35;
          playShiftClunk();
          return;
        }
        if (manualTrans && state.gear > 1) {
          state.gear--;
          state.shiftTimer = 0.13;
          state.shiftDir = -1;
          const dr = document.getElementById('select-drive').value;
          const avgW = dr === 'fwd'
            ? (state.wheelOmega[0] + state.wheelOmega[1]) * 0.5
            : dr === 'awd'
              ? (state.wheelOmega[0] + state.wheelOmega[1] + state.wheelOmega[2] + state.wheelOmega[3]) * 0.25
              : (state.wheelOmega[2] + state.wheelOmega[3]) * 0.5;
          const newRatio = CAR_PARAMS.gearRatios[state.gear - 1] * CAR_PARAMS.finalDrive;
          state.downshiftTargetRpm = THREE.MathUtils.clamp((Math.max(0, avgW) * newRatio * 30) / Math.PI, CAR_PARAMS.idleRpm, CAR_PARAMS.redlineRpm - 250);
          playShiftClunk();
        }
      }
      document.getElementById('btn-shift-up').addEventListener('click', shiftUp);
      document.getElementById('btn-shift-down').addEventListener('click', shiftDown);

      document.getElementById('btn-spdsteer').addEventListener('click', (e) => {
        speedSteerEnabled = !speedSteerEnabled;
        togglePill(e.currentTarget, '感応', speedSteerEnabled);
      });
      let ebrakeAutoClutch = true;
      const btnEbrakeClutch = document.getElementById('btn-ebrake-clutch');
      if (btnEbrakeClutch) {
        btnEbrakeClutch.addEventListener('click', () => {
          ebrakeAutoClutch = !ebrakeAutoClutch;
          btnEbrakeClutch.textContent = `サイド時クラッチ自動断: ${ebrakeAutoClutch ? 'ON' : 'OFF'}`;
          btnEbrakeClutch.className = ebrakeAutoClutch
            ? 'px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[9px] font-bold'
            : 'px-1.5 py-0.5 rounded bg-slate-800 border border-white/15 text-slate-400 text-[9px] font-bold';
        });
      }

      let padDeadzone = 0.08;
      let padSteerCurve = 1.5;
      let padMaxSteerPct = 100;
      let padRumbleEnabled = true;
      const rngPadDz = document.getElementById('range-pad-dz');
      const valPadDz = document.getElementById('val-pad-dz');
      if (rngPadDz) rngPadDz.addEventListener('input', () => {
        padDeadzone = Number(rngPadDz.value) / 100;
        if (valPadDz) valPadDz.textContent = `${rngPadDz.value}%`;
      });
      const rngPadCurve = document.getElementById('range-pad-curve');
      const valPadCurve = document.getElementById('val-pad-curve');
      if (rngPadCurve) rngPadCurve.addEventListener('input', () => {
        padSteerCurve = Number(rngPadCurve.value);
        if (valPadCurve) valPadCurve.textContent = padSteerCurve.toFixed(1);
      });
      const rngPadMaxSteer = document.getElementById('range-pad-maxsteer');
      const valPadMaxSteer = document.getElementById('val-pad-maxsteer');
      if (rngPadMaxSteer) rngPadMaxSteer.addEventListener('input', () => {
        padMaxSteerPct = Number(rngPadMaxSteer.value);
        if (valPadMaxSteer) valPadMaxSteer.textContent = `${padMaxSteerPct}%`;
      });
      const btnPadRumble = document.getElementById('btn-pad-rumble');
      if (btnPadRumble) btnPadRumble.addEventListener('click', () => {
        padRumbleEnabled = !padRumbleEnabled;
        togglePill(btnPadRumble, '振動', padRumbleEnabled);
      });

      const padState = {
        connected: false,
        throttle: 0,
        brake: 0,
        ebrake: false,
        clutch: false,
        steerActive: false,
        prevBtns: [false, false, false, false, false, false, false, false, false, false],
        lastRumbleMs: 0
      };
      const hudPadBadge = document.getElementById('hud-pad-badge');
      const padStatusInfoEl = document.getElementById('pad-status-info');
      const btnPadRStick = document.getElementById('btn-pad-rstick');
      const btnPadDigSmooth = document.getElementById('btn-pad-digsmooth');
      let padRightStickDrive = false;
      let padDigitalSmooth = true;
      const padRestAxesMap = new Map();
      let padLastPollMs = 0;
      let padPrevDpadSteer = 0;
      let padLastStatusText = '';

      if (btnPadRStick) {
        btnPadRStick.addEventListener('click', () => {
          padRightStickDrive = !padRightStickDrive;
          btnPadRStick.textContent = padRightStickDrive ? '右スティック: ON' : '右スティック: OFF';
          btnPadRStick.className = padRightStickDrive
            ? 'px-2 py-1 rounded bg-sky-500/20 border border-sky-400/40 text-sky-300 text-[11px] font-bold'
            : 'px-2 py-1 rounded bg-slate-800 border border-white/15 text-slate-300 text-[11px] font-bold';
        });
      }
      if (btnPadDigSmooth) {
        btnPadDigSmooth.addEventListener('click', () => {
          padDigitalSmooth = !padDigitalSmooth;
          btnPadDigSmooth.textContent = padDigitalSmooth ? 'デジタル補正: ON' : 'デジタル補正: OFF';
          btnPadDigSmooth.className = padDigitalSmooth
            ? 'px-2 py-1 rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[11px] font-bold'
            : 'px-2 py-1 rounded bg-slate-800 border border-white/15 text-slate-300 text-[11px] font-bold';
        });
      }

      function classifyGamepad(gp) {
        const id = (gp.id || '').toLowerCase();
        const isStd = gp.mapping === 'standard';
        if (id.includes('joy-con (l)') || (id.includes('joy-con') && id.includes('(l)'))) return { kind: 'joycon_l', badge: 'JOY-CON L', label: 'Nintendo Joy-Con (L)', isStd };
        if (id.includes('joy-con (r)') || (id.includes('joy-con') && id.includes('(r)'))) return { kind: 'joycon_r', badge: 'JOY-CON R', label: 'Nintendo Joy-Con (R)', isStd };
        if (id.includes('pro controller') || id.includes('057e') || id.includes('nintendo') || id.includes('joy-con')) return { kind: 'switch_pro', badge: 'SWITCH PRO', label: 'Nintendo Switch / Pro', isStd };
        if (id.includes('dualsense') || id.includes('054c') || id.includes('0ce6') || id.includes('0df2')) return { kind: 'ps', badge: 'PS5 PAD', label: 'PlayStation DualSense', isStd };
        if (id.includes('dualshock') || id.includes('wireless controller') || id.includes('09cc') || id.includes('05c4') || id.includes('ps4')) return { kind: 'ps', badge: 'PS4 PAD', label: 'PlayStation DualShock', isStd };
        if (id.includes('xbox') || id.includes('045e') || id.includes('xinput')) return { kind: 'xbox', badge: 'XBOX PAD', label: 'Xbox Controller', isStd };
        if (id.includes('backbone') || id.includes('kishi') || id.includes('gamesir') || id.includes('8bitdo') || id.includes('mfi') || id.includes('hori')) return { kind: 'mobile_bt', badge: 'MOBILE PAD', label: 'Mobile / BT Controller', isStd };
        return { kind: isStd ? 'standard' : 'generic_bt', badge: isStd ? 'PAD' : 'BT PAD', label: (gp.id || 'Bluetooth Controller').slice(0, 34), isStd };
      }

      function decodeHatSwitch(v) {
        if (v === undefined || v === null || v > 1.05 || v < -1.05) return { x: 0, y: 0 };
        const a = Math.round(((v + 1) / 2) * 7);
        const dirs = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];
        const d = dirs[(a + 8) % 8]; return d ? { x: d[0], y: d[1] } : { x: 0, y: 0 };
      }

      function getPadRestAxes(gp) {
        const key = `${gp.index}:${gp.id}`;
        let rest = padRestAxesMap.get(key);
        if (!rest && gp.axes) {
          rest = Array.from(gp.axes, v => (v < -0.7 ? -1 : 0));
          padRestAxesMap.set(key, rest);
        }
        return rest || [];
      }

      function readNormTriggerAxis(gp, idx) {
        if (!gp || !gp.axes || idx >= gp.axes.length) return 0;
        const rest = getPadRestAxes(gp);
        const raw = gp.axes[idx];
        if (rest[idx] === -1) return Math.max(0, Math.min(1, (raw + 1) * 0.5));
        return Math.max(0, Math.min(1, raw));
      }

      function syncPadBadge() {
        const pads = navigator.getGamepads ? navigator.getGamepads() : [];
        let firstPad = null, jcL = null, jcR = null;
        for (let i = 0; i < pads.length; i++) {
          const p = pads[i];
          if (!p || !p.connected) continue;
          if (!firstPad) firstPad = p;
          const k = classifyGamepad(p).kind;
          if (k === 'joycon_l' && !jcL) jcL = p;
          else if (k === 'joycon_r' && !jcR) jcR = p;
        }
        const hasPad = !!firstPad;
        padState.connected = hasPad;
        if (hudPadBadge) {
          hudPadBadge.classList.toggle('hidden', !hasPad);
          if (hasPad) {
            hudPadBadge.textContent = (jcL && jcR) ? 'JOY-CON L+R' : classifyGamepad(firstPad).badge;
          }
        }
        if (padStatusInfoEl && !hasPad) {
          const msg = '未接続 — Bluetooth/USBでコントローラーを接続し、いずれかのボタンを押してください';
          if (padLastStatusText !== msg) { padLastStatusText = msg; padStatusInfoEl.textContent = msg; }
        }
      }
      function activateGamepadInputMode() {
        if (!selectTouchUi || selectTouchUi.value === 'off') return;
        mobileManualOverride = false;
        selectTouchUi.value = 'off';
        if (typeof applyTouchVisibility === 'function') applyTouchVisibility();
        if (typeof syncInputModeButtons === 'function') syncInputModeButtons();
        if (typeof showToast === 'function' && !menuActive) showToast('🎮 コントローラー操作モードに切替');
      }
      window.addEventListener('gamepadconnected', (e) => {
        if (e && e.gamepad) padRestAxesMap.delete(`${e.gamepad.index}:${e.gamepad.id}`);
        syncPadBadge();
        if (typeof showToast === 'function' && e && e.gamepad) {
          showToast(`🎮 接続: ${classifyGamepad(e.gamepad).label}`);
        }
        if (!menuActive) activateGamepadInputMode();
      });
      window.addEventListener('gamepaddisconnected', (e) => {
        if (e && e.gamepad) padRestAxesMap.delete(`${e.gamepad.index}:${e.gamepad.id}`);
        syncPadBadge();
        if (!padState.connected) {
          padState.throttle = 0; padState.brake = 0; padState.ebrake = false; padState.clutch = false;
          if (padState.steerActive) { padState.steerActive = false; raceTestState.wheelDragActive = false; raceTestState.wheelManualDeg = 0; }
        }
      });

      function pollGamepad(nowMs) {
        if (!navigator.getGamepads) return;
        const dtPad = padLastPollMs ? Math.min(0.05, Math.max(0.001, (nowMs - padLastPollMs) * 0.001)) : 0.016;
        padLastPollMs = nowMs;
        const pads = navigator.getGamepads();
        let gp = null, jcL = null, jcR = null;
        for (let i = 0; i < pads.length; i++) {
          const p = pads[i];
          if (!p || !p.connected) continue;
          if (!gp) gp = p;
          const k = classifyGamepad(p).kind;
          if (k === 'joycon_l' && !jcL) jcL = p;
          else if (k === 'joycon_r' && !jcR) jcR = p;
        }
        if (!gp) {
          if (padState.connected) {
            padState.connected = false;
            if (hudPadBadge) hudPadBadge.classList.add('hidden');
            padState.throttle = 0; padState.brake = 0; padState.ebrake = false; padState.clutch = false;
            if (padState.steerActive) { padState.steerActive = false; raceTestState.wheelDragActive = false; raceTestState.wheelManualDeg = 0; }
          }
          return;
        }

        const btnPressed = (pad, idx) => !!(pad && pad.buttons && pad.buttons[idx] && pad.buttons[idx].pressed);
        const btnVal = (pad, idx) => (pad && pad.buttons && pad.buttons[idx]) ? (pad.buttons[idx].value || (pad.buttons[idx].pressed ? 1 : 0)) : 0;

        let rawX = 0, rawThr = 0, rawBrk = 0, rawEbrk = false, rawClu = false;
        let bShiftUp = false, bShiftDn = false, bCam = false, bPause = false, bReset = false;
        let isDigitalTrigger = false;
        let activeRumblePads = [gp];
        let badgeTxt = 'PAD', statusLabel = '';

        if (jcL && jcR) {
          // Dual Joy-Con (L + R) merged seamlessly
          badgeTxt = 'JOY-CON L+R';
          statusLabel = 'Nintendo Joy-Con (L + R 統合モード)';
          activeRumblePads = [jcL, jcR];
          const hatL = jcL.axes && jcL.axes.length > 9 ? decodeHatSwitch(jcL.axes[9]) : { x: 0, y: 0 };
          const axLx = jcL.axes && jcL.axes.length > 0 ? jcL.axes[0] : 0;
          rawX = Math.abs(axLx) > 0.08 ? axLx : hatL.x;
          rawThr = Math.max(btnVal(jcR, 7), btnVal(jcR, 15));
          rawBrk = Math.max(btnVal(jcL, 6), btnVal(jcL, 15));
          rawEbrk = btnPressed(jcR, 0) || btnPressed(jcR, 1);
          rawClu = btnPressed(jcR, 2);
          bShiftUp = btnPressed(jcR, 5) || btnPressed(jcR, 14);
          bShiftDn = btnPressed(jcL, 4) || btnPressed(jcL, 14);
          bCam = btnPressed(jcR, 3);
          bPause = btnPressed(jcR, 9) || btnPressed(jcR, 8);
          bReset = btnPressed(jcL, 8) || btnPressed(jcL, 9);
          isDigitalTrigger = true;
        } else {
          const info = classifyGamepad(gp);
          badgeTxt = info.badge;
          statusLabel = `${info.label} (${gp.mapping === 'standard' ? 'Standard' : 'BT-Direct'})`;
          const btns = gp.buttons || [];
          const axes = gp.axes || [];

          if (info.kind === 'joycon_l' || info.kind === 'joycon_r') {
            // Single Joy-Con held horizontally
            statusLabel = `${info.label} (単体横持ち)`;
            const hat = axes.length > 9 ? decodeHatSwitch(axes[9]) : { x: 0, y: 0 };
            const ax0 = axes.length > 0 ? axes[0] : 0;
            const ax1 = axes.length > 1 ? axes[1] : 0;
            if (Math.abs(hat.x) > 0.05 || Math.abs(hat.y) > 0.05) {
              rawX = info.kind === 'joycon_l' ? -hat.y : hat.y;
            } else if (Math.abs(ax1) > Math.abs(ax0) * 1.1 && Math.abs(ax1) > 0.08) {
              rawX = info.kind === 'joycon_l' ? -ax1 : ax1;
            } else {
              rawX = ax0;
            }
            rawThr = Math.max(btnVal(gp, 5), btnVal(gp, 15), btnVal(gp, 0));
            rawBrk = Math.max(btnVal(gp, 4), btnVal(gp, 14), btnVal(gp, 1));
            rawEbrk = btnPressed(gp, 2) || btnPressed(gp, 6) || btnPressed(gp, 7);
            rawClu = btnPressed(gp, 3);
            bShiftUp = btnPressed(gp, 7);
            bShiftDn = btnPressed(gp, 6);
            bCam = btnPressed(gp, 10) || btnPressed(gp, 11);
            bPause = btnPressed(gp, 9) || btnPressed(gp, 8);
            isDigitalTrigger = true;
          } else if (gp.mapping === 'standard') {
            // Standard mapping (PS4/PS5, Xbox, Switch Pro, Backbone, Kishi, MFi, Android/iOS BT)
            rawX = axes.length > 0 ? axes[0] : 0;
            const dpadSteer = (btnPressed(gp, 15) ? 1 : 0) - (btnPressed(gp, 14) ? 1 : 0);
            if (Math.abs(rawX) <= padDeadzone && dpadSteer !== 0) {
              padPrevDpadSteer += (dpadSteer - padPrevDpadSteer) * Math.min(1, 10 * dtPad);
              rawX = padPrevDpadSteer;
            } else {
              padPrevDpadSteer = 0;
            }
            rawThr = btnVal(gp, 7);
            rawBrk = btnVal(gp, 6);
            if (padRightStickDrive && axes.length >= 4) {
              const ry = axes[3];
              if (ry < -padDeadzone) rawThr = Math.max(rawThr, Math.min(1, (-ry - padDeadzone) / (1 - padDeadzone)));
              if (ry > padDeadzone) rawBrk = Math.max(rawBrk, Math.min(1, (ry - padDeadzone) / (1 - padDeadzone)));
            }
            rawEbrk = btnPressed(gp, 0);
            rawClu = btnPressed(gp, 1);
            bShiftUp = btnPressed(gp, 5);
            bShiftDn = btnPressed(gp, 4);
            bCam = btnPressed(gp, 3);
            bPause = btnPressed(gp, 9);
            bReset = btnPressed(gp, 8);
            isDigitalTrigger = (info.kind === 'switch_pro');
          } else {
            // Non-standard Bluetooth HID mapping (Android/Windows/Linux DirectInput PS/Xbox/Switch/Generic BT)
            rawX = axes.length > 0 ? axes[0] : 0;
            const hat = axes.length > 9 ? decodeHatSwitch(axes[9]) : { x: 0, y: 0 };
            if (Math.abs(rawX) <= padDeadzone && hat.x !== 0) {
              padPrevDpadSteer += (hat.x - padPrevDpadSteer) * Math.min(1, 10 * dtPad);
              rawX = padPrevDpadSteer;
            } else {
              padPrevDpadSteer = 0;
            }
            // Triggers: check button[7]/[6] AND resting=-1 axes (axes[4]/[3] or axes[5]/[2])
            const axR2 = info.kind === 'ps'
              ? Math.max(readNormTriggerAxis(gp, 4), readNormTriggerAxis(gp, 5))
              : Math.max(readNormTriggerAxis(gp, 5), readNormTriggerAxis(gp, 4));
            const axL2 = info.kind === 'ps'
              ? Math.max(readNormTriggerAxis(gp, 3), readNormTriggerAxis(gp, 2))
              : Math.max(readNormTriggerAxis(gp, 2), readNormTriggerAxis(gp, 3));
            rawThr = Math.max(btnVal(gp, 7), axR2);
            rawBrk = Math.max(btnVal(gp, 6), axL2);
            if (padRightStickDrive && axes.length >= 4) {
              const ry = axes[3];
              if (ry < -padDeadzone) rawThr = Math.max(rawThr, Math.min(1, (-ry - padDeadzone) / (1 - padDeadzone)));
              if (ry > padDeadzone) rawBrk = Math.max(rawBrk, Math.min(1, (ry - padDeadzone) / (1 - padDeadzone)));
            }
            if (info.kind === 'ps') {
              rawEbrk = btnPressed(gp, 1) || btnPressed(gp, 0);
              rawClu = btnPressed(gp, 2);
              bCam = btnPressed(gp, 3);
            } else {
              rawEbrk = btnPressed(gp, 0);
              rawClu = btnPressed(gp, 1);
              bCam = btnPressed(gp, 3) || btnPressed(gp, 2);
            }
            bShiftUp = btnPressed(gp, 5);
            bShiftDn = btnPressed(gp, 4);
            bPause = btnPressed(gp, 9) || btnPressed(gp, 11);
            bReset = btnPressed(gp, 8) || btnPressed(gp, 10);
            isDigitalTrigger = (info.kind === 'switch_pro');
          }
        }

        if (!padState.connected) padState.connected = true;
        if (hudPadBadge) {
          hudPadBadge.classList.remove('hidden');
          if (hudPadBadge.textContent !== badgeTxt) hudPadBadge.textContent = badgeTxt;
        }

        const absX = Math.abs(rawX);
        if (absX > padDeadzone) {
          const norm = Math.min(1, (absX - padDeadzone) / Math.max(0.01, 1 - padDeadzone));
          const curved = Math.sign(rawX) * Math.pow(norm, padSteerCurve) * (padMaxSteerPct / 100);
          padState.steerActive = true;
          raceTestState.wheelDragActive = true;
          raceTestState.wheelManualDeg = curved * 450;
        } else if (padState.steerActive) {
          padState.steerActive = false;
          raceTestState.wheelDragActive = false;
          raceTestState.wheelManualDeg = 0;
        }

        if (padDigitalSmooth && isDigitalTrigger) {
          const rUp = 5.8 * dtPad, rDn = 11.0 * dtPad;
          padState.throttle += (rawThr - padState.throttle) * Math.min(1, rawThr > padState.throttle ? rUp : rDn);
          padState.brake += (rawBrk - padState.brake) * Math.min(1, rawBrk > padState.brake ? rUp : rDn);
        } else {
          padState.throttle = rawThr;
          padState.brake = rawBrk;
        }
        padState.ebrake = rawEbrk;
        padState.clutch = rawClu;
        if (!menuActive && (absX > padDeadzone + 0.08 || rawThr > 0.08 || rawBrk > 0.08 || rawEbrk || bShiftUp || bShiftDn || bCam)) {
          activateGamepadInputMode();
        }

        const edgeFlag = (idx, cur) => {
          const fired = cur && !padState.prevBtns[idx];
          padState.prevBtns[idx] = cur;
          return fired;
        };
        if (edgeFlag(5, bShiftUp)) shiftUp();
        if (edgeFlag(4, bShiftDn)) shiftDown();
        if (edgeFlag(3, bCam)) toggleCamera();
        if (edgeFlag(9, bPause)) { pauseActive ? closePauseMenu() : openPauseMenu(); }
        if (edgeFlag(8, bReset)) resetCar();

        if (padStatusInfoEl) {
          const sTxt = `接続中: ${statusLabel} | STR:${Math.round(rawX * 100)}% THR:${Math.round(padState.throttle * 100)}% BRK:${Math.round(padState.brake * 100)}%`;
          if (padLastStatusText !== sTxt) { padLastStatusText = sTxt; padStatusInfoEl.textContent = sTxt; }
        }

        if (padRumbleEnabled && (nowMs - padState.lastRumbleMs >= 100)) {
          let weak = 0, strong = 0;
          if (padPendingImpact > 0.1) {
            strong = Math.min(1.0, padPendingImpact * 0.9);
            weak = Math.min(1.0, padPendingImpact * 0.6);
          } else if (state.wheelOnKerb && (state.wheelOnKerb[0] || state.wheelOnKerb[1] || state.wheelOnKerb[2] || state.wheelOnKerb[3])) {
            weak = 0.35; strong = 0.15;
          } else if (telemetry.maxSlip > 0.25) {
            weak = Math.min(0.45, telemetry.maxSlip * 0.35);
            strong = Math.min(0.15, telemetry.maxSlip * 0.10);
          }
          telemetryState.padPendingImpact = 0;
          if (weak > 0.02 || strong > 0.02) {
            padState.lastRumbleMs = nowMs;
            for (const rPad of activeRumblePads) {
              try {
                if (rPad.vibrationActuator && typeof rPad.vibrationActuator.playEffect === 'function') {
                  rPad.vibrationActuator.playEffect('dual-rumble', { startDelay: 0, duration: 95, weakMagnitude: weak, strongMagnitude: strong });
                } else if (rPad.hapticActuators && rPad.hapticActuators[0] && typeof rPad.hapticActuators[0].pulse === 'function') {
                  rPad.hapticActuators[0].pulse(Math.max(weak, strong), 95);
                }
              } catch (_) {}
            }
          }
        } else if (nowMs - padState.lastRumbleMs >= 100) {
          telemetryState.padPendingImpact = 0;
        }
      }

      function activateKeyboardInputMode() {
        if (!selectTouchUi || selectTouchUi.value === 'off') return;
        mobileManualOverride = false;
        selectTouchUi.value = 'off';
        applyTouchVisibility();
      (function initMirrorToggle() {
        const mirHud = document.getElementById('rearview-mirror-hud');
        const btnOff = document.getElementById('btn-mirror-toggle');
        const btnOn = document.getElementById('btn-mirror-reopen');
        if (!mirHud || !btnOff || !btnOn) return;
        const setCollapsed = (c) => {
          window.__mirrorCollapsed = !!c;
          mirHud.classList.toggle('is-collapsed', !!c);
          btnOn.classList.toggle('hidden', !c);
        };
        btnOff.addEventListener('click', () => setCollapsed(true));
        btnOn.addEventListener('click', () => setCollapsed(false));
      })();
        if (typeof syncInputModeButtons === 'function') syncInputModeButtons();
        if (typeof showToast === 'function' && !menuActive) showToast('⌨️ キーボード操作モードに切替');
      }

      keys.shift = false;
      window.addEventListener('keydown', (e) => {
        const tag = document.activeElement?.tagName;
        const isTypingTarget = ['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) || !!document.activeElement?.isContentEditable || !!e.isComposing;
        if (isTypingTarget) return;
        initAudio();
        const isDriveKey = ['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space','ShiftLeft','ShiftRight','ControlLeft','ControlRight','KeyQ','KeyE','KeyC','KeyR'].includes(e.code);
        if (isDriveKey) activateKeyboardInputMode();
        if (typeof preDriveStage !== 'undefined' && preDriveStage.active && preDriveStage.step === 'car') {
          if (e.code === 'ArrowLeft' || e.code === 'KeyA') { e.preventDefault(); triggerPreDriveCarSwitch(-1); return; }
          if (e.code === 'ArrowRight' || e.code === 'KeyD') { e.preventDefault(); triggerPreDriveCarSwitch(1); return; }
          if (e.code === 'Enter') { e.preventDefault(); document.getElementById('btn-pd-confirm-car')?.click(); return; }
        }
        if (e.code === 'KeyW' || e.code === 'ArrowUp') keys.up = true;
        if (e.code === 'KeyS' || e.code === 'ArrowDown') keys.down = true;
        if (e.code === 'KeyA' || e.code === 'ArrowLeft') keys.left = true;
        if (e.code === 'KeyD' || e.code === 'ArrowRight') keys.right = true;
        if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') keys.shift = true;
        if (e.code === 'ControlLeft' || e.code === 'ControlRight') keys.clutch = true;
        if (e.code === 'Space') { keys.space = true; e.preventDefault(); }
        if (!e.repeat) {
          if (e.code === 'KeyC') { if (typeof shutoPoliceWatchMode !== 'undefined' && shutoPoliceWatchMode && typeof cycleShutoPoliceWatchCam === 'function') cycleShutoPoliceWatchCam(); else toggleCamera(); }
          if (e.code === 'KeyL') setTimeOfDay(nextTimeOfDay(timeOfDay));
          if (e.code === 'KeyF') cycleCamFilter();
          if (e.code === 'KeyN' && spectateMode) cycleSpectateTarget();
          if (e.code === 'KeyE') shiftUp();
          if (e.code === 'KeyQ') shiftDown();
          if (e.code === 'KeyR') resetCar();
          if (e.code === 'KeyM') document.getElementById('btn-mute').click();
        }
      });

      window.addEventListener('keyup', (e) => {
        if (e.code === 'KeyW' || e.code === 'ArrowUp') keys.up = false;
        if (e.code === 'KeyS' || e.code === 'ArrowDown') keys.down = false;
        if (e.code === 'KeyA' || e.code === 'ArrowLeft') keys.left = false;
        if (e.code === 'KeyD' || e.code === 'ArrowRight') keys.right = false;
        if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') keys.shift = false;
        if (e.code === 'ControlLeft' || e.code === 'ControlRight') keys.clutch = false;
        if (e.code === 'Space') keys.space = false;
      });

      // True Multi-Touch Pointer + Touch Tracking (capture-free so concurrent pedal + steer never conflict on iOS/WebKit)
      function bindTouch(id, prop) {
        const el = document.getElementById(id);
        if (!el) return;
        const activeIds = new Set();
        const activeTouchIds = new Set();
        const update = () => {
          const pressed = activeIds.size > 0 || activeTouchIds.size > 0;
          keys[prop] = pressed;
          el.classList.toggle('active', pressed);
        };
        el.addEventListener('touchstart', (e) => {
          e.preventDefault();
          initAudio();
          if (e.changedTouches) {
            for (let i = 0; i < e.changedTouches.length; i++) activeTouchIds.add(e.changedTouches[i].identifier);
          }
          update();
        }, { passive: false });
        const releaseTouch = (e) => {
          let changed = false;
          if (e.changedTouches) {
            for (let i = 0; i < e.changedTouches.length; i++) {
              if (activeTouchIds.delete(e.changedTouches[i].identifier)) changed = true;
            }
          }
          if (!e.touches || e.touches.length === 0) {
            if (activeTouchIds.size > 0) { activeTouchIds.clear(); changed = true; }
          }
          if (changed) update();
        };
        el.addEventListener('touchend', releaseTouch, { passive: true });
        el.addEventListener('touchcancel', releaseTouch, { passive: true });
        window.addEventListener('touchend', releaseTouch, { passive: true });
        window.addEventListener('touchcancel', releaseTouch, { passive: true });
        el.addEventListener('contextmenu', (e) => { e.preventDefault(); });
        el.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          initAudio();
          activeIds.add(e.pointerId);
          update();
        });
        const release = (e) => {
          if (activeIds.delete(e.pointerId)) update();
        };
        el.addEventListener('pointerup', release);
        el.addEventListener('pointercancel', release);
        window.addEventListener('pointerup', release);
        window.addEventListener('pointercancel', release);
        (window.__touchResetters = window.__touchResetters || []).push(() => { activeIds.clear(); activeTouchIds.clear(); update(); });
      }
      (function bindAnalogGasPedal() {
        const gasEl = document.getElementById('t-gas');
        const gasFillEl = document.getElementById('t-gas-fill');
        const gasPctEl = document.getElementById('t-gas-pct');
        if (!gasEl) return;
        const gasPointers = new Map();
        const gasTouches = new Map();
        let cachedGasRect = null;
        let lastGasPctTxt = '';
        const refreshGasRect = () => { cachedGasRect = gasEl.getBoundingClientRect(); };
        window.addEventListener('resize', () => { cachedGasRect = null; });
        const calcGasFromClientY = (clientY) => {
          const r = cachedGasRect || (cachedGasRect = gasEl.getBoundingClientRect());
          if (!r || r.height <= 1) return 1.0;
          const fracFromBottom = THREE.MathUtils.clamp((r.bottom - clientY) / r.height, 0, 1);
          if (fracFromBottom >= 0.80) return 1.0;
          return THREE.MathUtils.clamp(0.06 + (fracFromBottom / 0.80) * 0.94, 0.06, 1.0);
        };
        const syncGasState = () => {
          let maxVal = 0;
          for (const v of gasPointers.values()) if (v > maxVal) maxVal = v;
          for (const v of gasTouches.values()) if (v > maxVal) maxVal = v;
          touchGasAnalog = maxVal;
          gasEl.classList.toggle('active', maxVal > 0);
          if (gasFillEl) gasFillEl.style.transform = `scaleY(${maxVal.toFixed(4)})`;
          if (gasPctEl) {
            const txt = maxVal > 0 ? `${Math.round(maxVal * 100)}%` : 'SLIDE / ACCEL';
            if (txt !== lastGasPctTxt) { lastGasPctTxt = txt; gasPctEl.textContent = txt; }
          }
        };
        gasEl.addEventListener('touchstart', (e) => {
          e.preventDefault();
          initAudio();
          refreshGasRect();
          if (e.changedTouches) {
            for (let i = 0; i < e.changedTouches.length; i++) {
              const t = e.changedTouches[i];
              gasTouches.set(t.identifier, calcGasFromClientY(t.clientY));
            }
          }
          syncGasState();
        }, { passive: false });
        const moveGasTouch = (e) => {
          if (!gasTouches.size || !e.changedTouches) return;
          let updated = false;
          for (let i = 0; i < e.changedTouches.length; i++) {
            const t = e.changedTouches[i];
            if (gasTouches.has(t.identifier)) {
              gasTouches.set(t.identifier, calcGasFromClientY(t.clientY));
              updated = true;
            }
          }
          if (updated) syncGasState();
        };
        const endGasTouch = (e) => {
          let updated = false;
          if (e.changedTouches) {
            for (let i = 0; i < e.changedTouches.length; i++) {
              if (gasTouches.delete(e.changedTouches[i].identifier)) updated = true;
            }
          }
          if ((!e.touches || e.touches.length === 0) && gasTouches.size > 0) {
            gasTouches.clear();
            updated = true;
          }
          if (updated) syncGasState();
        };
        window.addEventListener('touchmove', moveGasTouch, { passive: true });
        window.addEventListener('touchend', endGasTouch, { passive: true });
        window.addEventListener('touchcancel', endGasTouch, { passive: true });
        gasEl.addEventListener('contextmenu', (e) => { e.preventDefault(); });
        gasEl.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          initAudio();
          refreshGasRect();
          gasPointers.set(e.pointerId, calcGasFromClientY(e.clientY));
          syncGasState();
        });
        const moveGasPtr = (e) => {
          if (!gasPointers.has(e.pointerId)) return;
          gasPointers.set(e.pointerId, calcGasFromClientY(e.clientY));
          syncGasState();
        };
        const releaseGas = (e) => {
          if (gasPointers.delete(e.pointerId)) syncGasState();
        };
        window.addEventListener('pointermove', moveGasPtr);
        window.addEventListener('pointerup', releaseGas);
        window.addEventListener('pointercancel', releaseGas);
        window.__resetGasPedal = () => { gasPointers.clear(); gasTouches.clear(); syncGasState(); };
      })();
      bindTouch('t-brake', 'down');
      bindTouch('t-ebrake', 'space');
      bindTouch('t-clutch', 'clutch');
      bindTouch('t-steer-left', 'left');
      bindTouch('t-steer-right', 'right');

      document.addEventListener('contextmenu', (e) => {
        if (!['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) e.preventDefault();
      });
      document.addEventListener('selectstart', (e) => {
        if (!['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) e.preventDefault();
      });

      function bindTapAction(id, fn) {
        const el = document.getElementById(id);
        if (!el) return;
        let lastFire = 0;
        const fire = (e) => {
          if (e) e.preventDefault();
          const now = performance.now();
          if (now - lastFire < 45) return;
          lastFire = now;
          initAudio();
          el.classList.add('active');
          fn();
        };
        el.addEventListener('touchstart', (e) => { e.preventDefault(); }, { passive: false });
        el.addEventListener('contextmenu', (e) => { e.preventDefault(); });
        el.addEventListener('pointerdown', fire);
        const unpress = () => el.classList.remove('active');
        el.addEventListener('pointerup', unpress);
        el.addEventListener('pointercancel', unpress);
        el.addEventListener('pointerleave', unpress);
        el.addEventListener('lostpointercapture', unpress);
        el.addEventListener('touchend', unpress, { passive: true });
        el.addEventListener('touchcancel', unpress, { passive: true });
      }
      const resetAllTouchInputs = () => {
        if (Array.isArray(window.__touchResetters)) window.__touchResetters.forEach(fn => { try { fn(); } catch (_) {} });
        if (typeof window.__resetGasPedal === 'function') window.__resetGasPedal();
      };
      window.addEventListener('blur', resetAllTouchInputs);
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          resetAllTouchInputs();
          if (typeof audioCtx !== 'undefined' && audioCtx && audioCtx.state === 'running') {
            audioCtx.suspend().catch(() => {});
          }
        } else if (typeof audioCtx !== 'undefined' && audioCtx && audioCtx.state === 'suspended' && !isMuted) {
          audioCtx.resume().catch(() => {});
        }
      });
      bindTapAction('t-shift-up', shiftUp);
      bindTapAction('t-shift-down', shiftDown);

      // Control Layout & Visibility Settings
      const touchLayer = document.getElementById('touch-controls-layer');
      const steerGroup = document.getElementById('ctrl-steer-group');
      const pedalGroup = document.getElementById('ctrl-pedal-group');
      const selectCtrlLayout = document.getElementById('select-ctrl-layout');
      const selectTouchUi = document.getElementById('select-touch-ui');

      function applyControlLayout() {
        const layout = selectCtrlLayout.value;
        if (layout === 'left-steer') {
          touchLayer.className = 'absolute bottom-3 left-3 right-3 z-20 flex flex-row justify-between items-end pointer-events-none';
          steerGroup.style.order = '1';
          pedalGroup.style.order = '3';
        } else if (layout === 'right-steer') {
          touchLayer.className = 'absolute bottom-3 left-3 right-3 z-20 flex flex-row justify-between items-end pointer-events-none';
          pedalGroup.style.order = '1';
          steerGroup.style.order = '3';
        } else {
          // center-steer (lift steering cleanly above round tachometer)
          touchLayer.className = 'absolute bottom-40 left-3 right-3 z-20 flex flex-row justify-around items-end pointer-events-none';
          steerGroup.style.order = '2';
          pedalGroup.style.order = '3';
        }
        const _mm = document.getElementById('main-menu-overlay');
        if (_mm && !_mm.classList.contains('hidden')) {
          touchLayer.classList.add('hidden');
          touchLayer.style.display = 'none';
        }
      }
      selectCtrlLayout.addEventListener('change', applyControlLayout);

      const btnMobileUi = document.getElementById('btn-mobile-ui');
      const mobileSteerBtns = document.getElementById('mobile-steer-buttons');
      const btnMobileSteerMode = document.getElementById('btn-mobile-steer-mode');
      const steerWheelWrapEl = document.getElementById('steer-wheel-wrap');
      const isPhoneViewport = () => window.innerWidth <= 860 || (Math.min(window.innerWidth, window.innerHeight) <= 540 && window.innerWidth <= 960);
      const isPortraitPhone = () => window.innerWidth <= 640 || (window.innerWidth < window.innerHeight && window.innerWidth <= 900);
      let mobileManualOverride = null; // null = auto-detect from screen size
      let mobileUiEnabled = isPhoneViewport();
      let mobileSteerStyle = 'buttons'; // 'buttons' | 'joystick' | 'wheel'
      if (mobileUiEnabled) selectTouchUi.value = 'mobile';

      const isTabletViewport = () => {
        const isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
        return isTouch && !isPhoneViewport();
      };
      function syncMobileUiState() {
        const tabletActive = !mobileUiEnabled && isTabletViewport() && (!selectTouchUi || selectTouchUi.value !== 'off');
        document.body.classList.toggle('mobile-ui', mobileUiEnabled);
        document.body.classList.toggle('mobile-portrait', mobileUiEnabled && isPortraitPhone());
        document.body.classList.toggle('tablet-ui', tabletActive);
        if (btnMobileUi) {
          btnMobileUi.classList.toggle('border-orange-500/70', mobileUiEnabled);
          btnMobileUi.classList.toggle('text-orange-300', mobileUiEnabled);
          btnMobileUi.classList.toggle('bg-orange-500/20', mobileUiEnabled);
          btnMobileUi.textContent = mobileUiEnabled ? 'MOBILE: ON' : 'MOBILE';
        }
        const mobileJoyEl = document.getElementById('mobile-steer-joystick');
        if (mobileSteerBtns && steerWheelWrapEl && btnMobileSteerMode) {
          if (mobileUiEnabled) {
            btnMobileSteerMode.classList.remove('hidden');
            const useJoy = mobileSteerStyle === 'joystick';
            const useBtns = mobileSteerStyle === 'buttons';
            const useWheel = mobileSteerStyle === 'wheel';
            if (mobileJoyEl) {
              mobileJoyEl.classList.toggle('hidden', !useJoy);
              mobileJoyEl.classList.toggle('flex', useJoy);
            }
            mobileSteerBtns.classList.toggle('hidden', !useBtns);
            mobileSteerBtns.classList.toggle('flex', useBtns);
            steerWheelWrapEl.classList.toggle('hidden', !useWheel);
            btnMobileSteerMode.textContent = useJoy ? 'ステア: スティック' : (useBtns ? 'ステア: ◀▶' : 'ステア: ハンドル');
            const selStyle = document.getElementById('select-mobile-steer-style');
            if (selStyle && selStyle.value !== mobileSteerStyle) selStyle.value = mobileSteerStyle;
          } else {
            btnMobileSteerMode.classList.add('hidden');
            if (mobileJoyEl) {
              mobileJoyEl.classList.add('hidden');
              mobileJoyEl.classList.remove('flex');
            }
            mobileSteerBtns.classList.add('hidden');
            mobileSteerBtns.classList.remove('flex');
            steerWheelWrapEl.classList.remove('hidden');
          }
        }
      }

      if (btnMobileUi) {
        btnMobileUi.addEventListener('click', () => {
          mobileUiEnabled = !mobileUiEnabled;
          mobileManualOverride = mobileUiEnabled;
          if (mobileUiEnabled) {
            selectTouchUi.value = 'mobile';
            touchLayer.classList.remove('hidden');
          } else if (selectTouchUi.value === 'mobile') {
            selectTouchUi.value = 'on';
          }
          applyTouchVisibility();
        });
      }
      const selMobileSteerStyle = document.getElementById('select-mobile-steer-style');
      if (selMobileSteerStyle) {
        selMobileSteerStyle.addEventListener('change', () => {
          mobileSteerStyle = selMobileSteerStyle.value;
          syncMobileUiState();
        });
      }
      if (btnMobileSteerMode) {
        btnMobileSteerMode.addEventListener('click', () => {
          mobileSteerStyle = mobileSteerStyle === 'joystick' ? 'buttons' : (mobileSteerStyle === 'buttons' ? 'wheel' : 'joystick');
          syncMobileUiState();
        });
      }

      // Virtual Analog Steering Joystick Logic
      let joyActive = false;
      let joySteerVal = 0;
      let joyPointerId = null;
      let joyOriginX = 0;
      let joyOriginY = 0;
      const joyPadEl = document.getElementById('mobile-steer-joystick');
      const joyKnobEl = document.getElementById('joy-knob');
      if (joyPadEl && joyKnobEl) {
        const updateJoy = (clientX, clientY) => {
          const maxTravel = Math.max(54, Math.min(115, joyPadEl.clientWidth * 0.34));
          let dx = clientX - joyOriginX;
          if (Math.abs(dx) > maxTravel) {
            joyOriginX = clientX - Math.sign(dx) * maxTravel;
            dx = clientX - joyOriginX;
          }
          const dy = clientY - joyOriginY;
          const clampedX = Math.max(-maxTravel, Math.min(maxTravel, dx));
          const clampedY = Math.max(-24, Math.min(24, dy));
          const dead = 5;
          const absX = Math.max(0, Math.abs(clampedX) - dead);
          const norm = absX / Math.max(1, maxTravel - dead);
          // Positive steerInput = LEFT (-dx), Negative = RIGHT (+dx)
          joySteerVal = norm > 0 ? -Math.sign(clampedX) * Math.pow(norm, 1.25) : 0;
          joyKnobEl.style.transition = 'none';
          joyKnobEl.style.transform = `translate3d(${clampedX.toFixed(1)}px, ${clampedY.toFixed(1)}px, 0)`;
          joyKnobEl.style.borderColor = norm > 0.05 ? 'rgba(249, 115, 22, 0.95)' : 'rgba(255, 255, 255, 0.6)';
        };
        const resetJoy = (e) => {
          if (e && joyPointerId !== null && e.pointerId !== joyPointerId) return;
          joyActive = false;
          joySteerVal = 0;
          joyPointerId = null;
          joyPadEl.classList.remove('active');
          joyKnobEl.style.transition = 'transform 0.12s cubic-bezier(0.16, 1, 0.3, 1)';
          joyKnobEl.style.transform = 'translate3d(0px, 0px, 0)';
          joyKnobEl.style.borderColor = 'rgba(255, 255, 255, 0.6)';
        };
        let joyTouchId = null;
        joyPadEl.addEventListener('touchstart', (e) => {
          e.preventDefault();
          initAudio();
          const t = e.changedTouches && e.changedTouches[0];
          if (t) {
            joyActive = true;
            joyTouchId = t.identifier;
            joyOriginX = t.clientX;
            joyOriginY = t.clientY;
            joyPadEl.classList.add('active');
            updateJoy(t.clientX, t.clientY);
          }
        }, { passive: false });
        window.addEventListener('touchmove', (e) => {
          if (!joyActive || joyTouchId === null || !e.changedTouches) return;
          for (let i = 0; i < e.changedTouches.length; i++) {
            const t = e.changedTouches[i];
            if (t.identifier === joyTouchId) { updateJoy(t.clientX, t.clientY); break; }
          }
        }, { passive: true });
        const endJoyTouch = (e) => {
          if (joyTouchId === null) return;
          if (e.changedTouches) {
            for (let i = 0; i < e.changedTouches.length; i++) {
              if (e.changedTouches[i].identifier === joyTouchId) {
                joyTouchId = null;
                resetJoy();
                return;
              }
            }
          }
          if (!e.touches || e.touches.length === 0) { joyTouchId = null; resetJoy(); }
        };
        window.addEventListener('touchend', endJoyTouch, { passive: true });
        window.addEventListener('touchcancel', endJoyTouch, { passive: true });
        joyPadEl.addEventListener('contextmenu', (e) => { e.preventDefault(); });
        joyPadEl.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          initAudio();
          joyActive = true;
          joyPointerId = e.pointerId;
          joyOriginX = e.clientX;
          joyOriginY = e.clientY;
          joyPadEl.classList.add('active');
          updateJoy(e.clientX, e.clientY);
        });
        window.addEventListener('pointermove', (e) => {
          if (!joyActive || e.pointerId !== joyPointerId) return;
          updateJoy(e.clientX, e.clientY);
        });
        window.addEventListener('pointerup', resetJoy);
        window.addEventListener('pointercancel', resetJoy);
      }

      function applyTouchVisibility() {
        const _mmEl = document.getElementById('main-menu-overlay'); if (menuActive || (typeof spectateMode !== 'undefined' && spectateMode) || (typeof shutoPoliceWatchMode !== 'undefined' && shutoPoliceWatchMode) || (_mmEl && !_mmEl.classList.contains('hidden'))) {
          touchLayer.classList.add('hidden');
          touchLayer.style.display = 'none';
          syncMobileUiState();
          document.body.classList.remove('hud-non-touch');
          return;
        }
        const mode = selectTouchUi.value;
        const isTouchDevice = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
        if (mode === 'mobile') {
          mobileUiEnabled = true;
          touchLayer.classList.remove('hidden');
        } else if (mode === 'off' || (mode === 'touch' && !isTouchDevice)) {
          if (mode === 'off') mobileUiEnabled = false;
          touchLayer.classList.add('hidden');
        } else {
          mobileUiEnabled = mobileManualOverride !== null ? mobileManualOverride : isPhoneViewport();
          touchLayer.classList.remove('hidden');
        }
        touchLayer.style.display = touchLayer.classList.contains('hidden') ? 'none' : '';
        syncMobileUiState();
        const nonTouchActive = !menuActive && !(typeof spectateMode !== 'undefined' && spectateMode) && !(typeof shutoPoliceWatchMode !== 'undefined' && shutoPoliceWatchMode) && touchLayer.classList.contains('hidden');
        document.body.classList.toggle('hud-non-touch', nonTouchActive);
      }
            let pauseActive = false;
      const pauseModalEl = document.getElementById('pause-menu-modal');
      const btnPauseToggleEl = document.getElementById('btn-pause-toggle');
      const btnPauseResumeEl = document.getElementById('btn-pause-resume');
      const btnInputTouchEl = document.getElementById('btn-input-touch');
      const btnInputKeyboardEl = document.getElementById('btn-input-keyboard');

      function syncInputModeButtons() {
        const isKeyboardOnly = selectTouchUi.value === 'off';
        if (btnInputTouchEl) {
          btnInputTouchEl.className = !isKeyboardOnly
            ? 'hud-btn-accent py-1.5 text-xs font-black rounded'
            : 'hud-btn py-1.5 text-xs font-bold text-slate-300 rounded';
        }
        if (btnInputKeyboardEl) {
          btnInputKeyboardEl.className = isKeyboardOnly
            ? 'hud-btn-accent py-1.5 text-xs font-black rounded'
            : 'hud-btn py-1.5 text-xs font-bold text-slate-300 rounded';
        }
      }
      let pauseStartedAt = 0;
      let builderStartedAt = 0;
      function shiftLapTimersBy(deltaMs) {
        if (!(deltaMs > 0)) return;
        if (state.nurbStartTime > 0) state.nurbStartTime += deltaMs;
        if (typeof customStartTime !== 'undefined' && customStartTime > 0) customState.customStartTime += deltaMs;
        if (state.dragRunning && state.dragStartTime > 0) state.dragStartTime += deltaMs;
      }
      let shutoAutoMode = 'off'; // 'off' | 'safe' | 'overtake' (β14.16: overtake uses police AI brain)
      let shutoAutoPolState = { planLat: 0, routeA: 0, routeB: 0, lastLat: null, vLatSmooth: 0, failLat: 999, failT: 0, commitT: 0, holdT: 0, backupUsed: false, slowStallT: 0, targetLag: 0, status: 'A_FLOW', why: 'A_FLOW' };
      let shutoAutoTargetLat = -3.25;
      let shutoAutoWasActive = false;
      let shutoAutoThrSmooth = 0;
      let shutoAutoSpdSmooth = 0;
      let shutoAutoPrevLat = 0;
      let shutoAutoGoalLane = -3.25;
      let shutoAutoLaneStartLat = -3.25;
      let shutoAutoLaneProg = 1.0;
      let shutoAutoLastDir = 0;
      let shutoAutoLastSwitchMs = 0;
      let shutoAutoLaneCooldown = 0;
      let shutoAutoPlanState = null;
      function syncShutoAutoUi() {
        const box = document.getElementById('pause-shuto-autopilot-box');
        if (box) box.classList.toggle('hidden', activeWorld !== 'shuto');
        const stEl = document.getElementById('pause-shuto-auto-status');
        if (stEl) {
          stEl.textContent = shutoAutoMode === 'safe' ? '安全運転 ON' : (shutoAutoMode === 'overtake' ? '追い越し ON' : 'OFF');
          stEl.className = shutoAutoMode === 'off'
            ? 'mono text-[10px] font-bold text-slate-400 tabular-nums'
            : 'mono text-[10px] font-bold text-slate-200 tabular-nums';
        }
        const mapBtn = [
          ['btn-shuto-auto-off', 'off'],
          ['btn-shuto-auto-safe', 'safe'],
          ['btn-shuto-auto-overtake', 'overtake']
        ];
        if (typeof syncShutoPoliceUi === 'function') syncShutoPoliceUi();
        const fsdViz = document.getElementById('hud-fsd-viz');
        if (fsdViz) fsdViz.classList.toggle('hidden', activeWorld !== 'shuto' || shutoAutoMode === 'off');
        mapBtn.forEach(([id, md]) => {
          const b = document.getElementById(id);
          if (!b) return;
          const active = shutoAutoMode === md;
          b.className = active
            ? 'py-1.5 px-2 rounded-[2px] text-[11px] font-bold border border-white/25 bg-[#1f2735] text-white transition'
            : 'py-1.5 px-2 rounded-[2px] text-[11px] font-bold border border-transparent text-slate-400 hover:text-white transition';
        });
      }
      document.getElementById('btn-shuto-auto-off')?.addEventListener('click', () => { shutoAutoMode = 'off'; syncShutoAutoUi(); });
      document.getElementById('btn-shuto-auto-safe')?.addEventListener('click', () => { shutoAutoMode = 'safe'; syncShutoAutoUi(); });
      document.getElementById('btn-shuto-auto-overtake')?.addEventListener('click', () => { shutoAutoMode = 'overtake'; syncShutoAutoUi(); });

      // === SHUTO POLICE CHASE (Multi-Unit Escalating Dispatch + Wrong-Way Intercept + Night-Only Realistic Headlights) ===

export { keys, cameraMode, userCamFovBase, freeCam, settingsPanel, syncLeftPanelsVisibility, nextTimeOfDay, setTimeOfDay, camFilterMode, getCamFilterLabel, applyCamColorGrade, cycleCamFilter, assistPct, lsdLockPct, absEnabled, tcsEnabled, userManualTcs, speedSteerEnabled, sliderThrottle, touchGasAnalog, togglePill, indTcs, indEbrk, setTcsEnabled, manualTrans, btnMt, hudTransMode, ebrakeAutoClutch, padState, pollGamepad, selectTouchUi, applyControlLayout, isPhoneViewport, mobileManualOverride, mobileUiEnabled, syncMobileUiState, joyActive, joySteerVal, applyTouchVisibility, pauseActive, pauseModalEl, btnPauseToggleEl, btnPauseResumeEl, btnInputTouchEl, btnInputKeyboardEl, syncInputModeButtons, pauseStartedAt, builderStartedAt, shiftLapTimersBy, shutoAutoMode, shutoAutoPolState, shutoAutoTargetLat, shutoAutoWasActive, shutoAutoThrSmooth, shutoAutoSpdSmooth, shutoAutoPrevLat, shutoAutoGoalLane, shutoAutoLaneStartLat, shutoAutoLaneProg, shutoAutoLastDir, shutoAutoLastSwitchMs, shutoAutoLaneCooldown, shutoAutoPlanState, syncShutoAutoUi };
export { setCameraMode };
