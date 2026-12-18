# Update Log (EN)

This file is used to document and manage update items prior to every Merge Request (MR). All developers and AI Agents must strictly adhere to the Update Log Management Guidelines when modifying the codebase.

---

## [Branch: 1218_flight_mode_vehicle_id] Flight-Mode Encoding Fix + Automatic Vehicle Identification (Cut from main branch `8a953fb`)
* **Date**: 2026-12-18
* **Status**: Pending Merge (Bump version to `0.2.7`)
* **Changelog Details**:
  * **🐛 Fixed completely shifted flight modes**: the old `NAV_STATE_MAP` numbered mode names sequentially, which does not match PX4 `vehicle_status.nav_state` (`NAVIGATION_STATE_*`) encoding — 14 OFFBOARD showed as AUTO_VTOL_TAKEOFF, 18 AUTO_LAND as AUTO_LAND_ENGINE_FAILURE, 12 DESCEND as AUTO_PRECLAND, and 15 STAB was missing (MODE_15). Now uses the correct encoding (0 MANUAL … 14 OFFBOARD, 15 STAB, 16 RATTITUDE (legacy), 17 AUTO_TAKEOFF, 18 AUTO_LAND, 22 AUTO_VTOL_TAKEOFF, 23–30 EXTERNAL1–8); mode colors remapped accordingly. All three vehicle types share one PX4 encoding; they differ in available modes and user-facing names.
  * **🛩️ Automatic vehicle identification**: at summary time the parser identifies Multicopter / Fixed-wing / VTOL / Rover from `vehicle_status.is_vtol` → `vehicle_type` (1/2 switching means VTOL) → `system_type` (MAV_TYPE) → `CA_AIRFRAME` / `MAV_TYPE` parameters, showing Unknown instead of guessing when all are absent (a real SITL log has `vehicle_type=0`, so the fallback chain is required). StatusModePanel HUD gains a vehicle card (with VTOL MC/FW/transition phase and identification source); Sidebar metadata gains a vehicle row.
  * **🏷️ Correct mode names per vehicle**: 0 MANUAL shows as Manual / Stabilized on multicopter (incl. VTOL MC phase) and Manual on fixed-wing (incl. VTOL FW phase); fixed-wing POSCTL shows Position / Cruise. Transition history shows full labels (e.g. `Offboard (OFFBOARD · 14)`), and VTOL phase changes split a history segment even when nav_state is unchanged.
  * **🔧 Topic-cache field completion fix**: `requestTopicData` used to skip any already-cached topic, so a panel that loaded a field subset first starved later panels needing other fields; it now fetches and merges missing fields.
  * **🔢 Comprehensive version update to `0.2.7`**:
    * `package.json`: `0.2.6` → `0.2.7`, plus a new `test:flight-mode` script.
    * `package-lock.json`: both root entries (top-level and `packages[""]`) `0.2.6` → `0.2.7`; no dependency upgraded.
    * `src/components/LandingPage.tsx` / `src/components/TopBar.tsx`: UI strings `v1.3.6_20261212` → `v1.3.7_20261218` (both together per README §4).
    * `UPDATE_LOG.md` / `UPDATE_LOG_EN.md`: this section on top, old version history kept.
    * `dist/`: rebuilt with `npm run build` and deployed into this branch (relative paths, opens offline by double-clicking); stale hashed assets deleted.
  * **🧪 Verification**:
    * New `npm run test:flight-mode`: 5 PASS lines (correct encoding, per-vehicle names, vehicle_status identification, parameter fallbacks, VTOL phase).
    * `npm run test:wiener` printed 22 PASS lines, all passing; `npm run build` passed (84 modules).
    * 6 real-log regression: 2 fixed-wing logs identified as fixed_wing (15 correctly Stabilized), 4 multicopter logs as multicopter (14 Offboard, 18 Land, 12 Descend all correct; the SITL one via the system_type fallback).
    * Not verified: no real VTOL log on hand, so phase switching is covered by synthetic unit tests only; HUD layout not screenshot-verified — please check via the phone preview link.

---


## [Branch: 1212_step_chart_readability] Step-Response Chart Readability Fixes (Cut from main branch `2634d32`)
* **Date**: 2026-12-12
* **Status**: Pending Merge (Bump version to `0.2.6`)
* **Changelog Details**:
  * **🎯 Four step-response chart readability fixes** (Wiener math, defaults, and tolerance-slider behavior unchanged):
    * **Unavailable text no longer clipped**: the reason is centered, width-limited, wrapped, and padded so the full text is readable; when unavailable, no flat zero line is drawn pretending to be a curve — only the target reference line remains.
    * **Off-chart curves warn and expand the axis**: Peak and Settling (mean of the last 20% tail) are always shown above the chart; when the curve exceeds the default Y range `[-0.2, 1.8]`, the Y axis auto-expands and an amber warning shows the expanded range, Peak, Settling, and a credibility caution instead of letting the curve silently disappear above the chart.
    * **Static legends without hover**: the time-domain chart always labels Setpoint / Feedback, and the step chart always labels Step Response / Average Step Response and Target (1.0) (plus Individual Steps in Time Window mode); the blank uPlot legend showing `--` without hover is removed.
    * **X axis follows actual response duration**: Wiener response (including All whole-segment mode) is 0.5s, so the axis is 0-0.5s instead of flat-extending data to 0.8s; Time Window mode keeps its actual window duration (0.8s rate/attitude, 1.5s velocity/position).
  * **🔢 Comprehensive version update to `0.2.6`**:
    * `package.json`: `0.2.5` → `0.2.6`.
    * `package-lock.json`: both root entries (top-level and `packages[""]`) `0.2.5` → `0.2.6`; no dependency upgraded.
    * `src/components/LandingPage.tsx` / `src/components/TopBar.tsx`: UI strings `v1.3.5_20261212` → `v1.3.6_20261212` (both together per README §4).
    * `UPDATE_LOG.md` / `UPDATE_LOG_EN.md`: this section on top, old version history kept.
    * `dist/`: rebuilt with `npm run build` and deployed into this branch (relative paths, opens offline by double-clicking); stale hashed assets deleted.
  * **🧪 Verification**:
    * `npm run test:wiener` printed 22 PASS lines, all passing; `npm run build` passed (83 modules).
    * Real web screenshots (Rate Loop, Wiener ID, SNR=100, default tolerances): `05331af8` roll 14 windows, Peak 1.032, Settling 1.024, X axis 0-0.5s, static legends visible; `3289aa9b` roll 4 windows, Peak 2.367, Settling 2.317, amber off-range warning with Y axis expanded to `[-0.2, 3.0]` and the full curve visible; `d28bc3e5` roll 0/982 unavailable reason fully readable, centered and wrapped, with no flat zero line.

---

## [Branch: 1212_wiener_tolerance_sliders] Wiener Tolerance Sliders (Excitation / Window / Sample Rate) + Comprehensive Version Update (Cut from main branch `8f7dcbf`)
* **Date**: 2026-12-12
* **Status**: Pending Merge (Bump version to `0.2.5`)
* **Changelog Details**:
  * **🎚️ Three tolerance sliders (PID panel Wiener mode, next to SNR)**: Kenny's real log was rejected outright because its measured rate is 47.80 Hz < 50 Hz (setpoint 50.57 Hz), and logs inherently carry error, so flexibility is needed. All defaults keep flight-review-rs behavior; relaxing is an explicit user choice, and the chart status line flags non-default settings in amber with the qualified window count.
    * **Exc excitation tolerance 0-100 (default 0)**: at t=value/100, min excited-bin fraction 0.25→0.02, excited-power threshold 0.01→0.0005 (20x looser), required excited quarter-bands 4→1, max noncausal energy 0.2→0.4, settling-tail range cap 0.2→0.4x peak. Floors deliberately do not reach zero, so completely unexcited flat windows cannot blow up the average; pulling too far can still distort settling (see verification), so adjust gradually.
    * **Win window size (default 1s)**: 1 / 1.5 / 2 / 3 / 4 / 6 / 8 / 12 / 16s / All, step = half window, step response still the first 0.5s. Larger windows dilute more with flat segments and do not necessarily pass screening more easily (on the sparse log, enlarging alone gave 0 windows; combined with Exc relaxation it worked). **All = whole-segment mode**: the entire selected range as a single window, no excitation/noncausal/settling screening, no coverage check — the old whole-segment "always draw a curve" fallback (differences: demean + Hann + noise-floor regularization instead of differentiation + 1/SNR, and no truncation to a power of two).
    * **Min sample-rate floor 5-50 Hz (default 50)**: both series' median rates must reach the floor; analysis resamples at the lower of the two. Kenny's 47.80 Hz log passes the sampling gate once the floor is pulled below 47; the 5 Hz bottom end keeps the feature general for low-rate attitude/position loops (rarely useful in practice) — at low rates, enlarge the Win window too, otherwise a window holds too few samples and the 0.5s response resolution is very coarse. The unavailable reason shows the current floor.
  * **⚡ Large-window FFT performance guard**: `fftComplex`/`ifftComplex` use Bluestein chirp-Z for non-power-of-two lengths >1024 (numerically equivalent to direct DFT, test maxDiff 3e-11), avoiding O(N^2) direct DFT freezing the worker at large windows / whole-segment mode; the small-length path is unchanged, so default behavior is bit-identical.
  * **🔢 Comprehensive version update to `0.2.5`**:
    * `package.json`: `0.2.4` → `0.2.5`.
    * `package-lock.json`: both root entries (top-level and `packages[""]`) `0.2.4` → `0.2.5`; no dependency upgraded.
    * `src/components/LandingPage.tsx` / `src/components/TopBar.tsx`: UI strings `v1.3.4_20261211` → `v1.3.5_20261212` (both together per README §4).
    * `UPDATE_LOG.md` / `UPDATE_LOG_EN.md`: this section on top, old version history kept.
    * `dist/`: rebuilt with `npm run build` and deployed into this branch (relative paths, opens offline by double-clicking).
  * **🧪 Verification**:
    * `npm run test:wiener` 22/22 passed (original 14 default-behavior tests unchanged + 8 new: 40 Hz relaxed floor, 10 Hz/5 Hz low-rate with larger windows, 5 Hz with 1s tiny-window guard, five-tone sine Exc relaxation, 4s window, whole-segment single window, Bluestein large-FFT equivalence); `npm run build` passed.
    * Real log `05331af8` at defaults (worker path): roll 14 windows settling 1.024, pitch 21 windows 0.943, yaw 0/214 unavailable — identical to pre-merge.
    * Synthetic low-rate identity: 10 Hz (Win 8s) and 5 Hz (Win 16s) are both rejected by the 50 Hz floor at defaults and pass with Min lowered to 5 (21 / 9 windows, tail ≈1.0); 5 Hz with the default 1s window (only 5 samples) honestly reports unavailable instead of drawing a fake curve.
    * Real log `01349a1e` (49.98 Hz): all axes rejected on sampling at defaults; Min at 30 passes the sampling gate (excitation screening then decides, 0-1/1114 windows); Min 30 + All gives curves on all axes (settling roll 0.985 / pitch 1.017 / yaw 0.511).
    * Sparse log `3289aa9b`: defaults roll 4 / pitch 13 / yaw 1 windows; Exc 50 gives 41 / 83 / 13 windows (pitch settling 0.991); Win 4s + Exc 50 gives 6 / 11 / 0 windows (settling 0.885 / 0.815); All settling 0.957 / 0.844 / 0.745. Exc at 100 explodes window counts but yaw settling shoots to 4.834 — proof tolerance must be adjusted gradually, not trusted fully open.
    * Extreme-sparse real log `d28bc3e5` (679.6s): defaults 0/982 unavailable on all axes; All gives curves on all axes (settling 0.924 / 0.853 / 0.619), ~0.4s per axis (Bluestein in effect).

---

## [Branch: 1211_wiener_step_response_v2] Replacement for PR #10 (Windowed Wiener Step Response + Comprehensive Version Update)
* **Date**: 2026-12-11
* **Status**: Pending Merge (Bump version to `0.2.4`)
* **Changelog Details**:
  * **🔀 Supersedes PR #10**: This branch supersedes PR #10 (branch `1211_wiener_step_response_port`). PR #10's remote head is a snapshot commit (pushed without git history), so GitHub reports it as mergeable: dirty; this branch was cut fresh from `main` @ `f7c42d5` with the same content as rebased PR #10, and PR #10 will be closed, not merged. The old branch is not deleted.
  * **🔀 Rebase / conflict resolutions (6 files, base `main` @ `f7c42d5`, which includes merged PR #11)**:
    * `UPDATE_LOG.md` / `UPDATE_LOG_EN.md`: PR #11's `0.2.3` history kept as-is; this branch's new section added on top, version `0.2.4`.
    * `src/components/PidResponsePanel.tsx`: PR #11's whole-segment Wiener (`wienerStep` + `wienerDtSec`) replaced by this branch's windowed Wiener; the panel's Wiener mode plots only `wienerStepResponse` (mean step response of qualified windows).
    * `src/types/ulog.ts`: `wienerDtSec` removed (no remaining uses after the rebase; no dead plumbing left).
    * `src/workers/ulogWorker.ts`: Wiener now consumes the raw, unshifted setpoint / gyro series (each on its original timestamps); `analyzeWindowedWienerStepResponse` resamples internally. Lag compensation is kept only for RMSE / correlation / chart display and FFT, never for Wiener.
    * `src/workers/workerBridge.ts`: `wienerDtSec` plumbing removed; `wienerStepResponse` passed through instead.
  * **🔢 Comprehensive version update to `0.2.4`** (replaces the old convention of leaving `package.json` untouched; all version locations aligned in one pass):
    * `package.json`: `0.2.2` → `0.2.4`.
    * `package-lock.json`: both root entries (top-level and `packages[""]`) `0.2.1` (stale: never updated when `package.json` went to `0.2.2`) → `0.2.4`; no dependency was upgraded, `npm install` not run.
    * `src/components/LandingPage.tsx` / `src/components/TopBar.tsx`: hardcoded UI strings `v1.3.1_20260711` → `v1.3.4_20261211` (per README §4, both must be updated together at merge / release time).
    * ⚠️ **The UI-string mapping is inferred — please confirm, Kenny**: the established pattern in the logs is `0.2.0` ↔ `v1.3.0_20260708` and `0.2.1` ↔ `v1.3.1_20260711` (`v1.3.<n>_<date>`); the `0.2.2` and `0.2.3` steps never updated the UI strings (exactly the gap fixed here), so the pattern gives `0.2.4` → `v1.3.4_20261211`. Correct the UI version string if a different one is wanted.
    * `UPDATE_LOG.md` / `UPDATE_LOG_EN.md`: this section is the new version record; PR #11's `0.2.3` history is kept as-is.
    * `dist/`: build output only, not hand-edited; regenerated with `npm run build` (including updated log copies and new hashed bundle filenames).
  * **📦 Compiled and deployed `dist/` (2026-12-11)**: Per Kenny's request, compiled with `npm run build` and deployed (committed) `dist/` into this PR branch `1211_wiener_step_response_v2`, version `0.2.4` / UI `v1.3.4_20261211`; `dist/` is now included in this PR, not just rebuilt on merge. `dist/index.html` uses relative paths (`./assets/...`) and can be opened offline by double-clicking.
  * **🧪 Verification (real log `05331af8`, review.px4.io, 110 s quadrotor, full range, SNR=100, actual worker path `ALIGN_PID_DATA`)**: `npm run test:wiener` 14/14 passed; `npm run build` passed. Roll: 14 qualified windows, 50 Hz, settling 1.024 / peak 1.032, RMSE 7.8e-16 vs the flight-review-rs reference. Pitch: 21 windows, settling 0.943 / peak 0.962, RMSE 1.2e-15. Yaw: 0/214 windows, correctly unavailable (insufficient excitation), matching the reference (which also has no yaw curve).

---

## [Branch: 1211_wiener_step_response_port] Worker Data-Transfer Bug Fix (Wiener Now Uses Raw Series)
* **Date**: 2026-12-11
* **Status**: Fix in progress / Pending Merge (Bump version to `0.2.4`)
* **Changelog Details**:
  * **🐛 Worker Data-Transfer Bug Fix (ulogWorker `ALIGN_PID_DATA`)**:
    * **Problem**: The Wiener analysis was fed the pre-aligned series interpolated onto the gyro timestamp grid `tRef` (`ySetFinal` / `yAct`). `analyzeWindowedWienerStepResponse` derives its sample rate as `min(median setpoint rate, median gyro rate)`; the aligned series' median dt is the gyro's dt (~83.33 Hz), so windows spanned a 0–41.7 Hz Nyquist with twice as many bins while the setpoint bandwidth was unchanged, and the excitation screens rejected every window. Verified on a real log (110 s quadrotor from review.px4.io): roll / pitch / yaw all returned 0/212 windows and UNAVAILABLE; feeding the same log's raw series into the ported math function gave roll 14 windows and pitch 21 windows matching the flight-review-rs reference with RMSE ~2e-16, proving the ported math is correct and only the worker's input was wrong.
    * **Fix**: Wiener now receives the raw series: setpoint and gyro both with original timestamps and values, no interpolation onto a common grid and no lagUs shift, both sliced to the user-selected time range. `analyzeWindowedWienerStepResponse` resamples internally onto a common grid, matching flight-review-rs `analyze_axis`, which also uses the raw series directly. The aligned series (`ySetFinal` / `yAct`) are kept only for RMSE / correlation / lag / chart display and FFT.
    * **Why lagUs is not shifted**: The first version of this fix shifted lagUs onto the raw setpoint timestamps and still failed (roll 1/214, pitch 0/214 windows passed). Shifting changes the input phase relative to the output, making the response look noncausal and tripping the noncausal-energy ≤ 20% screen. flight-review-rs applies no lag compensation at all; the unshifted raw series gives roll 14 and pitch 21 windows, matching the reference (RMSE ~2e-16). Lag compensation is kept only for RMSE / correlation / chart display, not for Wiener.
    * **Related fix**: The gyro no longer uses `tRef` / `yAct`, which may have been downsampled to 50,000 points; it now uses the raw `tActRaw` / `yActRaw` slices.
    * **Math function unchanged**: The sample-rate derivation in `analyzeWindowedWienerStepResponse` (`min` of the two median rates) is untouched — it was designed for raw series, so fixing the worker's input is the correct fix.
  * **🔀 Rebase note (2026-12-11)**: This branch was rebased onto `main` @ `f7c42d5` (which includes merged PR #11). PR #11's whole-segment Wiener (`wienerStep` + `wienerDtSec`) is superseded by this branch's windowed Wiener: the panel's Wiener mode plots only `wienerStepResponse` (mean step response of qualified windows) and the worker feeds only the unshifted raw series; `wienerDtSec` has no remaining uses after the rebase and was removed from types / workerBridge (no dead plumbing left). Version is now `0.2.4` because PR #11 already took `0.2.3`; `package.json` is untouched (repo convention).

---

## [Branch: 1211_fix_worker_step_response_main] (Cut from main branch)
* **Date**: 2026-12-11
* **Status**: Completed / Pending Merge (Bump version to `0.2.3`)
* **Version**: `0.2.3` (next after `0.2.2` on `main`; `package.json` is not bumped in this branch, following the PR #10 pattern)
* **⚠️ Version conflict note**: Still-open PR #10 also claims `0.2.3` in its log. If PR #10 merges first, this branch will need a rebase to `0.2.4`.
* **Changelog Details**:
  * **🐛 Worker Data-Transfer / Chart-Output Fix (ulogWorker `ALIGN_PID_DATA`, types, workerBridge, PidResponsePanel)**:
    * **Problem**: The Wiener step response was computed from series pre-interpolated onto the gyro timestamp grid `tRef` (`ySetAligned` / `yAct`). The setpoint natively runs at only 50 Hz, so interpolating it onto the ~100 Hz gyro grid fabricates samples; and the Wiener series' own sample interval did not travel with the data — the panel sliced the 0–0.8 s chart using `avgDtSec` derived from `tRef`, so any grid mismatch would draw a wrong chart.
    * **Fix**: The Wiener pair is now built on the setpoint's native grid: the input is the raw setpoint slice (no interpolation, no `lagUs` shift); only the actual series is interpolated onto that native setpoint grid before calling `estimateImpulseResponse`. The Wiener series' own sample interval is returned in a new `wienerDtSec` field (`PID_DATA_ALIGNED` → `workerBridge.alignPIDData` → panel), and Wiener-mode slicing uses `result.wienerDtSec`, falling back to the `tRef`-derived `avgDtSec` only if it is absent. `mathUtils.ts` is untouched.
    * **Why lag compensation is deliberately NOT applied**: The original plan was to shift `lagUs` onto the setpoint timestamps (i.e. lag-compensated `ySetFinal`), but verification on a real log proved it destroys this whole-segment Wiener: differentiate + Hann window + circular FFT + plain cumulative sum is extremely sensitive to input shifts. After compensation the impulse-response peak lands at t≈0 and wraps to the end of the circular buffer (measured peak at sample 8190/8192), so the plain cumulative sum keeps only about half the step — roll settling 0.54, RMSE 0.42 vs the flight-review-rs reference; pitch 0.62 / RMSE 0.30. An input-shift sweep (−14…+14 samples) confirmed the unshifted input is the most accurate (roll RMSE 0.048, pitch 0.037). flight-review-rs `analyze_axis` likewise does no lag compensation; lag compensation stays only for RMSE / correlation / chart display and FFT (`ySetFinal` / `yAct`), never entering Wiener — the same lesson as the PR #10 fix.
    * **Plain cumulative sum is correct**: `integrateImpulseResponse` is still a plain cumulative sum; a control experiment multiplying by `dt` collapsed the step to ~0.01, which is completely wrong.
  * **🧪 Real-Log Verification (downloaded from review.px4.io, not committed; through the actual worker path `ALIGN_PID_DATA`)**: 110 s quadrotor log `05331af8`, full time range, SNR=100. Roll: `wienerDtSec` 0.0200 s, 4096 points, 0–0.5 s settling 1.072 / peak 1.083, RMSE 0.042 vs the flight-review-rs reference (settling 1.024 / peak 1.032; old main was 0.049). Pitch: settling 1.009 / peak 1.049, reference 0.943 / 0.962, RMSE 0.072 (old main 0.037; settling error comparable to old main, ~0.06). `npm run build` passes; main has no test script.
  * **📊 Difference vs Other Versions (same log `05331af8`, SNR=100, 0–0.5 s common grid, vs the flight-review-rs reference)**:
    * **vs original main**: roll RMSE 0.0416 (old main 0.0482), settling 1.072 (reference 1.024); pitch RMSE 0.0715 (old main 0.0378, slightly worse; settling error comparable to old main, ~0.06 but opposite sign), settling 1.009 (reference 0.943); yaw still fabricates a curve (settling 0.809), same as old main.
    * **vs PR #10**: PR #10 is the windowed Wiener port (1.0 s windows, screening, averaging, histogram), matching the reference to RMSE ~1e-15 and correctly refusing yaw; this branch leaves the whole-segment Wiener math untouched and only fixes the worker data transfer (setpoint native grid + `wienerDtSec`), so it is close to but not equal to the reference and has no excitation screening.
    * **Scope**: this branch only fixes worker data transfer and chart output; no windowed port, no excitation screening, `mathUtils.ts` untouched. Per README §4, the hardcoded UI version strings (LandingPage / TopBar) are updated at merge / release time, not in this branch.
  * **⚠️ Known Limitations**:
    * Whole-segment Wiener has no excitation screening, so yaw still fabricates a curve (settling ~0.809, same as old main's 0.811) while flight-review-rs correctly rejects yaw for insufficient excitation; fixing that needs the windowed screening approach of PR #10, out of scope for this branch.
    * The whole-segment Wiener impulse-response kernel is narrow (~5 samples) and sensitive to input time shifts; any future lag-compensation hookup must use the windowed approach or re-center the kernel away from t=0 before accumulating — never shift the input directly.
---

## [Branch: 1211_wiener_step_response_port] (Cut from main branch)
* **Date**: 2026-12-11
* **Status**: Completed / Pending Merge (Bump version to `0.2.4`)
* **Changelog Details**:
  * **🎯 Windowed Wiener Step Response Ported from flight-review-rs (mathUtils & fft)**:
    * **Algorithm parity**: Ported PX4 `flight-review-rs` (`pid_step_response.rs` / `dsp.rs`) to TypeScript (`analyzeWindowedWienerStepResponse`). 1.0 s windows stepped every 0.5 s, mean removal, Hann window (denominator n, matching Rust), FFT, Wiener deconvolution `H(f) = Y·conj(X) / (|X|^2 + noise_floor)` with noise floor at 0.1% of max power, then IFFT to impulse response and cumulative integration to a 0.5 s step response.
    * **Window screening & averaging**: Only windows passing screening are kept (sample rate >= 50 Hz, at least 3 qualified windows, DC excited, at least 25% of bins excited, every quarter-band excited, noncausal energy <= 20%, settling tail); qualified windows are averaged, and a 100x100 histogram is produced (time 0-0.5 s, amplitude -0.5 to 2.0).
    * **General FFT**: Rust uses rustfft for arbitrary window lengths, while the existing `complexFFT` only supports powers of two, so `fft.ts` now has Float64 `fftComplex` / `ifftComplex` (Radix-2 fast path for powers of two, direct DFT otherwise).
    * **Legacy Wiener kept**: The old `estimateImpulseResponse` / `integrateImpulseResponse` remain exported, and the Time Window mode is untouched.
  * **🐛 Lag Compensation Bug Fix (ulogWorker)**:
    * The old `ALIGN_PID_DATA` computed Wiener from the pre-lag-compensation setpoint (`ySetAligned`); it now always uses the lag-compensated setpoint (`ySetFinal`), so phase lag no longer pollutes system identification.
    * ⚠️ Follow-up fix (see the new section for this branch at the top of this file): that approach was still wrong — feeding the aligned series makes the sample rate read as the gyro's 83.33 Hz, so every window is rejected; Wiener now receives the unshifted raw series. Shifting lagUs onto the raw setpoint timestamps also fails (noncausal-energy screen), so Wiener applies no lag compensation at all.
  * **🖥️ Panel Display (PidResponsePanel & workerBridge & types)**:
    * Wiener mode now plots the mean step response of qualified windows and shows the qualified window count and sample rate above the chart; when no window qualifies, the reason is shown instead of a silent empty chart.
    * The SNR slider is kept and remapped: noise floor factor = `1e-3 × (100 / SNR)`; SNR=100 equals the Rust default, with an explanatory tooltip, so there is no dead control.
  * **🧪 Synthetic Tests (src/parser/__tests__/wienerStepResponse.test.ts, `npm run test:wiener`)**:
    * Mirrors the Rust tests: broadband identity at gains 0.5 / 1.0 / 2.0 within 8% (15 windows each); first-order 50 ms system at 50 / 100 / 250 Hz with RMSE 0.0560 / 0.0152 / 0.0513 (threshold < 0.08); constant and narrowband sine signals correctly rejected; 10 Hz sampling, 0.4 s overlap, and empty data rejected with explicit reasons.
    * Real logs (downloaded from review.px4.io, not committed): on a 110 s quadrotor log, roll (14 windows) and pitch (21 windows) succeed, with step responses settling at ~1.02 / 0.95; yaw is correctly rejected for insufficient excitation. Fixed-wing cruise logs are rejected for insufficient excitation or a median sample rate of 49.98 Hz (below the 50 Hz threshold), which is the Rust algorithm's own conservative screening.
  * **⚠️ Known Limitations**:
    * The direct DFT is O(N^2); windows are typically a few hundred points, which is acceptable, but windows over a thousand points should switch to a mixed-radix FFT or pre-downsampling.
    * A nominally 50 Hz log can measure a 49.98 Hz median sample rate and be rejected by the 50 Hz threshold (same behavior as Rust); relaxing the threshold needs a separate decision.

## [Branch: 0828_custom_calc_euler_angles] (Cut from main branch)
* **Date**: 2026-08-28
* **Status**: Completed / Pending Merge (Bump version to `0.2.3`)
* **Changelog Details**:
  * **⚙️ Custom Calc Multi-Item Cache Isolation & Auto-Interpolation (ChartPanel)**:
    * **Namespace Isolation & Cache Overwriting Fix**: Changed the custom calculation TopicName and its global `topicCache` key from the static `custom_calc` to a configuration-specific `custom_calc_${config.id}`. This resolves a critical bug where plotting a second custom calculation completely overwrote the cache of the first one, causing previously rendered curves to disappear.
    * **Automatic Time Series Interpolation**: When multiple custom calculation curves are dragged onto the same chart, the frontend automatically performs linear interpolation to align the different timelines, supporting concurrent rendering of multiple custom curves.
  * **⚡ Web Worker ArrayBuffer Detaching Protection (ulogWorker)**:
    * **Prevent Detaching Parser Buffers**: Slices (`.slice()`) the output timestamps and values arrays in the Worker's `RUN_CUSTOM_CALC` handler before transferring them. This prevents the Zero-copy mechanism from detaching and clearing the original `timestamps` buffer of the ULog topic within the parser, ensuring subsequent calculations always resolve successfully.
  * **🛸 Pre-loaded Attitude Presets & Custom Calc Deletion UI (customCalcRegistry & QuickPlotPresets)**:
    * **Pre-loaded Euler Angle Presets**: Pre-imports and registers four attitude angle JSON configurations (Roll, Pitch, Yaw [-180, 180], Yaw [0, 360]) in the registry constructor, displaying them instantly at startup.
    * **Delete Custom Preset UI**: Added a delete button (`✕`) next to custom calculation items in the sidebar. Visible on hover, clicking the button invokes `customCalcRegistry.remove(id)` with `stopPropagation` to prevent drag/drop triggers, allowing users to manage their imported lists easily.

## [Branch: 0819_fix_large_log] (Cut from main branch at commit `204084a`)
* **Date**: 2026-08-19
* **Status**: Completed / Pending Merge (Bump version to `0.2.2`)
* **Changelog Details**:
  * **⚡️ Memory Optimization & 1GB Large Log Support (ULogParser & ulogWorker)**:
    * **Two-Pass Parsing & TypedArray Pre-allocation**: Refactored the ULog parser. The first pass scans the structure, counts data messages per topic, and registers subscriptions. It then pre-allocates exact-sized TypedArrays (`Float64Array`, `Float32Array`, `Int32Array`, `Int8Array`). The second pass decodes binary data directly into these arrays, eliminating the massive memory overhead of standard JS array (`number[]`) dynamic resizing and number boxing, resolving browser OOM crashes on 1GB log files.
    * **Immediate Raw Buffer Release**: Clears the reference to the original binary buffer (`this.buf` and `this.view`) inside `ULogParser` right after parsing completes, allowing the garbage collector to immediately free up to 1GB of memory.
    * **Detached Buffer Protection**: Clones (`.slice()`) the typed arrays before transferring their buffers in worker message transactions. This prevents detaching the worker's cached data, ensuring subsequent analysis computations (FFT, PID alignment, and custom calculations) continue to work properly.

## [Branch: fix_3D_accel_error] (Cut from main branch at commit `f5d4567`)
* **Date**: 2026-07-11
* **Status**: Completed / Pending Merge (Bump version to `v1.3.1_20260711` / `0.2.1`)
* **Changelog Details**:
  * **🛸 WebGL Support Detection & 3D Panel Fallback Handling (Attitude3dPanel)**:
    * **Proactive WebGL Capability Detection**: Added check using a temporary Canvas to verify `window.WebGLRenderingContext` and `webgl`/`experimental-webgl` context support on initialization, preventing unhandled exceptions that lead to a black screen.
    * **Robust `WebGLRenderer` Instantiation**: Wrapped `new THREE.WebGLRenderer` in a `try-catch` block to safely catch errors caused by missing GPU drivers or disabled hardware acceleration.
    * **Informative WebGL Error UI**: Introduced a clean fallback UI with multi-language warnings when WebGL is unavailable, instructing users to check and enable "Use graphics acceleration when available" in their browser settings.

## [Branch: 0708_fft_optimize] (Cut from main branch at commit `176e450`)
* **Date**: 2026-07-08
* **Status**: Completed / Pending Merge (Bump version to `v1.3.0_20260708` / `0.2.0`)
* **Changelog Details**:
  * **📈 Controller Wiener Deconvolution System ID & FFT Power Spectrum (PidResponsePanel)**:
    * **Wiener Deconvolution System ID**: Implemented frequency-domain Wiener Deconvolution and step response accumulation integration in `mathUtils.ts`. Allows reconstructing a normalized step response equivalent directly from arbitrary manual stick logs.
    * **Noise Regularization & Mode Switches**: Added toggle between "Time Window" and "Wiener ID" modes, along with an SNR noise regularization slider (1 to 500) to filter out high-frequency noise outside setpoint excitations.
    * **Setpoint & Feedback FFT Comparison**: Added a third uPlot chart displaying offline FFT amplitude spectra of both setpoint and feedback signals, helping diagnose resonance peaks and control loop bandwidth.
  * **⚡ High-Performance Cross-Correlation & Slice Downsampling (Worker & Math)**:
    * **JIT & SIMD Vectorization**: Optimized cross-correlation lag detection (`detectLagUs`) by pre-calculating index boundaries and moving de-trending calculations outside loops, eliminating conditional branches inside the main loop to enable JIT vectorization (10x faster execution).
    * **Intelligent Downsampling**: Automatically downsamples slices exceeding 50,000 points uniformly in the Web Worker (`ulogWorker.ts`), preventing main thread freezing and ensuring smooth uPlot rendering, while restoring 100% resolution during zoom-in.
  * **📊 Dynamic Frequency-Based Sensor Selection & Source Badge (VibrationPanel)**:
    * **Dynamic Rate Sorting**: Refactored `findSensorTopic` to dynamically sort candidates based on actual logging rates (`freqHz`). Prioritizes high-rate raw sensor topics (`sensor_accel`/`sensor_gyro` at 1000Hz+) over medium-rate (`sensor_combined`) and EKF estimates, preventing aliasing folding and ensuring correct Nyquist bandwidth.
    * **Active Source Badge**: Added a badge in the Vibration/FFT panel showing the current active topic name and logging frequency to improve data transparency.
  * **🎯 FFT Zoom Limits Clamping (0 ~ 1.1*Nyquist)**:
    * Restricted X-axis zoom limits on FFT charts between `0` and `1.1 * Nyquist` (`1.1 * frequencies[length - 1]`) in both `VibrationPanel` and `PidResponsePanel`. Smoothly clamps limits without zoom center distortions.
  * **⚙️ UI Title & Render Race Condition Fixes**:
    * Updated `ChartPanel.tsx` with a `switch` mapper for proper localized title header rendering of all toolboxes instead of defaulting to "2D GPS Map".
    * Added a `useEffect` hook in `PidResponsePanel.tsx` to automatically redraw the FFT chart upon data updates, resolving a React mounting race condition where the container was initially absent.

## [Branch: 0707_fix_topic_lost] (Cut from main branch at commit `d04f305`)
* **Date**: 2026-07-07
* **Status**: Completed / Pending Merge
* **Changelog Details**:
  * **⚡ ULog Nested Format Dependency & Parsing Fix (ULogParser)**:
    * **Deferred & Recursive Format Resolution**: Decoupled raw format reading (`_parseFormat`) and structural resolution (`_resolveFormat`). Raw format string declarations are cached during the definition scan, and recursively resolved only after the definition block ends. This fixes a critical bug where a nested structure (e.g., `esc_report` inside `esc_status`) declared *after* its parent structure caused the parent to fallback to a generic `uint8_t[8]` definition, leading to incorrect format size calculation, byte offset misalignment, and complete data corruption.
    * **Circular Dependency Protection**: Introduced a tracking set `resolvingFormats` during recursive resolution to guard against cyclic definitions in corrupted log files, preventing stack overflow errors.
    * **Nested Field Recovery**: Nested array fields like `esc_status.esc[i].esc_rpm` are now fully expanded with correct offsets and data types, enabling successful extraction and rendering of ESC/Motor RPM plots.

## [Branch: 0705_plot_feature] (Cut from main branch at commit `d04f305`)
* **Date**: 2026-07-05
* **Status**: Completed / Pending Merge
* **Changelog Details**:
  * **✈️ Flight Status & Mode Analysis (StatusModePanel)**:
    * **Independent Flight Mode & Arming Chart**: Extracted Flight Mode and Arming State into an independent chart (`Flight Mode & Arming History`), plotting them using stepped lines. Supports double Y axes (left for Arm/Disarmed, right for PX4 mode string labels such as POSCTL, ALTCTL, RTL...), perfectly aligned with stick inputs and failsafe charts.
    * **Multi-Mode Stick Input Tabs**: Loads `manual_control_setpoint`, `rc_channels`, and `input_rc` simultaneously in the background. Added sub-tabs `[Setpoint]`, `[RC Channels]`, and `[Raw RC]` at the top-right corner of the stick input chart for quick user comparison.
    * **Full RC Channels & PWM Plotting**: Switching to the `Raw RC (PWM us)` tab automatically decodes and plots all available channels of `input_rc.values[0..n]`, automatically locking the Y-axis range to `850 ~ 2150 us` to display auxiliary switches and fine-tuning knobs.
    * **Mission Event Log**: Refined the console output on the right to display Mode Transitions and Safety & Failsafe Events clearly.
  * **🧲 Multi-Magnetometer Norm & EKF GSF Heading Comparison (MagneticPanel)**:
    * **Automatic `sensor_mag` Topic Adaptation**: Scans and loads all `vehicle_magnetometer` or `sensor_mag` topic instances (Compass 0, 1, 2...). Adapts to both `magnetometer_ga` and legacy `x`/`y`/`z` field formats, plotting all aligned norms on the same Vector Norm chart.
    * **Raw 3-Axis Magnetic Values Chart**: Added a third chart `Raw 3-Axis Magnetic Values` to the left column plotting raw X, Y, and Z curves in Gauss, complete with a dropdown selector to view different compass instances.
    * **Pure Magnetometer Tilt-Compensated Headings**: Decodes roll and pitch from `vehicle_attitude` to project the 3D magnetic readings of all detected compasses onto the horizontal plane, plotting their independent pure magnetic headings (Yellow, Purple, Cyan curves) on the Heading Comparison chart.
    * **Independent Checkbox Selector**: Added checkboxes in the heading chart header (EKF Yaw, GSF Yaw, GPS COG, Mag 0/1/2 Yaw) to toggle line visibility independently from the raw data compass dropdown.
    * **Comprehensive Compass Diagnostics**: Lists the computed average norm, fluctuation variation, and EMI warnings for all detected compasses in the right-hand board.
  * **📊 Scroll Wheel Zoom & Zoom Sync in Toolbox Panels**:
    * Enabled mouse wheel zoom events (`'wheel'`) on all toolbox charts (FFT, PID, Magnetic, Status/Modes, and Actuator Outputs).
    * Linked multi-chart panels (PID, Magnetic, Status/Modes) with shared `uPlot.sync` instances, synchronizing mouse cursor tracking, horizontal panning, and scroll wheel zooming across all sub-graphs.
  * **⚡ Direct Blank Chart Initialization for New Panels**:
    * Updated [appStore.tsx](file:///home/kenny/Git_KennySpace/HTML_uLog_analyzer/src/store/appStore.tsx) to initialize newly created split panels (`SPLIT_PANEL`) or collapsed resets (`REMOVE_PANEL`) directly as `type: 'chart'` (blank chart). This removes the empty-state selection menu, allowing users to drag fields immediately.

## [Branch: 0704_optimize] (Cut from main branch at commit `2022367`)
* **Date**: 2026-07-04
* **Status**: In Development / Pending Merge
* **Changelog Details**:
  * **✈️ AHRS PFD HUD Instrument Upgrade (AhrsPanel)**:
    * Added scrolling Heading Compass Tape at the top, complete with dynamic degree readouts and cardinal point indicators (N, E, S, W in red).
    * Added vertical scrolling Airspeed/Groundspeed Tape on the left, dynamically synthesizing and interpolating `vx` and `vy`.
    * Added vertical scrolling Altitude Tape on the right, syncing with local height `-z`.
    * Added vertical Rate of Climb Indicator (VSI / Vario) scale next to the altitude tape, tracking climb/descend speed ($\pm 5\text{ m/s}$).
  * **🗺️ Map View Autocentering & fitBounds (MapPanel)**:
    * Implemented a single-trigger automatic `fitBounds` trajectory framing that zooms to fit the entire path as soon as the GPS topic cache resolves. This prevents interfering with subsequent manual user zoom adjustments.
  * **🛸 3D Trajectory Viewer Controls (Attitude3dPanel)**:
    * Enabled camera panning via middle-mouse dragging (button 1), adapting pan sensitivity dynamically to the camera zoom radius.
    * Added a floating glassmorphic "📍 Resume Follow" button that smoothly snaps camera focus back onto the drone after panning away.
  * **⚙️ Development Environment Standardization (package.json & README.md)**:
    * Added a unified script to run both Dev and Preview servers concurrently in the background: `npm run serve:all`.
    * Added a cleanup script to terminate servers and free ports: `npm stop`.
  * **🛠️ Pathing Specifications (Relative Path Rule)**:
    * Created `.agents/AGENTS.md` and added "Relative Paths Rule" in the development guidelines and AI Agent execution protocols to enforce relative pathing globally, guaranteeing double-click offline execution.
  * **🌐 System-Wide Bilingual Switching (i18n)**:
    * Integrated translation dictionary support across the LandingPage, TopBar, PlayBar, ChartPanel, and Sidebar.
    * Added language selection dropdown menus (supporting English and Traditional Chinese) at the top-right corner of both the TopBar and the LandingPage, defaulting to English.
  * **🛸 3D Camera Limits Removal & Frustum Culling Fix (Attitude3dPanel)**:
    * Expanded 3D camera zoom range (from 1.0m to 2000m) and removed camera pitch boundaries (allowing 0.01 to \u03c0 - 0.01), enabling users to inspect the flight path from any perspective, including directly underneath the drone.
    * Fixed a WebGL frustum culling bug where path lines would disappear at certain camera rotation angles by forcing `computeBoundingSphere` and `computeBoundingBox` recalculation upon line vertex updates.
  * **🗺️ 2D Terrain Relief Layer (MapPanel)**:
    * Introduced a "Terrain" map option (overlaying Google Terrain tiles `lyrs=p`) alongside Satellite and Roadmap, providing hillshading, land reliefs, and contour lines overlay visualization.
  * **🎛️ Resizable Sidebar Layout (Sidebar Resize)**:
    * Added a vertical drag handle in the core layout (`App.tsx` and `App.module.css`) with a hover highlight indicator (cyan neon glow).
    * Enabled users to adjust the sidebar width dynamically between `200px` and `600px` by dragging, resolving the issue where long field names or parameter labels were truncated.
  * **📋 Parameter Explorer Enhancements (Metadata Explorer)**:
    * Added parameter filtering/search and name sorting (A-Z / Z-A) controls inside the Sidebar's Metadata tab, allowing real-time searching by parameter name or value.
    * Integrated a "Show All" / "Show Less" toggle that replaces the static 30-parameter display limit, allowing complete inspection of the full parameter file.
  * **🛰️ 3D Satellite Map Overlay & Real-Time Terrain Plumb Line (Attitude3dPanel)**:
    * Dynamically calculated Web Mercator home offsets and flight radius from GPS caches to asynchronously stitch a $3 \times 3$ grid of Google Satellite tiles (`lyrs=s`) centered at the takeoff location in the 3D viewer.
    * Added a "Satellite Ground" toggle button in the 3D panel's control overlay to allow users to switch backgrounds easily.
    * Introduced a ground track projection line and an interactive vertical plumb line that tracks drone altitude above the terrain. The lines dynamically adjust their heights based on the ULog's `dist_bottom` (ground distance sensor) field, and automatically project onto the flat takeoff plane ($Y = 0$) as a fallback.
  * **🔺 2D Map UAV Triangle Pointer Icon (MapPanel)**:
    * Standardized the 2D map drone icon as a black-bordered, red-filled isosceles triangle pointer following aerospace visualization specifications.
    * Corrected HTML layout bindings and CSS class name references for both the arrow and radar pulse effects, guaranteeing the icon maintains constant physical pixel dimensions (no scaling/distortions) during map zooming.
  * **🏷️ 3D Body Frame FRD Axis Indicators (Attitude3dPanel)**:
    * Programmed aviation-standard FRD (Forward-Right-Down) coordinate axes at the drone center.
    * Assigned Red for Forward (local -Z axis), Green for Right (local +X axis), and Blue/Cyan for Down (local -Y axis).
    * Created 2D Canvas-rendered 3D text sprites (F, R, D) with disabled depth testing placed at the tips of the arrows. They face the screen at all times to provide orientation readouts.
  * **🛸 3D Multi-Vehicle Model Selector & Animations (Attitude3dPanel)**:
    * Added a model selector dropdown menu to the 3D control overlay, allowing users to toggle between six recognizable vehicle meshes:
      1. `X-type multirotor`: Features a compact central hub (16cm x 6cm x 16cm), two BoxGeometries crossed at 90 degrees to form the arm frame, a red nose cone, and four propellers. The propeller spin rate is dynamically scaled in real-time by interpolating the average of motor speed outputs (`actuator_outputs` or `actuator_motors`) in the log, simulating high-speed rotation during takeoff and slower rotation during hover or landing.
      2. `Fixwing`: Features a detailed airplane body, red-tipped wings, tail fins, and a spinning front propeller blade.
      3. `car`: Features an orange rover chassis, cabin glass, black bumpers, and four rolling rubber wheels.
      4. `turtle`: Features a squashed turtle shell, green head, tiny tail, and four flippers that wiggle in a swimming motion.
      5. `eagle`: Features a brown body, white head, yellow beak, and wing assemblies that dynamically flap up and down.
      6. `kabibala`: Features a cute capybara cylinder body, boxy face, small ears, black eyes/snout, and four legs that jog back and forth.
    * Utilized `modelTypeRef`, `isPlayingRef`, and `speedMultiplierRef` to bypass React stale closure snapshots, fixing the issue where propellers remained static during playback.
    * Added a `sceneReady` state synchronization check inside the model builder `useEffect` dependencies, correcting the rendering issue where the drone model sometimes failed to render or disappeared on initial 3D panel mount.
  * **📄 Open Source License Declaration (LICENSE)**:
    * Created the MIT license declaration file [LICENSE](./LICENSE) in the workspace root directory.
  * **🎨 Drag-and-Drop Area Styling Restoration (LandingPage)**:
    * Corrected a camelCase spelling typo for the dropzone container class in the landing page component (`dropzone` -> `dropZone`, `dropzoneActive` -> `dragOver`), successfully restoring the dashed border, glassmorphism glow effect, and hover scale transition properties for the drag-and-drop file upload target.
  * **🏷️ Global GitHub Link & Version-Changelog Integration (LandingPage & TopBar & Vite)**:
    * Added a GitHub repository icon link and a version build number tag (`v1.1.2_20260704`) to the footer of the file upload section (`LandingPage`) and the header status bar (`TopBar`).
    * Configured the version build tag as a clickable link that opens the language-specific changelog file: `UPDATE_LOG_EN.md` for English interface and `UPDATE_LOG.md` for Chinese interface.
    * Implemented an inline custom Rollup plugin (`copy-update-logs`) in `vite.config.ts` to automatically bundle the changelog markdown files into the `dist/` directory, ensuring offline file links remain fully functional.
