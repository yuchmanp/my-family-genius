import type { ChainId } from "@/lib/chains";
import type { FamilyMemberName, KidName } from "@/lib/family";

export interface Event {
  id: number;
  title: string;
  description: string | null;
  start_date: string;
  start_time: string | null;
  end_date: string | null;
  end_time: string | null;
  assignee: string | null;
  repeat: "none" | "daily" | "weekly" | "monthly" | "yearly";
  repeat_end_date: string | null;
  invitees: string[];
  external_emails: string[];
  created_at: string;
  updated_at: string;
}

export interface ShoppingList {
  id: number;
  name: string;
  assignee: string | null;
  created_at: string;
  updated_at: string;
}

export interface ShoppingItem {
  id: number;
  list_id: number;
  name: string;
  quantity: string | null;
  category: string | null;
  notes: string | null;
  product_code: string | null;
  checked: boolean;
  recipe: string | null;
  created_at: string;
}

export interface Chore {
  id: number;
  name: string;
  frequency: "daily" | "weekly" | "monthly";
  assignee: string | null;
  last_completed: string | null;
  created_at: string;
  updated_at: string;
}

export interface Project {
  id: number;
  name: string;
  status: "planned" | "in-progress" | "done";
  description: string | null;
  notes: string | null;
  due_date: string | null;
  assignee: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectTask {
  id: number;
  project_id: number;
  name: string;
  done: boolean;
  due_date: string | null;
  assignee: string | null;
  created_at: string;
}

export interface ChoreScheduleEntry {
  id: number;
  kid_name: KidName;
  chore_name: string;
  day_of_week: number; // 0=Sun, 6=Sat
  rotation_week: number; // 0..2, cycles every 3 weeks
  time_of_day: string | null;
  last_completed: string | null;
  created_at: string;
  updated_at: string;
}

export interface PushSubscription {
  id: number;
  member_name: FamilyMemberName;
  endpoint: string;
  p256dh: string;
  auth: string;
  created_at: string;
}

export interface MealPlanEntry {
  id: number;
  day_of_week: number; // 0=Sun, 6=Sat
  meal: string;
  created_at: string;
  updated_at: string;
}

export interface GoogleCalendarLink {
  id: number;
  member_name: string;
  ical_url: string;
  created_at: string;
}

export interface ItemCategory {
  id: number;
  name: string;
  category: string;
  created_at: string;
  updated_at: string;
}

export interface FamilyMember {
  id: number;
  email: string;
  name: string;
  role: "parent" | "kid";
  created_at: string;
}

export interface SchoolTest {
  id: number;
  kid_name: string;
  subject: string;
  test_date: string;
  notes: string | null;
  grade: string | null;
  created_at: string;
  updated_at: string;
}

export interface FamilyMessage {
  id: number;
  author: string;
  message: string;
  pinned: boolean;
  channel: "family" | "parents";
  created_at: string;
}

export interface MealIngredient {
  id: number;
  meal: string;
  item_name: string;
  quantity: string | null;
  created_at: string;
}

export interface RecipeInstructions {
  meal: string;
  instructions: string;
  created_at: string;
  updated_at: string;
}

export interface CalendarEntry {
  id: string;
  title: string;
  date: string;
  time: string | null;
  type: "event" | "project" | "task" | "google" | "test";
  source_id: number;
  repeat?: "none" | "daily" | "weekly" | "monthly" | "yearly";
  memberName?: string;
}

/** One branch's price for a product (from the search_products RPC or the page loader). */
export interface LinkedProductPrice {
  name: string;
  price: number;
  is_weighted: boolean;
  promo_description: string | null;
  promo_unit_price: number | null;
  promo_min_qty: number | null;
}

/** Prices for one linked product, keyed by storeKey ("chain:storeId"). Branches that don't sell it are missing. */
export type StorePrices = Record<string, LinkedProductPrice>;

/** Row returned by the search_products RPC. */
export interface ProductSearchResult {
  /** Value to store in shopping_items.product_code */
  link_code: string;
  name: string;
  manufacturer: string | null;
  is_weighted: boolean;
  prices: {
    chain: ChainId;
    store_id: string;
    price: number;
    promo_description: string | null;
    promo_unit_price: number | null;
    promo_min_qty: number | null;
  }[] | null;
}
