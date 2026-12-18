import { createTransport } from "nodemailer";
import { GMAIL_ACCOUNT, validGmailHeaders, type GmailMessage } from "./gmail-mail";

export type GmailSmtpConfig = {
  mode: "gmail_smtp";
  from: string;
  password: string;
};

export function resolveGmailSmtpConfig(env: Readonly<Record<string, string | undefined>>): GmailSmtpConfig | null {
  const user = env.SMTP_USER?.trim().toLowerCase();
  const password = env.GMAIL_APP_PASSWORD?.trim().replaceAll(" ", "");
  if (user !== GMAIL_ACCOUNT || !password) return null;
  return { mode: "gmail_smtp", from: `DROPi <${GMAIL_ACCOUNT}>`, password };
}

const smtpFailureCodes = new Set(["EAUTH", "ECONNECTION", "EDNS", "EENVELOPE", "EMESSAGE", "ESOCKET", "ETIMEDOUT", "ETLS"]);

export async function sendViaGmailSmtp(config: GmailSmtpConfig, message: GmailMessage): Promise<boolean> {
  if (!validGmailHeaders(message)) return false;
  try {
    const transport = createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      tls: { servername: "smtp.gmail.com", minVersion: "TLSv1.2", rejectUnauthorized: true },
      auth: { user: GMAIL_ACCOUNT, pass: config.password },
      dnsTimeout: 5_000,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
      disableFileAccess: true,
      disableUrlAccess: true,
    });
    const result = await transport.sendMail({
      from: { name: "DROPi", address: GMAIL_ACCOUNT },
      to: { name: "", address: message.to },
      subject: message.subject,
      html: message.html,
    });
    if (result.accepted.length !== 1 || result.accepted[0].toLowerCase() !== message.to.toLowerCase()) return false;
    console.info(`[MAIL] ${message.logLabel} accepted by gmail_smtp`);
    return true;
  } catch (error) {
    const code = error instanceof Error && "code" in error ? error.code : null;
    const category = typeof code === "string" && smtpFailureCodes.has(code) ? code : "transport_error";
    console.error(`[MAIL] ${message.logLabel} failed via gmail_smtp: category=${category}`);
    return false;
  }
}
