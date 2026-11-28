import { MarketCalendarService } from './marketCalendar';
import { TsetmcClient, ProviderSchemaError, ProviderUnavailable } from './tsetmc';

export type SubscriptionPriority = 'alert' | 'watchlist' | 'background';

const PRIORITY_INTERVALS: Record<SubscriptionPriority, number> = {
  alert: 20,
  watchlist: 60,
  background: 180,
};

interface PriceCacheEntry {
  item: Awaited<ReturnType<TsetmcClient['getClosingPriceInfo']>>;
  fetchedAt: string;
  fetchedAtMs: number;
}

export class PriceDataService {
  private cache = new Map<string, PriceCacheEntry>();
  private inFlight = new Map<string, Promise<PriceCacheEntry>>();
  private readonly maxEntries = 1000;

  constructor(
    private readonly provider: TsetmcClient,
    private readonly calendar: MarketCalendarService,
  ) {}

  public async getPrice(
    insCode: string,
    options?: { forceRefresh?: boolean; priority?: SubscriptionPriority },
  ) {
    const code = insCode.trim();
    const status = this.calendar.getStatus();
    const priorityInterval = options?.priority ? PRIORITY_INTERVALS[options.priority] : 180;
    const effectiveIntervalMs = Math.max(status.interval_seconds, priorityInterval) * 1000;

    const cached = this.cache.get(code);
    const ageMs = cached ? Date.now() - cached.fetchedAtMs : Infinity;

    if (cached && !options?.forceRefresh && ageMs < effectiveIntervalMs) {
      // Touch LRU
      this.cache.delete(code);
      this.cache.set(code, cached);
      return {
        source: 'TSETMC',
        ins_code: code,
        item: cached.item,
        retrieved_at: cached.fetchedAt,
        data_status: 'fresh' as const,
        market_phase: status.phase,
        refresh_interval_seconds: status.interval_seconds,
      };
    }

    try {
      let pending = this.inFlight.get(code);
      if (!pending) {
        pending = (async () => {
          const item = await this.provider.getClosingPriceInfo(code);
          const entry: PriceCacheEntry = {
            item,
            fetchedAt: new Date().toISOString(),
            fetchedAtMs: Date.now(),
          };
          if (this.cache.size >= this.maxEntries) {
            const oldestKey = this.cache.keys().next().value;
            if (oldestKey) this.cache.delete(oldestKey);
          }
          this.cache.delete(code);
          this.cache.set(code, entry);
          return entry;
        })();
        this.inFlight.set(code, pending);
      }

      const fresh = await pending;
      return {
        source: 'TSETMC',
        ins_code: code,
        item: fresh.item,
        retrieved_at: fresh.fetchedAt,
        data_status: 'fresh' as const,
        market_phase: status.phase,
        refresh_interval_seconds: status.interval_seconds,
      };
    } catch (err) {
      if (
        cached &&
        (err instanceof ProviderUnavailable || err instanceof ProviderSchemaError)
      ) {
        return {
          source: 'TSETMC',
          ins_code: code,
          item: cached.item,
          retrieved_at: cached.fetchedAt,
          data_status: 'stale' as const,
          market_phase: status.phase,
          refresh_interval_seconds: status.interval_seconds,
          last_error: 'Price provider temporarily unavailable.',
        };
      }
      throw err;
    } finally {
      this.inFlight.delete(code);
    }
  }
}
