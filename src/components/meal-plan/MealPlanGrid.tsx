"use client";

import { useState, useTransition } from "react";
import type { MealPlanEntry, ShoppingList } from "@/lib/database.types";
import { addMealEntry, updateMealEntry, deleteMealEntry, getMealIngredients, addMealToShoppingList } from "@/app/actions";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

type ModalState =
  | { mode: "closed" }
  | { mode: "add"; day: number }
  | { mode: "edit"; entry: MealPlanEntry }
  | { mode: "add-to-list"; entry: MealPlanEntry };

interface IngredientRow {
  name: string;
  quantity: string;
}

export default function MealPlanGrid({
  entries,
  shoppingLists = [],
  todayDow,
}: {
  entries: MealPlanEntry[];
  shoppingLists?: ShoppingList[];
  /** Today's day of week in Israel, 0=Sun, so it can be highlighted. */
  todayDow: number;
}) {
  const [modal, setModal] = useState<ModalState>({ mode: "closed" });
  const [ingredients, setIngredients] = useState<IngredientRow[]>([]);
  const [selectedListId, setSelectedListId] = useState<number | null>(null);
  const [isPending, startTransition] = useTransition();
  const [loadingIngredients, setLoadingIngredients] = useState(false);

  const inputClass =
    "px-3 py-2 rounded-xl border-2 border-card-border bg-card focus:border-sage focus:outline-none transition-colors";

  function getEntry(day: number) {
    return entries.find((e) => e.day_of_week === day);
  }

  async function openAddToList(entry: MealPlanEntry) {
    setModal({ mode: "add-to-list", entry });
    setLoadingIngredients(true);
    setSelectedListId(shoppingLists[0]?.id ?? null);

    try {
      const saved = await getMealIngredients(entry.meal);
      if (saved.length > 0) {
        setIngredients(saved.map((s) => ({ name: s.item_name, quantity: s.quantity ?? "" })));
      } else {
        setIngredients([{ name: "", quantity: "" }]);
      }
    } catch {
      setIngredients([{ name: "", quantity: "" }]);
    }
    setLoadingIngredients(false);
  }

  function updateIngredient(idx: number, field: "name" | "quantity", value: string) {
    setIngredients((prev) => prev.map((r, i) => i === idx ? { ...r, [field]: value } : r));
  }

  function addIngredientRow() {
    setIngredients((prev) => [...prev, { name: "", quantity: "" }]);
  }

  function removeIngredientRow(idx: number) {
    setIngredients((prev) => prev.filter((_, i) => i !== idx));
  }

  function handleAddToList() {
    if (!selectedListId || modal.mode !== "add-to-list") return;
    const validItems = ingredients.filter((i) => i.name.trim());
    if (validItems.length === 0) return;

    const fd = new FormData();
    fd.set("list_id", String(selectedListId));
    fd.set("meal", modal.entry.meal);
    fd.set("items", JSON.stringify(validItems));

    startTransition(async () => {
      await addMealToShoppingList(fd);
      setModal({ mode: "closed" });
    });
  }

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold">This Week</h2>

      {/* Phone: one row per day, solid cards, today marked. From sm: up, a grid. */}
      <div className="grid grid-cols-1 sm:grid-cols-4 md:grid-cols-7 gap-2">
        {DAYS.map((day, dayIdx) => {
          const entry = getEntry(dayIdx);
          const isToday = dayIdx === todayDow;
          return (
            <button
              key={dayIdx}
              type="button"
              onClick={() =>
                entry
                  ? setModal({ mode: "edit", entry })
                  : setModal({ mode: "add", day: dayIdx })
              }
              aria-label={entry ? `Edit ${day} meal` : `Add a meal for ${day}`}
              className={`flex sm:flex-col items-start gap-3 sm:gap-1 min-h-14 sm:min-h-[90px] rounded-xl border-2 p-3 sm:p-2 text-start bg-card shadow-sm transition-colors ${
                isToday ? "border-honey" : "border-card-border hover:border-sage/50"
              }`}
            >
              <span
                className={`w-12 sm:w-auto shrink-0 text-xs font-semibold uppercase tracking-wide pt-0.5 ${
                  isToday ? "text-honey" : "text-muted"
                }`}
              >
                {isToday ? "Today" : day}
              </span>
              {entry ? (
                <span dir="auto" className="flex-1 w-full text-sm whitespace-pre-line">{entry.meal}</span>
              ) : (
                <span className="flex-1 text-sm text-muted/60">+ Add</span>
              )}
            </button>
          );
        })}
      </div>

      {/* Modal for add/edit/add-to-list */}
      {modal.mode !== "closed" && (
        <div
          className="fixed inset-0 bg-black/30 flex items-center justify-center z-50 p-4"
          onClick={() => setModal({ mode: "closed" })}
        >
          <div
            className="bg-card rounded-2xl p-5 w-full max-w-sm shadow-lg border-2 border-card-border space-y-3 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {modal.mode === "add" && (
              <>
                <h3 className="font-bold text-lg">
                  Add meal — {DAYS[modal.day]}
                </h3>
                <form
                  action={async (fd) => {
                    await addMealEntry(fd);
                    setModal({ mode: "closed" });
                  }}
                >
                  <input type="hidden" name="day_of_week" value={modal.day} />
                  <div className="space-y-3">
                    <textarea
                      name="meal"
                      placeholder="What's for dinner? *"
                      required
                      rows={3}
                      dir="auto"
                      className={inputClass + " w-full"}
                      autoFocus
                    />
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        className="px-4 py-2 rounded-xl bg-sage text-white text-sm font-medium hover:opacity-90 shadow-sm transition-all active:scale-95"
                      >
                        Add
                      </button>
                      <button
                        type="button"
                        onClick={() => setModal({ mode: "closed" })}
                        className="px-4 py-2 rounded-xl border-2 border-card-border text-sm hover:bg-sage/10 transition-all active:scale-95"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                </form>
              </>
            )}

            {modal.mode === "edit" && (
              <>
                <h3 className="font-bold text-lg">
                  Edit meal — {DAYS[modal.entry.day_of_week]}
                </h3>
                <div className="space-y-3">
                  <form
                    action={async (fd) => {
                      await updateMealEntry(fd);
                      setModal({ mode: "closed" });
                    }}
                  >
                    <input type="hidden" name="id" value={modal.entry.id} />
                    <div className="space-y-3">
                      <textarea
                        name="meal"
                        defaultValue={modal.entry.meal}
                        required
                        rows={3}
                        dir="auto"
                        className={inputClass + " w-full"}
                        autoFocus
                      />
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          className="px-4 py-2 rounded-xl bg-sage text-white text-sm font-medium hover:opacity-90 shadow-sm transition-all active:scale-95"
                        >
                          Update
                        </button>
                        <button
                          type="button"
                          onClick={() => setModal({ mode: "closed" })}
                          className="px-4 py-2 rounded-xl border-2 border-card-border text-sm hover:bg-sage/10 transition-all active:scale-95"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  </form>

                  {shoppingLists.length > 0 && (
                    <button
                      type="button"
                      onClick={() => openAddToList(modal.entry)}
                      className="px-4 py-2 rounded-xl bg-honey text-white text-sm font-medium hover:opacity-90 shadow-sm transition-all active:scale-95 w-full"
                    >
                      Add to Shopping List
                    </button>
                  )}

                  <form
                    action={async (fd) => {
                      await deleteMealEntry(fd);
                      setModal({ mode: "closed" });
                    }}
                  >
                    <input type="hidden" name="id" value={modal.entry.id} />
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl border-2 border-rose/40 text-rose text-sm hover:bg-rose/10 transition-all active:scale-95 w-full"
                    >
                      Delete
                    </button>
                  </form>
                </div>
              </>
            )}

            {modal.mode === "add-to-list" && (
              <>
                <h3 className="font-bold text-lg">
                  Add ingredients — <bdi dir="auto">{modal.entry.meal}</bdi>
                </h3>

                {loadingIngredients ? (
                  <p className="text-sm text-muted">Loading saved ingredients...</p>
                ) : (
                  <div className="space-y-3">
                    {/* Target list picker */}
                    <div>
                      <label className="text-xs font-medium text-muted block mb-1">Target list</label>
                      <select
                        value={selectedListId ?? ""}
                        onChange={(e) => setSelectedListId(Number(e.target.value))}
                        className={inputClass + " w-full"}
                      >
                        {shoppingLists.map((l) => (
                          <option key={l.id} value={l.id}>{l.name}</option>
                        ))}
                      </select>
                    </div>

                    {/* Ingredient rows */}
                    <div className="space-y-2">
                      <label className="text-xs font-medium text-muted block">Ingredients</label>
                      {ingredients.map((row, idx) => (
                        <div key={idx} className="flex gap-2 items-center">
                          <input
                            value={row.name}
                            onChange={(e) => updateIngredient(idx, "name", e.target.value)}
                            placeholder="Item name"
                            dir="auto"
                            className={inputClass + " flex-1 min-w-0"}
                          />
                          <input
                            value={row.quantity}
                            onChange={(e) => updateIngredient(idx, "quantity", e.target.value)}
                            placeholder="Qty"
                            className={inputClass + " w-20"}
                          />
                          <button
                            type="button"
                            onClick={() => removeIngredientRow(idx)}
                            aria-label="Remove row"
                            className="w-10 h-10 text-muted hover:text-rose text-lg shrink-0"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={addIngredientRow}
                        className="text-xs text-sage hover:underline"
                      >
                        + Add row
                      </button>
                    </div>

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={handleAddToList}
                        disabled={isPending}
                        className="px-4 py-2 rounded-xl bg-sage text-white text-sm font-medium hover:opacity-90 shadow-sm transition-all active:scale-95 disabled:opacity-50"
                      >
                        {isPending ? "Adding..." : "Add to List"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setModal({ mode: "closed" })}
                        className="px-4 py-2 rounded-xl border-2 border-card-border text-sm hover:bg-sage/10 transition-all active:scale-95"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
