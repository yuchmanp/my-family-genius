"use client";

import { useRef, useState, useTransition } from "react";
import type { MealIngredient, ShoppingList } from "@/lib/database.types";
import { saveRecipe, deleteRecipe, addMealToShoppingList, scanRecipePhoto, scanRecipeUrl } from "@/app/actions";

export interface Recipe {
  meal: string;
  ingredients: MealIngredient[];
  instructions: string | null;
}

interface IngredientRow {
  name: string;
  quantity: string;
}

type ModalState =
  | { mode: "closed" }
  | { mode: "new" }
  | { mode: "edit"; recipe: Recipe }
  | { mode: "add-to-list"; recipe: Recipe }
  | { mode: "scan-url" };

// Downscale before upload: recipe text is legible well under phone-camera
// resolution, and a smaller image means a faster upload and fewer Claude
// vision tokens. Falls back to the original file if canvas decoding fails.
async function shrinkImageForUpload(file: File, maxDim = 1600, quality = 0.85): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const width = Math.round(bitmap.width * scale);
    const height = Math.round(bitmap.height * scale);

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", quality)
    );
    return blob ? new File([blob], "recipe.jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

function toRows(ingredients: MealIngredient[]): IngredientRow[] {
  return ingredients.length > 0
    ? ingredients.map((i) => ({ name: i.item_name, quantity: i.quantity ?? "" }))
    : [{ name: "", quantity: "" }];
}

export default function RecipesSection({
  recipes,
  shoppingLists = [],
}: {
  recipes: Recipe[];
  shoppingLists?: ShoppingList[];
}) {
  const [modal, setModal] = useState<ModalState>({ mode: "closed" });
  const [name, setName] = useState("");
  const [rows, setRows] = useState<IngredientRow[]>([{ name: "", quantity: "" }]);
  const [instructions, setInstructions] = useState("");
  const [selectedListId, setSelectedListId] = useState<number | null>(null);
  const [isPending, startTransition] = useTransition();
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [recipeUrl, setRecipeUrl] = useState("");
  const [query, setQuery] = useState("");
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const libraryInputRef = useRef<HTMLInputElement>(null);

  const inputClass =
    "px-3 py-2 rounded-xl border-2 border-card-border bg-card focus:border-sage focus:outline-none transition-colors";

  function openNew() {
    setName("");
    setRows([{ name: "", quantity: "" }]);
    setInstructions("");
    setModal({ mode: "new" });
  }

  function openEdit(recipe: Recipe) {
    setName(recipe.meal);
    setRows(toRows(recipe.ingredients));
    setInstructions(recipe.instructions ?? "");
    setModal({ mode: "edit", recipe });
  }

  function openAddToList(recipe: Recipe) {
    setRows(toRows(recipe.ingredients));
    setSelectedListId(shoppingLists[0]?.id ?? null);
    setModal({ mode: "add-to-list", recipe });
  }

  function applyScannedRecipe(result: { name: string; ingredients: IngredientRow[]; instructions?: string[] }) {
    setName(result.name);
    setRows(result.ingredients.length > 0 ? result.ingredients : [{ name: "", quantity: "" }]);
    setInstructions((result.instructions ?? []).join("\n"));
    setModal({ mode: "new" });
  }

  async function handlePhotoSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow re-selecting the same file next time
    if (!file) return;

    setScanError(null);
    setIsScanning(true);
    try {
      const upload = await shrinkImageForUpload(file);
      const fd = new FormData();
      fd.set("photo", upload);
      applyScannedRecipe(await scanRecipePhoto(fd));
    } catch (err) {
      setScanError(err instanceof Error ? err.message : "Couldn't read that photo. Try again.");
    } finally {
      setIsScanning(false);
    }
  }

  function openScanUrl() {
    setRecipeUrl("");
    setScanError(null);
    setModal({ mode: "scan-url" });
  }

  async function handleUrlScan() {
    const url = recipeUrl.trim();
    if (!url) return;

    setScanError(null);
    setIsScanning(true);
    try {
      const fd = new FormData();
      fd.set("url", url);
      applyScannedRecipe(await scanRecipeUrl(fd));
    } catch (err) {
      setScanError(err instanceof Error ? err.message : "Couldn't read that page. Try again.");
    } finally {
      setIsScanning(false);
    }
  }

  function updateRow(idx: number, field: "name" | "quantity", value: string) {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, [field]: value } : r)));
  }

  function addRow() {
    setRows((prev) => [...prev, { name: "", quantity: "" }]);
  }

  function removeRow(idx: number) {
    setRows((prev) => prev.filter((_, i) => i !== idx));
  }

  function handleSaveRecipe() {
    const mealName = modal.mode === "edit" ? modal.recipe.meal : name.trim();
    if (!mealName) return;
    const fd = new FormData();
    fd.set("meal", mealName);
    fd.set("items", JSON.stringify(rows.filter((r) => r.name.trim())));
    fd.set("instructions", instructions.trim());
    startTransition(async () => {
      await saveRecipe(fd);
      setModal({ mode: "closed" });
    });
  }

  function handleAddToList() {
    if (modal.mode !== "add-to-list" || !selectedListId) return;
    const validItems = rows.filter((r) => r.name.trim());
    if (validItems.length === 0) return;
    const fd = new FormData();
    fd.set("list_id", String(selectedListId));
    fd.set("meal", modal.recipe.meal);
    fd.set("items", JSON.stringify(validItems));
    startTransition(async () => {
      await addMealToShoppingList(fd);
      setModal({ mode: "closed" });
    });
  }

  const q = query.trim().toLowerCase();
  const visibleRecipes = q
    ? recipes.filter(
        (r) =>
          r.meal.toLowerCase().includes(q) ||
          r.ingredients.some((i) => i.item_name.toLowerCase().includes(q))
      )
    : recipes;

  const ingredientEditor = (
    <div className="space-y-2">
      <label className="text-xs font-medium text-muted block">Ingredients</label>
      {rows.map((row, idx) => (
        <div key={idx} className="flex gap-2 items-center">
          <input
            value={row.name}
            onChange={(e) => updateRow(idx, "name", e.target.value)}
            placeholder="Item name"
            dir="auto"
            className={inputClass + " flex-1 min-w-0"}
          />
          <input
            value={row.quantity}
            onChange={(e) => updateRow(idx, "quantity", e.target.value)}
            placeholder="Qty"
            dir="auto"
            className={inputClass + " w-20"}
          />
          <button
            type="button"
            onClick={() => removeRow(idx)}
            aria-label="Remove row"
            className="w-10 h-10 text-muted hover:text-rose text-lg shrink-0"
          >
            ×
          </button>
        </div>
      ))}
      <button type="button" onClick={addRow} className="text-sm text-sage hover:underline py-1">
        + Add row
      </button>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h2 className="text-lg font-bold">Recipes</h2>
        <div className="flex gap-2 flex-wrap">
          {/* Two separate inputs, not one: a `capture` input forces some
              Android browsers straight into the camera with no way to pick
              an existing photo, so "already took the photo" needs its own
              button that omits `capture` entirely. */}
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handlePhotoSelected}
            className="hidden"
          />
          <input
            ref={libraryInputRef}
            type="file"
            accept="image/*"
            onChange={handlePhotoSelected}
            className="hidden"
          />
          <button
            onClick={() => cameraInputRef.current?.click()}
            disabled={isScanning}
            className="min-h-10 px-3 text-sm rounded-xl border-2 border-card-border hover:bg-sage/10 font-medium transition-all active:scale-95 disabled:opacity-50"
          >
            {isScanning ? "Reading photo..." : "📷 Take Photo"}
          </button>
          <button
            onClick={() => libraryInputRef.current?.click()}
            disabled={isScanning}
            className="min-h-10 px-3 text-sm rounded-xl border-2 border-card-border hover:bg-sage/10 font-medium transition-all active:scale-95 disabled:opacity-50"
          >
            {isScanning ? "Reading photo..." : "🖼️ Choose Photo"}
          </button>
          <button
            onClick={openScanUrl}
            disabled={isScanning}
            className="min-h-10 px-3 text-sm rounded-xl border-2 border-card-border hover:bg-sage/10 font-medium transition-all active:scale-95 disabled:opacity-50"
          >
            🔗 From URL
          </button>
          <button
            onClick={openNew}
            className="min-h-10 px-3 text-sm rounded-xl bg-honey text-white font-medium hover:opacity-90 shadow-sm transition-all active:scale-95"
          >
            + New Recipe
          </button>
        </div>
      </div>

      {scanError && modal.mode !== "scan-url" && (
        <p className="text-xs text-rose bg-rose/10 border-2 border-rose/20 rounded-xl px-3 py-2">
          {scanError}
        </p>
      )}

      {recipes.length === 0 ? (
        <p className="text-sm text-muted">
          No saved recipes yet. Add one, or ingredients are saved automatically the first time you send a meal to a shopping list.
        </p>
      ) : (
        <>
          {recipes.length > 4 && (
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${recipes.length} recipes`}
              dir="auto"
              className={inputClass + " w-full"}
            />
          )}
          {/* Collapsed to the name by default: fully expanded cards made the
              page one very long scroll on a phone. */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-start">
            {visibleRecipes.map((recipe) => (
              <details
                key={recipe.meal}
                className="group rounded-2xl border-2 border-card-border bg-card shadow-sm"
              >
                <summary className="flex items-center gap-2 min-h-12 px-3 py-2 cursor-pointer select-none list-none [&::-webkit-details-marker]:hidden">
                  <span dir="auto" className="flex-1 min-w-0 font-medium capitalize">{recipe.meal}</span>
                  <span className="text-xs text-muted shrink-0">{recipe.ingredients.length} items</span>
                  <span className="text-muted shrink-0 transition-transform group-open:rotate-90" aria-hidden>›</span>
                </summary>
                <div className="px-3 pb-3 space-y-2">
                  <ul className="text-sm text-muted space-y-0.5">
                    {recipe.ingredients.map((ing) => (
                      <li key={ing.id} dir="auto">
                        {ing.item_name}
                        {ing.quantity ? ` (${ing.quantity})` : ""}
                      </li>
                    ))}
                  </ul>
                  {recipe.instructions && (
                    <details className="text-sm">
                      <summary className="text-sage cursor-pointer select-none py-1">Instructions</summary>
                      <p dir="auto" className="text-muted whitespace-pre-wrap mt-1">{recipe.instructions}</p>
                    </details>
                  )}
                  <div className="flex gap-2 flex-wrap pt-1">
                    {shoppingLists.length > 0 && (
                      <button
                        onClick={() => openAddToList(recipe)}
                        className="min-h-10 px-3 text-sm rounded-xl bg-sage text-white font-medium hover:opacity-90 transition-all active:scale-95"
                      >
                        Add to Shopping List
                      </button>
                    )}
                    <button
                      onClick={() => openEdit(recipe)}
                      className="min-h-10 px-3 text-sm rounded-xl border-2 border-card-border hover:bg-sage/10 transition-all active:scale-95"
                    >
                      Edit
                    </button>
                  </div>
                </div>
              </details>
            ))}
          </div>
          {visibleRecipes.length === 0 && (
            <p className="text-sm text-muted">No recipe matches “{query}”.</p>
          )}
        </>
      )}

      {modal.mode !== "closed" && (
        <div
          className="fixed inset-0 bg-black/30 flex items-center justify-center z-50 p-4"
          onClick={() => setModal({ mode: "closed" })}
        >
          <div
            className="bg-card rounded-2xl p-5 w-full max-w-sm shadow-lg border-2 border-card-border space-y-3 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {(modal.mode === "new" || modal.mode === "edit") && (
              <>
                <h3 className="font-bold text-lg">
                  {modal.mode === "new" ? "New Recipe" : <>Edit — <bdi dir="auto">{modal.recipe.meal}</bdi></>}
                </h3>
                <div className="space-y-3">
                  {modal.mode === "new" && (
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Recipe name *"
                      autoFocus
                      dir="auto"
                      className={inputClass + " w-full"}
                    />
                  )}
                  {ingredientEditor}
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-muted block">
                      Instructions (optional)
                    </label>
                    <textarea
                      value={instructions}
                      onChange={(e) => setInstructions(e.target.value)}
                      placeholder="Step 1...&#10;Step 2..."
                      rows={4}
                      dir="auto"
                      className={inputClass + " w-full resize-y"}
                    />
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleSaveRecipe}
                      disabled={isPending}
                      className="px-4 py-2 rounded-xl bg-sage text-white text-sm font-medium hover:opacity-90 shadow-sm transition-all active:scale-95 disabled:opacity-50"
                    >
                      {isPending ? "Saving..." : "Save"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setModal({ mode: "closed" })}
                      className="px-4 py-2 rounded-xl border-2 border-card-border text-sm hover:bg-sage/10 transition-all active:scale-95"
                    >
                      Cancel
                    </button>
                    {modal.mode === "edit" && (
                      <form
                        className="ms-auto"
                        action={(fd) => {
                          startTransition(async () => {
                            await deleteRecipe(fd);
                            setModal({ mode: "closed" });
                          });
                        }}
                      >
                        <input type="hidden" name="meal" value={modal.recipe.meal} />
                        <button
                          type="submit"
                          className="px-4 py-2 rounded-xl border-2 border-rose/40 text-rose text-sm hover:bg-rose/10 transition-all active:scale-95"
                        >
                          Delete
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              </>
            )}

            {modal.mode === "add-to-list" && (
              <>
                <h3 className="font-bold text-lg">Add ingredients — <bdi dir="auto">{modal.recipe.meal}</bdi></h3>
                <div className="space-y-3">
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
                  {ingredientEditor}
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
              </>
            )}

            {modal.mode === "scan-url" && (
              <>
                <h3 className="font-bold text-lg">Scan Recipe from URL</h3>
                <div className="space-y-3">
                  <input
                    value={recipeUrl}
                    onChange={(e) => setRecipeUrl(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleUrlScan()}
                    placeholder="https://example.com/recipe"
                    autoFocus
                    disabled={isScanning}
                    className={inputClass + " w-full"}
                  />
                  {scanError && (
                    <p className="text-xs text-rose bg-rose/10 border-2 border-rose/20 rounded-xl px-3 py-2">
                      {scanError}
                    </p>
                  )}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleUrlScan}
                      disabled={isScanning || !recipeUrl.trim()}
                      className="px-4 py-2 rounded-xl bg-sage text-white text-sm font-medium hover:opacity-90 shadow-sm transition-all active:scale-95 disabled:opacity-50"
                    >
                      {isScanning ? "Reading page..." : "Scan"}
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
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
