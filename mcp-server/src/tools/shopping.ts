import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { getSupabase } from "../supabase-client.js";

export function registerShoppingTools(server: McpServer) {
  server.registerTool(
    "list_shopping_lists",
    {
      title: "List shopping lists",
      description: "List all shopping lists (id + name).",
      inputSchema: {},
    },
    async () => {
      const supabase = await getSupabase();
      const { data, error } = await supabase
        .from("shopping_lists")
        .select("id, name, created_at")
        .order("created_at", { ascending: false });
      if (error) throw new Error(error.message);
      return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
    }
  );

  server.registerTool(
    "list_shopping_items",
    {
      title: "List items on a shopping list",
      description: "List items on one shopping list, unchecked first.",
      inputSchema: {
        list_id: z.number().int().positive(),
      },
    },
    async ({ list_id }) => {
      const supabase = await getSupabase();
      const { data, error } = await supabase
        .from("shopping_items")
        .select("id, name, quantity, category, checked, notes")
        .eq("list_id", list_id)
        .order("checked", { ascending: true })
        .order("category", { ascending: true });
      if (error) throw new Error(error.message);
      return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
    }
  );

  server.registerTool(
    "add_shopping_item",
    {
      title: "Add a shopping-list item",
      description:
        "Add an item to a shopping list. If category is omitted, it's auto-filled from any prior item with the same name (item_categories), same behavior as the app's UI.",
      inputSchema: {
        list_id: z.number().int().positive(),
        name: z.string().min(1),
        quantity: z.string().optional(),
        category: z.string().optional(),
        notes: z.string().optional(),
      },
    },
    async ({ list_id, name, quantity, category, notes }) => {
      const supabase = await getSupabase();
      let resolvedCategory = category ?? null;

      if (!resolvedCategory) {
        const { data: prev } = await supabase
          .from("item_categories")
          .select("category")
          .eq("name", name.toLowerCase())
          .single();
        if (prev?.category) resolvedCategory = prev.category;
      }

      const { data, error } = await supabase
        .from("shopping_items")
        .insert({
          list_id,
          name,
          quantity: quantity ?? null,
          category: resolvedCategory,
          notes: notes ?? null,
        })
        .select()
        .single();
      if (error) throw new Error(error.message);

      if (resolvedCategory) {
        await supabase
          .from("item_categories")
          .upsert({ name: name.toLowerCase(), category: resolvedCategory }, { onConflict: "name" });
      }

      return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
    }
  );

  server.registerTool(
    "toggle_shopping_item",
    {
      title: "Check/uncheck a shopping-list item",
      description: "Set a shopping item's checked state.",
      inputSchema: {
        id: z.number().int().positive(),
        checked: z.boolean(),
      },
    },
    async ({ id, checked }) => {
      const supabase = await getSupabase();
      const { data, error } = await supabase
        .from("shopping_items")
        .update({ checked })
        .eq("id", id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
    }
  );
}
