import { createHash } from "node:crypto";
import type { Express, Response } from "express";
import { z } from "zod";
import { resolveMailTransportConfig } from "./_core/mail";
import { deletionScript } from "./public-deletion-script";
import { PRIVACY_PURPOSES, PRIVACY_RETENTION_POLICIES } from "../shared/privacy-policy";

const style = `body{font:1.05rem/1.6 system-ui,sans-serif;color:#14263c;background:#fff;margin:0}main{max-width:45rem;padding:1.5rem;margin:auto}h1,h2,h3{line-height:1.25}h1{font-size:2rem}h2{margin-top:2rem}a{color:#064daa;overflow-wrap:anywhere}li{margin:.5rem 0}dl dd{margin:0 0 1rem}dt{font-weight:bold}`;
const styleHash = createHash("sha256").update(style).digest("base64");

const scriptHash = createHash("sha256").update(deletionScript).digest("base64");

function html(value: string) {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function page(res: Response, title: string, content: string, status: number, deletion = false) {
  const scriptPolicy = deletion ? `script-src 'sha256-${scriptHash}'; connect-src 'self'; ` : "";
  res.setHeader("Content-Security-Policy", `${scriptPolicy}default-src 'none'; style-src 'sha256-${styleHash}'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`);
  res.setHeader("Cache-Control", "no-store");
  res.status(status).type("html").send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>${style}</style></head><body><main><h1>${title}</h1>${content}</main></body></html>`);
}

function emailLink(address: string, subject: string, label: string) {
  const href = `mailto:${address}?subject=${encodeURIComponent(subject)}`;
  return `<a href="${html(href)}">${html(label)}</a>`;
}

const mailProviderNames = {
  resend: "Resend",
  gmail: "Google (Gmail)",
  gmail_smtp: "Google (Gmail)",
} satisfies Record<NonNullable<ReturnType<typeof resolveMailTransportConfig>>["mode"], string>;

export function registerPublicPrivacyPages(
  app: Express,
  contactEmail = process.env.DROPI_PRIVACY_CONTACT_EMAIL,
  mailEnv: Readonly<Record<string, string | undefined>> = process.env,
) {
  const mode = resolveMailTransportConfig(mailEnv)?.mode;
  const providerName = mode && mailProviderNames[mode];
  const emailDisclosure = providerName
    ? `${providerName} handles account verification and recovery emails, including the recipient address and message.`
    : "DROPi currently has no email provider configured to send account verification or recovery messages.";
  const parsed = z.email().safeParse(contactEmail?.trim());
  const address = parsed.success ? parsed.data : undefined;
  const status = address ? 200 : 503;
  const unavailable = "<p>The email contact for privacy inquiries is temporarily unavailable.</p>";
  const appErasure = "<p>In the app, open <strong>Profile → Privacy &amp; Data Use → Right to Erasure</strong>. The app shows any active delivery obligations. Confirm the request and enter your current password if you have one.</p>";
  const auditRetention = PRIVACY_RETENTION_POLICIES.filter((policy) => policy.mode === "fixed_duration")
    .map((policy) => `<li>${html(policy.description)}</li>`).join("");

  app.get("/delete-account", (_req, res) => {
    const request = address
      ? `<p>${emailLink(address, "DROPi account and data deletion request", "Request account and data deletion by email")}</p>
         <p>You can also write to ${html(address)} using your usual email service. Send the request from your registered address if you can. Identify the DROPi account to delete and say you want its associated data deleted. Keep passwords, identity documents and verification codes out of this email.</p>
         <p>The team must verify account ownership before removal. If an order, delivery or parcel is active, ask the team about resolving it. You can make your request here even if you have uninstalled DROPi.</p>`
      : unavailable;
    page(res, "Delete your DROPi account and data", `<p>You can delete a DROPi password account here, including after uninstalling the app.</p>
      <h2>What happens to your data</h2><p>Erasure revokes account access and removes direct profile identifiers, passwords, sessions, registered push tokens and account-owned photos and verification files in DROPi’s current media storage. Stores are closed and listings are deactivated or removed. Completed orders, delivery events, audit evidence and consent history may remain under a pseudonymous account reference.</p>
      <ul>${auditRetention}</ul><p>Active operations must be resolved before erasure can complete.</p>
      <h2>Delete a password account now</h2>
      <form id="deletion-form" method="post">
        <p><label for="identifier">DROPi email or username</label><br><input id="identifier" type="text" autocomplete="username" required maxlength="320"></p>
        <p><label for="password">Current DROPi password</label><br><input id="password" type="password" autocomplete="current-password" required maxlength="128"></p>
        <p><label><input id="confirmation" type="checkbox" required> I understand that deletion is permanent and want to erase this account.</label></p>
        <button id="delete-button" type="submit" disabled>Permanently delete my account</button>
      </form>
      <noscript><p>Turn on JavaScript to delete a password account with this form.</p></noscript>
      <p role="status" id="deletion-status" aria-live="polite"></p>
      <h2>Request help or deletion by email</h2>${request}
      <h2>Delete your account in the app</h2>${appErasure}<p><a href="/privacy">Read the DROPi privacy policy</a></p>
      <script>${deletionScript}</script>`, 200, true);
  });

  app.get("/privacy", (_req, res) => {
    const purposes = PRIVACY_PURPOSES.map((purpose) => `<dt>${html(purpose.label)}</dt><dd>${html(purpose.description)} Data includes ${html(purpose.dataCategories.join(", ").replace(/_/g, " "))}.</dd>`).join("");
    const contact = address ? `<p>For privacy questions about DROPi, write to ${emailLink(address, "DROPi privacy inquiry", address)}.</p>` : unavailable;
    page(res, "DROPi privacy policy", `<p>DROPi is a logistics and marketplace app. The information it handles depends on your role and the features you use.</p>
      <p><a href="/delete-account">Request deletion of your account and data</a></p>
      <h2>How DROPi uses data</h2><dl>${purposes}</dl>
      <p>You can choose to take a photo or share one from your photo library. If you upload a profile photo, people with its link can view it. Approved community listings and their photos can be viewed while the listing is available. If you apply for a delivery role, authorized reviewers handle the qualifications and documents you submit. Account owners and authorized administrators can access verification media.</p>
      <h2>Who receives data</h2><p>DROPi runs its backend and database on Railway. ${emailDisclosure} When device push notifications are used, Firebase Cloud Messaging or the Expo push service handles the device token and notification content. Delivery and store participants receive the information needed for their role in an order. Authorized platform personnel review account verifications and operational records. Where a store has configured a delivery integration, its service can receive delivery status, order identifiers and tracking codes. Where the platform runs an AI operations task, the configured model service processes the task instructions and operational context; the default integration uses Manus Forge.</p>
      <h2>Safeguards and retention</h2><p>Production API traffic uses HTTPS. DROPi stores password hashes and checks access to private records using account roles. Sessions and temporary credentials expire. Account and service records follow the account and erasure process. DROPi applies the following retention windows to its audit records.</p><ul>${auditRetention}</ul>
      <h2>Access and deletion</h2><p>Signed-in users can export their personal data in Profile → Privacy &amp; Data Use. To remove an account, see <a href="/delete-account">account and data deletion</a> for the steps and retained records.</p>
      <h2>Contact</h2>${contact}`, status);
  });
}
