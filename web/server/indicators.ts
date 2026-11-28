/**
 * Pure technical indicators ported identically from SahamYar Python backend
 * (backend/app/analysis/indicators.py & advanced_indicators.py).
 * Unavailable values are represented by null.
 */

export function sma(values: number[], period: number): (number | null)[] {
  if (!Number.isInteger(period) || period < 1) {
    throw new Error('period must be a positive integer');
  }
  const result: (number | null)[] = new Array(values.length).fill(null);
  if (values.length < period) return result;

  let windowSum = 0;
  for (let i = 0; i < period; i++) {
    windowSum += values[i];
  }
  result[period - 1] = windowSum / period;

  for (let i = period; i < values.length; i++) {
    windowSum += values[i] - values[i - period];
    result[i] = windowSum / period;
  }
  return result;
}

export function ema(values: number[], period: number): (number | null)[] {
  if (!Number.isInteger(period) || period < 1) {
    throw new Error('period must be a positive integer');
  }
  const result: (number | null)[] = new Array(values.length).fill(null);
  if (values.length < period) return result;

  const multiplier = 2 / (period + 1);
  let previous = 0;
  for (let i = 0; i < period; i++) {
    previous += values[i];
  }
  previous /= period;
  result[period - 1] = previous;

  for (let i = period; i < values.length; i++) {
    previous = (values[i] - previous) * multiplier + previous;
    result[i] = previous;
  }
  return result;
}

export function rsi(values: number[], period = 14): (number | null)[] {
  if (!Number.isInteger(period) || period < 1) {
    throw new Error('period must be a positive integer');
  }
  const result: (number | null)[] = new Array(values.length).fill(null);
  if (values.length <= period) return result;

  const gains: number[] = [];
  const losses: number[] = [];
  for (let i = 1; i < values.length; i++) {
    const diff = values[i] - values[i - 1];
    gains.push(Math.max(diff, 0));
    losses.push(Math.max(-diff, 0));
  }

  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 0; i < period; i++) {
    avgGain += gains[i];
    avgLoss += losses[i];
  }
  avgGain /= period;
  avgLoss /= period;

  const calcValue = (gain: number, loss: number): number => {
    if (gain === 0 && loss === 0) return 50.0;
    if (loss === 0) return 100.0;
    if (gain === 0) return 0.0;
    return 100 - 100 / (1 + gain / loss);
  };

  result[period] = calcValue(avgGain, avgLoss);

  for (let i = period + 1; i < values.length; i++) {
    const idx = i - 1;
    avgGain = (avgGain * (period - 1) + gains[idx]) / period;
    avgLoss = (avgLoss * (period - 1) + losses[idx]) / period;
    result[i] = calcValue(avgGain, avgLoss);
  }
  return result;
}

export function macd(
  values: number[],
  fastPeriod = 12,
  slowPeriod = 26,
  signalPeriod = 9,
): {
  macd: (number | null)[];
  signal: (number | null)[];
  histogram: (number | null)[];
} {
  if (fastPeriod >= slowPeriod) {
    throw new Error('fastPeriod must be smaller than slowPeriod');
  }
  const fastEma = ema(values, fastPeriod);
  const slowEma = ema(values, slowPeriod);
  const macdLine: (number | null)[] = new Array(values.length).fill(null);

  for (let i = 0; i < values.length; i++) {
    const f = fastEma[i];
    const s = slowEma[i];
    if (f !== null && s !== null) {
      macdLine[i] = f - s;
    }
  }

  const validMacd = macdLine.filter((v): v is number => v !== null);
  const signalValues = ema(validMacd, signalPeriod);
  const signalLine: (number | null)[] = new Array(values.length).fill(null);
  const histogram: (number | null)[] = new Array(values.length).fill(null);

  const startIndex = slowPeriod - 1;
  for (let i = 0; i < signalValues.length; i++) {
    const targetIdx = startIndex + i;
    const sig = signalValues[i];
    signalLine[targetIdx] = sig;
    const m = macdLine[targetIdx];
    if (sig !== null && m !== null) {
      histogram[targetIdx] = m - sig;
    }
  }

  return { macd: macdLine, signal: signalLine, histogram };
}

function smaOptional(values: (number | null)[], period: number): (number | null)[] {
  const result: (number | null)[] = new Array(values.length).fill(null);
  for (let i = period - 1; i < values.length; i++) {
    const window = values.slice(i - period + 1, i + 1);
    if (window.every((v): v is number => v !== null)) {
      result[i] = window.reduce((acc, v) => acc + v, 0) / period;
    }
  }
  return result;
}

export function bollingerBands(
  values: number[],
  period = 20,
  stddev = 2.0,
): {
  upper: (number | null)[];
  middle: (number | null)[];
  lower: (number | null)[];
} {
  const middle = smaOptional(values, period);
  const upper: (number | null)[] = new Array(values.length).fill(null);
  const lower: (number | null)[] = new Array(values.length).fill(null);

  for (let i = period - 1; i < values.length; i++) {
    const mean = middle[i];
    if (mean === null) continue;
    let sumSq = 0;
    for (let j = i - period + 1; j <= i; j++) {
      sumSq += (values[j] - mean) ** 2;
    }
    const deviation = Math.sqrt(sumSq / period);
    upper[i] = mean + stddev * deviation;
    lower[i] = mean - stddev * deviation;
  }

  return { upper, middle, lower };
}

export function atr(
  high: number[],
  low: number[],
  close: number[],
  period = 14,
): (number | null)[] {
  const result: (number | null)[] = new Array(close.length).fill(null);
  if (close.length <= period) return result;

  const trueRanges: number[] = new Array(close.length).fill(0);
  for (let i = 1; i < close.length; i++) {
    trueRanges[i] = Math.max(
      high[i] - low[i],
      Math.abs(high[i] - close[i - 1]),
      Math.abs(low[i] - close[i - 1]),
    );
  }

  let sumTr = 0;
  for (let i = 1; i <= period; i++) {
    sumTr += trueRanges[i];
  }
  let currentAtr = sumTr / period;
  result[period] = currentAtr;

  for (let i = period + 1; i < close.length; i++) {
    currentAtr = (currentAtr * (period - 1) + trueRanges[i]) / period;
    result[i] = currentAtr;
  }

  return result;
}

export function stochastic(
  high: number[],
  low: number[],
  close: number[],
  kPeriod = 14,
  dPeriod = 3,
): { k: (number | null)[]; d: (number | null)[] } {
  const kValues: (number | null)[] = new Array(close.length).fill(null);
  for (let i = kPeriod - 1; i < close.length; i++) {
    let highest = -Infinity;
    let lowest = Infinity;
    for (let j = i - kPeriod + 1; j <= i; j++) {
      if (high[j] > highest) highest = high[j];
      if (low[j] < lowest) lowest = low[j];
    }
    const range = highest - lowest;
    if (range === 0) {
      kValues[i] = 50.0;
    } else {
      kValues[i] = ((close[i] - lowest) / range) * 100.0;
    }
  }
  const dValues = smaOptional(kValues, dPeriod);
  return { k: kValues, d: dValues };
}

export function obv(close: number[], volume: number[]): number[] {
  if (close.length === 0) return [];
  const result: number[] = [0.0];
  for (let i = 1; i < close.length; i++) {
    if (close[i] > close[i - 1]) {
      result.push(result[result.length - 1] + volume[i]);
    } else if (close[i] < close[i - 1]) {
      result.push(result[result.length - 1] - volume[i]);
    } else {
      result.push(result[result.length - 1]);
    }
  }
  return result;
}

export function volumeSma(volume: number[], period = 20): (number | null)[] {
  return smaOptional(volume, period);
}

export function volumeRatio(volume: number[], period = 20): (number | null)[] {
  const result: (number | null)[] = new Array(volume.length).fill(null);
  for (let i = period; i < volume.length; i++) {
    let prevSum = 0;
    for (let j = i - period; j < i; j++) {
      prevSum += volume[j];
    }
    const avg = prevSum / period;
    if (avg > 0) {
      result[i] = volume[i] / avg;
    }
  }
  return result;
}

export interface DailyPriceRow {
  date: number;
  change: number | null;
  closing_price: number | null;
  last_price: number | null;
  first_price: number | null;
  min_price: number | null;
  max_price: number | null;
  yesterday_price: number | null;
  trade_count: number | null;
  volume: number | null;
  value: number | null;
}

function validPositiveNumber(val: unknown): number | null {
  if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0) return null;
  return val;
}

function validNonNegativeNumber(val: unknown): number | null {
  if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) return null;
  return val;
}

function lastOrNull<T>(arr: (T | null)[]): T | null {
  return arr.length > 0 ? arr[arr.length - 1] : null;
}

export function computeStockAnalysis(
  insCode: string,
  history: DailyPriceRow[],
  codalSummary?: { available: boolean; count: number; message?: string },
) {
  const sorted = [...history].sort((a, b) => a.date - b.date);

  const validRecords: { date: number; price: number }[] = [];
  for (const item of sorted) {
    const p = validPositiveNumber(item.closing_price);
    if (p !== null) {
      validRecords.push({ date: item.date, price: p });
    }
  }

  const dates = validRecords.map((r) => r.date);
  const prices = validRecords.map((r) => r.price);

  // Latest contiguous valid suffix for Bollinger Bands
  const bollingerPrices: number[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = validPositiveNumber(sorted[i].closing_price);
    if (p === null) break;
    bollingerPrices.push(p);
  }
  bollingerPrices.reverse();

  // Latest contiguous valid OHLC suffix for ATR & Stochastic
  const ohlcRecords: { high: number; low: number; close: number }[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const row = sorted[i];
    const close = validPositiveNumber(row.closing_price);
    const high = validPositiveNumber(row.max_price);
    const low = validPositiveNumber(row.min_price);
    if (close === null || high === null || low === null || high < low || close < low || close > high) {
      break;
    }
    ohlcRecords.push({ high, low, close });
  }
  ohlcRecords.reverse();

  // Latest contiguous valid close+volume suffix
  const volumeRecords: { close: number; volume: number }[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const row = sorted[i];
    const close = validPositiveNumber(row.closing_price);
    const vol = validNonNegativeNumber(row.volume);
    if (close === null || vol === null) break;
    volumeRecords.push({ close, volume: vol });
  }
  volumeRecords.reverse();

  const sma20Series = sma(prices, 20);
  const sma50Series = sma(prices, 50);
  const sma200Series = sma(prices, 200);
  const ema12Series = ema(prices, 12);
  const ema26Series = ema(prices, 26);
  const rsi14Series = rsi(prices, 14);
  const macdResult = macd(prices, 12, 26, 9);
  const bands = bollingerBands(bollingerPrices, 20, 2.0);
  const atrResult = atr(
    ohlcRecords.map((r) => r.high),
    ohlcRecords.map((r) => r.low),
    ohlcRecords.map((r) => r.close),
    14,
  );
  const stochResult = stochastic(
    ohlcRecords.map((r) => r.high),
    ohlcRecords.map((r) => r.low),
    ohlcRecords.map((r) => r.close),
    14,
    3,
  );
  const obvResult = obv(
    volumeRecords.map((r) => r.close),
    volumeRecords.map((r) => r.volume),
  );
  const volSma20 = volumeSma(volumeRecords.map((r) => r.volume), 20);
  const volRatio20 = volumeRatio(volumeRecords.map((r) => r.volume), 20);

  const technicalValues = [
    lastOrNull(sma20Series),
    lastOrNull(sma50Series),
    lastOrNull(sma200Series),
    lastOrNull(ema12Series),
    lastOrNull(ema26Series),
    lastOrNull(rsi14Series),
    lastOrNull(macdResult.macd),
    lastOrNull(macdResult.signal),
    lastOrNull(macdResult.histogram),
    lastOrNull(bands.upper),
    lastOrNull(bands.middle),
    lastOrNull(bands.lower),
    lastOrNull(atrResult),
    lastOrNull(stochResult.k),
    lastOrNull(stochResult.d),
    lastOrNull(obvResult),
    lastOrNull(volSma20),
    lastOrNull(volRatio20),
  ];

  const hasTechnicalData = technicalValues.some((v) => v !== null);
  const latestDate = dates.length > 0 ? dates[dates.length - 1] : null;
  const retrievedAt = new Date().toISOString();

  // Technical signal observation (descriptive only, NOT a trade recommendation)
  const latestClose = prices.length > 0 ? prices[prices.length - 1] : null;
  const latestRsi = lastOrNull(rsi14Series);
  const latestMacdHist = lastOrNull(macdResult.histogram);
  const latestSma20 = lastOrNull(sma20Series);
  const latestSma50 = lastOrNull(sma50Series);

  const observations: string[] = [];
  if (latestClose !== null && latestSma20 !== null) {
    observations.push(
      latestClose >= latestSma20
        ? 'قیمت پایانی بالاتر از میانگین متحرک ۲۰ روزه قرار دارد.'
        : 'قیمت پایانی پایین‌تر از میانگین متحرک ۲۰ روزه قرار دارد.',
    );
  }
  if (latestSma20 !== null && latestSma50 !== null) {
    observations.push(
      latestSma20 >= latestSma50
        ? 'میانگین متحرک ۲۰ روزه بالای میانگین ۵۰ روزه است (روند کوتاه‌مدت صعودی‌تر از میان‌مدت).'
        : 'میانگین متحرک ۲۰ روزه پایین‌تر از میانگین ۵۰ روزه است.',
    );
  }
  if (latestRsi !== null) {
    if (latestRsi >= 70) {
      observations.push(`شاخص RSI (${latestRsi.toFixed(1)}) در محدوده اشباع خرید (بالای ۷۰) قرار دارد.`);
    } else if (latestRsi <= 30) {
      observations.push(`شاخص RSI (${latestRsi.toFixed(1)}) در محدوده اشباع فروش (زیر ۳۰) قرار دارد.`);
    } else {
      observations.push(`شاخص RSI (${latestRsi.toFixed(1)}) در محدوده خنثی قرار دارد.`);
    }
  }
  if (latestMacdHist !== null) {
    observations.push(
      latestMacdHist > 0
        ? 'هیستوگرام مکدی (MACD) مثبت است (مومنتوم صعودی).'
        : 'هیستوگرام مکدی (MACD) منفی است (مومنتوم نزولی).',
    );
  }

  return {
    source: 'TSETMC',
    ins_code: insCode,
    count: prices.length,
    latest_date: latestDate,
    indicators: {
      sma: {
        '20': lastOrNull(sma20Series),
        '50': lastOrNull(sma50Series),
        '200': lastOrNull(sma200Series),
      },
      ema: {
        '12': lastOrNull(ema12Series),
        '26': lastOrNull(ema26Series),
      },
      rsi: { '14': lastOrNull(rsi14Series) },
      macd: {
        line: lastOrNull(macdResult.macd),
        signal: lastOrNull(macdResult.signal),
        histogram: lastOrNull(macdResult.histogram),
      },
      advanced: {
        bollinger_bands: {
          '20': {
            upper: lastOrNull(bands.upper),
            middle: lastOrNull(bands.middle),
            lower: lastOrNull(bands.lower),
          },
        },
        atr: { '14': lastOrNull(atrResult) },
        stochastic: {
          '14': {
            k: lastOrNull(stochResult.k),
            d: lastOrNull(stochResult.d),
          },
        },
        obv: lastOrNull(obvResult),
        volume_sma: { '20': lastOrNull(volSma20) },
        volume_ratio: { '20': lastOrNull(volRatio20) },
      },
    },
    series: {
      dates,
      closes: prices,
      sma20: sma20Series,
      sma50: sma50Series,
      rsi14: rsi14Series,
      macd: macdResult.macd,
      macd_signal: macdResult.signal,
      macd_histogram: macdResult.histogram,
    },
    technical_observations: observations,
    retrieved_at: retrievedAt,
    analysis_status: hasTechnicalData ? 'PARTIAL' : 'INSUFFICIENT_DATA',
    recommendation: {
      action: 'INSUFFICIENT_DATA',
      confidence: null,
      reason: 'برای ارائه پیشنهاد معتبر، داده بنیادی کامل، اقتصاد کلان ایران، ریسک‌های سیاسی و بازارهای جهانی نیز لازم است.',
    },
    layers: {
      stock: {
        status: hasTechnicalData ? 'PARTIAL' : 'INSUFFICIENT_DATA',
        technical: {
          status: hasTechnicalData ? 'AVAILABLE' : 'INSUFFICIENT_DATA',
          source: 'TSETMC',
          latest_date: latestDate,
          retrieved_at: retrievedAt,
        },
        fundamental: {
          status: codalSummary?.available ? 'PARTIAL' : 'UNAVAILABLE',
          source: codalSummary?.available ? 'CODAL' : null,
          retrieved_at: codalSummary?.available ? retrievedAt : null,
          data: codalSummary?.available ? { reports_count: codalSummary.count } : null,
          message:
            codalSummary?.message ??
            'اطلاعیه‌های کدال برای بررسی صورت‌های مالی موجود است، اما موتور نسبت‌های بنیادی چنددوره‌ای هنوز متصل نشده است.',
        },
      },
      iran_economy: {
        status: 'UNAVAILABLE',
        source: null,
        retrieved_at: null,
        data: null,
        message: 'منابع معتبر داده‌های اقتصاد کلان ایران هنوز متصل نشده‌اند.',
      },
      geopolitical: {
        status: 'UNAVAILABLE',
        source: null,
        retrieved_at: null,
        data: null,
        message: 'منابع معتبر اخبار و ریسک‌های سیاسی هنوز متصل نشده‌اند.',
      },
      global_markets: {
        status: 'UNAVAILABLE',
        source: null,
        retrieved_at: null,
        data: null,
        message: 'منابع معتبر بازارهای جهانی (کامودیتی و ارز) هنوز متصل نشده‌اند.',
      },
    },
  };
}
