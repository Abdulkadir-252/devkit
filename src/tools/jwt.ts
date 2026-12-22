import { decodeBase64 } from "./base64.ts";

export interface DecodedJwt {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  signature: string;
  /** Registered time claims converted to dates. */
  times: { issuedAt?: Date; notBefore?: Date; expiresAt?: Date };
  status: "valid-time" | "expired" | "not-yet-valid" | "no-expiry";
  warnings: string[];
}

export type JwtResult = { ok: true; jwt: DecodedJwt } | { ok: false; error: string };

function decodePart(part: string, name: string): Record<string, unknown> {
  const decoded = decodeBase64(part);
  if (!decoded.ok || !decoded.isText) throw new Error(`The ${name} is not valid Base64URL text.`);
  let value: unknown;
  try {
    value = JSON.parse(decoded.text);
  } catch {
    throw new Error(`The ${name} is not valid JSON.`);
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error(`The ${name} must be a JSON object.`);
  return value as Record<string, unknown>;
}

const toDate = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? new Date(v * 1000) : undefined);

/**
 * Decodes a JWT WITHOUT verifying its signature. Verification needs the secret or
 * public key, which should never be pasted into a website — the UI says so.
 */
export function decodeJwt(token: string, now = new Date()): JwtResult {
  const parts = token.trim().replace(/^Bearer\s+/i, "").split(".");
  if (parts.length !== 3) return { ok: false, error: `A JWT has 3 parts separated by dots; this has ${parts.length}.` };
  try {
    const header = decodePart(parts[0]!, "header");
    const payload = decodePart(parts[1]!, "payload");
    const times = { issuedAt: toDate(payload.iat), notBefore: toDate(payload.nbf), expiresAt: toDate(payload.exp) };
    const warnings: string[] = [];
    if (String(header.alg).toLowerCase() === "none") warnings.push('alg is "none": the token is unsigned and must never be trusted.');
    if (!times.expiresAt) warnings.push("No exp claim: this token never expires.");
    if (parts[2] === "" && String(header.alg).toLowerCase() !== "none") warnings.push("The signature part is empty.");
    let status: DecodedJwt["status"] = "no-expiry";
    if (times.notBefore && now < times.notBefore) status = "not-yet-valid";
    else if (times.expiresAt) status = now >= times.expiresAt ? "expired" : "valid-time";
    return { ok: true, jwt: { header, payload, signature: parts[2]!, times, status, warnings } };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}
