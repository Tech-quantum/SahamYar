/**
 * Offline parser & standardizer for Codal financial-statement HTML,
 * ported faithfully from SahamYar Python backend (backend/app/providers/codal.py).
 */

export const STATEMENT_NAMES = [
  'income_statement',
  'comprehensive_income',
  'balance_sheet',
  'equity_changes',
  'cash_flow',
] as const;

export type StatementName = (typeof STATEMENT_NAMES)[number];

export interface HtmlCell {
  tag: string;
  classes: string[];
  rowspan: string;
  colspan: string;
  text: string;
  normalized_text: string;
  span_origin?: boolean;
}

const DIGIT_MAP: Record<string, string> = {
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
  '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
};

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&zwnj;/gi, '\u200c')
    .replace(/&rlm;/gi, '\u200f')
    .replace(/&lrm;/gi, '\u200e')
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    });
}

export function normalizeText(value: string): string {
  let out = '';
  for (const ch of value) {
    out += DIGIT_MAP[ch] ?? ch;
  }
  out = out
    .replace(/\u200c/g, ' ')
    .replace(/\u200f/g, '')
    .replace(/\u200e/g, '')
    .replace(/\u00a0/g, ' ');
  return out.replace(/\s+/g, ' ').trim();
}

export function normalizeLabel(value: string): string {
  let text = normalizeText(value);
  text = text.replace(/ي/g, 'ی').replace(/ى/g, 'ی').replace(/ك/g, 'ک');
  text = text.replace(/[\u064b-\u065f\u0670\u0640]/g, '');
  text = text.replace(/[()[\]{}،؛:,.٪%]/g, ' ');
  return text.replace(/\s+/g, ' ').trim();
}

export function parseFinancialNumber(value: string): string | null {
  let text = normalizeText(value);
  if (!text || text === '-' || text === '—' || text === '–') return null;

  const negative = text.startsWith('(') && text.endsWith(')');
  if (negative) {
    text = text.slice(1, -1).trim();
  }

  text = text
    .replace(/,/g, '')
    .replace(/٬/g, '')
    .replace(/٫/g, '.')
    .replace(/%/g, '')
    .replace(/−/g, '-')
    .replace(/٪/g, '')
    .trim();

  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(text)) return null;
  const num = Number(text);
  if (!Number.isFinite(num)) return null;

  const unsigned = text.replace(/^[+-]/, '');
  if (negative) {
    return num === 0 ? '0' : `-${unsigned}`;
  }
  return text.startsWith('-') && num !== 0 ? text : unsigned;
}

function getAttr(attrString: string, name: string): string | null {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const m = re.exec(attrString);
  if (!m) return null;
  return m[1] ?? m[2] ?? m[3] ?? '';
}

function extractFirstTable(sectionHtml: string): HtmlCell[][] {
  const tokenRe = /<(\/?)(table|tr|td|th)\b([^>]*)>/gi;
  let tableDepth = 0;
  let foundTable = false;
  let finished = false;
  const rows: HtmlCell[][] = [];
  let currentRow: HtmlCell[] | null = null;
  let currentCell: HtmlCell | null = null;
  let cellDataStart = -1;

  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(sectionHtml)) !== null) {
    const isEnd = match[1] === '/';
    const tag = match[2].toLowerCase();
    const attrs = match[3] ?? '';
    const tagStart = match.index;
    const tagEnd = tokenRe.lastIndex;

    if (tag === 'table') {
      if (!isEnd) {
        if (!foundTable) {
          foundTable = true;
          tableDepth = 1;
        } else if (tableDepth > 0) {
          tableDepth += 1;
        }
      } else if (tableDepth > 0) {
        tableDepth -= 1;
        if (tableDepth === 0) {
          finished = true;
          break;
        }
      }
      continue;
    }

    if (tableDepth !== 1 || finished) continue;

    if (tag === 'tr') {
      if (!isEnd) {
        currentRow = [];
      } else if (currentRow !== null) {
        rows.push(currentRow);
        currentRow = null;
      }
    } else if (tag === 'td' || tag === 'th') {
      if (!isEnd) {
        const clsRaw = getAttr(attrs, 'class') ?? '';
        currentCell = {
          tag,
          classes: clsRaw.split(/\s+/).filter(Boolean),
          rowspan: getAttr(attrs, 'rowspan') ?? '1',
          colspan: getAttr(attrs, 'colspan') ?? '1',
          text: '',
          normalized_text: '',
        };
        cellDataStart = tagEnd;
      } else if (currentCell !== null) {
        const innerRaw =
          cellDataStart >= 0 ? sectionHtml.slice(cellDataStart, tagStart) : '';
        const textOnly = decodeHtmlEntities(innerRaw.replace(/<[^>]+>/g, ''));
        currentCell.text = textOnly;
        currentCell.normalized_text = normalizeText(textOnly);
        if (currentRow !== null) {
          currentRow.push(currentCell);
        }
        currentCell = null;
        cellDataStart = -1;
      }
    }
  }

  return foundTable && rows.length > 0 ? rows : [];
}

export function expandTableRows(rows: HtmlCell[][]): HtmlCell[][] {
  const expanded: HtmlCell[][] = [];
  const active = new Map<number, { cell: HtmlCell; remaining: number }>();

  for (const sourceRow of rows) {
    const row: (HtmlCell | null)[] = [];

    for (const [col, entry] of Array.from(active.entries())) {
      while (row.length <= col) row.push(null);
      row[col] = { ...entry.cell, span_origin: true };
      if (entry.remaining <= 1) {
        active.delete(col);
      } else {
        active.set(col, { cell: entry.cell, remaining: entry.remaining - 1 });
      }
    }

    let col = 0;
    for (const cell of sourceRow) {
      while (col < row.length && row[col] !== null) col++;
      const colspan = Math.max(1, parseInt(cell.colspan, 10) || 1);
      const rowspan = Math.max(1, parseInt(cell.rowspan, 10) || 1);

      for (let offset = 0; offset < colspan; offset++) {
        const target = col + offset;
        while (row.length <= target) row.push(null);
        const placed: HtmlCell = { ...cell };
        if (offset > 0) placed.span_origin = true;
        row[target] = placed;
        if (rowspan > 1) {
          active.set(target, { cell, remaining: rowspan - 1 });
        }
      }
      col += colspan;
    }

    expanded.push(
      row.map(
        (c) =>
          c ?? {
            tag: 'td',
            classes: [],
            rowspan: '1',
            colspan: '1',
            text: '',
            normalized_text: '',
            span_origin: true,
          },
      ),
    );
  }

  const maxWidth = expanded.reduce((m, r) => Math.max(m, r.length), 0);
  for (const r of expanded) {
    while (r.length < maxWidth) {
      r.push({
        tag: 'td',
        classes: [],
        rowspan: '1',
        colspan: '1',
        text: '',
        normalized_text: '',
        span_origin: true,
      });
    }
  }
  return expanded;
}

function detectReportUnit(document: string): string | null {
  const plain = normalizeLabel(decodeHtmlEntities(document.replace(/<[^>]+>/g, ' ')));
  if (
    plain.includes(normalizeLabel('کلیه مبالغ درج شده به میلیون ریال می باشد')) ||
    plain.includes(normalizeLabel('کلیه مبالغ به میلیون ریال است'))
  ) {
    return 'million_rial';
  }
  return null;
}

export interface StatementPeriodMeta {
  column_index: number;
  role: string;
  period_kind: 'point_in_time' | 'duration';
  end_date: string | null;
  is_restated: boolean;
  audit_status: 'audited' | 'unaudited' | null;
  header: string;
}

export interface StatementColumnMeta {
  statement_type: 'equity_changes' | 'periodic';
  period_kind?: 'point_in_time' | 'duration';
  descriptor_column: number;
  periods: StatementPeriodMeta[];
  columns: {
    column_index: number;
    label: string;
    normalized_label: string;
    role: string;
  }[];
  change_column: {
    column_index: number;
    label: string;
    normalized_label: string;
  } | null;
}

function extractStatementColumns(
  statementName: StatementName,
  logicalRows: HtmlCell[][],
): StatementColumnMeta {
  if (!logicalRows.length) {
    throw new Error('Statement must contain logical_rows.');
  }
  const headerRow = logicalRows[0];

  if (statementName === 'equity_changes') {
    const columns: StatementColumnMeta['columns'] = [];
    for (let index = 1; index < headerRow.length; index++) {
      const label = (headerRow[index].normalized_text ?? '').trim();
      if (label) {
        columns.push({
          column_index: index,
          label,
          normalized_label: normalizeLabel(label),
          role: 'equity_component',
        });
      }
    }
    return {
      statement_type: 'equity_changes',
      descriptor_column: 0,
      columns,
      periods: [],
      change_column: null,
    };
  }

  const pointInTime = statementName === 'balance_sheet';
  const periodKind = pointInTime ? 'point_in_time' : 'duration';
  const auditRow = logicalRows.length > 1 ? logicalRows[1] : [];
  const periods: StatementPeriodMeta[] = [];
  let changeColumn: StatementColumnMeta['change_column'] = null;

  for (let index = 1; index < headerRow.length; index++) {
    const header = (headerRow[index].normalized_text ?? '').trim();
    const normalizedHeader = normalizeLabel(header);
    if (!header) continue;

    if (normalizedHeader.includes('درصد تغییر')) {
      changeColumn = {
        column_index: index,
        label: header,
        normalized_label: normalizedHeader,
      };
      continue;
    }

    const dateMatch = /(\d{4}\/\d{2}\/\d{2})/.exec(normalizeText(header));
    const auditText =
      index < auditRow.length ? (auditRow[index].normalized_text ?? '').trim() : '';
    const normalizedAudit = normalizeLabel(auditText);

    let auditStatus: 'audited' | 'unaudited' | null = null;
    if (normalizedAudit === 'حسابرسی نشده') auditStatus = 'unaudited';
    else if (normalizedAudit === 'حسابرسی شده') auditStatus = 'audited';

    periods.push({
      column_index: index,
      role: 'unknown',
      period_kind: periodKind,
      end_date: dateMatch ? dateMatch[1] : null,
      is_restated: normalizedHeader.includes('تجدید ارائه شده'),
      audit_status: auditStatus,
      header,
    });
  }

  const datedPeriods: { periodIndex: number; tuple: [number, number, number] }[] = [];
  periods.forEach((p, idx) => {
    if (!p.end_date) return;
    const parts = p.end_date.split('/').map(Number);
    if (parts.length === 3 && parts.every((n) => Number.isInteger(n))) {
      datedPeriods.push({ periodIndex: idx, tuple: [parts[0], parts[1], parts[2]] });
    }
  });

  const dateCounts = new Map<string, number>();
  for (const dp of datedPeriods) {
    const key = dp.tuple.join('/');
    dateCounts.set(key, (dateCounts.get(key) ?? 0) + 1);
  }
  const uniqueDates = datedPeriods.filter(
    (dp) => dateCounts.get(dp.tuple.join('/')) === 1,
  );

  const cmpTuple = (a: [number, number, number], b: [number, number, number]) =>
    a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

  if (uniqueDates.length > 0) {
    const latest = uniqueDates.reduce((best, cur) =>
      cmpTuple(cur.tuple, best.tuple) > 0 ? cur : best,
    ).tuple;
    const latestMatches = datedPeriods.filter((dp) => cmpTuple(dp.tuple, latest) === 0);

    if (latestMatches.length === 1) {
      const currentIdx = latestMatches[0].periodIndex;
      periods[currentIdx].role = pointInTime ? 'current_date' : 'current_period';

      const older = uniqueDates.filter((dp) => cmpTuple(dp.tuple, latest) < 0);
      if (pointInTime) {
        const opening = older.filter((dp) => dp.tuple[1] === 1 && dp.tuple[2] === 1);
        const closing = older.filter((dp) => !(dp.tuple[1] === 1 && dp.tuple[2] === 1));
        if (opening.length > 0) {
          const minOp = opening.reduce((a, b) => (cmpTuple(b.tuple, a.tuple) < 0 ? b : a));
          periods[minOp.periodIndex].role = 'opening_date';
        }
        if (closing.length > 0) {
          const maxCl = closing.reduce((a, b) => (cmpTuple(b.tuple, a.tuple) > 0 ? b : a));
          periods[maxCl.periodIndex].role = 'comparative_closing_date';
        }
      } else {
        const comparative = older.filter(
          (dp) => dp.tuple[1] === latest[1] && dp.tuple[2] === latest[2],
        );
        const annual = older.filter(
          (dp) => !(dp.tuple[1] === latest[1] && dp.tuple[2] === latest[2]),
        );
        if (comparative.length === 1) {
          periods[comparative[0].periodIndex].role = 'comparative_period';
        }
        if (annual.length === 1) {
          periods[annual[0].periodIndex].role = 'prior_annual_period';
        }
      }
    }
  }

  return {
    statement_type: 'periodic',
    period_kind: periodKind,
    descriptor_column: 0,
    periods,
    columns: [],
    change_column: changeColumn,
  };
}

export function classifyEquityEvent(label: string): {
  event_type: string;
  event_date: string | null;
} {
  const normalized = normalizeLabel(label);
  let eventType = 'unknown';

  if (normalized.includes('مانده') && normalized.includes('تجدید ارائه')) {
    eventType = 'restated_balance';
  } else if (normalized.includes('مانده')) {
    eventType = 'balance_snapshot';
  } else {
    const rules: [string, string][] = [
      ['سود زیان خالص تجدید ارائه شده', 'restated_net_profit'],
      ['سود زیان خالص گزارش شده', 'reported_net_profit'],
      ['سود زیان خالص در دوره', 'current_period_profit'],
      ['سایر اقلام سود و زیان جامع', 'other_comprehensive_income'],
      ['سود زیان جامع', 'comprehensive_income'],
      ['سود سهام مصوب', 'dividend'],
      ['اصلاح اشتباهات', 'correction'],
      ['تغییر در رویه های حسابداری', 'accounting_policy_change'],
      ['افزایش سرمایه در جریان', 'capital_increase_in_progress'],
      ['افزایش سرمایه', 'capital_increase'],
      ['خرید سهام خزانه', 'treasury_share_purchase'],
      ['فروش سهام خزانه', 'treasury_share_sale'],
      ['تخصیص به سایر اندوخته', 'reserve_allocation'],
      ['تخصیص به اندوخته', 'reserve_allocation'],
      ['انتقال از', 'equity_transfer'],
      ['انتقال به', 'equity_transfer'],
    ];
    for (const [phrase, candidate] of rules) {
      if (normalized.includes(phrase)) {
        eventType = candidate;
        break;
      }
    }
  }

  const match = /(?<!\d)(\d{4}\/\d{1,2}\/\d{1,2})(?!\d)/.exec(normalized);
  return {
    event_type: eventType,
    event_date: match ? match[1] : null,
  };
}

const STATEMENT_METRIC_ALIASES: Record<StatementName, Record<string, string>> = {
  income_statement: {
    'درآمدهای عملیاتی': 'operating_revenue',
    'بهای تمام شده درآمدهای عملیاتی': 'cost_of_revenue',
    'سود زیان ناخالص': 'gross_profit',
    'هزینه های فروش اداری و عمومی': 'selling_general_admin_expenses',
    'هزینه کاهش ارزش دریافتنی ها هزینه استثنایی': 'receivables_impairment',
    'سایر درآمدها': 'other_income',
    'سایر هزینه ها': 'other_expenses',
    'سود زیان عملیاتی': 'operating_profit',
    'هزینه های مالی': 'finance_costs',
    'سایر درآمدها و هزینه های غیرعملیاتی': 'non_operating_net',
    'سود زیان عملیات در حال تداوم قبل از مالیات': 'profit_before_tax',
    'سال جاری': 'income_tax_current',
    'سال های قبل': 'income_tax_prior',
    'سود زیان خالص عملیات در حال تداوم': 'continuing_operations_profit',
    'سود زیان خالص عملیات متوقف شده': 'discontinued_operations_profit',
    'سود زیان خالص': 'net_profit',
    'عملیاتی ریال': 'eps_operating',
    'غیرعملیاتی ریال': 'eps_non_operating',
    'ناشی از عملیات در حال تداوم': 'eps_continuing_operations',
    'ناشی از عملیات متوقف شده': 'eps_discontinued_operations',
    'سود زیان پایه هر سهم': 'basic_eps',
    'سود زیان خالص هر سهم ریال': 'net_profit_per_share',
    'سود زیان خالص هر سهم – ریال': 'net_profit_per_share',
    'سرمایه': 'share_capital',
  },
  comprehensive_income: {
    'سود زیان خالص': 'net_profit',
    'مازاد تجدید ارزیابی دارایی های ثابت مشهود': 'revaluation_surplus_comprehensive',
    'تفاوت تسعیر ارز عملیات خارجی': 'foreign_currency_translation_comprehensive',
    'سایر اقلام سود و زیان جامع سال پس از کسر مالیات': 'other_comprehensive_income_after_tax',
    'سود زیان جامع سال': 'comprehensive_income_total',
  },
  balance_sheet: {
    'دارایی های ثابت مشهود': 'tangible_fixed_assets',
    'سرمایه گذاری در املاک': 'investment_properties',
    'دارایی های نامشهود': 'intangible_assets',
    'سرمایه گذاری های بلندمدت': 'long_term_investments',
    'دریافتنی های بلندمدت': 'long_term_receivables',
    'دارایی مالیات انتقالی': 'deferred_tax_assets',
    'سایر دارایی ها': 'other_noncurrent_assets',
    'جمع دارایی های غیرجاری': 'total_noncurrent_assets',
    'سفارشات و پیش پرداخت ها': 'advances_and_prepayments',
    'موجودی مواد و کالا': 'inventories',
    'دریافتنی های تجاری و سایر دریافتنی ها': 'trade_and_other_receivables',
    'سرمایه گذاری های کوتاه مدت': 'short_term_investments',
    'موجودی نقد': 'cash_and_cash_equivalents',
    'دارایی های نگهداری شده برای فروش': 'assets_held_for_sale',
    'جمع دارایی های جاری': 'total_current_assets',
    'جمع دارایی ها': 'total_assets',
    'سرمایه': 'share_capital',
    'افزایش سرمایه در جریان': 'capital_increase_in_progress',
    'صرف سهام': 'share_premium',
    'صرف سهام خزانه': 'treasury_share_premium',
    'اندوخته قانونی': 'legal_reserve',
    'سایر اندوخته ها': 'other_reserves',
    'مازاد تجدیدارزیابی دارایی ها': 'revaluation_surplus',
    'تفاوت تسعیر ارز عملیات خارجی': 'foreign_currency_translation_difference',
    'سود زیان انباشته': 'retained_earnings',
    'سهام خزانه': 'treasury_shares',
    'جمع حقوق مالکانه': 'total_equity',
    'پرداختنی های بلندمدت': 'long_term_payables',
    'تسهیلات مالی بلندمدت': 'long_term_borrowings',
    'بدهی مالیات انتقالی': 'deferred_tax_liabilities',
    'ذخیره مزایای پایان خدمت کارکنان': 'employee_benefit_provision',
    'جمع بدهی های غیرجاری': 'total_noncurrent_liabilities',
    'پرداختنی های تجاری و سایر پرداختنی ها': 'trade_and_other_payables',
    'مالیات پرداختنی': 'taxes_payable',
    'سود سهام پرداختنی': 'dividends_payable',
    'تسهیلات مالی': 'short_term_borrowings',
    'ذخایر': 'provisions',
    'پیش دریافت ها': 'advances_received',
    'بدهی های مرتبط با دارایی های نگهداری شده برای فروش': 'liabilities_held_for_sale',
    'جمع بدهی های جاری': 'total_current_liabilities',
    'جمع بدهی ها': 'total_liabilities',
    'جمع حقوق مالکانه و بدهی ها': 'total_equity_and_liabilities',
  },
  equity_changes: {},
  cash_flow: {
    'نقد حاصل از عملیات': 'cash_generated_from_operations',
    'پرداخت های نقدی بابت مالیات بر درآمد': 'income_tax_paid',
    'جریان خالص ورود خروج نقد حاصل از فعالیت های عملیاتی': 'net_operating_cash_flow',
    'جریان خالص ورود خروج نقد حاصل از فعالیت های سرمایه گذاری': 'net_investing_cash_flow',
    'جریان خالص ورود خروج نقد قبل از فعالیت های تامین مالی': 'net_cash_flow_before_financing',
    'پرداخت های نقدی بابت سود سهام': 'dividends_paid',
    'جریان خالص ورود خروج نقد حاصل از فعالیت های تامین مالی': 'net_financing_cash_flow',
    'خالص افزایش کاهش در موجودی نقد': 'net_change_in_cash',
    'مانده موجودی نقد در ابتدای سال': 'opening_cash_balance',
    'تاثیر تغییرات نرخ ارز': 'foreign_exchange_effect_on_cash',
    'مانده موجودی نقد در پایان سال': 'closing_cash_balance',
    'معاملات غیرنقدی': 'non_cash_transactions',
  },
};

const PER_SHARE_METRICS = new Set([
  'eps_operating',
  'eps_non_operating',
  'eps_continuing_operations',
  'eps_discontinued_operations',
  'basic_eps',
  'net_profit_per_share',
]);

export interface ExtractedStatementRow {
  row_index: number;
  label: string;
  normalized_label: string;
  values: (string | null)[];
  raw_values: string[];
  is_calculated: boolean;
  period_values?: Record<string, string | null>;
  period_raw_values?: Record<string, string>;
  change_percent?: string | null;
  change_percent_raw?: string;
  change_percent_unit?: string;
  event_type?: string;
  event_date?: string | null;
  balance_role?: string | null;
  equity_component_values?: Record<string, string | null>;
  unit?: string;
}

export interface StandardizedStatement {
  row_count: number;
  column_count: number;
  column_metadata: StatementColumnMeta;
  extracted_rows: ExtractedStatementRow[];
  metrics: Record<string, ExtractedStatementRow>;
  mapping_issues: {
    metric_key: string;
    reason: string;
    row_indices: number[];
  }[];
}


type CodalJsonCell = {
  rowSequence?: number;
  columnSequence?: number;
  rowSpan?: number;
  colSpan?: number;
  value?: unknown;
  valueTypeName?: string;
  cssClass?: string;
};

type CodalJsonSheet = {
  code?: number | string;
  title_Fa?: string;
  tables?: { description?: string | null; cells?: CodalJsonCell[] }[];
};

function extractCodalDatasource(document: string): { sheets?: CodalJsonSheet[] } | null {
  const match = /var\s+datasource\s*=\s*/.exec(document);
  if (!match) return null;

  let start = match.index + match[0].length;
  while (/\s/.test(document[start] ?? '')) start++;
  if (document[start] !== '{') return null;

  let depth = 0;
  let quoted = false;
  let escaped = false;
  let end = start;

  for (; end < document.length; end++) {
    const ch = document[end];

    if (quoted) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') quoted = false;
      continue;
    }

    if (ch === '"') quoted = true;
    else if (ch === '{' || ch === '[') depth++;
    else if (ch === '}' || ch === ']') {
      depth--;
      if (depth === 0) {
        end++;
        break;
      }
    }
  }

  if (depth !== 0) throw new Error('Codal datasource JSON is incomplete.');
  return JSON.parse(document.slice(start, end)) as { sheets?: CodalJsonSheet[] };
}

export function parseAndStandardizeCodalDocuments(documents: string[]) {
  const sheets = new Map<string, CodalJsonSheet>();
  for (const document of documents) {
    const datasource = extractCodalDatasource(document);
    if (!datasource) throw new Error('Codal response has no datasource.');
    for (const sheet of datasource.sheets ?? []) {
      const code = String(sheet.code ?? '');
      if (['1', '1058', '0', '1060', '9'].includes(code)) {
        sheets.set(code, sheet);
      }
    }
  }
  if (sheets.size !== 5) {
    throw new Error(`Codal returned ${sheets.size} of 5 financial statements.`);
  }
  return parseAndStandardizeCodalHtml(
    codalJsonToCompatibleHtml({ sheets: [...sheets.values()] }),
  );
}

function escapeCodalHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function codalJsonSheetToRows(sheet: CodalJsonSheet): HtmlCell[][] {
  const table = [...(sheet.tables ?? [])]
    .filter((item) => (item.cells?.length ?? 0) > 0)
    .sort((a, b) => (b.cells?.length ?? 0) - (a.cells?.length ?? 0))[0];

  if (!table?.cells?.length) {
    throw new Error(`Codal JSON sheet has no populated table: ${sheet.code}`);
  }

  const grouped = new Map<number, CodalJsonCell[]>();
  for (const cell of table.cells) {
    const row = Number(cell.rowSequence);
    const col = Number(cell.columnSequence);
    if (!Number.isInteger(row) || row < 1 || !Number.isInteger(col) || col < 1) continue;
    const list = grouped.get(row) ?? [];
    list.push(cell);
    grouped.set(row, list);
  }

  if (!grouped.size) throw new Error('Codal JSON table has no valid cell coordinates.');

  const maxRow = Math.max(...grouped.keys());
  const rows: HtmlCell[][] = [];

  const blankCell = (): HtmlCell => ({
    tag: 'td',
    classes: [],
    rowspan: '1',
    colspan: '1',
    text: '',
    normalized_text: '',
  });

  for (let rowNo = 1; rowNo <= maxRow; rowNo++) {
    const source = (grouped.get(rowNo) ?? []).sort(
      (a, b) => Number(a.columnSequence) - Number(b.columnSequence),
    );
    const row: HtmlCell[] = [];
    let cursor = 1;

    for (const cell of source) {
      const col = Number(cell.columnSequence);
      if (col < cursor) continue;

      while (cursor < col) {
        row.push(blankCell());
        cursor++;
      }

      const value = cell.value == null ? '' : String(cell.value);
      row.push({
        tag: 'td',
        classes: String(cell.cssClass ?? '').split(/\s+/).filter(Boolean),
        rowspan: String(Math.max(1, Number(cell.rowSpan) || 1)),
        colspan: String(Math.max(1, Number(cell.colSpan) || 1)),
        text: value,
        normalized_text: normalizeText(value),
      });

      cursor = col + Math.max(1, Number(cell.colSpan) || 1);
    }

    rows.push(row);
  }

  return rows;
}

function codalJsonToCompatibleHtml(datasource: { sheets?: CodalJsonSheet[] }): string {
  const codeToName: Record<string, StatementName> = {
    '1': 'income_statement',
    '1058': 'comprehensive_income',
    '0': 'balance_sheet',
    '1060': 'equity_changes',
    '9': 'cash_flow',
  };

  const sheets = datasource.sheets ?? [];
  const sections = new Map<StatementName, { rows: HtmlCell[][]; description: string }>();

  for (const sheet of sheets) {
    const name = codeToName[String(sheet.code)];
    if (!name) continue;

    const table = [...(sheet.tables ?? [])]
      .filter((item) => (item.cells?.length ?? 0) > 0)
      .sort((a, b) => (b.cells?.length ?? 0) - (a.cells?.length ?? 0))[0];

    sections.set(name, {
      rows: codalJsonSheetToRows(sheet),
      description: String(table?.description ?? ''),
    });
  }

  if (!sections.size) throw new Error('Codal datasource contains no supported financial statement.');

  return STATEMENT_NAMES.map((name) => {
    const section = sections.get(name);
    const rows = section?.rows ?? [[{
      tag: 'td', classes: [], rowspan: '1', colspan: '1',
      text: 'شرح', normalized_text: 'شرح',
    }]];

    const tableHtml = rows.map((row) =>
      `<tr>${row.map((cell) => {
        const attrs = [
          cell.classes.length ? ` class="${escapeCodalHtml(cell.classes.join(' '))}"` : '',
          cell.rowspan !== '1' ? ` rowspan="${cell.rowspan}"` : '',
          cell.colspan !== '1' ? ` colspan="${cell.colspan}"` : '',
        ].join('');
        return `<td${attrs}>${escapeCodalHtml(cell.text)}</td>`;
      }).join('')}</tr>`
    ).join('');

    const description = section?.description
      ? `<p>${escapeCodalHtml(section.description)}</p>`
      : '';

    return `<app-statement>${description}<table>${tableHtml}</table></app-statement>`;
  }).join('');
}

export function parseAndStandardizeCodalHtml(document: string): {
  source: 'Codal';
  parser_version: number;
  unit: string | null;
  statements: Record<StatementName, StandardizedStatement>;
} {
  if (!document || !document.trim()) {
    throw new Error('Codal HTML document must be a non-empty string.');
  }

  const datasource = extractCodalDatasource(document);
  if (datasource) {
    return parseAndStandardizeCodalHtml(codalJsonToCompatibleHtml(datasource));
  }

  const starts: number[] = [];
  const sectionRe = /<app-statement\b/gi;
  let m: RegExpExecArray | null;
  while ((m = sectionRe.exec(document)) !== null) {
    starts.push(m.index);
  }
  if (starts.length < 5) {
    throw new Error('Codal document does not contain five statement sections.');
  }

  const reportUnit = detectReportUnit(document);
  const statements = {} as Record<StatementName, StandardizedStatement>;

  STATEMENT_NAMES.forEach((name, idx) => {
    const start = starts[idx];
    const end = idx + 1 < starts.length ? starts[idx + 1] : document.length;
    const rawRows = extractFirstTable(document.slice(start, end));
    if (!rawRows.length) {
      throw new Error(`Primary statement table is missing: ${name}`);
    }

    const logicalRows = expandTableRows(rawRows);
    const columnMeta = extractStatementColumns(name, logicalRows);
    const extractedRows: ExtractedStatementRow[] = [];

    logicalRows.forEach((cells, rowIndex) => {
      if (!cells.length || cells[0].span_origin) return;
      const label = (cells[0].normalized_text ?? '').trim();
      if (!label) return;

      const values = cells.slice(1).map((c) => parseFinancialNumber(c.normalized_text ?? ''));
      if (!values.some((v) => v !== null)) return;

      const rowObj: ExtractedStatementRow = {
        row_index: rowIndex,
        label,
        normalized_label: normalizeLabel(label),
        values,
        raw_values: cells.slice(1).map((c) => c.text ?? ''),
        is_calculated: cells.some((c) => c.classes.includes('dynamic_comp')),
      };

      const periodValues: Record<string, string | null> = {};
      const periodRawValues: Record<string, string> = {};
      for (const period of columnMeta.periods) {
        if (period.column_index < 1) continue;
        const valIdx = period.column_index - 1;
        periodValues[period.role] = valIdx < values.length ? values[valIdx] : null;
        periodRawValues[period.role] =
          period.column_index < cells.length ? cells[period.column_index].text ?? '' : '';
      }
      rowObj.period_values = periodValues;
      rowObj.period_raw_values = periodRawValues;

      if (columnMeta.statement_type === 'equity_changes') {
        const eq = classifyEquityEvent(label);
        rowObj.event_type = eq.event_type;
        rowObj.event_date = eq.event_date;
        const compVals: Record<string, string | null> = {};
        for (const col of columnMeta.columns) {
          const valIdx = col.column_index - 1;
          compVals[col.normalized_label] = valIdx < values.length ? values[valIdx] : null;
        }
        rowObj.equity_component_values = compVals;
      }

      rowObj.change_percent = null;
      rowObj.change_percent_raw = '';
      if (columnMeta.change_column && columnMeta.change_column.column_index >= 1) {
        const chIdx = columnMeta.change_column.column_index;
        const valIdx = chIdx - 1;
        rowObj.change_percent_unit = 'percent';
        rowObj.change_percent = valIdx < values.length ? values[valIdx] : null;
        rowObj.change_percent_raw = chIdx < cells.length ? cells[chIdx].text ?? '' : '';
      }

      extractedRows.push(rowObj);
    });

    const aliases = STATEMENT_METRIC_ALIASES[name];
    const candidates = new Map<string, ExtractedStatementRow[]>();
    for (const row of extractedRows) {
      const metricKey = aliases[row.normalized_label];
      if (!metricKey) continue;
      const unit = PER_SHARE_METRICS.has(metricKey)
        ? 'rial_per_share'
        : reportUnit && ['rial', 'thousand_rial', 'million_rial'].includes(reportUnit)
          ? reportUnit
          : 'unknown';
      const withUnit = { ...row, unit };
      const list = candidates.get(metricKey) ?? [];
      list.push(withUnit);
      candidates.set(metricKey, list);
    }

    const metrics: Record<string, ExtractedStatementRow> = {};
    const mappingIssues: StandardizedStatement['mapping_issues'] = [];
    for (const [key, list] of candidates.entries()) {
      if (list.length === 1) {
        metrics[key] = list[0];
      } else if (list.length > 1) {
        mappingIssues.push({
          metric_key: key,
          reason: 'ambiguous_duplicate_mapping',
          row_indices: list.map((r) => r.row_index),
        });
      }
    }

    statements[name] = {
      row_count: rawRows.length,
      column_count: logicalRows.reduce((m, r) => Math.max(m, r.length), 0),
      column_metadata: columnMeta,
      extracted_rows: extractedRows,
      metrics,
      mapping_issues: mappingIssues,
    };
  });

  // Resolve equity balance roles from balance_sheet period dates
  const bsPeriods = statements.balance_sheet?.column_metadata?.periods ?? [];
  const dateRoles = new Map<string, Set<string>>();
  for (const period of bsPeriods) {
    if (!period.end_date) continue;
    let role: string | null = null;
    if (period.role === 'opening_date') role = 'opening';
    else if (period.role === 'current_date' || period.role === 'comparative_closing_date') {
      role = 'closing';
    }
    if (!role) continue;
    const normDate = normalizeText(period.end_date);
    const set = dateRoles.get(normDate) ?? new Set<string>();
    set.add(role);
    dateRoles.set(normDate, set);
  }

  const eqRows = statements.equity_changes?.extracted_rows ?? [];
  for (const row of eqRows) {
    row.balance_role = null;
    if (row.event_type !== 'balance_snapshot' && row.event_type !== 'restated_balance') continue;
    if (!row.event_date) continue;
    const roles = dateRoles.get(normalizeText(row.event_date));
    if (!roles || roles.size !== 1) continue;
    const [onlyRole] = Array.from(roles);
    const isRestated = row.event_type === 'restated_balance';
    if (onlyRole === 'opening') {
      row.balance_role = isRestated ? 'restated_opening_balance' : 'opening_balance';
    } else {
      row.balance_role = isRestated ? 'restated_closing_balance' : 'closing_balance';
    }
  }

  return {
    source: 'Codal',
    parser_version: 2,
    unit: reportUnit,
    statements,
  };
}
