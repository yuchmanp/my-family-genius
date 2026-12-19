-- ══════════════════════════════════════════════════════
-- Adds Tiv Taam as a third chain. Its price files come from the
-- publishedprices.co.il portal (see price-relay/relay.mjs). No branches are
-- seeded: add yours to price_stores (see the README, "Store prices").
-- ══════════════════════════════════════════════════════

ALTER TABLE price_stores DROP CONSTRAINT IF EXISTS price_stores_chain_check;
ALTER TABLE price_stores ADD CONSTRAINT price_stores_chain_check
  CHECK (chain IN ('shufersal', 'hazihinam', 'tivtaam'));

ALTER TABLE chain_products DROP CONSTRAINT IF EXISTS chain_products_chain_check;
ALTER TABLE chain_products ADD CONSTRAINT chain_products_chain_check
  CHECK (chain IN ('shufersal', 'hazihinam', 'tivtaam'));
