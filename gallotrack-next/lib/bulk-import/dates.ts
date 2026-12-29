const pad2 = (value: number): string => String(value).padStart(2, '0');

export function formatYmd(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`;
}

export function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function localTodayYmd(now: Date = new Date()): string {
  return formatYmd(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export type DateNormalization =
  | { ok: true; value: string; empty: true }
  | { ok: true; value: string; empty: false }
  | { ok: false; error: string };

/**
 * Normalizes a user/CSV/Excel date value to YYYY-MM-DD.
 * Excel date cells are converted by the table reader before this helper sees
 * them; this handles ISO, slash dates, compact YYYYMMDD, and text dates.
 */
export function normalizeDateInput(raw: string | null | undefined): DateNormalization {
  const value = String(raw ?? '').trim();
  if (!value) return { ok: true, value: '', empty: true };

  let match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/.exec(value);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (isValidCalendarDate(year, month, day)) {
      return { ok: true, value: formatYmd(year, month, day), empty: false };
    }
    return { ok: false, error: `"${value}" is not a valid date.` };
  }

  match = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(value);
  if (match) {
    const first = Number(match[1]);
    const second = Number(match[2]);
    const year = Number(match[3]);
    // If the first number cannot be a month, treat it as DD/MM/YYYY.
    const month = first > 12 ? second : first;
    const day = first > 12 ? first : second;
    if (isValidCalendarDate(year, month, day)) {
      return { ok: true, value: formatYmd(year, month, day), empty: false };
    }
    return { ok: false, error: `"${value}" is not a valid date.` };
  }

  match = /^(\d{4})(\d{2})(\d{2})$/.exec(value);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (isValidCalendarDate(year, month, day)) {
      return { ok: true, value: formatYmd(year, month, day), empty: false };
    }
    return { ok: false, error: `"${value}" is not a valid date.` };
  }

  // Fall back to natural language dates such as "Jan 15, 2024".
  if (/[A-Za-z]/.test(value)) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      const year = parsed.getFullYear();
      const month = parsed.getMonth() + 1;
      const day = parsed.getDate();
      if (isValidCalendarDate(year, month, day)) {
        return { ok: true, value: formatYmd(year, month, day), empty: false };
      }
    }
  }

  return {
    ok: false,
    error: `"${value}" is not a valid date. Use a date such as 2024-01-15.`,
  };
}

export function isAfterToday(isoDate: string, todayYmd: string): boolean {
  return isoDate > todayYmd;
}
