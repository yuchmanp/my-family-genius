import type { LinkedProductPrice, StorePrices } from "@/lib/database.types";

/** Reads a leading number from free-text quantity ("2", "1.5 kg", "3 יח'"). Defaults to 1. */
export function parseQuantity(quantity: string | null | undefined): number {
  const m = (quantity ?? "").replace(",", ".").match(/\d+(?:\.\d+)?/);
  const n = m ? Number(m[0]) : NaN;
  return Number.isFinite(n) && n > 0 ? n : 1;
}

/** Regular cost and cost with the best deal applied, for one line. */
export function lineCost(price: LinkedProductPrice, quantity: number): { regular: number; withDeal: number } {
  const regular = price.price * quantity;
  if (price.promo_unit_price === null) return { regular, withDeal: regular };

  const minQty = price.promo_min_qty && price.promo_min_qty > 0 ? price.promo_min_qty : 1;
  if (quantity < minQty) return { regular, withDeal: regular };

  // Weighted items (min qty like 0.01 kg) get the deal on everything;
  // "N for X" deals apply to whole multiples of N, the rest at regular price.
  const dealQty = minQty < 1 ? quantity : Math.floor(quantity / minQty) * minQty;
  const withDeal = dealQty * price.promo_unit_price + (quantity - dealQty) * price.price;
  return { regular, withDeal: Math.min(regular, withDeal) };
}

export function formatShekel(n: number): string {
  return `₪${n.toFixed(2)}`;
}

export interface LinePrice {
  key: string;
  /** What the line costs there, with any deal that applies at this quantity */
  cost: number;
  /** Unit price paid (the deal's when it applies) */
  unit: number;
  /** A deal lowers this line's cost */
  deal: boolean;
}

/** Each given branch's price for one line, cheapest first. */
export function linePrices(prices: StorePrices | undefined, quantity: number, keys: string[]): LinePrice[] {
  if (!prices) return [];
  return keys
    .filter((k) => prices[k])
    .map((k) => {
      const p = prices[k];
      const c = lineCost(p, quantity);
      const deal = p.promo_unit_price !== null && c.withDeal < c.regular - 0.005;
      return { key: k, cost: c.withDeal, unit: deal ? p.promo_unit_price! : p.price, deal };
    })
    .sort((a, b) => a.cost - b.cost);
}

export interface StoreRank {
  key: string;
  /** Items it has a price for */
  priced: number;
  /** Items priced somewhere else but not here */
  missing: number;
  /** Cost with deals of what it prices */
  total: number;
  /** total + each missing item at its cheapest price elsewhere (used for ranking) */
  completed: number;
}

/**
 * Ranks branches for a list by what the whole list would cost: its own
 * prices, plus each item it doesn't sell at the cheapest price elsewhere.
 * Otherwise a branch would look cheap just because it lacks something
 * expensive. Fewer missing items wins a tie (one stop instead of two).
 */
export function rankStores(lines: { prices: StorePrices | undefined; quantity: number }[], keys: string[]): StoreRank[] {
  const pricedLines = lines
    .map((l) => {
      const costs = keys.filter((k) => l.prices?.[k]).map((k) => lineCost(l.prices![k], l.quantity).withDeal);
      return { ...l, cheapest: costs.length ? Math.min(...costs) : null };
    })
    .filter((l) => l.cheapest !== null);
  return keys
    .map((key) => {
      let priced = 0;
      let total = 0;
      let fill = 0;
      for (const { prices, quantity, cheapest } of pricedLines) {
        const p = prices?.[key];
        if (!p) {
          fill += cheapest!;
          continue;
        }
        priced++;
        total += lineCost(p, quantity).withDeal;
      }
      return { key, priced, missing: pricedLines.length - priced, total, completed: total + fill };
    })
    .filter((r) => r.priced > 0)
    .sort((a, b) => a.completed - b.completed || a.missing - b.missing);
}
