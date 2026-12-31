import "../ai/shutoTraffic.js";
import { liveSetup } from "../physics/tire.js";
import { isMobileLike, scene, timeOfDay, patchSceneMaterialsForAtmos, camera, activeWorld, rendererState } from "../graphics/renderer.js";
import { nringWorldGroup } from "./nring.js";
import { clearTireEffects } from "../graphics/effects.js";
import { state, restoreNringOverrides, resetDynamicState } from "../core/state.js";
import { repairTrafficArrayState, resetTrafficVisualPools } from "../ai/traffic.js";
import { SHUTO_MAP } from "./expressway.js";
import { shutoWorldGroup, shutoBuilt, shutoRoadObj, shutoNodes, shutoQueryHint, shutoClosestIdx, shutoTrafficCars, buildShutoWorld, buildShutoWorldAsync, shutoState } from "./shuto.js";
import { syncWorldVisibilityAndPanels } from "./manager.js";
import { hideCustom } from "./custom.js";
import { telemetry } from "../graphics/vehicle.js";
import { exitNringSpecialModes } from "../modes/race.js";
import { spatialWarpPending, hudState } from "../ui/hud.js";
import { activeGameMode, menuState } from "../ui/menu.js";
import { getEffectiveCameraFar } from "../core/telemetry.js";
import { mpState } from "../network/multiplayer.js";

export const spawnState = {
  get lastShutoSpawnId() { return lastShutoSpawnId; }, set lastShutoSpawnId(value) { lastShutoSpawnId = value; },
};

let lastShutoSpawnId = 'pa1';
      function getShutoSpawnPoint(spawnId) {
        const nd = shutoRoadObj && shutoRoadObj.nodes ? shutoRoadObj.nodes : {};
        const mk = (segId, idx, latOff = 0) => {
          const arr = nd[segId];
          if (!arr || !arr.length) return null;
          const p = arr[Math.max(0, Math.min(arr.length - 1, idx))];
          return { x: p.x + p.nx * latOff, z: p.z + p.nz * latOff, y: p.y + (p.e || 0) * latOff, yaw: Math.atan2(p.tx, p.tz), seg: segId, k: idx };
        };
        if (spawnId === 'policeLap') return mk('main', 0, 0);
        if (spawnId === 'main_in') return mk('main_in', 5400, -3.5);
        if (spawnId === 'wangan_in') return mk('wangan_in', 1800, 0.0);
        if (spawnId === 'oval_pa') return mk('oval_pa', 180, -3.5) || mk('oval_pa', 90, -3.5);
        if (spawnId === 'wangan') return mk('wangan', 1450, 0.0);
        if (spawnId === 'cbd') return mk('main', 4200, -3.5);
        if (spawnId === 'bridge') return mk('main', 2080, -3.5);
        return null;
      }
      async function warpToShutoAsync(spawnId, onStep) {
        if (!shutoBuilt) await buildShutoWorldAsync(onStep);
        warpToShuto(spawnId);
      }
      function warpToShuto(spawnId) {
        if (spawnId) lastShutoSpawnId = spawnId;
        const useSpawnId = spawnId || lastShutoSpawnId || 'pa1';
        hudState.spatialWarpPending = true;
        restoreNringOverrides();
        resetDynamicState();
        clearTireEffects();
        buildShutoWorld();
        resetTrafficVisualPools(shutoWorldGroup);
        if (shutoNodes.length > 0) {
          repairTrafficArrayState(shutoTrafficCars, shutoNodes.length, true);
        }
        hideNring();
        rendererState.activeWorld = 'shuto';
        liveSetup.physicsMode = 'real';
        syncWorldVisibilityAndPanels('shuto');
        if (shutoRoadObj && typeof shutoRoadObj.setNight === 'function') {
          shutoRoadObj.setNight(timeOfDay === 'night' ? 1 : (timeOfDay === 'dusk' ? 0.55 : 0));
        }
        const _effFarS = (typeof getEffectiveCameraFar === 'function') ? getEffectiveCameraFar(isMobileLike ? 1150 : 1550) : (isMobileLike ? 1150 : 1550);
        if (camera.far !== _effFarS) { camera.far = _effFarS; camera.updateProjectionMatrix(); }
        scene.fog.density = 0.00038;
        patchSceneMaterialsForAtmos(shutoWorldGroup);
        const bpt = document.getElementById('bayline-panel-title'); if (bpt) bpt.textContent = 'UMOU EXPRESSWAY 羽毛高速';
        shutoState.shutoClosestIdx = 0;
        shutoState.shutoQueryHint = null;
        const spList = SHUTO_MAP.spawns || [];
        const spIdx = (typeof mpState !== 'undefined' && mpState.active && typeof mpState.mySlot === 'number') ? (mpState.mySlot % Math.max(1, spList.length)) : 0;
        let sp = ((typeof mpState === 'undefined' || !mpState.active) ? getShutoSpawnPoint(useSpawnId) : null) || spList[spIdx] || { x: -355.38, z: 1834.53, y: 0.0, yaw: -0.2439 };
        if (sp.seg) shutoState.shutoQueryHint = { seg: sp.seg, i: sp.k || 0 };
        if (typeof activeGameMode !== 'undefined' && activeGameMode === 'timeattack' && (typeof mpState === 'undefined' || !mpState.active) && shutoNodes.length > 5985) {
          const ndTa = shutoNodes[5980];
          sp = { x: ndTa.x, z: ndTa.z, y: ndTa.y, yaw: Math.atan2(ndTa.tx, ndTa.tz) };
        }
        state.x = sp.x; state.z = sp.z; state.y = sp.y || 0;
        if (shutoRoadObj && shutoRoadObj.group && shutoRoadObj.group.userData && typeof shutoRoadObj.group.userData.updateChunks === 'function') shutoRoadObj.group.userData.updateChunks(state.x, state.z, true);
        state.vx = 0; state.vz = 0;
        state.yaw = sp.yaw !== undefined ? sp.yaw : 0;
        state.yawRate = 0;
        state.heave = 0; state.heaveVel = 0; state.heaveFzDelta = 0; state.prevRoadYValid = false; state.smoothRoadVyInit = false;
        state.airborne = false; state.vy = 0; state.physY = state.y; state.contactScale = 1.0;
        state.steerAngle = 0;
        state.wheelOmega = [0, 0, 0, 0];
        state.wheelLatForce = [0, 0, 0, 0]; state.wheelLonForce = [0, 0, 0, 0];
        state.nurbStartTime = performance.now();
        state.nurbLastIdx = sp.k !== undefined ? sp.k : (activeGameMode === 'timeattack' ? 5980 : 0);
        state.nurbLastSeg = sp.seg || 'main';
        state.shutoCp = 0;
        state.mainInCp = 0;
        state.shutoVisitedBackHalf = false;
        telemetry.circuitBestText = state.bestLapSec ? `BEST ${Math.floor(state.bestLapSec / 60)}:${(state.bestLapSec % 60).toFixed(2).padStart(5, '0')}` : 'BEST --:--.--';
      }

      function hideNring() {
        if (typeof exitNringSpecialModes === 'function') exitNringSpecialModes();
        nringWorldGroup.visible = false;
        if (typeof hideCustom === 'function') hideCustom();
        document.getElementById('nring-panel').classList.add('hidden');
        const _effFarN = (typeof getEffectiveCameraFar === 'function') ? getEffectiveCameraFar(950) : 950;
        if (camera.far !== _effFarN) { camera.far = _effFarN; camera.updateProjectionMatrix(); }
        scene.fog.density = 0.0013;
      }
      function switchToDocks() {
        hudState.spatialWarpPending = true;
        restoreNringOverrides();
        resetDynamicState();
        clearTireEffects();
        hideNring();
        state.dragLoopKm = 0;
        state.dragRunning = false;
        rendererState.activeWorld = 'docks';
        liveSetup.physicsMode = 'existing';
        syncWorldVisibilityAndPanels('docks');
        state.y = 0;
      }

      // === BEAMNG-STYLE PHYSICS TEST GRIDMAP ===

export { lastShutoSpawnId, warpToShutoAsync, warpToShuto, hideNring, switchToDocks };
