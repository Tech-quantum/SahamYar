import fs from 'fs';
import path from 'path';

export interface CalendarHoliday {
  date: string;
  name: string;
  source: string;
  source_url: string;
}

export interface CalendarEvent {
  event_id: string;
  title: string;
  issuer: string;
  source_url: string;
  published_at: string;
  effective_from: string;
  effective_to: string;
  status: 'confirmed' | 'unverified';
  expires_at?: string | null;
  scope: {
    level: 'all_market' | 'market' | 'symbol' | 'fund_operation';
    market?: string | null;
    symbol?: string | null;
    operation?: string | null;
  };
}

export interface CalendarFile {
  schema_version: number;
  calendar_year: number;
  jalali_year: number;
  source: string;
  source_url: string;
  updated_at: string;
  holidays: CalendarHoliday[];
}

export interface TehranNow {
  isoDate: string; // YYYY-MM-DD in Asia/Tehran
  isoTime: string; // HH:mm:ss
  isoDateTime: string; // full ISO with +03:30
  weekday: number; // 0=Sun, 1=Mon, ..., 6=Sat
  hour: number;
  minute: number;
  jalaliYear: number;
  jalaliMonth: number;
  jalaliDay: number;
  jalaliDateStr: string;
}

export type MarketPhase = 'pre_open' | 'continuous' | 'post_market' | 'closed';

export interface MarketStatusResult {
  phase: MarketPhase;
  interval_seconds: number;
  is_trading_day: boolean;
  local_date: string;
  local_time: string;
  jalali_date: string;
  jalali_year: number;
  calendar_status: string;
  calendar_available: boolean;
  calendar: {
    available: boolean;
    status: string;
    calendar_year: number | null;
    jalali_year: number | null;
    source: string | null;
    source_url: string | null;
    updated_at: string | null;
    holidays: CalendarHoliday[];
    today_holidays: CalendarHoliday[];
    closure_events: CalendarEvent[];
    warnings: CalendarEvent[];
  };
}

export function gregorianToJalali(gyInput: number, gm: number, gd: number): [number, number, number] {
  const gDaysInMonth = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const jDaysInMonth = [31, 31, 31, 31, 31, 31, 30, 30, 30, 30, 30, 29];

  const gy = gyInput - 1600;
  const gm0 = gm - 1;
  const gd0 = gd - 1;

  let gDayNo =
    365 * gy +
    Math.floor((gy + 3) / 4) -
    Math.floor((gy + 99) / 100) +
    Math.floor((gy + 399) / 400);

  for (let i = 0; i < gm0; i++) {
    gDayNo += gDaysInMonth[i];
  }
  if (gm0 > 1 && ((gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0)) {
    gDayNo += 1;
  }
  gDayNo += gd0;

  let jDayNo = gDayNo - 79;
  const jNp = Math.floor(jDayNo / 12053);
  jDayNo %= 12053;

  let jy = 979 + 33 * jNp + 4 * Math.floor(jDayNo / 1461);
  jDayNo %= 1461;

  if (jDayNo >= 366) {
    jy += Math.floor((jDayNo - 1) / 365);
    jDayNo = (jDayNo - 1) % 365;
  }

  let jm = 0;
  for (; jm < 11 && jDayNo >= jDaysInMonth[jm]; jm++) {
    jDayNo -= jDaysInMonth[jm];
  }
  const jd = jDayNo + 1;

  return [jy, jm + 1, jd];
}

export function getTehranNow(date: Date = new Date()): TehranNow {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tehran',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    weekday: 'short',
  }).formatToParts(date);

  const map: Record<string, string> = {};
  for (const p of parts) {
    map[p.type] = p.value;
  }

  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  const hour = Number(map.hour === '24' ? '0' : map.hour);
  const minute = Number(map.minute);
  const second = Number(map.second);

  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  const weekday = weekdayMap[map.weekday] ?? date.getUTCDay();

  const pad = (n: number) => String(n).padStart(2, '0');
  const isoDate = `${year}-${pad(month)}-${pad(day)}`;
  const isoTime = `${pad(hour)}:${pad(minute)}:${pad(second)}`;
  const isoDateTime = `${isoDate}T${isoTime}+03:30`;

  const [jy, jm, jd] = gregorianToJalali(year, month, day);
  const jalaliDateStr = `${jy}/${pad(jm)}/${pad(jd)}`;

  return {
    isoDate,
    isoTime,
    isoDateTime,
    weekday,
    hour,
    minute,
    jalaliYear: jy,
    jalaliMonth: jm,
    jalaliDay: jd,
    jalaliDateStr,
  };
}

export class MarketCalendarService {
  private calendarData: CalendarFile | null = null;
  private events: CalendarEvent[] = [];
  private loadError: string | null = null;

  constructor() {
    this.reload();
  }

  public reload(): void {
    try {
      const tehran = getTehranNow();
      const baseDir = path.resolve(process.cwd(), 'server', 'data', 'calendars');
      const yearFile = path.join(baseDir, `${tehran.jalaliYear}.json`);
      const fallbackFile = path.join(baseDir, '1405.json');
      const targetFile = fs.existsSync(yearFile) ? yearFile : fallbackFile;

      if (!fs.existsSync(targetFile)) {
        this.calendarData = null;
        this.loadError = 'calendar_file_missing';
        return;
      }

      const rawCal = JSON.parse(fs.readFileSync(targetFile, 'utf-8')) as CalendarFile;
      if (!rawCal || typeof rawCal.jalali_year !== 'number' || !Array.isArray(rawCal.holidays)) {
        this.calendarData = null;
        this.loadError = 'invalid';
        return;
      }
      this.calendarData = rawCal;
      this.loadError = null;

      const eventsFile = path.join(baseDir, 'market_events.json');
      if (fs.existsSync(eventsFile)) {
        const rawEvents = JSON.parse(fs.readFileSync(eventsFile, 'utf-8')) as {
          events?: CalendarEvent[];
        };
        this.events = Array.isArray(rawEvents?.events) ? rawEvents.events : [];
      } else {
        this.events = [];
      }
    } catch {
      this.calendarData = null;
      this.loadError = 'invalid';
    }
  }

  public getStatus(options?: { market?: string; symbol?: string }): MarketStatusResult {
    const now = getTehranNow();
    const cal = this.calendarData;

    let calendarAvailable = cal !== null && this.loadError === null;
    let calendarStatus = this.loadError ?? 'available';

    if (calendarAvailable && cal && cal.jalali_year !== now.jalaliYear) {
      calendarAvailable = false;
      calendarStatus = 'needs_update';
    }

    const todayHolidays =
      calendarAvailable && cal
        ? cal.holidays.filter((h) => h.date === now.isoDate)
        : [];

    const matchingEvents = this.events.filter((ev) => {
      if (now.isoDate < ev.effective_from || now.isoDate > ev.effective_to) return false;
      if (ev.scope.level === 'all_market') return true;
      if (ev.scope.level === 'market') return options?.market === ev.scope.market;
      if (ev.scope.level === 'symbol') {
        return (
          options?.symbol === ev.scope.symbol &&
          (!ev.scope.market || options?.market === ev.scope.market)
        );
      }
      return false;
    });

    const closureEvents = matchingEvents.filter((e) => e.status === 'confirmed');
    const warnings = matchingEvents.filter((e) => e.status === 'unverified');

    const isOfficialHoliday = todayHolidays.length > 0;
    const isWeekdayTrading = [6, 0, 1, 2, 3].includes(now.weekday); // Sat-Wed

    // Fail-closed: if calendar isn't available for the current Jalali year, cannot confirm trading day
    const isTradingDay =
      calendarAvailable &&
      isWeekdayTrading &&
      !isOfficialHoliday &&
      closureEvents.length === 0;

    if (calendarAvailable) {
      if (isOfficialHoliday || closureEvents.length > 0) {
        calendarStatus = 'closed';
      } else if (warnings.length > 0) {
        calendarStatus = 'warning';
      } else {
        calendarStatus = 'open';
      }
    }

    const minutesOfDay = now.hour * 60 + now.minute;
    let phase: MarketPhase = 'closed';
    let intervalSeconds = 3600;

    if (isTradingDay) {
      if (minutesOfDay >= 8 * 60 + 45 && minutesOfDay < 9 * 60) {
        phase = 'pre_open';
        intervalSeconds = 60;
      } else if (minutesOfDay >= 9 * 60 && minutesOfDay < 12 * 60 + 30) {
        phase = 'continuous';
        intervalSeconds = 20;
      } else if (minutesOfDay >= 12 * 60 + 30 && minutesOfDay < 13 * 60) {
        phase = 'post_market';
        intervalSeconds = 300;
      }
    }

    return {
      phase,
      interval_seconds: intervalSeconds,
      is_trading_day: isTradingDay,
      local_date: now.isoDate,
      local_time: now.isoDateTime,
      jalali_date: now.jalaliDateStr,
      jalali_year: now.jalaliYear,
      calendar_status: calendarStatus,
      calendar_available: calendarAvailable,
      calendar: {
        available: calendarAvailable,
        status: calendarStatus,
        calendar_year: cal?.calendar_year ?? null,
        jalali_year: cal?.jalali_year ?? null,
        source: cal?.source ?? null,
        source_url: cal?.source_url ?? null,
        updated_at: cal?.updated_at ?? null,
        holidays: calendarAvailable && cal ? [...cal.holidays].sort((a, b) => a.date.localeCompare(b.date)) : [],
        today_holidays: todayHolidays,
        closure_events: closureEvents,
        warnings,
      },
    };
  }
}
