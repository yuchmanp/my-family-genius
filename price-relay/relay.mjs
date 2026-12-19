#!/usr/bin/env node
// Nightly price relay, run by cron on a machine at home (an Israeli home connection, e.g. a Raspberry Pi).
//
// For every branch in the app's price_stores table it finds the newest
// PriceFull / PromoFull file on the chain's public price-transparency site,
// downloads it, and uploads it to the app (POST /api/cron/price-upload), which
// checks the file belongs to that chain and branch and imports it. Some chains'
// sites refuse cloud servers, so this runs here and not on Vercel.
//
// Env (from ./.env next to this file): GENIUS_URL, CRON_SECRET
// Usage: node relay.mjs [chain ...]      (default: all chains)
// No dependencies; needs Node 18+.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
loadEnv(join(here, ".env"));
const APP = (process.env.GENIUS_URL || "").replace(/\/$/, "");
if (!APP) die("GENIUS_URL is not set");
const SECRET = process.env.CRON_SECRET;
if (!SECRET) die("CRON_SECRET is not set");

const ALL = ["shufersal", "hazihinam", "tivtaam"];
const chains = process.argv.slice(2).length ? process.argv.slice(2) : ALL;

// main() runs at the bottom, once SOURCES and the helpers are defined.

// ── Sources ────────────────────────────────────────

const SOURCES = {
  // Per-store listing pages linking to short-lived signed Azure blob URLs
  shufersal: () => ({
    async find(store) {
      const list = async (cat) => {
        const html = await text(`https://prices.shufersal.co.il/FileObject/UpdateCategory?catID=${cat}&storeId=${store}`);
        return newest(
          [...html.matchAll(/href="(https:\/\/pricesprodpublic\.blob\.core\.windows\.net\/[^"]+)"/g)].map((m) =>
            m[1].replace(/&amp;/g, "&")
          )
        );
      };
      const [price, promo] = await Promise.all([list(2), list(4)]);
      return price ? { price, promo } : { error: "no PriceFull file listed" };
    },
    download: (url) => file(url),
  }),

  // One listing page per day and file type, every store mixed in
  hazihinam: () => {
    const pages = new Map();
    const page = (type, date) => {
      const key = `${type}:${date}`;
      if (!pages.has(key)) pages.set(key, text(`https://shop.hazi-hinam.co.il/Prices?p=1&t=${type}&d=${date}`));
      return pages.get(key);
    };
    return {
      async find(store) {
        const look = async (type, prefix) => {
          for (const daysAgo of [0, 1]) {
            const html = await page(type, israelDate(daysAgo));
            const urls = [...html.matchAll(/href="(https:\/\/hazihinamprod01\.blob\.core\.windows\.net\/[^"]+\.gz)"/g)]
              .map((m) => m[1])
              .filter((u) => matchesStore(baseName(u), prefix, store));
            if (urls.length) return newest(urls);
          }
          return null;
        };
        const [price, promo] = await Promise.all([look(1, "PriceFull"), look(2, "PromoFull")]);
        return price ? { price, promo } : { error: "no PriceFull file listed today or yesterday" };
      },
      download: (url) => file(url),
    };
  },

  // publishedprices.co.il portal, public user "TivTaam" with an empty password
  tivtaam: () => {
    const BASE = "https://url.publishedprices.co.il";
    const cookies = new Map();
    let token = null;
    const req = async (path, init = {}) => {
      const res = await fetch(BASE + path, {
        redirect: "manual",
        ...init,
        headers: { ...(init.headers || {}), cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join("; ") },
      });
      for (const c of res.headers.getSetCookie()) {
        const [pair] = c.split(";");
        const i = pair.indexOf("=");
        if (i > 0) cookies.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
      }
      return res;
    };
    const csrf = (html) => {
      const m = html.match(/name="csrftoken"\s+(?:content|value)="([^"]+)"/);
      if (!m) throw new Error("portal: no csrf token");
      return m[1];
    };
    let names = null;
    const listing = async () => {
      if (names) return names;
      const login = await req("/login/user", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          r: "",
          username: "TivTaam",
          password: "",
          Submit: "Sign in",
          csrftoken: csrf(await (await req("/login")).text()),
        }),
      });
      if (login.status >= 400) throw new Error(`portal login failed: ${login.status}`);
      token = csrf(await (await req("/file")).text());
      const res = await req("/file/json/dir", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ sEcho: "1", iDisplayStart: "0", iDisplayLength: "100000", sSearch: "", cd: "/", csrftoken: token }),
      });
      if (!res.ok) throw new Error(`portal listing failed: ${res.status}`);
      names = ((await res.json()).aaData || []).map((r) => r.fname || "");
      return names;
    };
    return {
      async find(store) {
        const all = await listing();
        const pick = (prefix) => {
          const mine = all.filter((n) => matchesStore(n, prefix, store));
          // "*.locked" files aren't readable (on 2026-12-19 every full file was
          // renamed so, with a non-gzip "RNSMWARE" header).
          const usable = mine.filter((n) => /\.(gz|xml)$/i.test(n));
          return { usable: newest(usable), lockedOnly: mine.length > 0 && usable.length === 0 };
        };
        const price = pick("PriceFull");
        const promo = pick("PromoFull");
        if (!price.usable) {
          return { error: price.lockedOnly ? "PriceFull only listed as *.locked on the portal" : "no PriceFull file listed" };
        }
        return { price: `${BASE}/file/d/${encodeURIComponent(price.usable)}`, promo: promo.usable && `${BASE}/file/d/${encodeURIComponent(promo.usable)}` };
      },
      download: async (url) => {
        const res = await req(url.slice(BASE.length));
        if (!res.ok) throw new Error(`download failed: ${res.status}`);
        return { name: baseName(url), bytes: Buffer.from(await res.arrayBuffer()) };
      },
    };
  },
};

// ── Helpers ────────────────────────────────────────

async function app(method, query, body) {
  const res = await fetch(`${APP}/api/cron/price-upload${query}`, {
    method,
    headers: { authorization: `Bearer ${SECRET}` },
    body,
  });
  const json = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
  if (res.status === 401) throw new Error("app refused the CRON_SECRET");
  if (!res.ok && !json.result) throw new Error(json.error || `HTTP ${res.status}`);
  return json;
}

async function upload(chain, store, { price, promo, error }) {
  const form = new FormData();
  if (error) form.set("error", String(error).slice(0, 500));
  if (price) form.set("price", new Blob([price.bytes]), price.name);
  if (promo) form.set("promo", new Blob([promo.bytes]), promo.name);
  return app("POST", `?chain=${chain}&store=${store}`, form);
}

async function text(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${new URL(url).host} listing: HTTP ${res.status}`);
  return res.text();
}

async function file(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download failed: HTTP ${res.status}`);
  return { name: baseName(url), bytes: Buffer.from(await res.arrayBuffer()) };
}

function baseName(url) {
  return decodeURIComponent(url.split("?")[0].split("/").pop() || url);
}

/** "PriceFull7290700100008-000-202-20261219-004517.gz" belongs to store 202 */
function matchesStore(name, prefix, store) {
  return new RegExp(`^${prefix}\\d+-\\d+-0*${Number(store)}-`).test(name);
}

/** Newest by the -YYYYMMDD-HHMM(SS) stamp in the file name */
function newest(urls) {
  const stamp = (u) => {
    const m = baseName(u).match(/-(\d{8})-?(\d{4,6})\.(?:gz|xml)/i);
    return m ? m[1] + m[2].padEnd(6, "0") : "";
  };
  return urls.sort((a, b) => stamp(b).localeCompare(stamp(a)))[0] || null;
}

function israelDate(daysAgo) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date(Date.now() - daysAgo * 86400000));
}

function log(chain, store, msg) {
  console.log(`${new Date().toISOString()} ${chain} ${store}: ${msg}`);
}

function die(msg) {
  console.error(`relay: ${msg}`);
  process.exit(2);
}

function loadEnv(path) {
  let raw;
  try {
    raw = readFileSync(path, "utf8");
  } catch {
    return;
  }
  for (const line of raw.split("\n")) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

async function main() {
  let failures = 0;
  for (const chain of chains) {
    if (!ALL.includes(chain)) die(`unknown chain ${chain}`);
    let stores;
    try {
      stores = (await app("GET", `?chain=${chain}`)).stores;
    } catch (err) {
      log(chain, "-", `can't get store list: ${err.message}`);
      failures++;
      continue;
    }
    const source = SOURCES[chain]();
    for (const store of stores) {
      try {
        const files = await source.find(store);
        if (files.error) {
          await upload(chain, store, { error: files.error });
          log(chain, store, `not available: ${files.error}`);
          failures++;
          continue;
        }
        const [price, promo] = await Promise.all([
          source.download(files.price),
          files.promo ? source.download(files.promo) : null,
        ]);
        const res = await upload(chain, store, { price, promo });
        const r = res.result ?? res;
        if (r.error) {
          failures++;
          log(chain, store, `import failed: ${r.error}`);
        } else {
          log(chain, store, `${r.products} products, ${r.promotions} deals (${r.files.join(", ")})`);
        }
      } catch (err) {
        failures++;
        log(chain, store, `failed: ${err.message}`);
        await upload(chain, store, { error: err.message }).catch(() => {});
      }
    }
  }
  process.exit(failures ? 1 : 0);
}

await main();
