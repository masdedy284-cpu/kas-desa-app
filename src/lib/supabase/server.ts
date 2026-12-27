import { createClient, SupabaseClient } from "@supabase/supabase-js";

const DEFAULT_SUPABASE_URL = "https://qewpdcyozffxakttudro.supabase.co";
const DEFAULT_SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFld3BkY3lvemZmeGFrdHR1ZHJvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUwNDY5ODMsImV4cCI6MjExMDYyMjk4M30.QDKLVZ-Gb6DqzFOMxLSqJ2PRLGw5aueFKzXrGOxr7eo";

export type SupabaseKeyRole =
  | "missing"
  | "service_role"
  | "secret"
  | "anon"
  | "publishable"
  | "unknown";

export interface SupabaseServerClientInfo {
  client: SupabaseClient | null;
  isConfigured: boolean;
  hasServiceRoleKey: boolean;
  serviceKeyRole: SupabaseKeyRole;
  projectRefMismatch: boolean;
}

function cleanEnvValue(value: string | undefined): string {
  return (value || "").trim().replace(/^["']|["']$/g, "").trim();
}

function extractUrlProjectRef(url: string): string | null {
  try {
    const host = new URL(url).hostname;
    const match = host.match(/^([a-z0-9-]+)\.supabase\.co$/i);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

function inspectSupabaseKey(
  key: string,
  url: string
): { role: SupabaseKeyRole; projectRefMismatch: boolean } {
  if (!key) return { role: "missing", projectRefMismatch: false };
  if (key.startsWith("sb_secret_")) return { role: "secret", projectRefMismatch: false };
  if (key.startsWith("sb_publishable_")) return { role: "publishable", projectRefMismatch: false };

  const parts = key.split(".");
  if (parts.length === 3 && parts[1]) {
    try {
      const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
      const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
      const jsonStr =
        typeof Buffer !== "undefined"
          ? Buffer.from(padded, "base64").toString("utf8")
          : atob(padded);
      const payload = JSON.parse(jsonStr) as { role?: string; ref?: string };
      const urlRef = extractUrlProjectRef(url);
      const projectRefMismatch = Boolean(
        urlRef && payload.ref && payload.ref !== urlRef
      );

      if (payload.role === "service_role") {
        return { role: "service_role", projectRefMismatch };
      }
      if (payload.role === "anon") {
        return { role: "anon", projectRefMismatch };
      }
      return { role: "unknown", projectRefMismatch };
    } catch {
      return { role: "unknown", projectRefMismatch: false };
    }
  }

  return { role: "unknown", projectRefMismatch: false };
}

export function getSupabaseServerClient(): SupabaseServerClientInfo {
  const url =
    cleanEnvValue(process.env.SUPABASE_URL) ||
    cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_URL) ||
    DEFAULT_SUPABASE_URL;
  const serviceRoleKey = cleanEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY);
  const anonKey =
    cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) ||
    DEFAULT_SUPABASE_ANON_KEY;

  const activeKey = serviceRoleKey || anonKey;
  const isConfigured = Boolean(
    url &&
      activeKey &&
      !url.includes("your-project") &&
      !url.includes("proyek-anda") &&
      !activeKey.includes("your-anon-key")
  );

  const keyInfo = inspectSupabaseKey(serviceRoleKey, url);

  if (!isConfigured) {
    return {
      client: null,
      isConfigured: false,
      hasServiceRoleKey: false,
      serviceKeyRole: keyInfo.role,
      projectRefMismatch: keyInfo.projectRefMismatch,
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
    serviceKeyRole: keyInfo.role,
    projectRefMismatch: keyInfo.projectRefMismatch,
  };
}
