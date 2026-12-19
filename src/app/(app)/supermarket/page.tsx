import { getCurrentMember } from "@/lib/supabase-server";
import type { ShoppingList, ShoppingItem, ItemCategory, StorePrices } from "@/lib/database.types";
import { isChain, parseLinkCode, storeKey, type ChainId, type TrackedStore } from "@/lib/chains";
import PriceStoreProvider from "@/components/supermarket/PriceStoreProvider";
import ShoppingListCard from "@/components/supermarket/ShoppingListCard";
import { addShoppingList } from "@/app/actions";

type ServerSupabase = Awaited<ReturnType<typeof getCurrentMember>>["supabase"];

/** The branches we track, with when each last synced successfully. */
async function loadStores(supabase: ServerSupabase): Promise<TrackedStore[]> {
  const [{ data: stores }, { data: runs }] = await Promise.all([
    supabase.from("price_stores").select("chain, store_id, name, is_online, sort_order").order("sort_order"),
    supabase
      .from("price_sync_runs")
      .select("chain, store_id, finished_at")
      .is("error", null)
      .not("finished_at", "is", null)
      .order("finished_at", { ascending: false })
      .limit(200),
  ]);
  const asOf = new Map<string, string>();
  for (const r of runs ?? []) {
    const key = `${r.chain}:${r.store_id}`;
    if (!asOf.has(key)) asOf.set(key, r.finished_at as string);
  }
  return (stores ?? [])
    .filter((st) => isChain(st.chain))
    .map((st) => ({
      chain: st.chain as ChainId,
      store_id: st.store_id,
      name: st.name,
      is_online: st.is_online,
      prices_as_of: asOf.get(`${st.chain}:${st.store_id}`) ?? null,
    }));
}

/**
 * Every branch's price for the linked products on the lists (optional data;
 * no rows → no prices). Keyed by the item's product_code, then storeKey.
 */
async function loadLinkedPrices(supabase: ServerSupabase, linkCodes: string[]) {
  const prices: Record<string, StorePrices> = {};
  const parsed = linkCodes
    .map((code) => ({ code, link: parseLinkCode(code) }))
    .filter((x): x is { code: string; link: NonNullable<ReturnType<typeof parseLinkCode>> } => x.link !== null);
  if (parsed.length === 0) return prices;

  const itemCodes = Array.from(new Set(parsed.map((x) => x.link.itemCode)));
  const now = Date.now();
  const [{ data: catalog }, { data: rows }, { data: promos }] = await Promise.all([
    supabase.from("chain_products").select("chain, item_code, is_barcode, name, is_weighted").in("item_code", itemCodes),
    supabase.from("chain_prices").select("chain, store_id, item_code, price").in("item_code", itemCodes).limit(10000),
    supabase
      .from("chain_promotions")
      .select("chain, store_id, item_code, description, promo_unit_price, min_qty, starts_at, ends_at")
      .in("item_code", itemCodes)
      .limit(10000),
  ]);

  const products = new Map((catalog ?? []).map((c) => [`${c.chain}:${c.item_code}`, c]));

  // Best active deal per (branch, item): lowest derivable unit price, else any deal
  const deals = new Map<string, { description: string; unit: number | null; minQty: number | null }>();
  for (const pr of promos ?? []) {
    if (pr.starts_at && Date.parse(pr.starts_at) > now) continue;
    if (pr.ends_at && Date.parse(pr.ends_at) <= now) continue;
    const key = `${pr.chain}:${pr.store_id}:${pr.item_code}`;
    const unit = pr.promo_unit_price === null ? null : Number(pr.promo_unit_price);
    const cur = deals.get(key);
    if (!cur || (unit !== null && (cur.unit === null || unit < cur.unit))) {
      deals.set(key, { description: pr.description, unit, minQty: pr.min_qty === null ? null : Number(pr.min_qty) });
    }
  }

  for (const { code, link } of parsed) {
    const byStore: StorePrices = {};
    for (const r of rows ?? []) {
      if (r.item_code !== link.itemCode || !isChain(r.chain)) continue;
      const product = products.get(`${r.chain}:${r.item_code}`);
      if (!product) continue;
      // A bare barcode is compared across chains; "chain:code" only at that chain
      if (link.chain ? r.chain !== link.chain : !product.is_barcode) continue;
      const deal = deals.get(`${r.chain}:${r.store_id}:${r.item_code}`);
      byStore[storeKey(r.chain, r.store_id)] = {
        name: product.name,
        price: Number(r.price),
        is_weighted: product.is_weighted,
        promo_description: deal?.description ?? null,
        promo_unit_price: deal?.unit ?? null,
        promo_min_qty: deal?.minQty ?? null,
      };
    }
    prices[code] = byStore;
  }
  return prices;
}

export default async function SupermarketPage() {
  const { supabase } = await getCurrentMember();
  const [{ data: lists }, { data: items }, { data: knownItems }] = await Promise.all([
    supabase.from("shopping_lists").select("id, name, created_at").order("created_at", { ascending: false }),
    supabase.from("shopping_items").select("id, list_id, name, quantity, category, notes, product_code, checked, recipe").order("created_at", { ascending: true }),
    supabase.from("item_categories").select("name, category").order("name"),
  ]);

  const allLists = (lists as ShoppingList[]) ?? [];
  const itemsByList = new Map<number, ShoppingItem[]>();
  for (const item of (items as ShoppingItem[]) ?? []) {
    const list = itemsByList.get(item.list_id) ?? [];
    list.push(item);
    itemsByList.set(item.list_id, list);
  }

  const codes = Array.from(new Set(((items as ShoppingItem[]) ?? []).map((i) => i.product_code).filter((c): c is string => !!c)));
  const [prices, stores] = await Promise.all([loadLinkedPrices(supabase, codes), loadStores(supabase)]);

  return (
    <>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-6">
        <h1 className="text-2xl font-bold">Supermarket</h1>
        <form action={addShoppingList} className="flex gap-2">
          <input
            name="name"
            placeholder="New list name"
            required
            className="px-3 py-2 rounded-xl border-2 border-card-border bg-card text-sm focus:border-sage focus:outline-none transition-colors"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-sage text-white text-sm font-medium hover:opacity-90 shadow-sm transition-all active:scale-95"
          >
            + List
          </button>
        </form>
      </div>

      {allLists.length === 0 ? (
        <p className="text-muted">No shopping lists yet. Create one above.</p>
      ) : (
        <PriceStoreProvider stores={stores}>
        <div className="space-y-4">
          {allLists.map((list) => (
            <ShoppingListCard
              key={list.id}
              list={list}
              items={itemsByList.get(list.id) ?? []}
              knownItems={(knownItems as ItemCategory[]) ?? []}
              prices={prices}
            />
          ))}
        </div>
        </PriceStoreProvider>
      )}
    </>
  );
}
