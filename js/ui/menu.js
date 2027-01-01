import "../graphics/drone.js";
import { liveSetup, CAR_PARAMS } from "../physics/tire.js";
import { powerMode, renderer, scene, timeOfDay, skyDomeMesh, rebuildEnvMap, valleyMistMesh, camera, docksWorldGroup, circuitWorldGroup, tougeWorldGroup, corkscrewWorldGroup, showcaseWorldGroup, activeWorld, rendererState } from "../graphics/renderer.js";
import { hemiLight, sunLight } from "../tracks/yard.js";
import { circuitNodes } from "../tracks/circuit.js";
import { tougeNodes } from "../tracks/touge.js";
import { wipCircuitWorldGroup, warpToWipCircuit } from "../tracks/wip.js";
import { NRING_DATA, nringWorldGroup, nringAiCount, nringBuilt, nringState } from "../tracks/nring.js";
import { carRoot, jdmGroup, jdmPaintMatRef, keiPaintMatRef, r33PaintMatRef, factoryState } from "../vehicles/factory.js";
import { keiGroup } from "../vehicles/coupe.js";
import { hatchGroup, coupeGroup, crownGroup, mitsuIGroup, wagonrGroup } from "../vehicles/truck.js";
import { CAR_CAD_BLUEPRINTS, r33Group } from "../vehicles/compact.js";
import { cc0Group, cc0Loaded, selectCarEl } from "../vehicles/cad.js";
import { clearTireEffects } from "../graphics/effects.js";
import { initAudio, playShiftClunk, playImpactSound } from "../audio/engine.js";
import { nextTimeOfDay, setTimeOfDay, camFilterMode, getCamFilterLabel, applyCamColorGrade, cycleCamFilter, assistPct, lsdLockPct, tcsEnabled, userManualTcs, setTcsEnabled, manualTrans, btnMt, hudTransMode, applyTouchVisibility, pauseActive, inputState } from "../core/input.js";
import { shutoPoliceActive, shutoPoliceWatchMode, shutoPoliceWatchCamIdx, shutoPoliceWatchTime, shutoPoliceWatchMeterVisible, _pwCamPos, shutoPoliceUnits, shutoPoliceCruising, shutoPoliceIntroActive, startShutoPoliceIntro, shutoPoliceModeGoalSec, getPoliceEndlessBest, stopPoliceSiren, toggleShutoPoliceChase, makePatrol15, prepare15, policeState } from "../ai/police.js";
import { startRaceTest100, closePauseMenu } from "../tracks/raceTest.js";
import { state, showCourseToast, resetDynamicState, warpToDragStart, BAYLINE_DATA } from "../core/state.js";
import { baylineWorldGroup } from "../tracks/bayline.js";
import { SHUTO_MAP } from "../tracks/expressway.js";
import { shutoWorldGroup, shutoRoadObj, shutoQueryHint, shutoTrafficCars, shutoState } from "../tracks/shuto.js";
import { lastShutoSpawnId, warpToShutoAsync, warpToShuto, switchToDocks, spawnState } from "../tracks/spawn.js";
import { spots as r10Spots } from '../tracks/r10/road.js';
import { outline } from '../tracks/r10/outline.js';
import { routeGroup } from '../tracks/r10/world.js';
import { warpToR10, warpToDriftCircuit, runWithLoadingScreen, warpToNring } from "../tracks/manager.js";
import { customWorldGroup, customNodes, openCourseBuilder, clearDragTreeTimers, resetCar, selectTireEl, liveSettings, userManualTire, setupCacheVersion, customState } from "../tracks/custom.js";
import { nringRaceClass, navigationState } from "./navigation.js";
import { SHUTO_RACE_ROUTES, startShutoRace, raceTotalLaps, startNringRace, startNringWatch, raceState } from "../modes/race.js";
import { spatialWarpPending, hudState } from "./hud.js";
import { openTuningDrawer } from "./settings.js";
import { clearAllInputs } from "../graphics/camera.js";
import { applyPowerMode } from "../core/telemetry.js";
import { mpState, mpScanPublicRooms, renderMpLobbyView, mpPushProfileUpdate } from "../network/multiplayer.js";

export const menuState = {
  get menuActive() { return menuActive; }, set menuActive(value) { menuActive = value; },
  get activeGameMode() { return activeGameMode; }, set activeGameMode(value) { activeGameMode = value; },
  get selectedMenuCourse() { return selectedMenuCourse; }, set selectedMenuCourse(value) { selectedMenuCourse = value; },
  get menuOrbitAngle() { return menuOrbitAngle; }, set menuOrbitAngle(value) { menuOrbitAngle = value; },
  get menuSubMode() { return menuSubMode; }, set menuSubMode(value) { menuSubMode = value; },
  get handlingStyle() { return handlingStyle; }, set handlingStyle(value) { handlingStyle = value; },
  get carStudioOpen() { return carStudioOpen; }, set carStudioOpen(value) { carStudioOpen = value; },
};

var menuActive = true;
      let activeGameMode = 'drift'; // 'drift' | 'timeattack'
      let selectedMenuCourse = 'docks';
      let menuOrbitAngle = 0.58;

      const MENU_REGISTRY = {
        modes: [
          {
            id: 'drive',
            num: '01',
            label: 'DRIVE',
            jp: 'ドライブ',
            allowedCourses: ['r10', 'shuto', 'nring', 'docks', 'custom'],
            defaultCourse: 'shuto'
          },
          {
            id: 'drift',
            num: '02',
            label: 'DRIFT',
            jp: 'ドリフト',
            allowedCourses: ['docks', 'drag', 'circuit', 'custom'],
            defaultCourse: 'docks'
          },
          {
            id: 'timeattack',
            num: '03',
            label: 'TIME ATTACK',
            jp: 'タイムアタック',
            allowedCourses: ['nring', 'shuto', 'circuit', 'custom'],
            defaultCourse: 'nring'
          },
          {
            id: 'setting',
            num: '04',
            label: 'SETTING',
            jp: 'セッティング',
            allowedCourses: ['docks', 'drag', 'circuit', 'nring', 'shuto', 'custom'],
            defaultCourse: 'shuto'
          }
        ],
        courses: {
          docks:   { id: 'docks',   num: '01', name: 'Docks Container Yard',    jp: '埠頭コンテナヤード',         spec: '800 x 800 m',   warp: () => { switchToDocks(); resetCar(); } },
          drag:    { id: 'drag',    num: '02', name: 'Harbor Drag Strip',       jp: '港湾ドラッグコース',         spec: '1,000 m',  warp: () => { switchToDocks(); warpToDragStart(); } },
          circuit: { id: 'circuit', num: '03', name: 'Ebisu-Style Drift Park',  jp: '専用ドリフトコース',         spec: '1.42 km',       warp: () => { warpToDriftCircuit(); } },
          nring:   { id: 'nring',   num: '05', name: 'Nyürünyürüring North Loop',jp: 'ニュルニュルブリンク北コース', spec: '20.75 km',      warp: () => { warpToNring(); } },
          r10:     { id: 'r10',     num: '08', name: 'KAGOSHIMA ROUTE 10',       jp: '国道10号（加治木〜鹿児島）', spec: '23.8 km', warp: warpToR10 },
          shuto:   { id: 'shuto',   num: '06', name: 'UMOU EXPRESSWAY',          jp: '羽毛高速 (湾岸JCT・ウモウPA)', spec: '20.18 km',      warp: () => { warpToShuto(); } },
          corkscrew: { id: 'corkscrew', num: '07', name: 'WIP Original Circuit',   jp: '制作中サーキット (仮)',       spec: '5.16 km / 吊橋・カルッセル・いろは・山頂稜線', warp: () => { warpToWipCircuit(); } },
          custom:  { id: 'custom',  num: '06', name: 'Custom Track Studio',     jp: 'コース自作モード',         spec: 'Spline / Bank / Elev', warp: () => { openCourseBuilder(); } }
        },
        quickOptions: [
          {
            id: 'car',
            label: 'VEHICLE',
            targetSelectId: 'select-car',
            options: [
              { value: 'r33', label: 'BNL R33', code: 'BNL R33 WIDEBODY', spec: '2,568 CC TWIN-TURBO I6 / 1,540 KG / AWD' },
              { value: 'jdm', label: 'JDM Coupe', code: 'JDM DRIFT COUPE', spec: '1,998 CC TURBO / 1,280 KG' },
              { value: 'cc0', label: 'Sports', code: 'CAR CONCEPT', spec: '2,400 CC / 1,280 KG' },
              { value: 'hatch', label: 'スポーツハッチ', code: 'STREET HATCH 2.0', spec: '1,998 CC NA 170 PS / 1,240 KG / FF' },
              { value: 'coupe', label: 'ライトウェイトクーペ', code: 'LIGHTWEIGHT FR COUPE', spec: '1,998 CC NA 185 PS / 1,220 KG / FR' },
              { value: 'crown', label: 'クラウン風セダン', code: 'CLASSIC CROWN SEDAN', spec: '2,499 CC I6/V6 NA 203 PS / 1,520 KG / FR' },
              { value: 'mitsu_i', label: '三菱 i (純正)', code: 'MITSUBISHI i (HA1W)', spec: '659 CC 3B20 TURBO 64 PS / 900 KG / MR' },
              { value: 'mitsu_i_cup', label: '三菱 i-CUP', code: 'MITSUBISHI i-CUP SPEC', spec: '659 CC 3B20 TUNED 150 PS / 880 KG / MR' },
              { value: 'wagonr_custom', label: '超カスタム ワゴンR 旧型', code: 'CUSTOM WAGON R (CT/MC)', spec: '658 CC K6A HIGH-BOOST 165 PS / 820 KG / 4WD' },
              { value: 'kei', label: '軽トラ', code: 'KEI TRUCK DRIFT', spec: '658 CC NA / 760 KG' }
            ]
          },
          {
            id: 'tire',
            label: 'TIRE',
            targetSelectId: 'select-tire',
            options: [
              { value: 'drift', label: 'Drift' },
              { value: 'street', label: 'Street' },
              { value: 'semislick', label: 'Slick' }
            ]
          },
          {
            id: 'drive',
            label: 'DRIVE',
            targetSelectId: 'select-drive',
            options: [
              { value: 'awd', label: '4WD' },
              { value: 'rwd', label: 'FR' },
              { value: 'fwd', label: 'FF' }
            ]
          }
        ],
        extraActions: [
          { id: 'verify', label: 'PHYSICS & AUDIO VERIFY', onClick: () => document.getElementById('btn-verify').click() },
          { id: 'mute',   label: 'SOUND TOGGLE', onClick: () => document.getElementById('btn-mute').click() }
        ]
      };

      function syncHudVisibilityForMenu() {
        if (menuActive && typeof clearDragTreeTimers === 'function') clearDragTreeTimers();
        document.body.classList.toggle('menu-active', !!menuActive);
        const _isPwActive = !menuActive && (typeof shutoPoliceWatchMode !== 'undefined' && shutoPoliceWatchMode);
        document.body.classList.toggle('police-watch-active', _isPwActive);
        document.body.classList.toggle('police-watch-hide-meter', _isPwActive && (typeof shutoPoliceWatchMeterVisible !== 'undefined' && !shutoPoliceWatchMeterVisible));
        const hideIds = ['hud-top-left', 'hud-top-right', 'tacho-cluster', 'touch-controls-layer', 'rearview-mirror-hud'];
        hideIds.forEach(id => {
          const el = document.getElementById(id);
          if (!el) return;
          const _hideInPw = _isPwActive && id !== 'tacho-cluster';
          const _hideMeter = _isPwActive && id === 'tacho-cluster' && (typeof shutoPoliceWatchMeterVisible !== 'undefined' && !shutoPoliceWatchMeterVisible);
          if (menuActive || _hideInPw || _hideMeter) {
            el.classList.add('hidden');
            el.style.display = 'none';
          } else {
            el.classList.remove('hidden');
            el.style.display = '';
          }
        });
        if (_isPwActive) {
          ['hud-police-alert', 'hud-fsd-viz', 'nring-mode-hud', 'proximity-radar-wrap'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.classList.add('hidden');
          });
        }
        const _pwBarEl = document.getElementById('hud-police-watch');
        if (_pwBarEl) _pwBarEl.classList.toggle('hidden', !_isPwActive);
        const menuEl = document.getElementById('main-menu-overlay');
        if (menuEl) menuEl.classList.toggle('hidden', !menuActive || (typeof preDriveStage !== 'undefined' && preDriveStage.active));
        const pdEl = document.getElementById('pre-drive-overlay');
        if (pdEl) pdEl.classList.toggle('hidden', !(menuActive && typeof preDriveStage !== 'undefined' && preDriveStage.active));
        if (!menuActive && typeof applyTouchVisibility === 'function') applyTouchVisibility();

        const modePill = document.getElementById('hud-mode-pill');
        const scoreCard = document.getElementById('score-card');
        if (modePill) modePill.classList.toggle('hidden', _isPwActive || activeGameMode !== 'timeattack');
        document.body.classList.toggle('timeattack-active', !_isPwActive && activeGameMode === 'timeattack');
        if (scoreCard) scoreCard.classList.toggle('hidden', _isPwActive || activeGameMode === 'timeattack' || activeGameMode === 'race' || activeGameMode === 'watch');

        if (menuActive) {
          if (typeof preDriveStage !== 'undefined' && !preDriveStage.inAir && state.y > 0.5) state.y = 0;
          showcaseWorldGroup.visible = true;
          showcaseWorldGroup.position.set(state.x, 0, state.z);
          if (typeof carRoot !== 'undefined') carRoot.visible = true;
          docksWorldGroup.visible = false;
          circuitWorldGroup.visible = false;
          tougeWorldGroup.visible = false;
        if (typeof corkscrewWorldGroup !== 'undefined') corkscrewWorldGroup.visible = false;
        if (typeof wipCircuitWorldGroup !== 'undefined') wipCircuitWorldGroup.visible = false;
        if (typeof baylineWorldGroup !== 'undefined') baylineWorldGroup.visible = false;
          nringWorldGroup.visible = false;
          if (typeof customWorldGroup !== 'undefined') customWorldGroup.visible = false;
          if (typeof baylineWorldGroup !== 'undefined') baylineWorldGroup.visible = false;
          if (typeof shutoWorldGroup !== 'undefined') shutoWorldGroup.visible = false;
          routeGroup.visible = false;
          skyDomeMesh.visible = false;
          valleyMistMesh.visible = false;
          scene.background.setHex(0x0b0e13);
          scene.fog.color.setHex(0x141821);
          scene.fog.density = 0.00015;
          hemiLight.color.setHex(0xdbe4f0);
          hemiLight.groundColor.setHex(0x1e2430);
          hemiLight.intensity = 0.34;
          sunLight.color.setHex(0xfffaf2);
          sunLight.intensity = 1.08;
          renderer.toneMappingExposure = 1.06;
          rebuildEnvMap('studio');
          if (typeof applyCamColorGrade === 'function') applyCamColorGrade();
        } else {
          showcaseWorldGroup.visible = false;
          routeGroup.visible = activeWorld === 'r10';
          skyDomeMesh.visible = true;
          valleyMistMesh.visible = (powerMode !== 'ultra' && (activeWorld === 'touge' || activeWorld === 'nring'));
          if (typeof setTimeOfDay === 'function') setTimeOfDay(timeOfDay);
          if (typeof applyCamColorGrade === 'function') applyCamColorGrade();
        }
      }

      let menuSubMode = null; // null | 'timeattack' | 'race' | 'drift'
      const menuPrimaryEl = document.getElementById('menu-primary-view');
      const menuCourseEl = document.getElementById('menu-course-view');
      const menuCardTitleEl = document.getElementById('menu-card-title');
      const btnMenuBackEl = document.getElementById('btn-menu-back');
      const menuSubModalEl = document.getElementById('menu-submodal');
      const menuSubModalTitleEl = document.getElementById('menu-submodal-title');
      const menuSubModalBodyEl = document.getElementById('menu-submodal-body');


      function launchShutoPoliceChase(goalSec, chosenTod) {
              policeState.shutoPoliceModeGoalSec = goalSec;
              if (typeof clearPreDriveOutgoing === 'function') clearPreDriveOutgoing();
              if (typeof preDriveStage !== 'undefined') { preDriveStage.active = false; preDriveStage.pendingLaunch = null; }
              menuActive = false;
              activeGameMode = 'drive';
              selectedMenuCourse = 'shuto';
              menuSubMode = null;
              if (selectTireEl) {
                const autoT = handlingStyle === 'slide' ? 'drift' : 'street';
                selectTireEl.value = autoT;
                liveSettings.tireCompound = autoT;
              }
              if (typeof setTcsEnabled === 'function') {
                setTcsEnabled(handlingStyle !== 'slide');
              }
              if (menuOverlayEl) menuOverlayEl.classList.add('hidden');
              runWithLoadingScreen(
                goalSec > 0 ? ('POLICE CHASE // ' + goalSec + 's') : 'POLICE CHASE // ENDLESS',
                '羽毛高速・湾岸線を準備中...',
                '高速隊パトカー・交通流を展開中...',
                async (onStep) => {
                  await warpToShutoAsync('wangan', onStep);
                  if (typeof setTimeOfDay === 'function') setTimeOfDay(chosenTod);
                  menuActive = false;
                  if (typeof syncHudVisibilityForMenu === 'function') syncHudVisibilityForMenu();
                  try {
                    if (typeof shutoTrafficCars !== 'undefined' && shutoTrafficCars.length && typeof shutoRoadObj !== 'undefined' && shutoRoadObj) {
                      const qP = shutoRoadObj.query(state.x, state.z, shutoQueryHint, state.y);
                      const segName = (qP && qP.seg) ? qP.seg : 'wangan';
                      const arr = shutoRoadObj.nodes[segName];
                      if (qP && arr && arr.length > 40) {
                        const N_tr = arr.length;
                        const laneOffsets = [-3.6, 0, 3.6];
                        const count = Math.min(18, shutoTrafficCars.length);
                        for (let ti = 0; ti < count; ti++) {
                          const tc = shutoTrafficCars[ti];
                          tc.seg = segName;
                          const offNodes = 7 + ti * 5 + (ti % 3) * 2;
                          tc.nodeF = (qP.i + offNodes) % N_tr;
                          const lo = laneOffsets[(ti + (ti >> 1)) % laneOffsets.length];
                          tc.laneOff = lo;
                          tc.targetLaneOff = lo;
                          tc.speedMps = 22 + (ti % 3) * 6;
                          tc.baseSpeed = tc.speedMps;
                          tc.hitTimer = 0; tc.hitLat = 0; tc.hitYaw = 0; tc.hitLatVel = 0;
                        }
                      }
                    }
                  } catch (_) {}
                  toggleShutoPoliceChase(true);
                  startShutoPoliceIntro(goalSec);
                }
              );
      }

      function launchBenchTestMode(seed) {
        const useSeed = Number.isFinite(Number(seed)) ? (Number(seed) >>> 0) : 42;
        const startIdx = 40;
        const startLat = 0.0;
        const startSpd = 22.0; // 79.2 km/h rolling start (matches bench_player_phys_dense_main.js)
        const targetCount = 90;
        if (typeof clearPreDriveOutgoing === 'function') clearPreDriveOutgoing();
        if (typeof preDriveStage !== 'undefined') { preDriveStage.active = false; preDriveStage.pendingLaunch = null; }
        menuActive = false;
        activeGameMode = 'drive';
        handlingStyle = 'grip';
        selectedMenuCourse = 'shuto';
        menuSubMode = null;
        if (typeof setTransmissionMode === 'function') setTransmissionMode(false);
        if (typeof selectTireEl !== 'undefined' && selectTireEl && (!userManualTire || selectTireEl.value === 'drift')) {
          selectTireEl.value = 'street';
          if (typeof liveSettings !== 'undefined' && liveSettings) liveSettings.tireCompound = 'street';
        }
        if (!userManualTcs && typeof setTcsEnabled === 'function') {
          setTcsEnabled(activeGameMode !== 'drift' && handlingStyle !== 'slide');
        }
        if (menuSubModalEl) menuSubModalEl.classList.add('hidden');
        if (menuOverlayEl) menuOverlayEl.classList.add('hidden');
        window.__benchTestState = {
          active: true,
          seed: useSeed,
          seg: 'main',
          startIdx,
          startLat,
          startSpd,
          trafficCount: targetCount
        };
        runWithLoadingScreen(
          'BENCH TEST // SEED ' + useSeed,
          '首都高 main 12km 試験条件を準備中...',
          '固定シード交通90台・ローリングスタート配置中...',
          async (onStep) => {
            await warpToShutoAsync('pa1', onStep);
            if (typeof shutoPoliceActive !== 'undefined' && shutoPoliceActive && typeof toggleShutoPoliceChase === 'function') {
              toggleShutoPoliceChase(false);
            }
            const mainArr = (typeof shutoRoadObj !== 'undefined' && shutoRoadObj && shutoRoadObj.nodes) ? shutoRoadObj.nodes.main : null;
            if (mainArr && mainArr.length > startIdx) {
              const N = mainArr.length;
              const p = mainArr[startIdx];
              const yaw = Math.atan2(p.tx, p.tz);
              if (typeof resetDynamicState === 'function') resetDynamicState();
              if (typeof clearTireEffects === 'function') clearTireEffects();
              hudState.spatialWarpPending = true;
              shutoState.shutoQueryHint = { seg: 'main', i: startIdx };
              state.x = p.x + p.nx * startLat;
              state.z = p.z + p.nz * startLat;
              state.y = p.y + (p.e || 0) * startLat;
              state.physY = state.y;
              state.vy = 0;
              state.airborne = false;
              state.contactScale = 1.0;
              state.heave = 0; state.heaveVel = 0; state.heaveFzDelta = 0;
              state.prevRoadYValid = false; state.smoothRoadVyInit = false;
              state.pitch = 0; state.pitchVel = 0;
              state.roll = 0; state.rollVel = 0;
              state.yaw = yaw;
              state.yawRate = 0;
              state.steerAngle = 0;
              state.isReverseGear = false;
              state.ebrakePressure = 0;
              state.brakePedalPos = 0;
              state.pedalPos = 0;
              state.tcsFactor = 1.0;
              state.wheelLatForce = [0, 0, 0, 0];
              state.wheelLonForce = [0, 0, 0, 0];
              state.vx = Math.sin(yaw) * startSpd;
              state.vz = Math.cos(yaw) * startSpd;
              const cp = (typeof CAR_PARAMS !== 'undefined' && CAR_PARAMS) ? CAR_PARAMS : null;
              if (cp && cp.wheelRadius > 0 && Array.isArray(cp.gearRatios) && cp.gearRatios.length) {
                const w0 = startSpd / cp.wheelRadius;
                state.wheelOmega = [w0, w0, w0, w0];
                let gIdx = cp.gearRatios.length - 1;
                for (let gi = 0; gi < cp.gearRatios.length; gi++) {
                  const gRpm = (w0 * cp.gearRatios[gi] * cp.finalDrive * 30) / Math.PI;
                  if (gRpm < cp.redlineRpm * 0.92) { gIdx = gi; break; }
                }
                const gr0 = cp.gearRatios[gIdx] * cp.finalDrive;
                state.gear = gIdx + 1;
                state.rpm = Math.max(cp.idleRpm || 900, Math.min((cp.redlineRpm || 8000) - 300, (w0 * gr0 * 30) / Math.PI));
                state.boost = cp.maxBoostBar ? cp.maxBoostBar * 0.7 : 0;
              } else {
                state.gear = 3;
                state.rpm = 4200;
              }
              state.nurbStartTime = performance.now();
              state.nurbLastIdx = startIdx;
              state.nurbLastSeg = 'main';
              state.shutoCp = 0;
              state.mainInCp = 0;
              state.shutoVisitedBackHalf = false;
              if (shutoRoadObj.group && shutoRoadObj.group.userData && typeof shutoRoadObj.group.userData.updateChunks === 'function') {
                shutoRoadObj.group.userData.updateChunks(state.x, state.z, true);
              }
              // Exact LCG deterministic traffic placement matching bench_player_phys_dense_main.js
              if (typeof shutoTrafficCars !== 'undefined' && shutoTrafficCars.length) {
                const segLen = 12000 / Math.max(1, N);
                const count = Math.min(targetCount, shutoTrafficCars.length);
                let s = useSeed >>> 0;
                const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
                const lanes = [-3.5, 0.0, 3.5];
                let curIdx = 20;
                const stepSpan = Math.max(4, Math.floor((N / count) * 1.4));
                for (let i = 0; i < count; i++) {
                  const lane = lanes[i % 3];
                  curIdx += 4 + Math.floor(rnd() * stepSpan);
                  const spdKmh = lane > 2 ? (105 + rnd() * 27) : (lane < -2 ? (67 + rnd() * 20) : (82 + rnd() * 22));
                  let nodeF = curIdx % N;
                  let d = nodeF - startIdx;
                  if (d < -N * 0.5) d += N;
                  if (d > N * 0.5) d -= N;
                  if (Math.abs(d * segLen) < 22.0) nodeF = (startIdx + Math.ceil(24.0 / segLen)) % N;
                  const laneOff = lane + (rnd() - 0.5) * 0.25;
                  rnd(); // consume 2nd jitter draw to stay bit-identical with bench_player_phys_dense_main.js
                  const tc = shutoTrafficCars[i];
                  tc.seg = 'main';
                  tc.nodeF = nodeF;
                  tc.laneOff = laneOff;
                  tc.targetLaneOff = lane;
                  tc.speedMps = spdKmh / 3.6;
                  tc.baseSpeed = spdKmh / 3.6;
                  tc.hitTimer = 0; tc.hitLat = 0; tc.hitLatVel = 0; tc.hitYaw = 0;
                  tc.blinkerDir = 0; tc.lcActive = false; tc.lcT = 0; tc.lcPreDelay = 0; tc.brkLightTimer = 0;
                  tc.laneCooldown = 4.0;
                  tc.wantsWangan = false;
                }
                const mainInArr = shutoRoadObj.nodes.main_in || [];
                const mainInLen = mainInArr.length;
                let parkK = 0;
                for (let i = count; i < shutoTrafficCars.length; i++) {
                  const tc = shutoTrafficCars[i];
                  if (tc.seg === 'main') {
                    tc.seg = 'main_in';
                    if (mainInLen > 60) {
                      tc.nodeF = 30 + ((parkK * 45) % Math.max(10, mainInLen - 60));
                    }
                    tc.hitTimer = 0; tc.hitLat = 0; tc.hitLatVel = 0; tc.hitYaw = 0;
                    parkK++;
                  }
                }
              }
            }
            menuActive = false;
            if (typeof syncHudVisibilityForMenu === 'function') syncHudVisibilityForMenu();
            if (typeof showCourseToast === 'function') {
              showCourseToast('BENCH TEST // main 12km・seed=' + useSeed + '・交通90台・' + (manualTrans ? 'MT' : 'AT') + ' / ' + ((liveSettings && liveSettings.tireCompound === 'semislick') ? 'RS' : (liveSettings && liveSettings.tireCompound === 'street' ? 'SH' : 'DR')) + ' / TCS ' + (tcsEnabled ? 'ON' : 'OFF'));
            }
          }
        );
      }

      function applyShutoPoliceWatchCamera(dt) {
        if (!shutoPoliceWatchMode || menuActive || !shutoPoliceUnits.length) return;
        const u0 = shutoPoliceUnits[0];
        if (!u0 || !u0.vis || !u0.vis.grp) return;
        const p = u0.vis.grp.position;
        const yaw = u0.yaw || 0;
        const sinY = Math.sin(yaw), cosY = Math.cos(yaw);
        let tgtX = p.x, tgtY = p.y + 3.2, tgtZ = p.z;
        let lookX = p.x + sinY * 24, lookY = p.y + 1.2, lookZ = p.z + cosY * 24;
        if (shutoPoliceWatchCamIdx === 0) {
          // Chase behind
          tgtX = p.x - sinY * 10.5;
          tgtY = p.y + 3.1;
          tgtZ = p.z - cosY * 10.5;
        } else if (shutoPoliceWatchCamIdx === 1) {
          // High tactical overview
          tgtX = p.x - sinY * 19.0;
          tgtY = p.y + 9.5;
          tgtZ = p.z - cosY * 19.0;
          lookX = p.x + sinY * 28;
          lookY = p.y + 0.8;
          lookZ = p.z + cosY * 28;
        } else {
          // Low front/hood-ahead angle looking back
          tgtX = p.x + sinY * 11.0;
          tgtY = p.y + 2.1;
          tgtZ = p.z + cosY * 11.0;
          lookX = p.x;
          lookY = p.y + 1.1;
          lookZ = p.z;
        }
        const safeDt = Math.min(0.05, Math.max(0.001, dt || 0.016));
        const a = 1 - Math.exp(-8.5 * safeDt);
        if (!_pwCamPos.ready) {
          _pwCamPos.x = tgtX; _pwCamPos.y = tgtY; _pwCamPos.z = tgtZ; _pwCamPos.ready = true;
        } else {
          _pwCamPos.x += (tgtX - _pwCamPos.x) * a;
          _pwCamPos.y += (tgtY - _pwCamPos.y) * a;
          _pwCamPos.z += (tgtZ - _pwCamPos.z) * a;
        }
        camera.up.set(0, 1, 0);
        camera.position.set(_pwCamPos.x, _pwCamPos.y, _pwCamPos.z);
        camera.lookAt(lookX, lookY, lookZ);
      }

      function exitShutoPoliceWatchToMenu() {
        try {
          policeState.shutoPoliceWatchMode = false;
          policeState.shutoPoliceWatchTime = 0;
          _pwCamPos.ready = false;
          if (typeof stopPoliceSiren === 'function') stopPoliceSiren();
          toggleShutoPoliceChase(false);
          if (typeof carRoot !== 'undefined' && carRoot) carRoot.visible = true;
          const _pwEl = document.getElementById('hud-police-watch');
          if (_pwEl) _pwEl.classList.add('hidden');
          menuActive = true;
          if (typeof preDriveStage !== 'undefined') { preDriveStage.active = false; preDriveStage.pendingLaunch = null; }
          menuSubMode = 'police';
          if (menuOverlayEl) menuOverlayEl.classList.remove('hidden');
          if (typeof renderMainMenu === 'function') renderMainMenu();
          if (typeof syncHudVisibilityForMenu === 'function') syncHudVisibilityForMenu();
        } catch (err) {
          console.warn('Exit police watch error:', err);
        }
      }

      const _PW_CAM_NAMES = ['CHASE', 'HIGH', 'FRONT'];
      function cycleShutoPoliceWatchCam() {
        policeState.shutoPoliceWatchCamIdx = (shutoPoliceWatchCamIdx + 1) % 3;
        _pwCamPos.ready = false;
        const _cb = document.getElementById('btn-pw-cam');
        if (_cb) _cb.textContent = 'カメラ: ' + _PW_CAM_NAMES[shutoPoliceWatchCamIdx];
      }
      function toggleShutoPoliceWatchMeter() {
        policeState.shutoPoliceWatchMeterVisible = !shutoPoliceWatchMeterVisible;
        const _mb = document.getElementById('btn-pw-hud');
        if (_mb) _mb.textContent = shutoPoliceWatchMeterVisible ? 'メーター: ON' : 'メーター: OFF';
        if (typeof syncHudVisibilityForMenu === 'function') syncHudVisibilityForMenu();
      }
      document.getElementById('btn-pw-cam')?.addEventListener('click', () => cycleShutoPoliceWatchCam());
      document.getElementById('btn-pw-hud')?.addEventListener('click', () => toggleShutoPoliceWatchMeter());
      document.getElementById('btn-pw-menu')?.addEventListener('click', () => exitShutoPoliceWatchToMenu());

      function launchShutoPoliceWatch(chosenTod, lap = false, legacy = false) {
        policeState.shutoPoliceModeGoalSec = 0;
        policeState.shutoPoliceWatchMode = true;
        policeState.shutoPoliceWatchTime = 0;
        policeState.shutoPoliceWatchCamIdx = 0;
        _pwCamPos.ready = false;
        if (typeof clearPreDriveOutgoing === 'function') clearPreDriveOutgoing();
        if (typeof preDriveStage !== 'undefined') { preDriveStage.active = false; preDriveStage.pendingLaunch = null; }
        menuActive = false;
        activeGameMode = 'watch';
        policeState.shutoPoliceWatchMeterVisible = true;
        selectedMenuCourse = 'shuto';
        menuSubMode = null;
        if (menuOverlayEl) menuOverlayEl.classList.add('hidden');
        runWithLoadingScreen(
          'POLICE WATCH // LIVE',
          lap ? '羽毛高速・12km周回を準備中...' : '羽毛高速・湾岸線を準備中...',
          '高速隊パトカーを展開中（プレイヤーなし）...',
          async (onStep) => {
            const previousSpawn = lastShutoSpawnId;
            await warpToShutoAsync(lap ? 'policeLap' : 'wangan', onStep);
            if (lap) spawnState.lastShutoSpawnId = previousSpawn;
            if (typeof setTimeOfDay === 'function') setTimeOfDay(chosenTod);
            menuActive = false;
            policeState.shutoPoliceWatchMode = true;
            if (typeof carRoot !== 'undefined' && carRoot) carRoot.visible = false;
            if (typeof syncHudVisibilityForMenu === 'function') syncHudVisibilityForMenu();
            try {
              if (!lap && typeof shutoTrafficCars !== 'undefined' && shutoTrafficCars.length && typeof shutoRoadObj !== 'undefined' && shutoRoadObj) {
                const qP = shutoRoadObj.query(state.x, state.z, shutoQueryHint, state.y);
                const segName = (qP && qP.seg) ? qP.seg : 'wangan';
                const arr = shutoRoadObj.nodes[segName];
                if (qP && arr && arr.length > 40) {
                  const N_tr = arr.length;
                  const laneOffsets = [-3.5, 0, 3.5];
                  const count = Math.min(20, shutoTrafficCars.length);
                  for (let ti = 0; ti < count; ti++) {
                    const tc = shutoTrafficCars[ti];
                    tc.seg = segName;
                    tc.nodeF = (qP.i + 12 + ti * 6 + (ti % 3) * 2) % N_tr;
                    const lo = laneOffsets[(ti + (ti >> 1)) % laneOffsets.length];
                    tc.laneOff = lo; tc.targetLaneOff = lo;
                    tc.speedMps = 22 + (ti % 3) * 6; tc.baseSpeed = tc.speedMps;
                    tc.hitTimer = 0; tc.hitLat = 0; tc.hitYaw = 0; tc.hitLatVel = 0;
                  }
                }
              }
            } catch (_) {}
            toggleShutoPoliceChase(true);
            policeState.shutoPoliceWatchMode = true;
            policeState.shutoPoliceIntroActive = false;
            policeState.shutoPoliceCruising = false;
            if (typeof carRoot !== 'undefined' && carRoot) carRoot.visible = false;
            if (shutoPoliceUnits.length > 0 && typeof shutoRoadObj !== 'undefined' && shutoRoadObj) {
              const q0 = shutoRoadObj.query(state.x, state.z, shutoQueryHint, state.y);
              if (q0) {
                const _uW0 = shutoPoliceUnits[0];
                _uW0.idxF = q0.i;
                if (lap) {
                  if (!legacy) {
                    _uW0._driver15=makePatrol15(shutoRoadObj.nodes.main);
                    prepare15(_uW0._driver15);
                  }
                  _uW0.seg = 'main';
                  _uW0.idxF = 0;
                  _uW0._lap = { last: 0, distance: 0, time: 0, best: Infinity, previous: 0, count: 0 };
                }
                _uW0.lat = 0;
                _uW0._planLat = 0;
                _uW0._targetLatLag = 0;
                _uW0.spd = 36.0;
                _uW0._vLat = 0;
                _uW0._yawRate = 0;
                _uW0._yawOff = 0;
                _uW0._steer = 0;
                _uW0._axPrev = 0;
                _uW0.latVel = 0;
                _uW0._planHoldT = 0;
                const _arrW0 = shutoRoadObj.nodes[_uW0.seg];
                if (_arrW0 && _arrW0[_uW0.idxF]) _uW0.yaw = Math.atan2(_arrW0[_uW0.idxF].tx * _uW0.dir, _arrW0[_uW0.idxF].tz * _uW0.dir);
              }
            }
            const _cbInit = document.getElementById('btn-pw-cam');
            if (_cbInit) _cbInit.textContent = 'カメラ: CHASE';
            const _mbInit = document.getElementById('btn-pw-hud');
            if (_mbInit) _mbInit.textContent = 'メーター: ON';
            if (typeof syncHudVisibilityForMenu === 'function') syncHudVisibilityForMenu();
            const _al = document.getElementById('hud-police-alert');
            if (_al) _al.classList.add('hidden');
          }
        );
      }

      function renderMainMenu() {
        updateMenuHeroLabel();
        if (!menuSubMode) {
          if (menuCardTitleEl) menuCardTitleEl.textContent = 'GAME MODE';
          if (btnMenuBackEl) btnMenuBackEl.classList.add('hidden');
          if (menuPrimaryEl) menuPrimaryEl.classList.remove('hidden');
          if (menuCourseEl) { menuCourseEl.classList.add('hidden'); menuCourseEl.classList.remove('flex'); }
          return;
        }
        if (btnMenuBackEl) btnMenuBackEl.classList.remove('hidden');
        if (menuPrimaryEl) menuPrimaryEl.classList.add('hidden');
        if (menuCourseEl) { menuCourseEl.classList.remove('hidden'); menuCourseEl.classList.add('flex'); }

        if (menuSubMode === 'multiplayer') {
          if (menuCardTitleEl) menuCardTitleEl.textContent = 'ONLINE MULTIPLAYER';
          if (typeof renderMpLobbyView === 'function') renderMpLobbyView();
          if (typeof mpState !== 'undefined' && !mpState.active && !mpState.scanningPublic && (!mpState.lastPublicScanMs || performance.now() - mpState.lastPublicScanMs > 12000)) {
            if (typeof mpScanPublicRooms === 'function') mpScanPublicRooms();
          }
          return;
        }
        if (menuSubMode === 'police') {
          if (menuCardTitleEl) menuCardTitleEl.textContent = 'POLICE CHASE';
          if (!menuCourseEl) return;
          const best = getPoliceEndlessBest();
          const bestTxt = best > 0 ? ('自己ベスト: ' + best.toFixed(1) + '秒') : '記録なし';
          const curTod = (typeof timeOfDay !== 'undefined') ? timeOfDay : 'night';
          const curStyle = (typeof handlingStyle !== 'undefined') ? handlingStyle : 'grip';
          const curMt = (typeof manualTrans !== 'undefined') ? !!manualTrans : false;
          const pillCls = (on, ac) => on
            ? ('flex-1 py-1.5 rounded-[2px] text-[11px] font-black border ' + ac)
            : 'flex-1 py-1.5 rounded-[2px] text-[11px] font-bold border border-white/12 bg-white/[0.03] text-slate-300 hover:bg-white/[0.07]';
          const escapeItems = [
            { sec: 60,  title: '60秒 逃げ切り',  sub: '1〜3台を振り切る短距離耐久', tag: 'SPRINT', cls: 'text-amber-200' },
            { sec: 120, title: '120秒 逃げ切り', sub: '増援3〜4台体制を突破', tag: 'MIDDLE', cls: 'text-orange-200' },
            { sec: 180, title: '180秒 逃げ切り', sub: '4台包囲網との長丁場', tag: 'LONG', cls: 'text-red-300' },
            { sec: 0,   title: 'エンドレス逃走', sub: '確保されるまで継続（' + bestTxt + '）', tag: 'ENDLESS', cls: 'text-sky-200' }
          ];
          const watchItems = [
            { sec: -1, title: '湾岸線 パトカー観戦', sub: 'プレイヤー無し • 追従カメラ鑑賞', tag: 'WATCH', cls: 'text-slate-200' }
          ];
          const renderCard = it => `
            <button data-police-goal="${it.sec}" style="touch-action:manipulation" class="w-full py-2.5 px-3.5 rounded-[2px] text-left flex items-center justify-between gap-2 bg-[#151a23] hover:bg-[#1f2735] border border-white/10 border-t-white/20 transition-transform duration-150 active:scale-[0.99] group">
              <div class="min-w-0">
                <div class="text-sm font-black tracking-wide text-slate-100 group-hover:text-white truncate">${it.title}</div>
                <div class="text-[11px] text-slate-400 truncate">${it.sub}</div>
              </div>
              <span class="mono tabular-nums text-[10px] font-bold px-2 py-0.5 rounded-[2px] bg-[#090b10] border border-white/10 shrink-0 ${it.cls}">${it.tag}</span>
            </button>
          `;
          menuCourseEl.innerHTML = `
            <div class="flex flex-col gap-1.5 pb-2.5 border-b border-white/10">
              <div class="flex items-center gap-1.5">
                <span class="mono text-[9px] text-slate-400 w-10 shrink-0">時間</span>
                <button data-pol-tod="day" style="touch-action:manipulation" class="${pillCls(curTod === 'day', 'bg-sky-500/20 border-sky-400/60 text-sky-100')}">昼</button>
                <button data-pol-tod="dusk" style="touch-action:manipulation" class="${pillCls(curTod === 'dusk', 'bg-orange-500/20 border-orange-400/60 text-orange-100')}">夕方</button>
                <button data-pol-tod="night" style="touch-action:manipulation" class="${pillCls(curTod === 'night', 'bg-indigo-500/25 border-indigo-400/60 text-indigo-100')}">夜</button>
              </div>
              <div class="flex items-center gap-1.5">
                <span class="mono text-[9px] text-slate-400 w-10 shrink-0">挙動</span>
                <button data-pol-style="grip" style="touch-action:manipulation" class="${pillCls(curStyle !== 'slide', 'bg-emerald-500/20 border-emerald-400/60 text-emerald-100')}">グリップ</button>
                <button data-pol-style="slide" style="touch-action:manipulation" class="${pillCls(curStyle === 'slide', 'bg-rose-500/20 border-rose-400/60 text-rose-100')}">スライド</button>
              </div>
              <div class="flex items-center gap-1.5">
                <span class="mono text-[9px] text-slate-400 w-10 shrink-0">シフト</span>
                <button data-pol-mt="0" style="touch-action:manipulation" class="${pillCls(!curMt, 'bg-sky-500/20 border-sky-400/60 text-sky-100')}">AT</button>
                <button data-pol-mt="1" style="touch-action:manipulation" class="${pillCls(curMt, 'bg-orange-500/20 border-orange-400/60 text-orange-100')}">MT</button>
              </div>
            </div>
            <div class="flex flex-col gap-1.5 pt-1">
              <div class="text-[10px] font-bold tracking-wider text-slate-400 px-0.5">逃走モード</div>
              ${escapeItems.map(renderCard).join('')}
            </div>
            <div class="flex flex-col gap-1.5 pt-2.5 mt-1 border-t border-white/10">
              <div class="text-[10px] font-bold tracking-wider text-slate-400 px-0.5">観戦モード</div>
              ${watchItems.map(renderCard).join('')}
            </div>
          `;

          menuCourseEl.querySelectorAll('[data-pol-tod]').forEach(b => {
            b.addEventListener('click', () => {
              const t = b.getAttribute('data-pol-tod');
              if (typeof setTimeOfDay === 'function') setTimeOfDay(t);
              else rendererState.timeOfDay = t;
              renderMainMenu();
            });
          });
          menuCourseEl.querySelectorAll('[data-pol-style]').forEach(b => {
            b.addEventListener('click', () => {
              handlingStyle = b.getAttribute('data-pol-style');
              renderMainMenu();
            });
          });
          menuCourseEl.querySelectorAll('[data-pol-mt]').forEach(b => {
            b.addEventListener('click', () => {
              if (typeof setTransmissionMode === 'function') setTransmissionMode(b.getAttribute('data-pol-mt') === '1');
              renderMainMenu();
            });
          });

          menuCourseEl.querySelectorAll('[data-police-goal]').forEach(btn => {
            btn.addEventListener('click', () => {
              const goalSec = parseInt(btn.getAttribute('data-police-goal') || '0', 10) || 0;
              const chosenTod = (typeof timeOfDay !== 'undefined') ? timeOfDay : 'night';
              if ([-1,-2,-3].includes(goalSec)) launchShutoPoliceWatch(chosenTod, goalSec !== -1, goalSec === -3);
              else launchShutoPoliceChase(goalSec, chosenTod);
            });
          });
          return;
        }
      }

      var handlingStyle = 'grip'; // 'grip' (現行安定) | 'slide' (旧スライド重視)
      var preDriveStage = {
        active: false,
        mode: 'timeattack', // 'timeattack' | 'drift' | 'race'
        step: 'car',        // 'car' | 'trans' | 'course' | 'time'
        pendingLaunch: null,
        inAir: false,
        fallVy: 0,
        heaveVel: 0,
        outgoing: null
      };

      function clearPreDriveOutgoing() {
        if (preDriveStage.outgoing && preDriveStage.outgoing.root) {
          scene.remove(preDriveStage.outgoing.root);
          preDriveStage.outgoing = null;
        }
      }

      function spawnPreDriveOutgoingCar(carId) {
        clearPreDriveOutgoing();
        const srcMap = {
          r33: r33Group, jdm: jdmGroup, cc0: (cc0Loaded ? cc0Group : jdmGroup),
          hatch: hatchGroup, coupe: coupeGroup, crown: crownGroup,
          mitsu_i: mitsuIGroup, mitsu_i_cup: mitsuIGroup,
          wagonr_custom: wagonrGroup, kei: keiGroup
        };
        const srcGroup = srcMap[carId] || r33Group;
        const root = new THREE.Group();
        const chassis = new THREE.Group();
        root.add(chassis);
        const clone = srcGroup.clone();
        clone.visible = true;
        if (carId === 'mitsu_i' || carId === 'mitsu_i_cup') {
          const aeroSub = clone.getObjectByName('mitsuICupAero');
          if (aeroSub) aeroSub.visible = (carId === 'mitsu_i_cup');
        }
        const wheels = ['FL', 'FR', 'RL', 'RR'].map((tag) => {
          const piv = clone.getObjectByName('aiWheel_' + tag);
          return piv ? { piv, spin: piv.getObjectByName('aiWheelSpin'), isFront: tag[0] === 'F' } : null;
        });
        chassis.add(clone);
        scene.add(root);
        preDriveStage.outgoing = {
          root, chassis, wheels,
          x: state.x, y: Math.max(0, state.y), z: state.z,
          yaw: state.yaw, speed: 2.8, steer: 0, wheelSpin: 0, timer: 0
        };
      }

      function setTransmissionMode(isMt) {
        inputState.manualTrans = !!isMt;
        if (btnMt) {
          btnMt.textContent = manualTrans ? 'MT' : 'AT';
          btnMt.className = manualTrans
            ? 'px-1.5 py-1 rounded-md bg-orange-500/25 border border-orange-400/50 text-orange-300 text-[10px] font-bold'
            : 'px-1.5 py-1 rounded-md bg-sky-500/20 border border-sky-400/40 text-sky-300 text-[10px] font-bold';
        }
        if (hudTransMode) hudTransMode.textContent = manualTrans ? 'MT' : 'AT';
      }

      function buildCourseMapSvg(cid) {
        let pts = [];
        if (cid === 'r10') pts = outline;
        else if (cid === 'nring' && typeof NRING_DATA !== 'undefined' && NRING_DATA.x) {
          let ax = 0, az = 0;
          const step = Math.max(1, Math.floor(NRING_DATA.x.length / 130));
          for (let i = 0; i < NRING_DATA.x.length; i++) {
            ax += NRING_DATA.x[i]; az += NRING_DATA.z[i];
            if (i % step === 0) pts.push([ax / 10, az / 10]);
          }
        } else if (cid === 'touge' && typeof tougeNodes !== 'undefined' && tougeNodes.length > 2) {
          const step = Math.max(1, Math.floor(tougeNodes.length / 90));
          for (let i = 0; i < tougeNodes.length; i += step) pts.push([tougeNodes[i].x, tougeNodes[i].z]);
        } else if (cid === 'circuit' && typeof circuitNodes !== 'undefined' && circuitNodes.length > 2) {
          const step = Math.max(1, Math.floor(circuitNodes.length / 90));
          for (let i = 0; i < circuitNodes.length; i += step) pts.push([circuitNodes[i].x, circuitNodes[i].z]);
        } else if (cid === 'bayline' && typeof BAYLINE_DATA !== 'undefined' && BAYLINE_DATA.pts) {
          const allPts = BAYLINE_DATA.pts.map(p => [p.x, p.z]);
          const rampE = (BAYLINE_DATA.paExit || []).map(p => [p[0], p[1]]);
          const rampM = (BAYLINE_DATA.paMerge || []).map(p => [p[0], p[1]]);
          const brK5 = (BAYLINE_DATA.k5Branch || []).map(p => [p[0], p[1]]);
          const brEast = (BAYLINE_DATA.eastExtend || []).map(p => [p[0], p[1]]);
          const brK3 = (BAYLINE_DATA.k3Branch || []).map(p => [p[0], p[1]]);
          const comb = allPts.concat(rampE, rampM, brK5, brEast, brK3);
          let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
          for (const [x, z] of comb) {
            if (x < minX) minX = x; if (x > maxX) maxX = x;
            if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
          }
          const w = maxX - minX, h = maxZ - minZ, pad = 7, vw = 140 - pad * 2, vh = 80 - pad * 2;
          const sc = Math.min(vw / Math.max(1, w), vh / Math.max(1, h));
          const ox = pad + (vw - w * sc) * 0.5, oy = pad + (vh - h * sc) * 0.5;
          const toD = (arr, cl) => arr.map(([x, z], i) => `${i === 0 ? 'M' : 'L'}${(ox + (x - minX) * sc).toFixed(1)},${(oy + (z - minZ) * sc).toFixed(1)}`).join(' ') + (cl ? ' Z' : '');
          const sp = BAYLINE_DATA.spawn || [-920, 194.0];
          const sx = ox + (sp[0] - minX) * sc, sy = oy + (sp[1] - minZ) * sc;
          const lot = BAYLINE_DATA.paLot || { xMin: -1020, xMax: -740, zMin: 185, zMax: 305 };
          const lx = ox + (lot.xMin - minX) * sc, ly = oy + (lot.zMin - minZ) * sc;
          const lw = Math.max(3, (lot.xMax - lot.xMin) * sc), lh = Math.max(2, (lot.zMax - lot.zMin) * sc);
          return `<svg viewBox="0 0 140 80" class="w-full h-20 rounded-lg bg-slate-900/90 border border-white/10">
            <path d="${toD(brK5, false)}" fill="none" stroke="#64748b" stroke-width="1.3" stroke-linecap="round"/>
            <path d="${toD(brEast, false)}" fill="none" stroke="#64748b" stroke-width="1.3" stroke-linecap="round"/>
            <path d="${toD(brK3, false)}" fill="none" stroke="#64748b" stroke-width="1.3" stroke-linecap="round"/>
            <path d="${toD(allPts, true)}" fill="none" stroke="#f97316" stroke-width="2.2" stroke-linejoin="round"/>
            <path d="${toD(rampE, false)}" fill="none" stroke="#38bdf8" stroke-width="1.6" stroke-linecap="round"/>
            <path d="${toD(rampM, false)}" fill="none" stroke="#38bdf8" stroke-width="1.6" stroke-linecap="round"/>
            <rect x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" width="${lw.toFixed(1)}" height="${lh.toFixed(1)}" rx="0.8" fill="#38bdf8" fill-opacity="0.45"/>
            <circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="3.0" fill="#22c55e" stroke="#0f172a" stroke-width="1"/>
          </svg>`;
        } else if (cid === 'shuto' && typeof SHUTO_MAP !== 'undefined' && SHUTO_MAP.segments) {
          const mainSeg = SHUTO_MAP.segments.find(s => s.id === 'main');
          const paSeg = SHUTO_MAP.segments.find(s => s.id === 'pa');
          const wSeg = SHUTO_MAP.segments.find(s => s.id === 'wangan');
          const allPts = [], paPts = [], wPts = [];
          if (mainSeg) for (let i = 0; i < mainSeg.n; i += 24) allPts.push([mainSeg.x[i], mainSeg.z[i]]);
          if (paSeg) for (let i = 0; i < paSeg.n; i += 10) paPts.push([paSeg.x[i], paSeg.z[i]]);
          if (wSeg) for (let i = 0; i < wSeg.n; i += 18) wPts.push([wSeg.x[i], wSeg.z[i]]);
          const evalCR2 = (pts, u) => {
            const M = pts.length, f = Math.max(0, Math.min(M - 1.0001, u * (M - 1)));
            const i1 = Math.floor(f), t = f - i1, t2 = t * t, t3 = t2 * t;
            const p0 = pts[Math.max(0, i1 - 1)], p1 = pts[i1], p2 = pts[Math.min(M - 1, i1 + 1)], p3 = pts[Math.min(M - 1, i1 + 2)];
            const cr = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
            return [cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1])];
          };
          const corrLines = [];
          let ovPts = [];
          if (SHUTO_MAP.corridors) {
            Object.keys(SHUTO_MAP.corridors).forEach(k => {
              const spC = SHUTO_MAP.corridors[k];
              if (!spC || !spC.ctrl) return;
              const arr = [];
              for (let s = 0; s <= 44; s++) arr.push(evalCR2(spC.ctrl, s / 44));
              corrLines.push({ k, arr, tun: spC.tunnelRange });
              if (spC.ovalPa) {
                const uM = spC.ovalPa.uMid || 0.22;
                const pM = evalCR2(spC.ctrl, uM);
                const pA = evalCR2(spC.ctrl, Math.max(0, uM - 0.02)), pB = evalCR2(spC.ctrl, Math.min(1, uM + 0.02));
                let tx = pB[0] - pA[0], tz = pB[1] - pA[1];
                const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
                const nx = -tz, nz = tx, lat = spC.ovalPa.latOff || -155;
                const cx = pM[0] + nx * lat, cz = pM[1] + nz * lat;
                const rx = spC.ovalPa.rx || 115, rz = spC.ovalPa.rz || 68;
                for (let a = 0; a < 20; a++) {
                  const th = (a / 20) * Math.PI * 2;
                  const lx = Math.cos(th) * rx, lz = Math.sin(th) * rz;
                  ovPts.push([cx + lx * tx - lz * tz, cz + lx * tz + lz * tx]);
                }
              }
            });
          }
          let comb = allPts.concat(paPts, wPts, ovPts);
          corrLines.forEach(c => { comb = comb.concat(c.arr); });
          let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
          for (const [x, z] of comb) {
            if (x < minX) minX = x; if (x > maxX) maxX = x;
            if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
          }
          const w = maxX - minX, h = maxZ - minZ, pad = 6, vw = 140 - pad * 2, vh = 80 - pad * 2;
          const sc = Math.min(vw / Math.max(1, w), vh / Math.max(1, h));
          const ox = pad + (vw - w * sc) * 0.5, oy = pad + (vh - h * sc) * 0.5;
          const toD = (arr, cl) => arr.map(([x, z], i) => `${i === 0 ? 'M' : 'L'}${(ox + (x - minX) * sc).toFixed(1)},${(oy + (z - minZ) * sc).toFixed(1)}`).join(' ') + (cl ? ' Z' : '');
          const sp = (SHUTO_MAP.spawns && SHUTO_MAP.spawns[0]) || { x: -355, z: 1834 };
          const sx = ox + (sp.x - minX) * sc, sy = oy + (sp.z - minZ) * sc;
          const corrSvg = corrLines.map(c => {
            const col = c.k === 'c1_link' ? '#facc15' : '#38bdf8';
            const wid = c.k === 'c1_link' ? '1.3' : '1.6';
            if (c.tun) {
              const i0 = Math.floor(c.tun[0] * (c.arr.length - 1)), i1 = Math.ceil(c.tun[1] * (c.arr.length - 1));
              return `<path d="${toD(c.arr, false)}" fill="none" stroke="${col}" stroke-width="${wid}" stroke-linecap="round"/><path d="${toD(c.arr.slice(i0, i1 + 1), false)}" fill="none" stroke="#a78bfa" stroke-width="1.6" stroke-dasharray="2.5 2" stroke-linecap="round"/>`;
            }
            return `<path d="${toD(c.arr, false)}" fill="none" stroke="${col}" stroke-width="${wid}" stroke-linecap="round"/>`;
          }).join('');
          const ovSvg = ovPts.length > 2 ? `<path d="${toD(ovPts, true)}" fill="#22c55e" fill-opacity="0.35" stroke="#22c55e" stroke-width="1.4"/>` : '';
          return `<svg viewBox="0 0 140 80" class="w-full h-20 rounded-lg bg-slate-900/90 border border-white/10">
            ${corrSvg}
            ${ovSvg}
            <path d="${toD(allPts, true)}" fill="none" stroke="#f97316" stroke-width="2.0" stroke-linejoin="round"/>
            <path d="${toD(wPts, false)}" fill="none" stroke="#38bdf8" stroke-width="1.7" stroke-linecap="round"/>
            <path d="${toD(paPts, false)}" fill="none" stroke="#22c55e" stroke-width="1.8" stroke-linecap="round"/>
            <circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="2.8" fill="#22c55e" stroke="#0f172a" stroke-width="1"/>
          </svg>`;
        } else if (cid === 'corkscrew') {
          pts = [[0,0],[0,100],[0,200],[0,300],[17,401],[67,491],[144,560],[191,589],[264,660],[308,754],[347,849],[385,945],[434,1027],[493,1033],[559,1021],[656,989],[730,949],[771,929],[851,980],[905,1067],[960,1154],[1014,1241],[1068,1328],[1123,1415],[1177,1502],[1231,1589],[1288,1675],[1375,1718],[1458,1727],[1421,1660],[1341,1579],[1280,1481],[1340,1429],[1423,1498],[1509,1490],[1464,1399],[1418,1308],[1505,1301],[1588,1370],[1648,1318],[1556,1289],[1459,1332],[1363,1375],[1277,1413],[1236,1432]];
        } else if (cid === 'custom' && typeof customNodes !== 'undefined' && customNodes.length > 2) {
          const step = Math.max(1, Math.floor(customNodes.length / 90));
          for (let i = 0; i < customNodes.length; i += step) pts.push([customNodes[i].x, customNodes[i].z]);
        } else if (cid === 'drag') {
          return `<svg viewBox="0 0 140 80" class="w-full h-20 rounded-lg bg-slate-900/90 border border-white/10">
            <line x1="14" y1="40" x2="126" y2="40" stroke="#f97316" stroke-width="4" stroke-linecap="round"/>
            <line x1="22" y1="32" x2="22" y2="48" stroke="#38bdf8" stroke-width="2.5"/>
            <circle cx="22" cy="40" r="3.5" fill="#22c55e"/>
            <circle cx="122" cy="40" r="3.5" fill="#ef4444"/>
          </svg>`;
        } else {
          // Docks Container Yard schematic
          return `<svg viewBox="0 0 140 80" class="w-full h-20 rounded-lg bg-slate-900/90 border border-white/10">
            <rect x="12" y="10" width="116" height="60" rx="6" fill="none" stroke="#475569" stroke-width="1.5" stroke-dasharray="3 3"/>
            <rect x="26" y="20" width="22" height="10" rx="1.5" fill="#334155"/>
            <rect x="26" y="48" width="22" height="10" rx="1.5" fill="#334155"/>
            <rect x="88" y="22" width="24" height="12" rx="1.5" fill="#334155"/>
            <path d="M58 58 Q70 24 84 44 T106 52" fill="none" stroke="#f97316" stroke-width="2.8" stroke-linecap="round"/>
            <circle cx="58" cy="58" r="3.2" fill="#22c55e"/>
          </svg>`;
        }
        if (pts.length < 2) {
          return `<svg viewBox="0 0 140 80" class="w-full h-20 rounded-lg bg-slate-900/90 border border-white/10"><text x="70" y="44" text-anchor="middle" fill="#64748b" font-size="10">CUSTOM</text></svg>`;
        }
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (const [x, z] of pts) {
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
        }
        const span = Math.max(1, maxX - minX, maxZ - minZ);
        const w = maxX - minX, h = maxZ - minZ;
        const pad = 10, vw = 140 - pad * 2, vh = 80 - pad * 2;
        const sc = Math.min(vw / Math.max(1, w), vh / Math.max(1, h));
        const ox = pad + (vw - w * sc) * 0.5;
        const oy = pad + (vh - h * sc) * 0.5;
        const dStr = pts.map(([x, z], i) => `${i === 0 ? 'M' : 'L'}${(ox + (x - minX) * sc).toFixed(1)},${(oy + (z - minZ) * sc).toFixed(1)}`).join(' ') + ((cid === 'r10' || cid === 'touge' || cid === 'corkscrew') ? '' : ' Z');
        const sx = ox + (pts[0][0] - minX) * sc, sy = oy + (pts[0][1] - minZ) * sc;
        return `<svg viewBox="0 0 140 80" class="w-full h-20 rounded-lg bg-slate-900/90 border border-white/10">
          <path d="${dStr}" fill="none" stroke="#f97316" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>
          <circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="3.4" fill="#22c55e" stroke="#0f172a" stroke-width="1"/>
        </svg>`;
      }

      function getPreDriveCarOptions() {
        const all = MENU_REGISTRY.quickOptions[0].options;
        if (preDriveStage.mode === 'race') {
          const streetSet = ['hatch', 'coupe', 'crown', 'mitsu_i', 'mitsu_i_cup', 'wagonr_custom', 'kei'];
          const gtrSet = ['r33', 'jdm', 'cc0'];
          const allowed = (nringRaceClass === 'street') ? streetSet : gtrSet;
          return all.filter(o => allowed.includes(o.value));
        }
        return all;
      }

      function ensureEligiblePreDriveCar() {
        const opts = getPreDriveCarOptions();
        if (!selectCarEl || opts.length === 0) return;
        if (!opts.some(o => o.value === selectCarEl.value)) {
          selectCarEl.value = opts[0].value;
          selectCarEl.dispatchEvent(new Event('change'));
        }
      }

      function updatePreDriveCarInfo() {
        const opts = getPreDriveCarOptions();
        const val = selectCarEl ? selectCarEl.value : 'r33';
        const idx = Math.max(0, opts.findIndex(o => o.value === val));
        const opt = opts[idx] || opts[0];
        const nm = document.getElementById('pd-car-name');
        const sp = document.getElementById('pd-car-spec');
        const ix = document.getElementById('pd-car-index');
        if (nm) nm.textContent = opt.label;
        if (sp) sp.textContent = opt.spec || opt.code || '';
        if (ix) ix.textContent = `${idx + 1} / ${opts.length}`;
      }

      function triggerPreDriveCarSwitch(dir) {
        const opts = getPreDriveCarOptions();
        const curVal = selectCarEl ? selectCarEl.value : 'r33';
        const curIdx = Math.max(0, opts.findIndex(o => o.value === curVal));
        const nextIdx = (curIdx + dir + opts.length) % opts.length;
        const nextVal = opts[nextIdx].value;

        // 1. Spawn outgoing clone of current car at center so it physically drives off to the right
        spawnPreDriveOutgoingCar(curVal);

        // 2. Immediately swap active car to nextVal high above, falling under real gravity so it lands right behind the outgoing car's tail
        if (selectCarEl) {
          selectCarEl.value = nextVal;
          selectCarEl.dispatchEvent(new Event('change'));
        }
        if (typeof carRoot !== 'undefined') carRoot.visible = true;
        state.x = 0; state.z = 0; state.yaw = 0;
        state.y = 5.2; state.heave = 0.03; state.pitch = 0.025; state.roll = 0;
        state.pitchVel = 0; state.rollVel = 0;
        state.wheelSteer = [0, 0, 0, 0];
        preDriveStage.inAir = true;
        preDriveStage.fallVy = 0;
        preDriveStage.heaveVel = 0;
        updatePreDriveCarInfo();
        initAudio();
        if (typeof playShiftClunk === 'function') playShiftClunk();
      }

      function renderPreDriveCourseStep() {
        const box = document.getElementById('pd-course-container');
        if (!box) return;
        if (preDriveStage.mode === 'police') {
          const best = (typeof getPoliceEndlessBest === 'function') ? getPoliceEndlessBest() : 0;
          const bestTxt = best > 0 ? ('自己ベスト: ' + best.toFixed(1) + '秒') : '記録なし';
          const escapeItems = [
            { sec: 60,  jp: '60秒 逃げ切り',  spec: '1〜3台を振り切る短距離耐久', tag: 'SPRINT', cls: 'text-amber-200' },
            { sec: 120, jp: '120秒 逃げ切り', spec: '増援3〜4台体制を突破', tag: 'MIDDLE', cls: 'text-orange-200' },
            { sec: 180, jp: '180秒 逃げ切り', spec: '4台包囲網との長丁場', tag: 'LONG', cls: 'text-red-300' },
            { sec: 0,   jp: 'エンドレス逃走', spec: '確保されるまで継続 • ' + bestTxt, tag: 'ENDLESS', cls: 'text-sky-200' }
          ];
          const watchItems = [
            { sec: -1, jp: '湾岸線 観戦', spec: '追従カメラで走行鑑賞', tag: 'WATCH', cls: 'text-slate-200' }
          ];
          const curGoal = (preDriveStage.pendingLaunch && preDriveStage.pendingLaunch.kind === 'police') ? preDriveStage.pendingLaunch.goalSec : 60;
          const renderPdCard = it => `
            <button data-pd-police-goal="${it.sec}" style="touch-action:manipulation" class="p-3 rounded-[2px] text-left border transition-transform duration-150 active:scale-[0.99] flex items-center justify-between gap-2 ${it.sec === curGoal ? 'bg-[#1f2735] border-white/40 border-t-white/60 text-white' : 'bg-[#151a23] border-white/10 border-t-white/20 text-slate-200 hover:bg-[#1f2735] hover:border-white/25'}">
              <div class="min-w-0">
                <div class="text-sm font-black tracking-wide truncate">${it.jp}</div>
                <div class="mono text-[10px] text-slate-400 mt-0.5 truncate">${it.spec}</div>
              </div>
              <span class="mono tabular-nums text-[10px] font-bold px-2 py-0.5 rounded-[2px] bg-[#090b10] border border-white/10 shrink-0 ${it.cls}">${it.tag}</span>
            </button>
          `;
          box.innerHTML = `
            <div class="space-y-3">
              <div>
                <div class="text-[10px] font-bold tracking-wider text-slate-400 mb-1.5">逃走モード</div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">${escapeItems.map(renderPdCard).join('')}</div>
              </div>
              <div class="pt-2.5 border-t border-white/10">
                <div class="text-[10px] font-bold tracking-wider text-slate-400 mb-1.5">観戦モード</div>
                <div class="grid grid-cols-1 gap-2">${watchItems.map(renderPdCard).join('')}</div>
              </div>
            </div>
          `;
          box.querySelectorAll('[data-pd-police-goal]').forEach(btn => {
            btn.addEventListener('click', () => {
              const goalSec = parseInt(btn.getAttribute('data-pd-police-goal') || '0', 10) || 0;
              preDriveStage.pendingLaunch = { kind: 'police', goalSec };
              preDriveStage.step = 'time';
              renderPreDriveStage();
            });
          });
          return;
        }
        if (preDriveStage.mode === 'race') {
          if (!preDriveStage.raceRouteId) preDriveStage.raceRouteId = 'nring';
          const rId = preDriveStage.raceRouteId;
          const raceRouteList = [
            { id: 'nring', jp: 'ニュルニュル北コース', spec: '20.75 km • 周回', closed: true, svg: 'nring' },
            { id: 'shuto_loop', jp: '首都高：都心環状ルーレット', spec: '12.0 km • 周回', closed: true, svg: 'shuto' },
            { id: 'shuto_wangan', jp: '首都高：湾岸最高速スプリント', spec: '9.5 km • 一本道', closed: false, svg: 'shuto' },
            { id: 'shuto_short', jp: '首都高：ベイブリッジ〜晴海', spec: '4.9 km • 一本道', closed: false, svg: 'shuto' },
            { id: 'shuto_full', jp: '首都高：ウモウ高速フルライン', spec: '18.3 km • 全線周回', closed: true, svg: 'shuto' }
          ];
          const curRoute = raceRouteList.find(x => x.id === rId) || raceRouteList[0];
          const mapSvg = buildCourseMapSvg(curRoute.svg);
          box.innerHTML = `
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              ${raceRouteList.map(rt => `
                <button data-pd-route="${rt.id}" class="p-2.5 rounded-[2px] text-left border transition ${rt.id === rId ? 'bg-orange-500/20 border-orange-400 text-white' : 'bg-[#12161f] border-white/12 text-slate-300 hover:border-white/30'}">
                  <div class="text-xs font-black truncate">${rt.jp}</div>
                  <div class="mono text-[10px] ${rt.id === rId ? 'text-orange-300' : 'text-slate-400'}">${rt.spec}</div>
                </button>
              `).join('')}
            </div>
            <div class="flex flex-col sm:flex-row items-center gap-3 bg-[#151a23] border border-white/15 border-t-white/25 rounded-[2px] p-3">
              <div class="w-full sm:w-40 shrink-0">${mapSvg}</div>
              <div class="flex-1 text-center sm:text-left">
                <div class="text-sm sm:text-base font-black italic tracking-wide text-slate-100">${curRoute.jp}</div>
                <div class="mono text-[10px] text-slate-400">${curRoute.spec}${rId !== 'nring' ? ' • 未使用JCT/PA封鎖あり' : ''}</div>
                ${curRoute.closed ? `
                <div class="flex items-center justify-center sm:justify-start gap-1.5 mt-2">
                  <span class="mono text-[10px] text-slate-300 font-bold mr-1">周回数:</span>
                  ${[1, 2, 3, 5].map(lp => `<button data-pd-lap="${lp}" class="pd-lap-btn px-2.5 py-1 rounded-[2px] text-xs mono font-bold border ${raceTotalLaps === lp ? 'bg-orange-500/25 border-orange-400 text-orange-300' : 'bg-[#0c0f15] border-white/15 text-slate-400 hover:text-white'}">${lp}周</button>`).join('')}
                </div>` : `<div class="mono text-[10px] text-emerald-300 font-bold mt-2">一本道スプリント（ゴールまで1本勝負）</div>`}
              </div>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button data-pd-race="race3" class="umou-card py-3 px-4 text-left flex items-center justify-between group">
                <div><div class="text-sm font-black italic text-slate-100 group-hover:text-orange-400">ROLLING RACE (3 AI)</div><div class="text-[10px] text-slate-400">ローリングスタート・3台</div></div>
                <span class="umou-arrow mono text-xs text-orange-400 font-bold">START →</span>
              </button>
              <button data-pd-race="race5" class="umou-card py-3 px-4 text-left flex items-center justify-between group">
                <div><div class="text-sm font-black italic text-slate-100 group-hover:text-orange-400">ROLLING RACE (5 AI)</div><div class="text-[10px] text-slate-400">ローリングスタート・5台</div></div>
                <span class="umou-arrow mono text-xs text-orange-400 font-bold">START →</span>
              </button>
              <button data-pd-race="street3" class="umou-card py-3 px-4 text-left flex items-center justify-between group">
                <div><div class="text-sm font-black italic text-slate-100 group-hover:text-orange-400">STREET CUP (3 AI)</div><div class="text-[10px] text-slate-400">普通車クラス (~190km/h)</div></div>
                <span class="umou-arrow mono text-xs text-orange-400 font-bold">START →</span>
              </button>
              <button data-pd-race="street5" class="umou-card py-3 px-4 text-left flex items-center justify-between group">
                <div><div class="text-sm font-black italic text-slate-100 group-hover:text-orange-400">STREET CUP (5 AI)</div><div class="text-[10px] text-slate-400">普通車＋カスタム軽勢</div></div>
                <span class="umou-arrow mono text-xs text-orange-400 font-bold">START →</span>
              </button>
            </div>
            ${rId === 'nring' ? `<button data-pd-race="watch" class="w-full py-2.5 px-4 rounded-[2px] bg-[#11151d] hover:bg-[#1a202c] border border-white/12 text-center text-xs font-bold text-slate-300 transition">AI観戦モード (WATCH) →</button>` : ''}
          `;
          box.querySelectorAll('[data-pd-route]').forEach(rtb => {
            rtb.addEventListener('click', () => {
              preDriveStage.raceRouteId = rtb.getAttribute('data-pd-route') || 'nring';
              renderPreDriveCourseStep();
            });
          });
          box.querySelectorAll('.pd-lap-btn').forEach(lb => {
            lb.addEventListener('click', () => { raceState.raceTotalLaps = Number(lb.getAttribute('data-pd-lap')) || 1; renderPreDriveCourseStep(); });
          });
          box.querySelectorAll('[data-pd-race]').forEach(rb => {
            rb.addEventListener('click', () => {
              initAudio();
              const act = rb.getAttribute('data-pd-race');
              preDriveStage.pendingLaunch = { kind: 'race', act, routeId: preDriveStage.raceRouteId || 'nring' };
              if (act === 'watch') {
                navigationState.nringRaceClass = 'gtr';
                preDriveStage.step = 'time';
              } else {
                navigationState.nringRaceClass = (act === 'street3' || act === 'street5') ? 'street' : 'gtr';
                ensureEligiblePreDriveCar();
                preDriveStage.step = 'car';
              }
              renderPreDriveStage();
            });
          });
          return;
        }

        const courses = preDriveStage.mode === 'drive'
          ? ['r10', 'shuto', 'corkscrew', 'nring', 'docks', 'custom']
          : (preDriveStage.mode === 'timeattack'
            ? ['shuto', 'corkscrew', 'nring', 'docks', 'circuit', 'custom']
            : ['shuto', 'corkscrew', 'nring', 'docks', 'circuit', 'drag', 'custom']);
        box.innerHTML = `
          <div class="flex items-center justify-between border-b border-white/10 pb-2">
            <div class="border-b border-white/10 pb-1.5">
              <div class="text-base font-black italic tracking-wide text-slate-100">コース選択</div>
              <div class="text-[11px] text-slate-400">走行するステージを選んでください</div>
            </div>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            ${courses.map(cid => {
              const c = MENU_REGISTRY.courses[cid];
              if (!c) return '';
              return `<button data-pd-course="${cid}" class="umou-card p-3 text-left flex flex-col gap-2 group">
                <div class="bg-[#0b0e14] border border-white/10 rounded-[2px] p-1">${buildCourseMapSvg(cid)}</div>
                <div class="flex items-center justify-between gap-2">
                  <div class="min-w-0">
                    <div class="text-sm font-black text-slate-100 group-hover:text-orange-400 truncate">${c.jp}</div>
                    <div class="mono text-[10px] text-slate-400 truncate">${c.name}</div>
                  </div>
                  <span class="umou-arrow mono text-[10px] text-orange-400 font-bold shrink-0 bg-orange-500/10 border border-orange-500/25 px-1.5 py-0.5 rounded-[2px]">${c.spec} →</span>
                </div>
              </button>`;
            }).join('')}
          </div>
        `;
        box.querySelectorAll('[data-pd-course]').forEach(cb => {
          cb.addEventListener('click', () => {
            initAudio();
            const cid = cb.getAttribute('data-pd-course');
            if ((cid === 'shuto' || cid === 'r10') && preDriveStage.mode !== 'timeattack') {
              preDriveStage.pendingLaunch = { kind: 'course', cid, spawnId: cid === 'r10' ? 'kajiki' : lastShutoSpawnId || 'pa1' };
              preDriveStage.step = 'shuto_spawn';
            } else {
              preDriveStage.pendingLaunch = { kind: 'course', cid };
              preDriveStage.step = 'time';
            }
            renderPreDriveStage();
          });
        });
      }

      function launchFromPreDrive(tod) {
        const job = preDriveStage.pendingLaunch;
        clearPreDriveOutgoing();
        preDriveStage.active = false;
        preDriveStage.pendingLaunch = null;
        menuActive = false;
        if (typeof setTimeOfDay === 'function') setTimeOfDay(tod);
        if (job && job.kind === 'police') {
          if ([-1,-2,-3].includes(job.goalSec) && typeof launchShutoPoliceWatch === 'function') launchShutoPoliceWatch(tod, job.goalSec !== -1, job.goalSec === -3);
          else if (typeof launchShutoPoliceChase === 'function') launchShutoPoliceChase(job.goalSec || 0, tod);
          return;
        }
        if (job && job.kind === 'race') {
          const act = job.act;
          activeGameMode = act === 'watch' ? 'watch' : 'race';
          if (!userManualTire && selectTireEl && selectTireEl.value === 'drift') {
            selectTireEl.value = 'street';
            liveSettings.tireCompound = 'street';
          }
          if (!userManualTcs) setTcsEnabled(handlingStyle !== 'slide');
          syncHudVisibilityForMenu();
          window.__userDisabledNringAi = false;
          if (act === 'watch') {
            navigationState.nringRaceClass = 'gtr'; nringState.nringAiCount = 3;
            const bAi = document.getElementById('btn-nring-ai'); if (bAi) bAi.textContent = 'AI: 3台';
            startNringWatch();
          } else {
            navigationState.nringRaceClass = (act === 'street3' || act === 'street5') ? 'street' : 'gtr';
            nringState.nringAiCount = (act === 'race5' || act === 'street5') ? 5 : 3;
            const bAi = document.getElementById('btn-nring-ai'); if (bAi) bAi.textContent = `AI: ${nringAiCount}台`;
            const rId = job.routeId || 'nring';
            if (rId !== 'nring') {
              const rtInfo = SHUTO_RACE_ROUTES[rId] || SHUTO_RACE_ROUTES.shuto_loop;
              runWithLoadingScreen(
                rtInfo.name || 'UMOU EXPRESSWAY RACE',
                `${rtInfo.jp || '首都高レース'} (${rtInfo.spec || ''}) コース・AI・グリッドを準備中...`,
                '交通流・シェーダー・レーシングラインを最適化中...',
                () => { startShutoRace(rId); syncHudVisibilityForMenu(); }
              );
            } else if (activeWorld === 'nring' && nringBuilt) {
              runWithLoadingScreen(
                'NYÜRÜNYÜRÜRING RACE',
                'ニュルニュル北コース (20.75km) グリッド・AI車両を配置中...',
                'ローリングスタート隊列・シェーダーを準備中...',
                () => { startNringRace(); syncHudVisibilityForMenu(); }
              );
            } else {
              startNringRace();
            }
          }
        } else {
          const cid = (job && job.cid) || 'docks';
          activeGameMode = preDriveStage.mode === 'timeattack' ? 'timeattack' : (preDriveStage.mode === 'drive' ? 'drive' : 'drift');
          selectedMenuCourse = cid;
          const course = MENU_REGISTRY.courses[cid] || MENU_REGISTRY.courses.docks;
          if (!userManualTire && selectTireEl) {
            const autoT = (activeGameMode === 'timeattack' || activeGameMode === 'race' || activeGameMode === 'drive') ? 'street' : 'drift';
            selectTireEl.value = autoT;
            liveSettings.tireCompound = autoT;
          }
          if (!userManualTcs) {
            setTcsEnabled(activeGameMode !== 'drift' && handlingStyle !== 'slide');
          }
          if (activeGameMode === 'timeattack') { state.totalScore = 0; state.currentCombo = 0; }
          if (cid === 'custom' || cid === 'nring') {
            course.warp();
            syncHudVisibilityForMenu();
          } else {
            const spId = (job && job.spawnId) || 'pa1';
            runWithLoadingScreen(
              course.name.toUpperCase(),
              `${course.jp} (${course.spec}) 地形・道路データを生成中...`,
              '交通流・シェーダーを最適化中...',
              async (onStep) => { if (cid === 'shuto') await warpToShutoAsync(spId, onStep); else if (cid === 'r10') await course.warp(spId,onStep); else course.warp(); syncHudVisibilityForMenu(); }
            );
          }
        }
      }

      function renderPreDriveShutoSpawnStep() {
        const box = document.getElementById('pd-shuto-spawn-container');
        if (!box) return;
        const kagoshima = preDriveStage.pendingLaunch?.cid === 'r10';
        const spots = kagoshima ? r10Spots.map(s => ({
          ...s,title:s.id==='school-return'?'姶良小学校南側':s.place,tag:s.id==='school-return'?'国道10号方面':s.dir > 0 ? '鹿児島方面' : '加治木方面'
        })) : [
          { id: 'pa1',       title: 'ウモウ PA (第1パーキング)',     sub: 'PA駐車場内から本線(外回り)へ合流してスタート', tag: '標準 / PA1' },
          { id: 'main_in',   title: '本線 内回り (反対車線)',        sub: '2層高架・対向12kmの本線内回りからスタート',   tag: '反対車線 / INBOUND' },
          { id: 'wangan_in', title: '湾岸線 西行き (反対車線)',      sub: '8.5km 湾岸線・反対車線ストレートからスタート', tag: '反対車線 / WEST' },
          { id: 'oval_pa',   title: '海ほたる オーバル PA (第2PA)',   sub: '東京湾上の海上オーバルPAからスタート',       tag: '海上 / PA2' },
          { id: 'wangan',    title: '湾岸線 東行き ストレート',      sub: '8.2km 超高速ストレート区間からスタート',     tag: '最高速 / WANGAN' },
          { id: 'bridge',    title: 'ベイブリッジ',                  sub: '斜張橋・海上高架エリアからスタート',         tag: '橋梁 / BRIDGE' },
          { id: 'cbd',       title: '都心環状 C1 (銀座・都心部)',     sub: 'ビル群を抜けるテクニカル高架区間',           tag: '都心 / C1' }
        ];
        box.innerHTML = `
          <div class="border-b border-white/15 pb-2">
            <div class="text-base font-black italic tracking-wide text-slate-100">${kagoshima ? '国道10号' : '羽毛高速'} スタート地点を選択</div>
            <div class="text-[11px] text-slate-400">どこから走り始めるか選んでください</div>
            ${kagoshima ? '<div class="text-[11px] text-slate-400">森南・宮島北の側道は入口まで走行可 ・ 車線幅と信号周期は推定<br><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors (ODbL)</a> ／ 国土地理院 標高タイルを加工</div>' : ''}
          </div>
          <div class="grid grid-cols-1 gap-2">
            ${spots.map(sp => `
              <button data-shuto-spawn="${sp.id}" class="umou-card p-3 text-left flex items-center justify-between gap-3 group">
                <div class="min-w-0">
                  <div class="text-sm font-black text-slate-100 group-hover:text-orange-400">${sp.title}</div>
                  <div class="text-[11px] text-slate-400">${sp.sub}</div>
                </div>
                <span class="mono text-[10px] font-bold text-orange-400 bg-orange-500/10 border border-orange-500/25 px-2 py-0.5 rounded-[2px] shrink-0">${sp.tag} →</span>
              </button>
            `).join('')}
          </div>
        `;
        box.querySelectorAll('[data-shuto-spawn]').forEach(btn => {
          btn.addEventListener('click', () => {
            initAudio();
            const spId = btn.getAttribute('data-shuto-spawn') || 'pa1';
            if (!kagoshima) spawnState.lastShutoSpawnId = spId;
            if (!preDriveStage.pendingLaunch) preDriveStage.pendingLaunch = { kind: 'course', cid: 'shuto' };
            preDriveStage.pendingLaunch.spawnId = spId;
            preDriveStage.step = 'time';
            renderPreDriveStage();
          });
        });
      }

      function renderPreDriveStage() {
        const badge = document.getElementById('pd-mode-badge');
        if (badge) badge.textContent = preDriveStage.mode === 'timeattack' ? 'TIME ATTACK' : (preDriveStage.mode === 'race' ? 'RACE' : (preDriveStage.mode === 'drive' ? 'DRIVE' : (preDriveStage.mode === 'police' ? 'POLICE CHASE' : 'DRIFT')));
        ['car', 'trans', 'handling', 'course', 'shuto_spawn', 'time'].forEach(stName => {
          const el = document.getElementById('pd-step-' + stName);
          if (!el) return;
          const isCur = (preDriveStage.step === stName);
          el.classList.toggle('hidden', !isCur);
          if (isCur) {
            el.classList.remove('pd-step-anim');
            void el.offsetWidth;
            el.classList.add('pd-step-anim');
          }
        });
        const pillsEl = document.getElementById('pd-step-pills');
        if (pillsEl) {
          const order = preDriveStage.mode === 'race'
            ? [['course', '1. レース'], ['car', '2. 車種'], ['trans', '3. AT/MT'], ['handling', '4. 挙動'], ['time', '5. 昼/夜']]
            : (preDriveStage.mode === 'drift'
              ? [['car', '1. 車種'], ['trans', '2. AT/MT'], ['course', '3. コース'], ['time', '4. 昼/夜']]
              : (preDriveStage.mode === 'police'
                ? [['car', '1. 車種'], ['trans', '2. AT/MT'], ['handling', '3. 挙動'], ['course', '4. モード'], ['time', '5. 昼/夜']]
                : [['car', '1. 車種'], ['trans', '2. AT/MT'], ['handling', '3. 挙動'], ['course', '4. コース'], ['time', '5. 昼/夜']]));
          pillsEl.innerHTML = order.map(([k, lbl], idx) =>
            `${idx > 0 ? '<span class="text-slate-600">/</span>' : ''}<span data-pd-pill="${k}" class="${preDriveStage.step === k ? 'text-orange-400' : 'text-slate-500'}">${lbl}</span>`
          ).join('');
        }
        if (preDriveStage.step === 'car') updatePreDriveCarInfo();
        if (preDriveStage.step === 'course') renderPreDriveCourseStep();
        if (preDriveStage.step === 'shuto_spawn') renderPreDriveShutoSpawnStep();
        syncHudVisibilityForMenu();
      }

      function enterPreDriveStage(mode) {
        clearPreDriveOutgoing();
        handlingStyle = (mode === 'drift') ? 'slide' : 'grip';
        const menuEl = document.getElementById('main-menu-overlay');
        const pdEl = document.getElementById('pre-drive-overlay');
        const finishEnter = () => {
          if (menuEl) menuEl.classList.remove('menu-leaving');
          preDriveStage.active = true;
          preDriveStage.mode = mode;
          preDriveStage.step = (mode === 'race') ? 'course' : 'car';
          preDriveStage.pendingLaunch = null;
          preDriveStage.inAir = false;
          preDriveStage.fallVy = 0;
          preDriveStage.heaveVel = 0;
          state.x = 0; state.y = 0; state.z = 0; state.yaw = 0;
          state.pitch = 0; state.roll = 0; state.heave = 0;
          state.pitchVel = 0; state.rollVel = 0;
          state.wheelSteer = [0, 0, 0, 0];
          if (pdEl) pdEl.classList.add('pd-entering');
          renderPreDriveStage();
          requestAnimationFrame(() => { if (pdEl) pdEl.classList.remove('pd-entering'); });
        };
        if (menuEl && !menuEl.classList.contains('hidden')) {
          menuEl.classList.add('menu-leaving');
          setTimeout(finishEnter, 230);
        } else {
          finishEnter();
        }
      }

      function updatePreDriveStage(dt) {
        if (!menuActive || !preDriveStage.active) return;

        // 1. Physical drive-away of the outgoing car (steering slightly right & accelerating forward-right)
        const out = preDriveStage.outgoing;
        if (out) {
          out.timer += dt;
          out.steer += (-0.24 - out.steer) * Math.min(1, 14 * dt);
          out.speed += 12.5 * dt;
          const yawRate = (out.speed / 2.72) * Math.tan(out.steer);
          out.yaw += yawRate * dt;
          out.x += Math.sin(out.yaw) * out.speed * dt;
          out.z += Math.cos(out.yaw) * out.speed * dt;
          out.wheelSpin += (out.speed / 0.33) * dt;
          out.root.position.set(out.x, out.y, out.z);
          out.root.rotation.y = out.yaw;
          out.chassis.rotation.x = -0.022 * Math.min(1, out.timer * 6);
          out.chassis.rotation.z = 0.014 * Math.min(1, out.timer * 5);
          for (let i = 0; i < 4; i++) {
            const w = out.wheels[i];
            if (!w) continue;
            if (w.isFront) w.piv.rotation.y = out.steer;
            if (w.spin) w.spin.rotation.x = out.wheelSpin;
          }
          if (out.timer > 1.25) clearPreDriveOutgoing();
        }

        // 2. Physical gravity drop + real spring-damper suspension compression on incoming car
        if (preDriveStage.inAir) {
          preDriveStage.fallVy -= 20.0 * dt;
          state.y += preDriveStage.fallVy * dt;
          if (state.y <= 0) {
            state.y = 0;
            preDriveStage.inAir = false;
            preDriveStage.heaveVel = preDriveStage.fallVy * 0.42;
            state.pitchVel = 0.32;
            state.rollVel = (Math.random() - 0.5) * 0.18;
            preDriveStage.fallVy = 0;
            if (typeof playImpactSound === 'function') playImpactSound(0.42);
          }
        } else {
          // Real 2nd-order spring-damper bounce & settle
          const omega0 = 17.0, zeta = 0.42;
          const accH = -(omega0 * omega0) * (state.heave || 0) - 2.0 * zeta * omega0 * preDriveStage.heaveVel;
          preDriveStage.heaveVel += accH * dt;
          state.heave = THREE.MathUtils.clamp((state.heave || 0) + preDriveStage.heaveVel * dt, -0.085, 0.055);
          state.pitchVel = (state.pitchVel || 0) + (-140 * (state.pitch || 0) - 11 * (state.pitchVel || 0)) * dt;
          state.pitch = (state.pitch || 0) + state.pitchVel * dt;
          state.rollVel = (state.rollVel || 0) + (-140 * (state.roll || 0) - 11 * (state.rollVel || 0)) * dt;
          state.roll = (state.roll || 0) + state.rollVel * dt;
        }
      }

      document.getElementById('btn-pd-prev')?.addEventListener('click', () => triggerPreDriveCarSwitch(-1));
      document.getElementById('btn-pd-next')?.addEventListener('click', () => triggerPreDriveCarSwitch(1));
      document.getElementById('btn-pd-confirm-car')?.addEventListener('click', () => {
        clearPreDriveOutgoing();
        state.x = 0; state.y = 0; state.z = 0; state.yaw = 0; state.heave = 0; state.pitch = 0; state.roll = 0;
        state.pitchVel = 0; state.rollVel = 0;
        state.wheelSteer = [0, 0, 0, 0];
        preDriveStage.inAir = false;
        preDriveStage.fallVy = 0;
        preDriveStage.heaveVel = 0;
        preDriveStage.step = 'trans';
        renderPreDriveStage();
      });
      document.getElementById('btn-pd-trans-at')?.addEventListener('click', () => {
        setTransmissionMode(false);
        preDriveStage.step = (preDriveStage.mode === 'drift') ? 'course' : 'handling';
        renderPreDriveStage();
      });
      document.getElementById('btn-pd-trans-mt')?.addEventListener('click', () => {
        setTransmissionMode(true);
        preDriveStage.step = (preDriveStage.mode === 'drift') ? 'course' : 'handling';
        renderPreDriveStage();
      });
      document.getElementById('btn-pd-handling-grip')?.addEventListener('click', () => {
        handlingStyle = 'grip';
        preDriveStage.step = (preDriveStage.mode === 'race') ? 'time' : 'course';
        renderPreDriveStage();
      });
      document.getElementById('btn-pd-handling-slide')?.addEventListener('click', () => {
        handlingStyle = 'slide';
        preDriveStage.step = (preDriveStage.mode === 'race') ? 'time' : 'course';
        renderPreDriveStage();
      });
      document.getElementById('btn-pd-time-day')?.addEventListener('click', () => { initAudio(); launchFromPreDrive('day'); });
      document.getElementById('btn-pd-time-night')?.addEventListener('click', () => { initAudio(); launchFromPreDrive('night'); });

      document.getElementById('btn-pd-back')?.addEventListener('click', () => {
        if (preDriveStage.mode === 'race') {
          if (preDriveStage.step === 'time') {
            preDriveStage.step = (preDriveStage.pendingLaunch && preDriveStage.pendingLaunch.act === 'watch') ? 'course' : 'handling';
            renderPreDriveStage();
            return;
          } else if (preDriveStage.step === 'handling') {
            preDriveStage.step = 'trans';
            renderPreDriveStage();
            return;
          } else if (preDriveStage.step === 'trans') {
            preDriveStage.step = 'car';
            renderPreDriveStage();
            return;
          } else if (preDriveStage.step === 'car') {
            preDriveStage.step = 'course';
            renderPreDriveStage();
            return;
          }
        } else if (preDriveStage.step === 'time') {
          preDriveStage.step = (['shuto','r10'].includes(preDriveStage.pendingLaunch?.cid)) ? 'shuto_spawn' : 'course';
          renderPreDriveStage();
          return;
        } else if (preDriveStage.step === 'shuto_spawn') {
          preDriveStage.step = 'course';
          renderPreDriveStage();
          return;
        } else if (preDriveStage.step === 'course') {
          preDriveStage.step = (preDriveStage.mode === 'drift') ? 'trans' : 'handling';
          renderPreDriveStage();
          return;
        } else if (preDriveStage.step === 'handling') {
          preDriveStage.step = 'trans';
          renderPreDriveStage();
          return;
        } else if (preDriveStage.step === 'trans') {
          preDriveStage.step = 'car';
          renderPreDriveStage();
          return;
        }
        {
          preDriveStage.active = false;
          clearPreDriveOutgoing();
          preDriveStage.inAir = false;
          state.x = 0; state.y = 0; state.z = 0; state.yaw = 0; state.heave = 0; state.pitch = 0;
          state.wheelSteer = [0, 0, 0, 0];
          menuSubMode = null;
          renderMainMenu();
          syncHudVisibilityForMenu();
        }
      });

      document.querySelectorAll('.sketch-mode-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const m = btn.getAttribute('data-sketch-mode');
          if (m === 'test100') {
            if (typeof startRaceTest100 === 'function') startRaceTest100();
            return;
          }
          if (m === 'drive' || m === 'timeattack' || m === 'race' || m === 'drift' || m === 'police') {
            enterPreDriveStage(m);
          } else {
            menuSubMode = m;
            renderMainMenu();
          }
        });
      });
      if (btnMenuBackEl) btnMenuBackEl.addEventListener('click', () => { menuSubMode = null; renderMainMenu(); });

      function openMenuSubModal(kind) {
        if (!menuSubModalEl || !menuSubModalBodyEl || !menuSubModalTitleEl) return;
        menuSubModalEl.classList.remove('hidden');
        if (kind === 'device') {
          menuSubModalTitleEl.textContent = 'DEVICE SETTING';
          const curPm = (typeof powerMode !== 'undefined') ? powerMode : 'normal';
          menuSubModalBodyEl.innerHTML = `
            <div class="grid grid-cols-2 gap-2">
              <button id="ms-touch" class="hud-btn py-2 font-bold">タッチ操作</button>
              <button id="ms-kb" class="hud-btn py-2 font-bold">キーボード</button>
              <button id="ms-tod" class="hud-btn py-2 font-bold">${timeOfDay === 'night' ? '夜モード' : (timeOfDay === 'dusk' ? '夕方モード' : '昼モード')}</button>
              <button id="ms-flt" class="hud-btn py-2 font-bold">カラグレ: ${getCamFilterLabel(camFilterMode)}</button>
              <button id="ms-snd" class="hud-btn py-2 font-bold">サウンド切替</button>
              <button id="ms-mob" class="hud-btn py-2 font-bold">スマホUI切替</button>
            </div>
            <label class="flex flex-col gap-1 mt-1">
              <span class="mono text-[10px] text-emerald-400 font-bold">省電力・描画モード</span>
              <select id="ms-power-mode" class="bg-slate-900 border border-white/15 rounded-[2px] px-2.5 py-2 text-xs text-white font-bold">
                <option value="normal" ${curPm === 'normal' ? 'selected' : ''}>通常モード（標準画質 / フルFPS）</option>
                <option value="eco" ${curPm === 'eco' ? 'selected' : ''}>節電モード（30fps上限 / 影OFF / 解像度80%）</option>
                <option value="ultra" ${curPm === 'ultra' ? 'selected' : ''}>超絶スーパー節電モード（20fps / 待機10fps / 超低解像度）</option>
              </select>
            </label>
            <div class="mt-2 pt-2.5 border-t border-white/10 flex flex-col gap-1.5">
              <span class="mono text-[10px] text-amber-400 font-bold">ベンチ試験モード（main 12km / 固定シード実走比較）</span>
              <div class="text-[10px] mono text-slate-400 leading-snug">通常ドライブと同一挙動（AT標準 / SH）・中央車線 約79km/h・交通90台</div>
              <div class="flex items-center gap-2 mt-0.5">
                <select id="ms-bench-seed" class="flex-1 bg-slate-900 border border-white/15 rounded-[2px] px-2.5 py-2 text-xs text-white font-bold">
                  <option value="42">Seed 42（標準）</option>
                  <option value="77">Seed 77</option>
                  <option value="123">Seed 123</option>
                </select>
                <button id="ms-bench-start" class="hud-btn-accent px-3 py-2 text-xs font-black whitespace-nowrap">▶ 試験条件でスタート</button>
              </div>
            </div>
            <div class="text-[10px] mono text-slate-400">※ ゲームパッドは接続すると自動で有効になります</div>
          `;
          document.getElementById('ms-touch')?.addEventListener('click', () => { document.getElementById('btn-input-touch')?.click(); menuSubModalEl.classList.add('hidden'); });
          document.getElementById('ms-kb')?.addEventListener('click', () => { document.getElementById('btn-input-keyboard')?.click(); menuSubModalEl.classList.add('hidden'); });
          document.getElementById('ms-tod')?.addEventListener('click', (e) => { setTimeOfDay(nextTimeOfDay(timeOfDay)); e.target.textContent = timeOfDay === 'night' ? '夜モード' : (timeOfDay === 'dusk' ? '夕方モード' : '昼モード'); });
          document.getElementById('ms-flt')?.addEventListener('click', (e) => { cycleCamFilter(); e.target.textContent = `カラグレ: ${getCamFilterLabel(camFilterMode)}`; });
          document.getElementById('ms-snd')?.addEventListener('click', () => document.getElementById('btn-mute')?.click());
          document.getElementById('ms-mob')?.addEventListener('click', () => document.getElementById('btn-mobile-ui')?.click());
          document.getElementById('ms-power-mode')?.addEventListener('change', (e) => {
            if (typeof applyPowerMode === 'function') applyPowerMode(e.target.value);
          });
          document.getElementById('ms-bench-start')?.addEventListener('click', () => {
            const seedEl = document.getElementById('ms-bench-seed');
            const seedVal = seedEl ? Number(seedEl.value) : 42;
            launchBenchTestMode(seedVal);
          });
        } else if (kind === 'car') {
          menuSubModalTitleEl.textContent = 'CAR SETTING';
          menuSubModalBodyEl.innerHTML = MENU_REGISTRY.quickOptions.map(q => {
            const sel = document.getElementById(q.targetSelectId);
            const cur = sel ? sel.value : q.options[0].value;
            const optsHtml = q.options.map(o => `<option value="${o.value}" ${o.value === cur ? 'selected' : ''}>${o.label}</option>`).join('');
            return `<label class="flex flex-col gap-1"><span class="mono text-[10px] text-slate-400">${q.label}</span><select data-target="${q.targetSelectId}" class="ms-car-sel bg-slate-900 border border-white/15 rounded px-2.5 py-2 text-xs text-white">${optsHtml}</select></label>`;
          }).join('') + `<button id="ms-open-tuning" class="hud-btn-accent py-2.5 font-black mt-1">🔧 詳細セッティング (SETUP)</button>`;
          menuSubModalBodyEl.querySelectorAll('.ms-car-sel').forEach(ms => {
            ms.addEventListener('change', () => {
              const target = document.getElementById(ms.getAttribute('data-target'));
              if (target) { target.value = ms.value; target.dispatchEvent(new Event('change')); }
              updateMenuHeroLabel();
            });
          });
          document.getElementById('ms-open-tuning')?.addEventListener('click', () => {
            menuSubModalEl.classList.add('hidden');
            openTuningDrawer(true);
          });
        } else {
          menuSubModalTitleEl.textContent = 'CREDIT';
          menuSubModalBodyEl.innerHTML = `
            <div class="space-y-2 text-[11px] leading-relaxed">
              <div class="font-bold text-orange-400">UMOU Racing // DRIFT & NYÜRÜNYÜRÜRING SIM</div>
              <p>・240Hz固定ステップ Pacejka タイヤ物理 & 4ch油圧ABS / ATTESA E-TS 制御</p>
              <p>・Digital Waveguide リアルタイムエンジン／ターボ音響合成</p>
              <p>・Nyürünyürüring North Loop 20.75km 標高・バンクデータ: OpenStreetMap contributors (ODbL)</p>
              <p>・3D Engine: Three.js r128</p>
            </div>
          `;
        }
      }
      document.getElementById('btn-menu-device')?.addEventListener('click', () => openMenuSubModal('device'));
            let carStudioOpen = false;
      let studioTab = 'car'; // 'car' | 'stance' | 'tune'
      let studioCamMode = 'orbit'; // 'orbit' | 'front' | 'rear' | 'wheel'
      let studioCustomYaw = null;
      let studioCustomPitch = 0.22;
      let studioRevHeld = false;
      let studioBlipHeld = false;
      let studioPedalFrac = 0;
      const mainMenuAsideEl = document.getElementById('main-menu-aside');
      const carStudioEl = document.getElementById('car-setting-studio');
      const studioTabBodyEl = document.getElementById('studio-tab-body');

      function openCarStudio(open = true) {
        carStudioOpen = !!open;
        if (mainMenuAsideEl) mainMenuAsideEl.classList.toggle('hidden', carStudioOpen);
        if (carStudioEl) {
          carStudioEl.classList.toggle('hidden', !carStudioOpen);
          carStudioEl.classList.toggle('flex', carStudioOpen);
        }
        if (carStudioOpen) {
          studioCamMode = 'static';
          studioCustomYaw = menuOrbitAngle;
          document.querySelectorAll('.studio-ang-btn').forEach(x => {
            x.classList.remove('border-orange-400/60', 'text-orange-300');
          });
          renderCarStudioTab();
        } else {
          studioRevHeld = false;
          studioBlipHeld = false;
        }
      }

      function applyCarPaintColor(hex, metalnessOpt, roughnessOpt) {
        const c = new THREE.Color(hex);
        const curV = selectCarEl ? selectCarEl.value : 'r33';
        let targetMat = null;
        if (curV === 'r33' && r33PaintMatRef) targetMat = r33PaintMatRef;
        else if ((curV === 'jdm' || curV === 'cc0') && jdmPaintMatRef) targetMat = jdmPaintMatRef;
        else if (curV === 'hatch' && hatchGroup.userData.paintMat) targetMat = hatchGroup.userData.paintMat;
        else if (curV === 'coupe' && coupeGroup.userData.paintMat) targetMat = coupeGroup.userData.paintMat;
        else if (curV === 'crown' && crownGroup.userData.paintMat) targetMat = crownGroup.userData.paintMat;
        else if ((curV === 'mitsu_i' || curV === 'mitsu_i_cup') && mitsuIGroup.userData.paintMat) targetMat = mitsuIGroup.userData.paintMat;
        else if (curV === 'wagonr_custom' && wagonrGroup.userData.paintMat) targetMat = wagonrGroup.userData.paintMat;
        else if (curV === 'kei' && keiPaintMatRef) targetMat = keiPaintMatRef;
        if (targetMat) {
          targetMat.color.copy(c);
          if (metalnessOpt !== undefined && !Number.isNaN(metalnessOpt)) targetMat.metalness = metalnessOpt;
          if (roughnessOpt !== undefined && !Number.isNaN(roughnessOpt)) targetMat.roughness = roughnessOpt;
          targetMat.needsUpdate = true;
        }
        if (curV === 'r33' && CAR_CAD_BLUEPRINTS && CAR_CAD_BLUEPRINTS.BCNR33_GT7_WIDEBODY) {
          CAR_CAD_BLUEPRINTS.BCNR33_GT7_WIDEBODY.meta.paintHex = hex;
        }
        if (typeof mpState !== 'undefined') {
          mpState.myColor = Number(hex);
          if (mpState.active && typeof mpPushProfileUpdate === 'function') mpPushProfileUpdate();
        }
      }

      function renderCarStudioTab() {
        if (!studioTabBodyEl) return;
        if (studioTab === 'car') {
          const carSel = document.getElementById('select-car');
          const drvSel = document.getElementById('select-drive');
          const tirSel = document.getElementById('select-tire');
          const paints = [
            { name: 'ミッドナイトパープル', hex: 0x150522, met: 0.68, rgh: 0.09 },
            { name: 'ディープベイサイドブルー', hex: 0x113278, met: 0.58, rgh: 0.09 },
            { name: 'チャンピオンシップホワイト', hex: 0xdce0e5, met: 0.14, rgh: 0.09 },
            { name: 'パールホワイト', hex: 0xd6dce4, met: 0.28, rgh: 0.09 },
            { name: 'ダークガンメタリック', hex: 0x353c47, met: 0.60, rgh: 0.10 },
            { name: 'オブシディアンブラック', hex: 0x101319, met: 0.48, rgh: 0.09 },
            { name: 'ディープソウルレッド', hex: 0x88131b, met: 0.50, rgh: 0.09 },
            { name: 'ダークレーシンググリーン', hex: 0x0f2d20, met: 0.48, rgh: 0.09 }
          ];
          studioTabBodyEl.innerHTML = `
            <div class="grid grid-cols-2 gap-2">
              <label class="flex flex-col gap-1">
                <span class="mono text-[10px] text-slate-400">車種</span>
                <select id="st-car" class="bg-slate-900 border border-white/15 rounded-[2px] px-2.5 py-2 text-xs text-white font-bold">
                  ${MENU_REGISTRY.quickOptions[0].options.map(o => `<option value="${o.value}" ${carSel?.value===o.value?'selected':''}>${o.label}</option>`).join('')}
                </select>
              </label>
              <label class="flex flex-col gap-1">
                <span class="mono text-[10px] text-slate-400">駆動方式</span>
                <select id="st-drive" class="bg-slate-900 border border-white/15 rounded-[2px] px-2.5 py-2 text-xs text-white font-bold">
                  <option value="awd" ${drvSel?.value==='awd'?'selected':''}>4WD (ATTESA)</option>
                  <option value="rwd" ${drvSel?.value==='rwd'?'selected':''}>FR (後輪駆動)</option>
                  <option value="fwd" ${drvSel?.value==='fwd'?'selected':''}>FF (前輪駆動)</option>
                </select>
              </label>
            </div>
            <label class="flex flex-col gap-1">
              <span class="mono text-[10px] text-slate-400">タイヤコンパウンド</span>
              <select id="st-tire" class="bg-slate-900 border border-white/15 rounded-[2px] px-2.5 py-2 text-xs text-white font-bold">
                <option value="drift" ${tirSel?.value==='drift'?'selected':''}>Drift</option>
                <option value="street" ${tirSel?.value==='street'?'selected':''}>Street</option>
                <option value="semislick" ${tirSel?.value==='semislick'?'selected':''}>Semi-Slick</option>
              </select>
            </label>
            <div class="flex flex-col gap-1.5 pt-1">
              <span class="mono text-[10px] text-slate-400">ボディカラー</span>
              <div class="grid grid-cols-4 gap-2">
                ${paints.map(p => `<button data-paint="${p.hex}" data-met="${p.met}" data-rgh="${p.rgh}" title="${p.name}" class="st-paint-btn h-8 rounded-lg border-2 border-white/25 hover:scale-105 transition" style="background:#${p.hex.toString(16).padStart(6,'0')}"></button>`).join('')}
              </div>
            </div>
          `;
          ['st-car', 'st-drive', 'st-tire'].forEach((id, idx) => {
            const targetId = ['select-car', 'select-drive', 'select-tire'][idx];
            document.getElementById(id)?.addEventListener('change', (e) => {
              const t = document.getElementById(targetId);
              if (t) { t.value = e.target.value; t.dispatchEvent(new Event('change')); }
              if (id === 'st-car') {
                const stDrv = document.getElementById('st-drive');
                if (stDrv && drvSel) stDrv.value = drvSel.value;
              }
              updateMenuHeroLabel();
            });
          });
          studioTabBodyEl.querySelectorAll('.st-paint-btn').forEach(b => {
            b.addEventListener('click', () => applyCarPaintColor(
              Number(b.getAttribute('data-paint')),
              Number(b.getAttribute('data-met')),
              Number(b.getAttribute('data-rgh'))
            ));
          });
        } else if (studioTab === 'stance') {
          const rh = liveSetup.rideHeightMm || 0;
          const wo = liveSetup.wheelOffsetMm || 0;
          const fc = liveSetup.frontCamberDeg ?? -2.2;
          const rc = liveSetup.rearCamberDeg ?? -1.6;
          studioTabBodyEl.innerHTML = `
            <div class="grid grid-cols-3 gap-1.5">
              <button data-st-preset="stock" class="st-preset-btn hud-btn py-1.5 text-[10px] font-bold">純正 STOCK</button>
              <button data-st-preset="track" class="st-preset-btn hud-btn py-1.5 text-[10px] font-bold text-emerald-300 border-emerald-400/35">サーキット</button>
              <button data-st-preset="stance" class="st-preset-btn hud-btn py-1.5 text-[10px] font-bold text-orange-300 border-orange-400/40">シャコタン</button>
            </div>
            <label class="flex flex-col gap-1">
              <div class="flex justify-between"><span class="text-slate-300 font-bold">車高 (Ride Height)</span><span id="st-val-rh" class="mono text-orange-300 font-bold">${rh > 0 ? '+' : ''}${rh} mm</span></div>
              <input id="st-rng-rh" type="range" min="-45" max="25" step="1" value="${rh}" class="w-full accent-orange-500 cursor-pointer" />
            </label>
            <label class="flex flex-col gap-1">
              <div class="flex justify-between"><span class="text-slate-300 font-bold">ホイール出面 (Spacer)</span><span id="st-val-wo" class="mono text-sky-300 font-bold">${wo > 0 ? '+' : ''}${wo} mm</span></div>
              <input id="st-rng-wo" type="range" min="-10" max="35" step="1" value="${wo}" class="w-full accent-sky-400 cursor-pointer" />
            </label>
            <label class="flex flex-col gap-1">
              <div class="flex justify-between"><span class="text-slate-300 font-bold">フロントキャンバー</span><span id="st-val-fc" class="mono text-amber-300 font-bold">${fc.toFixed(1)}°</span></div>
              <input id="st-rng-fc" type="range" min="-8.0" max="0.0" step="0.2" value="${fc}" class="w-full accent-amber-400 cursor-pointer" />
            </label>
            <label class="flex flex-col gap-1">
              <div class="flex justify-between"><span class="text-slate-300 font-bold">リアキャンバー</span><span id="st-val-rc" class="mono text-amber-300 font-bold">${rc.toFixed(1)}°</span></div>
              <input id="st-rng-rc" type="range" min="-8.0" max="0.0" step="0.2" value="${rc}" class="w-full accent-amber-400 cursor-pointer" />
            </label>
          `;
          const bindStance = (id, valId, key, fmt) => {
            document.getElementById(id)?.addEventListener('input', (e) => {
              const v = parseFloat(e.target.value);
              liveSetup[key] = v;
              const vEl = document.getElementById(valId);
              if (vEl) vEl.textContent = fmt(v);
            });
          };
          bindStance('st-rng-rh', 'st-val-rh', 'rideHeightMm', v => `${v > 0 ? '+' : ''}${v} mm`);
          bindStance('st-rng-wo', 'st-val-wo', 'wheelOffsetMm', v => `${v > 0 ? '+' : ''}${v} mm`);
          bindStance('st-rng-fc', 'st-val-fc', 'frontCamberDeg', v => `${v.toFixed(1)}°`);
          bindStance('st-rng-rc', 'st-val-rc', 'rearCamberDeg', v => `${v.toFixed(1)}°`);
          studioTabBodyEl.querySelectorAll('.st-preset-btn').forEach(b => {
            b.addEventListener('click', () => {
              const p = b.getAttribute('data-st-preset');
              if (p === 'stock') { liveSetup.rideHeightMm = 0; liveSetup.wheelOffsetMm = 0; liveSetup.frontCamberDeg = -1.2; liveSetup.rearCamberDeg = -1.0; }
              else if (p === 'track') { liveSetup.rideHeightMm = -22; liveSetup.wheelOffsetMm = 14; liveSetup.frontCamberDeg = -3.4; liveSetup.rearCamberDeg = -2.2; }
              else { liveSetup.rideHeightMm = -42; liveSetup.wheelOffsetMm = 28; liveSetup.frontCamberDeg = -6.8; liveSetup.rearCamberDeg = -5.6; }
              renderCarStudioTab();
            });
          });
        } else {
          studioTabBodyEl.innerHTML = `
            <label class="flex flex-col gap-1">
              <div class="flex justify-between"><span class="text-slate-300 font-bold">LSDロック率</span><span id="st-val-lsd" class="mono text-sky-300 font-bold">${lsdLockPct}%</span></div>
              <input id="st-rng-lsd" type="range" min="0" max="100" step="5" value="${lsdLockPct}" class="w-full accent-sky-400 cursor-pointer" />
            </label>
            <label class="flex flex-col gap-1">
              <div class="flex justify-between"><span class="text-slate-300 font-bold">ステアアシスト</span><span id="st-val-ast" class="mono text-orange-300 font-bold">${assistPct}%</span></div>
              <input id="st-rng-ast" type="range" min="0" max="100" step="5" value="${assistPct}" class="w-full accent-orange-500 cursor-pointer" />
            </label>
            <label class="flex flex-col gap-1">
              <div class="flex justify-between"><span class="text-slate-300 font-bold">前後ブレーキバランス</span><span id="st-val-bb" class="mono text-rose-300 font-bold">${Math.round(liveSetup.brakeBiasFrontPct ?? 66)}% F</span></div>
              <input id="st-rng-bb" type="range" min="45" max="75" step="1" value="${Math.round(liveSetup.brakeBiasFrontPct ?? 66)}" class="w-full accent-rose-400 cursor-pointer" />
            </label>
            <button id="st-open-full-setup" class="hud-btn-accent py-2 font-black mt-1">🔧 すべての詳細セッティングを開く</button>
          `;
          document.getElementById('st-rng-lsd')?.addEventListener('input', (e) => {
            const r = document.getElementById('range-lsd');
            if (r) { r.value = e.target.value; r.dispatchEvent(new Event('input')); }
            const v = document.getElementById('st-val-lsd'); if (v) v.textContent = `${e.target.value}%`;
          });
          document.getElementById('st-rng-ast')?.addEventListener('input', (e) => {
            const r = document.getElementById('range-assist');
            if (r) { r.value = e.target.value; r.dispatchEvent(new Event('input')); }
            const v = document.getElementById('st-val-ast'); if (v) v.textContent = `${e.target.value}%`;
          });
          document.getElementById('st-rng-bb')?.addEventListener('input', (e) => {
            liveSetup.brakeBiasFrontPct = Math.round(parseFloat(e.target.value));
            if (typeof setupCacheVersion !== "undefined") customState.setupCacheVersion++;
            const v = document.getElementById('st-val-bb'); if (v) v.textContent = `${liveSetup.brakeBiasFrontPct}% F`;
          });
          document.getElementById('st-open-full-setup')?.addEventListener('click', () => openTuningDrawer(true));
        }
      }

      document.getElementById('btn-menu-car')?.addEventListener('click', () => openCarStudio(true));
      document.getElementById('btn-studio-back')?.addEventListener('click', () => openCarStudio(false));
      document.querySelectorAll('.studio-tab-btn').forEach(b => {
        b.addEventListener('click', () => {
          studioTab = b.getAttribute('data-studio-tab');
          document.querySelectorAll('.studio-tab-btn').forEach(x => {
            const act = x === b;
            x.className = act ? 'studio-tab-btn py-1.5 rounded-[2px] text-[11px] font-bold bg-orange-500 text-black' : 'studio-tab-btn py-1.5 rounded-[2px] text-[11px] font-bold text-zinc-400 hover:text-white';
          });
          renderCarStudioTab();
        });
      });
      document.querySelectorAll('.studio-ang-btn').forEach(b => {
        b.addEventListener('click', () => {
          studioCamMode = b.getAttribute('data-cam-ang');
          studioCustomYaw = studioCamMode === 'orbit' ? null : studioCustomYaw;
          document.querySelectorAll('.studio-ang-btn').forEach(x => {
            const act = x === b;
            x.classList.toggle('border-orange-400/60', act);
            x.classList.toggle('text-orange-300', act);
          });
        });
      });
      const btnStudioRev = document.getElementById('btn-studio-rev');
      const btnStudioBlip = document.getElementById('btn-studio-blip');
      const studioThrSlider = document.getElementById('studio-thr-slider');
      const studioThrVal = document.getElementById('studio-thr-val');
      if (studioThrSlider) {
        studioThrSlider.addEventListener('input', (e) => {
          initAudio();
          studioPedalFrac = parseFloat(e.target.value) / 100;
          if (studioThrVal) studioThrVal.textContent = `${e.target.value}%`;
        });
      }
      if (btnStudioBlip) {
        const startBlip = (e) => { e.preventDefault(); initAudio(); studioBlipHeld = true; };
        btnStudioBlip.addEventListener('mousedown', startBlip);
        btnStudioBlip.addEventListener('touchstart', startBlip, { passive: false });
      }
      if (btnStudioRev) {
        const startRev = (e) => { e.preventDefault(); initAudio(); studioRevHeld = true; };
        const stopRev = () => { studioRevHeld = false; studioBlipHeld = false; };
        btnStudioRev.addEventListener('mousedown', startRev);
        btnStudioRev.addEventListener('touchstart', startRev, { passive: false });
        window.addEventListener('mouseup', stopRev);
        window.addEventListener('touchend', stopRev);
        window.addEventListener('touchcancel', stopRev);
      }
      // Allow dragging on main menu background to orbit the car freely in Car Studio
      const menuOverlayEl = document.getElementById('main-menu-overlay');
      if (menuOverlayEl) {
        let dragStart = null;
        menuOverlayEl.addEventListener('pointerdown', (e) => {
          if (!menuActive || e.target !== menuOverlayEl) return;
          dragStart = { x: e.clientX, y: e.clientY, yaw: studioCustomYaw !== null ? studioCustomYaw : menuOrbitAngle, pitch: studioCustomPitch };
        });
        window.addEventListener('pointermove', (e) => {
          if (!dragStart) return;
          studioCamMode = 'static';
          studioCustomYaw = dragStart.yaw - (e.clientX - dragStart.x) * 0.008;
          document.querySelectorAll('.studio-ang-btn').forEach(x => x.classList.remove('border-orange-400/60', 'text-orange-300'));
          studioCustomPitch = THREE.MathUtils.clamp(dragStart.pitch + (e.clientY - dragStart.y) * 0.004, 0.05, 0.65);
        });
        window.addEventListener('pointerup', () => { dragStart = null; });
      }
      document.getElementById('btn-menu-credit')?.addEventListener('click', () => openMenuSubModal('credit'));
      document.getElementById('btn-menu-submodal-close')?.addEventListener('click', () => menuSubModalEl?.classList.add('hidden'));

      function updateMenuHeroLabel() {
        const carSel = document.getElementById('select-car');
        const carOpt = MENU_REGISTRY.quickOptions[0].options.find(o => o.value === (carSel ? carSel.value : 'r33'));
        const codeEl = document.getElementById('menu-hero-car-code');
        const specEl = document.getElementById('menu-hero-car-spec');
        if (codeEl && carOpt) codeEl.textContent = carOpt.code || carOpt.label;
        if (specEl && carOpt) specEl.textContent = carOpt.spec || '';
      }

      function openMainMenu() {
        if (pauseActive && typeof closePauseMenu === 'function') closePauseMenu();
        clearAllInputs();
        if (typeof preDriveStage !== 'undefined') {
          preDriveStage.active = false;
          clearPreDriveOutgoing();
          preDriveStage.inAir = false;
        }
        if (typeof shutoPoliceWatchMode !== 'undefined' && shutoPoliceWatchMode) {
          policeState.shutoPoliceWatchMode = false;
          policeState.shutoPoliceWatchTime = 0;
          if (typeof _pwCamPos !== 'undefined') _pwCamPos.ready = false;
          if (typeof stopPoliceSiren === 'function') stopPoliceSiren();
          if (typeof toggleShutoPoliceChase === 'function') toggleShutoPoliceChase(false);
          if (typeof carRoot !== 'undefined' && carRoot) carRoot.visible = true;
        }
        menuSubMode = null;
        if (typeof openCarStudio === 'function') openCarStudio(false);
        menuActive = true;
        switchToDocks();
        resetCar();
        renderMainMenu();
        syncHudVisibilityForMenu();
      }

      document.getElementById('btn-open-menu').addEventListener('click', openMainMenu);

      // ============================================================
      // 7C. LIVE TUNING / SETTING MODE CONTROLLER (Extensible Schema)
      // ============================================================

export { menuActive, activeGameMode, selectedMenuCourse, menuOrbitAngle, MENU_REGISTRY, syncHudVisibilityForMenu, menuSubMode, menuCourseEl, applyShutoPoliceWatchCamera, cycleShutoPoliceWatchCam, renderMainMenu, handlingStyle, preDriveStage, clearPreDriveOutgoing, setTransmissionMode, triggerPreDriveCarSwitch, updatePreDriveStage, carStudioOpen, studioCamMode, studioCustomYaw, studioCustomPitch, studioRevHeld, studioBlipHeld, studioPedalFrac, carStudioEl, applyCarPaintColor, menuOverlayEl, updateMenuHeroLabel, openMainMenu };
