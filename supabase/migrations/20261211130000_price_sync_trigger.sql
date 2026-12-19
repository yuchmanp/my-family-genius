-- ══════════════════════════════════════════════════════
-- On-demand Shufersal price sync, started from the database.
--
-- `select private.request_price_sync();` (run as postgres, e.g. from the
-- SQL editor or an admin tool) creates a one-time token, stores only its
-- SHA-256 hash, and calls /api/cron/sync-prices through pg_net with the
-- token in the `x-price-sync-token` header. The endpoint accepts the call
-- only if public.claim_price_sync_request() finds a matching, unused token
-- from the last 2 minutes, and marks it used. No long-lived secret is
-- shared, printed or stored in plain text; CRON_SECRET auth is unchanged.
-- ══════════════════════════════════════════════════════

CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

-- Not exposed through the Data API.
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS private.price_sync_requests (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  token_hash text NOT NULL UNIQUE,
  requested_at timestamptz NOT NULL DEFAULT now(),
  used_at timestamptz,
  net_request_id bigint
);
ALTER TABLE private.price_sync_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.price_sync_requests FROM PUBLIC, anon, authenticated;

-- Starts a sync. Returns the request id (never the token).
CREATE OR REPLACE FUNCTION private.request_price_sync(
  p_url text DEFAULT 'https://your-app.vercel.app/api/cron/sync-prices'
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_token text := encode(extensions.gen_random_bytes(32), 'hex');
  v_id bigint;
  v_net_id bigint;
BEGIN
  INSERT INTO private.price_sync_requests (token_hash)
  VALUES (encode(extensions.digest(v_token, 'sha256'), 'hex'))
  RETURNING id INTO v_id;

  SELECT net.http_get(
    url := p_url,
    headers := jsonb_build_object('x-price-sync-token', v_token),
    timeout_milliseconds := 60000
  ) INTO v_net_id;

  UPDATE private.price_sync_requests SET net_request_id = v_net_id WHERE id = v_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION private.request_price_sync(text) FROM PUBLIC, anon, authenticated;

-- Called by the endpoint (service role only). True once per valid token.
CREATE OR REPLACE FUNCTION public.claim_price_sync_request(p_token text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_found boolean;
BEGIN
  IF p_token IS NULL OR length(p_token) <> 64 THEN
    RETURN false;
  END IF;

  UPDATE private.price_sync_requests
  SET used_at = now()
  WHERE token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
    AND used_at IS NULL
    AND requested_at > now() - interval '2 minutes'
  RETURNING true INTO v_found;

  RETURN coalesce(v_found, false);
END;
$$;
REVOKE ALL ON FUNCTION public.claim_price_sync_request(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_price_sync_request(text) TO service_role;
