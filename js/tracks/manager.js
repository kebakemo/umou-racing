import "./gridmap.js";
import { UmouSettings, formatBestLapText, _bootLogLines, reportBootProgress } from "../config.js";
import { liveSetup, CAR_PARAMS } from "../physics/tire.js";
import { renderer, scene, patchSceneMaterialsForAtmos, camera, docksWorldGroup, circuitWorldGroup, tougeWorldGroup, corkscrewWorldGroup, showcaseWorldGroup, activeWorld, rendererState } from "../graphics/renderer.js";
import { circuitNodes, circuitClosestIdx, buildDriftCircuitWorld, circuitState } from "./circuit.js";
import { tougeNodes, tougeClosestIdx, buildTougeWorld, tougeState } from "./touge.js";
import { corkscrewNodes, corkscrewClosestIdx, corkscrewProgress } from "./corkscrewState.js";
import { wipCircuitWorldGroup } from "./wip.js";
import { buildCorkscrewWorld } from "./corkscrew.js";
import { nringWorldGroup, updateNringChunks, nringNodes, nringAiCount, nringBuilt, nringClosestIdx, buildNringWorld, nringState } from "./nring.js";
import { clearTireEffects } from "../graphics/effects.js";
import { tcsEnabled, togglePill, indTcs, inputState } from "../core/input.js";
import { raceTest100WorldGroup } from "./raceTest.js";
import { state, nringSavedOverrides, showCourseToast, restoreNringOverrides, resetDynamicState, warpToDragStart } from "../core/state.js";
import { baylineWorldGroup } from "./bayline.js";
import { shutoWorldGroup, shutoRoadObj, shutoQueryHint, shutoState } from "./shuto.js";
import { warpToShutoAsync, hideNring, switchToDocks } from "./spawn.js";
import { gridmapWorldGroup } from "./gridmap.js";
import { customWorldGroup, hideCustom, resetCar, selectTireEl, liveSettings } from "./custom.js";
import { telemetry } from "../graphics/vehicle.js";
import { spawnNringAiBattle } from "../ui/navigation.js";
import { exitNringSpecialModes, startNringRace, startNringWatch } from "../modes/race.js";
import { spatialWarpPending, hudState } from "../ui/hud.js";
import { routeGroup, loadR10 } from "./r10/world.js";
import { menuActive, menuState, syncHudVisibilityForMenu } from "../ui/menu.js";

function syncWorldVisibilityAndPanels(targetWorld) {
        routeGroup.visible = !menuActive && targetWorld === 'r10';
        document.getElementById('r10-panel')?.classList.toggle('hidden', !routeGroup.visible);
        if (typeof menuActive !== 'undefined' && menuActive) {
          if (typeof showcaseWorldGroup !== 'undefined') showcaseWorldGroup.visible = true;
          docksWorldGroup.visible = false;
          circuitWorldGroup.visible = false;
          tougeWorldGroup.visible = false;
          if (typeof corkscrewWorldGroup !== 'undefined') corkscrewWorldGroup.visible = false;
          if (typeof wipCircuitWorldGroup !== 'undefined') wipCircuitWorldGroup.visible = false;
          if (typeof baylineWorldGroup !== 'undefined') baylineWorldGroup.visible = false;
          if (typeof shutoWorldGroup !== 'undefined') shutoWorldGroup.visible = false;
          if (typeof raceTest100WorldGroup !== 'undefined') raceTest100WorldGroup.visible = false;
          nringWorldGroup.visible = false;
          if (typeof customWorldGroup !== 'undefined') customWorldGroup.visible = false;
          if (typeof gridmapWorldGroup !== 'undefined') gridmapWorldGroup.visible = false;
          return;
        }
        if(targetWorld!=='test100') raceTest100WorldGroup.visible=false;
        docksWorldGroup.visible = (targetWorld === 'docks' || targetWorld === 'drag');
        circuitWorldGroup.visible = (targetWorld === 'circuit');
        tougeWorldGroup.visible = (targetWorld === 'touge');
        if (typeof corkscrewWorldGroup !== 'undefined') corkscrewWorldGroup.visible = (targetWorld === 'corkscrew');
        if (typeof wipCircuitWorldGroup !== 'undefined') wipCircuitWorldGroup.visible = (targetWorld === 'wip_circuit');
        if (typeof baylineWorldGroup !== 'undefined') baylineWorldGroup.visible = (targetWorld === 'bayline');
        if (typeof shutoWorldGroup !== 'undefined') shutoWorldGroup.visible = (targetWorld === 'shuto');
        nringWorldGroup.visible = (targetWorld === 'nring');
        if (typeof customWorldGroup !== 'undefined') customWorldGroup.visible = (targetWorld === 'custom');
        if (typeof gridmapWorldGroup !== 'undefined') gridmapWorldGroup.visible = (targetWorld === 'gridmap');
        if (targetWorld !== 'custom' && typeof hideCustom === 'function') hideCustom();
        if (targetWorld !== 'nring' && typeof exitNringSpecialModes === 'function') exitNringSpecialModes();

        document.getElementById('drag-panel')?.classList.toggle('hidden', targetWorld !== 'docks');
        document.getElementById('circuit-panel')?.classList.toggle('hidden', targetWorld !== 'circuit');
        document.getElementById('touge-panel')?.classList.toggle('hidden', targetWorld !== 'touge' && targetWorld !== 'corkscrew');
        document.getElementById('bayline-panel')?.classList.toggle('hidden', targetWorld !== 'bayline' && targetWorld !== 'shuto');
        document.getElementById('nring-panel')?.classList.toggle('hidden', targetWorld !== 'nring');
        document.getElementById('custom-panel')?.classList.toggle('hidden', targetWorld !== 'custom');

        const tTitle = document.getElementById('touge-title');
        if (tTitle) tTitle.textContent = targetWorld === 'corkscrew' ? 'CORKSCREW GP 3.60km' : 'TOUGE DOWNHILL 3.4km';
        const curCarId = (typeof CAR_PARAMS !== 'undefined' && CAR_PARAMS.carId) || (typeof selectedCarId !== 'undefined' ? selectedCarId : 'r33');
        const _shutoBestKey = (typeof shutoQueryHint !== 'undefined' && shutoQueryHint && shutoQueryHint.seg === 'main_in') ? 'shuto_v2_main_in' : 'shuto_v2_main';
        const savedBest = UmouSettings.getBestLap(targetWorld === 'shuto' ? _shutoBestKey : targetWorld, curCarId);
        const bestFmt = formatBestLapText(savedBest);
        const tBest = document.getElementById('touge-best');
        if (tBest) {
          tBest.classList.toggle('hidden', targetWorld !== 'corkscrew');
          tBest.textContent = targetWorld === 'corkscrew' ? bestFmt : 'BEST --:--.--';
        }
        const cBest = document.getElementById('circuit-best-lap');
        if (cBest) cBest.textContent = targetWorld === 'circuit' ? bestFmt : 'BEST --:--.--';
        const bBest = document.getElementById('bayline-best');
        if (bBest) bBest.textContent = (targetWorld === 'bayline' || targetWorld === 'shuto') ? bestFmt : 'BEST --:--.--';
        if (typeof telemetry !== 'undefined') {
          telemetry.circuitBestText = (savedBest > 0 && targetWorld !== 'nring') ? bestFmt : '';
          telemetry.nringBestText = (savedBest > 0 && targetWorld === 'nring') ? bestFmt : '';
        }
        state.bestLapSec = (targetWorld !== 'nring' && targetWorld !== 'corkscrew' && savedBest > 0) ? savedBest : 0;
        state.nurbBestLap = ((targetWorld === 'corkscrew' || targetWorld === 'nring') && savedBest > 0) ? savedBest : null;
        state.nringBestSec = (targetWorld === 'nring' && savedBest > 0) ? savedBest : 0;
        state.corkscrewCp = 0;
        state.shutoCp = 0;
        state.mainInCp = 0;
        state.nringRoadY = undefined;
      }

      function warpToDriftCircuit() {
        hudState.spatialWarpPending = true;
        restoreNringOverrides();
        resetDynamicState();
        clearTireEffects();
        buildDriftCircuitWorld();
        hideNring();
        rendererState.activeWorld = 'circuit';
        liveSetup.physicsMode = 'existing';
        syncWorldVisibilityAndPanels('circuit');
        circuitState.circuitClosestIdx = 0;
        const n0 = circuitNodes[0];
        state.x = n0.x; state.z = n0.z; state.y = n0.y;
        updateNringChunks(n0.x, n0.z, true);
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

      export async function warpToR10(id='kajiki',onStep) {
        let pose;
        try {
          pose = await loadR10(scene,id,onStep);
        } catch (err) {
          console.error(err);
          menuState.menuActive = true;
          syncHudVisibilityForMenu();
          alert('国道10号を読み込めませんでした。接続を確認してもう一度お試しください。');
          return;
        }
        hudState.spatialWarpPending = true;
        restoreNringOverrides();
        resetDynamicState();
        clearTireEffects();
        hideNring();
        rendererState.activeWorld = 'r10';
        liveSetup.physicsMode = 'existing';
        syncWorldVisibilityAndPanels('r10');
        const n0 = pose;
        state.x = n0.x; state.z = n0.z; state.y = n0.y;
        state.vx = 0; state.vz = 0;
        state.yaw = pose.yaw;
        state.yawRate = 0;
        state.heave = 0; state.heaveVel = 0; state.heaveFzDelta = 0; state.prevRoadYValid = false; state.smoothRoadVyInit = false;
        state.airborne = false; state.vy = 0; state.physY = state.y; state.contactScale = 1.0;
        state.steerAngle = 0;
        state.wheelOmega = [0, 0, 0, 0];
        state.wheelLatForce = [0, 0, 0, 0]; state.wheelLonForce = [0, 0, 0, 0];
        state.nurbStartTime = performance.now();
      }

      function warpToTouge() {
        hudState.spatialWarpPending = true;
        restoreNringOverrides();
        resetDynamicState();
        clearTireEffects();
        buildTougeWorld();
        hideNring();
        rendererState.activeWorld = 'touge';
        liveSetup.physicsMode = 'existing';
        syncWorldVisibilityAndPanels('touge');
        tougeState.tougeClosestIdx = 0;
        const n0 = tougeNodes[0];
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
      }

      function warpToCorkscrew() {
        hudState.spatialWarpPending = true;
        restoreNringOverrides();
        resetDynamicState();
        clearTireEffects();
        buildCorkscrewWorld();
        hideNring();
        rendererState.activeWorld = 'corkscrew';
        liveSetup.physicsMode = 'existing';
        syncWorldVisibilityAndPanels('corkscrew');
        corkscrewProgress.corkscrewClosestIdx = 0;
        const n0 = corkscrewNodes[0];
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

      document.getElementById('btn-warp-docks')?.addEventListener('click', () => { switchToDocks(); resetCar(); });
      document.getElementById('btn-warp-drag')?.addEventListener('click', () => { switchToDocks(); warpToDragStart(); });
      document.getElementById('btn-warp-circuit')?.addEventListener('click', warpToDriftCircuit);

      document.getElementById('btn-warp-shuto')?.addEventListener('click', () => {
        runWithLoadingScreen('UMOU EXPRESSWAY', '羽毛高速・湾岸JCT・ウモウPAを生成中...', '首都高C1・つばさ橋・交通流を準備中...', (onStep) => warpToShutoAsync(undefined, onStep));
      });

      const loadingScreenEl = document.getElementById('loading-screen');
      const loadingBarEl = document.getElementById('loading-bar');
      const loadingPctEl = document.getElementById('loading-pct');
      const loadingStatusEl = document.getElementById('loading-status');
      const loadingTitleEl = document.getElementById('loading-title');
      let _loadCurPct = 0, _loadTargetPct = 0, _loadAnimRaf = 0, _loadHideTimer = 0, _loadFadePending = false;
      function _stepLoadingBar() {
        _loadAnimRaf = 0;
        const diff = _loadTargetPct - _loadCurPct;
        if (Math.abs(diff) < 0.35) {
          _loadCurPct = _loadTargetPct;
        } else {
          _loadCurPct += diff * 0.16;
          _loadAnimRaf = requestAnimationFrame(_stepLoadingBar);
        }
        if (loadingBarEl) loadingBarEl.style.width = `${_loadCurPct.toFixed(1)}%`;
        if (loadingPctEl) loadingPctEl.textContent = `${Math.round(_loadCurPct)}%`;
        if (_loadFadePending && _loadCurPct >= 99.5) {
          _loadFadePending = false;
          if (loadingScreenEl) {
            loadingScreenEl.classList.add('opacity-0', 'pointer-events-none');
            clearTimeout(_loadHideTimer);
            _loadHideTimer = setTimeout(() => {
              if (loadingScreenEl.classList.contains('opacity-0')) loadingScreenEl.classList.add('hidden');
            }, 350);
          }
        }
      }
      function setLoadingState(pct, statusText, titleText, detailText, stepLabel) {
        clearTimeout(_loadHideTimer);
        _loadFadePending = false;
        if (loadingTitleEl && titleText) {
          if (titleText.startsWith('UMOU Racing ')) {
            const ver = titleText.slice('UMOU Racing '.length);
            loadingTitleEl.innerHTML = `UMOU Racing <span class="text-orange-400">${ver}</span>`;
          } else {
            loadingTitleEl.textContent = titleText;
          }
        }
        if (loadingStatusEl && statusText) {
          loadingStatusEl.classList.remove('text-rose-400');
          loadingStatusEl.textContent = statusText;
        }
        const detEl = document.getElementById('loading-detail');
        if (detEl && detailText) detEl.textContent = detailText;
        const stepEl = document.getElementById('loading-step');
        if (stepEl && stepLabel) stepEl.textContent = stepLabel;
        if (typeof reportBootProgress === 'function' && statusText) {
          reportBootProgress(pct, statusText, detailText || '', stepLabel || '');
        }
        const clampedPct = THREE.MathUtils.clamp(pct, 0, 100);
        _loadTargetPct = clampedPct;
        _loadCurPct = clampedPct;
        if (loadingBarEl) loadingBarEl.style.width = `${_loadCurPct.toFixed(1)}%`;
        if (loadingPctEl) loadingPctEl.textContent = `${Math.round(_loadCurPct)}%`;
        if (loadingScreenEl) {
          loadingScreenEl.classList.remove('hidden', 'opacity-0', 'pointer-events-none');
        }
        if (!_loadAnimRaf) _loadAnimRaf = requestAnimationFrame(_stepLoadingBar);
      }
      function hideLoadingScreen() {
        if (!loadingScreenEl) return;
        _loadTargetPct = 100;
        _loadFadePending = true;
        if (!_loadAnimRaf) _loadAnimRaf = requestAnimationFrame(_stepLoadingBar);
      }
      const _compiledWorldKeys = new Set();
      function _compileWorldOnce(key) {
        if (!key || _compiledWorldKeys.has(key)) return 'cached';
        _compiledWorldKeys.add(key);
        const tc0 = performance.now();
        const chList = (typeof shutoRoadObj !== 'undefined' && shutoRoadObj && shutoRoadObj.group && shutoRoadObj.group.userData && shutoRoadObj.group.userData.chunks) ? shutoRoadObj.group.userData.chunks : null;
        const savedVis = chList ? chList.map(c => c.group.visible) : null;
        try {
          if (typeof renderer === 'undefined') return 'no-renderer';
          if (chList) { for (let i = 0; i < chList.length; i++) chList[i].group.visible = true; }
          if (typeof renderer.compile === 'function') {
            renderer.compile(scene, camera);
            return `sync ${Math.round(performance.now() - tc0)}ms`;
          }
        } catch (e) {
          return 'err';
        } finally {
          if (chList && savedVis) { for (let i = 0; i < chList.length; i++) chList[i].group.visible = savedVis[i]; }
        }
        return 'none';
      }
      function runWithLoadingScreen(titleText, status1, status2, buildFn, afterFn) {
        _bootLogLines.length = 0;
        const tOpen = performance.now();
        setLoadingState(8, status1, titleText, 'ロード画面を準備中...', 'STEP 0/7');
        const onStep = (st) => {
          if (st.done) {
            if (st.prevLabel) reportBootProgress(98, `完了: ${st.prevLabel} (${st.prevMs}ms)`, '最終処理中...', 'STEP 7/7');
            return;
          }
          const detail = st.prevLabel ? `${st.detail} (前工程 ${st.prevLabel}: ${st.prevMs}ms)` : st.detail;
          setLoadingState(st.pct, status1, titleText, detail, st.step);
        };
        // Guarantee the loading overlay paints BEFORE heavy world build (WebKit/Safari safe)
        requestAnimationFrame(() => setTimeout(async () => {
          const tBuild0 = performance.now();
          if (buildFn) {
            const ret = buildFn(onStep);
            if (ret && typeof ret.then === 'function') await ret;
          }
          const buildMs = Math.round(performance.now() - tBuild0);
          setLoadingState(97, 'シェーダー事前コンパイル中...', titleText, '走行中のプチフリ防止のため全チャンクを事前準備中...', 'FINAL');
          await new Promise(res => requestAnimationFrame(() => setTimeout(res, 0)));
          const compInfo = _compileWorldOnce(titleText);
          const totalMs = Math.round(performance.now() - tOpen);
          window.__lastLoadTiming = { world: titleText, buildMs, compInfo, totalMs };
          setLoadingState(100, `コース準備完了 (${totalMs}ms)`, titleText, `構築: ${buildMs}ms / シェーダー: ${compInfo}`, 'DONE');
          setTimeout(() => {
            if (afterFn) afterFn();
            hideLoadingScreen();
          }, 40);
        }, 16));
      }

      function warpToNring() {
        if (!nringBuilt) {
          _bootLogLines.length = 0;
          setLoadingState(18, 'ニュルニュルブリンク北コース (20.8km) 生成開始...', 'NYÜRÜNYÜRÜRING NORTH LOOP', '標高プロファイル・地形メッシュを構築中...', 'STEP 01/04');
          const _tN0 = performance.now();
          requestAnimationFrame(() => setTimeout(() => {
            setLoadingState(52, '路面・縁石・トラックサイドを構築中...', 'NYÜRÜNYÜRÜRING NORTH LOOP', 'バリア・森林インスタンス・看板を配置中...', 'STEP 02/04');
            const _tNb0 = performance.now();
            warpToNringCore();
            const _nbMs = Math.round(performance.now() - _tNb0);
            const _ncInfo = _compileWorldOnce('NYÜRÜNYÜRÜRING NORTH LOOP');
            const _nTot = Math.round(performance.now() - _tN0);
            window.__lastLoadTiming = { world: 'nring', buildMs: _nbMs, compInfo: _ncInfo, totalMs: _nTot };
            setLoadingState(100, `コース準備完了 (${_nTot}ms)`, 'NYÜRÜNYÜRÜRING NORTH LOOP', `構築: ${_nbMs}ms / シェーダー: ${_ncInfo}`, 'STEP 04/04');
            setTimeout(() => {
              hideLoadingScreen();
              const act = window.__pendingNringAction;
              window.__pendingNringAction = null;
              if (act === 'race') startNringRace();
              else if (act === 'watch') startNringWatch();
              if (typeof window.__pendingMpWarpCallback === 'function') {
                const cb = window.__pendingMpWarpCallback;
                window.__pendingMpWarpCallback = null;
                cb();
              }
            }, 40);
          }, 16));
          return;
        }
        warpToNringCore();
        const act = window.__pendingNringAction;
        window.__pendingNringAction = null;
        if (typeof window.__pendingMpWarpCallback === 'function') {
          const cb = window.__pendingMpWarpCallback;
          window.__pendingMpWarpCallback = null;
          cb();
        }
        if (act === 'race') startNringRace();
        else if (act === 'watch') startNringWatch();
      }
      function warpToNringCore() {
        if (typeof exitNringSpecialModes === 'function') exitNringSpecialModes();
        hudState.spatialWarpPending = true;
        clearTireEffects();
        resetDynamicState();
        buildNringWorld();
        rendererState.activeWorld = 'nring';
        liveSetup.physicsMode = 'real';
        if (!nringSavedOverrides.active) {
          nringSavedOverrides.active = true;
          nringSavedOverrides.tire = selectTireEl ? selectTireEl.value : liveSettings.tireCompound;
          nringSavedOverrides.tcs = tcsEnabled;
        }
        const changedMsgs = [];
        if (selectTireEl && selectTireEl.value === 'drift') {
          selectTireEl.value = 'street';
          liveSettings.tireCompound = 'street';
          changedMsgs.push('Streetタイヤ');
        }
        if (!tcsEnabled) {
          inputState.tcsEnabled = true;
          const btnTcsEl = document.getElementById('btn-tcs');
          if (btnTcsEl) togglePill(btnTcsEl, 'TCS', true);
          if (typeof indTcs !== 'undefined' && indTcs) {
            indTcs.className = 'px-1.5 py-0.5 rounded bg-amber-500/25 text-amber-300 border border-amber-400/50 text-center';
          }
          changedMsgs.push('TCS ON');
        }
        if (changedMsgs.length > 0) {
          showCourseToast(`ニュルニュル用に ${changedMsgs.join(' / ')} に変更しました`);
        }
        syncWorldVisibilityAndPanels('nring');
        scene.fog.density = 0.0021;
        patchSceneMaterialsForAtmos(nringWorldGroup);
        // grid slot a few metres before the T13 line
        nringState.nringClosestIdx = nringNodes.length - 6;
        if (nringAiCount === 0 && !window.__userDisabledNringAi && !window.__pendingNringAction) {
          nringState.nringAiCount = 3;
          const btnAi = document.getElementById('btn-nring-ai');
          if (btnAi) btnAi.textContent = 'AI: 3台';
        }
        spawnNringAiBattle();
        const n0 = nringNodes[nringClosestIdx];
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
        state.nurbStartTime = performance.now();
        state.nurbLastIdx = 0;
      }
      document.getElementById('btn-warp-nring')?.addEventListener('click', warpToNring);

      // ============================================================
      // 2E. CUSTOM COURSE BUILDER & 3D TRACK GENERATOR
      // ============================================================

export { syncWorldVisibilityAndPanels, warpToDriftCircuit, warpToTouge, warpToCorkscrew, setLoadingState, hideLoadingScreen, runWithLoadingScreen, warpToNring };
