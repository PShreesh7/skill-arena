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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      ai_coach_messages: {
        Row: {
          content: string
          created_at: string
          id: string
          mode: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          id?: string
          mode?: string
          role: string
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          mode?: string
          role?: string
          user_id?: string
        }
        Relationships: []
      }
      assessment_questions: {
        Row: {
          code: string | null
          correct_index: number
          difficulty: string
          id: number
          options: NonNullable<Json>
          question: string
          topic: string
        }
        ComputedFields: never
        Insert: {
          code?: string | null
          correct_index: number
          difficulty: string
          id: number
          options: NonNullable<Json>
          question: string
          topic: string
        }
        Update: {
          code?: string | null
          correct_index?: number
          difficulty?: string
          id?: number
          options?: NonNullable<Json>
          question?: string
          topic?: string
        }
        Relationships: []
      }
      battle_invites: {
        Row: {
          created_at: string
          id: string
          receiver_code: string
          receiver_user_id: string | null
          room_id: string | null
          sender_id: string
          sender_username: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          receiver_code: string
          receiver_user_id?: string | null
          room_id?: string | null
          sender_id: string
          sender_username: string
          status?: string
        }
        Update: {
          created_at?: string
          id?: string
          receiver_code?: string
          receiver_user_id?: string | null
          room_id?: string | null
          sender_id?: string
          sender_username?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "battle_invites_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "battle_rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      battle_rooms: {
        Row: {
          created_at: string
          creator_id: string
          difficulty: string
          id: string
          is_private: boolean
          max_players: number
          name: string
          room_code: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          creator_id: string
          difficulty?: string
          id?: string
          is_private?: boolean
          max_players?: number
          name?: string
          room_code?: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          creator_id?: string
          difficulty?: string
          id?: string
          is_private?: boolean
          max_players?: number
          name?: string
          room_code?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      elo_history: {
        Row: {
          delta: number
          elo: number
          id: string
          match_id: string | null
          reason: string
          recorded_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          delta?: number
          elo: number
          id?: string
          match_id?: string | null
          reason?: string
          recorded_at?: string
          user_id: string
        }
        Update: {
          delta?: number
          elo?: number
          id?: string
          match_id?: string | null
          reason?: string
          recorded_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "elo_history_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_topics: {
        Row: {
          category: string
          description: string
          id: string
          name: string
          prerequisite_topic_id: string | null
          sort_order: number
          suggested_by_ai: boolean
        }
        ComputedFields: never
        Insert: {
          category: string
          description: string
          id: string
          name: string
          prerequisite_topic_id?: string | null
          sort_order?: number
          suggested_by_ai?: boolean
        }
        Update: {
          category?: string
          description?: string
          id?: string
          name?: string
          prerequisite_topic_id?: string | null
          sort_order?: number
          suggested_by_ai?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "learning_topics_prerequisite_topic_id_fkey"
            columns: ["prerequisite_topic_id"]
            isOneToOne: false
            referencedRelation: "learning_topics"
            referencedColumns: ["id"]
          },
        ]
      }
      match_abandonments: {
        Row: {
          created_at: string
          id: string
          match_type: string
          progress_percent: number
          reason: string
          session_key: string
          tokens_deducted: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          match_type?: string
          progress_percent?: number
          reason?: string
          session_key: string
          tokens_deducted?: number
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          match_type?: string
          progress_percent?: number
          reason?: string
          session_key?: string
          tokens_deducted?: number
          user_id?: string
        }
        Relationships: []
      }
      match_answer_keys: {
        Row: {
          correct_index: number
          match_id: string
          question_index: number
        }
        ComputedFields: never
        Insert: {
          correct_index: number
          match_id: string
          question_index: number
        }
        Update: {
          correct_index?: number
          match_id?: string
          question_index?: number
        }
        Relationships: [
          {
            foreignKeyName: "match_answer_keys_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      match_submissions: {
        Row: {
          answered_at: string
          id: string
          is_correct: boolean
          match_id: string
          points_awarded: number
          question_index: number
          selected_index: number
          time_remaining: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          answered_at?: string
          id?: string
          is_correct: boolean
          match_id: string
          points_awarded?: number
          question_index: number
          selected_index: number
          time_remaining?: number
          user_id: string
        }
        Update: {
          answered_at?: string
          id?: string
          is_correct?: boolean
          match_id?: string
          points_awarded?: number
          question_index?: number
          selected_index?: number
          time_remaining?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_submissions_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      matches: {
        Row: {
          completed_at: string | null
          created_at: string
          difficulty: string
          duration_seconds: number | null
          id: string
          is_ai_opponent: boolean
          match_type: string
          player1_correct: number
          player1_elo: number
          player1_elo_delta: number
          player1_finished_at: string | null
          player1_id: string
          player1_score: number
          player1_tokens_earned: number
          player1_username: string
          player2_correct: number
          player2_elo: number
          player2_elo_delta: number
          player2_finished_at: string | null
          player2_id: string | null
          player2_score: number
          player2_tokens_earned: number
          player2_username: string
          questions_public: NonNullable<Json>
          room_id: string | null
          status: string
          topic: string
          winner_id: string | null
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          difficulty?: string
          duration_seconds?: number | null
          id?: string
          is_ai_opponent?: boolean
          match_type?: string
          player1_correct?: number
          player1_elo?: number
          player1_elo_delta?: number
          player1_finished_at?: string | null
          player1_id: string
          player1_score?: number
          player1_tokens_earned?: number
          player1_username: string
          player2_correct?: number
          player2_elo?: number
          player2_elo_delta?: number
          player2_finished_at?: string | null
          player2_id?: string | null
          player2_score?: number
          player2_tokens_earned?: number
          player2_username: string
          questions_public?: NonNullable<Json>
          room_id?: string | null
          status?: string
          topic?: string
          winner_id?: string | null
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          difficulty?: string
          duration_seconds?: number | null
          id?: string
          is_ai_opponent?: boolean
          match_type?: string
          player1_correct?: number
          player1_elo?: number
          player1_elo_delta?: number
          player1_finished_at?: string | null
          player1_id?: string
          player1_score?: number
          player1_tokens_earned?: number
          player1_username?: string
          player2_correct?: number
          player2_elo?: number
          player2_elo_delta?: number
          player2_finished_at?: string | null
          player2_id?: string | null
          player2_score?: number
          player2_tokens_earned?: number
          player2_username?: string
          questions_public?: NonNullable<Json>
          room_id?: string | null
          status?: string
          topic?: string
          winner_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "matches_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "battle_rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      matchmaking_queue: {
        Row: {
          elo: number
          id: string
          joined_at: string
          user_id: string
          username: string
        }
        ComputedFields: never
        Insert: {
          elo?: number
          id?: string
          joined_at?: string
          user_id: string
          username: string
        }
        Update: {
          elo?: number
          id?: string
          joined_at?: string
          user_id?: string
          username?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          assessment_completed: boolean
          badges: string[]
          created_at: string
          elo: number
          id: string
          invite_code: string | null
          level: number
          losses: number
          streak: number
          tokens: number
          total_battles: number
          updated_at: string
          user_id: string
          username: string
          wins: number
          xp: number
        }
        ComputedFields: never
        Insert: {
          assessment_completed?: boolean
          badges?: string[]
          created_at?: string
          elo?: number
          id?: string
          invite_code?: string | null
          level?: number
          losses?: number
          streak?: number
          tokens?: number
          total_battles?: number
          updated_at?: string
          user_id: string
          username: string
          wins?: number
          xp?: number
        }
        Update: {
          assessment_completed?: boolean
          badges?: string[]
          created_at?: string
          elo?: number
          id?: string
          invite_code?: string | null
          level?: number
          losses?: number
          streak?: number
          tokens?: number
          total_battles?: number
          updated_at?: string
          user_id?: string
          username?: string
          wins?: number
          xp?: number
        }
        Relationships: []
      }
      room_participants: {
        Row: {
          elo: number
          id: string
          joined_at: string
          room_id: string
          user_id: string
          username: string
        }
        ComputedFields: never
        Insert: {
          elo?: number
          id?: string
          joined_at?: string
          room_id: string
          user_id: string
          username: string
        }
        Update: {
          elo?: number
          id?: string
          joined_at?: string
          room_id?: string
          user_id?: string
          username?: string
        }
        Relationships: [
          {
            foreignKeyName: "room_participants_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "battle_rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      shop_items: {
        Row: {
          badge_label: string | null
          category: string
          cost: number
          description: string
          icon_key: string
          id: string
          name: string
          rarity: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          badge_label?: string | null
          category: string
          cost: number
          description: string
          icon_key?: string
          id: string
          name: string
          rarity?: string
          sort_order?: number
        }
        Update: {
          badge_label?: string | null
          category?: string
          cost?: number
          description?: string
          icon_key?: string
          id?: string
          name?: string
          rarity?: string
          sort_order?: number
        }
        Relationships: []
      }
      tournament_participants: {
        Row: {
          elo: number
          id: string
          joined_at: string
          tournament_id: string
          user_id: string
          username: string
        }
        ComputedFields: never
        Insert: {
          elo?: number
          id?: string
          joined_at?: string
          tournament_id: string
          user_id: string
          username: string
        }
        Update: {
          elo?: number
          id?: string
          joined_at?: string
          tournament_id?: string
          user_id?: string
          username?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_participants_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      tournaments: {
        Row: {
          created_at: string
          creator_id: string
          current_players: number
          difficulty: string
          id: string
          max_players: number
          name: string
          prize_xp: number
          starts_at: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          creator_id: string
          current_players?: number
          difficulty?: string
          id?: string
          max_players?: number
          name: string
          prize_xp?: number
          starts_at?: string
          status?: string
        }
        Update: {
          created_at?: string
          creator_id?: string
          current_players?: number
          difficulty?: string
          id?: string
          max_players?: number
          name?: string
          prize_xp?: number
          starts_at?: string
          status?: string
        }
        Relationships: []
      }
      user_topic_progress: {
        Row: {
          attempts: number
          correct_answers: number
          last_practiced_at: string
          mastery: number
          status: string
          topic_id: string
          total_questions: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          correct_answers?: number
          last_practiced_at?: string
          mastery?: number
          status?: string
          topic_id: string
          total_questions?: number
          user_id: string
        }
        Update: {
          attempts?: number
          correct_answers?: number
          last_practiced_at?: string
          mastery?: number
          status?: string
          topic_id?: string
          total_questions?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_topic_progress_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "learning_topics"
            referencedColumns: ["id"]
          },
        ]
      }
      user_unlocks: {
        Row: {
          cost_paid: number
          equipped: boolean
          id: string
          item_id: string
          unlocked_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cost_paid: number
          equipped?: boolean
          id?: string
          item_id: string
          unlocked_at?: string
          user_id: string
        }
        Update: {
          cost_paid?: number
          equipped?: boolean
          id?: string
          item_id?: string
          unlocked_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_unlocks_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "shop_items"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      apply_abandon_penalty: {
        Args: {
          p_match_type?: string
          p_progress: number
          p_session_key: string
        }
        Returns: {
          progress_percent: number
          remaining_tokens: number
          tokens_deducted: number
        }[]
      }
      complete_assessment: {
        Args: { p_answers: number[] }
        Returns: {
          correct_count: number
          elo: number
          level: number
          total_count: number
        }[]
      }
      finalize_match_internal: {
        Args: { p_match_id: string }
        Returns: undefined
      }
      find_player_by_invite_code: {
        Args: { p_code: string }
        Returns: {
          elo: number
          invite_code: string
          username: string
        }[]
      }
      get_assessment_questions: {
        Args: Record<PropertyKey, never>
        Returns: {
          code: string
          difficulty: string
          id: number
          options: Json
          question: string
          topic: string
        }[]
      }
      equip_inventory_item: {
        Args: { p_equip?: boolean; p_item_id: string }
        Returns: {
          equipped: boolean
          item_id: string
        }[]
      }
      purchase_shop_item: {
        Args: { p_item_id: string }
        Returns: {
          cost_paid: number
          remaining_tokens: number
          unlocked_item_id: string
        }[]
      }
      record_learning_practice: {
        Args: { p_correct: number; p_topic_id: string; p_total: number }
        Returns: {
          mastery: number
          remaining_tokens: number
          status: string
          tokens_awarded: number
        }[]
      }
      respond_battle_invite: {
        Args: { p_action: string; p_invite_id: string }
        Returns: {
          room_id: string
          status: string
        }[]
      }
      send_battle_invite: {
        Args: { p_difficulty?: string; p_receiver_code: string }
        Returns: {
          invite_id: string
          room_code: string
          room_id: string
          target_username: string
        }[]
      }
      submit_match_answer: {
        Args: {
          p_match_id: string
          p_question_index: number
          p_selected_index: number
          p_time_remaining?: number
        }
        Returns: {
          completed: boolean
          correct_index: number
          is_correct: boolean
          my_score: number
          opponent_score: number
          points_awarded: number
        }[]
      }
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
