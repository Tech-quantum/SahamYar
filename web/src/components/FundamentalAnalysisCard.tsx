import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  FileUp,
  RefreshCw,
  TrendingUp,
} from 'lucide-react';
import { formatAmount, sahamyarApi } from '../services/api';
import { getAnalysisStatusLabel } from '../services/analysisStatus';
import {
  CodalFinancialReportDetailResponse,
  FundamentalAnalysisResponse,
} from '../types/market';

interface FundamentalAnalysisCardProps {
  insCode: string;
  symbol: string | null;
  refreshTrigger?: number;
  onReportImported?: (report: CodalFinancialReportDetailResponse) => void;
  onQueryCodal?: () => void;
}

export const FundamentalAnalysisCard: React.FC<FundamentalAnalysisCardProps> = ({
  insCode,
  symbol,
  refreshTrigger = 0,
  onReportImported,
  onQueryCodal,
}) => {
  const [data, setData] = useState<FundamentalAnalysisResponse | null>(null);
  const [selectedTracingNo, setSelectedTracingNo] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showImport, setShowImport] = useState(false);
  const [importTitle, setImportTitle] = useState('');
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadFundamentals = async (tracingNo?: string, externalSignal?: AbortSignal) => {
    let controller: AbortController | null = null;
    if (!externalSignal) {
      abortRef.current?.abort();
      controller = new AbortController();
      abortRef.current = controller;
    }
    const signal = externalSignal ?? controller?.signal;

    setLoading(true);
    setError(null);
    try {
      const res = await sahamyarApi.getFundamentals(insCode, tracingNo || null, signal);
      if (signal?.aborted) return;
      setData(res);
      if (res.report_meta?.tracing_no) {
        setSelectedTracingNo(res.report_meta.tracing_no);
      }
    } catch (err) {
      if (signal?.aborted || (err as Error).name === 'AbortError') return;
      setError((err as Error).message || 'خطا در محاسبه شاخص‌های بنیادی.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  };

  useEffect(() => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setSelectedTracingNo('');
    setImportError(null);
    setImportSuccess(null);
    loadFundamentals(undefined, controller.signal);
    return () => controller.abort();
  }, [insCode]);

  useEffect(() => {
    if (refreshTrigger > 0) {
      loadFundamentals(selectedTracingNo || undefined);
    }
  }, [refreshTrigger]);

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 12 * 1024 * 1024) {
      setImportError('حجم فایل نباید بیش از ۱۲ مگابایت باشد.');
      return;
    }

    setImporting(true);
    setImportError(null);
    setImportSuccess(null);

    try {
      const html = await file.text();
      const res = await sahamyarApi.importCodalHtml(insCode, {
        html,
        title: importTitle.trim() || file.name.replace(/\.(html?|txt)$/i, ''),
      });
      setImportSuccess(`گزارش «${res.title ?? res.tracing_no}» با موفقیت پردازش و ذخیره شد.`);
      setImportTitle('');
      setShowImport(false);
      onReportImported?.(res);
      await loadFundamentals(res.tracing_no);
    } catch (err) {
      setImportError((err as Error).message || 'پردازش فایل HTML کدال ناموفق بود.');
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const formatMetricVal = (val: number | null, unit: FundamentalAnalysisResponse['ratios'][number]['unit']) => {
    if (val === null || !Number.isFinite(val)) return 'داده کافی نیست';
    if (unit === 'percent') return `${val > 0 ? '' : ''}${val.toFixed(2)}%`;
    if (unit === 'billion_rial') return `${formatAmount(val, 1)} میلیارد ریال`;
    if (unit === 'rial') return `${formatAmount(val, 0)} ریال`;
    return val.toFixed(2);
  };

  return (
    <div className="rounded-2xl bg-[#252930] p-5 border border-white/5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-[#F5F5F5] flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-[#FF8A00]" />
            موتور تحلیل بنیادی و نسبت‌های مالی ({symbol ?? insCode})
          </h3>
          <p className="mt-1 text-xs text-[#A6ABB3]">
            محاسبه قطعی نسبت‌های ارزش‌گذاری، سودآوری، اهرم و نرخ‌های رشد از داده‌های TSETMC و کدال
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onQueryCodal && (
            <button
              type="button"
              onClick={onQueryCodal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#17191D] px-3 py-1.5 text-xs font-medium text-[#16C784] border border-[#16C784]/30 hover:bg-[#16C784]/10"
            >
              <BookOpen className="h-3.5 w-3.5" />
              استعلام گزارش‌های کدال
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setShowImport((v) => !v);
              setImportError(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#17191D] px-3 py-1.5 text-xs font-medium text-[#FF8A00] border border-[#FF8A00]/30 hover:bg-[#FF8A00]/10"
          >
            <FileUp className="h-3.5 w-3.5" />
            بارگذاری HTML کدال
          </button>

          <button
            type="button"
            onClick={() => loadFundamentals(selectedTracingNo || undefined)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#17191D] px-3 py-1.5 text-xs font-medium text-[#A6ABB3] hover:text-white border border-white/10 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin text-[#FF8A00]' : ''}`} />
            بروزرسانی
          </button>
        </div>
      </div>

      {showImport && (
        <div className="rounded-xl bg-[#17191D] p-4 border border-[#FF8A00]/25 space-y-3">
          <p className="text-xs leading-6 text-[#A6ABB3]">
            اگر شبکه سرور امکان دسترسی مستقیم به <span className="font-mono">codal.ir</span> را ندارد، صفحه HTML صورت مالی رسمی را از کدال ذخیره کرده و اینجا بارگذاری کنید تا ۵ صورت مالی و تمام نسبت‌های بنیادی آن ذخیره و محاسبه شوند.
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input
              type="text"
              value={importTitle}
              onChange={(e) => setImportTitle(e.target.value)}
              placeholder="عنوان دلخواه گزارش (مثلاً: صورت مالی ۶ ماهه ۱۴۰۵)"
              className="rounded-xl bg-[#252930] px-3 py-2 text-xs text-[#F5F5F5] placeholder-[#A6ABB3]/50 border border-white/10 focus:border-[#FF8A00] focus:outline-none"
            />
            <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#FF8A00] px-4 py-2 text-xs font-bold text-black hover:bg-[#ff9b26]">
              <FileUp className="h-4 w-4" />
              {importing ? 'در حال پردازش فایل...' : 'انتخاب فایل HTML صورت مالی'}
              <input
                ref={fileInputRef}
                type="file"
                accept=".html,.htm,text/html"
                disabled={importing}
                onChange={handleFileImport}
                className="hidden"
              />
            </label>
          </div>
          {importError && (
            <div className="flex items-center gap-2 text-xs text-[#EA5455]">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>{importError}</span>
            </div>
          )}
        </div>
      )}

      {importSuccess && (
        <div className="rounded-xl bg-[#16C784]/10 p-3 text-xs text-[#16C784] border border-[#16C784]/25">
          {importSuccess}
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-[#EA5455]/10 p-3 text-xs text-[#EA5455] border border-[#EA5455]/25">
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="rounded-xl bg-[#17191D] p-4 text-xs text-[#A6ABB3]">
          در حال محاسبه شاخص‌های بنیادی...
        </div>
      ) : data ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#17191D] px-3.5 py-2.5 text-xs border border-white/5">
            <span className="text-[#A6ABB3]">{data.message}</span>
            <span
              className={`font-bold shrink-0 ${
                data.status === 'AVAILABLE'
                  ? 'text-[#16C784]'
                  : data.status === 'PARTIAL'
                    ? 'text-[#FF8A00]'
                    : 'text-[#A6ABB3]'
              }`}
            >
              {getAnalysisStatusLabel(data.status)}
            </span>
          </div>

          {data.cached_reports.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-[#A6ABB3]">نسخه صورت مالی فعال:</span>
              <select
                value={selectedTracingNo}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedTracingNo(val);
                  loadFundamentals(val);
                }}
                className="rounded-lg bg-[#17191D] px-3 py-1.5 text-xs text-[#F5F5F5] border border-white/10 focus:border-[#FF8A00] focus:outline-none"
              >
                {data.cached_reports.map((r) => (
                  <option key={r.tracing_no} value={r.tracing_no}>
                    {r.title ?? r.tracing_no} ({r.published_at ?? r.tracing_no})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Valuation & Financial Ratios */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {data.ratios.map((m) => (
              <div
                key={m.key}
                className="rounded-xl bg-[#17191D] p-3.5 border border-white/5 flex flex-col justify-between"
              >
                <div className="text-[11px] text-[#A6ABB3]">{m.label}</div>
                <div
                  dir="ltr"
                  className={`mt-1.5 text-base font-extrabold tabular-nums text-left ${
                    m.value !== null ? 'text-[#F5F5F5]' : 'text-[#A6ABB3]/60 text-xs font-normal'
                  }`}
                >
                  {formatMetricVal(m.value, m.unit)}
                </div>
                <div className="mt-1.5 text-[10px] text-[#A6ABB3] truncate" title={m.formula}>
                  {m.source}
                  {m.period_label ? ` · ${m.period_label}` : ''}
                </div>
              </div>
            ))}
          </div>

          {/* Period-over-Period Growth */}
          {data.growth.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-[#F5F5F5] flex items-center gap-1.5">
                <TrendingUp className="h-3.5 w-3.5 text-[#16C784]" />
                رشد دوره‌ای نسبت به دوره مشابه
              </h4>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {data.growth.map((g) => {
                  const pos = (g.value ?? 0) > 0;
                  const neg = (g.value ?? 0) < 0;
                  return (
                    <div key={g.key} className="rounded-xl bg-[#17191D] p-3 border border-white/5">
                      <div className="text-[11px] text-[#A6ABB3]">{g.label}</div>
                      <div
                        dir="ltr"
                        className={`mt-1 text-base font-extrabold tabular-nums text-left ${
                          pos ? 'text-[#16C784]' : neg ? 'text-[#EA5455]' : 'text-[#F5F5F5]'
                        }`}
                      >
                        {g.value !== null ? `${pos ? '+' : ''}${g.value.toFixed(2)}%` : '—'}
                      </div>
                      {g.period_label && (
                        <div className="mt-1 text-[10px] text-[#A6ABB3]">{g.period_label}</div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
};
