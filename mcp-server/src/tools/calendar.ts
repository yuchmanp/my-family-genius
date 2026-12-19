import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { getSupabase } from "../supabase-client.js";
import { israelToday } from "../israel-time.js";

export function registerCalendarTools(server: McpServer) {
  server.registerTool(
    "list_upcoming_events",
    {
      title: "List upcoming calendar events",
      description: "List events starting today (Israel local date) through the given number of days ahead.",
      inputSchema: {
        days_ahead: z.number().int().min(1).max(90).default(14),
      },
    },
    async ({ days_ahead }) => {
      const supabase = await getSupabase();
      const { dateStr: today } = israelToday();
      const until = new Date(Date.parse(today + "T00:00:00Z") + days_ahead * 86400000)
        .toISOString()
        .slice(0, 10);

      const { data, error } = await supabase
        .from("events")
        .select("id, title, description, start_date, start_time, end_date, end_time")
        .gte("start_date", today)
        .lte("start_date", until)
        .order("start_date", { ascending: true })
        .order("start_time", { ascending: true, nullsFirst: false });
      if (error) throw new Error(error.message);

      return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
    }
  );

  server.registerTool(
    "add_event",
    {
      title: "Add a calendar event",
      description:
        "Add a simple calendar event. Does not handle invitees or external-email invites — use the app UI for those.",
      inputSchema: {
        title: z.string().min(1),
        start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD"),
        start_time: z.string().regex(/^\d{2}:\d{2}$/).optional(),
        end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD").optional(),
        end_time: z.string().regex(/^\d{2}:\d{2}$/).optional(),
        description: z.string().optional(),
      },
    },
    async ({ title, start_date, start_time, end_date, end_time, description }) => {
      const supabase = await getSupabase();
      const { data, error } = await supabase
        .from("events")
        .insert({
          title,
          start_date,
          start_time: start_time ?? null,
          end_date: end_date ?? null,
          end_time: end_time ?? null,
          description: description ?? null,
        })
        .select()
        .single();
      if (error) throw new Error(error.message);

      return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
    }
  );
}
