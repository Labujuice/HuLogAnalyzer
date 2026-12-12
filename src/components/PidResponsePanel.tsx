import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import { useApp } from '../store/appStore';
import { getWorkerBridge } from '../workers/workerBridge';
import { interpolateSeries } from '../parser/mathUtils';
import styles from './PidResponsePanel.module.css';

interface PidResponsePanelProps {
  panelId: string;
  currentTimeUs: number;
}

type LoopType = 'rate' | 'attitude' | 'velocity' | 'position';
type AxisType = 'roll' | 'pitch' | 'yaw' | 'x' | 'y' | 'z';

interface LoopConfig {
  name: string;
  setpointTopic: string;
  actualTopic: string;
  axes: {
    id: AxisType;
    label: string;
    setpointField: string;
    actualField: string;
    unit: string;
  }[];
}

const LOOP_CONFIGS: Record<LoopType, LoopConfig> = {
  rate: {
    name: 'Rate Loop (角速度環)',
    setpointTopic: 'vehicle_rates_setpoint',
    actualTopic: 'vehicle_angular_velocity',
    axes: [
      { id: 'roll', label: 'Roll Rate', setpointField: 'roll', actualField: 'xyz[0]', unit: 'rad/s' },
      { id: 'pitch', label: 'Pitch Rate', setpointField: 'pitch', actualField: 'xyz[1]', unit: 'rad/s' },
      { id: 'yaw', label: 'Yaw Rate', setpointField: 'yaw', actualField: 'xyz[2]', unit: 'rad/s' }
    ]
  },
  attitude: {
    name: 'Attitude Loop (姿態環)',
    setpointTopic: 'vehicle_attitude_setpoint',
    actualTopic: 'vehicle_attitude',
    axes: [
      { id: 'roll', label: 'Roll Euler', setpointField: 'roll_euler', actualField: 'roll_euler', unit: 'deg' },
      { id: 'pitch', label: 'Pitch Euler', setpointField: 'pitch_euler', actualField: 'pitch_euler', unit: 'deg' },
      { id: 'yaw', label: 'Yaw Euler', setpointField: 'yaw_euler', actualField: 'yaw_euler', unit: 'deg' }
    ]
  },
  velocity: {
    name: 'Velocity Loop (速度環)',
    setpointTopic: 'vehicle_local_position_setpoint',
    actualTopic: 'vehicle_local_position',
    axes: [
      { id: 'x', label: 'Vx (North)', setpointField: 'vx', actualField: 'vx', unit: 'm/s' },
      { id: 'y', label: 'Vy (East)', setpointField: 'vy', actualField: 'vy', unit: 'm/s' },
      { id: 'z', label: 'Vz (Down)', setpointField: 'vz', actualField: 'vz', unit: 'm/s' }
    ]
  },
  position: {
    name: 'Position Loop (位置環)',
    setpointTopic: 'vehicle_local_position_setpoint',
    actualTopic: 'vehicle_local_position',
    axes: [
      { id: 'x', label: 'X (North)', setpointField: 'x', actualField: 'x', unit: 'm' },
      { id: 'y', label: 'Y (East)', setpointField: 'y', actualField: 'y', unit: 'm' },
      { id: 'z', label: 'Z (Down)', setpointField: 'z', actualField: 'z', unit: 'm' }
    ]
  }
};

// 提取階躍響應的輔助函數
function extractStepResponses(
  timestamps: Float64Array,
  setpoint: Float32Array,
  actual: Float32Array,
  loopType: LoopType
) {
  const steps: { t: number[]; y: number[] }[] = [];
  const n = timestamps.length;
  if (n < 10) return steps;

  let threshold = 0.08;
  if (loopType === 'rate') threshold = 0.15; // rad/s
  if (loopType === 'attitude') threshold = 3.0; // deg
  if (loopType === 'velocity') threshold = 0.3; // m/s
  if (loopType === 'position') threshold = 0.3; // m

  const windowSec = loopType === 'position' || loopType === 'velocity' ? 1.5 : 0.8;

  let lastStepIdx = -100;
  for (let i = 2; i < n - 10; i++) {
    const diff = setpoint[i] - setpoint[i - 1];
    const dt = (timestamps[i] - timestamps[i - 1]) / 1e6;
    if (dt <= 0 || dt > 1.0) continue;

    if (Math.abs(diff) > threshold && (i - lastStepIdx) > (windowSec * 30)) {
      const startUs = timestamps[i - 1];
      const yStart = setpoint[i - 1];
      const yEnd = setpoint[Math.min(n - 1, i + 8)];
      const stepSize = yEnd - yStart;

      if (Math.abs(stepSize) < threshold) continue;

      const tStep: number[] = [];
      const yStep: number[] = [];
      
      let j = i - 2;
      while (j < n && (timestamps[j] - startUs) / 1e6 < windowSec) {
        const relSec = (timestamps[j] - startUs) / 1e6;
        const valNorm = (actual[j] - yStart) / stepSize;
        tStep.push(relSec);
        yStep.push(valNorm);
        j++;
      }

      if (tStep.length > 5) {
        steps.push({ t: tStep, y: yStep });
        lastStepIdx = i;
      }
    }
  }
  return steps;
}

// Wiener 窗口滑桿檔位（秒）；0 = 整段模式（單一窗口、不篩選，舊整段式 fallback）
const WIENER_WINDOW_STEPS: { label: string; value: number }[] = [
  { label: '1s', value: 1 },
  { label: '1.5s', value: 1.5 },
  { label: '2s', value: 2 },
  { label: '3s', value: 3 },
  { label: '4s', value: 4 },
  { label: '6s', value: 6 },
  { label: '8s', value: 8 },
  { label: '12s', value: 12 },
  { label: '16s', value: 16 },
  { label: 'All', value: 0 },
];

export function PidResponsePanel({ panelId, currentTimeUs }: PidResponsePanelProps) {
  const { state } = useApp();
  const chartRef = useRef<uPlot | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  
  const stepChartRef = useRef<uPlot | null>(null);
  const stepContainerRef = useRef<HTMLDivElement>(null);

  const fftChartRef = useRef<uPlot | null>(null);
  const fftContainerRef = useRef<HTMLDivElement>(null);

  const [activeLoop, setActiveLoop] = useState<LoopType>('rate');
  const [activeAxis, setActiveAxis] = useState<AxisType>('roll');
  const [isCalculating, setIsCalculating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [analysisMode, setAnalysisMode] = useState<'window' | 'wiener'>('window');
  const [snr, setSnr] = useState<number>(100);
  // 容忍滑桿（預設值 = flight-review-rs 行為）：激勵容忍 0~100、窗口檔位索引、取樣率下限 Hz
  const [excitationTolerance, setExcitationTolerance] = useState<number>(0);
  const [windowStepIdx, setWindowStepIdx] = useState<number>(0);
  const [minSampleRateHz, setMinSampleRateHz] = useState<number>(50);
  const windowDurationS = WIENER_WINDOW_STEPS[windowStepIdx].value;
  const tolerancesRelaxed = excitationTolerance > 0 || windowStepIdx > 0 || minSampleRateHz < 50;
  const [wienerInfo, setWienerInfo] = useState<{
    windowCount: number;
    sampleRateHz: number;
    unavailableReason: string | null;
  } | null>(null);
  const [stepChartSummary, setStepChartSummary] = useState<{
    peak: number;
    settling: number;
    durationS: number;
    yMin: number;
    yMax: number;
    exceededDefaultRange: boolean;
  } | null>(null);
  const [fftData, setFftData] = useState<{
    frequencies: Float64Array;
    setpointAmplitudes: Float32Array;
    actualAmplitudes: Float32Array;
  } | null>(null);

  // 1. 本地 uPlot 橫向縮放與游標同步對象
  const pidSync = useMemo(() => uPlot.sync('pid-panel-sync'), []);

  // 緩存結構
  const pidCacheRef = useRef<Map<string, {
    timestamps: Float64Array;
    setpointAligned: Float32Array;
    actualAligned: Float32Array;
    rmse: number;
    corr: number;
    lagUs: number;
    rating: string;
    ratingColor: string;
    startS: number;
    endS: number;
    stepResponses: { t: number[]; y: number[] }[];
    wienerStep?: Float32Array;
    wienerStepResponse?: {
      timeS: Float64Array;
      meanResponse: Float64Array;
      windowCount: number;
      sampleRateHz: number;
      unavailableReason?: string;
    };
    fftFrequencies?: Float64Array;
    fftSetpointAmplitudes?: Float32Array;
    fftActualAmplitudes?: Float32Array;
  }>>(new Map());

  const autoCalcTimeoutRef = useRef<any>(null);

  const [metrics, setMetrics] = useState<{
    rmse: number;
    corr: number;
    lagMs: number;
    rating: string;
    ratingColor: string;
    computedRange?: { startS: number; endS: number };
    hasSteps: boolean;
  } | null>(null);

  useEffect(() => {
    const config = LOOP_CONFIGS[activeLoop];
    setActiveAxis(config.axes[0].id);
    setMetrics(null);
    setFftData(null);
    setWienerInfo(null);
    setStepChartSummary(null);
  }, [activeLoop]);

  const checkTopicsExist = useCallback((loop: LoopType) => {
    if (!state.summary) return false;
    const config = LOOP_CONFIGS[loop];
    const hasSetpoint = state.summary.topics.some(t => t.name === config.setpointTopic);
    const hasActual = state.summary.topics.some(t => t.name === config.actualTopic);
    return hasSetpoint && hasActual;
  }, [state.summary]);

  // 滾輪縮放註冊輔助器
  const registerWheelZoom = useCallback((plot: uPlot) => {
    plot.over.addEventListener('wheel', (e: WheelEvent) => {
      e.preventDefault();
      const minX = plot.scales.x.min!;
      const maxX = plot.scales.x.max!;
      const range = maxX - minX;
      const rect = plot.over.getBoundingClientRect();
      const mousePct = (e.clientX - rect.left) / rect.width;
      const mouseVal = minX + mousePct * range;
      const zoomFactor = e.deltaY < 0 ? 0.85 : 1.15;
      const newRange = range * zoomFactor;
      const newMin = mouseVal - mousePct * newRange;
      const newMax = newMin + newRange;
      const logEnd = (state.summary?.durationUs ?? 0) / 1e6;

      plot.setScale('x', {
        min: Math.max(0, newMin),
        max: Math.min(logEnd, newMax),
      });
    });
  }, [state.summary]);

  // 繪製 FFT 頻譜圖
  const drawFftChart = useCallback((
    frequencies: Float64Array,
    setpointAmplitudes: Float32Array,
    actualAmplitudes: Float32Array
  ) => {
    if (!fftContainerRef.current) return;
    fftChartRef.current?.destroy();
    fftChartRef.current = null;

    if (frequencies.length === 0) return;

    const uPlotData = [frequencies, setpointAmplitudes, actualAmplitudes];
    const rect = fftContainerRef.current.getBoundingClientRect();

    const opts = {
      width: Math.max(100, Math.floor(rect.width)),
      height: Math.max(100, Math.floor(rect.height)),
      scales: {
        x: { time: false },
        y: { auto: true }
      },
      axes: [
        {
          label: 'Frequency (Hz)',
          stroke: '#64748b',
          grid: { stroke: '#1e293b', width: 1 },
          font: '10px JetBrains Mono, monospace',
        },
        {
          label: 'Amplitude',
          stroke: '#64748b',
          grid: { stroke: '#1e293b', width: 1 },
          font: '10px JetBrains Mono, monospace',
          side: 3,
        }
      ],
      series: [
        { label: 'Frequency (Hz)' },
        {
          label: 'Setpoint FFT',
          stroke: '#10b981',
          width: 1.5,
          points: { show: false }
        },
        {
          label: 'Feedback FFT',
          stroke: '#ef4444',
          width: 1.5,
          points: { show: false }
        }
      ],
      legend: { show: false }
    };

    const plot = new uPlot(opts, uPlotData, fftContainerRef.current);
    const maxFreqLimit = frequencies[frequencies.length - 1] * 1.1;
    plot.over.addEventListener('wheel', (e: WheelEvent) => {
      e.preventDefault();
      const minX = plot.scales.x.min!;
      const maxX = plot.scales.x.max!;
      const range = maxX - minX;
      const rect = plot.over.getBoundingClientRect();
      const mousePct = (e.clientX - rect.left) / rect.width;
      const mouseVal = minX + mousePct * range;
      const zoomFactor = e.deltaY < 0 ? 0.85 : 1.15;
      const newRange = range * zoomFactor;
      let newMin = mouseVal - mousePct * newRange;
      let newMax = newMin + newRange;
      
      if (newMin < 0) {
        newMin = 0;
        newMax = Math.min(maxFreqLimit, newMin + newRange);
      }
      if (newMax > maxFreqLimit) {
        newMax = maxFreqLimit;
        newMin = Math.max(0, newMax - newRange);
      }
      plot.setScale('x', { min: newMin, max: newMax });
    });
    fftChartRef.current = plot;
  }, []);

  // 繪製 Step Response
  const drawStepChart = useCallback((steps: { t: number[]; y: number[] }[], axisLabel: string, requestedDurationS?: number) => {
    if (!stepContainerRef.current) return;
    stepChartRef.current?.destroy();
    stepChartRef.current = null;

    // X 軸跟隨實際響應長度：Wiener（含 All 整段模式）響應固定 0.5s，
    // 時域窗口法則為 0.8s（rate/attitude）或 1.5s（velocity/position）。
    // 不再把 0.5s 的 Wiener 資料平直延伸到 0.8s 誤導判讀。
    const actualMaxT = steps.reduce((max, step) => Math.max(max, step.t[step.t.length - 1] ?? 0), 0);
    const fallbackDurationS = activeLoop === 'position' || activeLoop === 'velocity' ? 1.5 : 0.8;
    const durationS = requestedDurationS
      ?? ([0.5, 0.8, 1.5].find(candidate => actualMaxT <= candidate + 1e-9) ?? Math.max(actualMaxT, fallbackDurationS));
    const numPoints = 101;

    const stdTimeline = new Float64Array(numPoints);
    for (let i = 0; i < numPoints; i++) {
      stdTimeline[i] = (i / (numPoints - 1)) * durationS;
    }

    const targetLine = new Float32Array(numPoints).fill(1.0);
    const alignedSteps = steps.map(step =>
      interpolateSeries(new Float64Array(step.t), new Float32Array(step.y), stdTimeline)
    );

    const avgLine = new Float32Array(numPoints);
    for (let i = 0; i < numPoints; i++) {
      let sum = 0;
      alignedSteps.forEach(step => { sum += step[i] || 0; });
      avgLine[i] = steps.length > 0 ? sum / steps.length : 0;
    }

    // Peak / settling（尾段 20% 平均）直接標在圖表上方；曲線超出預設
    // Y 範圍 [-0.2, 1.8] 時自動擴軸並警告，不讓曲線默默消失在圖外。
    let peak = -Infinity;
    let trough = Infinity;
    if (steps.length > 0) {
      avgLine.forEach(value => {
        if (Number.isFinite(value)) {
          peak = Math.max(peak, value);
          trough = Math.min(trough, value);
        }
      });
    }
    const tailStart = Math.floor(numPoints * 0.8);
    const tail = Array.from(avgLine.slice(tailStart)).filter(Number.isFinite);
    const settling = tail.length > 0 ? tail.reduce((sum, value) => sum + value, 0) / tail.length : NaN;
    const exceededDefaultRange = steps.length > 0 && (peak > 1.8 || trough < -0.2);
    const yMax = peak > 1.8 ? Math.ceil((peak + Math.max(0.2, peak * 0.1)) * 2) / 2 : 1.8;
    const yMin = trough < -0.2 ? Math.floor((trough - Math.max(0.2, Math.abs(trough) * 0.1)) * 2) / 2 : -0.2;
    setStepChartSummary(steps.length > 0 && Number.isFinite(peak)
      ? { peak, settling, durationS, yMin, yMax, exceededDefaultRange }
      : null);

    // unavailable 時不畫貼 0 的平線假裝有曲線，只保留 target 參考線。
    const uPlotData: uPlot.AlignedData = (steps.length > 0
      ? [stdTimeline, targetLine, avgLine, ...alignedSteps]
      : [stdTimeline, targetLine]) as uPlot.AlignedData;
    const rect = stepContainerRef.current.getBoundingClientRect();

    const seriesOpts = [
      { label: 'Time (s)' },
      {
        label: 'Target (1.0)',
        stroke: '#ef4444',
        width: 1.5,
        dash: [4, 4],
        points: { show: false }
      },
      ...(steps.length > 0 ? [{
        label: 'Step Response',
        stroke: '#38bdf8',
        width: 2.5,
        points: { show: false }
      }] : []),
      ...steps.map((_, idx) => ({
        label: `Step ${idx + 1}`,
        stroke: 'rgba(100, 116, 139, 0.25)',
        width: 1,
        points: { show: false }
      }))
    ];

    const opts: uPlot.Options = {
      width: Math.max(100, Math.floor(rect.width)),
      height: Math.max(100, Math.floor(rect.height)),
      scales: {
        x: { time: false, min: 0, max: durationS },
        y: { min: yMin, max: yMax }
      },
      axes: [
        {
          label: 'Relative Time (s)',
          stroke: '#64748b',
          grid: { stroke: '#1e293b', width: 1 },
          font: '10px JetBrains Mono, monospace',
        },
        {
          label: 'Normalized Output',
          stroke: '#64748b',
          grid: { stroke: '#1e293b', width: 1 },
          font: '10px JetBrains Mono, monospace',
          side: 3,
        }
      ],
      series: seriesOpts,
      legend: { show: false }
    };

    const plot = new uPlot(opts, uPlotData, stepContainerRef.current);
    plot.over.addEventListener('wheel', (ev) => {
      ev.preventDefault();
      const minX = plot.scales.x.min!;
      const maxX = plot.scales.x.max!;
      const range = maxX - minX;
      const zoomFactor = ev.deltaY < 0 ? 0.85 : 1.15;
      const newRange = range * zoomFactor;
      plot.setScale('x', { min: 0, max: Math.min(durationS, newRange) });
    });

    stepChartRef.current = plot;
  }, [activeLoop]);

  // 核心解算
  const handleCalculatePID = useCallback(async () => {
    if (!state.summary) return;
    
    const config = LOOP_CONFIGS[activeLoop];
    const axisConfig = config.axes.find(a => a.id === activeAxis);
    if (!axisConfig) return;

    const startUs = state.playback.startTimeUs;
    const endUs = state.playback.endTimeUs;
    const startLogUs = state.summary.startTimestampUs;
    const cacheKey = `${activeLoop}:${activeAxis}:${startUs}:${endUs}:${analysisMode}:${snr}:${excitationTolerance}:${windowDurationS}:${minSampleRateHz}`;

    // 檢查快取
    if (pidCacheRef.current.has(cacheKey)) {
      const cached = pidCacheRef.current.get(cacheKey)!;
      setMetrics({
        rmse: cached.rmse,
        corr: cached.corr,
        lagMs: cached.lagUs / 1000,
        rating: cached.rating,
        ratingColor: cached.ratingColor,
        computedRange: { startS: cached.startS, endS: cached.endS },
        hasSteps: cached.stepResponses.length > 0
      });
      if (cached.fftFrequencies && cached.fftSetpointAmplitudes && cached.fftActualAmplitudes) {
        setFftData({
          frequencies: cached.fftFrequencies,
          setpointAmplitudes: cached.fftSetpointAmplitudes,
          actualAmplitudes: cached.fftActualAmplitudes
        });
      } else {
        setFftData(null);
      }
      setErrorMsg(null);
      setWienerInfo(cached.wienerStepResponse
        ? {
            windowCount: cached.wienerStepResponse.windowCount,
            sampleRateHz: cached.wienerStepResponse.sampleRateHz,
            unavailableReason: cached.wienerStepResponse.unavailableReason ?? null,
          }
        : null);

      // A. 繪製對齊圖表
      if (containerRef.current) {
        chartRef.current?.destroy();
        chartRef.current = null;

        const xsSec = new Float64Array(cached.timestamps.length);
        for (let i = 0; i < cached.timestamps.length; i++) {
          xsSec[i] = (cached.timestamps[i] - startLogUs) / 1e6;
        }

        const uPlotData = [xsSec, cached.setpointAligned, cached.actualAligned];
        const rect = containerRef.current.getBoundingClientRect();

        const opts = {
          width: Math.max(100, Math.floor(rect.width)),
          height: Math.max(100, Math.floor(rect.height)),
          scales: { x: { time: false }, y: { auto: true } },
          axes: [
            { stroke: '#64748b', grid: { stroke: '#1e293b', width: 1 }, font: '10px JetBrains Mono, monospace' },
            { label: `${axisConfig.label} (${axisConfig.unit})`, stroke: '#64748b', grid: { stroke: '#1e293b', width: 1 }, font: '10px JetBrains Mono, monospace', side: 3 }
          ],
          series: [
            { label: 'Time (s)' },
            { label: `Setpoint`, stroke: '#10b981', width: 1.5, dash: [4, 4], points: { show: false } },
            { label: `Feedback`, stroke: '#ef4444', width: 1.5, points: { show: false } }
          ],
          legend: { show: false },
          cursor: {
            sync: {
              key: pidSync.key
            }
          },
          hooks: {
            drawAxes: [
              (u: uPlot) => {
                const timeSec = (currentTimeUs - startLogUs) / 1e6;
                const cx = u.valToPos(timeSec, 'x', true);
                if (cx >= u.bbox.left && cx <= u.bbox.left + u.bbox.width) {
                  u.ctx.save();
                  u.ctx.strokeStyle = 'rgba(239, 68, 68, 0.7)';
                  u.ctx.lineWidth = 1;
                  u.ctx.setLineDash([3, 3]);
                  u.ctx.beginPath();
                  u.ctx.moveTo(cx, u.bbox.top);
                  u.ctx.lineTo(cx, u.bbox.top + u.bbox.height);
                  u.ctx.stroke();
                  u.ctx.restore();
                }
              }
            ]
          }
        };
        const plot = new uPlot(opts, uPlotData, containerRef.current);
        registerWheelZoom(plot);
        chartRef.current = plot;
      }

      drawStepChart(cached.stepResponses, axisConfig.label, analysisMode === 'wiener' ? 0.5 : undefined);
      if (cached.fftFrequencies && cached.fftSetpointAmplitudes && cached.fftActualAmplitudes) {
        drawFftChart(cached.fftFrequencies, cached.fftSetpointAmplitudes, cached.fftActualAmplitudes);
      }
      return;
    }

    setIsCalculating(true);
    setErrorMsg(null);

    const startS = (startUs - state.summary.startTimestampUs) / 1e6;
    const endS = (endUs - state.summary.startTimestampUs) / 1e6;

    try {
      const bridge = getWorkerBridge();
      const result = await bridge.alignPIDData(
        config.setpointTopic,
        axisConfig.setpointField,
        config.actualTopic,
        axisConfig.actualField,
        startUs,
        endUs,
        snr,
        { excitationTolerance, windowDurationS, minSampleRateHz }
      );

      const timestamps = result.timestamps;
      const setpoint = result.setpointAligned;
      const actual = result.actualAligned;

      let stepResponses: { t: number[]; y: number[] }[] = [];
      if (analysisMode === 'wiener') {
        // 視窗化 Wiener（flight-review-rs 移植）：只畫合格窗口的平均階躍響應，
        // 不合格時 stepResponses 為空，並把原因顯示在圖表區（見下方 overlay）。
        const w = result.wienerStepResponse;
        if (w && w.windowCount > 0) {
          stepResponses = [{ t: Array.from(w.timeS), y: Array.from(w.meanResponse) }];
        }
        setWienerInfo(
          w
            ? {
                windowCount: w.windowCount,
                sampleRateHz: w.sampleRateHz,
                unavailableReason: w.unavailableReason ?? null,
              }
            : null
        );
      } else {
        stepResponses = extractStepResponses(timestamps, setpoint, actual, activeLoop);
        setWienerInfo(null);
      }

      let rating = 'Poor (欠佳)';
      let ratingColor = '#ef4444';
      if (result.corr >= 0.95 && Math.abs(result.lagUs) < 40000) {
        rating = 'Excellent (優異)';
        ratingColor = '#10b981';
      } else if (result.corr >= 0.85 && Math.abs(result.lagUs) < 100000) {
        rating = 'Good (良好)';
        ratingColor = '#3b82f6';
      } else if (result.corr >= 0.70) {
        rating = 'Moderate (一般)';
        ratingColor = '#fb923c';
      }

      setMetrics({
        rmse: result.rmse,
        corr: result.corr,
        lagMs: result.lagUs / 1000,
        rating,
        ratingColor,
        computedRange: { startS, endS },
        hasSteps: stepResponses.length > 0
      });

      if (result.fftFrequencies && result.fftSetpointAmplitudes && result.fftActualAmplitudes) {
        setFftData({
          frequencies: result.fftFrequencies,
          setpointAmplitudes: result.fftSetpointAmplitudes,
          actualAmplitudes: result.fftActualAmplitudes
        });
      } else {
        setFftData(null);
      }

      pidCacheRef.current.set(cacheKey, {
        timestamps,
        setpointAligned: setpoint,
        actualAligned: actual,
        rmse: result.rmse,
        corr: result.corr,
        lagUs: result.lagUs,
        rating,
        ratingColor,
        startS,
        endS,
        stepResponses,
        wienerStep: result.wienerStep,
        wienerStepResponse: result.wienerStepResponse
          ? {
              timeS: result.wienerStepResponse.timeS,
              meanResponse: result.wienerStepResponse.meanResponse,
              windowCount: result.wienerStepResponse.windowCount,
              sampleRateHz: result.wienerStepResponse.sampleRateHz,
              unavailableReason: result.wienerStepResponse.unavailableReason,
            }
          : undefined,
        fftFrequencies: result.fftFrequencies,
        fftSetpointAmplitudes: result.fftSetpointAmplitudes,
        fftActualAmplitudes: result.fftActualAmplitudes
      });

      if (containerRef.current) {
        chartRef.current?.destroy();
        chartRef.current = null;

        const xsSec = new Float64Array(timestamps.length);
        for (let i = 0; i < timestamps.length; i++) {
          xsSec[i] = (timestamps[i] - startLogUs) / 1e6;
        }

        const uPlotData = [xsSec, setpoint, actual];
        const rect = containerRef.current.getBoundingClientRect();

        const opts = {
          width: Math.max(100, Math.floor(rect.width)),
          height: Math.max(100, Math.floor(rect.height)),
          scales: {
            x: { time: false },
            y: { auto: true }
          },
          axes: [
            { stroke: '#64748b', grid: { stroke: '#1e293b', width: 1 }, font: '10px JetBrains Mono, monospace' },
            { label: `${axisConfig.label} (${axisConfig.unit})`, stroke: '#64748b', grid: { stroke: '#1e293b', width: 1 }, font: '10px JetBrains Mono, monospace', side: 3 }
          ],
          series: [
            { label: 'Time (s)' },
            {
              label: `Setpoint`,
              stroke: '#10b981',
              width: 1.5,
              dash: [4, 4],
              points: { show: false }
            },
            {
              label: `Feedback`,
              stroke: '#ef4444',
              width: 1.5,
              points: { show: false }
            }
          ],
          legend: { show: false },
          cursor: {
            sync: {
              key: pidSync.key
            }
          },
          hooks: {
            drawAxes: [
              (u: uPlot) => {
                const timeSec = (currentTimeUs - startLogUs) / 1e6;
                const cx = u.valToPos(timeSec, 'x', true);
                const inRange = cx >= u.bbox.left && cx <= u.bbox.left + u.bbox.width;
                if (!inRange) return;

                const ctx = u.ctx;
                ctx.save();
                ctx.strokeStyle = 'rgba(239, 68, 68, 0.7)';
                ctx.lineWidth = 1;
                ctx.setLineDash([3, 3]);
                ctx.beginPath();
                ctx.moveTo(cx, u.bbox.top);
                ctx.lineTo(cx, u.bbox.top + u.bbox.height);
                ctx.stroke();
                ctx.restore();
              }
            ]
          }
        };

        const plot = new uPlot(opts, uPlotData, containerRef.current);
        registerWheelZoom(plot);
        chartRef.current = plot;
      }

      drawStepChart(stepResponses, axisConfig.label, analysisMode === 'wiener' ? 0.5 : undefined);
      if (result.fftFrequencies && result.fftSetpointAmplitudes && result.fftActualAmplitudes) {
        drawFftChart(result.fftFrequencies, result.fftSetpointAmplitudes, result.fftActualAmplitudes);
      }

    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setIsCalculating(false);
    }
  }, [state.summary, activeLoop, activeAxis, state.playback.startTimeUs, state.playback.endTimeUs, currentTimeUs, drawStepChart, drawFftChart, pidSync, registerWheelZoom, analysisMode, snr, excitationTolerance, windowDurationS, minSampleRateHz]);

  // 當選擇改變時，清理圖表
  useEffect(() => {
    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
      stepChartRef.current?.destroy();
      stepChartRef.current = null;
      fftChartRef.current?.destroy();
      fftChartRef.current = null;
    };
  }, [activeLoop, activeAxis]);

  // 監聽並防抖自動觸發計算
  useEffect(() => {
    if (autoCalcTimeoutRef.current) {
      clearTimeout(autoCalcTimeoutRef.current);
    }

    autoCalcTimeoutRef.current = setTimeout(() => {
      handleCalculatePID();
    }, 300);

    return () => {
      if (autoCalcTimeoutRef.current) {
        clearTimeout(autoCalcTimeoutRef.current);
      }
    };
  }, [activeLoop, activeAxis, state.playback.startTimeUs, state.playback.endTimeUs, analysisMode, snr, excitationTolerance, windowDurationS, minSampleRateHz, handleCalculatePID]);

  // 當播放時間線更新時重繪
  useEffect(() => {
    if (chartRef.current) {
      chartRef.current.redraw(false);
    }
  }, [currentTimeUs]);

  // ResizeObserver
  useEffect(() => {
    const handleResize = () => {
      if (chartRef.current && containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        chartRef.current.setSize({ width: Math.max(100, Math.floor(rect.width)), height: Math.max(100, Math.floor(rect.height)) });
      }
      if (stepChartRef.current && stepContainerRef.current) {
        const rect = stepContainerRef.current.getBoundingClientRect();
        stepChartRef.current.setSize({ width: Math.max(100, Math.floor(rect.width)), height: Math.max(100, Math.floor(rect.height)) });
      }
      if (fftChartRef.current && fftContainerRef.current) {
        const rect = fftContainerRef.current.getBoundingClientRect();
        fftChartRef.current.setSize({ width: Math.max(100, Math.floor(rect.width)), height: Math.max(100, Math.floor(rect.height)) });
      }
    };

    const ro = new ResizeObserver(handleResize);
    if (containerRef.current) ro.observe(containerRef.current);
    if (stepContainerRef.current) ro.observe(stepContainerRef.current);
    if (fftContainerRef.current) ro.observe(fftContainerRef.current);
    return () => ro.disconnect();
  }, []);

  // 監聽 fftData 變化，確保在 DOM 掛載後即時繪製 FFT 圖表，解決初次載入不顯示的競態問題
  useEffect(() => {
    if (fftData && fftContainerRef.current) {
      drawFftChart(fftData.frequencies, fftData.setpointAmplitudes, fftData.actualAmplitudes);
    }
  }, [fftData, drawFftChart]);

  const hasData = checkTopicsExist(activeLoop);
  const currentConfig = LOOP_CONFIGS[activeLoop];

  return (
    <div className={styles.root}>
      {/* 頂部四環控制選單 */}
      <div className={styles.loopTabs}>
        {(['rate', 'attitude', 'velocity', 'position'] as LoopType[]).map(loop => {
          const exists = checkTopicsExist(loop);
          return (
            <button
              key={loop}
              className={`${styles.loopBtn} ${activeLoop === loop ? styles.active : ''} ${!exists ? styles.disabled : ''}`}
              onClick={() => exists && setActiveLoop(loop)}
              disabled={!exists}
              title={!exists ? '此日誌中缺少對應的 Topic 數據' : ''}
            >
              {LOOP_CONFIGS[loop].name}
              {!exists && <span className={styles.missingBadge}>N/A</span>}
            </button>
          );
        })}
      </div>

      <div className={styles.mainArea}>
        {/* 左側三圖表堆疊 */}
        <div className={styles.chartSection}>
          <div className={styles.axisToolbar}>
            <div className={styles.axisSelect}>
              {currentConfig.axes.map(axis => (
                <button
                  key={axis.id}
                  className={`${styles.axisBtn} ${activeAxis === axis.id ? styles.axisActive : ''}`}
                  onClick={() => setActiveAxis(axis.id)}
                >
                  {axis.label}
                </button>
              ))}
            </div>

            {/* 模式切換與 SNR 微調 */}
            <div className={styles.modeToolbar}>
              <div className={styles.modeSelect}>
                <button
                  className={`${styles.modeBtn} ${analysisMode === 'window' ? styles.modeActive : ''}`}
                  onClick={() => setAnalysisMode('window')}
                >
                  {state.language === 'en' ? 'Time Window' : '時域窗口法'}
                </button>
                <button
                  className={`${styles.modeBtn} ${analysisMode === 'wiener' ? styles.modeActive : ''}`}
                  onClick={() => setAnalysisMode('wiener')}
                >
                  {state.language === 'en' ? 'Wiener ID' : '維納反褶積法'}
                </button>
              </div>
              {analysisMode === 'wiener' && (
                <div className={styles.snrSliderContainer}>
                  <span
                    className={styles.sliderLabel}
                    title="SNR=100 時等於 flight-review-rs 的預設 noise floor（最大功率的 0.1%）；SNR 越大正則化越弱、越小越強"
                  >
                    SNR: {snr}
                  </span>
                  <input
                    type="range"
                    min="10"
                    max="500"
                    step="10"
                    value={snr}
                    onChange={(e) => setSnr(parseInt(e.target.value))}
                    className={styles.snrSlider}
                  />
                </div>
              )}
              {analysisMode === 'wiener' && (
                <div className={styles.snrSliderContainer}>
                  <span
                    className={styles.sliderLabel}
                    title="激勵容忍 0~100（預設 0 = flight-review-rs 嚴格篩選）；越大越放寬激勵/非因果/收斂門檻，合格窗口變多但曲線可信度下降"
                  >
                    Exc: {excitationTolerance}
                  </span>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    step="5"
                    value={excitationTolerance}
                    onChange={(e) => setExcitationTolerance(parseInt(e.target.value))}
                    className={styles.snrSlider}
                  />
                </div>
              )}
              {analysisMode === 'wiener' && (
                <div className={styles.snrSliderContainer}>
                  <span
                    className={styles.sliderLabel}
                    title="分析窗口長度（預設 1s，步進為窗口一半）；窗口越大越容易通過篩選，但平片段稀釋越明顯；All = 整段單一窗口、不篩選（舊整段式 fallback）"
                  >
                    Win: {WIENER_WINDOW_STEPS[windowStepIdx].label}
                  </span>
                  <input
                    type="range"
                    min="0"
                    max={WIENER_WINDOW_STEPS.length - 1}
                    step="1"
                    value={windowStepIdx}
                    onChange={(e) => setWindowStepIdx(parseInt(e.target.value))}
                    className={styles.snrSlider}
                  />
                </div>
              )}
              {analysisMode === 'wiener' && (
                <div className={styles.snrSliderContainer}>
                  <span
                    className={styles.sliderLabel}
                    title="取樣率下限（預設 50 Hz = flight-review-rs）；可下調至 5 Hz 供姿態/位置等低取樣率迴路通用分析，下限越低時間解析度越粗，建議同時加大 Win 窗口"
                  >
                    Min: {minSampleRateHz}Hz
                  </span>
                  <input
                    type="range"
                    min="5"
                    max="50"
                    step="1"
                    value={minSampleRateHz}
                    onChange={(e) => setMinSampleRateHz(parseInt(e.target.value))}
                    className={styles.snrSlider}
                  />
                </div>
              )}
            </div>
          </div>

          {!hasData ? (
            <div className={styles.emptyContainer}>
              {state.language === 'en'
                ? `Lack of Topic data: setpoint (${currentConfig.setpointTopic}) or actual (${currentConfig.actualTopic})`
                : `此 ULog 缺少分析所需的主題：期望值 (${currentConfig.setpointTopic}) 或實測值 (${currentConfig.actualTopic})`}
            </div>
          ) : (
            <div className={styles.chartsStack}>
              {/* 1. 原始數據對齊 */}
              <div className={styles.chartBlock}>
                <div className={styles.chartBlockHeader}>
                  <span>📈 {state.language === 'en' ? 'Time-Domain Alignment (Setpoint vs Actual)' : '時域對齊比較圖 (期望值 vs 實測值)'}</span>
                  <span className={styles.staticLegend} aria-label="Time-domain legend">
                    <span className={styles.legendItem}><span className={`${styles.legendLine} ${styles.legendSetpoint}`} />Setpoint</span>
                    <span className={styles.legendItem}><span className={`${styles.legendLine} ${styles.legendFeedback}`} />Feedback</span>
                  </span>
                </div>
                <div className={styles.chartWrapper}>
                  {isCalculating && (
                    <div className={styles.chartOverlay}>
                      <div style={{ color: '#38bdf8', fontSize: '12px', fontWeight: 'bold' }}>{state.language === 'en' ? '⚡ Aligning signals...' : '⚡ 正在對齊時序數據...'}</div>
                    </div>
                  )}
                  <div ref={containerRef} className={styles.chartArea} />
                </div>
              </div>

              {/* 2. 階躍響應 */}
              <div className={styles.chartBlock}>
                <div className={styles.chartBlockHeader}>
                  <span>🎯 {analysisMode === 'wiener'
                    ? (state.language === 'en' ? 'Estimated Step Response (Wiener Deconvolution)' : '估算之階躍響應 (維納反褶積法)')
                    : (state.language === 'en' ? 'Normalized Step Response Envelope' : '正規化階躍響應包絡圖')}</span>
                  <span className={styles.staticLegend} aria-label="Step response legend">
                    <span className={styles.legendItem}><span className={`${styles.legendLine} ${styles.legendStep}`} />{analysisMode === 'wiener' ? 'Step Response' : 'Average Step Response'}</span>
                    <span className={styles.legendItem}><span className={`${styles.legendLine} ${styles.legendTarget}`} />Target (1.0)</span>
                    {analysisMode === 'window' && (
                      <span className={styles.legendItem}><span className={`${styles.legendLine} ${styles.legendIndividual}`} />Individual Steps</span>
                    )}
                  </span>
                </div>
                {stepChartSummary && (
                  <div
                    className={stepChartSummary.exceededDefaultRange ? styles.stepRangeWarning : styles.stepSummary}
                    role={stepChartSummary.exceededDefaultRange ? 'alert' : undefined}
                  >
                    {stepChartSummary.exceededDefaultRange
                      ? `⚠ Curve exceeded default chart range [-0.2, 1.8]; Y axis expanded to [${stepChartSummary.yMin.toFixed(1)}, ${stepChartSummary.yMax.toFixed(1)}]. Peak ${stepChartSummary.peak.toFixed(3)} · Settling ${stepChartSummary.settling.toFixed(3)} — treat this estimate with caution.`
                      : `Peak ${stepChartSummary.peak.toFixed(3)} · Settling ${stepChartSummary.settling.toFixed(3)}`}
                  </div>
                )}
                {analysisMode === 'wiener' && wienerInfo && (wienerInfo.windowCount > 0 || tolerancesRelaxed) && (
                  <div style={{ fontSize: '11px', color: tolerancesRelaxed ? '#fbbf24' : '#38bdf8', padding: '4px 8px' }}>
                    {wienerInfo.windowCount > 0
                      ? `flight-review-rs port · ${wienerInfo.windowCount} qualified windows · ${wienerInfo.sampleRateHz.toFixed(0)} Hz`
                      : 'flight-review-rs port · no qualified windows'}
                    {tolerancesRelaxed
                      ? ` · ⚠ relaxed tolerances (Exc ${excitationTolerance}, Win ${WIENER_WINDOW_STEPS[windowStepIdx].label}, Min ${minSampleRateHz}Hz; defaults Exc 0, Win 1s, Min 50Hz)`
                      : ''}
                  </div>
                )}
                <div className={styles.chartWrapper}>
                  {isCalculating && (
                    <div className={styles.chartOverlay}>
                      <div style={{ color: '#38bdf8', fontSize: '12px', fontWeight: 'bold' }}>{state.language === 'en' ? '⚡ Extracting steps...' : '⚡ 正在提取階躍響應...'}</div>
                    </div>
                  )}
                  {metrics && !metrics.hasSteps && (
                    <div className={`${styles.chartOverlay} ${styles.unavailableOverlay}`}>
                      <div className={styles.unavailableText}>
                        {analysisMode === 'wiener' && wienerInfo?.unavailableReason
                          ? wienerInfo.unavailableReason
                          : state.language === 'en' ? 'No clear step inputs detected in this range' : '在此時間區間內未偵測到顯著的階躍指令'}
                      </div>
                    </div>
                  )}
                  <div ref={stepContainerRef} className={styles.chartArea} />
                </div>
              </div>

              {/* 3. 頻譜強度對比 (FFT) */}
              {fftData && (
                <div className={styles.chartBlock}>
                  <div className={styles.chartBlockHeader}>
                    📊 {state.language === 'en' ? 'FFT Power Spectrum (Setpoint vs Feedback)' : '頻譜能量強度對比圖 (期望值 vs 實測值)'}
                  </div>
                  <div className={styles.chartWrapper}>
                    {isCalculating && (
                      <div className={styles.chartOverlay}>
                        <div style={{ color: '#38bdf8', fontSize: '12px', fontWeight: 'bold' }}>{state.language === 'en' ? '⚡ Calculating FFT...' : '⚡ 正在計算頻譜能量...'}</div>
                      </div>
                    )}
                    <div ref={fftContainerRef} className={styles.chartArea} />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 右側評估指標面板 */}
        <div className={styles.metricsSection}>
          <div className={styles.sectionTitle}>
            {state.language === 'en' ? '📊 Tracking Report' : '📊 追隨分析報告'}
          </div>

          {metrics ? (
            <div className={styles.reportCard}>
              <div className={styles.metricRow}>
                <span className={styles.metricKey}>{state.language === 'en' ? 'Tracking Rating' : '追隨判定'}</span>
                <span className={styles.metricVal} style={{ color: metrics.ratingColor, fontWeight: 'bold' }}>
                  {metrics.rating}
                </span>
              </div>
              
              <div className={styles.divider} />
              
              <div className={styles.metricRow}>
                <span className={styles.metricKey}>{state.language === 'en' ? 'Root Mean Square Error (RMSE)' : '均方根誤差 (RMSE)'}</span>
                <span className={styles.metricVal} style={{ fontFamily: 'JetBrains Mono, monospace' }}>
                  {metrics.rmse.toFixed(4)}
                </span>
              </div>

              <div className={styles.metricRow}>
                <span className={styles.metricKey}>{state.language === 'en' ? 'Correlation Coeff (R)' : '皮爾森相關係數 (R)'}</span>
                <span className={styles.metricVal} style={{ fontFamily: 'JetBrains Mono, monospace', color: metrics.corr >= 0.85 ? '#10b981' : '#f59e0b' }}>
                  {metrics.corr.toFixed(4)}
                </span>
              </div>

              <div className={styles.metricRow}>
                <span className={styles.metricKey}>{state.language === 'en' ? 'Phase Lag' : '相位延遲 (Lag)'}</span>
                <span className={styles.metricVal} style={{ fontFamily: 'JetBrains Mono, monospace', color: Math.abs(metrics.lagMs) > 60 ? '#ef4444' : '#e2e8f0' }}>
                  {metrics.lagMs.toFixed(1)} ms
                </span>
              </div>

              {metrics.computedRange && (
                <div className={styles.reportTimeRange}>
                  {state.language === 'en' ? 'Analysis Window:' : '分析範圍:'} {metrics.computedRange.startS.toFixed(1)}s - {metrics.computedRange.endS.toFixed(1)}s
                </div>
              )}

              {/* 簡單診斷建議 */}
              <div className={styles.diagnosisBox}>
                <div className={styles.diagnosisTitle}>
                  💡 {state.language === 'en' ? 'Diagnostics & Suggestion' : '診斷與建議'}
                </div>
                <div className={styles.diagnosisContent}>
                  {metrics.lagMs > 50 ? (
                    state.language === 'en'
                      ? 'Significant phase lag detected. Consider increasing derivative gain (D) or increasing EKF/controller rates.'
                      : '偵測到顯著的相位延遲。可能原因為 PID 中的 D 項過低，或濾波器截止頻率設置過低。建議增強 D 增益或微調濾波器。'
                  ) : metrics.corr < 0.80 ? (
                    state.language === 'en'
                      ? 'Low correlation. The controller is not following setpoints. Check for physical axis binding, low proportional gain (P), or actuator saturation.'
                      : '追隨動態相關度偏低。控制器未能緊密跟隨期望指令。請檢查是否存在結構卡阻、P 增益過低、或是馬達輸出已達上限飽和。'
                  ) : (
                    state.language === 'en'
                      ? 'The PID tracking looks well-tuned. Steady dynamic follow and negligible delay.'
                      : 'PID 追隨性能極佳，動態追隨緊密且幾乎沒有可視延遲。控制參數設置非常理想。'
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className={styles.noReportHint}>
              {state.language === 'en'
                ? 'Select a zoom range on the chart to generate report'
                : '對齊計算完畢後將在此區間生成追隨數據報告'}
            </div>
          )}
        </div>
      </div>

      {errorMsg && <div className={styles.error}>{errorMsg}</div>}
    </div>
  );
}
