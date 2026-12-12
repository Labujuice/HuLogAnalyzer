/**
 * 視窗化 Wiener 階躍響應測試（對照 flight-review-rs 的 Rust 測試）。
 *
 * 執行方式：npm run test:wiener
 * （以 tsc 將本檔 + mathUtils.ts + fft.ts 編譯到暫存目錄後用 node 執行；
 *  本檔不依賴 Node API，只用 console 與 throw，所以 `tsc -b` 也能通過。）
 *
 * 對照的 Rust 測試：
 *   pid_step_response.rs:
 *     - broadband_identity_preserves_the_entire_gain_curve
 *     - modern_ulog_identity_and_50ms_first_order_full_curves
 *     - narrowband_and_constant_are_not_identifiable
 *     - unavailable_reasons_distinguish_sampling_coverage_and_quality
 */
import {
  analyzeWindowedWienerStepResponse,
  wienerNoiseFloorFactorFromSnr,
} from '../mathUtils';
import { fftComplex, dftComplex, ifftComplex } from '../fft';

function assert(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(`ASSERT FAILED: ${message}`);
}

function assertClose(actual: number, expected: number, tolerance: number, message: string): void {
  if (!Number.isFinite(actual) || Math.abs(actual - expected) > tolerance) {
    throw new Error(`ASSERT FAILED: ${message}: got ${actual}, expected ${expected} ± ${tolerance}`);
  }
}

/** 與 Rust testing::broadband 完全相同的 LCG 寬頻訊號。 */
function broadband(samples: number): number[] {
  let state = 0x12345678;
  const out: number[] = [];
  for (let i = 0; i < samples; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    out.push((2 * state) / 4294967295 - 1);
  }
  return out;
}

function makeInput(values: number[], rateHz: number): {
  timestampsUs: Float64Array;
  values: Float32Array;
} {
  const timestampsUs = new Float64Array(values.length);
  for (let i = 0; i < values.length; i++) {
    timestampsUs[i] = Math.round((i * 1e6) / rateHz);
  }
  return { timestampsUs, values: new Float32Array(values) };
}

/** 一階系統：極點 tau=0.05s，與 Rust 測試的 first_order 相同。 */
function firstOrder(input: number[], rateHz: number, tauS = 0.05): number[] {
  const pole = Math.exp(-1 / (rateHz * tauS));
  let state = 0;
  return input.map((v) => {
    state = pole * state + (1 - pole) * v;
    return state;
  });
}

function rmse(values: Float64Array, expected: (i: number) => number): number {
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    const d = values[i] - expected(i);
    sum += d * d;
  }
  return Math.sqrt(sum / values.length);
}

function testNoiseFloorFactor(): void {
  assertClose(wienerNoiseFloorFactorFromSnr(100), 1e-3, 1e-12, 'SNR=100 應等於 Rust 固定值 1e-3');
  assertClose(wienerNoiseFloorFactorFromSnr(10), 1e-2, 1e-12, 'SNR=10 正則化應為 10 倍');
  assertClose(wienerNoiseFloorFactorFromSnr(500), 2e-4, 1e-12, 'SNR=500 正則化應為 0.2 倍');
  console.log('PASS noiseFloorFactorFromSnr');
}

function testBroadbandIdentity(): void {
  for (const gain of [0.5, 1.0, 2.0]) {
    const signal = broadband(1200); // 100 Hz × 12 s
    const output = signal.map((v) => gain * v);
    const outcome = analyzeWindowedWienerStepResponse(
      makeInput(signal, 100),
      makeInput(output, 100)
    );
    if (outcome.ok === false) throw new Error(`broadband identity gain=${gain} 應成功，實際原因：${outcome.reason}`);
    const r = outcome.response;
    assert(r.windowCount >= 10, `gain=${gain} windowCount=${r.windowCount}，預期 >= 10`);
    assertClose(r.sampleRateHz, 100, 0.01, `gain=${gain} sampleRateHz`);
    assert(r.timeS.length === 50, `gain=${gain} timeS 長度應為 50（0.5s × 100Hz），實際 ${r.timeS.length}`);
    for (let i = 0; i < r.meanResponse.length; i++) {
      assertClose(r.meanResponse[i], gain, 0.08 * gain, `gain=${gain} sample ${i}`);
    }
    const totalCounts = r.histogramCounts.reduce((a, b) => a + b, 0);
    assert(totalCounts > 0, `gain=${gain} 直方圖應有計數`);
    assert(r.histogramTimeBins.length === 100 && r.histogramAmplitudeBins.length === 100, '直方圖應為 100×100');
    console.log(`PASS broadband identity gain=${gain} windows=${r.windowCount}`);
  }
}

function testFirstOrder(): void {
  for (const rate of [50, 100, 250]) {
    const input = broadband(rate * 12);
    const output = firstOrder(input, rate);
    const outcome = analyzeWindowedWienerStepResponse(
      makeInput(input, rate),
      makeInput(output, rate)
    );
    if (outcome.ok === false) throw new Error(`first-order rate=${rate} 應成功，實際原因：${outcome.reason}`);
    const r = outcome.response;
    const dt = 1 / rate;
    const err = rmse(r.meanResponse, (i) => 1 - Math.exp(-(r.timeS[i] + dt) / 0.05));
    assert(err < 0.08, `first-order rate=${rate} RMSE=${err.toFixed(4)}，預期 < 0.08`);
    for (let i = 0; i < r.meanResponse.length; i++) {
      assertClose(
        r.meanResponse[i],
        1 - Math.exp(-(r.timeS[i] + dt) / 0.05),
        0.12,
        `first-order rate=${rate} sample ${i}`
      );
    }
    console.log(`PASS first-order 50ms rate=${rate}Hz windows=${r.windowCount} RMSE=${err.toFixed(4)}`);
  }
}

function testRejection(): void {
  const rate = 100;
  const n = 1200;
  const cases: { name: string; signal: number[] }[] = [
    { name: 'constant 1.0', signal: new Array(n).fill(1) },
    { name: 'constant 0.0', signal: new Array(n).fill(0) },
    { name: 'narrowband sine', signal: Array.from({ length: n }, (_, i) => Math.sin(i * 0.1)) },
    { name: 'narrowband sine + DC', signal: Array.from({ length: n }, (_, i) => 10 + Math.sin(i * 0.1)) },
  ];
  for (const c of cases) {
    const outcome = analyzeWindowedWienerStepResponse(makeInput(c.signal, rate), makeInput(c.signal, rate));
    if (outcome.ok === true) throw new Error(`${c.name} 應被拒絕（不可識別），卻成功了`);
    console.log(`PASS rejection ${c.name}: ${outcome.reason}`);
  }
}

function testInsufficientData(): void {
  // 取樣率不足：10 Hz
  const slow = Array.from({ length: 120 }, (_, i) => i * 0.01);
  const slowOutcome = analyzeWindowedWienerStepResponse(makeInput(slow, 10), makeInput(slow, 10));
  if (slowOutcome.ok === true) throw new Error('10 Hz 應被拒絕');
  assert(slowOutcome.reason.includes('50 Hz'), `10 Hz 原因應提到 50 Hz：${slowOutcome.reason}`);
  console.log(`PASS insufficient sampling: ${slowOutcome.reason}`);

  // 重疊不足：100 Hz 但只有 0.4 秒
  const short = broadband(40);
  const shortOutcome = analyzeWindowedWienerStepResponse(makeInput(short, 100), makeInput(short, 100));
  if (shortOutcome.ok === true) throw new Error('0.4 秒重疊應被拒絕');
  assert(shortOutcome.reason.includes('overlapping'), `短重疊原因應提到 overlapping：${shortOutcome.reason}`);
  console.log(`PASS short overlap: ${shortOutcome.reason}`);

  // 幾乎無資料
  const emptyOutcome = analyzeWindowedWienerStepResponse(
    { timestampsUs: new Float64Array(0), values: new Float32Array(0) },
    { timestampsUs: new Float64Array(0), values: new Float32Array(0) }
  );
  if (emptyOutcome.ok === true) throw new Error('空資料應被拒絕');
  console.log('PASS empty data rejected');
}

function testToleranceSliders(): void {
  // 取樣率容忍：40 Hz 寬頻訊號預設（50 Hz 下限）被拒，下限調到 30 Hz 後通過
  const sig40 = broadband(480); // 40 Hz x 12 s
  const strict40 = analyzeWindowedWienerStepResponse(makeInput(sig40, 40), makeInput(sig40, 40));
  if (strict40.ok === true) throw new Error('40 Hz 預設應被 50 Hz 下限拒絕');
  assert(strict40.reason.includes('50 Hz'), `40 Hz 原因應提到 50 Hz：${strict40.reason}`);
  const relaxed40 = analyzeWindowedWienerStepResponse(
    makeInput(sig40, 40), makeInput(sig40, 40), { minSampleRateHz: 30 }
  );
  if (relaxed40.ok === false) throw new Error(`40 Hz 放寬下限後應通過：${relaxed40.reason}`);
  assert(relaxed40.response.windowCount >= 3, `40 Hz 放寬後窗口數=${relaxed40.response.windowCount}`);
  console.log(`PASS tolerance minSampleRate 40Hz windows=${relaxed40.response.windowCount}`);

  // 低取樣率通用性（姿態/位置迴路）：10 Hz 與 5 Hz 寬頻 identity，
  // 預設 50 Hz 下限被拒，Min 下調至 5 Hz 並加大窗口後通過；
  // 5 Hz + 預設 1s 窗口（僅 5 樣本）不得 crash / NaN，給曲線也必須全為有限值。
  for (const [rate, winS] of [[10, 8], [5, 16]] as const) {
    const sigLow = broadband(rate * 120); // 120 s
    const strictLow = analyzeWindowedWienerStepResponse(makeInput(sigLow, rate), makeInput(sigLow, rate));
    if (strictLow.ok === true) throw new Error(`${rate} Hz 預設應被 50 Hz 下限拒絕`);
    const relaxedLow = analyzeWindowedWienerStepResponse(
      makeInput(sigLow, rate), makeInput(sigLow, rate),
      { minSampleRateHz: 5, windowDurationS: winS }
    );
    if (relaxedLow.ok === false) throw new Error(`${rate} Hz Min=5 Win=${winS}s 後應通過：${relaxedLow.reason}`);
    assert(relaxedLow.response.windowCount >= 3, `${rate} Hz 窗口數=${relaxedLow.response.windowCount}`);
    assert(relaxedLow.response.meanResponse.every(Number.isFinite), `${rate} Hz 響應須全為有限值`);
    assertClose(
      relaxedLow.response.meanResponse[relaxedLow.response.meanResponse.length - 1],
      1.0, 0.15, `${rate} Hz identity 尾段`
    );
    console.log(`PASS tolerance minSampleRate ${rate}Hz Win=${winS}s windows=${relaxedLow.response.windowCount} respPts=${relaxedLow.response.meanResponse.length}`);
  }
  const sig5 = broadband(600);
  const tinyWindow = analyzeWindowedWienerStepResponse(
    makeInput(sig5, 5), makeInput(sig5, 5), { minSampleRateHz: 5 }
  );
  if (tinyWindow.ok === true) {
    assert(tinyWindow.response.meanResponse.every(Number.isFinite), '5 Hz 1s 窗口響應須全為有限值');
  }
  console.log(`PASS tolerance 5Hz 1s-window guard ok=${tinyWindow.ok}`);

  // 激勵容忍：五頻正弦（有限頻寬）預設被拒，Exc=100 放寬後通過；
  // 單頻正弦即使 Exc=100 仍被拒（映射下限刻意不歸零，見 mathUtils）
  const sine = Array.from({ length: 1200 }, (_, i) =>
    [0.05, 0.11, 0.23, 0.47, 0.9].reduce((a, f) => a + Math.sin(i * f), 0));
  const strictSine = analyzeWindowedWienerStepResponse(makeInput(sine, 100), makeInput(sine, 100));
  if (strictSine.ok === true) throw new Error('五頻正弦預設應被拒絕');
  const relaxedSine = analyzeWindowedWienerStepResponse(
    makeInput(sine, 100), makeInput(sine, 100), { excitationTolerance: 100 }
  );
  if (relaxedSine.ok === false) throw new Error(`五頻正弦 Exc=100 後應通過：${relaxedSine.reason}`);
  console.log(`PASS tolerance excitation sine windows=${relaxedSine.response.windowCount}`);

  // 窗口大小：4 秒窗口寬頻 identity 仍成立，窗口數少於 1 秒窗口
  const sig = broadband(1200); // 100 Hz x 12 s
  const win1 = analyzeWindowedWienerStepResponse(makeInput(sig, 100), makeInput(sig, 100));
  const win4 = analyzeWindowedWienerStepResponse(
    makeInput(sig, 100), makeInput(sig, 100), { windowDurationS: 4 }
  );
  if (win1.ok === false || win4.ok === false) throw new Error('寬頻窗口測試應通過');
  assert(win4.response.windowCount < win1.response.windowCount,
    `4s 窗口數 ${win4.response.windowCount} 應少於 1s 窗口數 ${win1.response.windowCount}`);
  const tail = win4.response.meanResponse[win4.response.meanResponse.length - 1];
  assertClose(tail, 1.0, 0.15, '4s 窗口 identity 尾段');
  console.log(`PASS tolerance window 4s windows=${win4.response.windowCount} (1s=${win1.response.windowCount})`);

  // 整段模式：窄頻正弦單一窗口、不篩選，直接給曲線（舊整段式 fallback）
  const whole = analyzeWindowedWienerStepResponse(
    makeInput(sine, 100), makeInput(sine, 100), { windowDurationS: 0 }
  );
  if (whole.ok === false) throw new Error(`整段模式應給曲線：${whole.reason}`);
  assert(whole.response.windowCount === 1, `整段模式窗口數應為 1，實際 ${whole.response.windowCount}`);
  console.log('PASS tolerance whole-segment single window');
}

function testBluesteinLargeFft(): void {
  // 大長度非 2 冪次 FFT（Bluestein）須與直接 DFT 數值等價
  const n = 1500;
  const sig = broadband(n);
  const real = new Float64Array(sig);
  const imag = new Float64Array(n);
  const fast = fftComplex(real, imag);
  const slow = dftComplex(real, imag, false);
  let maxDiff = 0;
  for (let i = 0; i < n; i++) {
    maxDiff = Math.max(maxDiff, Math.abs(fast.real[i] - slow.real[i]), Math.abs(fast.imag[i] - slow.imag[i]));
  }
  assert(maxDiff < 1e-8, `Bluestein vs DFT maxDiff=${maxDiff}`);
  const back = ifftComplex(fast.real, fast.imag);
  let maxRoundTrip = 0;
  for (let i = 0; i < n; i++) maxRoundTrip = Math.max(maxRoundTrip, Math.abs(back.real[i] - sig[i]));
  assert(maxRoundTrip < 1e-9, `Bluestein IFFT round-trip maxDiff=${maxRoundTrip}`);
  console.log(`PASS bluestein large FFT n=${n} maxDiff=${maxDiff.toExponential(2)}`);
}


function main(): void {
  testNoiseFloorFactor();
  testBroadbandIdentity();
  testFirstOrder();
  testRejection();
  testInsufficientData();
  testToleranceSliders();
  testBluesteinLargeFft();
  console.log('ALL WIENER STEP-RESPONSE TESTS PASSED');
}

main();
