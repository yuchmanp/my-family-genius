"use client";

import { createContext, useCallback, useContext, useMemo, useSyncExternalStore } from "react";
import { CHAINS, CHAIN_LABELS, storeKey, type ChainId, type TrackedStore } from "@/lib/chains";

/**
 * Which branch of each chain the price comparison uses. The choice is kept
 * in localStorage, so it's per device and shared by every list card.
 */

const STORAGE_KEY = "genius.priceStores";
const listeners = new Set<() => void>();

function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

function readStored(): string {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

interface PriceStoreContext {
  /** Every tracked branch, with or without prices yet */
  stores: TrackedStore[];
  /** Chosen branch per chain */
  selected: Partial<Record<ChainId, string>>;
  /** storeKeys of the chosen branches that have prices, in chain order */
  selectedKeys: string[];
  /** storeKeys of every branch with prices */
  allKeys: string[];
  select: (chain: ChainId, storeId: string) => void;
  /** "Shufersal · Online" */
  label: (key: string) => string;
  /** The branch behind a storeKey */
  store: (key: string) => TrackedStore | undefined;
  /** Oldest "prices as of" among the chosen branches */
  asOf: string | null;
}

const Ctx = createContext<PriceStoreContext | null>(null);

export function usePriceStores(): PriceStoreContext {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("usePriceStores must be used inside PriceStoreProvider");
  return ctx;
}

export default function PriceStoreProvider({
  stores: allStores,
  children,
}: {
  stores: TrackedStore[];
  children: React.ReactNode;
}) {
  const stored = useSyncExternalStore(subscribe, readStored, () => "");
  const stores = allStores;

  const selected = useMemo(() => {
    let saved: Record<string, unknown> = {};
    try {
      saved = stored ? JSON.parse(stored) : {};
    } catch {
      // ignore a corrupt value
    }
    const out: Partial<Record<ChainId, string>> = {};
    for (const chain of CHAINS) {
      const branches = stores.filter((s) => s.chain === chain);
      if (branches.length === 0) continue;
      const pick =
        branches.find((s) => s.store_id === saved[chain]) ??
        branches.find((s) => s.is_online && s.prices_as_of) ??
        branches.find((s) => s.prices_as_of) ??
        branches.find((s) => s.is_online) ??
        branches[0];
      out[chain] = pick.store_id;
    }
    return out;
  }, [stored, stores]);

  const select = useCallback(
    (chain: ChainId, storeId: string) => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...selected, [chain]: storeId }));
      } catch {
        // private mode: the choice just isn't remembered
      }
      listeners.forEach((l) => l());
    },
    [selected]
  );

  const value = useMemo<PriceStoreContext>(() => {
    const byKey = new Map(stores.map((s) => [storeKey(s.chain, s.store_id), s]));
    const priced = (k: string) => !!byKey.get(k)?.prices_as_of;
    const selectedKeys = CHAINS.filter((c) => selected[c])
      .map((c) => storeKey(c, selected[c]!))
      .filter(priced);
    const asOf = selectedKeys
      .map((k) => byKey.get(k)?.prices_as_of)
      .filter((d): d is string => !!d)
      .sort()[0] ?? null;
    return {
      stores,
      selected,
      selectedKeys,
      allKeys: Array.from(byKey.keys()).filter(priced),
      select,
      label: (key) => {
        const s = byKey.get(key);
        return s ? `${CHAIN_LABELS[s.chain]} · ${s.name}` : key;
      },
      store: (key) => byKey.get(key),
      asOf,
    };
  }, [stores, selected, select]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
