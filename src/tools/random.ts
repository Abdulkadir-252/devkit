export const CHARSETS = {
  lower: "abcdefghijklmnopqrstuvwxyz",
  upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  digits: "0123456789",
  symbols: "!@#$%^&*()-_=+[]{};:,.?/",
} as const;
export type Charset = keyof typeof CHARSETS;

type Fill = (bytes: Uint8Array<ArrayBuffer>) => Uint8Array;
const secure: Fill = (bytes) => crypto.getRandomValues(bytes);

/** An unbiased random integer below `max` (1–256): bytes that would favour low numbers are thrown away. */
function below(max: number, fill: Fill): number {
  const limit = 256 - (256 % max);
  const byte = new Uint8Array(1);
  do fill(byte);
  while (byte[0]! >= limit);
  return byte[0]! % max;
}

export interface PasswordOptions {
  length: number;
  sets: Charset[];
  /** Leave out characters that are easy to mix up, such as l, I, 1, O and 0. */
  avoidLookalikes?: boolean;
}

/** A random password with at least one character from every chosen set. */
export function generatePassword(options: PasswordOptions, fill: Fill = secure): { password: string; bits: number } {
  const pools = options.sets.map((s) => (options.avoidLookalikes ? CHARSETS[s].replace(/[lI1O0o|]/g, "") : CHARSETS[s]));
  const all = pools.join("");
  const length = Math.min(128, Math.max(pools.length, Math.trunc(options.length) || 0));
  if (all === "") return { password: "", bits: 0 };
  // Redraw until every set appears. Forcing one of each into fixed places would make passwords guessable.
  for (;;) {
    const password = Array.from({ length }, () => all[below(all.length, fill)]!).join("");
    if (pools.every((pool) => [...password].some((c) => pool.includes(c)))) return { password, bits: Math.floor(length * Math.log2(all.length)) };
  }
}

function formatUuid(bytes: Uint8Array): string {
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

/** RFC 9562 UUIDs. Version 4 is random; version 7 starts with the time, so it sorts well as a database key. */
export function uuid(version: 4 | 7, now = Date.now(), fill: Fill = secure): string {
  const bytes = new Uint8Array(16);
  fill(bytes);
  if (version === 7) for (let i = 0, t = now; i < 6; i++, t = Math.floor(t / 256)) bytes[5 - i] = t % 256;
  bytes[6] = (bytes[6]! & 0x0f) | (version << 4);
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  return formatUuid(bytes);
}
