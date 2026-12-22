/**
 * Standard 5-field cron: minute hour day-of-month month day-of-week.
 * Supports *, lists (1,15), ranges (1-5), steps (*\/15, 0-30/5), month and
 * weekday names (JAN, MON), 7 as Sunday, and @hourly/@daily/... macros.
 */

export interface CronField {
  values: number[]; // sorted, unique
  any: boolean; // field was "*" (or "*/1")
  source: string;
}

export interface CronSchedule {
  minute: CronField;
  hour: CronField;
  dayOfMonth: CronField;
  month: CronField;
  dayOfWeek: CronField;
}

export type CronResult = { ok: true; schedule: CronSchedule } | { ok: false; error: string };

const MACROS: Record<string, string> = {
  "@yearly": "0 0 1 1 *",
  "@annually": "0 0 1 1 *",
  "@monthly": "0 0 1 * *",
  "@weekly": "0 0 * * 0",
  "@daily": "0 0 * * *",
  "@midnight": "0 0 * * *",
  "@hourly": "0 * * * *",
};

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const DAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
export const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

interface FieldSpec {
  name: string;
  min: number;
  max: number;
  names?: string[];
  namesStart?: number;
}

const SPECS: FieldSpec[] = [
  { name: "minute", min: 0, max: 59 },
  { name: "hour", min: 0, max: 23 },
  { name: "day of month", min: 1, max: 31 },
  { name: "month", min: 1, max: 12, names: MONTHS, namesStart: 1 },
  { name: "day of week", min: 0, max: 7, names: DAYS, namesStart: 0 },
];

function parseNumber(token: string, spec: FieldSpec): number {
  const upper = token.toUpperCase();
  if (spec.names) {
    const idx = spec.names.indexOf(upper);
    if (idx >= 0) return idx + (spec.namesStart ?? 0);
  }
  if (!/^\d+$/.test(token)) throw new Error(`"${token}" is not valid in the ${spec.name} field.`);
  const n = Number(token);
  if (n < spec.min || n > spec.max) throw new Error(`${n} is out of range for ${spec.name} (${spec.min}-${spec.max}).`);
  return n;
}

function parseField(source: string, spec: FieldSpec): CronField {
  const set = new Set<number>();
  for (const part of source.split(",")) {
    if (part === "") throw new Error(`Empty list item in the ${spec.name} field.`);
    const [range, stepText] = part.split("/");
    if (part.split("/").length > 2) throw new Error(`Too many "/" in "${part}".`);
    let step = 1;
    if (stepText !== undefined) {
      if (!/^\d+$/.test(stepText) || Number(stepText) === 0) throw new Error(`Step "${stepText}" must be a positive number.`);
      step = Number(stepText);
    }
    let start: number;
    let end: number;
    if (range === "*") {
      start = spec.min;
      end = spec.max === 7 ? 6 : spec.max;
    } else if (range!.includes("-")) {
      const [a, b] = range!.split("-");
      start = parseNumber(a!, spec);
      end = parseNumber(b!, spec);
      if (start > end) throw new Error(`Range ${range} in ${spec.name} goes backwards.`);
    } else {
      start = parseNumber(range!, spec);
      end = stepText !== undefined ? (spec.max === 7 ? 6 : spec.max) : start; // "5/15" means 5, 20, 35...
    }
    for (let v = start; v <= end; v += step) set.add(spec.max === 7 && v === 7 ? 0 : v); // 7 = Sunday
  }
  const values = [...set].sort((a, b) => a - b);
  const fullSize = (spec.max === 7 ? 6 : spec.max) - spec.min + 1;
  return { values, any: source.startsWith("*") && values.length === fullSize, source };
}

export function parseCron(expression: string): CronResult {
  const trimmed = expression.trim().replace(/\s+/g, " ");
  const expanded = MACROS[trimmed.toLowerCase()] ?? trimmed;
  const fields = expanded.split(" ");
  if (fields.length !== 5) {
    return { ok: false, error: `Expected 5 fields (minute hour day month weekday), got ${fields.length}.` };
  }
  try {
    const [minute, hour, dayOfMonth, month, dayOfWeek] = fields.map((f, i) => parseField(f, SPECS[i]!));
    return { ok: true, schedule: { minute: minute!, hour: hour!, dayOfMonth: dayOfMonth!, month: month!, dayOfWeek: dayOfWeek! } };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}

// ---------- Next run times ----------

interface Clock {
  get(d: Date): { y: number; mo: number; d: number; h: number; mi: number; dow: number };
  make(y: number, mo: number, d: number, h: number, mi: number): Date;
}

const UTC_CLOCK: Clock = {
  get: (d) => ({ y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), dow: d.getUTCDay() }),
  make: (y, mo, d, h, mi) => new Date(Date.UTC(y, mo - 1, d, h, mi)),
};

const LOCAL_CLOCK: Clock = {
  get: (d) => ({ y: d.getFullYear(), mo: d.getMonth() + 1, d: d.getDate(), h: d.getHours(), mi: d.getMinutes(), dow: d.getDay() }),
  make: (y, mo, d, h, mi) => new Date(y, mo - 1, d, h, mi),
};

/** Classic cron rule: if BOTH day fields are restricted, a day matches if EITHER matches. */
function dayMatches(s: CronSchedule, day: number, dow: number): boolean {
  const domOk = s.dayOfMonth.values.includes(day);
  const dowOk = s.dayOfWeek.values.includes(dow);
  if (s.dayOfMonth.any && s.dayOfWeek.any) return true;
  if (s.dayOfMonth.any) return dowOk;
  if (s.dayOfWeek.any) return domOk;
  return domOk || dowOk;
}

/**
 * The next `count` times the schedule fires after `from`. Jumps a whole month,
 * day or hour at a time when that unit cannot match, so it stays fast.
 */
export function nextRuns(s: CronSchedule, from: Date, count = 5, timezone: "utc" | "local" = "utc"): Date[] {
  const clock = timezone === "utc" ? UTC_CLOCK : LOCAL_CLOCK;
  const runs: Date[] = [];
  const start = clock.get(from);
  let t = clock.make(start.y, start.mo, start.d, start.h, start.mi + 1); // strictly after `from`
  const limit = from.getTime() + 5 * 366 * 24 * 3600 * 1000; // give up after ~5 years (e.g. "0 0 30 2 *" never fires)
  while (runs.length < count && t.getTime() <= limit) {
    const c = clock.get(t);
    if (!s.month.values.includes(c.mo)) {
      t = clock.make(c.y, c.mo + 1, 1, 0, 0);
    } else if (!dayMatches(s, c.d, c.dow)) {
      t = clock.make(c.y, c.mo, c.d + 1, 0, 0);
    } else if (!s.hour.values.includes(c.h)) {
      t = clock.make(c.y, c.mo, c.d, c.h + 1, 0);
    } else if (!s.minute.values.includes(c.mi)) {
      t = clock.make(c.y, c.mo, c.d, c.h, c.mi + 1);
    } else {
      runs.push(t);
      t = clock.make(c.y, c.mo, c.d, c.h, c.mi + 1);
    }
  }
  return runs;
}

// ---------- Plain-English description ----------

const pad = (n: number) => String(n).padStart(2, "0");

function joinWords(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** Describe a field's values, collapsing runs like 1,2,3,4,5 into "1 through 5". */
function describeValues(values: number[], label: (n: number) => string): string {
  const groups: Array<[number, number]> = [];
  for (const v of values) {
    const last = groups[groups.length - 1];
    if (last && v === last[1] + 1) last[1] = v;
    else groups.push([v, v]);
  }
  return joinWords(groups.map(([a, b]) => (a === b ? label(a) : b === a + 1 ? `${label(a)} and ${label(b)}` : `${label(a)} through ${label(b)}`)));
}

/** "*\/15" → 15, when the field is an evenly stepped full range. */
function everyStep(field: CronField): number | null {
  const m = /^\*\/(\d+)$/.exec(field.source);
  return m ? Number(m[1]) : null;
}

export function describeCron(s: CronSchedule): string {
  let time: string;
  const minStep = everyStep(s.minute);
  if (s.minute.any && s.hour.any) time = "Every minute";
  else if (minStep && s.hour.any) time = `Every ${minStep} minutes`;
  else if ((s.minute.any || minStep) && !s.hour.any) {
    const every = s.minute.any ? "Every minute" : `Every ${minStep} minutes`;
    const hs = s.hour.values;
    const contiguous = hs.every((h, i) => i === 0 || h === hs[i - 1]! + 1);
    time = contiguous && hs.length > 1
      ? `${every}, between ${pad(hs[0]!)}:00 and ${pad(hs[hs.length - 1]!)}:59`
      : `${every}, during hour ${describeValues(hs, (h) => pad(h))}`;
  }
  else if (s.minute.values.length === 1 && s.hour.any) time = `At minute ${s.minute.values[0]} past every hour`;
  else if (s.minute.values.length === 1 && s.hour.values.length <= 6) {
    time = `At ${joinWords(s.hour.values.map((h) => `${pad(h)}:${pad(s.minute.values[0]!)}`))}`;
  } else {
    const minutes = s.minute.any ? "every minute" : minStep ? `every ${minStep} minutes` : `minute ${describeValues(s.minute.values, String)}`;
    const hourStep = everyStep(s.hour);
    const hours = s.hour.any ? "every hour" : hourStep ? `every ${hourStep} hours` : `hour ${describeValues(s.hour.values, String)}`;
    time = `At ${minutes} past ${hours}`;
  }

  const parts = [time];
  const dom = s.dayOfMonth.any ? null : `on day ${describeValues(s.dayOfMonth.values, String)} of the month`;
  const dow = s.dayOfWeek.any ? null : `on ${describeValues(s.dayOfWeek.values, (d) => DAY_NAMES[d]!)}`;
  if (dom && dow) parts.push(`${dom}, or ${dow}`);
  else if (dom) parts.push(dom);
  else if (dow) parts.push(dow);
  if (!s.month.any) parts.push(`in ${describeValues(s.month.values, (m) => MONTH_NAMES[m - 1]!)}`);
  return parts.join(", ");
}
