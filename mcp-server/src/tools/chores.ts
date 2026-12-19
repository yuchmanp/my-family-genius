import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { getSupabase } from "../supabase-client.js";
import { israelToday } from "../israel-time.js";
import { rotationWeekForDate } from "../chore-rotation.js";

export function registerChoreTools(server: McpServer) {
  server.registerTool(
    "list_chores_today",
    {
      title: "List today's chores",
      description:
        "List the kids' chore-schedule entries due today (Israel local date), rotation-aware. Optionally filter to one kid.",
      inputSchema: {
        kid_name: z.enum(["Kid1", "Kid2", "Kid3"]).optional(),
      },
    },
    async ({ kid_name }) => {
      const supabase = await getSupabase();
      const { dateStr, dayOfWeek } = israelToday();
      const rotationWeek = rotationWeekForDate(dateStr);

      let query = supabase
        .from("chore_schedule")
        .select("id, kid_name, chore_name, time_of_day, last_completed")
        .eq("day_of_week", dayOfWeek)
        .eq("rotation_week", rotationWeek)
        .order("time_of_day", { ascending: true, nullsFirst: false });

      if (kid_name) query = query.eq("kid_name", kid_name);

      const { data, error } = await query;
      if (error) throw new Error(error.message);

      return {
        content: [{ type: "text", text: JSON.stringify({ date: dateStr, rotationWeek, entries: data }, null, 2) }],
      };
    }
  );

  server.registerTool(
    "complete_chore_schedule_entry",
    {
      title: "Mark a chore-schedule entry complete",
      description:
        "Mark one chore_schedule row (from list_chores_today) as completed now. Attribution (kid/chore name) is read back from the DB row, never trusted from the caller.",
      inputSchema: {
        id: z.number().int().positive(),
      },
    },
    async ({ id }) => {
      const supabase = await getSupabase();
      const { data, error } = await supabase
        .from("chore_schedule")
        .update({ last_completed: new Date().toISOString() })
        .eq("id", id)
        .select("kid_name, chore_name, last_completed")
        .single();

      if (error) throw new Error(error.message);

      return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
    }
  );
}
