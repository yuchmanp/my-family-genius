-- Prices are now fetched by the home price relay and uploaded to
-- /api/cron/price-upload; the Vercel /api/cron/sync-prices route is gone,
-- so the on-demand trigger that called it goes too.
DROP FUNCTION IF EXISTS private.request_price_sync(text);
DROP FUNCTION IF EXISTS public.claim_price_sync_request(text);
DROP TABLE IF EXISTS private.price_sync_requests;
