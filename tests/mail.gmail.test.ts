import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mail = { to: "tester+unique@example.com", subject: "DROPi — Confirmă 📦", html: "<p>Cod de test</p>", logLabel: "verification email" };
const googleToken = { access_token: "access-fixture", token_type: "Bearer", expires_in: 3600 };
const reply = (data: unknown, status = 200) => Response.json(data, { status });
let send: typeof import("../server/_core/mail").sendPlatformEmail;
let resolve: typeof import("../server/_core/mail").resolveMailTransportConfig;
const http = vi.fn();

beforeEach(async () => {
  vi.resetModules();
  vi.stubGlobal("fetch", http.mockReset());
  vi.stubEnv("MAIL_PROVIDER", "gmail");
  vi.stubEnv("GMAIL_CLIENT_ID", "client-fixture");
  vi.stubEnv("GMAIL_CLIENT_SECRET", "secret-fixture");
  vi.stubEnv("GMAIL_REFRESH_TOKEN", "refresh-fixture");
  vi.stubEnv("RESEND_API_KEY", "configured-resend");
  vi.stubEnv("RESEND_FROM", "dropi@example.com");
  ({ sendPlatformEmail: send, resolveMailTransportConfig: resolve } = await import("../server/_core/mail"));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("DROPi Gmail HTTPS transport", () => {
  it.each(["GMAIL_CLIENT_ID", "GMAIL_CLIENT_SECRET", "GMAIL_REFRESH_TOKEN"])("requires %s when Gmail was selected", async key => {
    vi.stubEnv(key, "");
    expect(resolve()).toBeNull();
    expect(await send(mail)).toBe(false);
    expect(http).not.toHaveBeenCalled();
  });

  it("rejects an unknown provider without sending", async () => {
    vi.stubEnv("MAIL_PROVIDER", "other");
    expect(await send(mail)).toBe(false);
    expect(http).not.toHaveBeenCalled();
  });

  it("delivers a single UTF-8 MIME message to the exact recipient using the pinned account", async () => {
    http.mockResolvedValueOnce(reply(googleToken)).mockResolvedValueOnce(reply({ id: "sent-fixture" }));
    expect(await send(mail)).toBe(true);
    const [[authUrl, auth], [sendUrl, sendOpts]] = http.mock.calls;
    expect(authUrl).toBe("https://oauth2.googleapis.com/token");
    expect(Object.fromEntries(auth.body)).toEqual({ grant_type: "refresh_token", client_id: "client-fixture", client_secret: "secret-fixture", refresh_token: "refresh-fixture" });
    expect(sendUrl).toBe("https://gmail.googleapis.com/gmail/v1/users/dropi.deliveries%40gmail.com/messages/send");
    expect(sendOpts.headers.Authorization).toBe("Bearer access-fixture");
    const { raw } = JSON.parse(sendOpts.body);
    expect(raw).toMatch(/^[a-zA-Z0-9_-]+$/);
    const [headers, body] = Buffer.from(raw, "base64url").toString().split("\r\n\r\n");
    expect(headers).toContain("From: DROPi <dropi.deliveries@gmail.com>\r\n");
    expect(headers).toContain(`To: ${mail.to}\r\n`);
    expect(headers).toContain(`Subject: =?UTF-8?B?${Buffer.from(mail.subject).toString("base64")}?=`);
    expect(Buffer.from(body, "base64").toString()).toBe(mail.html);
  });

  it.each([{ to: "tester@example.com\r\nBcc: other@example.net" }, { to: "a@example.com,b@example.com" }, { subject: "Hi\nCc: other@example.net" }])("rejects invalid headers before requesting a token", async changed => {
    expect(await send({ ...mail, ...changed })).toBe(false);
    expect(http).not.toHaveBeenCalled();
  });

  it("shares one token refresh between overlapping sends", async () => {
    http.mockResolvedValueOnce(reply(googleToken)).mockImplementation(async () => reply({ id: "sent" }));
    expect(await Promise.all([send(mail), send(mail)])).toEqual([true, true]);
    expect(http.mock.calls.filter(([url]) => url.includes("/token"))).toHaveLength(1);
  });

  it("redacts OAuth errors, permits a later retry, and never tries the other configured provider", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    http.mockResolvedValueOnce(reply({ error_description: "private-failure-fixture" }, 400));
    expect(await send(mail)).toBe(false);
    http.mockResolvedValueOnce(reply(googleToken)).mockResolvedValueOnce(reply({ id: "sent" }));
    expect(await send(mail)).toBe(true);
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/private-failure|secret-fixture|refresh-fixture|tester\+/);
    expect(http.mock.calls.some(([url]) => url.includes("resend"))).toBe(false);
  });

  it.each([401, 403, 429, 503])("propagates Gmail HTTP %i with no automatic replay", async status => {
    http.mockResolvedValueOnce(reply(googleToken)).mockResolvedValueOnce(reply({ error: "private" }, status));
    expect(await send(mail)).toBe(false);
    expect(http).toHaveBeenCalledTimes(2);
  });

  it("requires a Gmail message ID to report acceptance", async () => {
    http.mockResolvedValueOnce(reply(googleToken)).mockResolvedValueOnce(reply({}));
    expect(await send(mail)).toBe(false);
  });
});
