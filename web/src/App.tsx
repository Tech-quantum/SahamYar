import { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart3, Home, MoreHorizontal, Search, Star } from 'lucide-react';
import { AnalysisHubView } from './components/AnalysisHubView';
import { HomeView } from './components/HomeView';
import { MarketSearchView } from './components/MarketSearchView';
import { StockDetailPanel } from './components/StockDetailPanel';
import { SystemStatusView } from './components/SystemStatusView';
import { WatchlistView } from './components/WatchlistView';
import { formatMarketPhaseLabel, sahamyarApi } from './services/api';
import { MarketOverviewResponse, MarketStatusResponse, WatchlistEntry } from './types/market';
import { GlobalSnackbar } from './components/GlobalSnackbar';

type TabKey = 'home' | 'market' | 'analysis' | 'watchlist' | 'more';

const WATCHLIST_STORAGE_KEY = 'sahamyar_watchlist_v1';
const DEFAULT_ANALYSIS_CODE = '46348559193224090'; // فولاد مبارکه اصفهان

const NAV_ITEMS: { key: TabKey; label: string; icon: typeof Home }[] = [
  { key: 'home', label: 'خانه', icon: Home },
  { key: 'market', label: 'بازار', icon: Search },
  { key: 'analysis', label: 'تحلیل‌ها', icon: BarChart3 },
  { key: 'watchlist', label: 'دیده‌بان', icon: Star },
  { key: 'more', label: 'بیشتر', icon: MoreHorizontal },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const [detailInsCode, setDetailInsCode] = useState<string | null>(null);
  const [analysisInsCode, setAnalysisInsCode] = useState<string>(DEFAULT_ANALYSIS_CODE);

  const [marketStatus, setMarketStatus] = useState<MarketStatusResponse | null>(null);
  const [marketOverview, setMarketOverview] = useState<MarketOverviewResponse | null>(null);
  const [overviewLoading, setOverviewLoading] = useState<boolean>(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const [watchlist, setWatchlist] = useState<WatchlistEntry[]>(() => {
    try {
      const raw = localStorage.getItem(WATCHLIST_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore invalid storage
    }
    return [
      {
        insCode: '46348559193224090',
        symbol: 'فولاد',
        name: 'فولاد مبارکه اصفهان',
        market: 'بورس',
        category: 'COMMON_STOCK',
        categoryLabel: 'سهام',
      },
      {
        insCode: '35425587644337450',
        symbol: 'فملی',
        name: 'ملی صنایع مس ایران',
        market: 'بورس',
        category: 'COMMON_STOCK',
        categoryLabel: 'سهام',
      },
    ];
  });

  useEffect(() => {
    try {
      localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(watchlist));
    } catch {
      // ignore storage quota errors
    }
  }, [watchlist]);

  const watchlistIds = useMemo(() => new Set(watchlist.map((w) => w.insCode)), [watchlist]);

  const toggleWatch = useCallback((entry: WatchlistEntry) => {
    setWatchlist((prev) => {
      const exists = prev.some((w) => w.insCode === entry.insCode);
      if (exists) return prev.filter((w) => w.insCode !== entry.insCode);
      return [entry, ...prev];
    });
  }, []);

  const removeWatch = useCallback((insCode: string) => {
    setWatchlist((prev) => prev.filter((w) => w.insCode !== insCode));
  }, []);

  const fetchMarketData = useCallback(async (signal?: AbortSignal) => {
    setOverviewLoading(true);
    setOverviewError(null);
    const [statusRes, overviewRes] = await Promise.allSettled([
      sahamyarApi.getMarketStatus(signal),
      sahamyarApi.getMarketOverview(signal),
    ]);
    if (signal?.aborted) return;

    if (statusRes.status === 'fulfilled') {
      setMarketStatus(statusRes.value);
    }

    if (overviewRes.status === 'fulfilled') {
      setMarketOverview(overviewRes.value);
    } else if (overviewRes.reason instanceof Error && overviewRes.reason.name !== 'AbortError') {
      setOverviewError(overviewRes.reason.message || 'خطا در دریافت نمای کلی بازار.');
    }

    if (statusRes.status === 'rejected' && statusRes.reason instanceof Error && statusRes.reason.name !== 'AbortError' && !overviewError) {
      setOverviewError((prev) => prev ?? (statusRes.reason as Error).message);
    }

    setOverviewLoading(false);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchMarketData(controller.signal);
    const timer = setInterval(() => fetchMarketData(), 60_000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [fetchMarketData]);

  const openStock = (insCode: string) => {
    setAnalysisInsCode(insCode);
    setDetailInsCode(insCode);
  };

  return (
    <div className="min-h-screen bg-[#17191D] text-[#F5F5F5] pb-20 md:pb-8">
      <GlobalSnackbar />
      {/* Top Bar */}
      <header className="sticky top-0 z-40 border-b border-white/5 bg-[#17191D]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#252930] text-lg font-extrabold text-[#FF8A00] border border-[#FF8A00]/25">
              ش
            </div>
            <div>
              <h1 className="text-lg font-extrabold text-[#FF8A00] leading-tight">سهام‌یار</h1>
              <p className="text-[11px] text-[#A6ABB3]">دستیار هوشمند بازار سرمایه ایران</p>
            </div>
          </div>

          {/* Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-1.5 rounded-xl bg-[#252930] p-1 border border-white/5">
            {NAV_ITEMS.map(({ key, label, icon: Icon }) => {
              const active = !detailInsCode && activeTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setDetailInsCode(null);
                    setActiveTab(key);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                    active
                      ? 'bg-[#FF8A00] text-black'
                      : 'text-[#A6ABB3] hover:text-white hover:bg-white/5'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </button>
              );
            })}
          </nav>

          {/* Compact Tehran Market Pill */}
          <div className="hidden sm:flex items-center gap-2 rounded-xl bg-[#252930] px-3 py-1.5 text-xs border border-white/5">
            <span
              className={`h-2 w-2 rounded-full ${
                marketStatus?.market.status === 'open' ? 'bg-[#16C784]' : 'bg-[#FF8A00]'
              }`}
            />
            <span className="text-[#A6ABB3]">
              {marketStatus
                ? `${marketStatus.market.jalali_date} • ${formatMarketPhaseLabel(
                    marketStatus.market.phase,
                  )}`
                : 'اتصال به سرور...'}
            </span>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {detailInsCode ? (
          <StockDetailPanel
            insCode={detailInsCode}
            onBack={() => setDetailInsCode(null)}
            isWatched={watchlistIds.has(detailInsCode)}
            onToggleWatch={toggleWatch}
          />
        ) : (
          <>
            {activeTab === 'home' && (
              <HomeView
                marketStatus={marketStatus}
                marketOverview={marketOverview}
                overviewLoading={overviewLoading}
                overviewError={overviewError}
                onRefreshOverview={() => fetchMarketData()}
                onSelectStock={openStock}
                onGoToMarket={() => setActiveTab('market')}
              />
            )}

            {activeTab === 'market' && (
              <MarketSearchView
                onSelectStock={openStock}
                watchlistIds={watchlistIds}
                onToggleWatch={toggleWatch}
              />
            )}

            {activeTab === 'analysis' && (
              <AnalysisHubView
                selectedInsCode={analysisInsCode}
                onSelectInsCode={setAnalysisInsCode}
                watchlist={watchlist}
                watchlistIds={watchlistIds}
                onToggleWatch={toggleWatch}
              />
            )}

            {activeTab === 'watchlist' && (
              <WatchlistView
                items={watchlist}
                onSelectStock={openStock}
                onRemove={removeWatch}
              />
            )}

            {activeTab === 'more' && <SystemStatusView marketStatus={marketStatus} />}
          </>
        )}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 flex items-center justify-around border-t border-white/10 bg-[#252930]/95 py-2 backdrop-blur-md md:hidden">
        {NAV_ITEMS.map(({ key, label, icon: Icon }) => {
          const active = !detailInsCode && activeTab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => {
                setDetailInsCode(null);
                setActiveTab(key);
              }}
              className={`flex flex-col items-center gap-1 px-3 py-1 text-[11px] font-medium ${
                active ? 'text-[#FF8A00]' : 'text-[#A6ABB3]'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
