import { syncWorldVisibilityAndPanels } from './manager.js';
import { fittings } from './structures.js';
import "../ai/police.js";
import { CAR_PARAMS } from "../physics/tire.js";
import { scene, docksWorldGroup, circuitWorldGroup, tougeWorldGroup, corkscrewWorldGroup, activeWorld, rendererState } from "../graphics/renderer.js";
import { wipCircuitWorldGroup } from "./wip.js";
import { nringWorldGroup } from "./nring.js";
import { jdmGroup } from "../vehicles/factory.js";
import { hatchGroup, coupeGroup, crownGroup } from "../vehicles/truck.js";
import { r33Group } from "../vehicles/compact.js";
import { initAudio } from "../audio/engine.js";
import { setTimeOfDay, setTcsEnabled, selectTouchUi, applyControlLayout, isPhoneViewport, mobileManualOverride, mobileUiEnabled, syncMobileUiState, applyTouchVisibility, pauseActive, pauseModalEl, btnPauseToggleEl, btnPauseResumeEl, btnInputTouchEl, btnInputKeyboardEl, syncInputModeButtons, pauseStartedAt, shiftLapTimersBy, syncShutoAutoUi, inputState } from "../core/input.js";
import { hideRaceFinishOverlay, showRaceFinishOverlay, updateRaceFinishLiveEntries } from "../ai/police.js";
import { state } from "../core/state.js";
import { baylineWorldGroup } from "./bayline.js";
import { shutoWorldGroup } from "./shuto.js";
import { customWorldGroup, builderActive, selectTireEl, liveSettings } from "./custom.js";
import { menuActive, activeGameMode, syncHudVisibilityForMenu, preDriveStage, clearPreDriveOutgoing, menuState } from "../ui/menu.js";
import { mpState } from "../network/multiplayer.js";

export const raceTestState = {
  get wheelDragActive() { return wheelDragActive; }, set wheelDragActive(value) { wheelDragActive = value; },
  get wheelDragPointerId() { return wheelDragPointerId; }, set wheelDragPointerId(value) { wheelDragPointerId = value; },
  get wheelManualDeg() { return wheelManualDeg; }, set wheelManualDeg(value) { wheelManualDeg = value; },
};

const raceTest100WorldGroup = new THREE.Group();
      raceTest100WorldGroup.visible = false;
      scene.add(raceTest100WorldGroup);
      let raceTest100Built = false;
      let raceTest100Active = false;
      let raceTest100Finished = false;
      let raceTest100Clock = 0;
      let raceTest100AiList = [];
      let raceTest100Entries = [];
      const RACE_TEST_100_FINISH_Z = 100.0;

      function buildRaceTest100World() {
        if (raceTest100Built) return;
        raceTest100Built = true;
        // 480m flat asphalt straight (start z=0, finish z=100, cruise runoff to z=440)
        const roadMat = new THREE.MeshStandardMaterial({ color: 0x22262e, roughness: 0.88, metalness: 0.04 });
        const road = new THREE.Mesh(new THREE.PlaneGeometry(24, 480), roadMat);
        road.rotation.x = -Math.PI / 2;
        road.position.set(0, 0, 200);
        raceTest100WorldGroup.add(road);

        // Wide dark ground apron
        const ground = new THREE.Mesh(new THREE.PlaneGeometry(360, 680), new THREE.MeshStandardMaterial({ color: 0x15191f, roughness: 0.96 }));
        ground.rotation.x = -Math.PI / 2;
        ground.position.set(0, -0.05, 200);
        raceTest100WorldGroup.add(ground);

        // Clean lane dividers & start/finish markings
        const lineMat = new THREE.MeshBasicMaterial({ color: 0xd8dee9 });
        [-11.2, 11.2].forEach(lx => {
          const edge = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 480), lineMat);
          edge.rotation.x = -Math.PI / 2;
          edge.position.set(lx, 0.02, 200);
          raceTest100WorldGroup.add(edge);
        });
        for (let lx of [-7.2, -3.6, 0, 3.6, 7.2]) {
          for (let z = -20; z < 420; z += 14) {
            const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 6.0), lineMat);
            dash.rotation.x = -Math.PI / 2;
            dash.position.set(lx, 0.02, z);
            raceTest100WorldGroup.add(dash);
          }
        }
        // Start line (z=0)
        const startLine = new THREE.Mesh(new THREE.PlaneGeometry(22.4, 0.8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
        startLine.rotation.x = -Math.PI / 2;
        startLine.position.set(0, 0.025, 0);
        raceTest100WorldGroup.add(startLine);

        // Checkered finish strip + clean overhead gantry at z=100m
        const blkMat = new THREE.MeshBasicMaterial({ color: 0x0c0e12 });
        const whtMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        for (let xi = 0; xi < 16; xi++) {
          for (let zi = 0; zi < 2; zi++) {
            const sq = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.9), ((xi + zi) % 2 === 0) ? whtMat : blkMat);
            sq.rotation.x = -Math.PI / 2;
            sq.position.set(-10.5 + xi * 1.4, 0.03, RACE_TEST_100_FINISH_Z + (zi - 0.5) * 0.9);
            raceTest100WorldGroup.add(sq);
          }
        }
        const postMat = new THREE.MeshStandardMaterial({ color: 0x333a45, roughness: 0.55, metalness: 0.65 });
        [-12.2, 12.2].forEach(px => {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.55, 6.8, 0.55), postMat);
          post.position.set(px, 3.4, RACE_TEST_100_FINISH_Z);
          raceTest100WorldGroup.add(post);
        });
        const beam = new THREE.Mesh(new THREE.BoxGeometry(25.2, 0.95, 0.55), new THREE.MeshStandardMaterial({ color: 0x11151b, roughness: 0.4, metalness: 0.5 }));
        beam.position.set(0, 6.6, RACE_TEST_100_FINISH_Z);
        raceTest100WorldGroup.add(beam);
        const redTrim = new THREE.Mesh(new THREE.BoxGeometry(25.2, 0.16, 0.58), new THREE.MeshBasicMaterial({ color: 0xe11d2a }));
        redTrim.position.set(0, 6.1, RACE_TEST_100_FINISH_Z);
        raceTest100WorldGroup.add(redTrim);

        const features=fittings(raceTest100WorldGroup);
        for(const side of [-1,1]){
          features.box(11.9*side,.31,200,.25,.62,480,0x5e6974);
          features.box(11.9*side,.56,200,.26,.09,480,0xdde2da);
          features.box(12.2*side,.55,100,.82,1.1,1.15,0x535d64);
          features.box(11.5*side,1.55,100,.4,.4,.5,0x282e38);
        }
        for(const z of [-40,440])features.box(0,.65,z,24,1.3,.5,0xb36d31);
        for(let z=397;z<438;z+=5)features.box(0,.036,z,23,.02,.32,0xe59e47);
        features.build();
        const label=document.createElement('canvas'); label.width=512;label.height=82;
        const g=label.getContext('2d');
        g.fillStyle='#1b2635';g.fillRect(0,0,512,82);
        g.fillStyle='#ffffff';g.font='bold 64px sans-serif';g.textAlign='center';g.fillText('100 m',256,64);
        const sign=new THREE.Mesh(new THREE.PlaneGeometry(5.5,.88),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(label)}));
        sign.position.set(0,6.6,99.69);sign.rotation.y=Math.PI;
        raceTest100WorldGroup.add(sign);
        // Low side concrete barriers
        const wallMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.85 });
        [-12.0, 12.0].forEach(wx => {
          const w = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.95, 480), wallMat);
          w.position.set(wx, 0.475, 200);
          raceTest100WorldGroup.add(w);
        });
      }

      function clearRaceTest100Ai() {
        while (raceTest100AiList.length) {
          const a = raceTest100AiList.pop();
          if (a.mesh) raceTest100WorldGroup.remove(a.mesh);
        }
      }

      function stopRaceTest100() {
        raceTest100Active = false;
        raceTest100Finished = false;
        clearRaceTest100Ai();
        raceTest100WorldGroup.visible = false;
      }

      function startRaceTest100() {
        buildRaceTest100World();
        clearRaceTest100Ai();
        hideRaceFinishOverlay();
        if (typeof clearPreDriveOutgoing === 'function') clearPreDriveOutgoing();
        if (typeof preDriveStage !== 'undefined') { preDriveStage.active = false; preDriveStage.pendingLaunch = null; }
        menuState.menuActive = false;
        menuState.activeGameMode = 'race';
        rendererState.activeWorld = 'test100';
        raceTest100Active = true;
        raceTest100Finished = false;
        raceTest100Clock = 0;

        syncWorldVisibilityAndPanels('test100');
        // Hide all other worlds cleanly
        [docksWorldGroup, circuitWorldGroup, tougeWorldGroup, nringWorldGroup].forEach(g => { if (g) g.visible = false; });
        if (typeof corkscrewWorldGroup !== 'undefined') corkscrewWorldGroup.visible = false;
        if (typeof wipCircuitWorldGroup !== 'undefined') wipCircuitWorldGroup.visible = false;
        if (typeof baylineWorldGroup !== 'undefined') baylineWorldGroup.visible = false;
        if (typeof shutoWorldGroup !== 'undefined') shutoWorldGroup.visible = false;
        if (typeof customWorldGroup !== 'undefined') customWorldGroup.visible = false;
        raceTest100WorldGroup.visible = true;
        if (typeof setTimeOfDay === 'function') setTimeOfDay('dusk');
        if (typeof syncHudVisibilityForMenu === 'function') syncHudVisibilityForMenu();

        // Player starts from true standing start (x=0, z=0, 0 km/h) for a proper 100m sprint!
        state.x = 0; state.y = 0; state.z = 0; state.yaw = 0;
        state.vx = 0; state.vz = 0.0; state.yawRate = 0; state.steerAngle = 0;
        if (selectTireEl) { selectTireEl.value = 'street'; liveSettings.tireCompound = 'street'; }
        if (typeof setTcsEnabled === 'function') setTcsEnabled(true);

        // Spawn 5 staggered AI rivals across lanes (some faster than player, some slower so RACING->FINISH flashes live!)
        const pool = [
          { name: 'R33 GT-R',     src: typeof r33Group   !== 'undefined' ? r33Group   : null, x: -5.4, v0: 0.0, acc: 8.6, vMax: 46.0 },
          { name: 'JDM COUPE',    src: typeof jdmGroup   !== 'undefined' ? jdmGroup   : null, x:  5.4, v0: 0.0, acc: 7.4, vMax: 42.0 },
          { name: 'COUPE 2.0FR',  src: typeof coupeGroup !== 'undefined' ? coupeGroup : null, x: -3.6, v0: 0.0, acc: 5.5, vMax: 35.0 },
          { name: 'HOT HATCH',    src: typeof hatchGroup !== 'undefined' ? hatchGroup : null, x:  9.0, v0: 0.0, acc: 4.3, vMax: 30.0 },
          { name: 'CROWN SEDAN',  src: typeof crownGroup !== 'undefined' ? crownGroup : null, x: -9.0, v0: 0.0, acc: 3.3, vMax: 25.0 }
        ];
        const playerEntry = { name: 'YOU', isPlayer: true, finished: false, time: 0, remM: RACE_TEST_100_FINISH_Z, _flashed: false };
        raceTest100Entries = [playerEntry];
        pool.forEach((cfg) => {
          const mesh = cfg.src ? cfg.src.clone(true) : new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.3, 4.2), new THREE.MeshStandardMaterial({ color: 0x999999 }));
          mesh.visible = true;
          mesh.position.set(cfg.x, 0, 0);
          mesh.rotation.set(0, 0, 0);
          raceTest100WorldGroup.add(mesh);
          const entry = { name: cfg.name, isPlayer: false, finished: false, time: 0, remM: RACE_TEST_100_FINISH_Z, _flashed: false };
          raceTest100Entries.push(entry);
          raceTest100AiList.push({ mesh, x: cfg.x, z: 0, v: cfg.v0, acc: cfg.acc, vMax: cfg.vMax, entry });
        });
      }

      function stepRaceTest100(dt) {
        if (!raceTest100Active || activeWorld !== 'test100') return;
        raceTest100Clock += dt;
        // Advance AI rivals smoothly down the straight
        for (let i = 0; i < raceTest100AiList.length; i++) {
          const a = raceTest100AiList[i];
          a.v = Math.min(a.vMax, a.v + a.acc * dt);
          a.z += a.v * dt;
          a.mesh.position.set(a.x, 0, a.z);
          a.entry.remM = Math.max(0, RACE_TEST_100_FINISH_Z - a.z);
          if (!a.entry.finished && a.z >= RACE_TEST_100_FINISH_Z) {
            a.entry.finished = true;
            a.entry.time = raceTest100Clock;
          }
        }
        // Check player finish
        const pEntry = raceTest100Entries[0];
        if (pEntry) {
          pEntry.remM = Math.max(0, RACE_TEST_100_FINISH_Z - state.z);
          if (!raceTest100Finished && raceTest100Clock > 0.6 && Math.abs(state.x)<=11.2 && state.z >= RACE_TEST_100_FINISH_Z) {
            raceTest100Finished = true;
            pEntry.finished = true;
            pEntry.time = raceTest100Clock;
            showRaceFinishOverlay('100M FINISH TEST', raceTest100Entries);
          }
        }
        // Post-finish smooth auto-drive straight cruise (no wall crash!)
        if (raceTest100Finished) {
          state.vx *= Math.exp(-6.0 * dt);
          state.yawRate *= Math.exp(-8.0 * dt);
          state.yaw *= Math.exp(-4.0 * dt);
          state.vz = state.vz + (24.0 - state.vz) * Math.min(1, dt * 1.4);
          updateRaceFinishLiveEntries(raceTest100Entries);
        }
      }

      function openPauseMenu() {
        if (!pauseActive) inputState.pauseStartedAt = performance.now();
        inputState.pauseActive = true;
        if (pauseModalEl) pauseModalEl.classList.remove('hidden');
        const pmTitle = document.getElementById('pause-menu-title');
        if (pmTitle) pmTitle.textContent = (typeof mpState !== 'undefined' && mpState.active) ? 'MENU (オンライン進行中)' : 'PAUSED';
        syncInputModeButtons();
        syncShutoAutoUi();
      }
      function closePauseMenu() {
        if (pauseActive && pauseStartedAt > 0) {
          shiftLapTimersBy(performance.now() - pauseStartedAt);
          inputState.pauseStartedAt = 0;
        }
        inputState.pauseActive = false;
        if (pauseModalEl) pauseModalEl.classList.add('hidden');
      }
      if (btnPauseToggleEl) btnPauseToggleEl.addEventListener('click', () => pauseActive ? closePauseMenu() : openPauseMenu());
      if (btnPauseResumeEl) btnPauseResumeEl.addEventListener('click', closePauseMenu);
      if (pauseModalEl) {
        pauseModalEl.addEventListener('click', (e) => { if (e.target === pauseModalEl) closePauseMenu(); });
      }
      if (btnInputTouchEl) {
        btnInputTouchEl.addEventListener('click', () => {
          inputState.mobileManualOverride = null;
          const phone = isPhoneViewport();
          selectTouchUi.value = phone ? 'mobile' : 'on';
          applyTouchVisibility();
          syncInputModeButtons();
        });
      }
      if (btnInputKeyboardEl) {
        btnInputKeyboardEl.addEventListener('click', () => {
          inputState.mobileManualOverride = false;
          selectTouchUi.value = 'off';
          applyTouchVisibility();
          syncInputModeButtons();
        });
      }
      window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          if (typeof builderActive !== 'undefined' && builderActive) return;
          if (typeof menuActive !== 'undefined' && menuActive) return;
          pauseActive ? closePauseMenu() : openPauseMenu();
        }
      });
      // Auto-close pause menu when picking a course, main menu, setup, or custom builder
      ['btn-open-menu', 'btn-tuning-toggle', 'btn-warp-docks', 'btn-warp-drag', 'btn-warp-circuit', 'btn-warp-bayline', 'btn-warp-nring', 'btn-open-builder', 'btn-reset'].forEach((bid) => {
        const b = document.getElementById(bid);
        if (b) b.addEventListener('click', closePauseMenu);
      });
      syncInputModeButtons();

      selectTouchUi.addEventListener('change', () => {
        if (selectTouchUi.value === 'mobile') inputState.mobileManualOverride = true;
        else if (selectTouchUi.value === 'on' || selectTouchUi.value === 'off') inputState.mobileManualOverride = false;
        applyTouchVisibility();
      });
      function onViewportResizeMobileCheck() {
        if (mobileManualOverride === null && selectTouchUi.value !== 'off') {
          const phone = isPhoneViewport();
          inputState.mobileUiEnabled = phone;
          selectTouchUi.value = phone ? 'mobile' : 'on';
          applyTouchVisibility();
        } else {
          syncMobileUiState();
        }
      }
      window.addEventListener('resize', onViewportResizeMobileCheck);
      window.addEventListener('orientationchange', onViewportResizeMobileCheck);
      applyControlLayout();
      applyTouchVisibility();

      // Interactive Steering Wheel Drag Logic (Multi-turn up to +-450 deg)
      const steerWheelWrap = document.getElementById('steer-wheel-wrap');
      const steerWheelSvg = document.getElementById('steer-wheel-svg');
      const steerAngleReadout = document.getElementById('steer-angle-readout');
      let wheelDragActive = false;
      let wheelDragPointerId = null;
      let wheelLastPtrAngle = 0;
      let wheelManualDeg = 0; // -450 to +450 (negative = left turn / CCW, positive = right turn / CW)

      function getPointerAngleDeg(clientX, clientY) {
        const rect = steerWheelWrap.getBoundingClientRect();
        const cx = rect.left + rect.width * 0.5;
        const cy = rect.top + rect.height * 0.5;
        return Math.atan2(clientY - cy, clientX - cx) * (180 / Math.PI);
      }

      let wheelDragTouchId = null;
      const startWheelDragAt = (clientX, clientY) => {
        initAudio();
        wheelDragActive = true;
        wheelLastPtrAngle = getPointerAngleDeg(clientX, clientY);
        wheelManualDeg = -(state.steerAngle / CAR_PARAMS.maxSteer) * 450;
      };
      const moveWheelDragAt = (clientX, clientY) => {
        const ang = getPointerAngleDeg(clientX, clientY);
        let delta = ang - wheelLastPtrAngle;
        if (delta > 180) delta -= 360;
        if (delta < -180) delta += 360;
        wheelLastPtrAngle = ang;
        wheelManualDeg = THREE.MathUtils.clamp(wheelManualDeg + delta, -450, 450);
      };
      steerWheelWrap.addEventListener('touchstart', (e) => {
        if (document.body.classList.contains('tablet-ui')) return;
        e.preventDefault();
        const t = e.changedTouches && e.changedTouches[0];
        if (t) {
          wheelDragTouchId = t.identifier;
          startWheelDragAt(t.clientX, t.clientY);
        }
      }, { passive: false });
      window.addEventListener('touchmove', (e) => {
        if (!wheelDragActive || wheelDragTouchId === null || !e.changedTouches) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.identifier === wheelDragTouchId) { moveWheelDragAt(t.clientX, t.clientY); break; }
        }
      }, { passive: true });
      const endWheelTouch = (e) => {
        if (wheelDragTouchId === null) return;
        if (e.changedTouches) {
          for (let i = 0; i < e.changedTouches.length; i++) {
            if (e.changedTouches[i].identifier === wheelDragTouchId) {
              wheelDragTouchId = null;
              wheelDragActive = false;
              return;
            }
          }
        }
        if (!e.touches || e.touches.length === 0) { wheelDragTouchId = null; wheelDragActive = false; }
      };
      window.addEventListener('touchend', endWheelTouch, { passive: true });
      window.addEventListener('touchcancel', endWheelTouch, { passive: true });
      steerWheelWrap.addEventListener('contextmenu', (e) => { e.preventDefault(); });

      steerWheelWrap.addEventListener('pointerdown', (e) => {
        if (document.body.classList.contains('tablet-ui')) return;
        e.preventDefault();
        wheelDragPointerId = e.pointerId;
        startWheelDragAt(e.clientX, e.clientY);
      });

      window.addEventListener('pointermove', (e) => {
        if (!wheelDragActive || e.pointerId !== wheelDragPointerId) return;
        moveWheelDragAt(e.clientX, e.clientY);
      });

      function endWheelDrag(e) {
        if (!wheelDragActive || (e && e.pointerId !== undefined && e.pointerId !== wheelDragPointerId)) return;
        wheelDragActive = false;
        wheelDragPointerId = null;
      }
      window.addEventListener('pointerup', endWheelDrag);
      window.addEventListener('pointercancel', endWheelDrag);

      // ============================================================
      // 7. VEHICLE DYNAMICS STATE & PHYSICS STEP
      // ============================================================

export { raceTest100WorldGroup, stopRaceTest100, startRaceTest100, stepRaceTest100, openPauseMenu, closePauseMenu, steerWheelSvg, steerAngleReadout, wheelDragActive, wheelDragPointerId, wheelManualDeg };
