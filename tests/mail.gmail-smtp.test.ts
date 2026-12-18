import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveMailTransportConfig, sendPlatformEmail } from "../server/_core/mail";

const smtp = vi.hoisted(() => ({ createTransport: vi.fn(), sendMail: vi.fn(), fetch: vi.fn() }));
vi.mock("nodemailer", () => ({ createTransport: smtp.createTransport }));

const account = "dropi.deliveries@gmail.com";
const message = { to: "tester+one@example.test", subject: "DROPi verification", html: "<p>Verify</p>", logLabel: "verification email" };

describe("DROPi Gmail SMTP", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("MAIL_PROVIDER", "gmail_smtp");
    vi.stubEnv("SMTP_USER", ` ${account.toUpperCase()} `);
    vi.stubEnv("GMAIL_APP_PASSWORD", "aaaa bbbb cccc dddd");
    vi.stubEnv("RESEND_API_KEY", "other-provider-fixture");
    vi.stubEnv("RESEND_FROM", "noreply@example.test");
    vi.stubEnv("SMTP_HOST", "other.example.test");
    vi.stubEnv("SMTP_PORT", "25");
    vi.stubEnv("SMTP_FROM", "someone@example.test");
    vi.stubGlobal("fetch", smtp.fetch);
    smtp.createTransport.mockReturnValue({ sendMail: smtp.sendMail });
    smtp.sendMail.mockResolvedValue({ accepted: [message.to] });
  });

  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it("pins the sender, one recipient and implicit TLS to Gmail", async () => {
    expect(await sendPlatformEmail(message)).toBe(true);
    expect(smtp.createTransport).toHaveBeenCalledWith(expect.objectContaining({
      host: "smtp.gmail.com", port: 465, secure: true,
      tls: { servername: "smtp.gmail.com", minVersion: "TLSv1.2", rejectUnauthorized: true },
      auth: { user: account, pass: "aaaabbbbccccdddd" },
      dnsTimeout: 5000, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000,
      disableFileAccess: true, disableUrlAccess: true,
    }));
    expect(smtp.sendMail).toHaveBeenCalledWith({ from: { name: "DROPi", address: account }, to: { name: "", address: message.to }, subject: message.subject, html: message.html });
    expect(smtp.fetch).not.toHaveBeenCalled();
  });

  it.each([["SMTP_USER", "someone@gmail.com"], ["SMTP_USER", ""], ["GMAIL_APP_PASSWORD", " "]])("requires the approved credentials (%s)", async (key, value) => {
    vi.stubEnv(key, value);
    expect(resolveMailTransportConfig()).toBeNull();
    expect(await sendPlatformEmail(message)).toBe(false);
    expect(smtp.createTransport).not.toHaveBeenCalled();
    expect(smtp.fetch).not.toHaveBeenCalled();
  });

  it.each([{ to: "a@example.com,b@example.com" }, { to: "a@example.com\r\nBcc: other@example.com" }, { subject: "oops\nCc: other@example.com" }])("rejects address lists and injected headers", async (fields) => {
    expect(await sendPlatformEmail({ ...message, ...fields })).toBe(false);
    expect(smtp.createTransport).not.toHaveBeenCalled();
  });

  it.each([[], ["other@example.com"], [message.to, "a@example.com"]])("requires delivery acceptance for the sole intended recipient", async (...accepted) => {
    smtp.sendMail.mockResolvedValue({ accepted });
    expect(await sendPlatformEmail(message)).toBe(false);
  });

  it("logs a safe category and never sends again after an ambiguous failure", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    smtp.sendMail.mockRejectedValue(Object.assign(new Error("private-SMTP-body"), { code: "EAUTH" }));
    expect(await sendPlatformEmail(message)).toBe(false);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith("[MAIL] verification email failed via gmail_smtp: category=EAUTH");
    expect(smtp.sendMail).toHaveBeenCalledTimes(1);
    expect(smtp.fetch).not.toHaveBeenCalled();
  });
});
