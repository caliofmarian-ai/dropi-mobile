import { z } from "zod";

export const GMAIL_ACCOUNT = "dropi.deliveries@gmail.com";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SEND_URL = `https://gmail.googleapis.com/gmail/v1/users/${encodeURIComponent(GMAIL_ACCOUNT)}/messages/send`;

export type GmailConfig = {
  mode: "gmail";
  from: string;
  clientId: string;
  clientSecret: string;
  refreshToken: string;
};

export type GmailMessage = { to: string; subject: string; html: string; logLabel: string };

export function resolveGmailConfig(env: Readonly<Record<string, string | undefined>>): GmailConfig | null {
  const clientId = env.GMAIL_CLIENT_ID?.trim();
  const clientSecret = env.GMAIL_CLIENT_SECRET?.trim();
  const refreshToken = env.GMAIL_REFRESH_TOKEN?.trim();
  if (!clientId || !clientSecret || !refreshToken) return null;
  return { mode: "gmail", from: `DROPi <${GMAIL_ACCOUNT}>`, clientId, clientSecret, refreshToken };
}

// RFC 2047 allows 75 characters per encoded word. Split only between Unicode characters.
function encodeSubject(subject: string): string {
  const words: string[] = [];
  let chunk = "";
  for (const char of subject) {
    if (Buffer.byteLength(chunk + char) > 45) {
      words.push(Buffer.from(chunk).toString("base64"));
      chunk = "";
    }
    chunk += char;
  }
  words.push(Buffer.from(chunk).toString("base64"));
  return words.map(word => `=?UTF-8?B?${word}?=`).join("\r\n ");
}

export function validGmailHeaders(input: GmailMessage): boolean {
  return z.email().safeParse(input.to).success && !/[\r\n]/.test(input.to) &&
    input.subject.length > 0 && !/[\r\n]/.test(input.subject);
}

function rawMessage(config: GmailConfig, input: GmailMessage): string | null {
  if (!validGmailHeaders(input)) return null;

  const body = Buffer.from(input.html, "utf8").toString("base64").match(/.{1,76}/g) ?? [];
  const mime = [
    `Date: ${new Date().toUTCString()}`, `From: ${config.from}`, `To: ${input.to}`,
    `Subject: ${encodeSubject(input.subject)}`, "MIME-Version: 1.0",
    'Content-Type: text/html; charset="UTF-8"', "Content-Transfer-Encoding: base64", "", ...body, "",
  ].join("\r\n");
  return Buffer.from(mime).toString("base64url");
}

// Share a refresh among concurrent sends and discard expired tokens before use.
let cached: { config: GmailConfig; token: Promise<{ value: string; expiresAt: number }> } | undefined;

async function refresh(config: GmailConfig) {
  const response = await fetch(TOKEN_URL, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(10_000),
    body: new URLSearchParams({ grant_type: "refresh_token", client_id: config.clientId,
      client_secret: config.clientSecret, refresh_token: config.refreshToken }),
  });
  if (!response.ok) throw new Error("refresh failed");
  const token = await response.json();
  if (typeof token.access_token !== "string" || !token.access_token || token.token_type !== "Bearer" ||
      !Number.isFinite(token.expires_in) || token.expires_in <= 0) throw new Error("invalid token response");
  return { value: token.access_token, expiresAt: Date.now() + token.expires_in * 1000 };
}

async function accessToken(config: GmailConfig): Promise<string> {
  const entry = cached;
  if (entry && entry.config.clientId === config.clientId && entry.config.clientSecret === config.clientSecret &&
      entry.config.refreshToken === config.refreshToken) {
    const token = await entry.token;
    if (token.expiresAt > Date.now() + 60_000) return token.value;
    // Another waiter may already have started replacing this expired token.
    if (cached !== entry) return accessToken(config);
  }
  const next = { config, token: refresh(config) };
  cached = next;
  try {
    return (await next.token).value;
  } catch (error) {
    if (cached === next) cached = undefined;
    throw error;
  }
}

export async function sendViaGmail(config: GmailConfig, message: GmailMessage): Promise<boolean> {
  const raw = rawMessage(config, message);
  if (!raw) return false;
  try {
    const token = await accessToken(config);
    const current = cached;
    const response = await fetch(SEND_URL, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(15_000),
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ raw }),
    });
    if (!response.ok) {
      if (response.status === 401 && cached === current) cached = undefined;
      console.error(`[MAIL] ${message.logLabel} failed via gmail: HTTP ${response.status}`);
      return false;
    }
    const result = await response.json();
    if (typeof result.id !== "string" || !result.id) return false;
    console.info(`[MAIL] ${message.logLabel} accepted by gmail`);
    return true;
  } catch {
    // An interrupted send may already have reached Gmail. Let the account flow handle a user-requested retry.
    console.error(`[MAIL] ${message.logLabel} failed via gmail: token or transport unavailable`);
    return false;
  }
}
