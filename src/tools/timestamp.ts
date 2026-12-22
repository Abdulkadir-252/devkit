export type TimestampResult =
  | { ok: true; date: Date; detected: "seconds" | "milliseconds" | "date-string" }
  | { ok: false; error: string };

/** Accepts Unix seconds, Unix milliseconds, or any date string Date can parse (ISO 8601 recommended). */
export function parseTimestamp(input: string): TimestampResult {
  const s = input.trim();
  if (s === "") return { ok: false, error: "Enter a Unix timestamp or a date." };
  if (/^-?\d+(\.\d+)?$/.test(s)) {
    const n = Number(s);
    // Up to 11 integer digits is seconds (covers year 5138); more is milliseconds.
    const digits = s.replace(/^-/, "").split(".")[0]!.length;
    const detected = digits <= 11 ? "seconds" : "milliseconds";
    const date = new Date(detected === "seconds" ? n * 1000 : n);
    if (Number.isNaN(date.getTime())) return { ok: false, error: "That number is out of the supported date range." };
    return { ok: true, date, detected };
  }
  const date = new Date(s);
  if (Number.isNaN(date.getTime())) return { ok: false, error: "Not a recognised date. Try ISO 8601, e.g. 2026-01-31T14:00:00Z." };
  return { ok: true, date, detected: "date-string" };
}

const UNITS: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ["year", 365 * 24 * 3600],
  ["month", 30 * 24 * 3600],
  ["week", 7 * 24 * 3600],
  ["day", 24 * 3600],
  ["hour", 3600],
  ["minute", 60],
  ["second", 1],
];

/** "3 hours ago", "in 2 days" — largest unit that fits. */
export function relativeTime(date: Date, now = new Date(), locale = "en"): string {
  const diff = (date.getTime() - now.getTime()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  for (const [unit, secs] of UNITS) {
    if (Math.abs(diff) >= secs || unit === "second") return rtf.format(Math.round(diff / secs), unit);
  }
  return rtf.format(0, "second");
}

export function describeTimestamp(date: Date, now = new Date()) {
  return {
    iso: date.toISOString(),
    unixSeconds: Math.floor(date.getTime() / 1000),
    unixMilliseconds: date.getTime(),
    utc: date.toUTCString(),
    local: date.toLocaleString(),
    relative: relativeTime(date, now),
  };
}
