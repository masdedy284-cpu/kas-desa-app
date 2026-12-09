import { createClient, SupabaseClient } from "@supabase/supabase-js";

const DEFAULT_SUPABASE_URL = "https://qewpdcyozffxakttudro.supabase.co";
const DEFAULT_SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFld3BkY3lvemZmeGFrdHR1ZHJvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUwNDY5ODMsImV4cCI6MjExMDYyMjk4M30.QDKLVZ-Gb6DqzFOMxLSqJ2PRLGw5aueFKzXrGOxr7eo";

export interface SupabaseServerClientInfo {
  client: SupabaseClient | null;
  isConfigured: boolean;
  hasServiceRoleKey: boolean;
}

export function getSupabaseServerClient(): SupabaseServerClientInfo {
  const url = (
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    DEFAULT_SUPABASE_URL
  ).trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || "";
  const anonKey = (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || DEFAULT_SUPABASE_ANON_KEY
  ).trim();

  const activeKey = serviceRoleKey || anonKey;
  const isConfigured = Boolean(
    url &&
      activeKey &&
      !url.includes("your-project") &&
      !url.includes("proyek-anda") &&
      !activeKey.includes("your-anon-key")
  );

  if (!isConfigured) {
    return {
      client: null,
      isConfigured: false,
      hasServiceRoleKey: false,
    };
  }

  const client = createClient(url, activeKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  return {
    client,
    isConfigured: true,
    hasServiceRoleKey: Boolean(serviceRoleKey),
  };
}
