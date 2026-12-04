import { describe, expect, it } from "vitest";
import { maskEmail, resolveMailTransportConfig } from "../server/_core/mail";

describe("resolveMailTransportConfig", () => {
  it("uses the configured Resend key and sender", () => {
    const config = resolveMailTransportConfig({
      RESEND_API_KEY: " test-resend-key ",
      RESEND_FROM: " DROPi <noreply@example.com> ",
    });

    expect(config).toEqual({
      mode: "resend",
      from: "DROPi <noreply@example.com>",
      apiKey: "test-resend-key",
    });
  });

  it.each([
    { RESEND_API_KEY: "test-resend-key" },
    { RESEND_FROM: "DROPi <noreply@example.com>" },
    { RESEND_API_KEY: " ", RESEND_FROM: "DROPi <noreply@example.com>" },
    {},
  ])("requires both a non-blank key and an explicit sender (%j)", (env) => {
    expect(resolveMailTransportConfig(env)).toBeNull();
  });

  it("ignores SMTP credentials when SMTP has not been selected", () => {
    expect(resolveMailTransportConfig({
      SMTP_HOST: "smtp.example.com",
      SMTP_USER: "noreply@example.com",
      SMTP_PASS: "test-smtp-secret",
      GMAIL_APP_PASSWORD: "test-gmail-secret",
    })).toBeNull();
  });
});

describe("maskEmail", () => {
  it("redacts the local part", () => {
    expect(maskEmail("dropi.deliveries@gmail.com")).toBe("dr***@gmail.com");
  });
});
