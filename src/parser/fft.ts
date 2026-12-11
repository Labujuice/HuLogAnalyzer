/**
 * FFT (快速傅立葉變換) 數值計算模組
 * 
 * 包含：去直流分量 (De-trending)、漢寧窗 (Hanning Window) 加窗處理、
 * 迭代式 Cooley-Tukey Radix-2 FFT、與振幅頻譜計算。
 */

/**
 * 尋找小於或等於給定長度的最大 2 的冪次方 (Radix-2 FFT 點數)
 */
export function largestPowerOfTwo(n: number): number {
  if (n < 2) return 0;
  let p = 1;
  while (p * 2 <= n) {
    p *= 2;
  }
  return p;
}

/**
 * 判斷是否為 2 的冪次方
 */
export function isPowerOfTwo(n: number): boolean {
  return n > 0 && (n & (n - 1)) === 0;
}

/**
 * 去直流分量 (De-trending)：減去訊號平均值以移除 0Hz 附近的直流偏置
 */
export function detrend(data: Float32Array): Float32Array {
  const n = data.length;
  if (n === 0) return data;
  
  let sum = 0;
  for (let i = 0; i < n; i++) {
    sum += data[i];
  }
  const mean = sum / n;

  const result = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    result[i] = data[i] - mean;
  }
  return result;
}

/**
 * 加漢寧窗 (Hanning Window)：降低頻譜洩漏，平滑化邊界訊號
 */
export function applyHanningWindow(data: Float32Array): Float32Array {
  const n = data.length;
  const result = new Float32Array(n);
  if (n <= 1) return result;

  for (let i = 0; i < n; i++) {
    // w_i = 0.5 * (1 - cos(2 * pi * i / (n - 1)))
    const w = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1)));
    result[i] = data[i] * w;
  }
  return result;
}

/**
 * 位元反轉排列 (Bit Reversal Permutation)
 * 將陣列重排以供 Cooley-Tukey 原地 (In-place) 運算
 */
function bitReversePermutation(real: Float32Array, imag: Float32Array) {
  const n = real.length;
  let j = 0;
  for (let i = 0; i < n; i++) {
    if (i < j) {
      // 交換 real
      const tempReal = real[i];
      real[i] = real[j];
      real[j] = tempReal;
      // 交換 imag
      const tempImag = imag[i];
      imag[i] = imag[j];
      imag[j] = tempImag;
    }
    let bit = n >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
  }
}

/**
 * 原地 (In-place) 複數快速傅立葉變換 (Cooley-Tukey Radix-2 FFT)
 * @param real 實部陣列 (長度必須為 2 的冪次方)
 * @param imag 虛部陣列 (長度與實部相同)
 */
export function complexFFT(real: Float32Array, imag: Float32Array): void {
  const n = real.length;
  if (!isPowerOfTwo(n)) {
    throw new Error('FFT 長度必須是 2 的冪次方');
  }

  // 1. 重排輸入訊號
  bitReversePermutation(real, imag);

  // 2. 迭代蝶形運算 (Butterfly stages)
  // 預先計算旋轉因子 (Twiddle Factors) 提昇性能
  for (let size = 2; size <= n; size *= 2) {
    const half = size >> 1;
    const tabReal = Math.cos((2 * Math.PI) / size);
    const tabImag = -Math.sin((2 * Math.PI) / size); // -sin 代表向前變換 FFT

    for (let i = 0; i < n; i += size) {
      let wr = 1.0;
      let wi = 0.0;
      for (let j = 0; j < half; j++) {
        const a = i + j;
        const b = i + j + half;

        // t = w * data[b]
        const tr = wr * real[b] - wi * imag[b];
        const ti = wr * imag[b] + wi * real[b];

        // data[b] = data[a] - t
        real[b] = real[a] - tr;
        imag[b] = imag[a] - ti;

        // data[a] = data[a] + t
        real[a] = real[a] + tr;
        imag[a] = imag[a] + ti;

        // w = w * twiddle
        const nextWr = wr * tabReal - wi * tabImag;
        const nextWi = wr * tabImag + wi * tabReal;
        wr = nextWr;
        wi = nextWi;
      }
    }
  }
}

/**
 * 計算實數訊號的單邊幅值頻譜 (Single-Sided Amplitude Spectrum)
 * @param timeData 時域實數數據
 * @param sampleRate 採樣頻率 (Hz)
 * @returns frequencies: 頻率軸 (Hz) 陣列, amplitudes: 頻譜幅值陣列
 */
export function computeFFTAmplitude(
  timeData: Float32Array,
  sampleRate: number
): { frequencies: Float64Array; amplitudes: Float32Array } {
  const rawN = timeData.length;
  const n = largestPowerOfTwo(rawN);

  if (n < 4) {
    return {
      frequencies: new Float64Array(0),
      amplitudes: new Float32Array(0),
    };
  }

  // 截斷資料至 2 的冪次方，避免 zero-padding 的頻譜人造失真
  let subData = timeData.subarray(0, n);
  
  // 1. 直流分量消除 (De-trend)
  subData = detrend(subData);

  // 2. 加漢寧窗 (Hanning Window)
  subData = applyHanningWindow(subData);

  // 3. 準備實部與虛部
  const real = new Float32Array(subData);
  const imag = new Float32Array(n); // 初始為零

  // 4. 進行 FFT
  complexFFT(real, imag);

  // 5. 計算單邊頻譜幅值 (0 ~ fs/2)
  const halfN = n / 2;
  const frequencies = new Float64Array(halfN);
  const amplitudes = new Float32Array(halfN);

  // 頻率軸解析度 (df = fs / n)
  const df = sampleRate / n;

  for (let k = 0; k < halfN; k++) {
    frequencies[k] = k * df;
    
    // 計算模長 |X(f)|
    const magnitude = Math.sqrt(real[k] * real[k] + imag[k] * imag[k]);
    
    // 單邊幅值：
    // 對於 k > 0，幅值為 2 * |X(f)| / n
    // 對於 k = 0，幅值為 |X(0)| / n
    if (k === 0) {
      amplitudes[k] = magnitude / n;
    } else {
      amplitudes[k] = (2 * magnitude) / n;
    }
  }

  return { frequencies, amplitudes };
}

/**
 * 通用複數 FFT / IFFT（Float64，任意長度）—— flight-review-rs 移植用
 *
 * Rust 端用 rustfft，可處理任意視窗長度（例如 100 Hz 取樣下 1 秒視窗 = 100 點），
 * 而本檔原有的 complexFFT / complexIFFT 只支援 2 的冪次方。
 * 這裡提供通用版本：2 的冪次方走 Radix-2；小長度走直接 DFT（與移植驗證時
 * 逐位元相同）；大長度（>1024，非 2 的冪次方）走 Bluestein chirp-Z，
 * 把任意長度 DFT 化為 2 的冪次方卷積，數值等價於直接 DFT 但 O(M log M)，
 * 避免窗口滑桿調大 / 整段模式時 O(N^2) 卡住 Worker。
 */
export interface ComplexSpectrum {
  real: Float64Array;
  imag: Float64Array;
}

function bitReversePermutation64(real: Float64Array, imag: Float64Array): void {
  const n = real.length;
  let j = 0;
  for (let i = 0; i < n; i++) {
    if (i < j) {
      const tempReal = real[i];
      real[i] = real[j];
      real[j] = tempReal;
      const tempImag = imag[i];
      imag[i] = imag[j];
      imag[j] = tempImag;
    }
    let bit = n >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
  }
}

function radix2Fft64(real: Float64Array, imag: Float64Array, inverse: boolean): void {
  const n = real.length;
  bitReversePermutation64(real, imag);
  for (let size = 2; size <= n; size *= 2) {
    const half = size >> 1;
    const angle = (2 * Math.PI) / size * (inverse ? 1 : -1);
    const tabReal = Math.cos(angle);
    const tabImag = Math.sin(angle);
    for (let i = 0; i < n; i += size) {
      let wr = 1.0;
      let wi = 0.0;
      for (let j = 0; j < half; j++) {
        const a = i + j;
        const b = i + j + half;
        const tr = wr * real[b] - wi * imag[b];
        const ti = wr * imag[b] + wi * real[b];
        real[b] = real[a] - tr;
        imag[b] = imag[a] - ti;
        real[a] = real[a] + tr;
        imag[a] = imag[a] + ti;
        const nextWr = wr * tabReal - wi * tabImag;
        const nextWi = wr * tabImag + wi * tabReal;
        wr = nextWr;
        wi = nextWi;
      }
    }
  }
  if (inverse) {
    for (let i = 0; i < n; i++) {
      real[i] /= n;
      imag[i] /= n;
    }
  }
}

/**
 * 直接 DFT（無縮放）。正向用 exp(-2πi kn/N)，逆向用 exp(+2πi kn/N)。
 * 僅作為任意長度的 fallback；2 的冪次方長度請用 fftComplex / ifftComplex。
 */
export function dftComplex(
  realIn: Float64Array,
  imagIn: Float64Array,
  inverse: boolean
): ComplexSpectrum {
  const n = realIn.length;
  const real = new Float64Array(n);
  const imag = new Float64Array(n);
  const sign = inverse ? 1 : -1;
  for (let k = 0; k < n; k++) {
    let re = 0;
    let im = 0;
    for (let t = 0; t < n; t++) {
      const angle = sign * 2 * Math.PI * k * t / n;
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      re += realIn[t] * c - imagIn[t] * s;
      im += realIn[t] * s + imagIn[t] * c;
    }
    real[k] = re;
    imag[k] = im;
  }
  return { real, imag };
}


/** Bluestein chirp-Z：任意長度正向 DFT，化為 2 的冪次方卷積。數值等價於 dftComplex。 */
function bluesteinFft(realIn: Float64Array, imagIn: Float64Array): ComplexSpectrum {
  const n = realIn.length;
  let m = 1;
  while (m < 2 * n - 1) m *= 2;
  const aReal = new Float64Array(m);
  const aImag = new Float64Array(m);
  const bReal = new Float64Array(m);
  const bImag = new Float64Array(m);
  // chirp: exp(-pi*i*k^2/n)；k^2 以 2n 取模避免大角度精度損失
  for (let k = 0; k < n; k++) {
    const angle = (-Math.PI * ((k * k) % (2 * n))) / n;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    aReal[k] = realIn[k] * c - imagIn[k] * s;
    aImag[k] = realIn[k] * s + imagIn[k] * c;
    // b[k] = exp(+pi*i*k^2/n)，且 b[-k] = b[k]（卷積核對稱）
    bReal[k] = c;
    bImag[k] = -s;
    if (k > 0) {
      bReal[m - k] = c;
      bImag[m - k] = -s;
    }
  }
  const fa = fftComplex(aReal, aImag);
  const fb = fftComplex(bReal, bImag);
  const convReal = new Float64Array(m);
  const convImag = new Float64Array(m);
  for (let i = 0; i < m; i++) {
    convReal[i] = fa.real[i] * fb.real[i] - fa.imag[i] * fb.imag[i];
    convImag[i] = fa.real[i] * fb.imag[i] + fa.imag[i] * fb.real[i];
  }
  const conv = ifftComplex(convReal, convImag);
  const real = new Float64Array(n);
  const imag = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const angle = (-Math.PI * ((k * k) % (2 * n))) / n;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    real[k] = conv.real[k] * c - conv.imag[k] * s;
    imag[k] = conv.real[k] * s + conv.imag[k] * c;
  }
  return { real, imag };
}

/** 通用正向 FFT（Float64）：2 的冪次方 Radix-2、大長度 Bluestein、小長度直接 DFT。 */
export function fftComplex(realIn: Float64Array, imagIn: Float64Array): ComplexSpectrum {
  const n = realIn.length;
  if (n === 0) return { real: new Float64Array(0), imag: new Float64Array(0) };
  if (isPowerOfTwo(n)) {
    const real = new Float64Array(realIn);
    const imag = new Float64Array(imagIn);
    radix2Fft64(real, imag, false);
    return { real, imag };
  }
  if (n > 1024) return bluesteinFft(realIn, imagIn);
  return dftComplex(realIn, imagIn, false);
}

/** 通用逆向 FFT（Float64，含 1/N 縮放）：2 的冪次方走 Radix-2，否則走直接 DFT。 */
export function ifftComplex(realIn: Float64Array, imagIn: Float64Array): ComplexSpectrum {
  const n = realIn.length;
  if (n === 0) return { real: new Float64Array(0), imag: new Float64Array(0) };
  if (isPowerOfTwo(n)) {
    const real = new Float64Array(realIn);
    const imag = new Float64Array(imagIn);
    radix2Fft64(real, imag, true);
    return { real, imag };
  }
  if (n > 1024) {
    // ifft(x) = conj(fft(conj(x))) / n
    const conjImag = new Float64Array(n);
    for (let i = 0; i < n; i++) conjImag[i] = -imagIn[i];
    const fwd = bluesteinFft(realIn, conjImag);
    for (let i = 0; i < n; i++) {
      fwd.real[i] /= n;
      fwd.imag[i] = -fwd.imag[i] / n;
    }
    return fwd;
  }
  const { real, imag } = dftComplex(realIn, imagIn, true);
  for (let i = 0; i < n; i++) {
    real[i] /= n;
    imag[i] /= n;
  }
  return { real, imag };
}

/**
 * 原地 (In-place) 複數快速傅立葉逆變換 (Cooley-Tukey Radix-2 IFFT)
 * @param real 實部陣列 (長度必須為 2 的冪次方)
 * @param imag 虛部陣列 (長度與實部相同)
 */
export function complexIFFT(real: Float32Array, imag: Float32Array): void {
  const n = real.length;
  if (!isPowerOfTwo(n)) {
    throw new Error('IFFT 長度必須是 2 的冪次方');
  }

  // 1. 重排輸入訊號
  bitReversePermutation(real, imag);

  // 2. 迭代蝶形運算
  for (let size = 2; size <= n; size *= 2) {
    const half = size >> 1;
    const tabReal = Math.cos((2 * Math.PI) / size);
    const tabImag = Math.sin((2 * Math.PI) / size); // +sin 代表逆變換 IFFT

    for (let i = 0; i < n; i += size) {
      let wr = 1.0;
      let wi = 0.0;
      for (let j = 0; j < half; j++) {
        const a = i + j;
        const b = i + j + half;

        const tr = wr * real[b] - wi * imag[b];
        const ti = wr * imag[b] + wi * real[b];

        real[b] = real[a] - tr;
        imag[b] = imag[a] - ti;

        real[a] = real[a] + tr;
        imag[a] = imag[a] + ti;

        const nextWr = wr * tabReal - wi * tabImag;
        const nextWi = wr * tabImag + wi * tabReal;
        wr = nextWr;
        wi = nextWi;
      }
    }
  }

  // 3. 除以 N
  for (let i = 0; i < n; i++) {
    real[i] /= n;
    imag[i] /= n;
  }
}

