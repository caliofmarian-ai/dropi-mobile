import { resolveGmailConfig, sendViaGmail, type GmailConfig } from "./gmail-mail";
import { resolveGmailSmtpConfig, sendViaGmailSmtp, type GmailSmtpConfig } from "./gmail-smtp";

type MailEnv = Readonly<Record<string, string | undefined>>;

type MailTransportConfig = GmailConfig | GmailSmtpConfig | {
  mode: "resend";
  from: string;
  apiKey: string;
};

const RESEND_EMAIL_API_URL = "https://api.resend.com/emails";

export function maskEmail(email: string): string {
  const [localPart = "", domain = ""] = email.split("@");
  if (!localPart || !domain) return "***";
  if (localPart.length <= 2) return `${localPart[0] ?? "*"}***@${domain}`;
  return `${localPart.slice(0, 2)}***@${domain}`;
}

export function resolveMailTransportConfig(
  env: MailEnv = process.env,
): MailTransportConfig | null {
  const provider = env.MAIL_PROVIDER?.trim() || "resend";
  if (provider === "gmail_smtp") return resolveGmailSmtpConfig(env);
  if (provider === "gmail") return resolveGmailConfig(env);
  if (provider !== "resend") return null;

  const apiKey = env.RESEND_API_KEY?.trim() || "";
  const from = env.RESEND_FROM?.trim() || "";

  if (!apiKey || !from) return null;

  return { mode: "resend", from, apiKey };
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

/**
 * Canonical branded password-recovery email.
 *
 * The authentication flow still owns code generation and the 15-minute expiry.
 * This function is presentation only. Social icons are intentionally not links
 * until the official Facebook, TikTok, and Telegram destinations are approved.
 */
export function renderPasswordRecoveryEmail(innerHtml: string): string {
  const resetCode = innerHtml.match(/\b\d{6}\b/)?.[0];
  if (!resetCode) return innerHtml;

  const safeCode = escapeHtml(resetCode);
  const recoveryAccount = innerHtml.match(/data-dropi-recovery-account="([a-z0-9._-]+)"/i)?.[1];
  const safeRecoveryAccount = recoveryAccount ? escapeHtml(recoveryAccount) : null;

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="color-scheme" content="light" />
    <title>DROPi Password Reset</title>
  </head>
  <body style="margin:0;padding:0;background:#F5F7FB;font-family:Arial,Helvetica,sans-serif;color:#172033;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">
      Your DROPi password reset code is ${safeCode}. It expires in 15 minutes.
    </div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;background:#F5F7FB;">
      <tr>
        <td align="center" style="padding:28px 14px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:620px;background:#FFFFFF;border-radius:18px;overflow:hidden;border:1px solid #E8ECF4;box-shadow:0 12px 34px rgba(26,44,82,0.10);">
            <tr>
              <td align="center" style="padding:34px 30px 18px;">
                <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="display:inline-table;vertical-align:middle;margin-right:10px;">
                  <tr>
                    <td style="width:11px;height:11px;border:2px solid #075FD8;border-radius:50%;font-size:0;line-height:0;">&nbsp;</td>
                    <td style="width:8px;border-top:2px solid #075FD8;font-size:0;line-height:0;">&nbsp;</td>
                    <td rowspan="2" style="width:27px;height:16px;background:#075FD8;border-radius:9px;text-align:center;vertical-align:middle;"><span style="display:inline-block;width:7px;height:7px;background:#DCEBFF;border-radius:50%;font-size:0;line-height:0;">&nbsp;</span></td>
                    <td style="width:8px;border-top:2px solid #075FD8;font-size:0;line-height:0;">&nbsp;</td>
                    <td style="width:11px;height:11px;border:2px solid #075FD8;border-radius:50%;font-size:0;line-height:0;">&nbsp;</td>
                  </tr>
                  <tr>
                    <td style="width:11px;height:11px;border:2px solid #075FD8;border-radius:50%;font-size:0;line-height:0;">&nbsp;</td>
                    <td style="width:8px;border-top:2px solid #075FD8;font-size:0;line-height:0;">&nbsp;</td>
                    <td style="width:8px;border-top:2px solid #075FD8;font-size:0;line-height:0;">&nbsp;</td>
                    <td style="width:11px;height:11px;border:2px solid #075FD8;border-radius:50%;font-size:0;line-height:0;">&nbsp;</td>
                  </tr>
                </table>
                <span style="display:inline-block;vertical-align:middle;color:#075FD8;font-size:44px;line-height:48px;font-weight:800;letter-spacing:-2px;">DROPi</span>
                <div style="margin-top:7px;color:#697386;font-size:14px;line-height:20px;">Logistics Platform</div>
              </td>
            </tr>
            <tr><td style="padding:6px 42px 0;"><div style="height:1px;background:#E8ECF4;line-height:1px;font-size:1px;">&nbsp;</div></td></tr>
            <tr>
              <td align="center" style="padding:28px 38px 4px;">
                <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto 14px;"><tr><td align="center" style="width:54px;height:54px;border-radius:15px;background:#EAF2FF;border:1px solid #D5E5FF;color:#075FD8;font-size:26px;line-height:54px;">&#128274;</td></tr></table>
                <div style="font-size:25px;line-height:32px;font-weight:700;color:#1D2638;">Password Reset Request</div>
                <p style="margin:13px auto 0;max-width:470px;color:#6A7487;font-size:14px;line-height:22px;">We received a request to reset your DROPi account password.<br />Use the verification code below to continue.</p>
                ${safeRecoveryAccount ? `<div style="margin-top:12px;color:#39465B;font-size:13px;line-height:20px;">Account: <strong>${safeRecoveryAccount}</strong></div>` : ""}
              </td>
            </tr>
            <tr>
              <td align="center" style="padding:21px 36px 0;">
                <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto;background:#EFF5FF;border:1px solid #D8E7FF;border-radius:14px;"><tr><td style="padding:18px 28px;text-align:center;"><div style="color:#075FD8;font-size:34px;line-height:40px;font-weight:800;letter-spacing:9px;">${safeCode}</div></td></tr></table>
                <div style="margin-top:11px;color:#7A8495;font-size:12px;line-height:18px;">This code expires in <strong>15 minutes</strong>.</div>
              </td>
            </tr>
            <tr>
              <td style="padding:24px 38px 0;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;background:#F3F7FC;border-radius:12px;"><tr><td style="padding:16px 18px;color:#5C687B;font-size:12px;line-height:19px;"><strong style="color:#39465B;">&#128274; Security notice</strong><br />If you did not request a password reset, you can safely ignore this email. Your password will remain unchanged.</td></tr></table>
              </td>
            </tr>
            <tr><td align="center" style="padding:25px 38px 7px;color:#5D687A;font-size:12px;line-height:19px;">For your security, never share this verification code with anyone.<br />DROPi will never ask you for your password or recovery code by email.</td></tr>
            <tr><td style="padding:18px 42px 0;"><div style="height:1px;background:#E8ECF4;line-height:1px;font-size:1px;">&nbsp;</div></td></tr>
            <tr>
              <td align="center" style="padding:22px 32px 6px;">
                <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto;"><tr>
                  <td style="padding:0 7px;"><span title="Facebook link to be added" style="display:inline-block;width:34px;height:34px;border-radius:50%;background:#075FD8;color:#FFFFFF;font-size:20px;font-weight:700;line-height:34px;text-align:center;">f</span></td>
                  <td style="padding:0 7px;"><span title="TikTok link to be added" style="display:inline-block;width:34px;height:34px;border-radius:50%;background:#075FD8;color:#FFFFFF;font-size:16px;font-weight:700;line-height:34px;text-align:center;">&#9835;</span></td>
                  <td style="padding:0 7px;"><span title="Telegram link to be added" style="display:inline-block;width:34px;height:34px;border-radius:50%;background:#075FD8;color:#FFFFFF;font-size:16px;font-weight:700;line-height:34px;text-align:center;">&#10148;</span></td>
                </tr></table>
              </td>
            </tr>
            <tr>
              <td align="center" style="padding:12px 30px 28px;color:#8A94A5;font-size:11px;line-height:18px;">
                <div style="color:#748095;">Support &amp; Help Center&nbsp;&nbsp;&nbsp;|&nbsp;&nbsp;&nbsp;Privacy Policy</div>
                <div style="margin-top:7px;">&copy; 2026 DROPi Logistics Platform. All rights reserved.</div>
                <div style="margin-top:3px;">Secure. Fast. Delivered.</div>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function prepareEmailHtml(input: { html: string; logLabel: string }): string {
  const isCanonicalRecoveryBody =
    input.logLabel === "password reset email" &&
    input.html.includes("You requested a password reset");

  return isCanonicalRecoveryBody
    ? renderPasswordRecoveryEmail(input.html)
    : input.html;
}

const RESEND_ERROR_NAMES = new Set([
  "validation_error", "missing_api_key", "invalid_api_key", "restricted_api_key",
  "invalid_permission", "suspended_api_key", "rate_limit_exceeded",
  "daily_quota_exceeded", "monthly_quota_exceeded",
]);

async function providerFailureCategory(response: Response): Promise<string> {
  try {
    const failure = await response.json();
    if (response.status === 403 && failure?.name === "validation_error" && typeof failure.message === "string") {
      if (failure.message.includes("only send testing emails to your own email address")) return "test_recipient_restriction";
      if (failure.message.includes("domain is not verified")) return "unverified_sender_domain";
    }
    if (RESEND_ERROR_NAMES.has(failure?.name)) return failure.name;
  } catch {
    // The provider may return non-JSON or an empty error response.
  }
  return "unclassified";
}

async function sendViaResend(
  config: Extract<MailTransportConfig, { mode: "resend" }>,
  input: { to: string; subject: string; html: string; logLabel: string },
): Promise<boolean> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);

  try {
    const response = await fetch(RESEND_EMAIL_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: config.from,
        to: [input.to],
        subject: input.subject,
        html: input.html,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const category = await providerFailureCategory(response);
      console.error(`[MAIL] ${input.logLabel} failed via resend: HTTP ${response.status} category=${category}`);
      return false;
    }

    console.log(`[MAIL] ${input.logLabel} accepted by resend`);
    return true;
  } catch {
    const category = controller.signal.aborted ? "timeout" : "transport_error";
    console.error(`[MAIL] ${input.logLabel} failed via resend: category=${category}`);
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

export async function sendPlatformEmail(input: {
  to: string;
  subject: string;
  html: string;
  logLabel: string;
}): Promise<boolean> {
  const config = resolveMailTransportConfig();
  if (!config) {
    console.error(`[MAIL] ${input.logLabel} skipped: mail provider is not configured`);
    return false;
  }

  const preparedInput = {
    ...input,
    html: prepareEmailHtml(input),
  };

  if (config.mode === "gmail_smtp") return sendViaGmailSmtp(config, preparedInput);
  if (config.mode === "gmail") return sendViaGmail(config, preparedInput);
  return sendViaResend(config, preparedInput);
}
