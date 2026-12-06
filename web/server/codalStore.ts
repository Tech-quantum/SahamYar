import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { STATEMENT_NAMES, StatementName, StandardizedStatement } from './codalParser';

const DEFAULT_CACHE_DIR = path.resolve(process.cwd(), 'server', 'data', 'codal_cache');
const MAX_REPORTS_PER_SYMBOL = 15;
const MAX_CACHE_FILE_BYTES = 64 * 1024 * 1024;

export interface CachedCodalReportRecord {
  tracing_no: string;
  symbol: string;
  ins_code: string;
  title: string | null;
  letter_code: string | null;
  published_at: string | null;
  sent_at: string | null;
  report_url: string;
  origin: 'codal_live' | 'manual_html_import';
  saved_at: string;
  report: {
    source: 'Codal';
    parser_version: number;
    unit: string | null;
    statements: Record<StatementName, StandardizedStatement>;
  };
}

interface SymbolCodalCacheFile {
  ins_code: string;
  symbol: string | null;
  updated_at: string;
  reports: CachedCodalReportRecord[];
}

export class CodalCacheCorruptionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CodalCacheCorruptionError';
  }
}

function ensureCacheDir(cacheDir: string): void {
  fs.mkdirSync(cacheDir, { recursive: true });
}

function resolveSymbolCachePath(insCode: string, cacheDir: string): string {
  if (!/^[0-9]{5,30}$/.test(insCode)) {
    throw new Error('Invalid ins_code for Codal cache storage.');
  }

  const resolved = path.resolve(cacheDir, `${insCode}.json`);
  if (!resolved.startsWith(`${cacheDir}${path.sep}`)) {
    throw new Error('Resolved Codal cache path escapes storage boundary.');
  }
  return resolved;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function isBoundedString(value: unknown, max = 10000): value is string {
  return typeof value === 'string' && value.length <= max;
}

function isNullableString(value: unknown, max = 10000): boolean {
  return value === null || isBoundedString(value, max);
}

function isNonNegativeInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && Number(value) >= 0;
}

function isStringArray(value: unknown, maxItems = 100000): value is string[] {
  return Array.isArray(value) &&
    value.length <= maxItems &&
    value.every((item) => isBoundedString(item));
}

function isStringValueRecord(
  value: unknown,
  nullable: boolean,
): boolean {
  if (!isObject(value)) return false;

  return Object.values(value).every((item) =>
    nullable ? isNullableString(item) : isBoundedString(item),
  );
}

function isPeriodMeta(value: unknown): boolean {
  if (!isObject(value)) return false;

  return (
    isNonNegativeInteger(value.column_index) &&
    isBoundedString(value.role, 100) &&
    ['point_in_time', 'duration'].includes(String(value.period_kind)) &&
    isNullableString(value.end_date, 40) &&
    typeof value.is_restated === 'boolean' &&
    (value.audit_status === null ||
      value.audit_status === 'audited' ||
      value.audit_status === 'unaudited') &&
    isBoundedString(value.header, 1000)
  );
}

function isColumnMeta(value: unknown): boolean {
  if (!isObject(value)) return false;

  const changeColumn = value.change_column;
  const validChangeColumn =
    changeColumn === null ||
    (isObject(changeColumn) &&
      isNonNegativeInteger(changeColumn.column_index) &&
      isBoundedString(changeColumn.label, 1000) &&
      isBoundedString(changeColumn.normalized_label, 1000));

  return (
    (value.statement_type === 'periodic' ||
      value.statement_type === 'equity_changes') &&
    (value.period_kind === undefined ||
      value.period_kind === 'point_in_time' ||
      value.period_kind === 'duration') &&
    isNonNegativeInteger(value.descriptor_column) &&
    Array.isArray(value.periods) &&
    value.periods.length <= 100 &&
    value.periods.every(isPeriodMeta) &&
    Array.isArray(value.columns) &&
    value.columns.length <= 100 &&
    value.columns.every(
      (column) =>
        isObject(column) &&
        isNonNegativeInteger(column.column_index) &&
        isBoundedString(column.label, 1000) &&
        isBoundedString(column.normalized_label, 1000) &&
        isBoundedString(column.role, 100),
    ) &&
    validChangeColumn
  );
}

function isExtractedRow(value: unknown): boolean {
  if (!isObject(value)) return false;

  if (
    !isNonNegativeInteger(value.row_index) ||
    !isBoundedString(value.label, 5000) ||
    !isBoundedString(value.normalized_label, 5000) ||
    !Array.isArray(value.values) ||
    value.values.length > 200 ||
    !value.values.every((item) => isNullableString(item)) ||
    !isStringArray(value.raw_values, 200) ||
    typeof value.is_calculated !== 'boolean'
  ) {
    return false;
  }

  if (
    value.period_values !== undefined &&
    !isStringValueRecord(value.period_values, true)
  ) return false;

  if (
    value.period_raw_values !== undefined &&
    !isStringValueRecord(value.period_raw_values, false)
  ) return false;

  if (
    value.change_percent !== undefined &&
    !isNullableString(value.change_percent)
  ) return false;

  if (
    value.change_percent_raw !== undefined &&
    !isBoundedString(value.change_percent_raw)
  ) return false;

  if (
    value.change_percent_unit !== undefined &&
    !isBoundedString(value.change_percent_unit, 100)
  ) return false;

  if (
    value.event_type !== undefined &&
    !isBoundedString(value.event_type, 100)
  ) return false;

  if (
    value.event_date !== undefined &&
    !isNullableString(value.event_date, 40)
  ) return false;

  if (
    value.balance_role !== undefined &&
    !isNullableString(value.balance_role, 100)
  ) return false;

  if (
    value.equity_component_values !== undefined &&
    !isStringValueRecord(value.equity_component_values, true)
  ) return false;

  if (
    value.unit !== undefined &&
    !isBoundedString(value.unit, 100)
  ) return false;

  return true;
}

function isStandardizedStatement(
  value: unknown,
  parserVersion: number,
): boolean {
  if (!isObject(value)) return false;

  if (
    !isNonNegativeInteger(value.row_count) ||
    !isNonNegativeInteger(value.column_count) ||
    !isColumnMeta(value.column_metadata) ||
    !Array.isArray(value.extracted_rows) ||
    value.extracted_rows.length > 100000 ||
    !value.extracted_rows.every(isExtractedRow) ||
    !isObject(value.metrics) ||
    !Object.values(value.metrics).every(isExtractedRow) ||
    !Array.isArray(value.mapping_issues) ||
    value.mapping_issues.length > 10000
  ) {
    return false;
  }

  const validMappingIssues = value.mapping_issues.every(
    (issue) =>
      isObject(issue) &&
      isBoundedString(issue.metric_key, 200) &&
      isBoundedString(issue.reason, 2000) &&
      Array.isArray(issue.row_indices) &&
      issue.row_indices.length <= 100000 &&
      issue.row_indices.every(isNonNegativeInteger),
  );

  if (!validMappingIssues) return false;

  // Version 1 used raw HTML row widths; retain backward compatibility.
  if (parserVersion === 1) return true;

  // Strict column-width validation applies to parser version 2.
  if (parserVersion !== 2 || value.column_count < 1) return false;

  const columnCount = value.column_count as number;
  const metadata = value.column_metadata as Record<string, unknown>;
  const periods = metadata.periods as unknown[];
  const columns = metadata.columns as unknown[];
  const changeColumn = metadata.change_column;

  if (
    (metadata.descriptor_column as number) >= columnCount ||
    !periods.every(
      (period) =>
        isObject(period) &&
        (period.column_index as number) < columnCount,
    ) ||
    !columns.every(
      (column) =>
        isObject(column) &&
        (column.column_index as number) < columnCount,
    ) ||
    (changeColumn !== null &&
      (!isObject(changeColumn) ||
        (changeColumn.column_index as number) >= columnCount))
  ) {
    return false;
  }

  const validRowWidth = (row: unknown): boolean =>
    isObject(row) &&
    Array.isArray(row.values) &&
    row.values.length <= columnCount - 1 &&
    Array.isArray(row.raw_values) &&
    row.raw_values.length <= columnCount - 1;

  return (
    value.extracted_rows.every(validRowWidth) &&
    Object.values(value.metrics).every(validRowWidth)
  );
}

function isCachedRecord(
  value: unknown,
  insCode: string,
): value is CachedCodalReportRecord {
  if (!isObject(value)) return false;

  if (
    typeof value.tracing_no !== 'string' ||
    !/^[0-9]{1,30}$/.test(value.tracing_no) ||
    !isBoundedString(value.symbol, 40) ||
    !value.symbol.trim() ||
    value.ins_code !== insCode ||
    !isNullableString(value.title, 1000) ||
    !isNullableString(value.letter_code, 100) ||
    !isNullableString(value.published_at, 100) ||
    !isNullableString(value.sent_at, 100) ||
    !isBoundedString(value.report_url, 2000) ||
    !['codal_live', 'manual_html_import'].includes(String(value.origin)) ||
    !isBoundedString(value.saved_at, 100) ||
    !isObject(value.report)
  ) {
    return false;
  }

  const report = value.report;
  if (
    report.source !== 'Codal' ||
    !Number.isSafeInteger(report.parser_version) ||
    Number(report.parser_version) < 1 ||
    Number(report.parser_version) > 2 ||
    !isNullableString(report.unit, 100) ||
    !isObject(report.statements)
  ) {
    return false;
  }

  const parserVersion = Number(report.parser_version);
  const statements = report.statements;
  const statementNames = Object.keys(statements);
  if (
    statementNames.length !== STATEMENT_NAMES.length ||
    !STATEMENT_NAMES.every((name) =>
      isStandardizedStatement(statements[name], parserVersion),
    )
  ) {
    return false;
  }

  return true;
}

export class CodalStore {
  private writeQueue: Promise<void> = Promise.resolve();
  private readonly cacheDir: string;

  constructor(cacheDir = DEFAULT_CACHE_DIR) {
    this.cacheDir = path.resolve(cacheDir);
  }

  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.writeQueue.then(operation);
    this.writeQueue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  private readSymbolFile(insCode: string): SymbolCodalCacheFile | null {
    const filePath = resolveSymbolCachePath(insCode, this.cacheDir);

    let raw: string;
    try {
      const stats = fs.statSync(filePath);
      if (!stats.isFile() || stats.size > MAX_CACHE_FILE_BYTES) {
        throw new CodalCacheCorruptionError(
          `Codal cache for ${insCode} exceeds the permitted file size or is not a regular file.`,
        );
      }
      raw = fs.readFileSync(filePath, 'utf8');
    } catch (error) {
      if (
        error &&
        typeof error === 'object' &&
        'code' in error &&
        error.code === 'ENOENT'
      ) {
        return null;
      }
      throw error;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new CodalCacheCorruptionError(
        `Codal cache for ${insCode} contains invalid JSON; existing data was preserved.`,
      );
    }

    if (
      !isObject(parsed) ||
      parsed.ins_code !== insCode ||
      !(parsed.symbol === null || typeof parsed.symbol === 'string') ||
      typeof parsed.updated_at !== 'string' ||
      !Array.isArray(parsed.reports) ||
      parsed.reports.length > MAX_REPORTS_PER_SYMBOL ||
      !parsed.reports.every((record) => isCachedRecord(record, insCode))
    ) {
      throw new CodalCacheCorruptionError(
        `Codal cache for ${insCode} has an invalid structure; existing data was preserved.`,
      );
    }

    return parsed as unknown as SymbolCodalCacheFile;
  }

  private async writeSymbolFile(
    insCode: string,
    data: SymbolCodalCacheFile,
  ): Promise<void> {
    const serialized = JSON.stringify(data, null, 2);
    if (Buffer.byteLength(serialized, 'utf8') > MAX_CACHE_FILE_BYTES) {
      throw new Error('Codal cache file exceeds the permitted size limit.');
    }

    ensureCacheDir(this.cacheDir);

    const filePath = resolveSymbolCachePath(insCode, this.cacheDir);
    const tmpPath = `${filePath}.${randomUUID()}.tmp`;

    try {
      await fs.promises.writeFile(tmpPath, serialized, {
        encoding: 'utf8',
        flag: 'wx',
        mode: 0o600,
      });
      await fs.promises.rename(tmpPath, filePath);
    } catch (error) {
      try {
        await fs.promises.unlink(tmpPath);
      } catch {
        // Preserve the original write error.
      }
      throw error;
    }
  }

  public listCachedReports(insCode: string): CachedCodalReportRecord[] {
    const file = this.readSymbolFile(insCode);
    if (!file) return [];

    return [...file.reports].sort((a, b) => b.saved_at.localeCompare(a.saved_at));
  }

  public getCachedReport(
    insCode: string,
    tracingNo: string,
  ): CachedCodalReportRecord | null {
    return this.listCachedReports(insCode).find(
      (record) => record.tracing_no === tracingNo,
    ) ?? null;
  }

  public getLatestCachedReport(insCode: string): CachedCodalReportRecord | null {
    return this.listCachedReports(insCode)[0] ?? null;
  }

  public saveReport(
    record: CachedCodalReportRecord,
  ): Promise<CachedCodalReportRecord> {
    if (!isCachedRecord(record, record.ins_code)) {
      return Promise.reject(new Error('Invalid Codal report record.'));
    }

    return this.enqueue(async () => {
      const existing = this.readSymbolFile(record.ins_code);
      const previousReports = existing?.reports ?? [];
      const previous = previousReports.find(
        (item) => item.tracing_no === record.tracing_no,
      );

      const acceptedRecord =
        previous?.origin === 'manual_html_import' &&
        record.origin === 'codal_live'
          ? previous
          : record;

      const updatedReports = [
        acceptedRecord,
        ...previousReports.filter(
          (item) => item.tracing_no !== record.tracing_no,
        ),
      ].slice(0, MAX_REPORTS_PER_SYMBOL);

      await this.writeSymbolFile(record.ins_code, {
        ins_code: record.ins_code,
        symbol: record.symbol,
        updated_at: new Date().toISOString(),
        reports: updatedReports,
      });

      return acceptedRecord;
    });
  }
}
