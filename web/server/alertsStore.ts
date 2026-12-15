import fs from 'fs';
import path from 'path';
import { PriceDataService } from './priceService';

export type ServerAlertCondition = 'ABOVE' | 'BELOW';
export type ServerAlertLevelKind = 'SUPPORT' | 'RESISTANCE';

export interface ServerPriceAlert {
  id: string;
  insCode: string;
  symbol: string | null;
  condition: ServerAlertCondition;
  levelKind: ServerAlertLevelKind;
  targetPrice: number;
  note: string;
  active: boolean;
  createdAt: string;
  triggeredAt: string | null;
  triggeredPrice: number | null;
  lastCheckedAt: string | null;
}

const DATA_DIR = path.resolve(process.cwd(), 'server', 'data');
const ALERTS_FILE = path.resolve(DATA_DIR, 'alerts.json');

export class AlertsStore {
  private writeQueue: Promise<void> = Promise.resolve();

  private readAllRaw(): ServerPriceAlert[] {
    try {
      if (!fs.existsSync(ALERTS_FILE)) return [];
      const raw = fs.readFileSync(ALERTS_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (item): item is ServerPriceAlert =>
          Boolean(
            item &&
              typeof item === 'object' &&
              typeof item.id === 'string' &&
              /^[0-9]{5,30}$/.test(String(item.insCode ?? '')) &&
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

  private async saveAll(alerts: ServerPriceAlert[]): Promise<void> {
    this.writeQueue = this.writeQueue.then(async () => {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const tmp = `${ALERTS_FILE}.tmp`;
      await fs.promises.writeFile(tmp, JSON.stringify(alerts, null, 2), 'utf8');
      await fs.promises.rename(tmp, ALERTS_FILE);
    });
    await this.writeQueue;
  }

  public listAlerts(insCode?: string): ServerPriceAlert[] {
    const all = this.readAllRaw();
    const filtered = insCode ? all.filter((a) => a.insCode === insCode) : all;
    return filtered.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  public async createAlert(input: {
    id?: string;
    insCode: string;
    symbol: string | null;
    condition: ServerAlertCondition;
    levelKind: ServerAlertLevelKind;
    targetPrice: number;
    note?: string;
  }): Promise<ServerPriceAlert> {
    const all = this.readAllRaw();
    const duplicate = all.find(
      (a) =>
        a.insCode === input.insCode &&
        a.condition === input.condition &&
        a.targetPrice === input.targetPrice,
    );
    if (duplicate) {
      throw new Error('DUPLICATE_ALERT');
    }

    const safeId =
      input.id && /^[a-zA-Z0-9_-]{4,64}$/.test(input.id)
        ? input.id
        : `al_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    const entry: ServerPriceAlert = {
      id: safeId,
      insCode: input.insCode,
      symbol: input.symbol,
      condition: input.condition,
      levelKind: input.levelKind,
      targetPrice: Math.round(input.targetPrice),
      note: (input.note ?? '').trim().slice(0, 120),
      active: true,
      createdAt: new Date().toISOString(),
      triggeredAt: null,
      triggeredPrice: null,
      lastCheckedAt: null,
    };

    const next = [entry, ...all].slice(0, 200);
    await this.saveAll(next);
    return entry;
  }

  public async updateAlert(
    id: string,
    patch: { active?: boolean; resetTrigger?: boolean },
  ): Promise<ServerPriceAlert | null> {
    const all = this.readAllRaw();
    let updated: ServerPriceAlert | null = null;
    const next = all.map((al) => {
      if (al.id !== id) return al;
      updated = {
        ...al,
        active: typeof patch.active === 'boolean' ? patch.active : al.active,
        ...(patch.resetTrigger
          ? { triggeredAt: null, triggeredPrice: null, active: true }
          : {}),
      };
      return updated;
    });
    if (!updated) return null;
    await this.saveAll(next);
    return updated;
  }

  public async deleteAlert(id: string): Promise<boolean> {
    const all = this.readAllRaw();
    const next = all.filter((al) => al.id !== id);
    if (next.length === all.length) return false;
    await this.saveAll(next);
    return true;
  }

  public async evaluateActiveAlerts(
    priceService: PriceDataService,
    targetInsCode?: string,
  ): Promise<{ checked_symbols: number; newly_triggered: ServerPriceAlert[]; alerts: ServerPriceAlert[] }> {
    const all = this.readAllRaw();
    const pending = all.filter(
      (a) =>
        a.active &&
        a.triggeredAt === null &&
        (!targetInsCode || a.insCode === targetInsCode),
    );

    if (pending.length === 0) {
      return {
        checked_symbols: 0,
        newly_triggered: [],
        alerts: targetInsCode ? all.filter((a) => a.insCode === targetInsCode) : all,
      };
    }

    const uniqueInsCodes = Array.from(new Set(pending.map((a) => a.insCode)));
    const priceResults = await Promise.allSettled(
      uniqueInsCodes.map((code) => priceService.getPrice(code)),
    );

    const latestPrices = new Map<string, number>();
    priceResults.forEach((res, idx) => {
      if (res.status === 'fulfilled') {
        const p = res.value.item.last_price ?? res.value.item.closing_price;
        if (typeof p === 'number' && Number.isFinite(p) && p > 0) {
          latestPrices.set(uniqueInsCodes[idx], p);
        }
      }
    });

    const nowIso = new Date().toISOString();
    const newlyTriggered: ServerPriceAlert[] = [];
    let mutated = false;

    const next = all.map((al) => {
      const currentPrice = latestPrices.get(al.insCode);
      if (currentPrice === undefined) return al;
      if (!al.active || al.triggeredAt !== null) return al;
      if (targetInsCode && al.insCode !== targetInsCode) return al;

      mutated = true;
      const hit =
        al.condition === 'ABOVE'
          ? currentPrice >= al.targetPrice
          : currentPrice <= al.targetPrice;

      if (hit) {
        const triggered: ServerPriceAlert = {
          ...al,
          triggeredAt: nowIso,
          triggeredPrice: currentPrice,
          lastCheckedAt: nowIso,
        };
        newlyTriggered.push(triggered);
        return triggered;
      }

      return { ...al, lastCheckedAt: nowIso };
    });

    if (mutated) {
      await this.saveAll(next);
    }

    return {
      checked_symbols: latestPrices.size,
      newly_triggered: newlyTriggered,
      alerts: targetInsCode ? next.filter((a) => a.insCode === targetInsCode) : next,
    };
  }
}
