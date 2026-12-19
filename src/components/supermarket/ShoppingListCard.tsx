"use client";

import { useState, useRef, useOptimistic, useTransition, useMemo, useCallback, useEffect } from "react";
import type { ShoppingList, ShoppingItem, ItemCategory, StorePrices, ProductSearchResult } from "@/lib/database.types";
import { parseQuantity, formatShekel, rankStores, linePrices } from "@/lib/price-estimate";
import { CHAIN_LABELS } from "@/lib/chains";
import { usePriceStores } from "@/components/supermarket/PriceStoreProvider";
import PriceSummary from "@/components/supermarket/PriceSummary";
import LinkSheet, { linkKey } from "@/components/supermarket/LinkSheet";
import { ProductOption, lowestPrice, useProductSearch } from "@/components/supermarket/product-search";
import {
  deleteShoppingList,
  clearShoppingList,
  restoreShoppingItems,
  reuseShoppingList,
  addShoppingItem,
  updateShoppingItem,
  toggleShoppingItem,
  deleteShoppingItem,
} from "@/app/actions";

const NO_CATEGORY = "ללא קטגוריה";
// text-base on phones: iOS zooms into inputs with smaller text
const inputClass =
  "px-3 py-2 rounded-xl border-2 border-card-border bg-card text-base sm:text-sm focus:border-sage focus:outline-none transition-colors";

export default function ShoppingListCard({
  list,
  items,
  knownItems = [],
  prices = {},
}: {
  list: ShoppingList;
  items: ShoppingItem[];
  knownItems?: ItemCategory[];
  prices?: Record<string, StorePrices>;
}) {
  const [expanded, setExpanded] = useState(true);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [linkQueue, setLinkQueue] = useState<ShoppingItem[] | null>(null);
  const [clearedItems, setClearedItems] = useState<ShoppingItem[] | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleClearChecked = useCallback(async () => {
    const checked = items.filter((i) => i.checked);
    if (checked.length === 0) return;
    setClearedItems(checked);
    const fd = new FormData();
    fd.set("list_id", String(list.id));
    await clearShoppingList(fd);
    undoTimerRef.current = setTimeout(() => setClearedItems(null), 5000);
  }, [items, list.id]);

  const handleUndo = useCallback(async () => {
    if (!clearedItems) return;
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    const toRestore = clearedItems.map((i) => ({
      list_id: i.list_id,
      name: i.name,
      quantity: i.quantity,
      category: i.category,
      notes: i.notes,
      product_code: i.product_code,
    }));
    setClearedItems(null);
    await restoreShoppingItems(toRestore);
  }, [clearedItems]);

  useEffect(() => {
    return () => { if (undoTimerRef.current) clearTimeout(undoTimerRef.current); };
  }, []);

  // Optimistic toggle state
  const [optimisticItems, setOptimisticItems] = useOptimistic(
    items,
    (current, toggledId: number) =>
      current.map((item) =>
        item.id === toggledId ? { ...item, checked: !item.checked } : item
      )
  );

  const categories = useMemo(() => {
    const map = new Map<string, ShoppingItem[]>();
    for (const item of optimisticItems) {
      const cat = item.category || NO_CATEGORY;
      const group = map.get(cat) ?? [];
      group.push(item);
      map.set(cat, group);
    }
    return map;
  }, [optimisticItems]);

  const checkedCount = optimisticItems.filter((i) => i.checked).length;
  const toBuy = useMemo(() => optimisticItems.filter((i) => !i.checked), [optimisticItems]);

  // What's left to buy, ranked at every tracked branch
  const { allKeys } = usePriceStores();
  const ranking = useMemo(
    () =>
      rankStores(
        toBuy.map((i) => ({ prices: i.product_code ? prices[i.product_code] : undefined, quantity: parseQuantity(i.quantity) })),
        allKeys
      ),
    [toBuy, prices, allKeys]
  );
  const coverage = useMemo(
    () => ({
      total: toBuy.length,
      priced: toBuy.filter((i) => i.product_code && allKeys.some((k) => prices[i.product_code!]?.[k])).length,
      unlinked: unlinkedQueue(toBuy).length,
    }),
    [toBuy, prices, allKeys]
  );

  const openLinker = useCallback((only?: ShoppingItem) => setLinkQueue(only ? [only] : unlinkedQueue(toBuy)), [toBuy]);
  const closeLinker = useCallback(() => setLinkQueue(null), []);

  return (
    <div dir="rtl" className="rounded-2xl border-2 border-sage/40 shadow-sm">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3 py-2 bg-sage/10 rounded-t-2xl">
        <button onClick={() => setExpanded(!expanded)} className="flex items-center gap-2 font-semibold min-w-0 py-1.5">
          <span className="text-xs text-muted">{expanded ? "▼" : "◀"}</span>
          <span className="truncate">{list.name}</span>
          <span className="text-sm font-normal text-muted shrink-0">
            {checkedCount}/{optimisticItems.length}
          </span>
        </button>
        <div className="flex items-center gap-1 shrink-0">
          {checkedCount > 0 && (
            <button
              onClick={handleClearChecked}
              className="px-3 py-1.5 text-xs rounded-xl border-2 border-honey/40 text-honey hover:bg-honey/10 transition-all active:scale-95"
            >
              Clear {checkedCount} checked
            </button>
          )}
          <ListMenu list={list} hasItems={items.length > 0} />
        </div>
      </div>

      {expanded && (
        <div className="p-3 sm:p-4 space-y-4 bg-card rounded-b-2xl">
          {toBuy.length > 0 && <PriceSummary ranking={ranking} coverage={coverage} onLink={() => openLinker()} />}
          {clearedItems && (
            <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-honey/10 border-2 border-honey/30 text-sm">
              <bdi className="text-honey">{clearedItems.length} item{clearedItems.length !== 1 ? "s" : ""} cleared</bdi>
              <button
                onClick={handleUndo}
                className="px-3 py-1.5 text-xs font-medium rounded-xl bg-honey text-white hover:opacity-90 transition-all active:scale-95"
              >
                Undo
              </button>
            </div>
          )}
          {/* Items by category */}
          {Array.from(categories.entries()).map(([cat, catItems]) => (
            <div key={cat}>
              <h4 className="text-xs font-medium text-muted mb-1">{cat}</h4>
              <div className="divide-y divide-card-border/60">
                {catItems.map((item) =>
                  editingId === item.id ? (
                    <ItemEditor
                      key={item.id}
                      item={item}
                      linkedName={item.product_code ? productName(prices[item.product_code]) ?? item.product_code : null}
                      onDone={() => setEditingId(null)}
                    />
                  ) : (
                    <ItemRow
                      key={item.id}
                      item={item}
                      prices={item.product_code ? prices[item.product_code] : undefined}
                      onToggle={() => setOptimisticItems(item.id)}
                      onEdit={() => setEditingId(item.id)}
                      onLink={() => openLinker(item)}
                    />
                  )
                )}
              </div>
            </div>
          ))}

          {optimisticItems.length === 0 && <p className="text-sm text-muted">No items yet.</p>}

          <AddItemForm listId={list.id} knownItems={knownItems} />
        </div>
      )}

      {linkQueue && <LinkSheet queue={linkQueue} onClose={closeLinker} />}
    </div>
  );
}

/** Unchecked, unlinked items, one per name (linking one links its namesakes). */
function unlinkedQueue(toBuy: ShoppingItem[]): ShoppingItem[] {
  const seen = new Set<string>();
  return toBuy.filter((i) => {
    if (i.product_code) return false;
    const k = linkKey(i.name);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function ListMenu({ list, hasItems }: { list: ShoppingList; hasItems: boolean }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: PointerEvent) => {
      if (ref.current?.open && !ref.current.contains(e.target as Node)) ref.current.open = false;
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);
  const itemClass = "w-full text-start px-4 py-2.5 text-sm hover:bg-sage/10 transition-colors";
  return (
    <details ref={ref} className="relative">
      <summary
        aria-label="List actions"
        className="list-none [&::-webkit-details-marker]:hidden cursor-pointer w-9 h-9 flex items-center justify-center rounded-xl text-lg text-muted hover:bg-sage/10"
      >
        ⋯
      </summary>
      <div className="absolute end-0 top-full mt-1 z-30 min-w-44 py-1 bg-card border-2 border-card-border rounded-xl shadow-lg">
        {hasItems && (
          <form action={reuseShoppingList}>
            <input type="hidden" name="list_id" value={list.id} />
            <input type="hidden" name="list_name" value={list.name} />
            <button type="submit" className={itemClass}>
              Reuse list (copy)
            </button>
          </form>
        )}
        <form action={deleteShoppingList}>
          <input type="hidden" name="id" value={list.id} />
          <button type="submit" className={`${itemClass} text-rose`}>
            Delete list
          </button>
        </form>
      </div>
    </details>
  );
}

function ItemRow({
  item,
  prices,
  onToggle,
  onEdit,
  onLink,
}: {
  item: ShoppingItem;
  prices?: StorePrices;
  onToggle: () => void;
  onEdit: () => void;
  onLink: () => void;
}) {
  const [, startTransition] = useTransition();
  const [showPrices, setShowPrices] = useState(false);
  const quantity = parseQuantity(item.quantity);

  return (
    <div className="py-1">
      <div className="flex items-center gap-1">
        <form
          action={(fd) => {
            startTransition(async () => {
              onToggle();
              await toggleShoppingItem(fd);
            });
          }}
          className="flex-1 min-w-0"
        >
          <input type="hidden" name="id" value={item.id} />
          <input type="hidden" name="checked" value={String(item.checked)} />
          <button type="submit" className="w-full flex items-center gap-3 py-1.5 text-start">
            <span
              className={`w-6 h-6 rounded-lg border-2 flex items-center justify-center shrink-0 text-sm transition-colors ${
                item.checked ? "bg-sage border-sage text-white" : "border-card-border"
              }`}
            >
              {item.checked && "✓"}
            </span>
            <span className="min-w-0">
              <span className={`block ${item.checked ? "line-through text-muted" : ""}`}>
                {item.name}
                {item.quantity && <span className="text-xs text-muted"> · {item.quantity}</span>}
                {item.recipe && (
                  <span className="ms-1.5 text-[10px] px-1.5 py-0.5 rounded-full bg-honey/20 text-honey align-middle">
                    {item.recipe}
                  </span>
                )}
              </span>
              {item.notes && <span className="block text-xs text-muted truncate">{item.notes}</span>}
            </span>
          </button>
        </form>

        {!item.checked &&
          (item.product_code ? (
            <PriceButton prices={prices} quantity={quantity} open={showPrices} onToggle={() => setShowPrices(!showPrices)} />
          ) : (
            <button
              type="button"
              onClick={onLink}
              className="shrink-0 px-2 py-1 rounded-full bg-honey/20 text-honey text-[11px] font-medium hover:bg-honey/30 active:scale-95 transition-all"
            >
              not linked
            </button>
          ))}

        <button
          type="button"
          onClick={onEdit}
          aria-label={`Edit ${item.name}`}
          className="shrink-0 w-9 h-9 flex items-center justify-center rounded-xl text-muted hover:text-sage hover:bg-sage/10"
        >
          ✎
        </button>
      </div>

      {showPrices && !item.checked && prices && <PriceDetails prices={prices} quantity={quantity} />}
    </div>
  );
}

/** One price per item: the cheapest at the chosen branches. Tap for the rest. */
function PriceButton({
  prices,
  quantity,
  open,
  onToggle,
}: {
  prices?: StorePrices;
  quantity: number;
  open: boolean;
  onToggle: () => void;
}) {
  const { selectedKeys } = usePriceStores();
  const best = linePrices(prices, quantity, selectedKeys)[0];
  const weighted = best && prices![best.key].is_weighted;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className={`shrink-0 min-w-16 px-2 py-1 rounded-xl text-end leading-tight transition-colors ${open ? "bg-sage/15" : "hover:bg-sage/10"}`}
    >
      {best ? (
        <>
          <span className="block text-sm font-semibold">
            {formatShekel(weighted ? best.unit : best.cost)}
            {weighted && <span className="text-[10px] font-normal">/kg</span>}
          </span>
          <span className="block text-[10px] text-muted">
            {CHAIN_LABELS[best.key.split(":")[0] as keyof typeof CHAIN_LABELS]}
            {best.deal && <span className="text-honey font-medium"> · sale</span>}
          </span>
        </>
      ) : (
        <span className="block text-[11px] text-muted">not at your branches</span>
      )}
    </button>
  );
}

function PriceDetails({ prices, quantity }: { prices: StorePrices; quantity: number }) {
  const { selected, selectedKeys, allKeys, store } = usePriceStores();
  const here = linePrices(prices, quantity, selectedKeys);
  const anywhere = linePrices(prices, quantity, allKeys)[0];
  const chosenKeys = Object.entries(selected).map(([chain, id]) => `${chain}:${id}`);
  const missing = chosenKeys.filter((k) => !prices[k]);
  return (
    <div className="ms-9 mb-1 px-3 py-2 rounded-xl bg-sage/5 text-xs space-y-1">
      {here.map((p, i) => {
        const s = store(p.key);
        const promo = prices[p.key].promo_description;
        return (
          <div key={p.key} className="flex items-start justify-between gap-3">
            <span className={`min-w-0 ${i === 0 && here.length > 1 ? "text-sage font-semibold" : ""}`}>
              {s ? CHAIN_LABELS[s.chain] : p.key}
              {s && <span className="text-muted font-normal"> · <bdi>{s.name}</bdi></span>}
              {promo && (
                <span className="block text-honey font-normal">
                  sale: <bdi>{promo}</bdi>
                </span>
              )}
            </span>
            <span className="shrink-0">{formatShekel(p.cost)}</span>
          </div>
        );
      })}
      {missing.map((k) => (
        <div key={k} className="flex justify-between gap-3 text-muted">
          <span className="min-w-0 truncate">
            <BranchName k={k} />
          </span>
          <span className="shrink-0">not sold</span>
        </div>
      ))}
      {anywhere && !selectedKeys.includes(anywhere.key) && (here.length === 0 || anywhere.cost < here[0].cost - 0.005) && (
        <div className="pt-1 border-t border-sage/20 text-muted flex justify-between gap-3">
          <span className="min-w-0">
            Cheapest anywhere: <BranchName k={anywhere.key} />
          </span>
          <span className="shrink-0">{formatShekel(anywhere.cost)}</span>
        </div>
      )}
      {quantity !== 1 && <div className="text-muted">For {quantity}</div>}
    </div>
  );
}

/** "Shufersal · <branch>", with the Hebrew branch name kept in its own direction. */
function BranchName({ k }: { k: string }) {
  const { store } = usePriceStores();
  const s = store(k);
  if (!s) return <>{k}</>;
  return (
    <>
      {CHAIN_LABELS[s.chain]} · <bdi>{s.name}</bdi>
    </>
  );
}

function ItemEditor({ item, linkedName, onDone }: { item: ShoppingItem; linkedName: string | null; onDone: () => void }) {
  return (
    <form
      action={async (fd) => {
        await updateShoppingItem(fd);
        onDone();
      }}
      className="my-2 p-3 rounded-2xl border-2 border-sage/30 bg-sage/5 space-y-2"
    >
      <input type="hidden" name="id" value={item.id} />
      <input name="name" defaultValue={item.name} required aria-label="Item name" dir="auto" className={`w-full ${inputClass}`} />
      <div className="grid grid-cols-2 gap-2">
        <input name="quantity" defaultValue={item.quantity ?? ""} placeholder="Qty" aria-label="Quantity" autoComplete="on" className={`min-w-0 ${inputClass}`} />
        <input name="category" defaultValue={item.category ?? ""} placeholder="Category" aria-label="Category" autoComplete="on" dir="auto" className={`min-w-0 ${inputClass}`} />
      </div>
      <input name="notes" defaultValue={item.notes ?? ""} placeholder="Notes" aria-label="Notes" autoComplete="off" dir="auto" className={`w-full ${inputClass}`} />
      <ProductLinker itemName={item.name} initial={item.product_code ? { code: item.product_code, name: linkedName ?? item.product_code } : null} />
      <div className="flex gap-2 pt-1">
        <button type="submit" className="px-5 py-2 rounded-xl bg-sage text-white text-sm font-medium hover:opacity-90 shadow-sm active:scale-95">
          Save
        </button>
        <button type="button" onClick={onDone} className="px-4 py-2 rounded-xl border-2 border-card-border text-sm hover:bg-sage/10 active:scale-95">
          Cancel
        </button>
        <button
          type="submit"
          formAction={async (fd) => {
            await deleteShoppingItem(fd);
            onDone();
          }}
          formNoValidate
          className="ms-auto px-4 py-2 rounded-xl text-rose text-sm hover:bg-rose/10 active:scale-95"
        >
          Delete
        </button>
      </div>
    </form>
  );
}

function AddItemForm({ listId, knownItems }: { listId: number; knownItems: ItemCategory[] }) {
  const [query, setQuery] = useState("");
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [linked, setLinked] = useState<ProductSearchResult | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const categoryRef = useRef<HTMLInputElement>(null);

  const { results: products } = useProductSearch(query, linked?.name !== query);

  function pickProduct(p: ProductSearchResult) {
    setQuery(p.name);
    setLinked(p);
    setShowSuggestions(false);
  }

  const matches =
    query.length >= 1 ? knownItems.filter((ki) => ki.name.toLowerCase().includes(query.toLowerCase())).slice(0, 8) : [];

  function pickSuggestion(ki: ItemCategory) {
    setQuery(ki.name);
    setShowSuggestions(false);
    // Auto-fill category from the known mapping
    if (categoryRef.current && !categoryRef.current.value) categoryRef.current.value = ki.category;
  }

  const low = linked ? lowestPrice(linked) : null;

  return (
    <form
      ref={formRef}
      action={async (fd) => {
        await addShoppingItem(fd);
        setQuery("");
        setLinked(null);
        formRef.current?.reset();
      }}
      className="space-y-2 pt-1"
    >
      <input type="hidden" name="list_id" value={listId} />
      <input type="hidden" name="product_code" value={linked?.link_code ?? ""} />
      <div className="flex gap-2">
        <div className="relative flex-1 min-w-0">
          <input
            name="name"
            placeholder="Add an item"
            aria-label="Item name"
            required
            autoComplete="off"
            enterKeyHint="done"
            dir="auto"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setShowSuggestions(true);
              // Typing over a picked product drops the link
              if (linked && e.target.value !== linked.name) setLinked(null);
            }}
            onFocus={() => query.length >= 1 && setShowSuggestions(true)}
            onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
            className={`w-full ${inputClass}`}
          />
          {showSuggestions && (matches.length > 0 || products.length > 0) && (
            <ul className="absolute z-20 inset-x-0 top-full mt-1 bg-card border-2 border-card-border rounded-xl shadow-lg max-h-[50dvh] overflow-y-auto">
              {matches.map((ki) => (
                <li key={ki.name}>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => pickSuggestion(ki)}
                    className="w-full text-start px-3 py-2.5 text-sm hover:bg-sage/10 transition-colors flex justify-between gap-2"
                  >
                    <span>{ki.name}</span>
                    <span className="text-xs text-muted">{ki.category}</span>
                  </button>
                </li>
              ))}
              {products.length > 0 && (
                <li className="px-3 pt-2 pb-1 text-[11px] font-medium text-muted border-t border-card-border">
                  Store products (shows prices)
                </li>
              )}
              {products.map((p) => (
                <ProductOption key={p.link_code} product={p} onPick={() => pickProduct(p)} />
              ))}
            </ul>
          )}
        </div>
        <button
          type="submit"
          className="shrink-0 px-4 py-2 rounded-xl bg-sage text-white text-sm font-medium hover:opacity-90 shadow-sm transition-all active:scale-95"
        >
          + Add
        </button>
      </div>
      {linked && (
        <p className="text-xs text-sage">
          Linked to a store product{low !== null && ` · from ${formatShekel(low)}`}
        </p>
      )}
      <div className={showMore ? "grid grid-cols-3 gap-2" : "hidden"}>
          <input name="quantity" placeholder="Qty" aria-label="Quantity" autoComplete="on" className={`min-w-0 ${inputClass}`} />
          <input ref={categoryRef} name="category" placeholder="Category" aria-label="Category" autoComplete="on" dir="auto" className={`min-w-0 ${inputClass}`} />
          <input name="notes" placeholder="Notes" aria-label="Notes" autoComplete="off" dir="auto" className={`min-w-0 ${inputClass}`} />
      </div>
      {!showMore && (
        <button type="button" onClick={() => setShowMore(true)} className="text-xs text-muted hover:text-sage py-1">
          + Quantity, category, notes
        </button>
      )}
    </form>
  );
}

function productName(prices: StorePrices | undefined): string | null {
  const first = prices && Object.values(prices)[0];
  return first ? first.name : null;
}

/**
 * Product link in the item editor: shows the linked product with Unlink, or a
 * search (starting from the item's name) to link one. Always submits
 * product_code, so saving applies a link or an unlink. The database then
 * remembers it for the item's name (item_product_links).
 */
function ProductLinker({ itemName, initial }: { itemName: string; initial: { code: string; name: string } | null }) {
  const [linked, setLinked] = useState(initial);
  const [query, setQuery] = useState(initial ? "" : itemName);
  const [open, setOpen] = useState(!initial);
  const { results: products, searching } = useProductSearch(query, !linked && open);

  return (
    <div className="relative text-sm">
      <input type="hidden" name="product_code" value={linked?.code ?? ""} />
      <span className="block text-xs text-muted mb-1">Store product (for prices)</span>
      {linked ? (
        <span className="flex items-center gap-2 px-3 py-2 rounded-xl bg-card border-2 border-card-border">
          <bdi className="min-w-0 flex-1 truncate text-sage">{linked.name}</bdi>
          <button
            type="button"
            onClick={() => {
              setLinked(null);
              setQuery(itemName);
              setOpen(true);
            }}
            className="shrink-0 text-xs text-rose hover:underline px-1 py-1"
          >
            {initial && linked.code === initial.code ? "Unlink" : "Change"}
          </button>
        </span>
      ) : (
        <>
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            placeholder="Search a product"
            aria-label="Search a store product"
            autoComplete="off"
            dir="auto"
            className={`w-full ${inputClass}`}
          />
          {initial && (
            <span className="block mt-1 text-xs text-muted">
              Will be unlinked.{" "}
              <button type="button" onClick={() => setLinked(initial)} className="text-sage hover:underline">
                Undo
              </button>
            </span>
          )}
          {open && products.length > 0 && (
            <ul className="absolute z-20 inset-x-0 top-full mt-1 bg-card border-2 border-card-border rounded-xl shadow-lg max-h-[50dvh] overflow-y-auto">
              {products.map((p) => (
                <ProductOption
                  key={p.link_code}
                  product={p}
                  onPick={() => {
                    setLinked({ code: p.link_code, name: p.name });
                    setOpen(false);
                  }}
                />
              ))}
            </ul>
          )}
          {open && !searching && query.trim().length >= 2 && products.length === 0 && (
            <span className="block mt-1 text-xs text-muted">No match. Try a shorter or more general word.</span>
          )}
        </>
      )}
    </div>
  );
}
