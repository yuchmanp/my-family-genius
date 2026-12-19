import type { SupabaseClient } from "@supabase/supabase-js";
import { CHAIN_CODES, type ChainId } from "@/lib/chains";
import { parsePriceFull, parsePromoFull, sanitizePromotions } from "@/lib/price-files";

const BATCH = 1000;

async function upsertInBatches(supabase: SupabaseClient, table: string, rows: Record<string, unknown>[], onConflict: string) {
  for (let i = 0; i < rows.length; i += BATCH) {
    const { error } = await supabase.from(table).upsert(rows.slice(i, i + BATCH), { onConflict });
    if (error) throw new Error(`${table} upsert failed: ${error.message}`);
  }
}

export type StoreSyncResult =
  | { storeId: string; products: number; promotions: number; files: string[] }
  | { storeId: string; error: string };

/** Branches listed in price_stores for a chain. */
export async function chainStores(supabase: SupabaseClient, chain: ChainId): Promise<string[]> {
  const { data, error } = await supabase.from("price_stores").select("store_id").eq("chain", chain).order("sort_order");
  if (error) throw new Error(`price_stores: ${error.message}`);
  return (data ?? []).map((r) => r.store_id as string);
}

/**
 * Imports one branch's files, uploaded by the home price relay
 * (price-relay/relay.mjs), which fetches every chain from an Israeli home
 * connection since some chains' sites refuse cloud servers. Catalog rows no
 * branch has listed for a week are pruned, since uploads arrive one branch
 * at a time.
 */
export async function importUploadedStore(
  supabase: SupabaseClient,
  chain: ChainId,
  storeId: string,
  upload: { priceXml: string; promoXml: string | null; sourceFiles: string[] }
): Promise<StoreSyncResult> {
  const run = await startRun(supabase, chain, storeId);
  try {
    const result = await importStore(supabase, run, chain, storeId, {
      ...upload,
      catalogStamp: new Date().toISOString(),
      catalogDone: new Set(),
    });
    const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
    const { error } = await supabase.from("chain_products").delete().eq("chain", chain).lt("synced_at", weekAgo);
    if (error) console.error(`chain_products prune failed: ${error.message}`);
    return result;
  } catch (err) {
    return failRun(supabase, run, storeId, err);
  }
}

/** Logs a branch the relay couldn't fetch (e.g. Tiv Taam's locked files). */
export async function recordFailedStore(supabase: SupabaseClient, chain: ChainId, storeId: string, message: string) {
  const run = await startRun(supabase, chain, storeId);
  return failRun(supabase, run, storeId, new Error(message.slice(0, 500)));
}

// ── internals ──────────────────────────────────────

type Run = { id: number } | null;

async function startRun(supabase: SupabaseClient, chain: ChainId, storeId: string): Promise<Run> {
  const { data } = await supabase
    .from("price_sync_runs")
    .insert({ chain, store_id: storeId, started_at: new Date().toISOString() })
    .select("id")
    .single();
  return data as Run;
}

async function finishRun(supabase: SupabaseClient, run: Run, fields: Record<string, unknown>) {
  if (!run) return;
  await supabase
    .from("price_sync_runs")
    .update({ finished_at: new Date().toISOString(), ...fields })
    .eq("id", run.id);
}

async function failRun(supabase: SupabaseClient, run: Run, storeId: string, err: unknown): Promise<StoreSyncResult> {
  const message = err instanceof Error ? err.message : String(err);
  await finishRun(supabase, run, { error: message });
  return { storeId, error: message };
}

/** The file must be this chain's and this branch's (checked against its header). */
function assertFileIsFor(xml: string, chain: ChainId, storeId: string, kind: string) {
  const head = xml.slice(0, 2000);
  const chainId = head.match(/<ChainI[Dd]>\s*(\d+)\s*</)?.[1];
  const store = head.match(/<StoreI[Dd]>\s*(\d+)\s*</)?.[1];
  if (chainId !== CHAIN_CODES[chain]) throw new Error(`${kind} file is for chain ${chainId ?? "?"}, not ${chain}`);
  if (store === undefined || Number(store) !== Number(storeId)) {
    throw new Error(`${kind} file is for store ${store ?? "?"}, not ${storeId}`);
  }
}

async function importStore(
  supabase: SupabaseClient,
  run: Run,
  chain: ChainId,
  storeId: string,
  input: {
    priceXml: string;
    promoXml: string | null;
    sourceFiles: string[];
    catalogStamp: string;
    catalogDone: Set<string>;
  }
): Promise<StoreSyncResult> {
  const syncedAt = new Date().toISOString();
  assertFileIsFor(input.priceXml, chain, storeId, "Price");
  if (input.promoXml) assertFileIsFor(input.promoXml, chain, storeId, "Promo");

  const products = parsePriceFull(input.priceXml);
  // Guard against a truncated or empty file wiping the branch's prices.
  if (products.length < 100) throw new Error(`Only ${products.length} products parsed; aborting`);
  const promotions = input.promoXml ? sanitizePromotions(parsePromoFull(input.promoXml), products) : [];

  // Catalog: each product once per chain per run (branches mostly overlap)
  const newToCatalog = products.filter((p) => !input.catalogDone.has(p.item_code));
  await upsertInBatches(
    supabase,
    "chain_products",
    newToCatalog.map((p) => ({
      chain,
      item_code: p.item_code,
      is_barcode: p.is_barcode,
      name: p.name,
      manufacturer: p.manufacturer,
      quantity: p.quantity,
      unit_qty: p.unit_qty,
      unit_of_measure: p.unit_of_measure,
      is_weighted: p.is_weighted,
      synced_at: input.catalogStamp,
    })),
    "chain,item_code"
  );
  for (const p of newToCatalog) input.catalogDone.add(p.item_code);

  await upsertInBatches(
    supabase,
    "chain_prices",
    products.map((p) => ({
      chain,
      store_id: storeId,
      item_code: p.item_code,
      price: p.price,
      unit_price: p.unit_price,
      price_updated_at: p.price_updated_at,
      synced_at: syncedAt,
    })),
    "chain,store_id,item_code"
  );
  await upsertInBatches(
    supabase,
    "chain_promotions",
    promotions.map((p) => ({ ...p, chain, store_id: storeId, synced_at: syncedAt })),
    "chain,store_id,promotion_id,item_code"
  );

  // Remove this branch's rows that weren't in this run's files.
  const { error: delPricesError } = await supabase
    .from("chain_prices")
    .delete()
    .eq("chain", chain)
    .eq("store_id", storeId)
    .lt("synced_at", syncedAt);
  if (delPricesError) throw new Error(`Cleanup failed: ${delPricesError.message}`);

  if (input.promoXml) {
    const { error: delPromosError } = await supabase
      .from("chain_promotions")
      .delete()
      .eq("chain", chain)
      .eq("store_id", storeId)
      .lt("synced_at", syncedAt);
    if (delPromosError) throw new Error(`Cleanup failed: ${delPromosError.message}`);
  }

  await finishRun(supabase, run, {
    products_count: products.length,
    promotions_count: promotions.length,
    source_files: input.sourceFiles,
  });
  return { storeId, products: products.length, promotions: promotions.length, files: input.sourceFiles };
}
