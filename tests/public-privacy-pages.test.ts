import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import test from "node:test";
import express from "express";
import { strictCorsMiddleware } from "../server/security-http";
import { registerPublicPrivacyPages } from "../server/public-privacy";

async function withPages(contact: string, run: (base: URL) => Promise<void>, mailEnv: Record<string, string> = {}) {
  const app = express();
  app.use(strictCorsMiddleware({ isProduction: true }));
  registerPublicPrivacyPages(app, contact, mailEnv);
  app.post("/api/trpc/:name", (_req, res) => res.sendStatus(204));
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    await run(new URL(`http://127.0.0.1:${(server.address() as AddressInfo).port}`));
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test("the public privacy notice links to a standalone deletion request without signing in", async () => {
  await withPages("privacy@example.invalid", async (base) => {
    const policy = await fetch(new URL("/privacy", base));
    assert.equal(policy.status, 200);
    assert.match(policy.headers.get("content-type")!, /text\/html/);
    const policyHtml = await policy.text();
    assert.match(policyHtml, /<h1>DROPi privacy policy<\/h1>/);
    assert.match(policyHtml, /Who receives data/);
    assert.match(policyHtml, /href="\/delete-account"/);

    const deletion = await fetch(new URL("/delete-account", base));
    assert.equal(deletion.status, 200);
    const deletionHtml = await deletion.text();
    const href = deletionHtml.match(/<a href="(mailto:[^"]+)"/)![1];
    const request = new URL(href);
    assert.equal(request.pathname, "privacy@example.invalid");
    assert.equal(request.searchParams.get("subject"), "DROPi account and data deletion request");
    assert.match(deletionHtml, /without|uninstalled/);
    assert.match(deletionHtml, /ten years/i);
  });
});

test("the public notice names the configured email service and never renders its credentials", async () => {
  const secret = "local-test-secret-only";
  const senders: [Record<string, string>, string | null][] = [
    [{ RESEND_FROM: "sender@example.invalid", RESEND_API_KEY: secret }, "Resend"],
    [{ MAIL_PROVIDER: "gmail", GMAIL_CLIENT_ID: "qa-client", GMAIL_CLIENT_SECRET: secret, GMAIL_REFRESH_TOKEN: secret }, "Google (Gmail)"],
    [{ MAIL_PROVIDER: "gmail_smtp", SMTP_USER: "dropi.deliveries@gmail.com", GMAIL_APP_PASSWORD: secret }, "Google (Gmail)"],
    [{ MAIL_PROVIDER: "gmail_smtp", RESEND_API_KEY: secret, RESEND_FROM: "sender@example.invalid" }, null],
  ];
  for (const [env, expected] of senders) {
    await withPages("privacy@example.invalid", async (base) => {
      const response = await fetch(new URL("/privacy", base));
      assert.equal(response.status, 200);
      const html = await response.text();
      for (const provider of ["Google (Gmail)", "Resend"]) {
        assert.equal(html.includes(provider + " handles account verification and recovery emails"), provider === expected);
      }
      assert.equal(html.includes("no email provider configured"), expected === null);
      assert.ok(!html.includes(secret));
    }, env);
  }
});

test("a missing contact keeps the policy unavailable and preserves password-account erasure", async () => {
  for (const contact of ["", "invalid address"]) {
    await withPages(contact, async (base) => {
      for (const path of ["/privacy", "/delete-account"]) {
        const response = await fetch(new URL(path, base));
        assert.equal(response.status, path === "/privacy" ? 503 : 200);
        if (path === "/delete-account") assert.match(await response.clone().text(), /Permanently delete my account/);
        const body = await response.text();
        assert.match(body, /temporarily unavailable/);
        assert.doesNotMatch(body, /mailto:/);
      }
    });
  }
});

test("the deletion page can use its own API without admitting other browser origins", async () => {
  await withPages("", async (base) => {
    const post = (name: string, origin: string, site: string) => fetch(new URL(`/api/trpc/${name}`, base), {
      method: "POST", headers: { Origin: origin, "Sec-Fetch-Site": site },
    });
    for (const name of ["dropiAuth.login", "privacy.eraseAccount", "dropiAuth.logout"]) {
      assert.equal((await post(name, base.origin, "same-origin")).status, 204);
      assert.equal((await post(name, "https://other.invalid", "cross-site")).status, 403);
    }
    assert.equal((await post("other", base.origin, "same-origin")).status, 403);
  });
});
