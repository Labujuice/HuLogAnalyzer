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

function main(): void {
  testNoiseFloorFactor();
  testBroadbandIdentity();
  testFirstOrder();
  testRejection();
  testInsufficientData();
  console.log('ALL WIENER STEP-RESPONSE TESTS PASSED');
}

main();
