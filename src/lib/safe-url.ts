// Guard for user-supplied URLs that the server will fetch (iCal calendar
// feeds). Without this, a family member could store an internal/loopback or
// cloud-metadata address and turn our server-side fetch into an SSRF probe.
//
// Two layers:
//   1. assertSafeCalendarUrl — string-level check (protocol, obvious
//      hostname literals). Used at save-time and as a cheap first filter.
//   2. assertSafeResolvedHost — resolves the hostname via DNS and checks
//      every returned address against private/loopback/link-local ranges,
//      so a hostname that *resolves* to an internal IP (DNS rebinding, or
//      just an attacker-controlled A/AAAA record) is caught too. Must be
//      called again on every redirect hop, not just the original URL.

import { lookup } from "node:dns/promises";

const PRIVATE_IPV4 =
  /^(127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.)/;

export function assertSafeCalendarUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error("Calendar URL is not a valid URL");
  }

  if (url.protocol !== "https:") {
    throw new Error("Calendar URL must start with https://");
  }

  const host = url.hostname.toLowerCase();

  const blocked =
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host === "[::1]" ||
    host.startsWith("[") || // any IPv6 literal — calendar feeds use hostnames
    PRIVATE_IPV4.test(host);

  if (blocked) {
    throw new Error("Calendar URL host is not allowed");
  }

  return url.toString();
}

function isPrivateOrReservedIP(address: string, family: number): boolean {
  if (family === 4) {
    return PRIVATE_IPV4.test(address);
  }
  const a = address.toLowerCase();
  if (a === "::1") return true; // loopback
  if (a.startsWith("fe80:")) return true; // link-local
  if (a.startsWith("fc") || a.startsWith("fd")) return true; // unique local (fc00::/7)
  // IPv4-mapped IPv6 (::ffff:a.b.c.d) — check the embedded IPv4.
  const mapped = a.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return PRIVATE_IPV4.test(mapped[1]);
  return false;
}

// Resolves the hostname and throws if any resolved address is private/
// reserved. Call this immediately before each fetch/redirect-follow — DNS
// can change between calls (rebinding), so a check done once at save-time
// or on a prior hop does not cover later lookups.
export async function assertSafeResolvedHost(rawUrl: string): Promise<void> {
  const url = new URL(rawUrl);
  const addresses = await lookup(url.hostname, { all: true });
  for (const { address, family } of addresses) {
    if (isPrivateOrReservedIP(address, family)) {
      throw new Error("Calendar URL host resolves to a disallowed address");
    }
  }
}
