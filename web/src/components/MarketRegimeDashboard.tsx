import React, { useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowDownLeft,
  BarChart2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  Coins,
  ExternalLink,
  FileText,
  Globe,
  History,
  Landmark,
  Layers,
  Newspaper,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { formatAmount, formatJalaliFromYYYYMMDD } from '../services/api';
import {
  MarketRegimeAxis,
  MarketRegimeResponse,
  MarketScenarioSummaryResponse,
  RegimeBacktestResponse,
  RegimeCalibrationProfile,
  RegimeHistoryResponse,
  StockAnalysisResponse,
} from '../types/market';
import { getAnalysisStatusLabel, getRecommendationActionLabel } from '../services/analysisStatus';
import { AnalysisLayerCard } from './AnalysisLayerCard';

interface MarketRegimeDashboardProps {
  regime: MarketRegimeResponse | null;
  regimeLoading: boolean;
  regimeError: string | null;
  onRefreshRegime: () => void;
  regimeProfile?: RegimeCalibrationProfile;
  onChangeRegimeProfile?: (profile: RegimeCalibrationProfile) => void;
  regimeHistory?: RegimeHistoryResponse | null;
  historyError?: string | null;
  regimeBacktest?: RegimeBacktestResponse | null;
  backtestLoading?: boolean;
  backtestError?: string | null;
  backtestDays?: number;
  onChangeBacktestDays?: (days: number) => void;
  symbolAnalysis: StockAnalysisResponse | null;
  symbolAnalysisLoading: boolean;
  symbolAnalysisError: string | null;
  selectedSymbolLabel?: string | null;
  onJumpToFundamental?: () => void;
  marketScenarioReport?: MarketScenarioSummaryResponse | null;
  marketScenarioLoading?: boolean;
  marketScenarioError?: string | null;
  onGenerateMarketScenario?: () => void;
  onJumpToAiTechnical?: () => void;
}

function getAxisIcon(axisId: MarketRegimeAxis['axis_id']) {
  switch (axisId) {
    case 'stock_regime':
      return TrendingUp;
    case 'geopolitical':
      return ShieldAlert;
    case 'market_operations':
      return Activity;
    case 'macro_economy':
      return Landmark;
    case 'liquidity_flow':
      return Compass;
    case 'sectors_parallel':
      return Globe;
  }
}

function getStatusPill(status: MarketRegimeAxis['data_status']) {
  if (status === 'AVAILABLE') {
    return {
      code: 'AVAILABLE',
      label: 'داده موجود است',
      cls: 'bg-[#16C784]/15 text-[#16C784] border-[#16C784]/30',
    };
  }
  if (status === 'PARTIAL') {
    return {
      code: 'PARTIAL',
      label: 'داده جزئی',
      cls: 'bg-[#FF8A00]/15 text-[#FF8A00] border-[#FF8A00]/30',
    };
  }
  return {
    code: 'INSUFFICIENT_DATA',
    label: 'داده ناکافی است',
    cls: 'bg-[#EA5455]/15 text-[#EA5455] border-[#EA5455]/30',
  };
}

function formatDateTimeFa(
  iso: string | null | undefined,
  timeZone?: string,
): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return d.toLocaleString('fa-IR', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      ...(timeZone ? { timeZone } : {}),
    });
  } catch {
    return iso.slice(0, 16);
  }
}

export const MarketRegimeDashboard: React.FC<MarketRegimeDashboardProps> = ({
  regime,
  regimeLoading,
  regimeError,
  onRefreshRegime,
  regimeProfile = 'standard',
  onChangeRegimeProfile,
  regimeHistory,
  historyError,
  regimeBacktest,
  backtestLoading,
  backtestError,
  backtestDays = 365,
  onChangeBacktestDays,
  symbolAnalysis,
  symbolAnalysisLoading,
  symbolAnalysisError,
  selectedSymbolLabel,
  onJumpToFundamental,
  marketScenarioReport,
  marketScenarioLoading,
  marketScenarioError,
  onGenerateMarketScenario,
  onJumpToAiTechnical,
}) => {
  const [showAxesDetails, setShowAxesDetails] = useState(true);
  const [showExternalFeeds, setShowExternalFeeds] = useState(true);
  const [showValidation, setShowValidation] = useState(true);
  const [showScenarios, setShowScenarios] = useState(false);

  const symbolLayers = symbolAnalysis
    ? [
        {
          key: 'technical',
          title: 'تکنیکال نماد',
          layer: symbolAnalysis.layers.stock.technical,
        },
        {
          key: 'fundamental',
          title: 'بنیادی نماد (کدال / TSETMC)',
          layer: symbolAnalysis.layers.stock.fundamental,
          onActionClick:
            symbolAnalysis.layers.stock.fundamental.status !== 'AVAILABLE' &&
            symbolAnalysis.layers.stock.fundamental.status !== 'NOT_SUPPORTED'
              ? onJumpToFundamental
              : undefined,
          actionLabel:
            symbolAnalysis.layers.stock.fundamental.status !== 'AVAILABLE' &&
            symbolAnalysis.layers.stock.fundamental.status !== 'NOT_SUPPORTED'
              ? 'استعلام یا بارگذاری کدال'
              : undefined,
        },
        {
          key: 'iran_economy',
          title: 'اقتصاد کلان ایران',
          layer: symbolAnalysis.layers.iran_economy,
        },
        {
          key: 'geopolitical',
          title: 'ریسک‌های سیاسی و ژئوپلیتیک',
          layer: symbolAnalysis.layers.geopolitical,
        },
        {
          key: 'global_markets',
          title: 'بازارهای جهانی و موازی',
          layer: symbolAnalysis.layers.global_markets,
        },
      ]
    : [];

  const ext = regime?.external_feeds;
  const recentTransitions =
    regimeHistory?.transitions && regimeHistory.transitions.length > 0
      ? regimeHistory.transitions
      : regime?.history_transitions ?? [];

  const symbolFlow = symbolAnalysis?.market_regime_context?.sector_sensitivity.symbol_flow ?? null;
  const quantNotes = symbolAnalysis?.market_regime_context?.sector_sensitivity.quantitative_notes ?? [];

  return (
    <div className="space-y-4">
      {/* 6-Axis Iran Financial Market Regime Model */}
      <div className="rounded-2xl bg-[#252930] p-4 sm:p-5 border border-white/5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-bold text-[#F5F5F5] flex items-center gap-2">
                <Landmark className="h-5 w-5 text-[#FF8A00]" />
                مدل نهایی ارزیابی وضعیت بازار مالی ایران (۶ محور مستقل)
              </h3>
              {regime && (
                <span className="rounded-md bg-[#17191D] px-2 py-0.5 text-[10px] font-mono text-[#A6ABB3] border border-white/10">
                  v{regime.model_version}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-[#A6ABB3]">
              ارزیابی زنده ۶ محور بازار ایران، ارز/طلا، کامودیتی جهانی، پایش چندمنبعی اخبار و اعتبارسنجی گذشته‌نگر؛ بخش‌های فاقد فید رسمی با وضعیت INSUFFICIENT_DATA و راهنمای اقدام بعدی مشخص شده‌اند.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onChangeRegimeProfile && (
              <div className="inline-flex items-center rounded-xl bg-[#17191D] p-1 border border-white/10 text-[11px]">
                <span className="px-2 text-[10px] text-[#A6ABB3]">کالیبراسیون:</span>
                {(
                  [
                    { key: 'conservative', label: 'محافظه‌کارانه' },
                    { key: 'standard', label: 'استاندارد' },
                    { key: 'sensitive', label: 'حساس' },
                  ] as { key: RegimeCalibrationProfile; label: string }[]
                ).map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    disabled={regimeLoading}
                    onClick={() => onChangeRegimeProfile(p.key)}
                    className={`rounded-lg px-2.5 py-1 font-medium transition ${
                      regimeProfile === p.key
                        ? 'bg-[#FF8A00] text-black font-bold'
                        : 'text-[#A6ABB3] hover:text-white'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={() => setShowAxesDetails((v) => !v)}
              className="inline-flex items-center gap-1 rounded-xl bg-[#17191D] px-3 py-1.5 text-xs text-[#A6ABB3] hover:text-white border border-white/10"
            >
              {showAxesDetails ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5" />
                  جمع‌کردن ۶ محور
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5" />
                  نمایش ۶ محور
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onRefreshRegime}
              disabled={regimeLoading}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#17191D] px-3 py-1.5 text-xs text-[#A6ABB3] hover:text-white border border-white/10 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${regimeLoading ? 'animate-spin text-[#FF8A00]' : ''}`} />
              بروزرسانی مدل کلان
            </button>
          </div>
        </div>

        {regime?.calibration && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#17191D]/70 px-3 py-2 text-[11px] border border-white/5">
            <div>
              <span className="font-bold text-[#FF8A00]">پروفایل فعال: {regime.calibration.label}</span>
              <span className="mx-2 text-[#A6ABB3]">·</span>
              <span className="text-[#A6ABB3]">{regime.calibration.description}</span>
            </div>
            <div className="text-[10px] text-[#A6ABB3] tabular-nums" dir="ltr">
              Strong ≥ +{regime.calibration.thresholds.strongOvMin}% / Eq ≥ +{regime.calibration.thresholds.strongEqMin}% · Crisis ≤ {regime.calibration.thresholds.crisisOvMax}%
            </div>
          </div>
        )}

        {regimeError && (
          <div className="rounded-xl bg-[#EA5455]/10 p-3 text-xs text-[#EA5455] border border-[#EA5455]/25">
            {regimeError}
          </div>
        )}

        {regimeLoading && !regime ? (
          <div className="rounded-xl bg-[#17191D] p-4 text-xs text-[#A6ABB3]">
            در حال ارزیابی ۶ محور وضعیت بازار مالی ایران از TSETMC، تقویم رسمی، TGJU، کالاهای جهانی و فیدهای خبری...
          </div>
        ) : regime ? (
          <>
            {/* Composite Regime Summary */}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div className="rounded-xl bg-[#17191D] p-3.5 border border-[#FF8A00]/25">
                <div className="text-[11px] text-[#A6ABB3]">برچسب کلان وضعیت بازار ایران</div>
                <div className="mt-1 text-xs font-bold leading-5 text-[#FF8A00]">
                  {regime.composite.macro_regime_label}
                </div>
              </div>
              <div className="rounded-xl bg-[#17191D] p-3.5 border border-white/5">
                <div className="text-[11px] text-[#A6ABB3]">سطح ریسک سیستماتیک</div>
                <div className="mt-1 text-xs font-bold leading-5 text-[#F5F5F5]">
                  {regime.composite.systematic_risk}
                </div>
              </div>
              <div className="rounded-xl bg-[#17191D] p-3.5 border border-white/5">
                <div className="text-[11px] text-[#A6ABB3]">قابلیت اتکای تحلیل و معامله</div>
                <div className="mt-1 text-xs font-bold leading-5 text-[#F5F5F5]">
                  {regime.composite.analysis_reliability}
                </div>
                <div className="mt-1.5 flex items-center gap-2 text-[10px] text-[#A6ABB3]">
                  <span className="text-[#16C784]">معتبر: {formatAmount(regime.composite.available_axes_count)}</span>
                  <span>·</span>
                  <span className="text-[#FF8A00]">جزئی: {formatAmount(regime.composite.partial_axes_count)}</span>
                  <span>·</span>
                  <span className="text-[#EA5455]">داده ناکافی: {formatAmount(regime.composite.insufficient_axes_count)}</span>
                </div>
              </div>
            </div>

            {/* Active Hard Ceiling Alert Rules */}
            {regime.composite.alert_rules_triggered.length > 0 && (
              <div className="space-y-2">
                {regime.composite.alert_rules_triggered.map((rule) => (
                  <div
                    key={rule.code}
                    className={`rounded-xl p-3 text-xs border flex items-start gap-2.5 ${
                      rule.severity === 'critical'
                        ? 'bg-[#EA5455]/10 border-[#EA5455]/30 text-[#F5F5F5]'
                        : 'bg-[#FF8A00]/10 border-[#FF8A00]/30 text-[#F5F5F5]'
                    }`}
                  >
                    <AlertTriangle
                      className={`h-4 w-4 shrink-0 mt-0.5 ${
                        rule.severity === 'critical' ? 'text-[#EA5455]' : 'text-[#FF8A00]'
                      }`}
                    />
                    <div className="space-y-0.5">
                      <div className="font-bold">{rule.title}</div>
                      <p className="text-[11px] leading-5 text-[#A6ABB3]">{rule.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Short-Term Market Scenario Summary Report (Generated from AnalysisHubView Data) */}
            <div
              id="market-scenario-summary-card"
              className="rounded-xl bg-[#17191D] p-4 border border-[#FF8A00]/30 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div>
                  <h4 className="text-xs sm:text-sm font-bold text-[#F5F5F5] flex items-center gap-2">
                    <FileText className="h-4 w-4 text-[#FF8A00]" />
                    گزارش خلاصه سناریوی کوتاه‌مدت بازار
                    <span className="rounded bg-[#FF8A00]/15 px-2 py-0.5 text-[10px] font-medium text-[#FF8A00] border border-[#FF8A00]/25">
                      مبتنی بر داده‌های میز تحلیل
                    </span>
                  </h4>
                  <p className="mt-0.5 text-[11px] text-[#A6ABB3]">
                    جمع‌بندی هوشمند ۶ محور رژیم بازار، گردش نقدینگی، ارز/کامودیتی، ریسک سیاسی و اعتبارسنجی گذشته‌نگر؛ با لحاظ وضعیت نماد انتخاب‌شده در صورت وجود
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {onJumpToAiTechnical && (
                    <button
                      type="button"
                      onClick={onJumpToAiTechnical}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#252930] px-3 py-1.5 text-[11px] font-medium text-[#F5F5F5] border border-white/10 hover:border-[#FF8A00]/40 hover:text-[#FF8A00] transition"
                    >
                      <ArrowDownLeft className="h-3.5 w-3.5 text-[#FF8A00]" />
                      <span>برو به پیش‌بینی هوشمند نماد</span>
                    </button>
                  )}

                  {onGenerateMarketScenario && (
                    <button
                      type="button"
                      onClick={onGenerateMarketScenario}
                      disabled={marketScenarioLoading || regimeLoading}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#FF8A00] px-3.5 py-1.5 text-xs font-bold text-black hover:bg-[#ff9b26] transition disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {marketScenarioLoading ? (
                        <>
                          <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                          در حال تولید خلاصه سناریو...
                        </>
                      ) : marketScenarioReport ? (
                        <>
                          <RefreshCw className="h-3.5 w-3.5" />
                          بروزرسانی گزارش بازار
                        </>
                      ) : (
                        <>
                          <Sparkles className="h-3.5 w-3.5" />
                          تولید گزارش خلاصه سناریوی بازار
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>

              {!marketScenarioReport && !marketScenarioLoading && !marketScenarioError && (
                <div className="rounded-lg bg-[#252930]/60 p-3 text-[11px] leading-6 text-[#A6ABB3] border border-white/5">
                  داده‌های زنده میز تحلیل (برچسب کلان «{regime.composite.macro_regime_label}»، ریسک سیستماتیک «
                  {regime.composite.systematic_risk}» و جریان نقدینگی) برای تولید گزارش خلاصه سناریوی کوتاه‌مدت آماده است. همچنین با کلیک روی دکمه{' '}
                  <strong className="text-[#FF8A00]">«تولید گزارش خلاصه سناریوی بازار»</strong> کلیک کنید. در صورت انتخاب نماد و وجود تحلیل آن، اطلاعات نماد نیز در گزارش لحاظ می‌شود.
                </div>
              )}

              {marketScenarioLoading && (
                <div className="flex items-center gap-2.5 rounded-lg bg-[#252930]/70 p-3 text-xs text-[#A6ABB3] border border-white/5">
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-[#FF8A00] border-t-transparent" />
                  <span>در حال ترکیب ۶ محور رژیم بازار، جریان پول و متغیرهای کلان برای تدوین سناریوی کوتاه‌مدت...</span>
                </div>
              )}

              {marketScenarioError && (
                <div className="flex items-start gap-2 rounded-lg bg-[#EA5455]/10 p-3 text-xs text-[#EA5455] border border-[#EA5455]/25">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{marketScenarioError}</span>
                </div>
              )}

              {marketScenarioReport && !marketScenarioLoading && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-lg px-2.5 py-1 text-xs font-bold border ${
                        marketScenarioReport.overall_stance.includes('صعود')
                          ? 'bg-[#16C784]/15 text-[#16C784] border-[#16C784]/30'
                          : marketScenarioReport.overall_stance.includes('تدافعی')
                            ? 'bg-[#EA5455]/15 text-[#EA5455] border-[#EA5455]/30'
                            : 'bg-[#FF8A00]/15 text-[#FF8A00] border-[#FF8A00]/30'
                      }`}
                    >
                      جهت‌گیری کوتاه‌مدت بازار: {marketScenarioReport.overall_stance}
                    </span>
                    <span className="rounded-lg bg-[#252930] px-2.5 py-1 text-[11px] text-[#A6ABB3] border border-white/5">
                      افق: <strong className="text-[#F5F5F5]">{marketScenarioReport.horizon}</strong>
                    </span>
                    <span className="rounded-lg bg-[#252930] px-2.5 py-1 text-[11px] text-[#A6ABB3] border border-white/5">
                      اطمینان: <strong className="text-[#F5F5F5]">{marketScenarioReport.confidence_level}</strong>
                    </span>
                    {marketScenarioReport.active_symbol_linked && (
                      <span className="rounded-lg bg-[#252930] px-2.5 py-1 text-[11px] text-[#FF8A00] border border-[#FF8A00]/20">
                        پیوند نماد: {marketScenarioReport.active_symbol_linked}
                      </span>
                    )}
                  </div>

                  <div className="rounded-lg bg-[#252930] p-3.5 text-xs sm:text-sm leading-7 text-[#F5F5F5] border border-white/5">
                    {marketScenarioReport.executive_summary}
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
                    <div className="rounded-lg bg-[#252930]/80 p-3 border border-white/10 space-y-1">
                      <div className="text-[11px] font-bold text-[#FF8A00]">سناریوی پایه (محتمل‌تر)</div>
                      <p className="text-xs leading-6 text-[#F5F5F5]">
                        {marketScenarioReport.scenarios.base_case}
                      </p>
                    </div>
                    <div className="rounded-lg bg-[#16C784]/5 p-3 border border-[#16C784]/25 space-y-1">
                      <div className="text-[11px] font-bold text-[#16C784]">سناریوی صعودی (شرطی)</div>
                      <p className="text-xs leading-6 text-[#F5F5F5]">
                        {marketScenarioReport.scenarios.bullish_case}
                      </p>
                    </div>
                    <div className="rounded-lg bg-[#EA5455]/5 p-3 border border-[#EA5455]/25 space-y-1">
                      <div className="text-[11px] font-bold text-[#EA5455]">سناریوی نزولی / پرریسک (شرطی)</div>
                      <p className="text-xs leading-6 text-[#F5F5F5]">
                        {marketScenarioReport.scenarios.bearish_case}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
                    <div className="rounded-lg bg-[#252930]/70 p-3 border border-white/5 space-y-1">
                      <div className="text-[11px] font-bold text-[#F5F5F5]">چرخش نقدینگی و صنایع پیشرو/فشرده</div>
                      <p className="text-xs leading-6 text-[#A6ABB3]">
                        {marketScenarioReport.sector_rotation_takeaway}
                      </p>
                    </div>

                    {marketScenarioReport.key_triggers.length > 0 && (
                      <div className="rounded-lg bg-[#252930]/70 p-3 border border-white/5 space-y-1.5">
                        <div className="text-[11px] font-bold text-[#F5F5F5]">محرک‌های کلیدی و شروط ابطال روزانه</div>
                        <ul className="space-y-1 text-xs text-[#A6ABB3]">
                          {marketScenarioReport.key_triggers.map((trig, i) => (
                            <li key={i} className="flex items-start gap-1.5">
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#FF8A00] mt-0.5" />
                              <span>{trig}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#A6ABB3]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span>منابع لحاظ‌شده:</span>
                      {marketScenarioReport.sources_used.map((src, i) => (
                        <span
                          key={i}
                          className="rounded bg-[#252930] px-2 py-0.5 text-[#F5F5F5] border border-white/5"
                        >
                          {src}
                        </span>
                      ))}
                    </div>
                    <span>پروفایل: {marketScenarioReport.profile_used}</span>
                  </div>

                  <div className="flex items-start gap-2 rounded-lg bg-[#FF8A00]/10 p-2.5 text-[11px] leading-5 text-[#A6ABB3] border border-[#FF8A00]/20">
                    <ShieldAlert className="h-4 w-4 shrink-0 text-[#FF8A00] mt-0.5" />
                    <span>{marketScenarioReport.risk_note}</span>
                  </div>
                </div>
              )}
            </div>

            {/* 6 Independent Axes Grid */}
            {showAxesDetails && (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {regime.axes.map((axis) => {
                  const Icon = getAxisIcon(axis.axis_id);
                  const pill = getStatusPill(axis.data_status);
                  const isInsufficient = axis.data_status === 'INSUFFICIENT_DATA';
                  return (
                    <div
                      key={axis.axis_id}
                      className={`rounded-xl bg-[#17191D] p-3.5 border flex flex-col justify-between gap-3 ${
                        isInsufficient
                          ? 'border-[#EA5455]/25'
                          : axis.data_status === 'PARTIAL'
                            ? 'border-[#FF8A00]/20'
                            : 'border-[#16C784]/20'
                      }`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#252930] text-[11px] font-bold text-[#FF8A00] border border-white/10">
                              {formatAmount(axis.axis_number)}
                            </span>
                            <Icon className="h-4 w-4 shrink-0 text-[#FF8A00]" />
                            <h4 className="text-xs font-bold text-[#F5F5F5] leading-snug">{axis.title}</h4>
                          </div>
                          <span
                            className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold border ${pill.cls}`}
                          >
                            {pill.label}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#252930] px-2.5 py-1.5 text-[11px]">
                          <span className="font-bold text-[#F5F5F5]">{axis.regime_label}</span>
                          <div className="flex items-center gap-2 text-[10px] text-[#A6ABB3]">
                            <span>
                              امتیاز ریسک:{' '}
                              <strong className="text-[#F5F5F5]" dir="ltr">
                                {axis.risk_score !== null ? `${axis.risk_score}/100` : 'نامشخص'}
                              </strong>
                            </span>
                            <span>·</span>
                            <span>اطمینان: {axis.confidence}</span>
                          </div>
                        </div>

                        <p className="text-[11px] leading-5 text-[#A6ABB3]">{axis.summary}</p>

                        {axis.missing_data.length > 0 && (
                          <div className="rounded-lg border border-[#FF8A00]/20 bg-[#FF8A00]/[0.06] px-2.5 py-2">
                            <div className="mb-1 text-[10px] font-bold text-[#FF8A00]">
                              کمبودهای داده‌ای
                            </div>
                            <ul className="list-disc space-y-1 pr-4 text-[10px] leading-4 text-[#A6ABB3]">
                              {axis.missing_data.map((item, idx) => (
                                <li key={idx}>{item}</li>
                              ))}
                            </ul>
                          </div>
                        )}

                        <div className="space-y-1 border-t border-white/5 pt-2">
                          {axis.metrics.map((m, idx) => (
                            <div key={idx} className="flex items-center justify-between gap-2 text-[10px]">
                              <span className="text-[#A6ABB3] truncate">{m.label}</span>
                              <span
                                className={`font-medium shrink-0 ${
                                  m.status === 'INSUFFICIENT_DATA'
                                    ? 'text-[#EA5455]'
                                    : m.status === 'PARTIAL'
                                      ? 'text-[#FF8A00]'
                                      : 'text-[#F5F5F5]'
                                }`}
                              >
                                {m.value}
                              </span>
                            </div>
                          ))}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#A6ABB3]/85">
                          <div className="space-y-0.5">
                            <div>منبع: {axis.source ?? 'متصل نیست'}</div>
                            {axis.data_time && <div>{axis.axis_id === 'market_operations' ? 'زمان محلی تقویم:' : 'زمان داده:'} {axis.data_time}</div>}
                            {axis.axis_id === 'market_operations' && axis.retrieved_at && (
                              <div>
                                زمان شروع محاسبه محور: {formatDateTimeFa(axis.retrieved_at, 'Asia/Tehran')} تهران
                              </div>
                            )}
                          </div>
                          {axis.evidence_tier && (
                            <span className="rounded bg-[#252930] px-1.5 py-0.5 text-[9px] text-[#A6ABB3] border border-white/10">
                              {axis.evidence_tier}
                            </span>
                          )}
                        </div>
                      </div>

                      <div
                        className={`rounded-lg px-2.5 py-2 text-[10px] leading-4 border ${
                          isInsufficient
                            ? 'bg-[#EA5455]/10 text-[#F5F5F5] border-[#EA5455]/25'
                            : axis.data_status === 'PARTIAL'
                              ? 'bg-[#FF8A00]/10 text-[#F5F5F5] border-[#FF8A00]/20'
                              : 'bg-white/[0.03] text-[#A6ABB3] border-white/5'
                        }`}
                      >
                        <span className="font-bold text-[#FF8A00]">راهنمای اقدام بعدی: </span>
                        <span>{axis.next_action}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Liquidity Rotation & Asset-Class Fund Flow Breakdown */}
            {regime.liquidity_breakdown && regime.liquidity_breakdown.length > 0 && (
              <div className="rounded-xl bg-[#17191D] p-3.5 border border-white/5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#F5F5F5] flex items-center gap-1.5">
                    <Compass className="h-3.5 w-3.5 text-[#FF8A00]" />
                    گردش نقدینگی به تفکیک کلاس دارایی و نوع صندوق (بدون دوباره‌شماری)
                  </span>
                  <span className="text-[10px] text-[#A6ABB3]">
                    ارزش معاملات و خالص پول حقیقی بر حسب همت (هزار میلیارد ریال)
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
                  {regime.liquidity_breakdown.map((bucket) => {
                    const valHemat = bucket.traded_value_rial / 1e12;
                    const netHemat =
                      bucket.net_individual_rial !== null ? bucket.net_individual_rial / 1e12 : null;
                    return (
                      <div
                        key={bucket.bucket_key}
                        className="rounded-lg bg-[#252930] p-2.5 border border-white/5 space-y-1 text-[11px]"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-bold text-[#F5F5F5] truncate">{bucket.label}</span>
                          <span className="text-[10px] text-[#A6ABB3] shrink-0 tabular-nums">
                            {formatAmount(bucket.instruments_count)} نماد
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-1 text-[10px]">
                          <span className="text-[#A6ABB3]">ارزش معاملات:</span>
                          <span className="font-semibold text-[#F5F5F5] tabular-nums">
                            {formatAmount(valHemat, 2)} همت
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-1 text-[10px]">
                          <span className="text-[#A6ABB3]">خالص حقیقی:</span>
                          <span
                            dir="ltr"
                            className={`font-bold tabular-nums ${
                              netHemat === null
                                ? 'text-[#A6ABB3]'
                                : netHemat > 0
                                  ? 'text-[#16C784]'
                                  : netHemat < 0
                                    ? 'text-[#EA5455]'
                                    : 'text-[#F5F5F5]'
                            }`}
                          >
                            {netHemat !== null
                              ? `${netHemat >= 0 ? '+' : ''}${formatAmount(netHemat, 2)} همت`
                              : '—'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-1 text-[10px]">
                          <span className="text-[#A6ABB3]">میانگین تغییر:</span>
                          <span
                            dir="ltr"
                            className={`tabular-nums ${
                              bucket.avg_change_percent === null
                                ? 'text-[#A6ABB3]'
                                : bucket.avg_change_percent >= 0
                                  ? 'text-[#16C784]'
                                  : 'text-[#EA5455]'
                            }`}
                          >
                            {bucket.avg_change_percent !== null
                              ? `${bucket.avg_change_percent > 0 ? '+' : ''}${bucket.avg_change_percent}%`
                              : '—'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Phase 2: Live External Feeds (FX, Gold/Sekee, Global Commodities, Multi-Source Geopolitics) */}
            {ext && (
              <div className="border-t border-white/5 pt-3 space-y-3">
                <button
                  type="button"
                  onClick={() => setShowExternalFeeds((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FF8A00] hover:underline"
                >
                  {showExternalFeeds ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  <Coins className="h-3.5 w-3.5" />
                  داده‌های زنده بیرونی: نرخ ارز (آزاد vs مرجع)، طلا، کامودیتی جهانی و پایش چندمنبعی اخبار
                </button>

                {showExternalFeeds && (
                  <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
                    {/* FX & Parallel Gold + Annual CPI */}
                    <div className="rounded-xl bg-[#17191D] p-3.5 border border-white/5 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#F5F5F5] flex items-center gap-1.5">
                          <Coins className="h-3.5 w-3.5 text-[#FF8A00]" />
                          ارز، طلا/سکه و مرجع تورم
                        </span>
                        <span className="text-[10px] text-[#A6ABB3]">TGJU + ER + WorldBank</span>
                      </div>

                      <div className="space-y-1.5 text-[11px]">
                        {ext.fx.usd_free_market && (
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[#A6ABB3]">
                              دلار <span className="text-[10px] text-[#FF8A00]">(نرخ بازار آزاد)</span>
                            </span>
                            <span className="font-bold text-[#F5F5F5] tabular-nums">
                              {formatAmount(ext.fx.usd_free_market.price_rial)} ریال
                              {ext.fx.usd_free_market.change_percent !== null && (
                                <span
                                  dir="ltr"
                                  className={`mr-1.5 text-[10px] ${
                                    ext.fx.usd_free_market.change_percent > 0
                                      ? 'text-[#EA5455]'
                                      : ext.fx.usd_free_market.change_percent < 0
                                        ? 'text-[#16C784]'
                                        : 'text-[#A6ABB3]'
                                  }`}
                                >
                                  ({ext.fx.usd_free_market.change_percent > 0 ? '+' : ''}
                                  {ext.fx.usd_free_market.change_percent}%)
                                </span>
                              )}
                            </span>
                          </div>
                        )}
                        {ext.fx.eur_free_market && (
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[#A6ABB3]">یورو (بازار آزاد)</span>
                            <span className="font-medium text-[#F5F5F5] tabular-nums">
                              {formatAmount(ext.fx.eur_free_market.price_rial)} ریال
                            </span>
                          </div>
                        )}
                        {ext.fx.usd_reference_intl && (
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[#A6ABB3]">دلار مرجع بین‌المللی</span>
                            <span className="font-medium text-[#F5F5F5] tabular-nums">
                              {formatAmount(ext.fx.usd_reference_intl.price_rial)} ریال
                              {ext.fx.free_vs_reference_gap_pct !== null && (
                                <span className="mr-1.5 text-[10px] text-[#FF8A00]">
                                  (شکاف {formatAmount(ext.fx.free_vs_reference_gap_pct, 1)}%)
                                </span>
                              )}
                            </span>
                          </div>
                        )}
                        {ext.fx.parallel_gold.map((g) => (
                          <div key={g.key} className="flex items-center justify-between gap-2">
                            <span className="text-[#A6ABB3]">{g.label}</span>
                            <span className="font-medium text-[#F5F5F5] tabular-nums">
                              {formatAmount(g.price_rial)} ریال
                            </span>
                          </div>
                        ))}
                        {ext.macro_inflation.annual_cpi && (
                          <div className="flex items-center justify-between gap-2 border-t border-white/5 pt-1.5">
                            <span className="text-[#A6ABB3]">
                              تورم سالانه ({ext.macro_inflation.annual_cpi.year} · تاریخی)
                            </span>
                            <span className="font-semibold text-[#FF8A00] tabular-nums">
                              {ext.macro_inflation.annual_cpi.annual_cpi_percent}%
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Global Commodities */}
                    <div className="rounded-xl bg-[#17191D] p-3.5 border border-white/5 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#F5F5F5] flex items-center gap-1.5">
                          <Globe className="h-3.5 w-3.5 text-[#FF8A00]" />
                          کالاهای جهانی اثرگذار
                        </span>
                        <span className="text-[10px] text-[#A6ABB3]">Yahoo Finance</span>
                      </div>
                      {ext.commodities.items.length === 0 ? (
                        <div className="text-[11px] text-[#EA5455]">
                          داده کالاهای جهانی دریافت نشد (INSUFFICIENT_DATA).
                        </div>
                      ) : (
                        <div className="space-y-2 text-[11px]">
                          {ext.commodities.items.map((c) => (
                            <div key={c.symbol} className="flex items-center justify-between gap-2 rounded-lg bg-[#252930]/70 px-2.5 py-1.5">
                              <div>
                                <div className="font-medium text-[#F5F5F5]">{c.label}</div>
                                <div className="text-[10px] text-[#A6ABB3]">{c.currency}</div>
                              </div>
                              <div className="text-left">
                                <div className="font-bold text-[#F5F5F5] tabular-nums" dir="ltr">
                                  ${c.price.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                </div>
                                {c.change_percent !== null && (
                                  <div
                                    dir="ltr"
                                    className={`text-[10px] tabular-nums ${
                                      c.change_percent > 0
                                        ? 'text-[#16C784]'
                                        : c.change_percent < 0
                                          ? 'text-[#EA5455]'
                                          : 'text-[#A6ABB3]'
                                    }`}
                                  >
                                    {c.change_percent > 0 ? '+' : ''}
                                    {c.change_percent}%
                                  </div>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Multi-Source Geopolitical News Feed */}
                    <div className="rounded-xl bg-[#17191D] p-3.5 border border-white/5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#F5F5F5] flex items-center gap-1.5">
                          <Newspaper className="h-3.5 w-3.5 text-[#FF8A00]" />
                          پایش اخبار ژئوپلیتیک و انرژی
                        </span>
                        <span className="text-[10px] text-[#A6ABB3]">
                          {ext.geopolitical_sources_reached.length} منبع متصل
                        </span>
                      </div>
                      {ext.geopolitical_headlines.length === 0 ? (
                        <div className="text-[11px] text-[#A6ABB3]">
                          تیتر مرتبطی در اسکن فعلی یافت نشد.
                        </div>
                      ) : (
                        <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                          {ext.geopolitical_headlines.slice(0, 6).map((h, i) => (
                            <div key={i} className="rounded-lg bg-[#252930]/70 p-2 text-[10px] space-y-1">
                              <div className="flex items-center justify-between gap-1.5">
                                <span className="font-semibold text-[#FF8A00]">
                                  {h.source} ({h.source_type})
                                </span>
                                <span
                                  className="rounded px-1.5 py-0.5 text-[9px] font-bold bg-[#FF8A00]/15 text-[#FF8A00]"
                                >
                                  {h.corroboration}
                                </span>
                              </div>
                              <div className="text-[11px] leading-4 text-[#F5F5F5] flex items-start justify-between gap-1.5">
                                <span>{h.title}</span>
                                {h.link && (
                                  <a
                                    href={h.link}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="shrink-0 text-[#A6ABB3] hover:text-[#FF8A00]"
                                    title="مشاهده منبع خبر"
                                  >
                                    <ExternalLink className="h-3 w-3" />
                                  </a>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[9px] text-[#A6ABB3]">
                                <span>{h.category}</span>
                                {h.published_at && Number.isFinite(Date.parse(h.published_at)) && (
                                  <span>
                                    انتشار: {new Date(h.published_at).toLocaleString('fa-IR', {
                                      dateStyle: 'short',
                                      timeStyle: 'short',
                                      timeZone: 'Asia/Tehran',
                                    })}
                                  </span>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Phase 4: Persistent Regime Transitions, History & Historical Backtest / Calibration */}
            <div className="border-t border-white/5 pt-3 space-y-3">
              <button
                type="button"
                onClick={() => setShowValidation((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FF8A00] hover:underline"
              >
                {showValidation ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                <BarChart2 className="h-3.5 w-3.5" />
                فاز ۴ مدل: تاریخچه تغییرات رژیم و آزمون گذشته‌نگر / کالیبراسیون (Backtest)
              </button>

              {showValidation && (
                <div className="space-y-3">
                  {/* Regime Transitions & Snapshots */}
                  <div className="rounded-xl bg-[#17191D] p-3.5 border border-white/5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#F5F5F5] flex items-center gap-1.5">
                        <History className="h-3.5 w-3.5 text-[#FF8A00]" />
                        تاریخچه ثبت‌شده تغییرات رژیم
                      </span>
                      <span className="text-[10px] text-[#A6ABB3]">
                        تعداد نقاط ثبت‌شده: {formatAmount(regimeHistory?.count ?? 0)}
                      </span>
                    </div>

                    {historyError ? (
                      <div className="text-[11px] text-[#EA5455]">{historyError}</div>
                    ) : recentTransitions.length > 0 ? (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                        {recentTransitions.slice(0, 6).map((tr, idx) => (
                          <div key={idx} className="rounded-lg bg-[#252930] p-2.5 text-[11px] border border-[#FF8A00]/20">
                            <div className="flex items-center justify-between text-[10px] text-[#A6ABB3]">
                              <span className="font-bold text-[#FF8A00]">{tr.axis_title}</span>
                              <span>{formatDateTimeFa(tr.changed_at)}</span>
                            </div>
                            <div className="mt-1 text-[#F5F5F5]">
                              <span className="text-[#A6ABB3]">{tr.from_label}</span>
                              <span className="mx-1.5 text-[#FF8A00]">←</span>
                              <span className="font-semibold">{tr.to_label}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-[#A6ABB3]">
                        تا این لحظه تغییر رژیمی میان اسنپ‌شات‌های ثبت‌شده رخ نداده است؛ اسنپ‌شات فعلی به‌عنوان مبنا در تاریخچه ذخیره شد.
                      </p>
                    )}

                    {regimeHistory && regimeHistory.snapshots.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1 text-[10px] text-[#A6ABB3]">
                        {regimeHistory.snapshots.slice(0, 4).map((sn) => (
                          <span
                            key={sn.snapshot_id}
                            className="rounded-md bg-[#252930] px-2 py-1 border border-white/5"
                          >
                            {formatDateTimeFa(sn.recorded_at)}: <strong className="text-[#F5F5F5]">{sn.stock_regime}</strong>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Historical Backtest & Calibration Sensitivity */}
                  <div className="rounded-xl bg-[#17191D] p-3.5 border border-white/5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-xs font-bold text-[#F5F5F5] flex items-center gap-1.5">
                          <BarChart2 className="h-3.5 w-3.5 text-[#FF8A00]" />
                          اعتبارسنجی تاریخی مدل روی شاخص کل و هم‌وزن TSETMC
                        </span>
                        {regimeBacktest && (
                          <div className="mt-0.5 text-[10px] text-[#A6ABB3]">
                            بازه نمونه: {formatAmount(regimeBacktest.sample_days)} روز معاملاتی (
                            {regimeBacktest.date_range.from ? formatJalaliFromYYYYMMDD(regimeBacktest.date_range.from) : '—'} تا{' '}
                            {regimeBacktest.date_range.to ? formatJalaliFromYYYYMMDD(regimeBacktest.date_range.to) : '—'}) ·{' '}
                            {formatAmount(regimeBacktest.transitions_count)} تغییر رژیم · میانگین ماندگاری:{' '}
                            {regimeBacktest.average_regime_duration_days} روز
                          </div>
                        )}
                      </div>

                      {onChangeBacktestDays && (
                        <div className="flex items-center gap-1 text-[10px]">
                          {[180, 365, 730].map((d) => (
                            <button
                              key={d}
                              type="button"
                              onClick={() => onChangeBacktestDays(d)}
                              className={`rounded-lg px-2 py-1 font-medium border ${
                                backtestDays === d
                                  ? 'bg-[#FF8A00]/20 text-[#FF8A00] border-[#FF8A00]/40'
                                  : 'bg-[#252930] text-[#A6ABB3] border-white/10 hover:text-white'
                              }`}
                            >
                              {formatAmount(d)} روز
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {backtestError ? (
                      <div className="text-[11px] text-[#EA5455]">{backtestError}</div>
                    ) : backtestLoading && !regimeBacktest ? (
                      <div className="text-[11px] text-[#A6ABB3]">در حال اجرای آزمون گذشته‌نگر و کالیبراسیون...</div>
                    ) : regimeBacktest ? (
                      <div className="space-y-3">
                        {regimeBacktest.stability && (
                          <div className="rounded-lg border border-white/5 bg-[#252930] p-3 space-y-2">
                            <div className="text-[11px] font-bold text-[#F5F5F5]">
                              سنجش پایداری و نوسان رژیم‌ها
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                              <div className="rounded-md bg-[#17191D] p-2">
                                <div className="text-[9px] text-[#A6ABB3]">تعداد دوره‌های پیوسته</div>
                                <div className="text-sm font-bold text-[#F5F5F5]">
                                  {formatAmount(regimeBacktest.stability.total_periods)}
                                </div>
                              </div>
                              <div className="rounded-md bg-[#17191D] p-2">
                                <div className="text-[9px] text-[#A6ABB3]">میانه ماندگاری</div>
                                <div className="text-sm font-bold text-[#F5F5F5]">
                                  {regimeBacktest.stability.median_duration_days} روز
                                </div>
                              </div>
                              <div className="rounded-md bg-[#17191D] p-2">
                                <div className="text-[9px] text-[#A6ABB3]">طولانی‌ترین دوره</div>
                                <div className="text-sm font-bold text-[#F5F5F5]">
                                  {formatAmount(regimeBacktest.stability.longest_duration_days)} روز
                                </div>
                              </div>
                              <div className="rounded-md bg-[#17191D] p-2">
                                <div className="text-[9px] text-[#A6ABB3]">دوره‌های یک‌روزه</div>
                                <div className="text-sm font-bold text-[#F5F5F5]">
                                  {formatAmount(regimeBacktest.stability.single_day_periods)}
                                  <span className="mr-1 text-[10px] text-[#A6ABB3]">
                                    ({regimeBacktest.stability.single_day_periods_pct}%)
                                  </span>
                                </div>
                              </div>
                              <div className="rounded-md bg-[#17191D] p-2">
                                <div className="text-[9px] text-[#A6ABB3]">دوره‌های حداکثر دو‌روزه</div>
                                <div className="text-sm font-bold text-[#F5F5F5]">
                                  {formatAmount(regimeBacktest.stability.up_to_two_day_periods)}
                                  <span className="mr-1 text-[10px] text-[#A6ABB3]">
                                    ({regimeBacktest.stability.up_to_two_day_periods_pct}%)
                                  </span>
                                </div>
                              </div>
                              <div className="rounded-md bg-[#17191D] p-2">
                                <div className="text-[9px] text-[#A6ABB3]">بازگشت سریع A→B→A</div>
                                <div className="text-sm font-bold text-[#F5F5F5]">
                                  {formatAmount(regimeBacktest.stability.quick_reversals)}
                                  <span className="mr-1 text-[10px] text-[#A6ABB3]">
                                    ({regimeBacktest.stability.quick_reversals_pct}%)
                                  </span>
                                </div>
                              </div>
                            </div>
                            <p className="text-[9px] leading-5 text-[#A6ABB3]">
                              درصدها از کل دوره‌های پیوسته محاسبه شده‌اند. بازگشت سریع یعنی یک دوره حداکثر دو‌روزه که رژیم قبل و بعد آن یکسان باشد.
                            </p>
                          </div>
                        )}
                        {/* Causal Regime Confirmation Comparison */}
                        {regimeBacktest.confirmation_comparison && (
                          <div className="rounded-lg border border-white/5 bg-[#252930] p-3 space-y-2">
                            <div>
                              <div className="text-[11px] font-bold text-[#F5F5F5]">
                                مقایسه تأیید پایداری ۱، ۲ و ۳ روزه
                              </div>
                              <p className="mt-1 text-[9px] leading-5 text-[#A6ABB3]">
                                مدل پایه بدون فیلتر تأیید است. در نسخه‌های دو و سه‌روزه،
                                تغییر رژیم فقط پس از تکرار متوالی همان برچسب پذیرفته می‌شود؛
                                روزهای انتظار با رژیم قبلی باقی می‌مانند و بازنویسی نمی‌شوند.
                                این مقایسه مستقل است و مدل زنده را تغییر نمی‌دهد.
                              </p>
                            </div>

                            <div className="overflow-x-auto">
                              <table className="w-full min-w-[1050px] text-right text-[10px]">
                                <thead>
                                  <tr className="border-b border-white/10 text-[#A6ABB3]">
                                    <th className="py-2 pl-2">روش</th>
                                    <th className="px-2 py-2">تغییر رژیم</th>
                                    <th className="px-2 py-2">میانه ماندگاری</th>
                                    <th className="px-2 py-2">دوره یک‌روزه</th>
                                    <th className="px-2 py-2">بازگشت سریع</th>
                                    <th className="px-2 py-2">بازگشت مثبت پس از هشدار</th>
                                    <th className="px-2 py-2">شوک ازدست‌رفته</th>
                                    <th className="px-2 py-2">بازده ۵روزه صعودی قدرتمند</th>
                                    <th className="px-2 py-2">بازده ۵روزه صعودی شکننده</th>
                                    <th className="px-2 py-2">تداوم افت پس از بحران</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-white/5">
                                  <tr className="text-[#F5F5F5]">
                                    <td className="py-2 pl-2 font-bold text-[#FF8A00]">پایه · ۱ روزه</td>
                                    <td className="px-2 py-2 tabular-nums">{formatAmount(regimeBacktest.transitions_count)}</td>
                                    <td className="px-2 py-2 tabular-nums">{regimeBacktest.stability?.median_duration_days ?? '—'}</td>
                                    <td className="px-2 py-2 tabular-nums">{regimeBacktest.stability ? `${regimeBacktest.stability.single_day_periods_pct}%` : '—'}</td>
                                    <td className="px-2 py-2 tabular-nums">{regimeBacktest.stability ? `${regimeBacktest.stability.quick_reversals_pct}%` : '—'}</td>
                                    <td className="px-2 py-2 tabular-nums">{regimeBacktest.error_metrics?.false_alarm_rate_pct != null ? `${regimeBacktest.error_metrics.false_alarm_rate_pct}%` : '—'}</td>
                                    <td className="px-2 py-2 tabular-nums">{regimeBacktest.error_metrics?.missed_shock_rate_pct != null ? `${regimeBacktest.error_metrics.missed_shock_rate_pct}%` : '—'}</td>
                                    <td className="px-2 py-2 tabular-nums" dir="ltr">
                                      {(() => {
                                        const value = regimeBacktest.regime_breakdown.find((r) => r.regime_label === 'صعودی قدرتمند')?.forward_5d_avg_pct;
                                        return value != null ? `${value > 0 ? '+' : ''}${value}%` : '—';
                                      })()}
                                    </td>
                                    <td className="px-2 py-2 tabular-nums" dir="ltr">
                                      {(() => {
                                        const value = regimeBacktest.regime_breakdown.find((r) => r.regime_label === 'صعودی شکننده')?.forward_5d_avg_pct;
                                        return value != null ? `${value > 0 ? '+' : ''}${value}%` : '—';
                                      })()}
                                    </td>
                                    <td className="px-2 py-2 tabular-nums">
                                      {regimeBacktest.calibration_sensitivity.find((r) => r.profile_key === 'standard')?.crisis_next_5d_continuation_pct != null
                                        ? `${regimeBacktest.calibration_sensitivity.find((r) => r.profile_key === 'standard')?.crisis_next_5d_continuation_pct}%`
                                        : '—'}
                                    </td>
                                  </tr>

                                  {regimeBacktest.confirmation_comparison.map((variant) => (
                                    <tr key={variant.confirmation_days} className="text-[#F5F5F5]">
                                      <td className="py-2 pl-2 font-semibold">
                                        تأیید {variant.confirmation_days} روزه
                                      </td>
                                      <td className="px-2 py-2 tabular-nums">{formatAmount(variant.transitions_count)}</td>
                                      <td className="px-2 py-2 tabular-nums">{variant.stability.median_duration_days}</td>
                                      <td className="px-2 py-2 tabular-nums">{variant.stability.single_day_periods_pct}%</td>
                                      <td className="px-2 py-2 tabular-nums">{variant.stability.quick_reversals_pct}%</td>
                                      <td className="px-2 py-2 tabular-nums">{variant.false_alarm_rate_pct != null ? `${variant.false_alarm_rate_pct}%` : '—'}</td>
                                      <td className="px-2 py-2 tabular-nums">{variant.missed_shock_rate_pct != null ? `${variant.missed_shock_rate_pct}%` : '—'}</td>
                                      <td className="px-2 py-2 tabular-nums text-center" dir="ltr">
                                        <div>
                                          {variant.strong_bull_forward_5d_avg_pct != null
                                            ? `${variant.strong_bull_forward_5d_avg_pct > 0 ? '+' : ''}${variant.strong_bull_forward_5d_avg_pct}%`
                                            : '—'}
                                        </div>
                                        <div className="mt-1 text-[9px] text-[#A6ABB3]" dir="rtl">
                                          از {formatAmount(variant.strong_bull_forward_5d_sample_count)} نمونه
                                        </div>
                                      </td>
                                      <td className="px-2 py-2 tabular-nums text-center" dir="ltr">
                                        <div>
                                          {variant.fragile_bull_forward_5d_avg_pct != null
                                            ? `${variant.fragile_bull_forward_5d_avg_pct > 0 ? '+' : ''}${variant.fragile_bull_forward_5d_avg_pct}%`
                                            : '—'}
                                        </div>
                                        <div className="mt-1 text-[9px] text-[#A6ABB3]" dir="rtl">
                                          از {formatAmount(variant.fragile_bull_forward_5d_sample_count)} نمونه
                                        </div>
                                      </td>
                                      <td className="px-2 py-2 tabular-nums text-center">
                                        <div>
                                          {variant.crisis_next_5d_continuation_pct != null
                                            ? `${variant.crisis_next_5d_continuation_pct}%`
                                            : '—'}
                                        </div>
                                        <div className="mt-1 text-[9px] text-[#A6ABB3]">
                                          از {formatAmount(variant.crisis_forward_5d_sample_count)} نمونه
                                        </div>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>

                            <div className="text-[9px] leading-5 text-[#A6ABB3]">
                              تفسیر: کاهش تعداد تغییرات یا بازگشت‌های سریع به‌تنهایی به معنی بهتر شدن مدل نیست.
                              باید هم‌زمان تغییر نرخ بازگشت مثبت پس از هشدار، شوک ازدست‌رفته و بازده آینده هر رژیم بررسی شود.
                              تداوم افت بحران، درصد روزهای بحرانی است که شاخص در پنج جلسه بعد بازده منفی داشته است.
                            </div>
                          </div>
                        )}

                        <div className="overflow-x-auto">
                          <table className="w-full text-right text-[11px]">
                            <thead>
                              <tr className="border-b border-white/10 text-[10px] text-[#A6ABB3]">
                                <th className="py-1.5 pl-2">رژیم بازار</th>
                                <th className="py-1.5 px-2">روز (سهم)</th>
                                <th className="py-1.5 px-2">بازده روز</th>
                                <th className="py-1.5 px-2">بازده ۵ روز بعد</th>
                                <th className="py-1.5 px-2">بازده ۱۰ روز بعد</th>
                                <th className="py-1.5 px-2">احتمال رشد ۵ روزه</th>
                                <th className="py-1.5 pr-2">بدترین افت از روز مبدأ طی ۱۰ روز بعد</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-white/5">
                              {regimeBacktest.regime_breakdown.map((row) => (
                                <tr key={row.regime_label} className="text-[#F5F5F5]">
                                  <td className="py-1.5 pl-2 font-semibold">{row.regime_label}</td>
                                  <td className="py-1.5 px-2 tabular-nums text-[#A6ABB3]">
                                    {formatAmount(row.days_count)} ({row.share_percent}%)
                                  </td>
                                  <td
                                    dir="ltr"
                                    className={`py-1.5 px-2 tabular-nums ${
                                      row.avg_day_return_pct >= 0 ? 'text-[#16C784]' : 'text-[#EA5455]'
                                    }`}
                                  >
                                    {row.avg_day_return_pct > 0 ? '+' : ''}
                                    {row.avg_day_return_pct}%
                                  </td>
                                  <td
                                    dir="ltr"
                                    className={`py-1.5 px-2 tabular-nums ${
                                      (row.forward_5d_avg_pct ?? 0) >= 0 ? 'text-[#16C784]' : 'text-[#EA5455]'
                                    }`}
                                  >
                                    {row.forward_5d_avg_pct !== null
                                      ? `${row.forward_5d_avg_pct > 0 ? '+' : ''}${row.forward_5d_avg_pct}%`
                                      : '—'}

                                    <div className="text-[9px] text-[#A6ABB3]" dir="rtl">از {formatAmount(row.forward_5d_sample_count)} نمونه</div>
</td>
                                  <td
                                    dir="ltr"
                                    className={`py-1.5 px-2 tabular-nums ${
                                      (row.forward_10d_avg_pct ?? 0) >= 0 ? 'text-[#16C784]' : 'text-[#EA5455]'
                                    }`}
                                  >
                                    {row.forward_10d_avg_pct !== null
                                      ? `${row.forward_10d_avg_pct > 0 ? '+' : ''}${row.forward_10d_avg_pct}%`
                                      : '—'}

                                    <div className="text-[9px] text-[#A6ABB3]" dir="rtl">از {formatAmount(row.forward_10d_sample_count)} نمونه</div>
</td>
                                  <td className="py-1.5 px-2 tabular-nums">
                                    {row.forward_5d_positive_rate_pct !== null ? `${row.forward_5d_positive_rate_pct}%` : '—'}
                                  </td>
                                  <td dir="ltr" className="py-1.5 pr-2 tabular-nums text-[#EA5455]">
                                    {row.worst_10d_forward_decline_pct !== null ? `${row.worst_10d_forward_decline_pct}%` : '—'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        {regimeBacktest.error_metrics && (
                          <div className="rounded-lg bg-[#252930] p-2.5 border border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <div className="flex flex-wrap items-center gap-4">
                              <span>
                                نرخ بازگشت مثبت پس از هشدار:{' '}
                                <strong className="text-[#FF8A00] tabular-nums" dir="ltr">
                                  {regimeBacktest.error_metrics.false_alarm_rate_pct !== null
                                    ? `${regimeBacktest.error_metrics.false_alarm_rate_pct}%`
                                    : '—'}
                                </strong>{' '}
                                <span className="text-[10px] text-[#A6ABB3]">
                                  ({formatAmount(regimeBacktest.error_metrics.bear_warning_days_evaluated)} روز هشدار)
                                </span>
                              </span>
                              <span>
                                نرخ رویداد ازدست‌رفته:{' '}
                                <strong className="text-[#EA5455] tabular-nums" dir="ltr">
                                  {regimeBacktest.error_metrics.missed_shock_rate_pct !== null
                                    ? `${regimeBacktest.error_metrics.missed_shock_rate_pct}%`
                                    : '—'}
                                </strong>{' '}
                                <span className="text-[10px] text-[#A6ABB3]">
                                  ({formatAmount(regimeBacktest.error_metrics.shock_events_evaluated)} افت تند ۵روزه)
                                </span>
                              </span>
                            </div>
                            <span className="text-[10px] text-[#A6ABB3]">
                              {regimeBacktest.error_metrics.definition_note}
                            </span>
                          </div>
                        )}

                        {/* Calibration Sensitivity Comparison */}
                        <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
                          {regimeBacktest.calibration_sensitivity.map((cal) => {
                            const isSelected = cal.profile_key === regimeProfile;
                            return (
                              <div
                                key={cal.profile_name}
                                className={`rounded-lg bg-[#252930] p-2.5 text-[10px] space-y-1 border ${
                                  isSelected ? 'border-[#FF8A00]/60' : 'border-white/5'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span className="font-bold text-[#FF8A00]">{cal.profile_name}</span>
                                  {isSelected && (
                                    <span className="rounded bg-[#FF8A00]/20 px-1.5 py-0.5 text-[9px] text-[#FF8A00]">
                                      فعال
                                    </span>
                                  )}
                                </div>
                                <div className="text-[#A6ABB3]">
                                  صعودی قدرتمند: <strong className="text-[#F5F5F5]">{formatAmount(cal.strong_bull_days)}</strong> · شکننده:{' '}
                                  <strong className="text-[#F5F5F5]">{formatAmount(cal.fragile_bull_days)}</strong> · نزولی/بحرانی:{' '}
                                  <strong className="text-[#F5F5F5]">{formatAmount(cal.bear_or_crisis_days)}</strong>
                                </div>
                                <div className="text-[#A6ABB3]">
                                  اختلاف ۵روزه قدرتمند vs شکننده:{' '}
                                  <strong className="text-[#F5F5F5]" dir="ltr">
                                    {cal.strong_vs_fragile_5d_spread_pct !== null
                                      ? `${cal.strong_vs_fragile_5d_spread_pct > 0 ? '+' : ''}${cal.strong_vs_fragile_5d_spread_pct}%`
                                      : '—'}
                                  </strong>
                                </div>
                                {(cal.false_alarm_rate_pct !== undefined ||
                                  cal.missed_shock_rate_pct !== undefined) && (
                                  <div className="text-[#A6ABB3] flex items-center justify-between gap-2 pt-0.5 border-t border-white/5">
                                    <span>
                                      بازگشت مثبت پس از هشدار:{' '}
                                      <strong className="text-[#F5F5F5]" dir="ltr">
                                        {cal.false_alarm_rate_pct !== null && cal.false_alarm_rate_pct !== undefined
                                          ? `${cal.false_alarm_rate_pct}%`
                                          : '—'}
                                      </strong>
                                    </span>
                                    <span>
                                      رویداد ازدست‌رفته:{' '}
                                      <strong className="text-[#F5F5F5]" dir="ltr">
                                        {cal.missed_shock_rate_pct !== null && cal.missed_shock_rate_pct !== undefined
                                          ? `${cal.missed_shock_rate_pct}%`
                                          : '—'}
                                      </strong>
                                    </span>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        <ul className="space-y-1 text-[10px] text-[#A6ABB3]">
                          {regimeBacktest.validation_findings.map((f, idx) => (
                            <li key={idx}>• {f}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                </div>
              )}
            </div>

            {/* Toggle Scenarios & Sector Impact Summary */}
            <div className="border-t border-white/5 pt-3">
              <button
                type="button"
                onClick={() => setShowScenarios((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FF8A00] hover:underline"
              >
                {showScenarios ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                {showScenarios
                  ? 'بستن سناریوهای پیشرو و صنایع مقاوم/آسیب‌پذیر'
                  : 'مشاهده سناریوهای پیشرو، اثر بر صنایع و متغیرهای پایش روزانه'}
              </button>

              {showScenarios && (
                <div className="mt-3 space-y-3">
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                    {regime.composite.scenarios.map((sc) => (
                      <div key={sc.name} className="rounded-xl bg-[#17191D] p-3 border border-white/5 space-y-1.5 text-[11px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-[#FF8A00]">{sc.name}</span>
                          <span className="text-[10px] text-[#A6ABB3]">{sc.horizon}</span>
                        </div>
                        <div className="text-[10px] text-[#A6ABB3]">احتمال: {sc.probability}</div>
                        <p className="text-[#F5F5F5] leading-5">{sc.drivers}</p>
                        <p className="text-[#A6ABB3] leading-5">اثر: {sc.impact}</p>
                        <p className="text-[10px] text-[#EA5455]/90">شرط ابطال: {sc.invalidation}</p>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2 text-xs">
                    <div className="rounded-xl bg-[#17191D] p-3 border border-white/5 space-y-1.5">
                      <div className="font-bold text-[#16C784]">صنایع مثبت / مقاوم‌تر امروز در بورس</div>
                      <div className="flex flex-wrap gap-1.5">
                        {regime.composite.sector_impacts.resilient_sectors.map((s) => (
                          <span key={s} className="rounded-lg bg-[#16C784]/10 px-2 py-1 text-[11px] text-[#16C784]">
                            {s}
                          </span>
                        ))}
                      </div>
                      <div className="pt-1 font-bold text-[#EA5455]">صنایع تحت فشار / آسیب‌پذیرتر امروز</div>
                      <div className="flex flex-wrap gap-1.5">
                        {regime.composite.sector_impacts.vulnerable_sectors.map((s) => (
                          <span key={s} className="rounded-lg bg-[#EA5455]/10 px-2 py-1 text-[11px] text-[#EA5455]">
                            {s}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-xl bg-[#17191D] p-3 border border-white/5 space-y-1.5">
                      <div className="font-bold text-[#F5F5F5]">متغیرهای کلیدی پایش روزانه</div>
                      <ul className="space-y-1 text-[11px] text-[#A6ABB3]">
                        {regime.composite.sector_impacts.daily_watch_variables.map((v, i) => (
                          <li key={i}>• {v}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </>
        ) : null}
      </div>

      {/* Connected Multi-Layer Status + Quantitative Macro Linkage & Client Flow for Active Symbol */}
      <div className="rounded-2xl bg-[#252930] p-4 sm:p-5 border border-white/5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[#F5F5F5] flex items-center gap-2">
              <Layers className="h-4 w-4 text-[#FF8A00]" />
              وضعیت ۵ لایه تحلیل و پیوند کلان برای نماد انتخابی
              {selectedSymbolLabel ? ` (${selectedSymbolLabel})` : ''}
            </h3>
            <p className="mt-0.5 text-xs text-[#A6ABB3]">
              اتصال لایه‌های تکنیکال، بنیادی کدال، اقتصاد کلان، ریسک سیاسی و کامودیتی‌ها به‌همراه جریان حقیقی/حقوقی و صف/مظنه نماد
            </p>
          </div>

          {symbolAnalysis && (
            <span
              className={`rounded-lg px-3 py-1 text-xs font-bold border ${
                symbolAnalysis.analysis_status === 'PARTIAL'
                  ? 'bg-[#FF8A00]/15 text-[#FF8A00] border-[#FF8A00]/30'
                  : symbolAnalysis.analysis_status === 'INSUFFICIENT_DATA'
                    ? 'bg-[#EA5455]/15 text-[#EA5455] border-[#EA5455]/30'
                    : 'bg-white/10 text-[#A6ABB3] border-white/15'
              }`}
            >
              وضعیت تحلیل: {getAnalysisStatusLabel(symbolAnalysis.analysis_status)} • پیشنهاد: {getRecommendationActionLabel(symbolAnalysis.recommendation.action)}
            </span>
          )}
        </div>

        {symbolAnalysisError && (
          <div className="rounded-xl bg-[#EA5455]/10 p-3 text-xs text-[#EA5455] border border-[#EA5455]/25">
            {symbolAnalysisError}
          </div>
        )}

        {symbolAnalysisLoading && !symbolAnalysis ? (
          <div className="rounded-xl bg-[#17191D] p-4 text-xs text-[#A6ABB3]">
            در حال بررسی وضعیت ۵ لایه و جریان معاملاتی نماد...
          </div>
        ) : symbolAnalysis ? (
          <>
            {symbolAnalysis.market_regime_context && (
              <div className="rounded-xl bg-[#17191D] p-3.5 border border-white/5 grid grid-cols-1 gap-3 lg:grid-cols-3 text-xs">
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-[#FF8A00]">
                    اثر صنعت و حساسیت کلان
                    {symbolAnalysis.market_regime_context.sector_sensitivity.sector
                      ? ` (${symbolAnalysis.market_regime_context.sector_sensitivity.sector})`
                      : ''}
                  </div>
                  <p className="text-[11px] leading-5 text-[#A6ABB3]">
                    {symbolAnalysis.market_regime_context.sector_sensitivity.sensitivity_note}
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {symbolAnalysis.market_regime_context.sector_sensitivity.fx_sensitivity && (
                      <span className="rounded-md bg-[#FF8A00]/15 px-2 py-0.5 text-[10px] text-[#FF8A00]">
                        حساسیت ارز: {symbolAnalysis.market_regime_context.sector_sensitivity.fx_sensitivity}
                      </span>
                    )}
                    {symbolAnalysis.market_regime_context.sector_sensitivity.commodity_sensitivity && (
                      <span className="rounded-md bg-[#252930] px-2 py-0.5 text-[10px] text-[#F5F5F5] border border-white/10">
                        کامودیتی: {symbolAnalysis.market_regime_context.sector_sensitivity.commodity_sensitivity}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {symbolAnalysis.market_regime_context.sector_sensitivity.key_macro_drivers.map((d) => (
                      <span
                        key={d}
                        className="rounded-md bg-[#252930] px-2 py-0.5 text-[10px] text-[#A6ABB3] border border-white/5"
                      >
                        {d}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Live Symbol ClientType Flow & Top Orderbook */}
                <div className="space-y-1.5 border-t lg:border-t-0 lg:border-r border-white/5 pt-2 lg:pt-0 lg:pr-3">
                  <div className="text-[11px] font-bold text-[#F5F5F5]">
                    جریان پول حقیقی/حقوقی و بهترین مظنه نماد
                  </div>
                  {symbolFlow ? (
                    <div className="space-y-1 text-[11px]">
                      <div className="flex justify-between gap-2">
                        <span className="text-[#A6ABB3]">خالص ورود/خروج حقیقی:</span>
                        <span
                          dir="ltr"
                          className={`font-bold tabular-nums ${
                            (symbolFlow.net_individual_rial ?? 0) >= 0 ? 'text-[#16C784]' : 'text-[#EA5455]'
                          }`}
                        >
                          {symbolFlow.net_individual_rial !== null
                            ? `${symbolFlow.net_individual_rial >= 0 ? '+' : ''}${formatAmount(
                                Number((symbolFlow.net_individual_rial / 1e9).toFixed(2)),
                                2,
                              )} میلیارد ریال`
                            : '—'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-[#A6ABB3]">قدرت خریدار به فروشنده:</span>
                        <span className="font-semibold text-[#F5F5F5] tabular-nums">
                          {symbolFlow.buyer_power_ratio !== null ? `${symbolFlow.buyer_power_ratio} برابر` : '—'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-[#A6ABB3]">سهم خرید / فروش حقیقی:</span>
                        <span className="text-[#F5F5F5] tabular-nums">
                          {symbolFlow.buy_individual_share_pct ?? '—'}% / {symbolFlow.sell_individual_share_pct ?? '—'}%
                        </span>
                      </div>
                      <div className="flex justify-between gap-2 text-[10px] text-[#A6ABB3]">
                        <span>بهترین مظنه خرید / فروش:</span>
                        <span className="text-[#F5F5F5] tabular-nums">
                          {symbolFlow.top_demand_price ? formatAmount(symbolFlow.top_demand_price) : '—'} /{' '}
                          {symbolFlow.top_offer_price ? formatAmount(symbolFlow.top_offer_price) : '—'} ریال
                        </span>
                      </div>
                    </div>
                  ) : (
                    <p className="text-[11px] text-[#A6ABB3]">
                      داده تفکیک حقیقی/حقوقی برای این ابزار در دسترس نیست یا ابزار غیرسهامی است.
                    </p>
                  )}
                </div>

                {/* Quantitative Notes & Operational Ceiling */}
                <div className="space-y-1.5 border-t lg:border-t-0 lg:border-r border-white/5 pt-2 lg:pt-0 lg:pr-3">
                  <div className="text-[11px] font-bold text-[#F5F5F5]">
                    قید عملیاتی و پیوند کمی کلان-کدال
                  </div>
                  <p className="text-[11px] leading-5 text-[#A6ABB3]">
                    وضعیت جلسه: <strong className="text-[#F5F5F5]">{symbolAnalysis.market_regime_context.operational_status}</strong>
                  </p>
                  {quantNotes.length > 0 && (
                    <ul className="space-y-0.5 text-[10px] text-[#A6ABB3]">
                      {quantNotes.slice(0, 3).map((n, idx) => (
                        <li key={idx}>• {n}</li>
                      ))}
                    </ul>
                  )}
                  <p className="text-[11px] leading-5 text-[#A6ABB3]">
                    {symbolAnalysis.recommendation.reason}
                  </p>
                  {symbolAnalysis.recommendation.horizon && (
                    <div className="rounded-lg bg-[#252930]/80 p-2 text-[10px] space-y-1 border border-white/5">
                      <div>
                        <span className="font-bold text-[#FF8A00]">افق زمانی: </span>
                        <span className="text-[#F5F5F5]">{symbolAnalysis.recommendation.horizon}</span>
                      </div>
                      {symbolAnalysis.recommendation.invalidation_condition && (
                        <div>
                          <span className="font-bold text-[#EA5455]">شرط ابطال: </span>
                          <span className="text-[#A6ABB3]">{symbolAnalysis.recommendation.invalidation_condition}</span>
                        </div>
                      )}
                      {symbolAnalysis.recommendation.risk_warning && (
                        <div>
                          <span className="font-bold text-[#FF8A00]">هشدار ریسک: </span>
                          <span className="text-[#A6ABB3]">{symbolAnalysis.recommendation.risk_warning}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {symbolLayers.map((item) => (
                <AnalysisLayerCard
                  key={item.key}
                  title={item.title}
                  layer={item.layer}
                  onActionClick={item.onActionClick}
                  actionLabel={item.actionLabel}
                />
              ))}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
};
