import fs from 'fs';
import path from 'path';
import { MarketRegimeResponse } from './marketRegime';

export interface RegimeHistorySnapshot {
  snapshot_id: string;
  recorded_at: string;
  macro_regime_label: string;
  stock_regime: string;
  stock_risk_score: number | null;
  geopolitical_regime: string;
  operations_regime: string;
  macro_regime: string;
  liquidity_regime: string;
  sectors_regime: string;
}

export interface RegimeTransitionEvent {
  axis_title: string;
  from_label: string;
  to_label: string;
  changed_at: string;
}

export class RegimeHistoryStore {
  private readonly filePath: string;
  private snapshots: RegimeHistorySnapshot[] = [];

  constructor() {
    const dataDir = path.resolve(process.cwd(), 'server', 'data');
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    this.filePath = path.join(dataDir, 'regime_history.json');
    this.load();
  }

  private load(): void {
    try {
      if (!fs.existsSync(this.filePath)) {
        this.snapshots = [];
        return;
      }
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf-8')) as {
        snapshots?: RegimeHistorySnapshot[];
      };
      this.snapshots = Array.isArray(parsed?.snapshots) ? parsed.snapshots : [];
    } catch {
      this.snapshots = [];
    }
  }

  private save(): void {
    try {
      fs.writeFileSync(
        this.filePath,
        JSON.stringify({ snapshots: this.snapshots.slice(-120) }, null, 2),
        'utf-8',
      );
    } catch (err) {
      console.error('[RegimeHistoryStore] save failed:', err);
    }
  }

  public recordSnapshot(regime: MarketRegimeResponse): {
    recorded: boolean;
    transitions: RegimeTransitionEvent[];
  } {
    const byId = new Map(regime.axes.map((a) => [a.axis_id, a]));
    const candidate: RegimeHistorySnapshot = {
      snapshot_id: `${Date.now()}`,
      recorded_at: regime.retrieved_at,
      macro_regime_label: regime.composite.macro_regime_label,
      stock_regime: byId.get('stock_regime')?.regime_label ?? 'نامشخص',
      stock_risk_score: byId.get('stock_regime')?.risk_score ?? null,
      geopolitical_regime: byId.get('geopolitical')?.regime_label ?? 'نامشخص',
      operations_regime: byId.get('market_operations')?.regime_label ?? 'نامشخص',
      macro_regime: byId.get('macro_economy')?.regime_label ?? 'نامشخص',
      liquidity_regime: byId.get('liquidity_flow')?.regime_label ?? 'نامشخص',
      sectors_regime: byId.get('sectors_parallel')?.regime_label ?? 'نامشخص',
    };

    const prev = this.snapshots[this.snapshots.length - 1];
    const transitions = prev ? this.diffSnapshots(prev, candidate) : [];

    const elapsedMs = prev ? Date.now() - Date.parse(prev.recorded_at) : Infinity;
    const shouldAppend = !prev || transitions.length > 0 || elapsedMs >= 15 * 60_000;

    if (shouldAppend) {
      this.snapshots.push(candidate);
      if (this.snapshots.length > 120) {
        this.snapshots = this.snapshots.slice(-120);
      }
      this.save();
    }

    return {
      recorded: shouldAppend,
      transitions: transitions.length > 0 ? transitions : this.getRecentTransitions(),
    };
  }

  private diffSnapshots(
    prev: RegimeHistorySnapshot,
    curr: RegimeHistorySnapshot,
  ): RegimeTransitionEvent[] {
    const diffs: RegimeTransitionEvent[] = [];
    const pairs: [string, string, string][] = [
      ['رژیم بازار سهام', prev.stock_regime, curr.stock_regime],
      ['ژئوپلیتیک و تنش', prev.geopolitical_regime, curr.geopolitical_regime],
      ['عملیات بازار سرمایه', prev.operations_regime, curr.operations_regime],
      ['اقتصاد کلان', prev.macro_regime, curr.macro_regime],
      ['نقدینگی و جریان پول', prev.liquidity_regime, curr.liquidity_regime],
      ['صنایع و بازارهای موازی', prev.sectors_regime, curr.sectors_regime],
    ];
    for (const [axisTitle, fromLabel, toLabel] of pairs) {
      if (fromLabel !== toLabel) {
        diffs.push({
          axis_title: axisTitle,
          from_label: fromLabel,
          to_label: toLabel,
          changed_at: curr.recorded_at,
        });
      }
    }
    return diffs;
  }

  public getRecentTransitions(): RegimeTransitionEvent[] {
    const events: RegimeTransitionEvent[] = [];
    for (let i = this.snapshots.length - 1; i > 0; i--) {
      const diffs = this.diffSnapshots(this.snapshots[i - 1], this.snapshots[i]);
      events.push(...diffs);
      if (events.length >= 12) break;
    }
    return events.slice(0, 12);
  }

  public getHistory(limit = 30): {
    count: number;
    snapshots: RegimeHistorySnapshot[];
    transitions: RegimeTransitionEvent[];
  } {
    const sliced = this.snapshots.slice(-limit).reverse();
    return {
      count: this.snapshots.length,
      snapshots: sliced,
      transitions: this.getRecentTransitions(),
    };
  }
}
