# Update Log (更新日誌)

本檔案用於記錄與管理每次合併請求 (Merge Request) 之前的更新項目。所有開發人員與 AI Agent 於調整代碼時均應嚴格遵守更新日誌管理規範。

---

## [Branch: 1218_flight_mode_vehicle_id] 飛行模式編碼修正＋機種自動識別（基於 main 分支 `8a953fb` 切出）
* **日期**：2026-12-18
* **更新狀態**：準備合併 (Bump version to `0.2.7`)
* **更新項目明細**：
  * **🐛 修正 flight mode 全部錯位**：舊 `NAV_STATE_MAP` 把模式名依序編號，與 PX4 `vehicle_status.nav_state`（`NAVIGATION_STATE_*`）實際編碼不符——14 OFFBOARD 顯示成 AUTO_VTOL_TAKEOFF、18 AUTO_LAND 變成 AUTO_LAND_ENGINE_FAILURE、12 DESCEND 變成 AUTO_PRECLAND、15 STAB 缺失顯示 MODE_15。改用正確編碼（0 MANUAL … 14 OFFBOARD、15 STAB、16 RATTITUDE（舊版）、17 AUTO_TAKEOFF、18 AUTO_LAND、22 AUTO_VTOL_TAKEOFF、23–30 EXTERNAL1–8），模式顏色表同步重排。PX4 三種機型共用同一套編碼，差別在可用模式與使用者名稱。
  * **🛩️ 機種自動識別**：parser 在 summary 階段由 `vehicle_status.is_vtol` → `vehicle_type`（1/2 切換即 VTOL）→ `system_type` (MAV_TYPE) → `CA_AIRFRAME` / `MAV_TYPE` 參數依序識別 Multicopter / Fixed-wing / VTOL / Rover，全部缺失顯示 Unknown 不猜測（實測 SITL log 有 `vehicle_type=0`，fallback 鏈不可省）。StatusModePanel HUD 新增機種卡（含 VTOL 當下 MC/FW/轉換階段與識別依據），Sidebar 日誌資訊新增機種列。
  * **🏷️ 依機種顯示正確模式名**：0 MANUAL 在多旋翼（含 VTOL MC 階段）顯示 Manual / Stabilized、定翼（含 VTOL FW 階段）顯示 Manual；定翼 POSCTL 顯示 Position / Cruise。切換紀錄顯示完整標籤（如 `Offboard (OFFBOARD · 14)`），VTOL 階段變化即使 nav_state 不變也切一段紀錄。
  * **🔧 附帶修正 topic 快取欄位不足**：`requestTopicData` 原本只要 topic 已快取就跳過，先載入子集欄位的面板會讓後來需要其他欄位的面板拿不到資料；改為欄位不足時補抓並合併。
  * **🔢 全面版號更新至 `0.2.7`**：
    * `package.json`：`0.2.6` → `0.2.7`，新增 `test:flight-mode` script。
    * `package-lock.json`：頂層與 `packages[""]` 兩處 `0.2.6` → `0.2.7`；未升級任何依賴。
    * `src/components/LandingPage.tsx` / `src/components/TopBar.tsx`：UI 字串 `v1.3.6_20261212` → `v1.3.7_20261218`（依 README §4 兩處同步）。
    * `UPDATE_LOG.md` / `UPDATE_LOG_EN.md`：本節置頂，舊版號歷史保留不動。
    * `dist/`：`npm run build` 重新編譯並部署進本分支（相對路徑，可離線雙擊開啟），舊 hashed 資產刪除。
  * **🧪 驗證**：
    * 新增 `npm run test:flight-mode`：5 條 PASS（正確編碼、依機種名稱、vehicle_status 識別、參數 fallback、VTOL 階段）。
    * `npm run test:wiener` 實際輸出 22 條 PASS 全數通過；`npm run build` 通過（84 modules）。
    * 6 筆真實 log regression：定翼 2 筆識別 fixed_wing（15 正確顯示 Stabilized），多旋翼 4 筆識別 multicopter（14 Offboard、18 Land、12 Descend 皆正確；SITL 那筆靠 system_type fallback）。
    * 未驗證：手邊無 VTOL 真實 log，階段切換僅合成單元測試覆蓋；HUD 版面未截圖驗證，請以手機預覽連結確認。

---


## [Branch: 1212_step_chart_readability] Step Response 圖表判讀性修正（基於 main 分支 `2634d32` 切出）
* **日期**：2026-12-12
* **更新狀態**：準備合併 (Bump version to `0.2.6`)
* **更新項目明細**：
  * **🎯 修正 4 處 step response 圖表判讀性瑕疵**（不更動 Wiener 數學、預設值與容忍滑桿行為）：
    * **unavailable 文字不再被裁**：原因文字改為置中、限寬、自動換行並保留內距，完整原因可讀；unavailable 時不再畫貼 0 的平線假裝有曲線，只保留 target 參考線。
    * **曲線超出圖表範圍會警告並擴軸**：圖表上方固定顯示 Peak 與 Settling（尾段 20% 平均）；超出預設 Y 範圍 `[-0.2, 1.8]` 時自動擴大 Y 軸，並以黃字警告標示擴軸後範圍、Peak、Settling 與可信度提醒，不再讓曲線默默消失在圖表上緣外。
    * **靜態 legend 不需 hover**：時域圖固定標示 Setpoint / Feedback，step 圖固定標示 Step Response / Average Step Response、Target (1.0)（時域窗口法另標 Individual Steps）；移除 uPlot 無 hover 時顯示 `--` 的空白 legend。
    * **X 軸跟隨實際響應長度**：Wiener（含 All 整段模式）響應為 0.5s，X 軸改為 0–0.5s，不再把資料平直延伸到 0.8s；時域窗口法維持實際窗口長度（rate/attitude 0.8s、velocity/position 1.5s）。
  * **🔢 全面版號更新至 `0.2.6`**：
    * `package.json`：`0.2.5` → `0.2.6`。
    * `package-lock.json`：頂層與 `packages[""]` 兩處 `0.2.5` → `0.2.6`；未升級任何依賴。
    * `src/components/LandingPage.tsx` / `src/components/TopBar.tsx`：UI 字串 `v1.3.5_20261212` → `v1.3.6_20261212`（依 README §4 兩處同步）。
    * `UPDATE_LOG.md` / `UPDATE_LOG_EN.md`：本節置頂，舊版號歷史保留不動。
    * `dist/`：`npm run build` 重新編譯並部署進本分支（相對路徑，可離線雙擊開啟），舊 hashed 資產刪除。
  * **🧪 驗證**：
    * `npm run test:wiener` 實際輸出 22 條 PASS 全數通過；`npm run build` 通過（83 modules）。
    * 真實網頁截圖（Rate Loop、Wiener ID、SNR=100、預設容忍）：`05331af8` roll 14 窗口、Peak 1.032、Settling 1.024，X 軸 0–0.5s，靜態 legend 可見；`3289aa9b` roll 4 窗口、Peak 2.367、Settling 2.317，黃字警告超界且 Y 軸擴至 `[-0.2, 3.0]`，曲線完整可見；`d28bc3e5` roll 0/982 unavailable 原因全文置中換行可讀，無貼 0 平線。

---

## [Branch: 1212_wiener_tolerance_sliders] Wiener 容忍滑桿（激勵 / 窗口 / 取樣率）＋全面版號更新（基於 main 分支 `8f7dcbf` 切出）
* **日期**：2026-12-12
* **更新狀態**：準備合併 (Bump version to `0.2.5`)
* **更新項目明細**：
  * **🎚️ 三個容忍滑桿（PID 面板 Wiener 模式，SNR 旁）**：起因是 Kenny 的真機 log 因 measured rate 47.80 Hz < 50 Hz 被整段拒絕（setpoint 50.57 Hz），且 log 本來就有誤差、需要彈性。預設值全部維持 flight-review-rs 行為，放寬由使用者明確選擇，圖表狀態列會以黃字標示非預設設定與合格窗口數。
    * **Exc 激勵容忍 0~100（預設 0）**：t=值/100 時，最少激勵 bin 比例 0.25→0.02、激勵功率門檻 0.01→0.0005（寬鬆 20 倍）、須有激勵的 1/4 頻帶 4→1、非因果能量上限 0.2→0.4、收斂尾段波動上限 0.2→0.4×peak。下限刻意不歸零，避免完全無激勵的平片段窗口把平均拉爆；拉太寬仍可能讓 settling 失真（實測見驗證），請逐步調。
    * **Win 窗口大小（預設 1s）**：1 / 1.5 / 2 / 3 / 4 / 6 / 8 / 12 / 16s / All，步進為窗口一半，階躍響應仍取前 0.5s。窗口越大平片段稀釋越明顯、篩選不一定越容易過（實測稀疏 log 單獨加大窗口反而 0 窗口，配合 Exc 放寬才有效）。**All = 整段模式**：整個選取時段單一窗口、不做激勵/非因果/收斂篩選、不做 coverage 檢查，回到舊整段式「都給一條曲線」的 fallback（差別：去均值 + Hann 窗 + noise floor 正則化，非舊版微分 + 1/SNR，且不截斷到 2 的冪次）。
    * **Min 取樣率下限 5~50 Hz（預設 50）**：兩序列中位數取樣率皆須達下限，分析重採樣到兩者較低者。Kenny 的 47.80 Hz log 把下限拉到 47 以下即可通過取樣門檻；下限最低 5 Hz 是為姿態/位置等低取樣率迴路保持通用性（實務上很少用到），低取樣率時建議同時加大 Win 窗口，否則單窗樣本太少、0.5s 響應解析度很粗。unavailable 原因文字會顯示目前下限。
  * **⚡ 大窗口 FFT 效能保護**：`fftComplex`/`ifftComplex` 對 >1024 點非 2 冪次長度改走 Bluestein chirp-Z（數值等價於直接 DFT，測試 maxDiff 3e-11），避免窗口調大 / 整段模式時 O(N²) 直接 DFT 卡住 Worker；小長度路徑不變，預設行為逐位元一致。
  * **🔢 全面版號更新至 `0.2.5`**：
    * `package.json`：`0.2.4` → `0.2.5`。
    * `package-lock.json`：頂層與 `packages[""]` 兩處 `0.2.4` → `0.2.5`；未升級任何依賴。
    * `src/components/LandingPage.tsx` / `src/components/TopBar.tsx`：UI 字串 `v1.3.4_20261211` → `v1.3.5_20261212`（依 README §4 兩處同步）。
    * `UPDATE_LOG.md` / `UPDATE_LOG_EN.md`：本節置頂，舊版號歷史保留不動。
    * `dist/`：`npm run build` 重新編譯並部署進本分支（相對路徑，可離線雙擊開啟）。
  * **🧪 驗證**：
    * `npm run test:wiener` 22 項全數通過（原 14 項預設行為不變 + 新增 8 項：40 Hz 放寬下限、10 Hz/5 Hz 低取樣率加大窗口、5 Hz 配 1s 小窗守衛、五頻正弦 Exc 放寬、4s 窗口、整段單窗口、Bluestein 大 FFT 等價性）；`npm run build` 通過。
    * 真實 log `05331af8` 預設值（Worker 路徑）：roll 14 窗口 settling 1.024、pitch 21 窗口 0.943、yaw 0/214 unavailable，與 merge 前完全一致。
    * 合成低取樣率 identity：10 Hz（Win 8s）與 5 Hz（Win 16s）預設皆被 50 Hz 下限拒絕，Min 下調至 5 後通過（21 / 9 窗口，尾段 ≈1.0）；5 Hz 配預設 1s 窗口（僅 5 樣本）老實 unavailable，不出假曲線。
    * 真實 log `01349a1e`（49.98 Hz）：預設三軸皆因取樣率被拒；Min 調到 30 後通過取樣門檻（改由激勵篩選決定，0~1/1114 窗口）；Min 30 + All 整段三軸皆給曲線（settling roll 0.985 / pitch 1.017 / yaw 0.511）。
    * 稀疏 log `3289aa9b`：預設 roll 4 / pitch 13 / yaw 1 窗口；Exc 50 後 41 / 83 / 13 窗口（pitch settling 0.991）；Win 4s + Exc 50 為 6 / 11 / 0 窗口（settling 0.885 / 0.815）；All 整段 settling 0.957 / 0.844 / 0.745。Exc 拉到 100 窗口暴增但 yaw settling 衝到 4.834，證明容忍要逐步調、不可全開就信。
    * 極端稀疏真機 log `d28bc3e5`（679.6s）：預設三軸 0/982 unavailable；All 整段三軸皆給曲線（settling 0.924 / 0.853 / 0.619），整段計算每軸約 0.4 秒（Bluestein 生效）。

---

## [Branch: 1211_wiener_step_response_v2] 取代 PR #10 的新分支（視窗化 Wiener 階躍響應＋全面版號更新）
* **日期**：2026-12-11
* **更新狀態**：準備合併 (Bump version to `0.2.4`)
* **更新項目明細**：
  * **🔀 取代 PR #10**：本分支取代 PR #10（分支 `1211_wiener_step_response_port`）。PR #10 遠端 head 為 snapshot commit（推送未帶 git history），GitHub 顯示 mergeable: dirty；改以本分支重新自 `main` @ `f7c42d5` 切出，內容與 rebase 後的 PR #10 相同，PR #10 關閉後不再合併。舊分支不刪除。
  * **🔀 Rebase / 衝突解決（6 檔，基底 `main` @ `f7c42d5`，已含合併的 PR #11）**：
    * `UPDATE_LOG.md` / `UPDATE_LOG_EN.md`：保留 PR #11 的 `0.2.3` 歷史不動，本分支新節置頂，版本改為 `0.2.4`。
    * `src/components/PidResponsePanel.tsx`：PR #11 的整段式 Wiener（`wienerStep` + `wienerDtSec`）由本分支的視窗化 Wiener 取代，面板 Wiener 模式只畫 `wienerStepResponse`（合格窗口平均階躍響應）。
    * `src/types/ulog.ts`：移除 `wienerDtSec`（rebase 後無任何使用處，不留 dead plumbing）。
    * `src/workers/ulogWorker.ts`：Wiener 改吃原始、未經滯後平移的 setpoint / gyro 序列（各自原始時間戳），`analyzeWindowedWienerStepResponse` 內部自行重採樣；滯後補償只保留給 RMSE / 相關性 / 圖表顯示與 FFT，不進入 Wiener。
    * `src/workers/workerBridge.ts`：配合移除 `wienerDtSec` 傳遞，改傳 `wienerStepResponse`。
  * **🔢 全面版號更新至 `0.2.4`**（取代舊做法「`package.json` 不更動」；本次把所有版號位置一次對齊）：
    * `package.json`：`0.2.2` → `0.2.4`。
    * `package-lock.json`：頂層與 `packages[""]` 兩處 `0.2.1`（stale：`package.json` 升到 `0.2.2` 時未同步更新）→ `0.2.4`；未升級任何依賴，未跑 `npm install`。
    * `src/components/LandingPage.tsx` / `src/components/TopBar.tsx`：硬編碼 UI 字串 `v1.3.1_20260711` → `v1.3.4_20261211`（依 README §4，合併 / 發佈時兩處須同步更新）。
    * ⚠️ **UI 字串對應為推論，請 Kenny 確認**：日誌既有對應為 `0.2.0` ↔ `v1.3.0_20260708`、`0.2.1` ↔ `v1.3.1_20260711`（`v1.3.<n>_<日期>`）；`0.2.2` 與 `0.2.3` 兩步皆未更新 UI 字串（正是本次補上的缺口），故按 pattern 推得 `0.2.4` → `v1.3.4_20261211`。若 Kenny 想要不同的 UI 版號字串，請直接指正。
    * `UPDATE_LOG.md` / `UPDATE_LOG_EN.md`：本節即為新版號紀錄；PR #11 的 `0.2.3` 歷史保留不動。
    * `dist/`：僅為 build 產物，不手改；`npm run build` 重新產生（含更新後的日誌副本與新 hash 的 bundle 檔名）。
  * **📦 編譯並部署 `dist/`（2026-12-11）**：依 Kenny 指示，已以 `npm run build` 編譯並將 `dist/` 部署（commit）進本 PR 分支 `1211_wiener_step_response_v2`，版本 `0.2.4` / UI `v1.3.4_20261211`；`dist/` 現在包含在本 PR 內，不再只是合併時才重新 build。`dist/index.html` 使用相對路徑（`./assets/...`），可離線雙擊開啟。
  * **🧪 驗證（真實 log `05331af8`，review.px4.io，四旋翼 110 秒，全時段、SNR=100，實際走 Worker 路徑 `ALIGN_PID_DATA`）**：`npm run test:wiener` 14 項全數通過；`npm run build` 通過。Roll：14 合格窗口、取樣率 50 Hz、收斂 1.024 / 峰值 1.032，與 flight-review-rs 參考值 RMSE 7.8e-16。Pitch：21 窗口、收斂 0.943 / 峰值 0.962，RMSE 1.2e-15。Yaw：0/214 窗口、正確回傳 unavailable（激勵不足），與參考值一致（參考值亦無 yaw 曲線）。

---

## [Branch: 1211_wiener_step_response_port] Worker 資料傳遞 Bug 修正（Wiener 改吃原始序列）
* **日期**：2026-12-11
* **更新狀態**：修正中 / 準備合併 (Bump version to `0.2.4`)
* **更新項目明細**：
  * **🐛 Worker 資料傳遞 Bug 修正 (ulogWorker `ALIGN_PID_DATA`)**：
    * **問題**：Wiener 分析吃的是預先插值到 gyro 時間軸 `tRef` 的對齊序列（`ySetFinal` / `yAct`）。`analyzeWindowedWienerStepResponse` 用 `min(setpoint 中位數取樣率, gyro 中位數取樣率)` 當取樣率，對齊後序列的中位數 dt 是 gyro 的 dt（約 83.33 Hz），視窗因此橫跨 0–41.7 Hz Nyquist、頻格數翻倍，但 setpoint 頻寬不變，激勵篩選全數拒絕。真實 log（review.px4.io 四旋翼 110 秒）驗證：roll / pitch / yaw 皆為 0/212 視窗通過、回傳 UNAVAILABLE；同一份 log 的原始序列餵入移植版數學函式時，roll 14 視窗、pitch 21 視窗，與 flight-review-rs 參考值 RMSE 約 2e-16，證明移植數學正確、問題只在 Worker 餵的資料。
    * **修正**：Wiener 改吃原始序列：setpoint 與 gyro 皆用原始時間戳＋原始值，不經插值對齊、不平移 lagUs，兩者皆切到使用者選取的時間範圍。`analyzeWindowedWienerStepResponse` 內部自行重採樣到共同網格，與 flight-review-rs `analyze_axis` 直接用原始序列的做法一致。對齊序列（`ySetFinal` / `yAct`）只保留給 RMSE / 相關性 / 滯後 / 圖表顯示與 FFT。
    * **為什麼不平移 lagUs**：第一版修正曾把 lagUs 平移到原始 setpoint 時間戳上，實測仍失敗（roll 1/214、pitch 0/214 視窗通過）。平移改變了輸入相對於輸出的相位，響應看起來像非因果，觸發非因果能量 ≤20% 的篩選。flight-review-rs 完全不做滯後補償；不平移的原始序列實測 roll 14、pitch 21 視窗，與參考值一致（RMSE 約 2e-16）。滯後補償只保留給 RMSE / 相關性 / 圖表顯示，不進入 Wiener。
    * **附帶修正**：gyro 也不再用可能被降採樣到 50,000 點的 `tRef` / `yAct`，改用原始 `tActRaw` / `yActRaw` 切片。
    * **數學函式未更動**：`analyzeWindowedWienerStepResponse` 的取樣率推導（`min` 兩者中位數取樣率）維持不變，因為它本來就是為原始序列設計的；修 Worker 的餵料方式才是對症的修正。
  * **🔀 Rebase 註記（2026-12-11）**：本分支 rebase 到 `main` @ `f7c42d5`（已含合併的 PR #11）。PR #11 的整段式 Wiener（`wienerStep` + `wienerDtSec`）已被本分支的視窗化 Wiener 取代：面板 Wiener 模式只畫 `wienerStepResponse`（合格窗口平均階躍響應），Worker 只餵未經平移的原始序列；`wienerDtSec` 在 rebase 後無任何使用處，故自 types / workerBridge 移除（不留 dead plumbing）。版本改為 `0.2.4`，因 PR #11 已佔用 `0.2.3`；`package.json` 不更動（沿用本 repo 做法）。

---

## [Branch: 1211_fix_worker_step_response_main] (基於 `main` 分支切出)
* **日期**：2026-12-11
* **更新狀態**：已完成開發 / 準備合併 (Bump version to `0.2.3`)
* **版本**：`0.2.3`（`main` 目前為 `0.2.2` 的下一版；`package.json` 本分支不更動，沿用 PR #10 的做法）
* **⚠️ 版本號衝突提醒**：仍未合併的 PR #10 在其日誌中同樣標示 `0.2.3`。若 PR #10 先合併，本分支需 rebase 並將版本改為 `0.2.4`。
* **更新項目明細**：
  * **🐛 Worker 資料傳遞 / 圖表輸出修正 (ulogWorker `ALIGN_PID_DATA`、types、workerBridge、PidResponsePanel)**：
    * **問題**：Wiener 階躍響應吃的是預先插值到 gyro 時間軸 `tRef` 的對齊序列（`ySetAligned` / `yAct`）。setpoint 原生只有 50 Hz，插值到約 100 Hz 的 gyro 網格上是人造序列；且 Wiener 序列自身的取樣間隔沒有跟著資料走，面板切 0–0.8 秒圖時只能用 `tRef` 推導的 `avgDtSec`，兩者脫鉤就有錯圖風險。
    * **修正**：Wiener 改在 setpoint 原始網格上建對：輸入用原始 setpoint 切片（不經插值、不平移 `lagUs`），只把 actual 序列插值到這個 setpoint 原始網格上，再呼叫 `estimateImpulseResponse`。Wiener 序列自身的取樣間隔以新欄位 `wienerDtSec` 回傳（`PID_DATA_ALIGNED` → `workerBridge.alignPIDData` → 面板），Wiener 模式切圖改用 `result.wienerDtSec`，缺失時才退回 `tRef` 推導的 `avgDtSec`。`mathUtils.ts` 未更動。
    * **為什麼刻意不做 lag 補償**：原定計畫是把 `lagUs` 平移到 setpoint 時間戳上（即 lag 補償後的 `ySetFinal`），但真實 log 驗證證明這會毀掉整段式 Wiener：微分 + Hann 窗 + 循環 FFT + 直接累加對輸入平移極度敏感，補償後脈衝響應峰值落在 t≈0 而繞回循環緩衝區尾端（實測峰值在 8190/8192 點），直接累加只剩約一半階躍——roll 收斂 0.54、與 flight-review-rs 參考值 RMSE 0.42，pitch 0.62 / RMSE 0.30；輸入平移掃描（-14～+14 樣本）也證實只有不平移時最準（roll RMSE 0.048、pitch 0.037）。flight-review-rs 的 `analyze_axis` 同樣完全不做滯後補償；滯後補償只保留給 RMSE / 相關性 / 圖表顯示與 FFT（`ySetFinal` / `yAct`），不進入 Wiener——與 PR #10 修正學到的教訓一致。
    * **直接累加是正確的**：`integrateImpulseResponse` 仍為直接累加；對照實驗顯示乘上 `dt` 的版本只剩約 0.01，完全錯誤。
  * **🧪 真實 log 驗證（review.px4.io 下載，未提交進 repo；實際走 Worker 路徑 `ALIGN_PID_DATA`）**：四旋翼 110 秒 log `05331af8`，全時段、SNR=100。Roll：`wienerDtSec` 0.0200 s、4096 點，0–0.5 秒收斂 1.072 / 峰值 1.083，與 flight-review-rs 參考值（收斂 1.024 / 峰值 1.032）RMSE 0.042（舊版 main 為 0.049）。Pitch：收斂 1.009 / 峰值 1.049，參考值 0.943 / 0.962，RMSE 0.072（舊版 0.037；收斂誤差與舊版相當，約 0.06）。`npm run build` 通過；main 分支無 test script。
  * **📊 與其他版本的差異（同一份 log `05331af8`、SNR=100、0–0.5 秒共同網格，相對於 flight-review-rs 參考值）**：
    * **vs 原始 main**：roll RMSE 0.0416（舊版 0.0482），收斂 1.072（參考 1.024）；pitch RMSE 0.0715（舊版 0.0378，略差；收斂誤差與舊版相當，約 0.06 但符號相反），收斂 1.009（參考 0.943）；yaw 仍憑空畫出一條曲線（收斂 0.809），與舊版相同。
    * **vs PR #10**：PR #10 是視窗化 Wiener 移植（1.0 秒視窗、篩選、平均、直方圖），與參考值 RMSE 約 1e-15，且正確拒絕 yaw；本分支未更動整段式 Wiener 數學，只修正 Worker 資料傳遞（setpoint 原生網格 + `wienerDtSec`），因此接近但不等於參考值，且無激勵篩選。
    * **範圍**：本分支只修 Worker 資料傳遞與圖表輸出；不做視窗化移植、不做激勵篩選、不碰 `mathUtils.ts`。依 README §4，UI 硬編碼版號（LandingPage / TopBar）於合併 / 發佈時才更新，本分支不更動。
  * **⚠️ 已知限制**：
    * 整段式 Wiener 沒有激勵篩選，yaw 仍會憑空畫出一條曲線（收斂約 0.809，與舊版 0.811 相同），而 flight-review-rs 因激勵不足正確拒絕 yaw；要修需採用 PR #10 的視窗化篩選做法，本分支範圍外。
    * 整段式 Wiener 的脈衝響應核很窄（約 5 個樣本），對輸入時間偏移敏感；未來若要接 lag 補償，需改用視窗化做法或先把核移離 t=0 再累加，不可直接平移輸入。
---

## [Branch: 1211_wiener_step_response_port] (基於 `main` 分支切出)
* **日期**：2026-12-11
* **更新狀態**：已完成開發 / 準備合併 (Bump version to `0.2.4`)
* **更新項目明細**：
  * **🎯 視窗化 Wiener 階躍響應移植自 flight-review-rs (mathUtils & fft)**：
    * **演算法對齊**：將 PX4 `flight-review-rs` 的 `pid_step_response.rs` / `dsp.rs` 移植為 TypeScript（`analyzeWindowedWienerStepResponse`）。1.0 秒窗口、每 0.5 秒跳一次、去均值、Hann 窗（分母為 n，與 Rust 一致）、FFT 後以 `H(f) = Y·conj(X) / (|X|^2 + noise_floor)` 做 Wiener 反褶積，noise floor 為最大功率的 0.1%，再 IFFT 回脈衝響應、累加積分得到 0.5 秒階躍響應。
    * **窗口篩選與平均**：只保留通過篩選的窗口（取樣率 ≥50 Hz、至少 3 個合格窗口、DC 有激勵、至少 25% 頻帶有激勵、每個 1/4 頻帶都有激勵、非因果能量 ≤20%、尾段收斂），合格窗口取平均，並產生 100×100 直方圖（時間 0–0.5 秒、振幅 -0.5–2.0）。
    * **通用 FFT**：Rust 用 rustfft 可處理任意視窗長度，原有 `complexFFT` 只支援 2 的冪次方，因此在 `fft.ts` 新增 Float64 通用 `fftComplex` / `ifftComplex`（2 的冪次方走 Radix-2，否則走直接 DFT）。
    * **舊版 Wiener 保留**：舊的 `estimateImpulseResponse` / `integrateImpulseResponse` 仍保留匯出，時域窗口法（Time Window）完全不受影響。
  * **🐛 Lag 補償 Bug 修正 (ulogWorker)**：
    * 舊版在 `ALIGN_PID_DATA` 中用 lag 補償「前」的 setpoint（`ySetAligned`）算 Wiener，新版一律改用 lag 補償後的 `ySetFinal`，避免相位延遲污染系統識別。
    * ⚠️ 後續修正（見本檔頂部同分支新節）：上述做法仍有問題——Wiener 吃對齊序列會讓取樣率被誤判為 gyro 的 83.33 Hz，導致全數窗口被拒；現已改為餵未經平移的原始序列。把 lagUs 平移到原始 setpoint 時間戳上也一樣失敗（非因果能量篩選），故 Wiener 完全不做滯後補償。
  * **🖥️ 面板顯示 (PidResponsePanel & workerBridge & types)**：
    * Wiener 模式改畫合格窗口的平均階躍響應，並在圖表上方顯示合格窗口數與取樣率；不合格時不再靜默顯示空圖，而是直接顯示原因（例如激勵不足或取樣率不足）。
    * SNR 滑桿保留並重新對應：noise floor 係數 = `1e-3 × (100 / SNR)`，SNR=100 時等於 Rust 預設值，滑桿上有文字說明，不留無作用的控制項。
  * **🧪 合成測試 (src/parser/__tests__/wienerStepResponse.test.ts，`npm run test:wiener`)**：
    * 對照 Rust 測試：寬頻訊號增益 0.5 / 1.0 / 2.0 誤差 <8%（各 15 個窗口）；一階 50ms 系統在 50 / 100 / 250 Hz 下 RMSE 分別為 0.0560 / 0.0152 / 0.0513（門檻 <0.08）；常數與窄頻正弦訊號正確被拒絕；10 Hz 取樣、0.4 秒重疊、空資料也都有明確的拒絕原因。
    * 真實 log（review.px4.io 下載，未提交進 repo）：四旋翼 110 秒 log 上 roll 14 個窗口、pitch 21 個窗口皆成功，階躍響應收斂到約 1.02 / 0.95；yaw 因激勵不足被正確拒絕。固定翼巡航 log 則因激勵不足或中位數取樣率 49.98 Hz（低於 50 Hz 門檻）被拒絕，屬於 Rust 演算法本身的保守篩選行為。
  * **⚠️ 已知限制**：
    * 直接 DFT 為 O(N²)，視窗通常數百點可接受；若未來視窗上千點，應改用混合基數 FFT 或先降採樣。
    * 名目 50 Hz 的 log 實際中位數取樣率可能只有 49.98 Hz，會被 50 Hz 門檻拒絕（與 Rust 行為一致）；如需放寬門檻請另開議題決定。

## [Branch: 0828_custom_calc_euler_angles] (基於 `main` 分支切出)
* **日期**：2026-08-28
* **更新狀態**：已完成開發 / 準備合併 (Bump version to `0.2.3`)
* **更新項目明細**：
  * **⚙️ 自訂運算多項目快取隔離與時序自動插值 (ChartPanel)**：
    * **命名空間隔離與快取防覆蓋**：將自訂計算的主題名稱 (TopicName) 及全域 `topicCache` 鍵值，由固定的 `custom_calc` 改為依設定 ID 區分的 `custom_calc_${config.id}`。這解決了載入或拖曳第二個自訂運算項目時，會完全覆蓋第一個自訂項目快取資料，導致先前繪製好的折線圖消失的嚴重缺陷。
    * **自動時序插值對齊**：多個自訂計算項目若被拖入同一個圖表，系統會自動在前端將不同計算線條線性插值對齊到主系列的時間軸上，完美支援多個自訂角度曲線重疊對位分析。
  * **⚡背景 Web Worker 資料緩衝區轉移防護 (ulogWorker)**：
    * **避免原始陣列 Detached**：在 Worker 的 `RUN_CUSTOM_CALC` 計算完成後，先對輸出的時間戳記 (timestamps) 與數值 (values) 進行 `.slice()` 複製。這防止了 Zero-copy 機制轉移 ArrayBuffer 所有權時，直接抽離 (detach) 並清空 ULogParser 內部原始主題的時間戳記資料緩衝區，確保後續的所有自訂或內建計算均能正常運作。
  * **🛸 自訂計算設定預載入與移除功能 (customCalcRegistry & QuickPlotPresets)**：
    * **預先載入尤拉角設定檔**：在自訂註冊表初始化時，預設自動匯入四個英文版尤拉角設定檔（Roll、Pitch、Yaw [-180, 180]、Yaw [0, 360]），且元件啟動時直接讀取註冊列表，使用者點開即用，無需手動上傳。
    * **刪除匯入的自訂 JSON 功能**：側邊欄自訂項目列表新增懸停顯示的 `✕` 移除按鈕，點擊可直接呼叫 `customCalcRegistry.remove(id)`，並以 `stopPropagation` 防範事件穿透，提供使用者友好的自訂清單整理介面。

## [Branch: 0819_fix_large_log] (基於 `main` 分支 `204084a` 節點切出)
* **日期**：2026-08-19
* **更新狀態**：已完成開發 / 準備合併 (Bump version to `0.2.2`)
* **更新項目明細**：
  * **⚡️ 記憶體優化與 1GB 超大日誌支援 (ULogParser & ulogWorker)**：
    * **雙階段掃描與記憶體預分配（Two-Pass Parsing）**：重構 ULog 檔案解析機制。第一階段僅掃描日誌結構統計各 Topic 的 Data 訊息量並註冊訂閱；之後直接預先分配精確大小 of TypedArrays（如 `Float64Array`, `Float32Array`, `Int32Array`, `Int8Array`）。第二階段解析時將二進位數據直接寫入預分配陣列，免除標準 JS 陣列（`number[]`）動態擴容與數字裝箱（Boxing）的巨大記憶體開銷，解決 1GB 檔案載入時 V8 引擎 OOM 崩潰問題。
    * **原始 Buffer 即時回收機制**：在 `parse()` 成功後，主動清空 `ULogParser` 內部的原始二進位 Buffer 引用 (`this.buf` 與 `this.view`)，確保 GC 能立刻釋放大至 1GB 的原始檔案記憶體，使記憶體佔用降低 50% 以上。
    * **快取 TypedArray 轉移防護**：修復 Web Worker `postMessage` 轉移 ArrayBuffer 所有權時導致 Worker 內部 TypedArray 遭 `detached`（失效）的問題。在非降採樣傳輸與 PID 數據對齊時，對 TypedArray 進行 `.slice()` 複製，保證 Worker 快取的完整性以供後續計算（FFT/PID/代數運算）正常運作。

## [Branch: fix_3D_accel_error] (基於 `main` 分支 `f5d4567` 節點切出)
* **日期**：2026-07-11
* **更新狀態**：已完成開發 / 準備合併 (Bump version to `v1.3.1_20260711` / `0.2.1`)
* **更新項目明細**：
  * **🛸 WebGL 支援檢測與 3D 視圖異常降級處理 (Attitude3dPanel)**：
    * **主動檢測 WebGL 支援度**：在面板載入時，透過建立臨時 Canvas 檢測瀏覽器及硬體是否支援 WebGL（包含 `window.WebGLRenderingContext` 以及 `webgl` / `experimental-webgl` 渲染上下文），避免直接嘗試實例化 `WebGLRenderer` 造成拋出異常而導致整個頁面黑畫面。
    * **建立 Three.js WebGLRenderer 防禦處理**：使用 `try-catch` 保護 `THREE.WebGLRenderer` 的初始化邏輯，當硬體加速未開啟或顯示晶片驅動問題導致拋錯時，能被安全捕獲。
    * **WebGL 錯誤提示降級介面**：WebGL 載入失敗後，不再維持黑畫面，而是呈現多國語言的警告畫面。說明是由於瀏覽器「未開啟網頁硬體加速」或不支援 WebGL，並指引使用者如何前往瀏覽器設定中開啟「在可用時使用圖形加速」並重新載入網頁，顯著提升了容錯性與使用者體驗。

## [Branch: 0708_fft_optimize] (基於 `main` 分支 `176e450` 節點切出)
* **日期**：2026-07-08
* **更新狀態**：已完成開發 / 準備合併 (Bump version to `v1.3.0_20260708` / `0.2.0`)
* **更新項目明細**：
  * **📈 控制器維納反褶積系統識別與頻譜分析 (PidResponsePanel)**：
    * **Wiener 反褶積系統識別**：在 `mathUtils.ts` 中實作了頻域維納反褶積 (Wiener Deconvolution) 演算法與脈衝響應累計數值積分。可直接從任意隨機手動飛行日誌中，重構並估算出與實際階躍完全等價的無量綱歸一化階躍響應。
    * **雜訊正則化與模式切換**：新增 "Time Window"（傳統時域切片）與 "Wiener ID"（維納解褶積系統 ID）模式雙工切換，以及 SNR 雜訊抑制正則化係數滑桿（1 ~ 500），用於平滑濾除零激發高頻噪聲。
    * **期望與反饋 FFT 能量頻譜圖**：新增第三張 uPlot 堆疊圖表，繪製 Setpoint 與 Feedback 訊號的離線 FFT 能量強度的時域對照頻譜圖，輔助判定高頻震盪與控制頻寬。
  * **⚡ 互相關與時域切片超高效能優化 (Worker & Math)**：
    * **JIT & SIMD 向量化優化**：重構互相關延遲偵測 (`detectLagUs`)。將去中心化預計算移出循環，並直接預算對齊邊界，徹底移除了內部極大循環的邊界 `if` 分支，使 JS 引擎能順利對內層乘加操作進行 SIMD 向量化優化，解算效能大幅提昇 10 倍以上。
    * **智慧降採樣 (Downsampling)**：在 Web Worker 切片時，當資料點數大於 **50,000 點**時會自動進行等間距均勻降採樣，徹底消除大日誌範圍時的線程阻塞與 uPlot 的渲染負擔，在局部 Zoom-in 時則自動回歸 100% 無損解析度，兼顧運算速度與高精準度。
  * **📊 動態頻率自適應感測器 FFT (VibrationPanel)**：
    * **動態頻率優先排序**：重構 `findSensorTopic` 選取邏輯，由寫死主題優先改為讀取日誌內各候選主題的實際解析頻率 `freqHz` 進行由大到小排序。自動挑選更新率最高的數據（優先選取 `sensor_accel`/`sensor_gyro` 的 1000Hz+ 資料，其次選取 `sensor_combined` 的 200~400Hz 資料，最後 fallback 至 100Hz EKF 狀態主題），有效避免訊號混疊（Aliasing）所導致的虛假低頻峰值，保證頻寬分析的完整性。
    * **資料來源 Badge 徽章**：在震動/角速度頻譜圖左上方即時呈現當前計算所採用的底層主題名稱及實際赫茲數，提昇資料可信度與透明度。
  * **🎯 FFT 頻率軸極限約束 (0 ~ 1.1*Nyquist)**：
    * 在震動頻譜與追隨頻譜中，限制橫軸縮放界限於 `[0, 1.1 * (fs / 2)]`，限制超出奈奎斯特頻率的無效縮放。當超出左界或右界時會保持縮放比例並平移對齊，保證舒適流暢的交互體驗。
  * **⚙️ UI 標題與渲染競態漏洞修復**：
    * 修正 `ChartPanel.tsx` 以 `switch` 語句動態映射各工具箱（Vibration、PID 追隨、動力平衡等）的對應中英文標題，修復原先均被誤判為 "2D GPS Map" 的標題顯示 Bug。
    * 修復了 `PidResponsePanel.tsx` 由於 DOM 條件渲染導致初次解算時因 `fftContainerRef.current` 尚未掛載而回傳不顯示的 React 時序競態漏洞，利用 `useEffect` 監聽資料變化自動即時重繪。

## [Branch: 0707_fix_topic_lost] (基於 `main` 分支 `d04f305` 節點切出)
* **日期**：2026-07-07
* **更新狀態**：已完成開發 / 準備合併
* **更新項目明細**：
  * **⚡ ULog 巢狀格式相依性與解析修復 (ULogParser)**：
    * **延遲與遞迴格式解析機制**：將 ULog 格式定義讀取 (`_parseFormat`) 與格式解析 (`_resolveFormat`) 解耦。在定義區讀取時，僅暫存原始欄位字串；定義區讀取完畢後，再對所有格式進行遞迴解析。這解決了當巢狀結構（如 `esc_report`）在外部結構（如 `esc_status`）之後被定義時，外部結構因無法找到內層定義而將其誤判為 `uint8_t[8]` 導致位元組大小、偏移量計算錯誤及後續數據讀取錯位的嚴重問題。
    * **循環依賴保護**：引入 `resolvingFormats` 追蹤集合，在遞迴解析時對正在解析的類型進行門控標記，防止惡意或毀損日誌中出現循環相依導致堆疊溢位。
    * **巢狀欄位展開還原**：修復後，`esc_status.esc[i].esc_rpm` 等巢狀陣列欄位均能正確展開，偏移量與型別解析無誤，馬達與電調 RPM 數據得以順利提取及繪製。

## [Branch: 0705_plot_feature] (基於 `main` 分支 `d04f305` 節點切出)
* **日期**：2026-07-05
* **更新狀態**：已完成開發 / 準備合併
* **更新項目明細**：
  * **✈️ 飛行狀態與模式工具箱 (StatusModePanel)**：
    * **飛行模式與解鎖狀態（獨立圖表）**：將 Flight Mode 與 Arming State 獨立出一個格子畫圖（`Flight Mode & Arming History`），採用階躍折線圖（Stepped Line）方式繪製，支援左右 Y 軸雙軸（左側為 Arm/Disarmed，右側為對應的 PX4 模式字串標籤如 POSCTL, ALTCTL, RTL...），時間軸與上方搖桿、下方 Failsafe 精確對齊。
    * **遙控器操縱桿多模式快捷分頁**：在背景同時平行載入 `manual_control_setpoint`、`rc_channels` 與 `input_rc`（若存在於日誌中），並在操縱桿圖表右上角新增快捷分頁切換器 `[Setpoint]`、`[RC Channels]` 與 `[Raw RC]`，使用者可隨時點擊切換比對。
    * **完整通道與 PWM 數值繪製**：切換至 `Raw RC (PWM us)` 分頁時，自動解析並繪製 `input_rc.values[0..n]` 的所有可用通道，並自動將 Y 軸範圍固定為與遙控信號相符的 `850 ~ 2150 us` 區間，展示完整的開關與微調旋鈕變化。
    * **事件日誌（Mission Event Log）**：優化右側日誌輸出，顯示 Mode Transitions 與 Safety & Failsafe Events 狀態。
  * **🧲 多磁力計同步模長與 EKF GSF 航向比對 (MagneticPanel)**：
    * **磁力計 `sensor_mag` 相容自動識別**：自動在 `vehicle_magnetometer` 與 `sensor_mag` 之間進行多實例檢測（Compass 0, 1, 2...），相容 `magnetometer_ga` 以及舊款 `x`、`y`、`z` 欄位命名，多個指南針對齊後直接疊加在同一個 Vector Norm 磁強圖表中。
    * **原始三軸圖表 (X, Y, Z)**：左側新增第三張圖表 `Raw 3-Axis Magnetic Values`，以 Gauss 為單位繪製 X、Y、Z 三軸原始地磁波形，並且在右上角提供了 Compass 實例的下拉選單 (Dropdown Selector)，供隨時切換不同 Compass 進行觀測。
    * **純磁力計傾角補償航向角 (Pure Mag Headings)**：藉由讀取姿態解算（`vehicle_attitude`）所得到的俯仰 (Pitch) 與橫滾 (Roll) 角度，對所有偵測到的磁力計實例（Compass 0, 1, 2...）進行即時傾角投影計算，得出各自的純地磁航向角，並在 `Multi-Source Heading Comparison` 中同時重疊繪製為獨立曲線（黃色、紫色、青色）。
    * **自訂曲線顯示 (Checkbox Selector)**：在航向比較圖標頭新增核取方塊控制列（EKF Yaw, GSF Yaw, GPS COG, Mag 0/1/2 Yaw），允許使用者自由勾選組合要在圖表中顯示的線條，點選後圖表即時刷新，且該設置與上方原始三軸資料的 Compass 實例選擇完全分離。
    * **全磁力計診斷清單**：右側診斷控制台改為循環列表展示所有偵測到的指南針實例，分別列出其平均模長 (Avg Norm)、磁力振盪幅度 (Fluct) 與 EMI 警告狀態，讓電磁干擾無所凸顯。
  * **📊 工具箱全圖表滑鼠滾輪縮放與橫軸同步 (Zoom & Pan Sync)**：
    * 在 `VibrationPanel` (FFT 圖表)、`PidResponsePanel` (2張圖表)、`MagneticPanel` (3張圖表)、`StatusModePanel` (3張圖表)、`MotorStatusPanel` (Actuator Output/RPM 圖表) 中全面實作了滑鼠滾輪 `'wheel'` 縮放事件。
    * 在 PID、磁力計、飛行狀態等包含複數圖表的模組中，使用了 `uPlot.sync` 共享縮放同步實例。當在同一個模組的任一圖表上使用滾輪縮放、游標懸浮或拖曳平移 (Pan) 時，其餘圖表皆會即時聯動更新，保證橫軸時間軸精確對齊。
  * **⚡ 開啟新繪圖視窗統一以 Blank Chart (空白圖表) 初始化**：
    * 修改了全域狀態管理 [appStore.tsx](file:///home/kenny/Git_KennySpace/HTML_uLog_analyzer/src/store/appStore.tsx)。現在不論是點擊水平/垂直分割視窗（`SPLIT_PANEL`），或是關閉最後一個視窗觸發重設（`REMOVE_PANEL`），新產生的繪圖面板類型均會統一且直接地初始化為 `type: 'chart'`（即空白圖表），使用者無需再手動點擊「建立空白圖表」按鈕，即可直接進行拖曳欄位繪圖。

## [Branch: 0704_optimize] (基於 `main` 分支 `2022367` 節點切出)
* **日期**：2026-07-04
* **更新狀態**：開發中 / 待合併
* **更新項目明細**：
  * **✈️ AHRS 儀表盤升級 (AhrsPanel)**：
    * 新增滾動式航向刻度帶（Compass Tape），包含方位角數位框及 cardinal points (N, E, S, W) 紅字提示。
    * 新增垂直滾動空速/地速刻度帶（Speed Tape），動態合成並插值 `vx` 與 `vy`。
    * 新增垂直滾動高度刻度帶（Altitude Tape），同步呈現本地高度 `-z`。
    * 新增垂直攀升率指示儀（VSI / Vario），動態指引爬升與下沉速度（$\pm 5\text{ m/s}$）。
  * **🗺️ 地圖視野自適應 (MapPanel)**：
    * 新增單次觸發的自動 `fitBounds` 軌跡視野對齊，在 GPS 快取資料載入完成時立即調整為最佳觀測角度，且不干擾後續的使用者手動縮放。
  * **🛸 3D 軌跡觀測器增強 (Attitude3dPanel)**：
    * 支援滑鼠中鍵拖曳進行平移（平移），靈敏度與相機縮放半徑自適應掛鉤。
    * 新增視角脫離後的懸浮式「📍 恢復跟隨」按鈕，點選即可重新鎖定無人機焦點。
  * **⚙️ 開發腳本標準化 (package.json & README.md)**：
    * 新增一鍵開啟 Dev + Preview 的伺服器腳本：`npm run serve:all`。
    * 新增一鍵殺除伺服器占用 Port 的腳本：`npm stop`。
  * **🛠️ 專案路徑規範 (Relative Path Rule)**：
    * 建立 `.agents/AGENTS.md` 並在 `README.md` 的開發和 AI Agent 執行規範中加入「強制使用相對路徑制」的規則，確保離線點開即用。
  * **🌐 全系統雙語切換 (i18n)**：
    * 於首頁 (LandingPage)、頂部狀態列 (TopBar)、播放控制列 (PlayBar)、圖表視窗 (ChartPanel) 及側邊欄 (Sidebar) 新增多語言翻譯字典支持。
    * 在狀態列及首頁右上角加上「語言切換」下拉選單，支援「English」與「繁體中文」，並預設為英文。
  * **🛸 3D 視野限制解除與遮擋修正 (Attitude3dPanel)**：
    * 解除 3D 相機縮放距離邊界（延伸為 1.0m 至 2000m），並解除相機俯仰俯視邊界（允許 0.01 到 $\pi - 0.01$），使用戶能從無人機下方等任意角度進行 3D 航線觀測。
    * 修正 WebGL 渲染快照漏洞，在更新路徑線段頂點時強制呼叫 `computeBoundingSphere` 與 `computeBoundingBox`，解決特定視角或移動平移時線段被 Frustum Culling 判定在視野外而意外消失的 Bug。
  * **🗺️ 2D 地貌地形圖支持 (MapPanel)**：
    * 在地圖面板控制項中，除了原本的「道路圖」與「衛星圖」外，新增「地形圖 (Google Terrain `lyrs=p`)」選項，提供立體陰影山體地貌、等高線物理地圖的疊加觀測。
  * **🎛️ 可自訂寬度側邊欄 (Sidebar Resize)**：
    * 於首頁核心版面 (`App.tsx` & `App.module.css`) 加入具備懸浮高亮提示（Cyan 霓虹發光）的縱向拖曳手柄。
    * 使用者可透過滑鼠直接左右拖曳側邊數據區，支援在 `200px` 與 `600px` 之間無縫調節寬度，解決長數據欄位名稱與參數標籤被截斷、看不到全貌的問題。
  * **📋 參數瀏覽器增強 (Metadata Explorer)**：
    * 在側邊欄基礎資訊分頁中，新增「全域參數搜尋 (Filter)」與「名稱排序 (Sorting: A-Z / Z-A)」的控制面板，支援實時針對參數名稱及設定數值進行動態過濾。
    * 新增「展開全部 (Show All)」與「收折部分」的摺疊切換，克服原本僅寫死顯示前 30 個參數的局限，讓使用者輕鬆查閱與篩選完整參數檔。
  * **🛰️ 3D 衛星空照地面投影與實時地貌垂線 (Attitude3dPanel)**：
    * 依據 ULog 日誌中的 GPS 起飛點自動計算與轉換 Web Mercator 坐標，動態計算飛行半徑，在 3D 面板非同步載入合適 Zoom 等級的 $3 \times 3$ Google 衛星照片做為地面背景貼圖。
    * 提供「🛰️ 衛星背景」快捷開關，使用者可視需求一鍵切換衛星底圖呈現或保留簡約三維格線。
    * 新增地面投影軌跡線與無人機對地垂線（Plumb Line），支援實時解析並插值 `dist_bottom` 欄位（地面測距儀數據），使三維垂線與地面軌跡線能隨著下方山體地貌起伏動態升降，如無地貌感測器則自動投影於平坦起飛面 ($Y = 0$)，極大增強了無人機相對地形高度的立體可視化表現。
  * **🔺 2D 地圖載具三角形圖標規範化 (MapPanel)**：
    * 將 2D 地圖中的無人機圖標更新為符合航天視覺規範的「黑色邊框、紅色填充」等腰三角形標記。
    * 修改 CSS 與 SVG 配置，修正雷達波紋與箭頭類名綁定，確保無人機圖標在任何地圖縮放級別 (Zoom In/Out) 下均維持恆定的物理像素尺寸，不隨地圖縮放而變形或縮小。
  * **🏷️ 3D 體座標系 FRD 指示儀 (Attitude3dPanel)**：
    * 於 3D 載具中心點動態綁定航空航天標準的 FRD（Forward-Right-Down）體座標軸。
    * 紅色代表 Forward (前軸，WebGL -Z 軸)；綠色代表 Right (右軸，WebGL +X 軸)；藍色代表 Down (下軸，WebGL -Y 軸)。
    * 新增 2D Canvas 繪製的遮罩穿透三維文字精靈 (Text Sprite F, R, D)，並置於三維箭頭頂端，即使相機移動旋轉也始終正面朝向屏幕，指示清晰直觀。
  * **🛸 3D 多重載具外型庫與動畫演繹 (Attitude3dPanel)**：
    * 新增 3D 載具模型選單，支援使用者自由切換以下六種高解析度 Primitive 機體外型：
      1. `X-type multirotor`：機身中心精簡比例（16cm x 6cm x 16cm），並使用兩個長方體 (BoxGeometry) 呈 90 度垂直交叉拼湊出機臂骨架。包含四個螺旋槳、紅色機頭標記，且螺旋槳旋轉速度會實時根據 `actuator_outputs` 或 `actuator_motors` 的馬達轉速平均值進行動力學插值模擬，真實呈現起飛大油門高速旋轉、懸停及落地慢速旋轉的物理效果。
      2. `Fixwing`：定翼飛機模型，包含主機翼、紅色翼尖、水平與垂直安定面，以及機頭高速旋轉的槳葉。
      3. `car`：陸地無人車，包含橙色底板、深色駕駛艙、防撞欄與四個在行進時滾動的黑色橡膠車輪。
      4. `turtle`：可愛海龜模型，包含墨綠色球形龜殼、頭部與四個在播放時擺動划水的鰭肢。
      5. `eagle`：雄鷹模型，包含白頭、黃喙與雙側大型羽翼，播放時會依據時脈拍打翅膀。
      6. `kabibala`：呆萌水豚模型，包含桶形軀幹、大頭、圓耳朵及瞇瞇眼，前行時四條小短腿會快速交替奔跑。
    * 藉由 `modelTypeRef` 與播放狀態的 `isPlayingRef`、`speedMultiplierRef` 繞過 React 閉包快照，修正播放時螺旋槳不旋轉與動態零件動畫靜止的 stale closure 漏洞，確保 60 FPS 渲染循環中動態零件（槳旋轉、輪捲動、雙翼拍打、四肢擺動）的動畫流暢度。
    * 新增 `sceneReady` 狀態門控機制，將其與模型構建 `useEffect` 進行同步綁定，修正 3D 檢視面板初始化首次載入時無人機模型偶發消失或未成功加載的渲染漏洞。
  * **📄 專案開源授權聲明 (LICENSE)**：
    * 於專案根目錄新增 MIT 授權條款宣告檔案 [LICENSE](./LICENSE)，與 `README.md` 開源條款聲明呼應。
  * **🎨 拖曳上傳區塊樣式修復 (LandingPage)**：
    * 修正首頁拖曳區的 camelCase 類名大小寫拼寫錯誤（`dropzone` 改為 `dropZone`，`dropzoneActive` 改為 `dragOver`），成功恢復虛線方框、背景微發光與拖曳時放大回饋之精美玻璃態外觀，指引用戶進行拖曳上傳。
  * **🏷️ 全域 GitHub 連結與版本更新日誌整合 (LandingPage & TopBar & Vite)**：
    * 於首頁上傳區底部 (LandingPage) 與日誌分析頁頂部狀態列 (TopBar) 同步新增 GitHub 項目鏈結與帶有 Build Date 的版本號 (`v1.1.2_20260704`)。
    * 版本號設定為可點選連結，並能根據目前的介面語言自動開啟對應的更新日誌檔：英文界面連至 `UPDATE_LOG_EN.md`，中文界面連至 `UPDATE_LOG.md`。
    * 修改 `vite.config.ts`, 新增 Vite 打包關閉後的 `copy-update-logs` 自訂 hook，在打包時自動將更新日誌複製至 `dist/`，保證離線狀態下雙擊 `dist/index.html` 時，點選版本號仍能成功以相對路徑開啟對應日誌。
