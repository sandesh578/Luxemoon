/**
 * Nepal Standard Time (NPT = UTC+05:45) date helpers for accurate daily metrics.
 */

const NPT_OFFSET_MS = (5 * 60 + 45) * 60 * 1000;

/**
 * Return the UTC Date representing 00:00:00.000 today in Asia/Kathmandu (+05:45).
 */
export function getNepalTodayStart(now = new Date()): Date {
  const nptMillis = now.getTime() + NPT_OFFSET_MS;
  const nptDate = new Date(nptMillis);
  const startOfNptDayUtcMillis =
    Date.UTC(nptDate.getUTCFullYear(), nptDate.getUTCMonth(), nptDate.getUTCDate()) -
    NPT_OFFSET_MS;
  return new Date(startOfNptDayUtcMillis);
}

/**
 * Return the YYYY-MM-DD date string in Asia/Kathmandu (+05:45).
 */
export function getNepalDateKey(date: Date): string {
  const npt = new Date(date.getTime() + NPT_OFFSET_MS);
  return npt.toISOString().slice(0, 10);
}

const NEPAL_DAY_HEADING_FMT = new Intl.DateTimeFormat('en-US', {
  weekday: 'long',
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  timeZone: 'Asia/Kathmandu',
});

const NEPAL_DATE_FMT = new Intl.DateTimeFormat('en-US', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  timeZone: 'Asia/Kathmandu',
});

const NEPAL_DATETIME_FMT = new Intl.DateTimeFormat('en-US', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
  timeZone: 'Asia/Kathmandu',
});

export function formatNepalDayHeading(value: Date | string): string {
  return NEPAL_DAY_HEADING_FMT.format(new Date(value));
}

export function formatNepalDate(value: Date | string): string {
  return NEPAL_DATE_FMT.format(new Date(value));
}

export function formatNepalDateTime(value: Date | string): string {
  return NEPAL_DATETIME_FMT.format(new Date(value));
}
