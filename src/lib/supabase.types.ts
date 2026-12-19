export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      allowed_emails: {
        Row: {
          email: string
        }
        Insert: {
          email: string
        }
        Update: {
          email?: string
        }
        Relationships: []
      }
      chore_schedule: {
        Row: {
          chore_name: string
          created_at: string | null
          day_of_week: number
          id: number
          kid_name: string
          last_completed: string | null
          rotation_week: number
          time_of_day: string | null
          updated_at: string | null
        }
        Insert: {
          chore_name: string
          created_at?: string | null
          day_of_week: number
          id?: never
          kid_name: string
          last_completed?: string | null
          rotation_week?: number
          time_of_day?: string | null
          updated_at?: string | null
        }
        Update: {
          chore_name?: string
          created_at?: string | null
          day_of_week?: number
          id?: never
          kid_name?: string
          last_completed?: string | null
          rotation_week?: number
          time_of_day?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      chores: {
        Row: {
          assignee: string | null
          created_at: string | null
          frequency: string
          id: number
          last_completed: string | null
          name: string
          updated_at: string | null
        }
        Insert: {
          assignee?: string | null
          created_at?: string | null
          frequency: string
          id?: never
          last_completed?: string | null
          name: string
          updated_at?: string | null
        }
        Update: {
          assignee?: string | null
          created_at?: string | null
          frequency?: string
          id?: never
          last_completed?: string | null
          name?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      events: {
        Row: {
          assignee: string | null
          created_at: string | null
          description: string | null
          end_date: string | null
          end_time: string | null
          external_emails: string[] | null
          id: number
          invitees: string[] | null
          repeat: string | null
          repeat_end_date: string | null
          start_date: string
          start_time: string | null
          title: string
          updated_at: string | null
        }
        Insert: {
          assignee?: string | null
          created_at?: string | null
          description?: string | null
          end_date?: string | null
          end_time?: string | null
          external_emails?: string[] | null
          id?: never
          invitees?: string[] | null
          repeat?: string | null
          repeat_end_date?: string | null
          start_date: string
          start_time?: string | null
          title: string
          updated_at?: string | null
        }
        Update: {
          assignee?: string | null
          created_at?: string | null
          description?: string | null
          end_date?: string | null
          end_time?: string | null
          external_emails?: string[] | null
          id?: never
          invitees?: string[] | null
          repeat?: string | null
          repeat_end_date?: string | null
          start_date?: string
          start_time?: string | null
          title?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      family_members: {
        Row: {
          created_at: string | null
          email: string
          id: number
          name: string
          role: string
        }
        Insert: {
          created_at?: string | null
          email: string
          id?: number
          name: string
          role: string
        }
        Update: {
          created_at?: string | null
          email?: string
          id?: number
          name?: string
          role?: string
        }
        Relationships: []
      }
      family_messages: {
        Row: {
          author: string
          channel: string
          created_at: string | null
          id: number
          message: string
          pinned: boolean | null
        }
        Insert: {
          author: string
          channel?: string
          created_at?: string | null
          id?: never
          message: string
          pinned?: boolean | null
        }
        Update: {
          author?: string
          channel?: string
          created_at?: string | null
          id?: never
          message?: string
          pinned?: boolean | null
        }
        Relationships: []
      }
      google_calendar_links: {
        Row: {
          created_at: string | null
          ical_url: string
          id: number
          member_name: string
        }
        Insert: {
          created_at?: string | null
          ical_url: string
          id?: never
          member_name: string
        }
        Update: {
          created_at?: string | null
          ical_url?: string
          id?: never
          member_name?: string
        }
        Relationships: []
      }
      item_categories: {
        Row: {
          category: string
          created_at: string | null
          id: number
          name: string
          updated_at: string | null
        }
        Insert: {
          category: string
          created_at?: string | null
          id?: number
          name: string
          updated_at?: string | null
        }
        Update: {
          category?: string
          created_at?: string | null
          id?: number
          name?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      meal_ingredients: {
        Row: {
          created_at: string | null
          id: number
          item_name: string
          meal: string
          quantity: string | null
        }
        Insert: {
          created_at?: string | null
          id?: never
          item_name: string
          meal: string
          quantity?: string | null
        }
        Update: {
          created_at?: string | null
          id?: never
          item_name?: string
          meal?: string
          quantity?: string | null
        }
        Relationships: []
      }
      meal_plan: {
        Row: {
          created_at: string | null
          day_of_week: number
          id: number
          meal: string
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          day_of_week: number
          id?: never
          meal: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          day_of_week?: number
          id?: never
          meal?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      project_tasks: {
        Row: {
          assignee: string | null
          created_at: string | null
          done: boolean | null
          due_date: string | null
          id: number
          name: string
          project_id: number
        }
        Insert: {
          assignee?: string | null
          created_at?: string | null
          done?: boolean | null
          due_date?: string | null
          id?: never
          name: string
          project_id: number
        }
        Update: {
          assignee?: string | null
          created_at?: string | null
          done?: boolean | null
          due_date?: string | null
          id?: never
          name?: string
          project_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "project_tasks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          assignee: string | null
          created_at: string | null
          description: string | null
          due_date: string | null
          id: number
          name: string
          notes: string | null
          status: string
          updated_at: string | null
        }
        Insert: {
          assignee?: string | null
          created_at?: string | null
          description?: string | null
          due_date?: string | null
          id?: never
          name: string
          notes?: string | null
          status?: string
          updated_at?: string | null
        }
        Update: {
          assignee?: string | null
          created_at?: string | null
          description?: string | null
          due_date?: string | null
          id?: never
          name?: string
          notes?: string | null
          status?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string | null
          endpoint: string
          id: number
          member_name: string
          p256dh: string
        }
        Insert: {
          auth: string
          created_at?: string | null
          endpoint: string
          id?: never
          member_name: string
          p256dh: string
        }
        Update: {
          auth?: string
          created_at?: string | null
          endpoint?: string
          id?: never
          member_name?: string
          p256dh?: string
        }
        Relationships: []
      }
      school_tests: {
        Row: {
          created_at: string | null
          grade: string | null
          id: number
          kid_name: string
          notes: string | null
          subject: string
          test_date: string
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          grade?: string | null
          id?: number
          kid_name: string
          notes?: string | null
          subject: string
          test_date: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          grade?: string | null
          id?: number
          kid_name?: string
          notes?: string | null
          subject?: string
          test_date?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      shopping_items: {
        Row: {
          category: string | null
          checked: boolean | null
          created_at: string | null
          id: number
          list_id: number
          name: string
          notes: string | null
          quantity: string | null
          recipe: string | null
        }
        Insert: {
          category?: string | null
          checked?: boolean | null
          created_at?: string | null
          id?: never
          list_id: number
          name: string
          notes?: string | null
          quantity?: string | null
          recipe?: string | null
        }
        Update: {
          category?: string | null
          checked?: boolean | null
          created_at?: string | null
          id?: never
          list_id?: number
          name?: string
          notes?: string | null
          quantity?: string | null
          recipe?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shopping_items_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "shopping_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      shopping_lists: {
        Row: {
          assignee: string | null
          created_at: string | null
          id: number
          name: string
          updated_at: string | null
        }
        Insert: {
          assignee?: string | null
          created_at?: string | null
          id?: never
          name: string
          updated_at?: string | null
        }
        Update: {
          assignee?: string | null
          created_at?: string | null
          id?: never
          name?: string
          updated_at?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      current_member_name: { Args: never; Returns: string }
      is_allowed_user: { Args: never; Returns: boolean }
      is_parent: { Args: never; Returns: boolean }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
