import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Minus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { sahamyarApi } from '../services/api';
import { showSnackbar } from './GlobalSnackbar';
import {
  AiTechnicalReportResponse,
  StockAnalysisResponse,
  StockDetailResponse,
  StockHistoryResponse,
  StockPriceResponse,
} from '../types/market';

interface AiTechnicalWidgetProps {
  insCode: string;
  detail: StockDetailResponse;
  prices: StockPriceResponse | null;
  history: StockHistoryResponse | null;
  analysis: StockAnalysisResponse | null;
}

export const AiTechnicalWidget: React.FC<AiTechnicalWidgetProps> = ({
  insCode,
  detail,
  prices,
  history,
  analysis,
}) => {
  const [report, setReport] = useState<AiTechnicalReportResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const abortRef = React.useRef<AbortController | null>(null);

  useEffect(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setReport(null);
    setError(null);
    setLoading(false);
    return () => {
      abortRef.current?.abort();
    };
  }, [insCode]);

  const hasIndicators = Boolean(analysis?.indicators);

  const handleGenerate = async () => {
    if (!analysis?.indicators) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    showSnackbar('در حال آماده‌سازی درخواست تحلیل هوشمند...', 'info');

    const recentCandles = (history?.items ?? [])
      .filter((it) => it.date && (it.closing_price ?? 0) > 0)
      .slice(-20)
      .map((it) => ({
        date: it.date,
        closing_price: it.closing_price,
        last_price: it.last_price,
        min_price: it.min_price,
        max_price: it.max_price,
        volume: it.volume,
      }));

    try {
      const res = await sahamyarApi.generateAiTechnicalReport(
        insCode,
        {
          symbol: detail.item.symbol,
          name: detail.item.name,
          market: detail.item.market,
          sector: detail.item.sector,
          price: prices?.item
            ? {
                last_price: prices.item.last_price,
                closing_price: prices.item.closing_price,
                yesterday_price: prices.item.yesterday_price,
                min_price: prices.item.min_price,
                max_price: prices.item.max_price,
                volume: prices.item.volume,
                date: prices.item.date,
              }
            : null,
          indicators: analysis.indicators,
          technical_observations: analysis.technical_observations ?? [],
          recent_candles: recentCandles,
          data_count: analysis.count,
          latest_date: analysis.latest_date,
        },
        controller.signal,
      );
      if (!controller.signal.aborted) {
        setReport(res);
        showSnackbar(`گزارش با ${res.provider} (${res.model}) با موفقیت تولید شد.`, 'success');
      }
    } catch (err) {
      if (controller.signal.aborted || (err as Error).name === 'AbortError') return;
      const message = (err as Error).message || 'خطا در تولید گزارش هوشمند.';
      setError(message);
      showSnackbar(message, 'error');
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  };

  const trendBadgeClass = (trend: AiTechnicalReportResponse['trend_direction']) => {
    switch (trend) {
      case 'صعودی':
        return 'bg-[#16C784]/15 text-[#16C784] border-[#16C784]/30';
      case 'نزولی':
        return 'bg-[#EA5455]/15 text-[#EA5455] border-[#EA5455]/30';
      case 'خنثی / نوسانی':
        return 'bg-[#FF8A00]/15 text-[#FF8A00] border-[#FF8A00]/30';
      default:
        return 'bg-white/10 text-[#A6ABB3] border-white/10';
    }
  };

  const TrendIcon = ({ trend }: { trend: AiTechnicalReportResponse['trend_direction'] }) => {
    if (trend === 'صعودی') return <TrendingUp className="h-4 w-4" />;
    if (trend === 'نزولی') return <TrendingDown className="h-4 w-4" />;
    return <Minus className="h-4 w-4" />;
  };

  return (
    <div className="rounded-2xl bg-[#252930] p-5 border border-[#FF8A00]/25 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-[#F5F5F5] flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#FF8A00]" />
            تحلیل تکنیکال هوشمند روند کوتاه‌مدت
          </h3>
          <p className="mt-1 text-xs text-[#A6ABB3]">
            بررسی خودکار کندل‌های اخیر و اندیکاتورهای محاسبه‌شده سهم برای برآورد سناریوی کوتاه‌مدت
          </p>
        </div>

        <button
          type="button"
          onClick={handleGenerate}
          disabled={loading || !hasIndicators}
          className="inline-flex items-center gap-2 rounded-xl bg-[#FF8A00] px-4 py-2 text-xs font-bold text-black transition hover:bg-[#ff9b26] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? (
            <>
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              در حال تحلیل داده‌ها...
            </>
          ) : report ? (
            <>
              <RefreshCw className="h-3.5 w-3.5" />
              تحلیل مجدد
            </>
          ) : (
            <>
              <Sparkles className="h-3.5 w-3.5" />
              دریافت گزارش هوش مصنوعی
            </>
          )}
        </button>
      </div>

      {!hasIndicators && (
        <div className="rounded-xl bg-[#17191D] p-3.5 text-xs text-[#A6ABB3] border border-white/5">
          داده‌های تکنیکال کافی برای تحلیل هوشمند این نماد هنوز در دسترس نیست.
        </div>
      )}

      {hasIndicators && !report && !loading && !error && (
        <div className="rounded-xl bg-[#17191D]/80 p-4 text-xs leading-6 text-[#A6ABB3] border border-white/5">
          داده‌های آماده برای تحلیل: قیمت لحظه‌ای، {analysis?.count ?? 0} روز تاریخچه، میانگین‌های
          متحرک (SMA/EMA)، RSI، MACD، بولینگر باند، استوکستیک، ATR و حجم معاملات. برای تولید گزارش
          کوتاه‌مدت روی دکمه «دریافت گزارش هوش مصنوعی» کلیک کنید.
        </div>
      )}

      {loading && (
        <div className="flex items-center gap-3 rounded-xl bg-[#17191D] p-4 border border-white/5">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-[#FF8A00] border-t-transparent" />
          <span className="text-xs text-[#A6ABB3]">
            در حال بررسی روند کوتاه‌مدت نماد «{detail.item.symbol ?? insCode}» بر اساس داده‌های دریافتی...
          </span>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl bg-[#EA5455]/10 p-3.5 text-xs text-[#EA5455] border border-[#EA5455]/25">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {report && !loading && (
        <div className="space-y-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-bold ${trendBadgeClass(
                report.trend_direction,
              )}`}
            >
              <TrendIcon trend={report.trend_direction} />
              روند احتمالی کوتاه‌مدت: {report.trend_direction}
            </span>
            <span className="rounded-lg bg-[#17191D] px-3 py-1 text-xs font-medium text-[#A6ABB3] border border-white/5">
              درجه اطمینان داده: <strong className="text-[#F5F5F5]">{report.confidence_level}</strong>
            </span>
          </div>

          <div className="rounded-lg border border-white/5 bg-[#20242A] px-3 py-2 text-[11px] text-[#A6ABB3]">
            ارائه‌دهنده هوش مصنوعی: <strong className="text-[#FF8A00]">{report.provider}</strong>
            <span className="mx-2 text-[#555B65]">|</span>
            مدل: <strong className="text-[#F5F5F5]">{report.model}</strong>
          </div>
          <div className="rounded-xl bg-[#17191D] p-4 text-sm leading-7 text-[#F5F5F5] border border-white/5">
            {report.summary}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl bg-[#17191D] p-3.5 border border-[#16C784]/20">
              <div className="text-[11px] text-[#A6ABB3]">محدوده حمایتی کوتاه‌مدت</div>
              <div className="mt-1 text-xs font-bold text-[#16C784]">{report.key_levels.support}</div>
            </div>
            <div className="rounded-xl bg-[#17191D] p-3.5 border border-[#EA5455]/20">
              <div className="text-[11px] text-[#A6ABB3]">محدوده مقاومتی کوتاه‌مدت</div>
              <div className="mt-1 text-xs font-bold text-[#EA5455]">{report.key_levels.resistance}</div>
            </div>
          </div>

          {report.signals.length > 0 && (
            <div className="rounded-xl bg-[#17191D]/80 p-3.5 border border-white/5">
              <div className="text-xs font-semibold text-[#F5F5F5] mb-2">نکات کلیدی اندیکاتورها:</div>
              <ul className="space-y-1.5 text-xs text-[#A6ABB3]">
                {report.signals.map((sig, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#FF8A00] mt-0.5" />
                    <span>{sig}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex items-start gap-2 rounded-xl bg-[#FF8A00]/10 p-3 text-[11px] leading-5 text-[#A6ABB3] border border-[#FF8A00]/20">
            <ShieldAlert className="h-4 w-4 shrink-0 text-[#FF8A00] mt-0.5" />
            <span>{report.risk_note}</span>
          </div>
        </div>
      )}
    </div>
  );
};
