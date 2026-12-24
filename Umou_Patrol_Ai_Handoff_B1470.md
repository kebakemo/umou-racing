# UMOU Racing パトカーAI 単体引き継ぎパック（`β14.70` 基準 / Astra 6.3 用）

このファイルは、**UMOU Racing（首都高 `main` 約12km周回）のパトカーAI部分だけ**を切り出した自己完結型の引き継ぎ資料です。HTML本体（約2.7MB）の他機能・UI・物理エンジンは変更せず、**下記のAIロジック単体の構造改善・不具合診断**をお願いします。

## 1. 目標と厳守ルール

- **最優先KPI（A1・滑らかさ）**: 計画反転（`pF`）・操舵反転（`sF`）を大幅に減らし、全開率（`WOT%`）を人間基準（`51.9%` / ブレンド目標 `50.3%`）へ近づける。
- **必須条件（A2・高密度完走）**: `T=320`（制限時間 `300.0s`）を完走（タイムアウト解消）し、接触 `3` 回以下・壁接触 `0` を達成する。
- **変更制約**: 出力は単一HTMLのまま、原則 `stepShutoPoliceChase` 内のAI計画・制御・ランカー部分のみを差し替え可能な形で提案すること（車体物理やコース形状は触らない）。
- **検証時ルール**: 改善案は必ず `β14.69/β14.70` ベースラインおよび人間手動1周基準（`β14.51`）と4シナリオ同条件で比較し、悪化・タイムアウトを隠さないこと。

## 2. 比較基準と現行実測（`β14.69` / `β14.70` 同一AI）

- **人間手動1周リファレンス（`β14.51` / `テキスト 18.txt` / R33・AWD・Street・AT・首都高 `main` 12km）**
  - `292.91s` (`4:52.91`) | 平均 `150.0 km/h` | 最高 `235.6 km/h` | 追抜 `234 (47.2/min)` | 接触 `0` | 壁接触 `0` | `steerFlips=2` | `WOT=51.9%` | `brakeTime=19.1%` | `heavyBrk=13.9%` | `maxSteer=8.36°` | `straddle=43.1%`

- **現行AI 4シナリオ実測（制限時間 `300.0s` / ゼロギャップ本番コード実行 / `avgScore = -479.85`）**

| シナリオ | 結果 / タイム | 平均速度 | 接触 `h` | 壁 `W` | `pF` | `sF` | `WOT%` | `Brk%` |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `T=90 s=20261223` | `FIN 241.2s` | `179.1 km/h` | `0` | `0` | `6` | `67` | `39.0%` | `31.4%` |
| `T=180 s=20261223` | `FIN 251.2s` | `172.0 km/h` | `3` | `0` | `55` | `154` | `36.2%` | `33.0%` |
| **`T=320 s=20261223`** | **`TO (94.1%)`** | `135.4 km/h` | **`12`** | `0` | **`96`** | **`249`** | **`27.4%`** | **`33.4%`** |
| `T=320 s=1007` | `FIN 289.1s` | `149.4 km/h` | `4` | `0` | `62` | `166` | `29.8%` | `33.5%` |

- **スコア式（参考）**
  - `avgK*0.55 + (fin?220:-160) - hits*50 - Math.max(0,hits-3)*85 - walls*250 - pF*1.9 - sF*0.8 - Math.max(0,maxYaw-12)*2 + wotP*0.7 - Math.abs(wotP-50.3)*1.6`
- **現行 `β14.70` で変わった点**: パトカーAIは `β14.69` と完全同一。ログ出力（`[SHUTO_SAMPLES_TSV]`）に周囲最大25台を記録する `near25` 列（`ds,lat,kmh;...`、前方 `220m`〜後方 `15m`）を追加済み。

## 3. すでに試して不採用（局所最適）だったアプローチ

同じ試行錯誤を繰り返さないための記録です。

1. **スカラー定数・適応 `replanT` の調整** → `β14.69` 未満。
2. **後方ブレーキ条件の緩和（`FIX1`〜`FIX3`）** → `β14.69` 未満。
3. **オフライン模倣学習（Bradley-Terry pairwise SGD, `18→8→1 tanh` MLP, 161重み）**
   - クリーン6ログ（`2,448`行）のみ：`bt_mild / bt_med / bt_strong / bt_blend50` → すべて `avgScore = -1355 〜 -2982`（`T=320` 接触 `17〜49`）。
   - 復活7区間（R1〜R7）＋神プレイ9区間（G1〜G9）を追加した v2（オフライン精度 `96.5〜97.6%`）：`bt2_mild / bt2_med / bt2_recov_heavy / bt2_blend50` → すべて `-1173 〜 -3377`（ただし `bt2_blend50` は `T=320` の `pF` が `96→76`、`62→55` に低下）。
   - 極小ブレンド（`α = 0.05 / 0.10 / 0.15 / 0.20`）→ `-801 〜 -1529`（すべて悪化）。
   - 敗因：従来のTSVは自車近くの `3台`（`n1..n3`）しかなく、高密度 `T=320` との観測ギャップが大きかった。
4. **本番ベンチ直結 CEM探索（`161`重み、`POP=8, ELITE=3, GENS=3`）**
   - `GEN 0` 最良 `g0_c2` は `T=180` 接触 `3→2`・`T=320` の `pF 96→68` に改善したが、`T=320` 接触 `12→15` で総合悪化（`-1102.05` vs `BASE -968.40`）。`GEN 1〜2` で `BASE` に収束。
   - **結論**：今の `161`重みMLP（`_out * 14.0` を `_sc3` に加算）を微調整するだけでは、**土台の計画器・速度制御・回避マージンの構造的な壁（`T=320` の `h=12` / `TO 94.1%` / `Brk=33%`）を越えられない。**

## 4. Astra 6.3 への依頼内容

下記のAIコード（ヘルパー18行 + 本体738行）を読んで、次の3点をお願いします。

1. **構造上のボトルネック診断**: `T=320` で接触12回・タイムアウト（`94.1%`）・`pF=96` / `sF=249`・`Brk=33.4%` が起きる原因（計画ホライズン、車線切替ヒステリシス、ブレーキ判定、速度制御、横方向追従、候補生成の死角など）を具体的に特定する。
2. **アルゴリズム改善案（最大2〜3個、最小で効く構造変更）**: 単なる定数いじりではなく、人間の「先読み＋無駄なブレーキを踏まない＋迷ったら維持する」挙動に近づく設計変更を提案する。
3. **差し替え用JavaScriptパッチ**: そのまま `drift_container_yard.html` の該当箇所へ適用できる、副作用の少ないコード差分を出す。

## 5. パトカーAI 完全ソースコード（`β14.69` / `β14.70` 現行）

### 5.1 ヘルパー関数 `_polObbOverlap2D`（行 `16380..16397`）

```javascript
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
```

### 5.2 AI計画・MLPランカー・追従・衝突制御本体（行 `16606..17343`）

```javascript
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
          const _iLookOff = Math.round(THREE.MathUtils.clamp(u.spd * 0.55, 10, 30));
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

          let _polHardBrake = false;
          if (!shutoPoliceCruising && typeof shutoTrafficCars !== 'undefined' && shutoTrafficCars.length) {
            const _scanRange = Math.max(165.0, u.spd * 2.65 + 28.0);
            const _obs = [];
            for (let ti = 0; ti < shutoTrafficCars.length; ti++) {
              const tc = shutoTrafficCars[ti];
              if (tc.seg !== u.seg) continue;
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
          const _pKpLat = (shutoPoliceCruising ? 1.50 : 6.40 * _kCurvCalm) * _pSteerMul; // β14.58: firm stable lateral gain // β14.54: RL-tuned smooth lateral gain
          const _pKdLat = (shutoPoliceCruising ? 2.55 : 8.20) * Math.sqrt(_pSteerMul);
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
          if (_wantBrk && !_wasBrk) u._brkT = 0.30;
          if (!_wantBrk && _wasBrk) u._coastT = 0.25;
          u._brkHold = _wantBrk;
          let _brake = _polHardBrake ? 1.0 : (_wantBrk ? THREE.MathUtils.clamp(-(_spdErr + 0.20) * 0.72, 0.30, 1.0) : 0);
          let _throttle = (!_polHardBrake && !_wantBrk && u._coastT <= 0 && _spdErr > -1.00) ? 1.0 : 0;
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
              if (tc.seg !== u.seg) continue;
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
```
