/**
 * Supermarket chains whose public price files (Israel's Food Law price
 * transparency) are synced. Client-safe: no Node imports here.
 */
export const CHAINS = ["shufersal", "hazihinam", "tivtaam"] as const;
export type ChainId = (typeof CHAINS)[number];

export const CHAIN_LABELS: Record<ChainId, string> = {
  shufersal: "Shufersal",
  hazihinam: "Hatsi Hinam",
  tivtaam: "Tiv Taam",
};

/** ChainID in the price files' headers. */
export const CHAIN_CODES: Record<ChainId, string> = {
  shufersal: "7290027600007",
  hazihinam: "7290700100008",
  tivtaam: "7290873255550",
};

export function isChain(v: unknown): v is ChainId {
  return typeof v === "string" && (CHAINS as readonly string[]).includes(v);
}

export function isStoreId(v: unknown): v is string {
  return typeof v === "string" && /^\d{1,6}$/.test(v);
}

/** Key for one branch: "chain:storeId". */
export function storeKey(chain: ChainId, storeId: string): string {
  return `${chain}:${storeId}`;
}

/** A branch the family tracks prices for. */
export interface TrackedStore {
  chain: ChainId;
  store_id: string;
  name: string;
  is_online: boolean;
  /** Last successful price sync, or null if none yet */
  prices_as_of: string | null;
}

/**
 * A shopping item's product link. Real barcodes are the same at every chain,
 * so a bare barcode is compared across chains. A chain's own internal code
 * (short codes, mostly produce and bakery) means nothing at other chains, so
 * it's stored as "chain:code" and priced at that chain only.
 */
export function parseLinkCode(code: string): { chain: ChainId | null; itemCode: string } | null {
  const m = code.match(/^(?:([a-z]+):)?(\d{1,20})$/);
  if (!m) return null;
  if (m[1] === undefined) return { chain: null, itemCode: m[2] };
  return isChain(m[1]) ? { chain: m[1], itemCode: m[2] } : null;
}
