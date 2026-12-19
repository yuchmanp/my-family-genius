"use client";

import { useEffect, useState } from "react";
import type { ProductSearchResult } from "@/lib/database.types";
import { formatShekel } from "@/lib/price-estimate";
import { CHAINS, CHAIN_LABELS } from "@/lib/chains";
import { usePriceStores } from "@/components/supermarket/PriceStoreProvider";
import { searchProducts } from "@/app/actions";

/** Debounced product search across the chains' price lists (optional data: errors → no results). */
export function useProductSearch(query: string, enabled = true): { results: ProductSearchResult[]; searching: boolean } {
  const [search, setSearch] = useState<{ q: string; results: ProductSearchResult[] }>({ q: "", results: [] });
  const trimmed = query.trim();
  const wantsSearch = enabled && trimmed.length >= 2;

  useEffect(() => {
    if (!wantsSearch) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      let results: ProductSearchResult[] = [];
      try {
        results = await searchProducts(trimmed);
      } catch {
        // price data is optional
      }
      if (!cancelled) setSearch({ q: trimmed, results });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [trimmed, wantsSearch]);

  const done = search.q === trimmed;
  return { results: wantsSearch && done ? search.results : [], searching: wantsSearch && !done };
}

export function lowestPrice(p: ProductSearchResult): number | null {
  const all = (p.prices ?? []).map((x) => Number(x.price));
  return all.length ? Math.min(...all) : null;
}

/** A search result as a tappable row: name and maker, prices per chain. */
export function ProductOption({ product: p, onPick, large = false }: { product: ProductSearchResult; onPick: () => void; large?: boolean }) {
  return (
    <li>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={onPick}
        className={`w-full text-start px-3 ${large ? "py-3" : "py-2.5"} text-sm hover:bg-sage/10 active:bg-sage/15 transition-colors flex items-center justify-between gap-3`}
      >
        <span dir="auto" className="min-w-0">
          <span className="block truncate">{p.name}</span>
          {p.manufacturer && <span className="block truncate text-xs text-muted">{p.manufacturer}</span>}
        </span>
        <SearchPrices result={p} />
      </button>
    </li>
  );
}

/** Price per chain: at the chosen branch, else the lowest at any branch ("from"). */
function SearchPrices({ result }: { result: ProductSearchResult }) {
  const { selected } = usePriceStores();
  const all = result.prices ?? [];
  const rows = CHAINS.map((chain) => {
    const atChain = all.filter((r) => r.chain === chain);
    const chosen = atChain.find((r) => r.store_id === selected[chain]);
    if (chosen) return { chain, price: Number(chosen.price), deal: !!chosen.promo_description, from: false };
    if (atChain.length === 0) return null;
    return { chain, price: Math.min(...atChain.map((r) => Number(r.price))), deal: false, from: true };
  }).filter((r): r is NonNullable<typeof r> => r !== null);
  const min = Math.min(...rows.map((r) => r.price));
  return (
    <span dir="ltr" className="flex flex-col items-end shrink-0 text-[11px] leading-tight">
      {rows.map((r) => (
        <span key={r.chain} className={rows.length > 1 && r.price === min ? "text-sage font-medium" : "text-muted"}>
          {CHAIN_LABELS[r.chain]} {r.from ? "from " : ""}
          {formatShekel(r.price)}
          {result.is_weighted ? "/kg" : ""}
          {r.deal && <span className="text-honey"> sale</span>}
        </span>
      ))}
    </span>
  );
}
