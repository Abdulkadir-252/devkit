export interface SubnetInfo {
  cidr: string;
  address: string;
  prefix: number;
  netmask: string;
  wildcard: string;
  network: string;
  broadcast: string;
  firstHost: string;
  lastHost: string;
  totalAddresses: number;
  usableHosts: number;
  type: string;
  binaryMask: string;
}

export type CidrResult = { ok: true; info: SubnetInfo } | { ok: false; error: string };

export function ipToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p) || Number(p) > 255 || (p.length > 1 && p.startsWith("0"))) return null;
    n = n * 256 + Number(p);
  }
  return n >>> 0;
}

export function intToIp(n: number): string {
  return [24, 16, 8, 0].map((shift) => (n >>> shift) & 255).join(".");
}

const RANGES: Array<[string, number, string]> = [
  ["10.0.0.0", 8, "Private (RFC 1918)"],
  ["172.16.0.0", 12, "Private (RFC 1918)"],
  ["192.168.0.0", 16, "Private (RFC 1918)"],
  ["100.64.0.0", 10, "Carrier-grade NAT (RFC 6598)"],
  ["127.0.0.0", 8, "Loopback"],
  ["169.254.0.0", 16, "Link-local"],
  ["224.0.0.0", 4, "Multicast"],
  ["0.0.0.0", 8, "\"This network\""],
];

function maskOf(prefix: number): number {
  return prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
}

export function classify(ip: number): string {
  for (const [base, prefix, label] of RANGES) {
    const mask = maskOf(prefix);
    if (((ip & mask) >>> 0) === ipToInt(base)) return label;
  }
  return "Public";
}

/** Accepts "10.1.2.3/24", or a bare address (treated as /32). */
export function parseCidr(input: string): CidrResult {
  const [addr, prefixText, extra] = input.trim().split("/");
  if (extra !== undefined) return { ok: false, error: 'Use the form 192.168.1.10/24 (one "/").' };
  const ip = ipToInt(addr ?? "");
  if (ip === null) return { ok: false, error: `"${addr}" is not a valid IPv4 address.` };
  const prefix = prefixText === undefined ? 32 : Number(prefixText);
  if (!/^\d{1,2}$/.test(prefixText ?? "32") || prefix > 32) return { ok: false, error: "The prefix must be a number from 0 to 32." };

  const mask = maskOf(prefix);
  const network = (ip & mask) >>> 0;
  const broadcast = (network | (~mask >>> 0)) >>> 0;
  const total = 2 ** (32 - prefix);
  // /31 point-to-point links use both addresses (RFC 3021); /32 is a single host.
  const usable = prefix >= 31 ? total : total - 2;
  const first = prefix >= 31 ? network : network + 1;
  const last = prefix >= 31 ? broadcast : broadcast - 1;
  const bits = mask.toString(2).padStart(32, "0");

  return {
    ok: true,
    info: {
      cidr: `${intToIp(network)}/${prefix}`,
      address: intToIp(ip),
      prefix,
      netmask: intToIp(mask),
      wildcard: intToIp(~mask >>> 0),
      network: intToIp(network),
      broadcast: intToIp(broadcast),
      firstHost: intToIp(first),
      lastHost: intToIp(last),
      totalAddresses: total,
      usableHosts: usable,
      type: classify(ip),
      binaryMask: bits.match(/.{8}/g)!.join("."),
    },
  };
}

/** Does `inner` fit completely inside `outer`? Useful for checking a subnet fits a VPC. */
export function contains(outer: string, inner: string): boolean | null {
  const a = parseCidr(outer);
  const b = parseCidr(inner);
  if (!a.ok || !b.ok) return null;
  return b.info.prefix >= a.info.prefix && (ipToInt(b.info.network)! & maskOf(a.info.prefix)) >>> 0 === ipToInt(a.info.network);
}
