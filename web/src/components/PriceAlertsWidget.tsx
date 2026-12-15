import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bell,
  BellRing,
  CheckCircle2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { formatAmount, sahamyarApi } from '../services/api';
import {
  PriceAlertCondition,
  PriceAlertEntry,
  PriceAlertLevelKind,
  StockAnalysisResponse,
  StockDetailItem,
  StockPriceItem,
} from '../types/market';

const PRICE_ALERTS_STORAGE_KEY = 'sahamyar_price_alerts_v1';

interface PriceAlertsWidgetProps {
  insCode: string;
  symbol: string | null;
  detailItem: StockDetailItem;
  price: StockPriceItem | null | undefined;
  analysis: StockAnalysisResponse | null;
  onAlertsSynced?: () => void;
}

function normalizeNumericInput(raw: string): number | null {
  const persianDigits = '۰۱۲۳۴۵۶۷۸۹';
  const arabicDigits = '٠١٢٣٤٥٦٧٨٩';
  let out = '';
  for (const ch of raw.trim()) {
    const pIdx = persianDigits.indexOf(ch);
    if (pIdx >= 0) {
      out += String(pIdx);
      continue;
    }
    const aIdx = arabicDigits.indexOf(ch);
    if (aIdx >= 0) {
      out += String(aIdx);
      continue;
    }
    if (ch === ',' || ch === '٬' || ch === ' ' || ch === '_') continue;
    out += ch;
  }
  if (!/^\d+(\.\d+)?$/.test(out)) return null;
  const num = Number(out);
  return Number.isFinite(num) && num > 0 ? Math.round(num) : null;
}

function loadStoredAlerts(): PriceAlertEntry[] {
  try {
    const raw = localStorage.getItem(PRICE_ALERTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PriceAlertEntry =>
        Boolean(
          item &&
            typeof item === 'object' &&
            typeof item.id === 'string' &&
            typeof item.insCode === 'string' &&
            (item.condition === 'ABOVE' || item.condition === 'BELOW') &&
            typeof item.targetPrice === 'number' &&
            Number.isFinite(item.targetPrice) &&
            item.targetPrice > 0,
        ),
    );
  } catch {
    return [];
  }
}

function saveAlertsToLocalStorage(alerts: PriceAlertEntry[]): void {
  try {
    localStorage.setItem(PRICE_ALERTS_STORAGE_KEY, JSON.stringify(alerts));
  } catch {
    // Ignore storage quota errors
  }
}

export const PriceAlertsWidget: React.FC<PriceAlertsWidgetProps> = ({
  insCode,
  symbol,
  detailItem,
  price,
  analysis,
  onAlertsSynced,
}) => {
  const [allAlerts, setAllAlerts] = useState<PriceAlertEntry[]>(loadStoredAlerts);
  const [levelKind, setLevelKind] = useState<PriceAlertLevelKind>('SUPPORT');
  const [targetInput, setTargetInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [evaluating, setEvaluating] = useState(false);

  const syncAbortRef = useRef<AbortController | null>(null);

  const currentPrice = useMemo(() => {
    if (price?.last_price != null && price.last_price > 0) return price.last_price;
    if (price?.closing_price != null && price.closing_price > 0) return price.closing_price;
    return null;
  }, [price]);

  useEffect(() => {
    saveAlertsToLocalStorage(allAlerts);
  }, [allAlerts]);

  // Sync alerts from backend server for the current symbol and backfill any LocalStorage-only items
  useEffect(() => {
    syncAbortRef.current?.abort();
    const controller = new AbortController();
    syncAbortRef.current = controller;

    setTargetInput('');
    setNoteInput('');
    setFormError(null);

    (async () => {
      try {
        const res = await sahamyarApi.listAlerts(insCode, controller.signal);
        if (controller.signal.aborted) return;

        setAllAlerts((prev) => {
          const otherSymbols = prev.filter((a) => a.insCode !== insCode);
          return [...res.items, ...otherSymbols];
        });
      } catch {
        // Keep LocalStorage state gracefully if backend is unavailable
      }
    })();

    return () => controller.abort();
  }, [insCode]);

  // Evaluate active alerts against live price
  useEffect(() => {
    if (currentPrice === null) return;
    setAllAlerts((prev) => {
      let changed = false;
      const nowIso = new Date().toISOString();
      const next = prev.map((al) => {
        if (al.insCode !== insCode || !al.active || al.triggeredAt) return al;
        const hit =
          al.condition === 'ABOVE'
            ? currentPrice >= al.targetPrice
            : currentPrice <= al.targetPrice;
        if (hit) {
          changed = true;
          return { ...al, triggeredAt: nowIso, triggeredPrice: currentPrice };
        }
        return al;
      });
      return changed ? next : prev;
    });
  }, [insCode, currentPrice]);

  const symbolAlerts = useMemo(
    () => allAlerts.filter((al) => al.insCode === insCode),
    [allAlerts, insCode],
  );

  const triggeredAlerts = useMemo(
    () => symbolAlerts.filter((al) => al.active && al.triggeredAt !== null),
    [symbolAlerts],
  );

  const quickLevels = useMemo(() => {
    const levels: { label: string; value: number; kind: PriceAlertLevelKind; note: string }[] = [];
    const bbLower = analysis?.indicators?.advanced?.bollinger_bands?.['20']?.lower ?? null;
    const bbUpper = analysis?.indicators?.advanced?.bollinger_bands?.['20']?.upper ?? null;
    const sma20 = analysis?.indicators?.sma?.['20'] ?? null;

    if (detailItem.min_week != null && detailItem.min_week > 0) {
      levels.push({
        label: 'کف هفتگی',
        value: Math.round(detailItem.min_week),
        kind: 'SUPPORT',
        note: 'کف بازه هفتگی TSETMC',
      });
    }
    if (detailItem.max_week != null && detailItem.max_week > 0) {
      levels.push({
        label: 'سقف هفتگی',
        value: Math.round(detailItem.max_week),
        kind: 'RESISTANCE',
        note: 'سقف بازه هفتگی TSETMC',
      });
    }
    if (bbLower != null && bbLower > 0) {
      levels.push({
        label: 'بولینگر پایین',
        value: Math.round(bbLower),
        kind: 'SUPPORT',
        note: 'باند پایینی بولینگر (۲۰)',
      });
    }
    if (bbUpper != null && bbUpper > 0) {
      levels.push({
        label: 'بولینگر بالا',
        value: Math.round(bbUpper),
        kind: 'RESISTANCE',
        note: 'باند بالایی بولینگر (۲۰)',
      });
    }
    if (sma20 != null && sma20 > 0) {
      const kind: PriceAlertLevelKind =
        currentPrice !== null && currentPrice < sma20 ? 'RESISTANCE' : 'SUPPORT';
      levels.push({
        label: 'SMA 20',
        value: Math.round(sma20),
        kind,
        note: 'میانگین متحرک ۲۰ روزه',
      });
    }
    return levels;
  }, [detailItem.min_week, detailItem.max_week, analysis, currentPrice]);

  const parsedTarget = useMemo(() => normalizeNumericInput(targetInput), [targetInput]);

  const targetDistancePct = useMemo(() => {
    if (parsedTarget === null || currentPrice === null || currentPrice === 0) return null;
    return ((parsedTarget - currentPrice) * 100) / currentPrice;
  }, [parsedTarget, currentPrice]);

  const handleAddAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const value = normalizeNumericInput(targetInput);
    if (value === null) {
      setFormError('لطفاً یک قیمت هدف معتبر و بزرگ‌تر از صفر (به ریال) وارد کنید.');
      return;
    }

    const condition: PriceAlertCondition = levelKind === 'RESISTANCE' ? 'ABOVE' : 'BELOW';
    const duplicate = symbolAlerts.some(
      (al) => al.condition === condition && al.targetPrice === value,
    );
    if (duplicate) {
      setFormError('هشدار مشابهی با همین شرط و قیمت هدف برای این نماد قبلاً ثبت شده است.');
      return;
    }

    const hitImmediately =
      currentPrice !== null &&
      (condition === 'ABOVE' ? currentPrice >= value : currentPrice <= value);

    const optimisticId = `al_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const optimisticEntry: PriceAlertEntry = {
      id: optimisticId,
      insCode,
      symbol,
      condition,
      levelKind,
      targetPrice: value,
      note: noteInput.trim(),
      active: true,
      createdAt: new Date().toISOString(),
      triggeredAt: hitImmediately ? new Date().toISOString() : null,
      triggeredPrice: hitImmediately ? currentPrice : null,
    };

    setAllAlerts((prev) => [optimisticEntry, ...prev]);
    setTargetInput('');
    setNoteInput('');

    try {
      await sahamyarApi.createAlert({
        id: optimisticId,
        insCode,
        symbol,
        condition,
        levelKind,
        targetPrice: value,
        note: optimisticEntry.note,
      });
      await sahamyarApi.evaluateAlerts(insCode);
      onAlertsSynced?.();
    } catch {
      // Preserved in LocalStorage gracefully
    }
  };

  const toggleActive = async (id: string, currentlyActive: boolean) => {
    setAllAlerts((prev) =>
      prev.map((al) => (al.id === id ? { ...al, active: !currentlyActive } : al)),
    );
    try {
      await sahamyarApi.updateAlert(id, { active: !currentlyActive });
      onAlertsSynced?.();
    } catch {
      // LocalStorage fallback retained
    }
  };

  const resetTrigger = async (id: string) => {
    setAllAlerts((prev) =>
      prev.map((al) =>
        al.id === id ? { ...al, triggeredAt: null, triggeredPrice: null, active: true } : al,
      ),
    );
    try {
      await sahamyarApi.updateAlert(id, { resetTrigger: true });
      onAlertsSynced?.();
    } catch {
      // LocalStorage fallback retained
    }
  };

  const deleteAlert = async (id: string) => {
    setAllAlerts((prev) => prev.filter((al) => al.id !== id));
    try {
      await sahamyarApi.deleteAlert(id);
      onAlertsSynced?.();
    } catch {
      // LocalStorage fallback retained
    }
  };

  const handleEvaluateNow = async () => {
    setEvaluating(true);
    try {
      const outcome = await sahamyarApi.evaluateAlerts(insCode);
      setAllAlerts((prev) => {
        const otherSymbols = prev.filter((a) => a.insCode !== insCode);
        return [...outcome.alerts, ...otherSymbols];
      });
      onAlertsSynced?.();
    } catch {
      // ignore transient eval failures
    } finally {
      setEvaluating(false);
    }
  };

  return (
    <div className="rounded-2xl bg-[#252930] p-5 border border-white/5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-[#F5F5F5] flex items-center gap-2">
            <Bell className="h-4 w-4 text-[#FF8A00]" />
            هشدارهای قیمتی نماد ({symbol ?? insCode})
          </h3>
          <p className="mt-1 text-xs text-[#A6ABB3]">
            ذخیره‌شده روی سرور و LocalStorage با پایش خودکار قیمت‌های زنده TSETMC
          </p>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs text-[#A6ABB3] tabular-nums">
            {symbolAlerts.length} هشدار ثبت‌شده
            {triggeredAlerts.length > 0 ? ` · ${triggeredAlerts.length} فعال‌شده` : ''}
          </span>
          {symbolAlerts.length > 0 && (
            <button
              type="button"
              onClick={handleEvaluateNow}
              disabled={evaluating}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#17191D] px-3 py-1.5 text-xs font-medium text-[#A6ABB3] hover:text-white border border-white/10 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${evaluating ? 'animate-spin text-[#FF8A00]' : ''}`} />
              پایش لحظه‌ای
            </button>
          )}
        </div>
      </div>

      {/* Triggered alerts notification banner */}
      {triggeredAlerts.length > 0 && (
        <div className="rounded-xl bg-[#16C784]/10 p-3.5 border border-[#16C784]/30 space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-bold text-[#16C784]">
            <BellRing className="h-4 w-4 shrink-0" />
            <span>
              {triggeredAlerts.length === 1
                ? 'یک هشدار قیمتی به سطح هدف رسید:'
                : `${formatAmount(triggeredAlerts.length)} هشدار قیمتی به سطح هدف رسیدند:`}
            </span>
          </div>
          <div className="space-y-1 text-xs text-[#F5F5F5]">
            {triggeredAlerts.map((al) => (
              <div key={al.id} className="flex flex-wrap items-center gap-2">
                <span>
                  {al.levelKind === 'RESISTANCE' ? 'رسیدن به مقاومت' : 'رسیدن به حمایت'}{' '}
                  <strong className="font-mono tabular-nums text-[#16C784]">
                    {formatAmount(al.targetPrice)} ریال
                  </strong>
                </span>
                {al.note && <span className="text-[#A6ABB3]">({al.note})</span>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Alert Creation Form */}
      <form onSubmit={handleAddAlert} className="rounded-xl bg-[#17191D] p-4 border border-white/5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-lg bg-[#252930] p-1 border border-white/5">
            <button
              type="button"
              onClick={() => setLevelKind('SUPPORT')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                levelKind === 'SUPPORT'
                  ? 'bg-[#16C784]/20 text-[#16C784] border border-[#16C784]/35'
                  : 'text-[#A6ABB3] hover:text-white'
              }`}
            >
              سطح حمایتی (کاهش به ≤)
            </button>
            <button
              type="button"
              onClick={() => setLevelKind('RESISTANCE')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                levelKind === 'RESISTANCE'
                  ? 'bg-[#EA5455]/20 text-[#EA5455] border border-[#EA5455]/35'
                  : 'text-[#A6ABB3] hover:text-white'
              }`}
            >
              سطح مقاومتی (افزایش به ≥)
            </button>
          </div>

          {currentPrice !== null && (
            <span className="text-xs text-[#A6ABB3] tabular-nums">
              قیمت فعلی: <strong className="text-[#F5F5F5]">{formatAmount(currentPrice)} ریال</strong>
            </span>
          )}
        </div>

        {/* Real reference quick-fill buttons */}
        {quickLevels.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-[#A6ABB3] ml-1">پرکردن از سطوح محاسبه‌شده:</span>
            {quickLevels.map((lv) => (
              <button
                key={`${lv.label}-${lv.value}`}
                type="button"
                onClick={() => {
                  setLevelKind(lv.kind);
                  setTargetInput(String(lv.value));
                  setNoteInput(lv.note);
                  setFormError(null);
                }}
                className="rounded-md bg-[#252930] px-2.5 py-1 text-[11px] text-[#A6ABB3] hover:text-[#FF8A00] border border-white/5 transition tabular-nums"
              >
                {lv.label}: {formatAmount(lv.value)}
              </button>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <div className="sm:col-span-5">
            <label className="block text-[11px] text-[#A6ABB3] mb-1">قیمت هدف (ریال)</label>
            <input
              type="text"
              inputMode="numeric"
              dir="ltr"
              value={targetInput}
              onChange={(e) => {
                setTargetInput(e.target.value);
                if (formError) setFormError(null);
              }}
              placeholder="مثلاً: 5200"
              className="w-full rounded-xl bg-[#252930] px-3 py-2 text-sm font-mono tabular-nums text-[#F5F5F5] placeholder-[#A6ABB3]/50 border border-white/10 focus:border-[#FF8A00] focus:outline-none text-left"
            />
            {parsedTarget !== null && (
              <div className="mt-1 flex items-center justify-between text-[11px] text-[#A6ABB3] tabular-nums">
                <span>معادل {formatAmount(Math.floor(parsedTarget / 10))} تومان</span>
                {targetDistancePct !== null && (
                  <span
                    dir="ltr"
                    className={
                      targetDistancePct > 0
                        ? 'text-[#16C784]'
                        : targetDistancePct < 0
                          ? 'text-[#EA5455]'
                          : 'text-[#A6ABB3]'
                    }
                  >
                    {targetDistancePct > 0 ? '+' : ''}
                    {targetDistancePct.toFixed(1)}%
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="sm:col-span-5">
            <label className="block text-[11px] text-[#A6ABB3] mb-1">یادداشت (اختیاری)</label>
            <input
              type="text"
              maxLength={80}
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="مثلاً: محدوده حمایت میانگین ۵۰ روزه"
              className="w-full rounded-xl bg-[#252930] px-3 py-2 text-xs text-[#F5F5F5] placeholder-[#A6ABB3]/50 border border-white/10 focus:border-[#FF8A00] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2 flex items-end">
            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#FF8A00] px-4 py-2 text-xs font-bold text-black transition hover:bg-[#ff9b26] whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              ثبت هشدار
            </button>
          </div>
        </div>

        {formError && (
          <div className="flex items-center gap-2 text-xs text-[#EA5455]">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span>{formError}</span>
          </div>
        )}
      </form>

      {/* Saved Alerts List for Current Symbol */}
      {symbolAlerts.length === 0 ? (
        <div className="rounded-xl bg-[#17191D]/60 p-4 text-center text-xs text-[#A6ABB3] border border-white/5">
          هنوز هشداری برای نماد «{symbol ?? insCode}» ثبت نشده است. از فرم بالا یک سطح حمایتی یا مقاومتی اضافه کنید.
        </div>
      ) : (
        <div className="space-y-2">
          {symbolAlerts.map((al) => {
            const isTriggered = al.active && al.triggeredAt !== null;
            const distPct =
              currentPrice !== null && currentPrice > 0
                ? ((al.targetPrice - currentPrice) * 100) / currentPrice
                : null;

            return (
              <div
                key={al.id}
                className={`flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#17191D] px-4 py-3 border ${
                  isTriggered
                    ? 'border-[#16C784]/40'
                    : al.active
                      ? 'border-white/5'
                      : 'border-white/5 opacity-60'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`font-bold ${
                        al.levelKind === 'RESISTANCE' ? 'text-[#EA5455]' : 'text-[#16C784]'
                      }`}
                    >
                      {al.levelKind === 'RESISTANCE' ? 'مقاومت (≥)' : 'حمایت (≤)'}
                    </span>
                    <span aria-hidden="true" className="text-[#A6ABB3]">·</span>
                    <span className="font-mono font-bold text-sm text-[#F5F5F5] tabular-nums">
                      {formatAmount(al.targetPrice)} ریال
                    </span>
                    {distPct !== null && (
                      <>
                        <span aria-hidden="true" className="text-[#A6ABB3]">·</span>
                        <span dir="ltr" className="text-[11px] text-[#A6ABB3] tabular-nums">
                          {distPct > 0 ? '+' : ''}
                          {distPct.toFixed(1)}% فاصله
                        </span>
                      </>
                    )}
                    <span aria-hidden="true" className="text-[#A6ABB3]">·</span>
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                        isTriggered
                          ? 'text-[#16C784]'
                          : al.active
                            ? 'text-[#FF8A00]'
                            : 'text-[#A6ABB3]'
                      }`}
                    >
                      {isTriggered ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          برخورد کرده
                        </>
                      ) : al.active ? (
                        'فعال و در حال پایش'
                      ) : (
                        'متوقف‌شده'
                      )}
                    </span>
                  </div>
                  {al.note && <p className="text-[11px] text-[#A6ABB3]">{al.note}</p>}
                </div>

                <div className="flex items-center gap-1.5">
                  {isTriggered && (
                    <button
                      type="button"
                      onClick={() => resetTrigger(al.id)}
                      title="پایش مجدد این سطح"
                      className="inline-flex items-center gap-1 rounded-lg bg-[#252930] px-2.5 py-1.5 text-[11px] text-[#16C784] hover:bg-[#16C784]/15 border border-white/5"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      پایش مجدد
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => toggleActive(al.id, al.active)}
                    title={al.active ? 'توقف موقت' : 'فعال‌سازی'}
                    className="rounded-lg bg-[#252930] p-1.5 text-[#A6ABB3] hover:text-white border border-white/5"
                  >
                    {al.active ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteAlert(al.id)}
                    title="حذف هشدار"
                    className="rounded-lg bg-[#252930] p-1.5 text-[#A6ABB3] hover:bg-[#EA5455]/15 hover:text-[#EA5455] border border-white/5"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
