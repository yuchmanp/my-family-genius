"use client";

import { useState } from "react";
import { formatShekel, type StoreRank } from "@/lib/price-estimate";
import { CHAINS, CHAIN_LABELS, storeKey } from "@/lib/chains";
import { usePriceStores } from "@/components/supermarket/PriceStoreProvider";

export interface Coverage {
  /** Items still to buy */
  total: number;
  /** Of those, with a price at some tracked branch */
  priced: number;
  /** Of those, with no product linked */
  unlinked: number;
}

/**
 * The list's price box. Every total is the whole list's cost at that branch,
 * with each item it doesn't sell at the cheapest price elsewhere (rankStores),
 * so any two numbers here can be compared directly.
 */
export default function PriceSummary({
  ranking,
  coverage,
  onLink,
}: {
  ranking: StoreRank[];
  coverage: Coverage;
  onLink: () => void;
}) {
  const { stores, selected, select, store, asOf } = usePriceStores();
  const [changing, setChanging] = useState(false);
  const byKey = new Map(ranking.map((r) => [r.key, r]));

  const best = ranking.length >= 2 ? ranking[0] : null;
  const bestStore = best ? store(best.key) : undefined;
  const bestIsChosen = bestStore ? selected[bestStore.chain] === bestStore.store_id : false;
  const bestOnline = ranking.find((r) => store(r.key)?.is_online);

  const chosen = CHAINS.filter((c) => selected[c]).map((chain) => {
    const key = storeKey(chain, selected[chain]!);
    return { chain, key, branch: store(key), rank: byKey.get(key) };
  });
  const chosenMin = Math.min(...chosen.filter((c) => c.rank).map((c) => c.rank!.completed));
  const chosenPriced = chosen.filter((c) => c.rank).length;

  return (
    <section className="rounded-2xl bg-sage/10 p-3 space-y-3 text-sm">
      {best && bestStore && (
        <div className="space-y-2">
          <div className="text-xs text-muted">Cheapest for this list</div>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="font-semibold text-sage">{CHAIN_LABELS[bestStore.chain]}</div>
              <bdi className="block truncate">{bestStore.name}</bdi>
            </div>
            <div className="shrink-0 text-end">
              <div className="text-xl font-bold leading-tight">{formatShekel(best.completed)}</div>
              {best.missing > 0 && <div className="text-[11px] text-muted"><bdi>{elsewhere(best.missing)}</bdi></div>}
            </div>
          </div>
          {!bestIsChosen && (
            <button
              type="button"
              onClick={() => select(bestStore.chain, bestStore.store_id)}
              className="w-full py-2 rounded-xl border-2 border-sage/40 text-sage text-sm font-medium hover:bg-sage/10 transition-all active:scale-[0.98]"
            >
              Use this branch
            </button>
          )}
          {bestOnline && bestOnline.key === best.key && (
            <div className="text-xs text-muted">Ordering online is the cheapest option.</div>
          )}
          {bestOnline && bestOnline.key !== best.key && (
            <div className="text-xs text-muted">
              <bdi>
                Cheapest online: {CHAIN_LABELS[store(bestOnline.key)!.chain]} {formatShekel(bestOnline.completed)}
                {bestOnline.completed - best.completed < 0.005
                  ? ", the same price"
                  : `, ${formatShekel(bestOnline.completed - best.completed)} more`}
              </bdi>
            </div>
          )}
        </div>
      )}

      <div className={best ? "pt-3 border-t border-sage/20" : ""}>
        <div className="flex items-center justify-between gap-2 mb-1">
          <span className="text-xs text-muted">Your branches</span>
          <button
            type="button"
            onClick={() => setChanging(!changing)}
            className="px-2 py-1 -my-1 text-xs font-medium text-sage hover:underline"
          >
            {changing ? "Done" : "Change"}
          </button>
        </div>

        {changing ? (
          <div className="space-y-2">
            {chosen.map(({ chain }) => (
              <label key={chain} className="block">
                <span className="block text-xs text-muted mb-0.5">{CHAIN_LABELS[chain]}</span>
                <select
                  value={selected[chain]}
                  onChange={(e) => select(chain, e.target.value)}
                  dir="rtl"
                  className="w-full px-3 py-2 rounded-xl border-2 border-card-border bg-card text-base sm:text-sm focus:border-sage focus:outline-none"
                >
                  {stores
                    .filter((s) => s.chain === chain)
                    .map((s) => (
                      <option key={s.store_id} value={s.store_id}>
                        {s.name}
                        {s.prices_as_of ? "" : " — no prices yet"}
                      </option>
                    ))}
                </select>
              </label>
            ))}
            {ranking.length >= 2 && <AllBranches ranking={ranking} />}
          </div>
        ) : (
          <ul className="space-y-1">
            {chosen.map(({ chain, branch, rank }) => {
              const cheapest = chosenPriced >= 2 && rank?.completed === chosenMin;
              return (
                <li key={chain} className="flex items-center justify-between gap-3 py-0.5">
                  <span className="min-w-0 truncate">
                    <span className={cheapest ? "font-semibold text-sage" : "font-medium"}>{CHAIN_LABELS[chain]}</span>
                    {branch && (
                      <span className="text-muted">
                        {" · "}
                        <bdi>{branch.name}</bdi>
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 text-end leading-tight">
                    {rank ? (
                      <>
                        <span className={cheapest ? "font-semibold text-sage" : "font-medium"}>{formatShekel(rank.completed)}</span>
                        {rank.missing > 0 && <span className="block text-[11px] text-muted"><bdi>{elsewhere(rank.missing)}</bdi></span>}
                      </>
                    ) : (
                      <span className="text-xs text-muted">{branch?.prices_as_of ? "none of these items" : "no prices yet"}</span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="pt-3 border-t border-sage/20 flex items-center justify-between gap-3">
        <span className="text-xs text-muted">
          Prices for {coverage.priced} of {coverage.total} item{coverage.total !== 1 ? "s" : ""}
          {asOf && <span className="block">Updated {new Date(asOf).toLocaleDateString("he-IL")}</span>}
        </span>
        {coverage.unlinked > 0 && (
          <button
            type="button"
            onClick={onLink}
            className="shrink-0 px-3 py-2 rounded-xl bg-honey text-white text-xs font-medium hover:opacity-90 shadow-sm transition-all active:scale-95"
          >
            Link {coverage.unlinked} item{coverage.unlinked !== 1 ? "s" : ""}
          </button>
        )}
      </div>
    </section>
  );
}

function elsewhere(n: number): string {
  return `${n} item${n !== 1 ? "s" : ""} from another store`;
}

function AllBranches({ ranking }: { ranking: StoreRank[] }) {
  const { store } = usePriceStores();
  return (
    <div className="pt-1">
      <div className="text-xs text-muted mb-1">All branches, cheapest first</div>
      <ol className="text-xs space-y-1">
        {ranking.map((r, i) => {
          const s = store(r.key);
          return (
            <li key={r.key} className="flex items-center justify-between gap-3">
              <span className={`min-w-0 truncate ${i === 0 ? "font-semibold text-sage" : ""}`}>
                {s ? CHAIN_LABELS[s.chain] : r.key}
                {s && (
                  <>
                    {" · "}
                    <bdi>{s.name}</bdi>
                  </>
                )}
              </span>
              <span className="shrink-0 text-end">
                {formatShekel(r.completed)}
                {r.missing > 0 && (
                  <span className="text-muted">
                    {" · "}
                    <bdi>{r.missing} elsewhere</bdi>
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
