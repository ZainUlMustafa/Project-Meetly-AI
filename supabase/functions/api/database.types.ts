import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type AnalysisInsights = {
  summary: string;
  decisions: Json[];
  action_items: Json[];
  topics: Json[];
};

type MeetingRow = {
  id: string;
  user_id: string | null;
  title: string;
  file_path: string;
  duration_seconds: number;
  speakers: string[];
  summary: string;
  decisions: Json;
  action_items: Json;
  topics: Json;
  created_at: string;
};

type ChunkRow = {
  id: string;
  meeting_id: string;
  chunk_index: number;
  start_time: number;
  end_time: number;
  speakers: string[];
  content: string;
  search_vector: string;
  embedding: string | null;
};

type SearchResult = Omit<ChunkRow, "search_vector" | "embedding"> & {
  similarity: number;
};

export type Database = {
  public: {
    Tables: {
      meetings: {
        Row: MeetingRow;
        Insert: {
          id?: string;
          user_id: string;
          title: string;
          file_path: string;
          duration_seconds?: number;
          speakers?: string[];
          summary?: string;
          decisions?: Json;
          action_items?: Json;
          topics?: Json;
          created_at?: string;
        };
        Update: Partial<Omit<MeetingRow, "id">>;
        Relationships: [];
      };
      transcript_chunks: {
        Row: ChunkRow;
        Insert: Omit<ChunkRow, "id" | "search_vector" | "embedding"> & {
          id?: string;
          embedding?: string | null;
        };
        Update: Partial<Omit<ChunkRow, "id" | "meeting_id">>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      search_transcript_chunks: {
        Args: {
          query_text: string;
          match_count?: number;
          filter_meeting_id?: string | null;
        };
        Returns: SearchResult[];
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

export type DatabaseClient = SupabaseClient<Database>;
