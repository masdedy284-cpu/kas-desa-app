import { AuthUser, UserRole } from "./types";

export const SESSION_COOKIE_NAME = "vdp_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days

interface SessionPayload extends AuthUser {
  exp: number;
}

const DEFAULT_SECRET = "kas-desa-vdp-default-session-secret-2026-change-in-prod";

function getAuthSecret(): string {
  return process.env.AUTH_SECRET || process.env.SESSION_SECRET || DEFAULT_SECRET;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (str.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function getHmacKey(usage: "sign" | "verify"): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(getAuthSecret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    [usage]
  );
}

/** Sign an AuthUser payload into an HMAC-SHA256 token. */
export async function createSessionToken(user: AuthUser): Promise<string> {
  const payload: SessionPayload = {
    ...user,
    exp: Date.now() + SESSION_MAX_AGE_SECONDS * 1000,
  };
  const encoder = new TextEncoder();
  const payloadB64 = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const key = await getHmacKey("sign");
  const sigBuffer = await crypto.subtle.sign("HMAC", key, encoder.encode(payloadB64));
  const sigB64 = toBase64Url(new Uint8Array(sigBuffer));
  return `${payloadB64}.${sigB64}`;
}

/** Verify and decode an HMAC-SHA256 session token. Returns null if invalid or expired. */
export async function verifySessionToken(token: string | undefined | null): Promise<AuthUser | null> {
  if (!token || !token.includes(".")) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  try {
    const encoder = new TextEncoder();
    const key = await getHmacKey("verify");
    const sigBytes = fromBase64Url(sigB64);
    const sigBuffer = sigBytes.buffer.slice(
      sigBytes.byteOffset,
      sigBytes.byteOffset + sigBytes.byteLength
    ) as ArrayBuffer;
    const isValid = await crypto.subtle.verify(
      "HMAC",
      key,
      sigBuffer,
      encoder.encode(payloadB64)
    );
    if (!isValid) return null;

    const jsonStr = new TextDecoder().decode(fromBase64Url(payloadB64));
    const parsed = JSON.parse(jsonStr) as Partial<SessionPayload>;
    if (
      typeof parsed.exp !== "number" ||
      parsed.exp <= Date.now() ||
      (parsed.role !== "bendahara" && parsed.role !== "warga") ||
      typeof parsed.username !== "string" ||
      typeof parsed.displayName !== "string"
    ) {
      return null;
    }

    return {
      username: parsed.username,
      role: parsed.role,
      displayName: parsed.displayName,
    };
  } catch {
    return null;
  }
}

function getConfiguredAccounts(): Array<{
  username: string;
  password: string;
  role: UserRole;
  displayName: string;
}> {
  return [
    {
      username: (process.env.BENDAHARA_USERNAME || "bendahara").trim(),
      password: process.env.BENDAHARA_PASSWORD || "bendahara123",
      role: "bendahara",
      displayName: "Bendahara Kas Sosial",
    },
    {
      username: (process.env.WARGA_USERNAME || "warga").trim(),
      password: process.env.WARGA_PASSWORD || "warga123",
      role: "warga",
      displayName: "Warga Villa Danupayan",
    },
  ];
}

/** Verify login credentials against configured Bendahara & Warga accounts. */
export function authenticateCredentials(
  username: string,
  password: string,
  expectedRole?: UserRole
): AuthUser | null {
  const normalizedUser = username.trim().toLowerCase();
  if (!normalizedUser || !password) return null;

  const accounts = getConfiguredAccounts();
  for (const acc of accounts) {
    if (expectedRole && acc.role !== expectedRole) continue;
    if (acc.username.toLowerCase() === normalizedUser && acc.password === password) {
      return {
        username: acc.username,
        role: acc.role,
        displayName: acc.displayName,
      };
    }
  }
  return null;
}

export function isUsingDefaultCredentials(): boolean {
  return !process.env.BENDAHARA_PASSWORD && !process.env.WARGA_PASSWORD;
}
