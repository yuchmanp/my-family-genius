-- ══════════════════════════════════════════════════════
-- Prices from several chains and branches (Shufersal and Hatsi Hinam, seeded
-- with the online shops only; add your local branches to price_stores), so a shopping list
-- can be compared across them. Same public Food Law price files as before.
-- Synced by /api/cron/sync-prices with the service role; the app only reads.
--
-- Layout: one product catalog per chain (names, for search), prices and
-- deals per branch. The shufersal_* tables are copied and left in place so
-- the currently deployed code keeps working; a follow-up migration drops them.
-- ══════════════════════════════════════════════════════

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 1. Branches we sync. Edit this table to track a different branch.
CREATE TABLE IF NOT EXISTS price_stores (
  chain text NOT NULL CHECK (chain IN ('shufersal', 'hazihinam')),
  store_id text NOT NULL CHECK (store_id ~ '^\d{1,6}$'),
  name text NOT NULL,
  is_online boolean NOT NULL DEFAULT false,
  sort_order smallint NOT NULL DEFAULT 0,
  PRIMARY KEY (chain, store_id)
);

INSERT INTO price_stores (chain, store_id, name, is_online, sort_order) VALUES
  ('shufersal', '413', 'Online', true, 0),
  ('hazihinam', '103', 'Online', true, 0)
ON CONFLICT DO NOTHING;

-- 2. Catalog: one row per product per chain (union of the branches' files)
CREATE TABLE IF NOT EXISTS chain_products (
  chain text NOT NULL CHECK (chain IN ('shufersal', 'hazihinam')),
  item_code text NOT NULL,
  -- False for a chain's internal code (not comparable across chains)
  is_barcode boolean NOT NULL DEFAULT true,
  name text NOT NULL,
  manufacturer text,
  quantity numeric,
  unit_qty text,
  unit_of_measure text,
  is_weighted boolean NOT NULL DEFAULT false,
  synced_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (chain, item_code)
);

CREATE INDEX IF NOT EXISTS chain_products_item_code ON chain_products (item_code);
CREATE INDEX IF NOT EXISTS chain_products_name_trgm ON chain_products USING gin (name gin_trgm_ops);

-- 3. Prices per branch
CREATE TABLE IF NOT EXISTS chain_prices (
  chain text NOT NULL,
  store_id text NOT NULL,
  item_code text NOT NULL,
  price numeric(10, 2) NOT NULL,
  unit_price numeric(10, 2),
  price_updated_at timestamptz,
  synced_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (chain, store_id, item_code),
  FOREIGN KEY (chain, store_id) REFERENCES price_stores (chain, store_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS chain_prices_item ON chain_prices (chain, item_code);

-- 4. Public deals per branch (no coupons, no club-only)
CREATE TABLE IF NOT EXISTS chain_promotions (
  chain text NOT NULL,
  store_id text NOT NULL,
  promotion_id bigint NOT NULL,
  item_code text NOT NULL,
  description text NOT NULL,
  reward_type smallint,
  min_qty numeric,
  discounted_price numeric(10, 2),
  promo_unit_price numeric(10, 2),
  starts_at timestamptz,
  ends_at timestamptz,
  synced_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (chain, store_id, promotion_id, item_code),
  FOREIGN KEY (chain, store_id) REFERENCES price_stores (chain, store_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS chain_promotions_item ON chain_promotions (chain, item_code);

-- 5. Sync log — lets the UI show "prices as of …" per branch
CREATE TABLE IF NOT EXISTS price_sync_runs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  chain text NOT NULL,
  store_id text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  products_count integer,
  promotions_count integer,
  source_files text[],
  error text
);

CREATE INDEX IF NOT EXISTS price_sync_runs_store ON price_sync_runs (chain, store_id, finished_at DESC);

-- ── Carry over the Shufersal online data already synced ──
INSERT INTO chain_products (chain, item_code, is_barcode, name, manufacturer, quantity, unit_qty,
  unit_of_measure, is_weighted, synced_at)
SELECT 'shufersal', item_code, length(item_code) >= 8, name, manufacturer, quantity, unit_qty,
  unit_of_measure, is_weighted, synced_at
FROM shufersal_products
ON CONFLICT DO NOTHING;

INSERT INTO chain_prices (chain, store_id, item_code, price, unit_price, price_updated_at, synced_at)
SELECT 'shufersal', '413', item_code, price, unit_price, price_updated_at, synced_at
FROM shufersal_products
ON CONFLICT DO NOTHING;

INSERT INTO chain_promotions (chain, store_id, promotion_id, item_code, description, reward_type,
  min_qty, discounted_price, promo_unit_price, starts_at, ends_at, synced_at)
SELECT 'shufersal', '413', promotion_id, item_code, description, reward_type, min_qty,
  discounted_price, promo_unit_price, starts_at, ends_at, synced_at
FROM shufersal_promotions
ON CONFLICT DO NOTHING;

INSERT INTO price_sync_runs (chain, store_id, started_at, finished_at, products_count,
  promotions_count, source_files, error)
SELECT 'shufersal', store_id, started_at, finished_at, products_count, promotions_count, source_files, error
FROM shufersal_sync_runs;

-- ── RLS: family members can read; only the service role writes ──
ALTER TABLE price_stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE chain_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE chain_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE chain_promotions ENABLE ROW LEVEL SECURITY;
ALTER TABLE price_sync_runs ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['price_stores', 'chain_products', 'chain_prices', 'chain_promotions', 'price_sync_runs'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Family read" ON %I', t);
    EXECUTE format(
      'CREATE POLICY "Family read" ON %I FOR SELECT USING (auth.role() = ''authenticated'' AND public.is_allowed_user())',
      t
    );
  END LOOP;
END $$;

-- ── Product search across chains ──
-- One row per product: a barcode once (with every branch's price), a chain's
-- internal code once per chain. link_code is what shopping_items.product_code
-- stores: the bare barcode, or "chain:code" for an internal code.
CREATE OR REPLACE FUNCTION public.search_products(q text, max_results integer DEFAULT 8)
RETURNS TABLE (
  link_code text,
  name text,
  manufacturer text,
  is_weighted boolean,
  prices jsonb
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  WITH term AS (SELECT trim(q) AS t),
  hits AS (
    SELECT DISTINCT ON (k.link_code)
      k.link_code, p.item_code, p.chain, p.is_barcode, p.name, p.manufacturer, p.is_weighted,
      (p.item_code = term.t) AS exact,
      (p.name ILIKE term.t || '%') AS prefix,
      (p.name ILIKE '%' || term.t || '%') AS sub,
      similarity(p.name, term.t) AS sim
    FROM chain_products p
    CROSS JOIN term
    CROSS JOIN LATERAL (
      SELECT CASE WHEN p.is_barcode THEN p.item_code ELSE p.chain || ':' || p.item_code END AS link_code
    ) k
    WHERE length(term.t) >= 2
      AND (p.name ILIKE '%' || term.t || '%' OR p.name % term.t OR p.item_code = term.t)
    -- Prefer the best-matching chain's name for the product
    ORDER BY k.link_code, (p.name ILIKE '%' || term.t || '%') DESC, similarity(p.name, term.t) DESC
  ),
  top AS (
    SELECT * FROM hits
    ORDER BY exact DESC, prefix DESC, sub DESC, sim DESC, length(name) ASC
    LIMIT least(greatest(max_results, 1), 25)
  )
  SELECT t.link_code, t.name, t.manufacturer, t.is_weighted,
    (
      SELECT jsonb_agg(jsonb_build_object(
        'chain', c.chain,
        'store_id', c.store_id,
        'price', c.price,
        'promo_description', pr.description,
        'promo_unit_price', pr.promo_unit_price,
        'promo_min_qty', pr.min_qty
      ))
      FROM chain_prices c
      JOIN chain_products cp ON cp.chain = c.chain AND cp.item_code = c.item_code
      LEFT JOIN LATERAL (
        SELECT sp.description, sp.promo_unit_price, sp.min_qty
        FROM chain_promotions sp
        WHERE sp.chain = c.chain AND sp.store_id = c.store_id AND sp.item_code = c.item_code
          AND (sp.starts_at IS NULL OR sp.starts_at <= now())
          AND (sp.ends_at IS NULL OR sp.ends_at > now())
        ORDER BY sp.promo_unit_price ASC NULLS LAST
        LIMIT 1
      ) pr ON true
      WHERE c.item_code = t.item_code
        AND (CASE WHEN t.is_barcode THEN cp.is_barcode ELSE c.chain = t.chain END)
    ) AS prices
  FROM top t
  ORDER BY t.exact DESC, t.prefix DESC, t.sub DESC, t.sim DESC, length(t.name) ASC;
$$;

GRANT EXECUTE ON FUNCTION public.search_products(text, integer) TO authenticated;
