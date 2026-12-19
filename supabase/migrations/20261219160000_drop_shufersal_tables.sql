-- The Shufersal-only price tables were replaced by chain_products /
-- chain_prices / chain_promotions / price_sync_runs (20261219120000), which
-- the app and the home price relay use. Nothing reads these any more.
DROP FUNCTION IF EXISTS public.search_shufersal_products(text, integer);
DROP TABLE IF EXISTS public.shufersal_promotions;
DROP TABLE IF EXISTS public.shufersal_products;
DROP TABLE IF EXISTS public.shufersal_sync_runs;
