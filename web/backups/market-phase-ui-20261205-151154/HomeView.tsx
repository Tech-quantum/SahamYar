import React from 'react';
import {
  Activity,
  BarChart2,
  Calendar,
  Clock,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  formatAmount,
  formatMarketPhaseLabel,
} from '../services/api';
import { MarketOverviewResponse, MarketStatusResponse, TsetmcIndexItem } from '../types/market';
import { PriceChart } from './PriceChart';

interface HomeViewProps {
  marketStatus: MarketStatusResponse | null;
  marketOverview: MarketOverviewResponse | null;
  overviewLoading: boolean;
  overviewError?: string | null;
  onRefreshOverview: () => void;
  onSelectStock: (insCode: string) => void;
  onGoToMarket: () => void;
}

const FEATURED_SYMBOLS = [
  { insCode: '46348559193224090', symbol: 'فولاد', name: 'فولاد مبارکه اصفهان', market: 'بورس' },
  { insCode: '35425587644337450', symbol: 'فملی', name: 'ملی صنایع مس ایران', market: 'بورس' },
  { insCode: '7745894403636165', symbol: 'شپنا', name: 'پالایش نفت اصفهان', market: 'بورس' },
  { insCode: '65883838195688438', symbol: 'خودرو', name: 'ایران خودرو', market: 'بورس' },
  { insCode: '778253364357513', symbol: 'وبملت', name: 'بانک ملت', market: 'بورس' },
  { insCode: '2400322364771558', symbol: 'شستا', name: 'تامین اجتماعی', market: 'بورس' },
];

export const HomeView: React.FC<HomeViewProps> = ({
  marketStatus,
  marketOverview,
  overviewLoading,
  overviewError,
  onRefreshOverview,
  onSelectStock,
  onGoToMarket,
}) => {
  const isOpen = marketStatus?.market.status === 'open';
  const marketPhase = marketStatus?.market.phase;
  const marketStatusLabel = !marketStatus
    ? 'در حال بررسی...'
    : marketStatus.market.status === 'unknown'
      ? 'وضعیت بازار نامشخص'
      : marketPhase === 'pre_open'
        ? 'پیش‌گشایش • معاملات هنوز آغاز نشده'
        : marketPhase === 'continuous'
          ? 'بازار باز است • معاملات پیوسته'
          : marketPhase === 'post_market'
            ? 'پس از بازار • معاملات پیوسته پایان یافته'
            : marketStatus.market.is_trading_day
              ? 'روز معاملاتی • خارج از ساعات بازار'
              : 'روز غیرمعاملاتی / تعطیل';
  const bourseOverall = marketOverview?.bourse.overall_index ?? null;
  const bourseEqual = marketOverview?.bourse.equal_weight_index ?? null;
  const faraOverall = marketOverview?.farabourse.overall_index ?? null;

  const tehranTimeShort = marketStatus?.market.local_time
    ? marketStatus.market.local_time.slice(11, 19)
    : '—';

  return (
    <div className="space-y-6">
      {/* Live Tehran Market Status Card */}
      <div className="rounded-2xl bg-[#252930] p-5 border border-white/5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#F5F5F5] flex items-center gap-2">
              <Activity className="h-5 w-5 text-[#FF8A00]" />
              وضعیت زنده بازار سرمایه ایران
            </h2>
            <p className="mt-1 text-xs text-[#A6ABB3]">
              تقویم رسمی بورس تهران و فرابورس (منطقه زمانی Asia/Tehran)
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                !marketStatus || marketStatus.market.status === 'unknown'
                  ? 'bg-white/10 text-[#A6ABB3]'
                  : isOpen
                    ? 'bg-[#16C784]/15 text-[#16C784]'
                    : 'bg-[#FF8A00]/15 text-[#FF8A00]'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  !marketStatus || marketStatus.market.status === 'unknown'
                    ? 'bg-[#A6ABB3]'
                    : isOpen
                      ? 'bg-[#16C784]'
                      : 'bg-[#FF8A00]'
                }`}
              />
              {marketStatusLabel}
            </span>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl bg-[#17191D] p-3.5 border border-white/5">
            <div className="flex items-center gap-1.5 text-xs text-[#A6ABB3]">
              <Calendar className="h-3.5 w-3.5 text-[#FF8A00]" />
              تاریخ شمسی (تهران)
            </div>
            <div className="mt-1.5 text-base font-bold text-[#F5F5F5]">
              {marketStatus?.market.jalali_date ?? '—'}
            </div>
            <div className="mt-0.5 text-[11px] text-[#A6ABB3]">
              {marketStatus?.market.is_trading_day ? 'روز معاملاتی رسمی' : 'روز غیرمعاملاتی / تعطیل'}
            </div>
          </div>

          <div className="rounded-xl bg-[#17191D] p-3.5 border border-white/5">
            <div className="flex items-center gap-1.5 text-xs text-[#A6ABB3]">
              <Clock className="h-3.5 w-3.5 text-[#FF8A00]" />
              ساعت محلی تهران
            </div>
            <div className="mt-1.5 text-base font-bold text-[#F5F5F5]" dir="ltr">
              {tehranTimeShort}
            </div>
            <div className="mt-1 text-[10px] leading-5 text-[#A6ABB3]">
              <div>پیش‌گشایش: ۰۸:۴۵ تا ۰۹:۰۰</div>
              <div>معاملات پیوسته: ۰۹:۰۰ تا ۱۲:۳۰</div>
              <div>پس از بازار: ۱۲:۳۰ تا ۱۳:۰۰</div>
            </div>
          </div>

          <div className="rounded-xl bg-[#17191D] p-3.5 border border-white/5">
            <div className="text-xs text-[#A6ABB3]">بورس اوراق بهادار تهران</div>
            <div className="mt-1.5 text-base font-bold text-[#F5F5F5]">
              {marketStatus ? formatMarketPhaseLabel(marketStatus.market.phase) : '—'}
            </div>
            <div className="mt-0.5 text-[11px] text-[#A6ABB3]">
              {marketOverview?.data_status === 'available' || marketOverview?.data_status === 'partial'
                ? 'اتصال زنده TSETMC برقرار'
                : 'در انتظار دریافت شاخص'}
            </div>
          </div>

          <div className="rounded-xl bg-[#17191D] p-3.5 border border-white/5">
            <div className="text-xs text-[#A6ABB3]">فرابورس ایران</div>
            <div className="mt-1.5 text-base font-bold text-[#F5F5F5]">
              {marketStatus ? formatMarketPhaseLabel(marketStatus.market.phase) : '—'}
            </div>
            <div className="mt-0.5 text-[11px] text-[#A6ABB3]">
              {marketStatus?.calendar.today_holidays?.length
                ? marketStatus.calendar.today_holidays[0].name
                : 'بدون رویداد تعطیلی امروز'}
            </div>
          </div>
        </div>
      </div>

      {/* Live Indices Overview */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-[#F5F5F5] flex items-center gap-2">
            <BarChart2 className="h-4 w-4 text-[#FF8A00]" />
            نمای کلی شاخص‌های بازار ایران (TSETMC)
          </h3>
          <button
            type="button"
            onClick={onRefreshOverview}
            disabled={overviewLoading}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#252930] px-3 py-1.5 text-xs font-medium text-[#A6ABB3] hover:text-white border border-white/5 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${overviewLoading ? 'animate-spin text-[#FF8A00]' : ''}`} />
            به‌روزرسانی شاخص‌ها
          </button>
        </div>

        {(overviewError || marketOverview?.error) && (
          <div className="rounded-xl bg-[#EA5455]/10 p-3 text-xs text-[#EA5455] border border-[#EA5455]/20">
            {overviewError ?? marketOverview?.error}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <IndexCard title="شاخص کل بورس" item={bourseOverall} highlight />
          <IndexCard title="شاخص کل هم‌وزن" item={bourseEqual} />
          <IndexCard title="شاخص کل فرابورس" item={faraOverall} />
        </div>
      </div>

      {/* Overall Index Historical Chart */}
      {marketOverview && marketOverview.overall_index_history.length > 1 && (
        <PriceChart
          title="روند تاریخی شاخص کل بورس تهران"
          unit="واحد"
          points={marketOverview.overall_index_history.slice(-365)}
          showMovingAverages={false}
        />
      )}

      {/* Sector Indices + Featured Iranian Stocks */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Sector Movers */}
        <div className="rounded-2xl bg-[#252930] p-5 border border-white/5">
          <h3 className="text-sm font-bold text-[#F5F5F5] mb-3">
            شاخص صنایع منتخب بورس
          </h3>
          {!marketOverview || marketOverview.bourse.sectors.length === 0 ? (
            <p className="text-xs text-[#A6ABB3]">
              {overviewLoading ? 'در حال دریافت شاخص صنایع...' : 'داده‌ای برای صنایع دریافت نشد.'}
            </p>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto pl-1">
              {marketOverview.bourse.sectors.map((sec) => {
                const pos = sec.percent > 0;
                const neg = sec.percent < 0;
                return (
                  <div
                    key={sec.ins_code}
                    className="flex items-center justify-between rounded-xl bg-[#17191D] px-3.5 py-2.5 text-xs border border-white/5"
                  >
                    <span className="font-medium text-[#F5F5F5]">{sec.name}</span>
                    <div className="flex items-center gap-3">
                      <span className="text-[#A6ABB3]" dir="ltr">
                        {formatAmount(sec.value, 0)}
                      </span>
                      <span
                        dir="ltr"
                        className={`min-w-[60px] text-left font-bold ${
                          pos ? 'text-[#16C784]' : neg ? 'text-[#EA5455]' : 'text-[#A6ABB3]'
                        }`}
                      >
                        {pos ? '+' : ''}
                        {sec.percent.toFixed(2)}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Featured Stocks Quick Access */}
        <div className="rounded-2xl bg-[#252930] p-5 border border-white/5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-[#F5F5F5]">
              دسترسی سریع به نمادهای شاخص‌ساز برای تحلیل
            </h3>
            <button
              type="button"
              onClick={onGoToMarket}
              className="text-xs text-[#FF8A00] hover:underline"
            >
              جستجوی تمام نمادها ←
            </button>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {FEATURED_SYMBOLS.map((sym) => (
              <button
                key={sym.insCode}
                type="button"
                onClick={() => onSelectStock(sym.insCode)}
                className="flex items-center justify-between rounded-xl bg-[#17191D] p-3.5 text-right border border-white/5 transition hover:border-[#FF8A00]/50 hover:bg-[#1c1f25]"
              >
                <div>
                  <div className="text-base font-bold text-[#FF8A00]">{sym.symbol}</div>
                  <div className="mt-0.5 text-xs text-[#A6ABB3]">{sym.name}</div>
                </div>
                <span className="rounded-lg bg-white/5 px-2 py-1 text-[11px] text-[#A6ABB3]">
                  تحلیل ↗
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

const IndexCard: React.FC<{
  title: string;
  item: TsetmcIndexItem | null;
  highlight?: boolean;
}> = ({ title, item, highlight }) => {
  const pos = (item?.change ?? 0) > 0;
  const neg = (item?.change ?? 0) < 0;

  return (
    <div
      className={`rounded-2xl bg-[#252930] p-4 sm:p-5 border ${
        highlight ? 'border-[#FF8A00]/30' : 'border-white/5'
      }`}
    >
      <div className="text-xs text-[#A6ABB3]">{title}</div>
      <div
        className={`mt-2 text-2xl font-extrabold ${
          highlight ? 'text-[#FF8A00]' : 'text-[#F5F5F5]'
        }`}
      >
        {item ? formatAmount(item.value, 2) : '—'}
      </div>
      <div className="mt-2 flex items-center justify-between text-xs font-semibold">
        {item ? (
          <>
            <span
              className={`inline-flex items-center gap-1 ${
                pos ? 'text-[#16C784]' : neg ? 'text-[#EA5455]' : 'text-[#A6ABB3]'
              }`}
            >
              {pos && <TrendingUp className="h-3.5 w-3.5" />}
              {neg && <TrendingDown className="h-3.5 w-3.5" />}
              {formatAmount(item.change, 2)}
            </span>
            <span
              dir="ltr"
              className={pos ? 'text-[#16C784]' : neg ? 'text-[#EA5455]' : 'text-[#A6ABB3]'}
            >
              {pos ? '+' : ''}
              {item.percent.toFixed(2)}%
            </span>
          </>
        ) : (
          <span className="text-[#A6ABB3]">در انتظار دریافت داده</span>
        )}
      </div>
    </div>
  );
};
