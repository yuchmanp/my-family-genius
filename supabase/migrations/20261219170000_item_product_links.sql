-- ══════════════════════════════════════════════════════
-- Remember which product an item name is linked to, so prices follow the
-- item name ("קוטג׳" → a specific cottage cheese) wherever an item is added
-- from: the app, recipes, the assistant's /api/agent or the MCP server. Done
-- with triggers so every insert path gets it without code changes.
-- ══════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS item_product_links (
  name text PRIMARY KEY,               -- lower(btrim(item name))
  product_code text NOT NULL,          -- same format as shopping_items.product_code
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE item_product_links ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Family access" ON item_product_links;
CREATE POLICY "Family access" ON item_product_links
  FOR ALL USING (public.is_allowed_user()) WITH CHECK (public.is_allowed_user());

CREATE OR REPLACE FUNCTION public.item_link_key(n text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$ SELECT lower(btrim(n)) $$;

-- Before insert: an unlinked item takes its name's remembered product.
CREATE OR REPLACE FUNCTION public.shopping_item_apply_link() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  IF NEW.product_code IS NULL THEN
    SELECT l.product_code INTO NEW.product_code
    FROM item_product_links l WHERE l.name = item_link_key(NEW.name);
  END IF;
  RETURN NEW;
END $$;

-- After insert/update: remember a link, forget an unlink, and link the
-- other unchecked items with the same name that have no product yet.
CREATE OR REPLACE FUNCTION public.shopping_item_remember_link() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  IF pg_trigger_depth() > 1 THEN
    RETURN NULL; -- the propagation below re-fires this trigger
  END IF;

  IF NEW.product_code IS NOT NULL THEN
    IF TG_OP = 'INSERT' OR OLD.product_code IS DISTINCT FROM NEW.product_code
       OR item_link_key(OLD.name) <> item_link_key(NEW.name) THEN
      INSERT INTO item_product_links (name, product_code, updated_at)
      VALUES (item_link_key(NEW.name), NEW.product_code, now())
      ON CONFLICT (name) DO UPDATE SET product_code = EXCLUDED.product_code, updated_at = now();

      UPDATE shopping_items s SET product_code = NEW.product_code
      WHERE s.id <> NEW.id AND NOT s.checked AND s.product_code IS NULL
        AND item_link_key(s.name) = item_link_key(NEW.name);
    END IF;
  ELSIF TG_OP = 'UPDATE' AND OLD.product_code IS NOT NULL THEN
    -- Explicit unlink: stop applying that product to this name
    DELETE FROM item_product_links
    WHERE name = item_link_key(NEW.name) AND product_code = OLD.product_code;
  END IF;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS shopping_items_apply_link ON shopping_items;
CREATE TRIGGER shopping_items_apply_link
  BEFORE INSERT ON shopping_items
  FOR EACH ROW EXECUTE FUNCTION public.shopping_item_apply_link();

DROP TRIGGER IF EXISTS shopping_items_remember_link ON shopping_items;
CREATE TRIGGER shopping_items_remember_link
  AFTER INSERT OR UPDATE OF product_code, name ON shopping_items
  FOR EACH ROW EXECUTE FUNCTION public.shopping_item_remember_link();

-- Remember the links that already exist (latest item per name wins)
INSERT INTO item_product_links (name, product_code)
SELECT DISTINCT ON (item_link_key(name)) item_link_key(name), product_code
FROM shopping_items
WHERE product_code IS NOT NULL
ORDER BY item_link_key(name), created_at DESC
ON CONFLICT (name) DO NOTHING;
