import { NextResponse } from "next/server";
import { verifyCronSecret } from "@/lib/cron-auth";
import { getServiceClient } from "@/lib/notify-parents";
import { isChain, isStoreId } from "@/lib/chains";
import { decodePriceFile } from "@/lib/price-files";
import { chainStores, importUploadedStore, recordFailedStore } from "@/lib/price-sync";

/**
 * Price files relayed nightly by the home relay machine (price-relay/relay.mjs) for every
 * chain; some chains' sites refuse cloud servers. Auth: Bearer CRON_SECRET.
 *
 *   GET  ?chain=hazihinam                → { stores: ["103", ...] } (what to fetch)
 *   POST ?chain=hazihinam&store=103      multipart: price (file), promo (file, optional)
 *                                        or error (text) when the relay couldn't get them
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const MAX_FILE_BYTES = 4 * 1024 * 1024; // Vercel's request body limit is 4.5 MB

function params(request: Request) {
  const url = new URL(request.url);
  return { chain: url.searchParams.get("chain"), store: url.searchParams.get("store") };
}

export async function GET(request: Request) {
  const authError = verifyCronSecret(request);
  if (authError) return authError;

  const { chain } = params(request);
  if (!isChain(chain)) return NextResponse.json({ error: "Unknown chain" }, { status: 400 });
  return NextResponse.json({ stores: await chainStores(getServiceClient(), chain) });
}

async function fileText(form: FormData, field: string): Promise<{ xml: string; name: string } | null> {
  const f = form.get(field);
  if (!(f instanceof File) || f.size === 0) return null;
  if (f.size > MAX_FILE_BYTES) throw new Error(`${field} file too large`);
  const name = f.name.slice(0, 200);
  return { xml: decodePriceFile(Buffer.from(await f.arrayBuffer()), name), name };
}

export async function POST(request: Request) {
  const authError = verifyCronSecret(request);
  if (authError) return authError;

  const { chain, store } = params(request);
  if (!isChain(chain) || !isStoreId(store)) {
    return NextResponse.json({ error: "Unknown chain or store" }, { status: 400 });
  }

  const supabase = getServiceClient();
  if (!(await chainStores(supabase, chain)).includes(store)) {
    return NextResponse.json({ error: "Store isn't in price_stores" }, { status: 400 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart form data" }, { status: 400 });
  }

  const relayError = form.get("error");
  if (typeof relayError === "string" && relayError.trim()) {
    const result = await recordFailedStore(supabase, chain, store, `relay: ${relayError.trim()}`);
    return NextResponse.json({ result }, { status: 200 });
  }

  let price, promo;
  try {
    [price, promo] = await Promise.all([fileText(form, "price"), fileText(form, "promo")]);
  } catch (err) {
    const result = await recordFailedStore(supabase, chain, store, err instanceof Error ? err.message : String(err));
    return NextResponse.json({ result }, { status: 400 });
  }
  if (!price) return NextResponse.json({ error: "Missing price file" }, { status: 400 });

  const result = await importUploadedStore(supabase, chain, store, {
    priceXml: price.xml,
    promoXml: promo?.xml ?? null,
    sourceFiles: [price.name, promo?.name].filter((n): n is string => !!n),
  });
  return NextResponse.json({ result }, { status: "error" in result ? 500 : 200 });
}
