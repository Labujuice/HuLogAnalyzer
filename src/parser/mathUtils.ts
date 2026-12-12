/**
 * 進階數學與訊號處理工具模組
 */
import { largestPowerOfTwo, complexFFT, complexIFFT, applyHanningWindow, detrend, fftComplex, ifftComplex } from './fft';


/**
 * 計算三維向量模長 (Vector Norm)：sqrt(x^2 + y^2 + z^2)
 */
export function computeNorm(
  x: Float32Array | Float64Array,
  y: Float32Array | Float64Array,
  z: Float32Array | Float64Array
): Float32Array {
  const n = x.length;
  const result = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const valX = x[i] || 0;
    const valY = y[i] || 0;
    const valZ = z[i] || 0;
    result[i] = Math.sqrt(valX * valX + valY * valY + valZ * valZ);
  }
  return result;
}

/**
 * 線性插值對齊 (Time Series Interpolation)：
 * 將源序列的值 (sourceVal) 基於其時間戳 (sourceTime)，插值對齊到參考時間軸 (targetTime)
 */
export function interpolateSeries(
  sourceTime: Float64Array,
  sourceVal: Float32Array | Float64Array,
  targetTime: Float64Array
): Float32Array {
  const targetN = targetTime.length;
  const result = new Float32Array(targetN);
  if (sourceTime.length === 0 || sourceVal.length === 0) {
    return result;
  }

  const sourceN = sourceTime.length;
  let sourceIdx = 0;

  for (let i = 0; i < targetN; i++) {
    const t = targetTime[i];

    // 邊界條件
    if (t <= sourceTime[0]) {
      result[i] = sourceVal[0];
      continue;
    }
    if (t >= sourceTime[sourceN - 1]) {
      result[i] = sourceVal[sourceN - 1];
      continue;
    }

    // 沿著時間推進尋找插值點 (利用遞增特性優化，O(N) 雙指標對齊)
    while (sourceIdx < sourceN - 1 && sourceTime[sourceIdx + 1] < t) {
      sourceIdx++;
    }

    const t0 = sourceTime[sourceIdx];
    const t1 = sourceTime[sourceIdx + 1];
    const v0 = sourceVal[sourceIdx];
    const v1 = sourceVal[sourceIdx + 1];

    if (t1 === t0) {
      result[i] = v0;
    } else {
      const ratio = (t - t0) / (t1 - t0);
      result[i] = v0 + ratio * (v1 - v0);
    }
  }

  return result;
}

/**
 * 計算均方根誤差 (RMSE)：評估兩組對齊數據的絕對偏離值
 */
export function computeRMSE(
  actual: Float32Array,
  target: Float32Array
): number {
  const n = Math.min(actual.length, target.length);
  if (n === 0) return 0;

  let sumSqErr = 0;
  for (let i = 0; i < n; i++) {
    const err = actual[i] - target[i];
    sumSqErr += err * err;
  }
  return Math.sqrt(sumSqErr / n);
}

/**
 * 計算皮爾森相關係數 (Pearson Correlation Coefficient)：評估運動波形響應的相似度
 */
export function computeCorrelation(
  x: Float32Array,
  y: Float32Array
): number {
  const n = Math.min(x.length, y.length);
  if (n < 2) return 0;

  let sumX = 0, sumY = 0;
  for (let i = 0; i < n; i++) {
    sumX += x[i];
    sumY += y[i];
  }
  const meanX = sumX / n;
  const meanY = sumY / n;

  let num = 0;
  let denX = 0, denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = x[i] - meanX;
    const dy = y[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }

  if (denX === 0 || denY === 0) return 0;
  return num / Math.sqrt(denX * denY);
}

/**
 * 互相關延遲估算 (Lag Detection)：
 * 通過互相關 (Cross-correlation) 計算使 actual 與 target 最匹配的微秒延遲量
 * @returns 延遲微秒數 (正數代表 actual 滯後於 target)
 */
export function detectLagUs(
  actual: Float32Array,
  target: Float32Array,
  timestamps: Float64Array
): number {
  const n = Math.min(actual.length, target.length, timestamps.length);
  if (n < 10) return 0;

  // 計算平均採樣間隔 (微秒)
  const dtUs = (timestamps[n - 1] - timestamps[0]) / (n - 1);
  if (dtUs <= 0) return 0;

  // 設定最大搜索偏置為正負 100 個資料點 (e.g., 200Hz 下約正負 500ms)
  const maxShift = Math.min(100, Math.floor(n / 3));
  let bestShift = 0;
  let maxCov = -Infinity;

  // 計算平均值
  let meanAct = 0, meanTgt = 0;
  for (let i = 0; i < n; i++) {
    meanAct += actual[i];
    meanTgt += target[i];
  }
  meanAct /= n;
  meanTgt /= n;

  // 預先去中心化以提昇內層循環運算效能
  const actZeroMean = new Float32Array(n);
  const tgtZeroMean = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    actZeroMean[i] = actual[i] - meanAct;
    tgtZeroMean[i] = target[i] - meanTgt;
  }

  // 搜尋互相關最大值 (優化循環邊界以利 JIT 優化與向量化)
  for (let shift = -maxShift; shift <= maxShift; shift++) {
    let cov = 0;
    const start = Math.max(0, -shift);
    const end = Math.min(n, n - shift);
    
    for (let i = start; i < end; i++) {
      cov += actZeroMean[i] * tgtZeroMean[i + shift];
    }
    
    const count = end - start;
    if (count > 0) {
      cov /= count;
      if (cov > maxCov) {
        maxCov = cov;
        bestShift = shift;
      }
    }
  }

  // bestShift > 0 代表 actual[i] 對應 target[i + shift] (未來的值)，表示 actual 訊號發生滯後
  return bestShift * dtUs;
}

/**
 * 使用維納反褶積 (Wiener Deconvolution) 進行系統識別，估計脈衝響應
 * @param input 期望值 (Setpoint) 陣列
 * @param output 實際值 (Actual Feedback) 陣列
 * @param timestamps 時間戳 (微秒)
 * @param snr 信噪比正則化參數 (例如 100)
 */
export function estimateImpulseResponse(
  input: Float32Array,
  output: Float32Array,
  timestamps: Float64Array,
  snr: number
): Float32Array {
  const rawN = input.length;
  const n = largestPowerOfTwo(rawN);
  if (n < 4) return new Float32Array(0);

  // 1. 計算差分微分（變化率）以去除直流偏置並保留高頻暫態
  let u_d = new Float32Array(n);
  let y_d = new Float32Array(n);

  for (let i = 1; i < n; i++) {
    const dt = (timestamps[i] - timestamps[i - 1]) / 1e6;
    if (dt > 0 && dt < 1.0) {
      u_d[i] = (input[i] - input[i - 1]) / dt;
      y_d[i] = (output[i] - output[i - 1]) / dt;
    }
  }

  // 2. 套用漢寧窗 (Hanning Window) 降低頻域邊界洩漏
  const u_windowed = applyHanningWindow(u_d);
  const y_windowed = applyHanningWindow(y_d);

  // 3. 準備實部與虛部進行 FFT
  const uReal = new Float32Array(u_windowed);
  const uImag = new Float32Array(n);
  const yReal = new Float32Array(y_windowed);
  const yImag = new Float32Array(n);

  complexFFT(uReal, uImag);
  complexFFT(yReal, yImag);

  // 4. 維納濾波反褶積 H(f) = (Y * U*) / (|U|^2 + 1/SNR)
  const hReal = new Float32Array(n);
  const hImag = new Float32Array(n);
  const nsr = 1.0 / snr;

  for (let k = 0; k < n; k++) {
    const ur = uReal[k];
    const ui = uImag[k];
    const yr = yReal[k];
    const yi = yImag[k];

    const uPower = ur * ur + ui * ui;
    const den = uPower + nsr;

    hReal[k] = (yr * ur + yi * ui) / den;
    hImag[k] = (yi * ur - yr * ui) / den;
  }

  // 5. 逆快速傅立葉變換 (IFFT) 轉回時域，得到脈衝響應
  complexIFFT(hReal, hImag);

  return hReal; // 脈衝響應 h(t)
}

/**
 * 對脈衝響應進行數值積分，以獲得階躍響應
 * @param impulseResponse 脈衝響應陣列
 */
export function integrateImpulseResponse(
  impulseResponse: Float32Array
): Float32Array {
  const n = impulseResponse.length;
  const stepResponse = new Float32Array(n);
  
  let sum = 0;
  for (let i = 0; i < n; i++) {
    // 數值積分: 累加離散脈衝響應得到離散階躍響應。
    // 由於輸入已作歸一化差分，這裡直接累加即為無量綱的歸一化階躍響應。
    sum += impulseResponse[i];
    stepResponse[i] = sum;
  }

  return stepResponse;
}

// ===========================================================================
// 視窗化 Wiener 階躍響應（移植自 PX4/flight-review-rs）
// ===========================================================================
//
// 來源：flight-review-rs
// `crates/converter/src/signal_processing/pid_step_response.rs`
// 搭配 `crates/converter/src/signal_processing/dsp.rs`
// （median_sample_rate、resample_covered_window、hanning_window）。
//
// 與本檔舊版 estimateImpulseResponse 的差異：
//   舊版：整段訊號一次 FFT（截斷到最大 2 的冪次方），先對輸入/輸出微分去直流，
//         正則化是 1/SNR，沒有分窗口、平均、直方圖與任何篩選。
//   新版：1.0 秒窗口、每 0.5 秒跳一次，每個窗口去均值、加 Hann 窗、做 FFT，
//         以 H(f) = Y·conj(X) / (|X|^2 + noise_floor) 做 Wiener 反褶積，
//         noise_floor = max|X|^2 × 1e-3（SNR=100 時的預設值），
//         再 IFFT 回脈衝響應、累加積分得 0.5 秒階躍響應，
//         只保留通過激勵 / 非因果 / 收斂篩選的窗口，取平均並做 100×100 直方圖。
//   另外修正一個舊版 bug：worker 之前是用 lag 補償「前」的 setpoint 算 Wiener，
//   新版一律用 lag 補償後的 setpoint（見 ulogWorker.ts ALIGN_PID_DATA）。
//
// SNR 滑桿對應：noiseFloorFactor = 1e-3 × (100 / snr)，
//   snr=100 時等於 Rust 的固定值，snr 越大正則化越弱、snr 越小越強，
//   與舊版「SNR 越大越乾淨」的方向一致。

export interface WienerStepResponse {
  /** 階躍響應時間軸（秒），0 ~ 0.5 */
  timeS: Float64Array;
  /** 合格窗口的平均階躍響應（無量綱增益，未做端點正規化） */
  meanResponse: Float64Array;
  /** 通過篩選的窗口數 */
  windowCount: number;
  /** 實際使用的取樣率（Hz，取 setpoint 與實測兩者較小者） */
  sampleRateHz: number;
  /** 直方圖時間軸中心點（100 格，0 ~ 0.5 秒） */
  histogramTimeBins: Float64Array;
  /** 直方圖振幅軸中心點（100 格，-0.5 ~ 2.0） */
  histogramAmplitudeBins: Float64Array;
  /** 直方圖計數，row-major：counts[timeIdx * 100 + ampIdx] */
  histogramCounts: Uint32Array;
}

export type WienerStepResponseOutcome =
  | { ok: true; response: WienerStepResponse }
  | { ok: false; reason: string };

export interface WienerStepResponseInput {
  /** 微秒時間戳，必須嚴格遞增 */
  timestampsUs: Float64Array;
  values: Float32Array | Float64Array;
}

const WIENER_WINDOW_DURATION_S = 1.0;
const WIENER_STEP_DURATION_S = 0.5;
const WIENER_RESPONSE_DURATION_S = 0.5;
const WIENER_MIN_SAMPLE_RATE_HZ = 50.0;
const WIENER_MIN_WINDOWS = 3;
const WIENER_NOISE_FLOOR_FACTOR = 1e-3;
const WIENER_MIN_EXCITED_BIN_FRACTION = 0.25;
const WIENER_EXCITED_POWER_FRACTION = 0.01;
const WIENER_MAX_NONCAUSAL_ENERGY_FRACTION = 0.2;
const WIENER_HIST_TIME_BINS = 100;
const WIENER_HIST_AMP_BINS = 100;
const WIENER_HIST_AMP_MIN = -0.5;
const WIENER_HIST_AMP_MAX = 2.0;

/**
 * 容忍滑桿選項（2026-12-12 新增）。全部省略時 = flight-review-rs 預設行為，
 * 與移植版逐位元一致；放寬是使用者在 UI 明確選擇的，面板會標示非預設設定。
 */
export interface WienerToleranceOptions {
  snr?: number;
  /**
   * 激勵容忍 0~100，預設 0（嚴格）。t = 值/100 時篩選門檻為：
   * - 最少激勵 bin 比例：0.25 - 0.23t（100 時為 0.02，保留最低限度寬頻要求）
   * - 激勵功率門檻：0.01 × 0.05^t（100 時為 0.0005，寬鬆 20 倍；DC 檢查同此門檻）
   * - 須有激勵的 1/4 頻帶數：ceil(4 - 3t)（0→4 帶、50→3 帶、100→1 帶）
   * - 非因果能量上限：0.2 + 0.2t（100 時為 0.4）
   * - 收斂尾段波動上限：(0.2 + 0.2t) × peak（100 時為 0.4 × peak）
   * 下限刻意不歸零：完全無激勵的平片段窗口反褶積會爆掉，拉到最寬鬆
   * 也不該把那種窗口平均進來（實測稀疏 log Exc 全開曾讓 settling 衝到 5+）。
   */
  excitationTolerance?: number;
  /**
   * 分析窗口長度（秒），預設 1.0；步進為窗口一半，階躍響應仍取前 0.5 秒。
   * 0（或負值 / Infinity）= 整段模式：整個選取時段當單一窗口（見下方說明）。
   */
  windowDurationS?: number;
  /** 取樣率下限（Hz），預設 50，UI 可下調至 5（姿態/位置等低取樣率迴路通用性）。兩序列中位數取樣率皆須達此值；低取樣率時建議同時加大窗口，否則單窗樣本太少、響應解析度粗。 */
  minSampleRateHz?: number;
}

interface WienerScreening {
  minExcitedBinFraction: number;
  excitedPowerFraction: number;
  requiredQuarterBands: number;
  maxNoncausalEnergyFraction: number;
  maxTailRangeFraction: number;
  /** 整段模式：跳過激勵/非因果/收斂篩選（舊整段式 fallback 行為） */
  bypassScreening: boolean;
}

function screeningFromTolerance(excitationTolerance: number | undefined): WienerScreening {
  const raw = excitationTolerance ?? 0;
  const clamped = Number.isFinite(raw) ? Math.min(100, Math.max(0, raw)) : 0;
  const t = clamped / 100;
  return {
    minExcitedBinFraction: WIENER_MIN_EXCITED_BIN_FRACTION - 0.23 * t,
    excitedPowerFraction: WIENER_EXCITED_POWER_FRACTION * Math.pow(0.05, t),
    requiredQuarterBands: Math.ceil(4 - 3 * t),
    maxNoncausalEnergyFraction: WIENER_MAX_NONCAUSAL_ENERGY_FRACTION + 0.2 * t,
    maxTailRangeFraction: 0.2 + 0.2 * t,
    bypassScreening: false,
  };
}

/** 將 UI 的 SNR 滑桿（10~500，預設 100）換算為 Rust 的 noise floor 係數。 */
export function wienerNoiseFloorFactorFromSnr(snr: number): number {
  const clamped = Number.isFinite(snr) ? Math.min(500, Math.max(10, snr)) : 100;
  return WIENER_NOISE_FLOOR_FACTOR * (100 / clamped);
}

/** Rust dsp::median_sample_rate：中位數 dt 的倒數；時間戳不合法時回傳 0。 */
function medianSampleRate(timestampsS: Float64Array): number {
  const n = timestampsS.length;
  if (n < 2) return 0;
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(timestampsS[i])) return 0;
  }
  const dts: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const dt = timestampsS[i + 1] - timestampsS[i];
    if (dt <= 0) return 0;
    dts.push(dt);
  }
  if (dts.length === 0) return 0;
  dts.sort((a, b) => a - b);
  const medianDt = dts[Math.floor(dts.length / 2)];
  return medianDt > 0 ? 1 / medianDt : 0;
}

/** 在已排序的 (t, v) 序列中，找出第一個 t > value 的索引（Rust partition_point）。 */
function partitionPointGreater(timestampsS: Float64Array, value: number): number {
  let lo = 0;
  let hi = timestampsS.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (timestampsS[mid] <= value) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Rust dsp::resample_uniform：線性插值到均勻網格。 */
function resampleUniform(
  timestampsS: Float64Array,
  values: Float64Array,
  sampleRate: number,
  tStart: number,
  tEnd: number
): Float64Array {
  if (timestampsS.length === 0 || !Number.isFinite(sampleRate) || sampleRate <= 0) {
    return new Float64Array(0);
  }
  const dt = 1 / sampleRate;
  const n = Math.floor((tEnd - tStart) / dt) + 1;
  const result = new Float64Array(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const t = tStart + i * dt;
    while (j + 1 < timestampsS.length && timestampsS[j + 1] <= t) j++;
    if (j + 1 >= timestampsS.length) {
      result[i] = values[values.length - 1];
    } else if (t <= timestampsS[j]) {
      result[i] = values[j];
    } else {
      const t0 = timestampsS[j];
      const t1 = timestampsS[j + 1];
      const frac = (t - t0) / (t1 - t0);
      result[i] = values[j] + frac * (values[j + 1] - values[j]);
    }
  }
  return result;
}

/**
 * Rust dsp::resample_covered_window：只接受完全覆蓋、無缺值、
 * 無過大間隙（> 2.5 / sourceRate）且局部密度 ≥ 80% 的窗口。
 */
function resampleCoveredWindow(
  timestampsS: Float64Array,
  values: Float64Array,
  sourceRate: number,
  targetRate: number,
  tStart: number,
  samples: number
): Float64Array | null {
  if (
    samples < 2 ||
    !Number.isFinite(sourceRate) || sourceRate <= 0 ||
    !Number.isFinite(targetRate) || targetRate <= 0 ||
    !Number.isFinite(tStart)
  ) {
    return null;
  }
  const tEnd = tStart + (samples - 1) / targetRate;
  // Rust: start = partition_point(t <= t_start) - 1，
  // end = partition_point(t < t_end)，covered = data[start..=end]（含 end）。
  const startIdx = partitionPointGreater(timestampsS, tStart) - 1;
  if (startIdx < 0) return null;
  let lo = 0;
  let hi = timestampsS.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (timestampsS[mid] < tEnd) lo = mid + 1;
    else hi = mid;
  }
  const endIdx = lo; // 第一個 t >= tEnd 的索引，即 Rust 的 end
  if (endIdx >= timestampsS.length) return null;
  const coveredStart = startIdx;
  const coveredEnd = endIdx; // inclusive
  for (let i = coveredStart; i <= coveredEnd; i++) {
    if (!Number.isFinite(timestampsS[i]) || !Number.isFinite(values[i])) return null;
  }
  for (let i = coveredStart; i < coveredEnd; i++) {
    const gap = timestampsS[i + 1] - timestampsS[i];
    if (gap <= 0 || gap > 2.5 / sourceRate) return null;
  }
  if (coveredEnd - coveredStart < (tEnd - tStart) * sourceRate * 0.8) return null;
  const resampled = resampleUniform(
    timestampsS.subarray(coveredStart, coveredEnd + 1),
    values.subarray(coveredStart, coveredEnd + 1),
    targetRate,
    tStart,
    tEnd + 0.5 / targetRate
  );
  if (resampled.length < samples) return null;
  return resampled.subarray(0, samples);
}

/** Rust dsp::hanning_window：w_i = 0.5 * (1 - cos(2πi / n))，注意分母是 n 不是 n-1。 */
function hanningWindowRust(n: number): Float64Array {
  const w = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    w[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / n));
  }
  return w;
}

/** 單一窗口的 Wiener 反褶積 + 積分階躍響應（Rust wiener_step_response）。不通過篩選時回傳 null。 */
function wienerWindowStep(
  input: Float64Array,
  output: Float64Array,
  hann: Float64Array,
  noiseFloorFactor: number,
  responseLen: number,
  screening: WienerScreening
): Float64Array | null {
  const fftLen = input.length;
  if (
    fftLen < 4 ||
    output.length !== fftLen ||
    hann.length !== fftLen ||
    responseLen === 0
  ) {
    return null;
  }
  for (let i = 0; i < fftLen; i++) {
    if (!Number.isFinite(input[i]) || !Number.isFinite(output[i]) || !Number.isFinite(hann[i])) {
      return null;
    }
  }
  let inputMean = 0;
  let outputMean = 0;
  for (let i = 0; i < fftLen; i++) {
    inputMean += input[i];
    outputMean += output[i];
  }
  inputMean /= fftLen;
  outputMean /= fftLen;

  const xReal = new Float64Array(fftLen);
  const xImag = new Float64Array(fftLen);
  const yReal = new Float64Array(fftLen);
  const yImag = new Float64Array(fftLen);
  for (let i = 0; i < fftLen; i++) {
    xReal[i] = (input[i] - inputMean) * hann[i];
    yReal[i] = (output[i] - outputMean) * hann[i];
  }
  const x = fftComplex(xReal, xImag);
  const y = fftComplex(yReal, yImag);

  let maxPower = 0;
  for (let k = 0; k < fftLen; k++) {
    const p = x.real[k] * x.real[k] + x.imag[k] * x.imag[k];
    if (p > maxPower) maxPower = p;
  }
  if (maxPower < 1e-30) return null;
  const noiseFloor = maxPower * noiseFloorFactor;

  // 激勵篩選（預設值 = flight-review-rs：DC 要有激勵、至少 25% 正頻率 bin
  // 有激勵、每個 1/4 頻帶都要有激勵；激勵容忍滑桿放寬這些門檻，見
  // WienerToleranceOptions）。整段模式 bypassScreening 時整段跳過。
  if (!screening.bypassScreening) {
    const positivePower: number[] = [];
    for (let k = 1; k <= fftLen / 2; k++) {
      positivePower.push(x.real[k] * x.real[k] + x.imag[k] * x.imag[k]);
    }
    const excited = (p: number) => p >= maxPower * screening.excitedPowerFraction;
    const dcPower = x.real[0] * x.real[0] + x.imag[0] * x.imag[0];
    if (dcPower < maxPower * screening.excitedPowerFraction) return null;
    if (
      positivePower.filter(excited).length <
      positivePower.length * screening.minExcitedBinFraction
    ) {
      return null;
    }
    if (screening.requiredQuarterBands > 0) {
      const chunkSize = Math.ceil(positivePower.length / 4);
      let excitedBands = 0;
      for (let s = 0; s < positivePower.length; s += chunkSize) {
        if (positivePower.slice(s, s + chunkSize).some(excited)) excitedBands += 1;
      }
      if (excitedBands < screening.requiredQuarterBands) return null;
    }
  }

  const hReal = new Float64Array(fftLen);
  const hImag = new Float64Array(fftLen);
  for (let k = 0; k < fftLen; k++) {
    const denom = x.real[k] * x.real[k] + x.imag[k] * x.imag[k] + noiseFloor;
    hReal[k] = (y.real[k] * x.real[k] + y.imag[k] * x.imag[k]) / denom;
    hImag[k] = (y.imag[k] * x.real[k] - y.real[k] * x.imag[k]) / denom;
  }
  const h = ifftComplex(hReal, hImag);

  // 非因果能量檢查：Rust 是對未縮放的 IFFT 算能量，比例與縮放無關，
  // 這裡直接用已縮放（1/N）的 h 算比例，等價；<1e-30 的絕對門檻則換算回未縮放。
  let totalEnergy = 0;
  let noncausalEnergy = 0;
  for (let k = 0; k < fftLen; k++) {
    const e = h.real[k] * h.real[k] + h.imag[k] * h.imag[k];
    totalEnergy += e;
    if (k >= fftLen / 2) noncausalEnergy += e;
  }
  const totalEnergyUnscaled = totalEnergy * fftLen * fftLen;
  if (
    !Number.isFinite(totalEnergy) ||
    totalEnergyUnscaled < 1e-30 ||
    (!screening.bypassScreening &&
      noncausalEnergy > totalEnergy * screening.maxNoncausalEnergyFraction)
  ) {
    return null;
  }

  const respLen = Math.min(responseLen, fftLen);
  const step = new Float64Array(respLen);
  let cumsum = 0;
  for (let i = 0; i < respLen; i++) {
    const impulseVal = h.real[i];
    if (!Number.isFinite(impulseVal)) return null;
    cumsum += impulseVal;
    step[i] = cumsum;
  }

  let peak = 0;
  for (let i = 0; i < respLen; i++) {
    const a = Math.abs(step[i]);
    if (a > peak) peak = a;
  }
  const tailStart = Math.floor((respLen * 4) / 5);
  let tailMin = Infinity;
  let tailMax = -Infinity;
  for (let i = tailStart; i < respLen; i++) {
    if (step[i] < tailMin) tailMin = step[i];
    if (step[i] > tailMax) tailMax = step[i];
  }
  if (!Number.isFinite(peak) || peak < 1e-10 || (!screening.bypassScreening && tailMax - tailMin > screening.maxTailRangeFraction * peak)) {
    return null;
  }
  return step;
}

function buildHistogram(
  allResponses: Float64Array[],
  respLen: number,
  timeS: Float64Array
): {
  timeBins: Float64Array;
  amplitudeBins: Float64Array;
  counts: Uint32Array;
} {
  const timeBinWidth = WIENER_RESPONSE_DURATION_S / WIENER_HIST_TIME_BINS;
  const ampBinWidth =
    (WIENER_HIST_AMP_MAX - WIENER_HIST_AMP_MIN) / WIENER_HIST_AMP_BINS;
  const timeBins = new Float64Array(WIENER_HIST_TIME_BINS);
  const amplitudeBins = new Float64Array(WIENER_HIST_AMP_BINS);
  for (let i = 0; i < WIENER_HIST_TIME_BINS; i++) {
    timeBins[i] = (i + 0.5) * timeBinWidth;
  }
  for (let i = 0; i < WIENER_HIST_AMP_BINS; i++) {
    amplitudeBins[i] = WIENER_HIST_AMP_MIN + (i + 0.5) * ampBinWidth;
  }
  const counts = new Uint32Array(WIENER_HIST_TIME_BINS * WIENER_HIST_AMP_BINS);
  for (const resp of allResponses) {
    for (let i = 0; i < respLen && i < timeS.length; i++) {
      const ti = Math.floor(timeS[i] / timeBinWidth);
      const ai = Math.floor((resp[i] - WIENER_HIST_AMP_MIN) / ampBinWidth);
      if (
        ti >= 0 && ti < WIENER_HIST_TIME_BINS &&
        ai >= 0 && ai < WIENER_HIST_AMP_BINS
      ) {
        counts[ti * WIENER_HIST_AMP_BINS + ai] += 1;
      }
    }
  }
  return { timeBins, amplitudeBins, counts };
}

/**
 * 視窗化 Wiener 階躍響應分析（移植自 flight-review-rs analyze_axis）。
 * 輸入為原始 (時間戳微秒, 值) 序列，內部自行重採樣到共同網格。
 * 成功時回傳平均階躍響應與直方圖；失敗時回傳 ok:false 與原因（非例外），
 * 呼叫端應把原因顯示給使用者，而不是靜默顯示空圖。
 */
export function analyzeWindowedWienerStepResponse(
  setpoint: WienerStepResponseInput,
  actual: WienerStepResponseInput,
  options?: WienerToleranceOptions
): WienerStepResponseOutcome {
  const noiseFloorFactor = wienerNoiseFloorFactorFromSnr(options?.snr ?? 100);
  const screening = screeningFromTolerance(options?.excitationTolerance);
  const minSampleRateHz = (() => {
    const raw = options?.minSampleRateHz ?? WIENER_MIN_SAMPLE_RATE_HZ;
    return Number.isFinite(raw) ? Math.min(200, Math.max(5, raw)) : WIENER_MIN_SAMPLE_RATE_HZ;
  })();
  // windowDurationS 省略 = 1.0 秒（預設）；0 / 負值 / Infinity = 整段模式。
  const wholeSegment =
    options?.windowDurationS !== undefined &&
    (!Number.isFinite(options.windowDurationS) || options.windowDurationS <= 0);
  const requestedWindowS = wholeSegment
    ? Infinity
    : Math.min(3600, Math.max(0.2, options?.windowDurationS ?? WIENER_WINDOW_DURATION_S));
  const toSeconds = (input: WienerStepResponseInput): { t: Float64Array; v: Float64Array } => {
    const t = new Float64Array(input.timestampsUs.length);
    for (let i = 0; i < t.length; i++) t[i] = input.timestampsUs[i] / 1e6;
    return { t, v: new Float64Array(input.values) };
  };
  const sp = toSeconds(setpoint);
  const gy = toSeconds(actual);

  if (sp.t.length < 2 || gy.t.length < 2) {
    return {
      ok: false,
      reason: `not enough data: ${sp.t.length} rate-setpoint samples and ${gy.t.length} measured-rate samples; need at least 2 of each`,
    };
  }
  const setpointRate = medianSampleRate(sp.t);
  const gyroRate = medianSampleRate(gy.t);
  const sampleRate = Math.min(setpointRate, gyroRate);
  if (!Number.isFinite(sampleRate) || sampleRate < minSampleRateHz * (1 - 1e-9)) {
    return {
      ok: false,
      reason: `insufficient sampling or invalid timestamps: setpoint ${setpointRate.toFixed(2)} Hz, measured rate ${gyroRate.toFixed(2)} Hz; both need at least ${minSampleRateHz.toFixed(0)} Hz (lower the min sample-rate slider to relax)`,
    };
  }

  const tStart = Math.max(sp.t[0], gy.t[0]);
  const tEnd = Math.min(sp.t[sp.t.length - 1], gy.t[gy.t.length - 1]);
  const overlapS = tEnd - tStart;
  // 整段模式：窗口 = 整個重疊時段、單一窗口、不做篩選，回到舊整段式
  // 「不管資料好不好都給一條曲線」的 fallback（差別：去均值 + Hann 窗 +
  // noise floor 正則化，而非舊版微分去直流 + 1/SNR；且不截斷到 2 的冪次）。
  // 窗口大於重疊時段時同樣退化為單一整段窗口，但篩選維持使用者設定。
  const effectiveWindowS = wholeSegment ? overlapS : Math.min(requestedWindowS, overlapS);
  const singleWindow = wholeSegment || requestedWindowS >= overlapS;
  const minOverlapS = wholeSegment ? WIENER_RESPONSE_DURATION_S : WIENER_WINDOW_DURATION_S;
  if (overlapS < minOverlapS) {
    return {
      ok: false,
      reason: `insufficient overlapping data: ${Math.max(0, overlapS).toFixed(2)} s; need at least ${minOverlapS.toFixed(1)} s`,
    };
  }
  if (wholeSegment) screening.bypassScreening = true;
  const minWindows = singleWindow ? 1 : WIENER_MIN_WINDOWS;

  const windowSamples = Math.max(4, wholeSegment ? Math.floor(effectiveWindowS * sampleRate) : Math.round(effectiveWindowS * sampleRate));
  const stepSamples = Math.max(1, Math.round((effectiveWindowS / 2) * sampleRate));
  const responseSamples = Math.round(WIENER_RESPONSE_DURATION_S * sampleRate);
  if (windowSamples < 4 || stepSamples === 0 || responseSamples === 0) {
    return { ok: false, reason: 'sampling cannot form a usable analysis window' };
  }

  const hann = hanningWindowRust(windowSamples);
  const allStepResponses: Float64Array[] = [];
  let attemptedWindows = 0;
  let coveredWindows = 0;
  let offset = 0;
  while (tStart + (offset + windowSamples - 1) / sampleRate <= tEnd) {
    attemptedWindows += 1;
    const start = tStart + offset / sampleRate;
    // 整段模式不做 coverage 檢查（間隙直接線性插值跨過，同舊整段式）；
    // 一般窗口維持 Rust 的 covered-window 檢查。
    const spWin = wholeSegment
      ? resampleUniform(sp.t, sp.v, sampleRate, start, start + (windowSamples - 1) / sampleRate + 0.5 / sampleRate).subarray(0, windowSamples)
      : resampleCoveredWindow(sp.t, sp.v, setpointRate, sampleRate, start, windowSamples);
    const gyWin = wholeSegment
      ? resampleUniform(gy.t, gy.v, sampleRate, start, start + (windowSamples - 1) / sampleRate + 0.5 / sampleRate).subarray(0, windowSamples)
      : resampleCoveredWindow(gy.t, gy.v, gyroRate, sampleRate, start, windowSamples);
    if (spWin && gyWin && spWin.length === windowSamples && gyWin.length === windowSamples) {
      coveredWindows += 1;
      const step = wienerWindowStep(spWin, gyWin, hann, noiseFloorFactor, responseSamples, screening);
      if (step) allStepResponses.push(step);
    }
    if (singleWindow) break;
    offset += stepSamples;
  }

  if (allStepResponses.length < minWindows) {
    if (attemptedWindows < minWindows) {
      return {
        ok: false,
        reason: `only ${attemptedWindows} overlapping analysis windows; need at least ${minWindows}`,
      };
    }
    if (coveredWindows < minWindows) {
      return {
        ok: false,
        reason: `only ${coveredWindows} windows have contiguous finite setpoint and measured-rate data; need at least ${minWindows}; gaps or unavailable values prevent analysis`,
      };
    }
    return {
      ok: false,
      reason: `only ${allStepResponses.length} of ${coveredWindows} windows meet excitation and response-quality criteria; need at least ${minWindows}; insufficient excitation or noncausal/unsettled responses cannot produce a useful estimate`,
    };
  }

  let respLen = Infinity;
  for (const r of allStepResponses) respLen = Math.min(respLen, r.length);
  if (respLen === 0 || !Number.isFinite(respLen)) {
    return { ok: false, reason: 'qualified windows contained no response samples' };
  }
  const meanResponse = new Float64Array(respLen);
  for (const resp of allStepResponses) {
    for (let i = 0; i < respLen; i++) meanResponse[i] += resp[i];
  }
  for (let i = 0; i < respLen; i++) meanResponse[i] /= allStepResponses.length;

  const dt = 1 / sampleRate;
  const timeS = new Float64Array(respLen);
  for (let i = 0; i < respLen; i++) timeS[i] = i * dt;

  const histogram = buildHistogram(allStepResponses, respLen, timeS);
  return {
    ok: true,
    response: {
      timeS,
      meanResponse,
      windowCount: allStepResponses.length,
      sampleRateHz: sampleRate,
      histogramTimeBins: histogram.timeBins,
      histogramAmplitudeBins: histogram.amplitudeBins,
      histogramCounts: histogram.counts,
    },
  };
}

