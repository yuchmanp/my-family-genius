"use client";

import { useEffect, useState, useTransition } from "react";
import type { ShoppingItem } from "@/lib/database.types";
import { linkShoppingItem } from "@/app/actions";
import { ProductOption, useProductSearch } from "@/components/supermarket/product-search";

/** Same rule as the DB's item_link_key: one link per name, case and spaces aside. */
export function linkKey(name: string): string {
  return name.trim().toLowerCase();
}

/**
 * Bottom sheet that walks through unlinked items one at a time: the item's
 * name is the search, a tap on a product links it, Skip moves on. Linking one
 * item links every unchecked item with the same name (DB trigger), so the
 * queue holds one item per name.
 */
export default function LinkSheet({ queue, onClose }: { queue: ShoppingItem[]; onClose: () => void }) {
  const [handled, setHandled] = useState<Set<number>>(new Set());
  const [linkedCount, setLinkedCount] = useState(0);
  const [, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const remaining = queue.filter((i) => !handled.has(i.id));
  const current = remaining[0];
  const position = queue.length - remaining.length + 1;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  function done(id: number) {
    setHandled((h) => new Set(h).add(id));
  }

  function link(item: ShoppingItem, code: string) {
    done(item.id);
    setLinkedCount((n) => n + 1);
    const fd = new FormData();
    fd.set("id", String(item.id));
    fd.set("product_code", code);
    startTransition(async () => {
      try {
        await linkShoppingItem(fd);
      } catch {
        setError(`Couldn't link "${item.name}". Try again from the list.`);
      }
    });
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div
        dir="rtl"
        role="dialog"
        aria-modal="true"
        aria-label="Link items to products"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md bg-card rounded-t-3xl sm:rounded-3xl shadow-xl flex flex-col max-h-[88dvh] pb-[env(safe-area-inset-bottom)]"
      >
        <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-card-border sm:hidden" aria-hidden />
        <div className="flex items-center justify-between gap-3 px-4 pt-3">
          <span className="text-xs text-muted">
            <bdi>
              {current
                ? `Link for prices · ${position} of ${queue.length}`
                : `${linkedCount} item${linkedCount !== 1 ? "s" : ""} linked`}
            </bdi>
          </span>
          <button type="button" onClick={onClose} aria-label="Close" className="w-9 h-9 -m-1 rounded-full text-muted text-xl hover:bg-sage/10">
            ×
          </button>
        </div>

        {error && <p className="mx-4 mt-2 px-3 py-2 rounded-xl bg-rose/10 text-rose text-xs">{error}</p>}

        {current ? (
          <LinkStep key={current.id} item={current} onPick={(code) => link(current, code)} onSkip={() => done(current.id)} onClose={onClose} />
        ) : (
          <div className="px-4 py-8 text-center space-y-4">
            <p className="text-sm">
              {linkedCount > 0 ? "Done. Prices for these items now show on the list." : "Nothing left to link."}
            </p>
            <button
              type="button"
              onClick={onClose}
              className="px-6 py-2.5 rounded-xl bg-sage text-white text-sm font-medium shadow-sm active:scale-95"
            >
              Close
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function LinkStep({
  item,
  onPick,
  onSkip,
  onClose,
}: {
  item: ShoppingItem;
  onPick: (code: string) => void;
  onSkip: () => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState(item.name);
  const { results, searching } = useProductSearch(query);
  const shown = results.slice(0, 8);

  return (
    <>
      <div className="px-4 pt-1 pb-3 space-y-2">
        <h3 className="text-lg font-semibold" dir="auto">
          {item.name}
          {item.quantity && <span className="text-sm font-normal text-muted"> · {item.quantity}</span>}
        </h3>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search a product"
          aria-label="Search a product"
          autoComplete="off"
          enterKeyHint="search"
          dir="auto"
          className="w-full px-3 py-2.5 rounded-xl border-2 border-card-border bg-card text-base focus:border-sage focus:outline-none"
        />
      </div>

      <ul className="flex-1 min-h-[8rem] overflow-y-auto overscroll-contain border-y border-card-border divide-y divide-card-border">
        {shown.map((p) => (
          <ProductOption key={p.link_code} product={p} large onPick={() => onPick(p.link_code)} />
        ))}
        {shown.length === 0 && (
          <li className="px-4 py-6 text-center text-sm text-muted">
            <bdi>
              {searching
                ? "Searching…"
                : query.trim().length < 2
                  ? "Type at least 2 letters."
                  : "No match. Try a shorter or more general word, like a brand or one word."}
            </bdi>
          </li>
        )}
      </ul>

      <div className="flex gap-2 p-3">
        <button
          type="button"
          onClick={onSkip}
          className="flex-1 py-2.5 rounded-xl border-2 border-card-border text-sm font-medium hover:bg-sage/10 active:scale-[0.98]"
        >
          Skip
        </button>
        <button
          type="button"
          onClick={onClose}
          className="flex-1 py-2.5 rounded-xl border-2 border-card-border text-sm text-muted hover:bg-sage/10 active:scale-[0.98]"
        >
          Stop for now
        </button>
      </div>
    </>
  );
}
