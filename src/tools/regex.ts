export interface RegexMatch {
  index: number;
  text: string;
  groups: Array<{ name: string; value: string | undefined }>;
}
export type RegexResult = { ok: true; matches: RegexMatch[]; more: boolean } | { ok: false; error: string };

export const MAX_MATCHES = 500;

/** Every match of a JavaScript regular expression, with its groups. */
export function runRegex(pattern: string, flags: string, text: string, limit = MAX_MATCHES): RegexResult {
  let re: RegExp;
  try {
    re = new RegExp(pattern, flags.includes("g") ? flags : flags + "g");
  } catch (e) {
    return { ok: false, error: (e as Error).message.replace(/^Invalid regular expression:\s*/, "") };
  }
  const matches: RegexMatch[] = [];
  for (const m of text.matchAll(re)) {
    if (matches.length === limit) return { ok: true, matches, more: true };
    const names = new Map<number, string>();
    // Named groups also appear by number; pair them up so each is listed once.
    if (m.groups) groupNames(pattern).forEach((name, i) => name && names.set(i + 1, name));
    matches.push({ index: m.index, text: m[0], groups: m.slice(1).map((value, i) => ({ name: names.get(i + 1) ?? String(i + 1), value })) });
    if (!flags.includes("g")) break;
  }
  return { ok: true, matches, more: false };
}

/** The name of each capture group in order, or null for a numbered one. */
export function groupNames(pattern: string): Array<string | null> {
  const names: Array<string | null> = [];
  let inClass = false;
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === "\\") i++;
    else if (c === "[") inClass = true;
    else if (c === "]") inClass = false;
    else if (c === "(" && !inClass) {
      const named = /^\(\?<([^=!][^>]*)>/.exec(pattern.slice(i));
      if (named) names.push(named[1]!);
      else if (pattern[i + 1] !== "?") names.push(null);
    }
  }
  return names;
}
