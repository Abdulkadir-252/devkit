export type JsonResult =
  | { ok: true; output: string; stats: { keys: number; depth: number; bytes: number } }
  | { ok: false; error: string; line?: number; column?: number };

export interface FormatOptions {
  indent: number; // 0 = minify
  sortKeys: boolean;
}

function sortDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortDeep);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value as object)
        .sort()
        .map((k) => [k, sortDeep((value as Record<string, unknown>)[k])]),
    );
  }
  return value;
}

function measure(value: unknown, depth = 1): { keys: number; depth: number } {
  if (Array.isArray(value)) {
    return value.reduce<{ keys: number; depth: number }>(
      (acc, v) => {
        const m = measure(v, depth + 1);
        return { keys: acc.keys + m.keys, depth: Math.max(acc.depth, m.depth) };
      },
      { keys: 0, depth },
    );
  }
  if (value && typeof value === "object") {
    return Object.values(value).reduce<{ keys: number; depth: number }>(
      (acc, v) => {
        const m = measure(v, depth + 1);
        return { keys: acc.keys + m.keys, depth: Math.max(acc.depth, m.depth) };
      },
      { keys: Object.keys(value).length, depth },
    );
  }
  return { keys: 0, depth: depth - 1 };
}

/** Line and column (1-based) of a character offset. */
export function lineColumn(text: string, offset: number): { line: number; column: number } {
  const before = text.slice(0, offset).split("\n");
  return { line: before.length, column: before[before.length - 1]!.length + 1 };
}

/**
 * Offset of the first syntax error, found with a tiny recursive-descent scanner.
 * Browsers word JSON.parse errors differently and some give no position at all,
 * so we locate the error ourselves. Returns -1 if the text is valid.
 */
export function findErrorOffset(text: string): number {
  let i = 0;
  const ws = () => {
    while (i < text.length && " \t\n\r".includes(text[i]!)) i++;
  };
  const fail = (): never => {
    throw i;
  };
  const literal = (word: string) => {
    for (const ch of word) if (text[i++] !== ch) { i--; fail(); }
  };
  const string = () => {
    i++; // opening quote
    while (i < text.length) {
      const ch = text[i]!;
      if (ch === '"') { i++; return; }
      if (ch === "\\") {
        i++;
        if (text[i] === "u") { if (!/^[0-9a-fA-F]{4}$/.test(text.slice(i + 1, i + 5))) fail(); i += 5; }
        else if ('"\\/bfnrt'.includes(text[i] ?? "")) i++;
        else fail();
      } else if (ch < " ") fail();
      else i++;
    }
    fail();
  };
  const number = () => {
    const m = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/.exec(text.slice(i));
    if (!m) fail();
    i += m![0].length;
  };
  const value = (): void => {
    ws();
    const ch = text[i];
    if (ch === "{") {
      i++; ws();
      if (text[i] === "}") { i++; return; }
      for (;;) {
        ws();
        if (text[i] !== '"') fail();
        string(); ws();
        if (text[i] !== ":") fail();
        i++; value(); ws();
        if (text[i] === ",") { i++; continue; }
        if (text[i] === "}") { i++; return; }
        fail();
      }
    } else if (ch === "[") {
      i++; ws();
      if (text[i] === "]") { i++; return; }
      for (;;) {
        value(); ws();
        if (text[i] === ",") { i++; continue; }
        if (text[i] === "]") { i++; return; }
        fail();
      }
    } else if (ch === '"') string();
    else if (ch === "t") literal("true");
    else if (ch === "f") literal("false");
    else if (ch === "n") literal("null");
    else number();
  };
  try {
    value(); ws();
    if (i < text.length) fail();
    return -1;
  } catch (pos) {
    return Math.min(pos as number, text.length);
  }
}

/** Where JSON.parse failed, as line and column. */
export function errorLocation(text: string): { line?: number; column?: number } {
  const offset = findErrorOffset(text);
  return offset >= 0 ? lineColumn(text, offset) : {};
}

export function formatJson(text: string, options: FormatOptions): JsonResult {
  if (text.trim() === "") return { ok: false, error: "Paste some JSON first." };
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (err) {
    const message = (err as Error).message;
    return { ok: false, error: message, ...errorLocation(text) };
  }
  const shaped = options.sortKeys ? sortDeep(value) : value;
  const output = JSON.stringify(shaped, null, options.indent > 0 ? options.indent : undefined);
  return { ok: true, output, stats: { ...measure(value), bytes: new TextEncoder().encode(output).length } };
}
