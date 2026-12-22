/** UTF-8 safe Base64. btoa/atob only handle Latin-1, so text goes through TextEncoder first. */

export function encodeBase64(text: string, urlSafe = false): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  const b64 = btoa(binary);
  return urlSafe ? b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") : b64;
}

export type DecodeResult =
  | { ok: true; text: string; bytes: Uint8Array; isText: true }
  | { ok: true; text: string; bytes: Uint8Array; isText: false }
  | { ok: false; error: string };

/** Accepts standard and URL-safe Base64, with or without padding and whitespace. */
export function decodeBase64(input: string): DecodeResult {
  let s = input.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
  if (s === "") return { ok: true, text: "", bytes: new Uint8Array(), isText: true };
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(s)) return { ok: false, error: "Contains characters that are not Base64." };
  s = s.replace(/=+$/, "");
  if (s.length % 4 === 1) return { ok: false, error: "Invalid length: Base64 cannot end with a single leftover character." };
  s += "=".repeat((4 - (s.length % 4)) % 4);
  const binary = atob(s);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return { ok: true, text, bytes, isText: true };
  } catch {
    // Not valid UTF-8: it is binary data, so show it as hex instead of garbage characters.
    return { ok: true, text: toHex(bytes), bytes, isText: false };
  }
}

export function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(" ");
}
