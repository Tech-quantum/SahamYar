import React, { useEffect, useState } from 'react';
import { CalendarDays, CheckCircle2, Server, ShieldCheck } from 'lucide-react';
import { formatIsoDateToJalali, sahamyarApi } from '../services/api';
import { HealthResponse, MarketStatusResponse } from '../types/market';

interface SystemStatusViewProps {
  marketStatus: MarketStatusResponse | null;
}

export const SystemStatusView: React.FC<SystemStatusViewProps> = ({ marketStatus }) => {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);

  useEffect(() => {
    sahamyarApi
      .getHealth()
      .then(setHealth)
      .catch((err) => setHealthError((err as Error).message));
  }, []);

  return (
    <div className="space-y-5">
      {/* Backend Connection & Architecture Status */}
      <div className="rounded-2xl bg-[#252930] p-5 border border-white/5">
        <h2 className="text-lg font-bold text-[#FF8A00] flex items-center gap-2">
          <Server className="h-5 w-5" />
          وضعیت اتصال بک‌اند و فرانت‌اند سهام‌یار
        </h2>
        <p className="mt-1 text-xs leading-6 text-[#A6ABB3]">
          تمام درخواست‌های جستجو، قیمت لحظه‌ای، تاریخچه، اندیکاتورهای تکنیکال، تقویم بازار و استعلام کدال به صورت مستقیم از طریق API بک‌اند (<span className="font-mono">/api/v1/*</span>) انجام می‌شود.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-[#17191D] p-3.5 border border-white/5">
            <div className="text-xs text-[#A6ABB3]">وضعیت سرور API (/health)</div>
            <div className="mt-1.5 flex items-center gap-2 text-sm font-bold">
              {health ? (
                <>
                  <CheckCircle2 className="h-4 w-4 text-[#16C784]" />
                  <span className="text-[#16C784]">متصل ({health.status})</span>
                </>
              ) : (
                <span className="text-[#EA5455]">{healthError ?? 'در حال بررسی...'}</span>
              )}
            </div>
          </div>

          <div className="rounded-xl bg-[#17191D] p-3.5 border border-white/5">
            <div className="text-xs text-[#A6ABB3]">تقویم معاملاتی بارگذاری‌شده</div>
            <div className="mt-1.5 text-sm font-bold text-[#F5F5F5]">
              {marketStatus?.calendar.available
                ? `سال ${marketStatus.calendar.jalali_year} هجری شمسی`
                : 'ناموجود'}
            </div>
          </div>

          <div className="rounded-xl bg-[#17191D] p-3.5 border border-white/5">
            <div className="text-xs text-[#A6ABB3]">منبع اصلی داده بازار</div>
            <div className="mt-1.5 text-sm font-bold text-[#FF8A00]">
              TSETMC Public JSON API
            </div>
          </div>
        </div>
      </div>

      {/* Data Integrity Rules */}
      <div className="rounded-2xl bg-[#252930] p-5 border border-white/5">
        <h3 className="text-sm font-bold text-[#F5F5F5] flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[#16C784]" />
          اصول صحت داده و شفافیت تحلیلی سهام‌یار
        </h3>
        <ul className="mt-3 space-y-2 text-xs leading-6 text-[#A6ABB3]">
          <li>• داده‌های مفقود هرگز صفر در نظر گرفته نمی‌شوند و هیچ قیمت، اندیکاتور یا سیگنال جعلی تولید نمی‌شود.</li>
          <li>• محاسبات تکنیکال (SMA، EMA، RSI، MACD، بولینگر، ATR، استوکستیک، OBV) روی توالی پیوسته کندل‌های معتبر در سرور انجام می‌شود.</li>
          <li>• تا زمانی که لایه‌های بنیادی چنددوره‌ای، اقتصاد کلان، ریسک سیاسی و بازارهای جهانی متصل نشوند، پیشنهاد قطعی خرید/فروش صادر نمی‌شود (`INSUFFICIENT_DATA`).</li>
          <li>• ابزارهای غیرسهامی (صندوق، اوراق بدهی، سایر) بدون شاخص‌های تکنیکال سهام‌محور برچسب‌گذاری می‌شوند (`NOT_SUPPORTED`).</li>
        </ul>
      </div>

      {/* Official 1405 Holidays */}
      {marketStatus?.calendar.holidays && marketStatus.calendar.holidays.length > 0 && (
        <div className="rounded-2xl bg-[#252930] p-5 border border-white/5">
          <h3 className="text-sm font-bold text-[#F5F5F5] mb-2 flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-[#FF8A00]" />
            تعطیلات رسمی تقویم سال ۱۴۰۵
          </h3>
          <p className="text-[11px] text-[#A6ABB3] mb-3">
            منبع: {marketStatus.calendar.source}
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {marketStatus.calendar.holidays.map((h) => (
              <div
                key={h.date}
                className="flex items-center justify-between rounded-xl bg-[#17191D] px-3 py-2 text-xs border border-white/5"
              >
                <span className="text-[#F5F5F5] truncate pl-2">{h.name}</span>
                <span className="shrink-0 font-mono text-[#FF8A00]">
                  {formatIsoDateToJalali(h.date)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
