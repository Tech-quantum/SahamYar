import { TsetmcClient } from './tsetmc';

export type RegimeCalibrationProfile = 'conservative' | 'standard' | 'sensitive';

export interface RegimeThresholds {
  strongOvMin: number;
  strongEqMin: number;
  fragileDivMax: number;
  crisisOvMax: number;
  bearOvMax: number;
}

export const CALIBRATION_PROFILES: Record<
  RegimeCalibrationProfile,
  {
    label: string;
    description: string;
    thresholds: RegimeThresholds;
  }
> = {
  conservative: {
    label: 'محافظه‌کارانه (آستانه سخت‌گیرانه)',
    description: 'نیازمند رشد قوی‌تر شاخص‌ها برای رژیم صعودی و حساسیت بالاتر به افت برای هشدار بحران',
    thresholds: {
      strongOvMin: 0.65,
      strongEqMin: 0.5,
      fragileDivMax: 0.35,
      crisisOvMax: -1.7,
      bearOvMax: -0.25,
    },
  },
  standard: {
    label: 'استاندارد فعلی (کالیبراسیون پایه)',
    description: 'تعادل میان شناسایی روندهای صعودی باکیفیت و پرهیز از هشدارهای کاذب روزانه',
    thresholds: {
      strongOvMin: 0.45,
      strongEqMin: 0.35,
      fragileDivMax: 0.45,
      crisisOvMax: -2.0,
      bearOvMax: -0.35,
    },
  },
  sensitive: {
    label: 'حساس (آستانه ملایم‌تر)',
    description: 'واکنش سریع‌تر به شروع موج‌های صعودی و آستانه سخت‌تر برای اعلام وضعیت بحرانی',
    thresholds: {
      strongOvMin: 0.3,
      strongEqMin: 0.2,
      fragileDivMax: 0.6,
      crisisOvMax: -2.4,
      bearOvMax: -0.5,
    },
  },
};

export interface RegimeBacktestBucket {
  regime_label: string;
  days_count: number;
  forward_5d_sample_count: number;
  forward_10d_sample_count: number;
  share_percent: number;
  avg_day_return_pct: number;
  forward_5d_avg_pct: number | null;
  forward_10d_avg_pct: number | null;
  forward_5d_positive_rate_pct: number | null;
  worst_10d_forward_decline_pct: number | null;
}

export interface CalibrationSensitivityRow {
  profile_key: RegimeCalibrationProfile;
  profile_name: string;
  strong_bull_days: number;
  fragile_bull_days: number;
  bear_or_crisis_days: number;
  strong_vs_fragile_5d_spread_pct: number | null;
  crisis_next_5d_continuation_pct: number | null;
  false_alarm_rate_pct: number | null;
  missed_shock_rate_pct: number | null;
}

export interface RegimeStabilityMetrics {
  total_periods: number;
  median_duration_days: number;
  single_day_periods: number;
  single_day_periods_pct: number;
  up_to_two_day_periods: number;
  up_to_two_day_periods_pct: number;
  longest_duration_days: number;
  quick_reversals: number;
  quick_reversals_pct: number;
}

export interface RegimeConfirmationComparison {
  confirmation_days: 2 | 3;
  transitions_count: number;
  average_regime_duration_days: number;
  stability: RegimeStabilityMetrics;
  bear_warning_days_evaluated: number;
  false_alarm_rate_pct: number | null;
  shock_events_evaluated: number;
  missed_shock_rate_pct: number | null;
  strong_bull_days: number;
  fragile_bull_days: number;
  crisis_days: number;
  strong_bull_forward_5d_sample_count: number;
  fragile_bull_forward_5d_sample_count: number;
  crisis_forward_5d_sample_count: number;
  strong_bull_forward_5d_avg_pct: number | null;
  fragile_bull_forward_5d_avg_pct: number | null;
  strong_vs_fragile_5d_spread_pct: number | null;
  crisis_next_5d_continuation_pct: number | null;
}

export interface RegimeBacktestResponse {
  source: string;
  evaluated_at: string;
  sample_days: number;
  date_range: {
    from: number | null;
    to: number | null;
  };
  methodology_note: string;
  regime_breakdown: RegimeBacktestBucket[];
  transitions_count: number;
  average_regime_duration_days: number;
  stability: RegimeStabilityMetrics;
  confirmation_comparison: RegimeConfirmationComparison[];
  error_metrics: {
    bear_warning_days_evaluated: number;
    false_alarm_rate_pct: number | null;
    shock_events_evaluated: number;
    missed_shock_rate_pct: number | null;
    definition_note: string;
  };
  calibration_sensitivity: CalibrationSensitivityRow[];
  validation_findings: string[];
}

interface AlignedDay {
  date: number;
  overall: number;
  equal: number;
  overallRetPct: number;
  equalRetPct: number;
}

function classifyHistoricalDay(
  ovRet: number,
  eqRet: number,
  ov5dRet: number,
  thresholds: RegimeThresholds,
): string {
  const divergence = ovRet - eqRet;
  if (ovRet <= thresholds.crisisOvMax || (ovRet <= -1.4 && eqRet <= -1.4)) {
    return 'بحرانی و سقوط بازار';
  }
  if (
    ovRet >= thresholds.strongOvMin &&
    eqRet >= thresholds.strongEqMin &&
    divergence < thresholds.fragileDivMax
  ) {
    return 'صعودی قدرتمند';
  }
  if (ovRet >= 0.2 && (eqRet < 0 || divergence >= thresholds.fragileDivMax)) {
    return 'صعودی شکننده';
  }
  if (ovRet <= thresholds.bearOvMax || (ov5dRet <= -1.5 && eqRet < -0.2)) {
    return 'نزولی و رکودی';
  }
  return 'خنثی و نوسانی';
}

function evaluateProfile(aligned: AlignedDay[], thresholds: RegimeThresholds) {
  const labels: string[] = [];
  for (let i = 0; i < aligned.length; i++) {
    const prev5 = i >= 5 ? aligned[i - 5].overall : null;
    const ov5dRet =
      prev5 !== null && prev5 > 0
        ? ((aligned[i].overall - prev5) * 100) / prev5
        : 0;
    labels.push(
      classifyHistoricalDay(aligned[i].overallRetPct, aligned[i].equalRetPct, ov5dRet, thresholds),
    );
  }
  return labels;
}

export function computeRegimeStability(labels: string[]): RegimeStabilityMetrics {
  const runs: { label: string; duration: number }[] = [];

  for (const label of labels) {
    const last = runs[runs.length - 1];
    if (last && last.label === label) {
      last.duration += 1;
    } else {
      runs.push({ label, duration: 1 });
    }
  }

  const total = runs.length;
  const durations = runs.map((run) => run.duration).sort((a, b) => a - b);
  const middle = Math.floor(durations.length / 2);
  const median =
    total === 0
      ? 0
      : total % 2 === 0
        ? (durations[middle - 1] + durations[middle]) / 2
        : durations[middle];

  const singleDay = runs.filter((run) => run.duration === 1).length;
  const upToTwoDays = runs.filter((run) => run.duration <= 2).length;

  let quickReversals = 0;
  for (let i = 1; i < runs.length - 1; i++) {
    if (
      runs[i].duration <= 2 &&
      runs[i - 1].label === runs[i + 1].label
    ) {
      quickReversals += 1;
    }
  }

  const pct = (count: number) =>
    total > 0 ? Number(((count * 100) / total).toFixed(1)) : 0;

  return {
    total_periods: total,
    median_duration_days: Number(median.toFixed(1)),
    single_day_periods: singleDay,
    single_day_periods_pct: pct(singleDay),
    up_to_two_day_periods: upToTwoDays,
    up_to_two_day_periods_pct: pct(upToTwoDays),
    longest_duration_days: durations.length > 0 ? durations[durations.length - 1] : 0,
    quick_reversals: quickReversals,
    quick_reversals_pct: pct(quickReversals),
  };
}

function computeProfileErrorMetrics(aligned: AlignedDay[], labels: string[]) {
  let bearEvaluated = 0;
  let falseAlarms = 0;
  let shockDays = 0;
  let missedShocks = 0;

  for (let i = 0; i + 5 < aligned.length; i++) {
    const fwd5 = ((aligned[i + 5].overall - aligned[i].overall) * 100) / aligned[i].overall;
    const lbl = labels[i];

    // False alarm: flagged bear/crisis, yet market gained >= +1.0% over next 5 sessions
    if (lbl === 'نزولی و رکودی' || lbl === 'بحرانی و سقوط بازار') {
      bearEvaluated += 1;
      if (fwd5 >= 1.0) {
        falseAlarms += 1;
      }
    }

    // Missed shock: 5-day forward drop <= -2.5%, yet model had labeled day as Strong Bull
    if (fwd5 <= -2.5) {
      shockDays += 1;
      if (lbl === 'صعودی قدرتمند') {
        missedShocks += 1;
      }
    }
  }

  return {
    bearEvaluated,
    falseAlarmRatePct:
      bearEvaluated > 0 ? Number(((falseAlarms * 100) / bearEvaluated).toFixed(1)) : null,
    shockDays,
    missedShockRatePct:
      shockDays > 0 ? Number(((missedShocks * 100) / shockDays).toFixed(1)) : null,
  };
}

export function applyRegimeConfirmation(
  labels: string[],
  confirmationDays: 2 | 3,
): string[] {
  if (labels.length === 0) return [];

  const confirmed: string[] = [];
  let activeLabel = labels[0];
  let candidateLabel: string | null = null;
  let candidateCount = 0;

  for (const label of labels) {
    if (label === activeLabel) {
      candidateLabel = null;
      candidateCount = 0;
    } else if (label === candidateLabel) {
      candidateCount += 1;
    } else {
      candidateLabel = label;
      candidateCount = 1;
    }

    if (candidateLabel !== null && candidateCount >= confirmationDays) {
      activeLabel = candidateLabel;
      candidateLabel = null;
      candidateCount = 0;
    }

    confirmed.push(activeLabel);
  }

  return confirmed;
}

function computeConfirmationComparison(
  alignedAll: AlignedDay[],
  rawLabelsAll: string[],
  measuredStartIndex: number,
  confirmationDays: 2 | 3,
): RegimeConfirmationComparison {
  const allConfirmedLabels = applyRegimeConfirmation(
    rawLabelsAll,
    confirmationDays,
  );

  const aligned = alignedAll.slice(measuredStartIndex);
  const labels = allConfirmedLabels.slice(measuredStartIndex);
  const error = computeProfileErrorMetrics(aligned, labels);

  let transitions = 0;
  for (let i = 1; i < labels.length; i++) {
    if (labels[i] !== labels[i - 1]) transitions += 1;
  }

  const forward5Values = (target: string) => {
    const values: number[] = [];

    for (let i = 0; i < labels.length && i + 5 < aligned.length; i++) {
      if (labels[i] !== target) continue;

      values.push(
        ((aligned[i + 5].overall - aligned[i].overall) * 100) /
          aligned[i].overall,
      );
    }

    return values;
  };

  const average = (values: number[]) =>
    values.length > 0
      ? Number(
          (values.reduce((a, b) => a + b, 0) / values.length).toFixed(2),
        )
      : null;

  const strongDays = labels.filter((l) => l === 'صعودی قدرتمند').length;
  const fragileDays = labels.filter((l) => l === 'صعودی شکننده').length;
  const crisisDays = labels.filter(
    (l) => l === 'بحرانی و سقوط بازار',
  ).length;

  const strongForward = forward5Values('صعودی قدرتمند');
  const fragileForward = forward5Values('صعودی شکننده');
  const crisisForward = forward5Values('بحرانی و سقوط بازار');

  return {
    confirmation_days: confirmationDays,
    transitions_count: transitions,
    average_regime_duration_days: Number(
      (aligned.length / Math.max(1, transitions + 1)).toFixed(1),
    ),
    stability: computeRegimeStability(labels),
    bear_warning_days_evaluated: error.bearEvaluated,
    false_alarm_rate_pct: error.falseAlarmRatePct,
    shock_events_evaluated: error.shockDays,
    missed_shock_rate_pct: error.missedShockRatePct,
    strong_bull_days: strongDays,
    fragile_bull_days: fragileDays,
    crisis_days: crisisDays,
    strong_bull_forward_5d_sample_count: strongForward.length,
    fragile_bull_forward_5d_sample_count: fragileForward.length,
    crisis_forward_5d_sample_count: crisisForward.length,
    strong_bull_forward_5d_avg_pct: average(strongForward),
    fragile_bull_forward_5d_avg_pct: average(fragileForward),
    strong_vs_fragile_5d_spread_pct:
      average(strongForward) !== null && average(fragileForward) !== null
        ? Number(
            (average(strongForward)! - average(fragileForward)!).toFixed(2),
          )
        : null,
    crisis_next_5d_continuation_pct:
      crisisForward.length > 0
        ? Number(
            ((crisisForward.filter((value) => value < 0).length * 100) /
              crisisForward.length).toFixed(1),
          )
        : null,
  };
}
export async function runMarketRegimeBacktest(
  tsetmc: TsetmcClient,
  lookbackDays = 365,
): Promise<RegimeBacktestResponse> {
  const [overview, eqHist] = await Promise.all([
    tsetmc.getMarketOverview(),
    tsetmc.getEqualWeightIndexHistory(),
  ]);

  const ovHist = overview.overall_index_history ?? [];
  const eqByDate = new Map<number, number>();
  for (const row of eqHist) {
    if (row.value > 0) eqByDate.set(row.date, row.value);
  }

  const alignedRaw: { date: number; overall: number; equal: number }[] = [];
  for (const row of ovHist) {
    const eq = eqByDate.get(row.date);
    if (eq && row.value > 0) {
      alignedRaw.push({ date: row.date, overall: row.value, equal: eq });
    }
  }

  // Build daily returns across all available history. Older rows warm up
  // trailing indicators and confirmation state but are excluded from metrics.
  const alignedAll: AlignedDay[] = [];
  for (let i = 1; i < alignedRaw.length; i++) {
    const prev = alignedRaw[i - 1];
    const curr = alignedRaw[i];

    alignedAll.push({
      date: curr.date,
      overall: curr.overall,
      equal: curr.equal,
      overallRetPct: ((curr.overall - prev.overall) * 100) / prev.overall,
      equalRetPct: ((curr.equal - prev.equal) * 100) / prev.equal,
    });
  }

  const measuredStartIndex = Math.max(0, alignedAll.length - lookbackDays);
  const aligned = alignedAll.slice(measuredStartIndex);
  const standardThresholds = CALIBRATION_PROFILES.standard.thresholds;
  const allDayLabels = evaluateProfile(alignedAll, standardThresholds);
  const dayLabels = allDayLabels.slice(measuredStartIndex);
  const stdError = computeProfileErrorMetrics(aligned, dayLabels);

  const orderedRegimes = [
    'صعودی قدرتمند',
    'صعودی شکننده',
    'خنثی و نوسانی',
    'نزولی و رکودی',
    'بحرانی و سقوط بازار',
  ];

  const regimeBreakdown: RegimeBacktestBucket[] = orderedRegimes.map((label) => {
    const indices: number[] = [];
    dayLabels.forEach((l, idx) => {
      if (l === label) indices.push(idx);
    });

    if (indices.length === 0) {
      return {
        regime_label: label,
        days_count: 0,
        forward_5d_sample_count: 0,
        forward_10d_sample_count: 0,
        share_percent: 0,
        avg_day_return_pct: 0,
        forward_5d_avg_pct: null,
        forward_10d_avg_pct: null,
        forward_5d_positive_rate_pct: null,
        worst_10d_forward_decline_pct: null,
      };
    }

    const avgDayRet =
      indices.reduce((acc, idx) => acc + aligned[idx].overallRetPct, 0) / indices.length;

    const fwd5: number[] = [];
    const fwd10: number[] = [];
    let worstDd10: number | null = null;

    for (const idx of indices) {
      if (idx + 5 < aligned.length) {
        const ret5 = ((aligned[idx + 5].overall - aligned[idx].overall) * 100) / aligned[idx].overall;
        fwd5.push(ret5);
      }
      if (idx + 10 < aligned.length) {
        const ret10 = ((aligned[idx + 10].overall - aligned[idx].overall) * 100) / aligned[idx].overall;
        fwd10.push(ret10);
        let minPrice = aligned[idx].overall;
        for (let k = idx + 1; k <= idx + 10; k++) {
          if (aligned[k].overall < minPrice) minPrice = aligned[k].overall;
        }
        const dd = ((minPrice - aligned[idx].overall) * 100) / aligned[idx].overall;
        if (worstDd10 === null || dd < worstDd10) worstDd10 = dd;
      }
    }

    const fwd5PosCount = fwd5.filter((v) => v > 0).length;

    return {
      regime_label: label,
      days_count: indices.length,
      forward_5d_sample_count: fwd5.length,
      forward_10d_sample_count: fwd10.length,
      share_percent: Number(((indices.length * 100) / Math.max(1, aligned.length)).toFixed(1)),
      avg_day_return_pct: Number(avgDayRet.toFixed(2)),
      forward_5d_avg_pct:
        fwd5.length > 0 ? Number((fwd5.reduce((a, b) => a + b, 0) / fwd5.length).toFixed(2)) : null,
      forward_10d_avg_pct:
        fwd10.length > 0 ? Number((fwd10.reduce((a, b) => a + b, 0) / fwd10.length).toFixed(2)) : null,
      forward_5d_positive_rate_pct:
        fwd5.length > 0 ? Number(((fwd5PosCount * 100) / fwd5.length).toFixed(1)) : null,
      worst_10d_forward_decline_pct: worstDd10 !== null ? Number(worstDd10.toFixed(2)) : null,
    };
  });

  let transitionsCount = 0;
  for (let i = 1; i < dayLabels.length; i++) {
    if (dayLabels[i] !== dayLabels[i - 1]) transitionsCount += 1;
  }

  const stability = computeRegimeStability(dayLabels);

  // Compare causal confirmation filters without changing the baseline labels.
  const confirmationComparison: RegimeConfirmationComparison[] = ([2, 3] as const).map(
    (days) =>
      computeConfirmationComparison(
        alignedAll,
        allDayLabels,
        measuredStartIndex,
        days,
      ),
  );

  const profileKeys: RegimeCalibrationProfile[] = ['conservative', 'standard', 'sensitive'];
  const calibrationSensitivity: CalibrationSensitivityRow[] = profileKeys.map((key) => {
    const prof = CALIBRATION_PROFILES[key];
    const lbls = evaluateProfile(alignedAll, prof.thresholds)
      .slice(-aligned.length);
    const err = computeProfileErrorMetrics(aligned, lbls);

    const strongIdx = lbls.map((l, i) => (l === 'صعودی قدرتمند' ? i : -1)).filter((i) => i >= 0);
    const fragileIdx = lbls.map((l, i) => (l === 'صعودی شکننده' ? i : -1)).filter((i) => i >= 0);
    const bearIdx = lbls
      .map((l, i) => (l === 'نزولی و رکودی' || l === 'بحرانی و سقوط بازار' ? i : -1))
      .filter((i) => i >= 0);

    const avgFwd5 = (idxs: number[]) => {
      const vals = idxs
        .filter((i) => i + 5 < aligned.length)
        .map((i) => ((aligned[i + 5].overall - aligned[i].overall) * 100) / aligned[i].overall);
      return vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    };

    const s5 = avgFwd5(strongIdx);
    const f5 = avgFwd5(fragileIdx);
    const spread = s5 !== null && f5 !== null ? Number((s5 - f5).toFixed(2)) : null;

    const crisisIdx = lbls.map((l, i) => (l === 'بحرانی و سقوط بازار' ? i : -1)).filter((i) => i >= 0);
    const crisisVals = crisisIdx
      .filter((i) => i + 5 < aligned.length)
      .map((i) => ((aligned[i + 5].overall - aligned[i].overall) * 100) / aligned[i].overall);
    const crisisContinuation =
      crisisVals.length > 0
        ? Number(((crisisVals.filter((v) => v < 0).length * 100) / crisisVals.length).toFixed(1))
        : null;

    return {
      profile_key: key,
      profile_name: prof.label,
      strong_bull_days: strongIdx.length,
      fragile_bull_days: fragileIdx.length,
      bear_or_crisis_days: bearIdx.length,
      strong_vs_fragile_5d_spread_pct: spread,
      crisis_next_5d_continuation_pct: crisisContinuation,
      false_alarm_rate_pct: err.falseAlarmRatePct,
      missed_shock_rate_pct: err.missedShockRatePct,
    };
  });

  const strongBucket = regimeBreakdown.find((b) => b.regime_label === 'صعودی قدرتمند');
  const fragileBucket = regimeBreakdown.find((b) => b.regime_label === 'صعودی شکننده');
  const crisisBucket = regimeBreakdown.find((b) => b.regime_label === 'بحرانی و سقوط بازار');

  const findings: string[] = [
    `آزمون روی ${aligned.length} روز معاملاتی واقعی شاخص کل و شاخص هم‌وزن بورس تهران اجرا شد.`,
  ];
  if (
    strongBucket &&
    fragileBucket &&
    strongBucket.forward_5d_avg_pct !== null &&
    fragileBucket.forward_5d_avg_pct !== null
  ) {
    findings.push(
      `میانگین بازده ۵ روز آینده پس از رژیم «صعودی قدرتمند» (${strongBucket.forward_5d_avg_pct > 0 ? '+' : ''}${strongBucket.forward_5d_avg_pct}%) در مقایسه با «صعودی شکننده» (${fragileBucket.forward_5d_avg_pct > 0 ? '+' : ''}${fragileBucket.forward_5d_avg_pct}%) تفاوت کیفیت فراگیری بازار را نشان می‌دهد.`,
    );
  }
  if (stdError.falseAlarmRatePct !== null || stdError.missedShockRatePct !== null) {
    findings.push(
      `در کالیبراسیون استاندارد، نرخ بازگشت مثبت پس از هشدار نزولی/بحرانی ${stdError.falseAlarmRatePct ?? '—'}% و نرخ شوک ازدست‌رفته (افت تند ۵روزه پس از روز صعودی قدرتمند) ${stdError.missedShockRatePct ?? '—'}% است.`,
    );
  }
  if (crisisBucket && crisisBucket.days_count > 0) {
    findings.push(
      `در ${crisisBucket.days_count} روز رژیم «بحرانی و سقوط بازار»، بدترین افت شاخص نسبت به سطح روز مبدأ طی ۱۰ روز معاملاتی بعد، ${crisisBucket.worst_10d_forward_decline_pct ?? '—'}% بوده است.`,
    );
  }
  findings.push(
    'توجه: این آزمون گذشته‌نگر بر مبنای داده‌های واقعی شاخص کل و هم‌وزن TSETMC انجام شده و به دلیل نبود سری تاریخی روزانه اخبار ژئوپلیتیک و نرخ ارز، محورهای ۲ و ۴ در حال حاضر به‌صورت نقطه‌ای رصد می‌شوند.',
  );

  return {
    source: 'TSETMC Historical Overall & Equal-Weight Indices',
    evaluated_at: new Date().toISOString(),
    sample_days: aligned.length,
    date_range: {
      from: aligned[0]?.date ?? null,
      to: aligned[aligned.length - 1]?.date ?? null,
    },
    methodology_note:
      'آزمون گذشته‌نگر (Backtest) روی تاریخچه روزانه واقعی شاخص کل و شاخص هم‌وزن بورس تهران و سنجش بازگشت مثبت پس از هشدار / رویداد ازدست‌رفته',
    regime_breakdown: regimeBreakdown,
    transitions_count: transitionsCount,
    average_regime_duration_days: Number(
      (aligned.length / Math.max(1, transitionsCount + 1)).toFixed(1),
    ),
    stability,
    confirmation_comparison: confirmationComparison,
    error_metrics: {
      bear_warning_days_evaluated: stdError.bearEvaluated,
      false_alarm_rate_pct: stdError.falseAlarmRatePct,
      shock_events_evaluated: stdError.shockDays,
      missed_shock_rate_pct: stdError.missedShockRatePct,
      definition_note:
        'بازگشت مثبت پس از هشدار: درصد روزهای نزولی/بحرانی که شاخص در پنج جلسه معاملاتی بعد، نسبت به سطح روز مبدأ بیش از +۱٪ رشد کرده است. این معیار لزوماً به معنای اشتباه بودن هشدار نیست و می‌تواند نشان‌دهنده بازیابی بازار باشد. · رویداد ازدست‌رفته: درصد افت‌های شدید (≤ -۲.۵٪ در ۵ روز) که روز مبدأ آن‌ها صعودی قدرتمند بوده است.',
    },
    calibration_sensitivity: calibrationSensitivity,
    validation_findings: findings,
  };
}
