export const HASHES = ["SHA-256", "SHA-512", "SHA-384", "SHA-1"] as const;
export type HashName = (typeof HASHES)[number];

/** Hex digest of UTF-8 text, using the browser's own Web Crypto. */
export async function hashText(text: string, algorithm: HashName): Promise<string> {
  const digest = await crypto.subtle.digest(algorithm, new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Compare a pasted checksum with a digest, ignoring case, spaces and a "sha256:" prefix. */
export function sameHash(pasted: string, digest: string): boolean {
  const clean = pasted.trim().toLowerCase().replace(/^sha-?\d+[:=]\s*/, "").replace(/\s+/g, "");
  return clean !== "" && clean === digest.toLowerCase();
}
