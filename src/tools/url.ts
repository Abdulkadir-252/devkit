export type UrlResult =
  | { ok: true; parts: Array<[string, string]>; params: Array<[string, string]> }
  | { ok: false; error: string };

/** Split a URL into its parts, with the query decoded. */
export function parseUrl(input: string): UrlResult {
  const text = input.trim();
  if (!text) return { ok: false, error: "Paste a URL to see its parts." };
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return { ok: false, error: /^[a-z][a-z0-9+.-]*:/i.test(text) ? "This is not a valid URL." : "Start with a scheme, for example https://" };
  }
  const parts: Array<[string, string]> = [
    ["Scheme", url.protocol.replace(/:$/, "")],
    ["Host", url.hostname],
    ["Port", url.port],
    ["Path", safeDecode(url.pathname)],
    ["Fragment", safeDecode(url.hash.slice(1))],
    ["User", safeDecode(url.username)],
  ];
  return { ok: true, parts: parts.filter(([, v]) => v !== ""), params: [...url.searchParams] };
}

function safeDecode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

export type TextResult = { ok: true; text: string } | { ok: false; error: string };

/** Percent-encode text so it is safe inside a query value or path segment. */
export function encodeUrl(text: string): TextResult {
  try {
    return { ok: true, text: encodeURIComponent(text) };
  } catch {
    return { ok: false, error: "The text contains half of an emoji or other broken character." };
  }
}

export function decodeUrl(text: string, plusIsSpace = true): TextResult {
  try {
    return { ok: true, text: decodeURIComponent(plusIsSpace ? text.replace(/\+/g, " ") : text) };
  } catch {
    const at = text.search(/%(?![0-9a-f]{2})/i);
    return { ok: false, error: at >= 0 ? `"%" at position ${at + 1} is not followed by two hex digits.` : "The percent-encoded bytes are not valid UTF-8." };
  }
}
