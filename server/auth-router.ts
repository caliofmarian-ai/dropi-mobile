import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { savedAccountAddresses, users } from "../drizzle/schema";
import { SAVED_ADDRESS_LABEL_MAX_LENGTH, SAVED_ADDRESS_LIMIT, SAVED_ADDRESS_MAX_LENGTH, sameSavedAddressSnapshot, type SavedAddressSnapshot } from "../shared/saved-account-address";
import { hasVisibleMarketplaceText } from "./marketplace-visible-text";
import { hasPersonalParcelSession, privateParcelLocationSchema } from "./p2p-policy";
import { FIAT_CURRENCIES } from "../shared/fiat-currency";
import { PROFILE_LANGUAGES } from "../shared/profile-language";
import { normalizeMarketplaceZone } from "../shared/marketplace-policy";
import type { TrpcContext } from "./_core/context";
import { TRPCError } from "@trpc/server";
import bcrypt from "bcryptjs";
import { randomInt, randomUUID } from "node:crypto";
import { router, publicProcedure, protectedProcedure, adminProcedure, phantomProcedure } from "./_core/trpc";
import { sdk } from "./_core/sdk";
import { maskEmail, sendPlatformEmail } from "./_core/mail";
import * as db from "./db";
import { createAuditLog } from "./db";
import { accountProfile } from "./account-profile";
import { requirePhantomAdminId } from "./audit-policy";
import { DROPI_TEST_BASE_INBOX, TEST_ROLE_IDENTITIES } from "../shared/test-role-accounts";
import {
  hashOneTimeCode,
  isOneTimeCodeExpired,
  shouldThrottleVerificationResend,
  verifyOneTimeCode,
} from "./account-lifecycle";

function issueEmailVerificationCode() {
  const code = String(randomInt(100000, 1_000_000));
  // Match the database's whole-second TIMESTAMP precision for conditional writes.
  const expires = new Date(Math.floor(Date.now() / 1000) * 1000 + 30 * 60 * 1000);
  return { code, emailVerifyToken: hashOneTimeCode("email-verification", code), emailVerifyExpires: expires };
}

async function sendVerificationEmail(toEmail: string, code: string): Promise<boolean> {
  return sendPlatformEmail({
    to: toEmail,
    subject: "DROPi - Verify Your Email",
    logLabel: "verification email",
    html: `
        <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px;">
          <h2 style="color: #2563EB; margin-bottom: 8px;">DROPi</h2>
          <p style="color: #666; font-size: 14px;">Logistics Platform</p>
          <hr style="border: none; border-top: 1px solid #E5E7EB; margin: 16px 0;" />
          <p>Welcome! Please verify your email address with the code below:</p>
          <div style="background: #F3F4F6; border-radius: 8px; padding: 16px; text-align: center; margin: 24px 0;">
            <span style="font-size: 32px; font-weight: bold; letter-spacing: 6px; color: #111;">${code}</span>
          </div>
          <p style="color: #666; font-size: 13px;">This code expires in <strong>30 minutes</strong>.</p>
          <p style="color: #666; font-size: 13px;">If you did not create an account, please ignore this email.</p>
          <hr style="border: none; border-top: 1px solid #E5E7EB; margin: 16px 0;" />
          <p style="color: #999; font-size: 11px;">&copy; DROPi Deliveries. All rights reserved.</p>
        </div>
      `,
  });
}

async function sendRecoveryEmail(
  toEmail: string,
  code: string,
  recoveryAccountLabel?: string | null,
): Promise<boolean> {
  const accountMarker = recoveryAccountLabel
    ? `<p data-dropi-recovery-account="${recoveryAccountLabel}" style="color:#666;font-size:13px;">Account: <strong>${recoveryAccountLabel}</strong></p>`
    : "";
  return sendPlatformEmail({
    to: toEmail,
    subject: recoveryAccountLabel
      ? `DROPi - Password Reset Code — ${recoveryAccountLabel}`
      : "DROPi - Password Reset Code",
    logLabel: "password reset email",
    html: `
        <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px;">
          <h2 style="color: #2563EB; margin-bottom: 8px;">DROPi</h2>
          <p style="color: #666; font-size: 14px;">Logistics Platform</p>
          <hr style="border: none; border-top: 1px solid #E5E7EB; margin: 16px 0;" />
          <p>You requested a password reset. Use the code below to set a new password:</p>
          ${accountMarker}
          <div style="background: #F3F4F6; border-radius: 8px; padding: 16px; text-align: center; margin: 24px 0;">
            <span style="font-size: 32px; font-weight: bold; letter-spacing: 6px; color: #111;">${code}</span>
          </div>
          <p style="color: #666; font-size: 13px;">This code expires in <strong>15 minutes</strong>.</p>
          <p style="color: #666; font-size: 13px;">If you did not request this, please ignore this email.</p>
          <hr style="border: none; border-top: 1px solid #E5E7EB; margin: 16px 0;" />
          <p style="color: #999; font-size: 11px;">&copy; DROPi Deliveries. All rights reserved.</p>
        </div>
      `,
  });
}

const CANONICAL_TEST_ACCOUNT_EMAILS = new Set(
  TEST_ROLE_IDENTITIES.flatMap((identity) => [identity.humanEmail, identity.aiEmail])
    .map((email) => email.trim().toLowerCase()),
);

function resolveCanonicalTestRecoveryLabel(accountEmail: string): string | null {
  const normalized = accountEmail.trim().toLowerCase();
  for (const identity of TEST_ROLE_IDENTITIES) {
    if (identity.humanEmail.toLowerCase() === normalized) return identity.humanUsername;
    if (identity.aiEmail.toLowerCase() === normalized) return identity.aiUsername;
  }
  return null;
}

function resolveRecoveryDeliveryEmail(accountEmail: string): string {
  const normalized = accountEmail.trim().toLowerCase();
  return CANONICAL_TEST_ACCOUNT_EMAILS.has(normalized)
    ? DROPI_TEST_BASE_INBOX
    : normalized;
}

function maskRecoveryIdentifier(identifier: string): string {
  return identifier.includes("@")
    ? maskEmail(identifier)
    : `${identifier.slice(0, 2)}***`;
}

const fiatCurrency = z.enum(FIAT_CURRENCIES.map(({ code }) => code));
const profileLanguage = z.enum(PROFILE_LANGUAGES);
const preferenceScope = z.object({ expectedUserId: z.number().int().positive() });

// Compare the values read from the address book, including empty legacy fields.
const expectedAddressSchema = z.object({
  label: z.string().max(SAVED_ADDRESS_LABEL_MAX_LENGTH),
  address: z.string().max(SAVED_ADDRESS_MAX_LENGTH),
  location: privateParcelLocationSchema.nullable(),
}).optional();

const addressChangeSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("save"),
    id: z.uuid().optional(),
    label: z.string().trim().min(1).max(SAVED_ADDRESS_LABEL_MAX_LENGTH),
    address: z.string().trim().min(1).max(SAVED_ADDRESS_MAX_LENGTH),
    capturedLocation: privateParcelLocationSchema.nullish(),
    expectedAddress: expectedAddressSchema,
  }),
  z.object({ action: z.literal("remove"), id: z.uuid(), expectedAddress: expectedAddressSchema }),
]);

function requireUnchangedSavedAddress(original: SavedAddressSnapshot | undefined, expected: SavedAddressSnapshot) {
  if (!sameSavedAddressSnapshot(original, expected)) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "This saved address changed. Review it again before continuing." });
  }
}

function requireSavedAddressOwner(ctx: TrpcContext, expectedUserId: number) {
  const user = ctx.user;
  if (!user || user.id !== expectedUserId || !hasPersonalParcelSession(ctx)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Saved addresses require your own account session." });
  }
  return user.id;
}

function personalAccountFilter(ownerId: number) {
  return and(eq(users.id, ownerId), eq(users.isActive, true), eq(users.isAIAgent, false));
}

const savedAddressFields = {
  id: savedAccountAddresses.id,
  label: savedAccountAddresses.label,
  address: savedAccountAddresses.address,
  location: savedAccountAddresses.location,
};

function savedAddressForClient(row: SavedAddressSnapshot & { id: string }) {
  const location = hasVisibleMarketplaceText(row.address)
    ? privateParcelLocationSchema.safeParse(row.location).data ?? null
    : null;
  return { ...row, location };
}

async function readSavedAddresses(
  database: Pick<NonNullable<Awaited<ReturnType<typeof db.getDb>>>, "select">,
  ownerId: number,
) {
  const rows = await database.select({ savedAddress: savedAddressFields }).from(users)
    .leftJoin(savedAccountAddresses, eq(savedAccountAddresses.ownerId, users.id))
    .where(personalAccountFilter(ownerId))
    .orderBy(savedAccountAddresses.label, savedAccountAddresses.id);
  if (rows.length === 0) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Saved addresses require your own active account session." });
  }
  return rows.flatMap(({ savedAddress }) => savedAddress ? [savedAddressForClient(savedAddress)] : []);
}

function requirePersonalCurrencySettings(ctx: TrpcContext, expectedUserId: number) {
  const user = ctx.user;
  if (!user || user.id !== expectedUserId || !hasPersonalParcelSession(ctx)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Currency settings require your own account session" });
  }
  return user.id;
}

async function readCurrencyPreference(
  database: Pick<NonNullable<Awaited<ReturnType<typeof db.getDb>>>, "select">,
  ownerId: number,
) {
  const [saved] = await database.select({ displayCurrency: users.displayCurrency }).from(users)
    .where(personalAccountFilter(ownerId)).limit(1);
  if (!saved) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Currency settings require your own active account session." });
  }
  return saved;
}

function requireProfileLanguageOwner(ctx: TrpcContext, expectedUserId: number) {
  if (ctx.user?.id !== expectedUserId || !hasPersonalParcelSession(ctx)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Language settings require your own account session." });
  }
  return expectedUserId;
}

async function readProfileLanguage(
  database: Pick<NonNullable<Awaited<ReturnType<typeof db.getDb>>>, "select">,
  ownerId: number,
) {
  const [saved] = await database.select({ profileLanguage: users.profileLanguage }).from(users)
    .where(personalAccountFilter(ownerId)).limit(1);
  if (!saved) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Language settings require your own active account session." });
  }
  return { profileLanguage: profileLanguage.safeParse(saved.profileLanguage).data ?? "en" };
}

// ===== VALIDATION SCHEMAS =====
const registerSchema = z.object({
  email: z.string().email("Invalid email format"),
  password: z.string().min(8, "Password must be at least 8 characters")
    .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
    .regex(/[0-9]/, "Password must contain at least one number"),
  name: z.string().min(2, "Name must be at least 2 characters"),
  dropiRole: z.string().default("customer"),
  channel: z.enum(["C1", "C2", "C3", "ADMIN"]).default("C1"),
  zone: z.string().optional(),
  displayCurrency: fiatCurrency.optional(),
});

const loginSchema = z.object({
  identifier: z.string().trim().min(3).max(320),
  password: z.string().min(1),
});

const forgotPasswordSchema = z.union([
  z.object({ email: z.string().email() }),
  z.object({ identifier: z.string().trim().min(3).max(320) }),
]);

const resetPasswordSchema = z.object({
  token: z.string().min(6, "Please enter the 6-digit code from your email").max(6),
  newPassword: z.string().min(8)
    .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
    .regex(/[0-9]/, "Password must contain at least one number"),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8)
    .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
    .regex(/[0-9]/, "Password must contain at least one number"),
});

// ===== HELPERS =====
function getClientIp(req: any): string {
  return req.headers["x-forwarded-for"]?.split(",")[0]?.trim() || req.ip || "unknown";
}

function getDeviceInfo(req: any): string {
  return req.headers["user-agent"]?.slice(0, 255) || "unknown";
}

type AttemptRecord = { count: number; firstAttempt: number };

const loginAttempts = new Map<string, AttemptRecord>();
const recoveryRequests = new Map<string, AttemptRecord>();
const resetAttempts = new Map<string, AttemptRecord>();
const RATE_LIMIT_WINDOW = 15 * 60 * 1000;
const LOGIN_RATE_LIMIT_MAX = 10;
const RECOVERY_RATE_LIMIT_MAX = 5;
const RESET_RATE_LIMIT_MAX = 10;

function checkWindowLimit(
  store: Map<string, AttemptRecord>,
  key: string,
  maxAttempts: number,
  windowMs = RATE_LIMIT_WINDOW,
): boolean {
  const now = Date.now();
  const record = store.get(key);
  if (!record || now - record.firstAttempt > windowMs) {
    store.set(key, { count: 1, firstAttempt: now });
    return true;
  }
  if (record.count >= maxAttempts) return false;
  record.count++;
  return true;
}

function checkRateLimit(key: string): boolean {
  return checkWindowLimit(loginAttempts, key, LOGIN_RATE_LIMIT_MAX);
}

// ===== DROPI AUTH ROUTER =====
export const dropiAuthRouter = router({
  register: publicProcedure.input(registerSchema).mutation(async ({ input, ctx }) => {
    let zone: string | undefined;
    if (input.zone?.trim()) {
      if (!hasVisibleMarketplaceText(input.zone)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Enter a readable operating zone." });
      }
      try {
        zone = normalizeMarketplaceZone(input.zone);
      } catch (cause) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: cause instanceof Error ? cause.message : "Enter a valid operating zone.",
          cause,
        });
      }
    }
    const normalizedEmail = input.email.toLowerCase().trim();

    // Check if email already exists using the same normalized representation
    // used by login and recovery.
    const existing = await db.getUserByEmail(normalizedEmail);
    if (existing) {
      throw new TRPCError({ code: "CONFLICT", message: "An account with this email already exists" });
    }

    // Hash password
    const passwordHash = await bcrypt.hash(input.password, 12);

    // Determine activation and verification status based on role
    const ROLES_REQUIRING_ADMIN_APPROVAL = [
      "operations_manager", "logistics_coordinator", "fleet_manager",
      "c2_compliance_officer", "c2_performance_monitor", "c2_incident_responder",
      "data_analyst", "quality_assurance",
      "emergency_coordinator", "dispatch_manager", "resource_allocator",
      "communication_officer", "c3_data_analyst", "incident_commander",
      "system_administrator", "security_officer", "audit_manager",
      "configuration_manager", "analytics_manager", "support_coordinator",
    ];
    const requiresApproval = ROLES_REQUIRING_ADMIN_APPROVAL.includes(input.dropiRole);
    const isDeliveryPartner = input.dropiRole === "delivery_partner";

    // Delivery partners start as unverified (cannot operate until documents approved)
    // Operational roles start as inactive (cannot login until admin approves)
    const isActive = requiresApproval ? false : true;
    const isVerified = isDeliveryPartner ? false : true;

    // Persist the account and verification digest together before attempting delivery.
    const issued = issueEmailVerificationCode();
    const { id, openId } = await db.createUser({
      email: normalizedEmail,
      name: input.name,
      passwordHash,
      dropiRole: input.dropiRole,
      channel: input.channel,
      zone,
      displayCurrency: input.displayCurrency,
      isActive,
      isVerified,
      emailVerification: {
        digest: issued.emailVerifyToken,
        expires: issued.emailVerifyExpires,
      },
    });

    // Send verification email. An undelivered code is cleared so the account
    // never has an invisible verification credential active on the server.
    const emailSent = await sendVerificationEmail(normalizedEmail, issued.code);
    if (!emailSent) {
      await db.clearEmailVerifyToken(id, issued);
      console.warn("[EMAIL VERIFY] registration delivery failed");
    }

    // Inactive approval-pending accounts must not receive or retain a usable
    // session before an administrator activates them.
    let token: string | null = null;
    if (!requiresApproval) {
      token = await sdk.createSessionToken(openId, { name: input.name });
      await db.createSession({
        userId: id,
        token,
        deviceInfo: getDeviceInfo(ctx.req),
        ipAddress: getClientIp(ctx.req),
        isPhantom: false,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      });
    }

    // Audit log
    await createAuditLog({
      userId: id,
      userRole: input.dropiRole,
      action: "auth.register",
      resourceType: "user",
      resourceId: String(id),
      severity: "info",
      channel: input.channel as any,
      isAIAction: false,
      isPhantomMode: false,
      ipAddress: getClientIp(ctx.req),
      userAgent: getDeviceInfo(ctx.req),
      details: { email: normalizedEmail, role: input.dropiRole, channel: input.channel, emailVerificationSent: emailSent },
    });

    // Auto-create role application for operational roles requiring approval
    if (requiresApproval) {
      const dbConn = await (await import("./db")).getDb();
      if (dbConn) {
        const { roleApplications } = await import("../drizzle/schema");
        await dbConn.insert(roleApplications).values({
          userId: id,
          requestedRole: input.dropiRole as any,
          requestedChannel: input.channel as any,
          motivation: "Auto-generated on registration. Awaiting admin approval.",
          status: "pending",
        });
      }
      // Notify admin about pending approval
      try {
        const { notifyOwner } = await import("./_core/notification");
        await notifyOwner({
          title: "New Role Application",
          content: `${input.name} (${normalizedEmail}) registered as ${input.dropiRole} on ${input.channel}. Requires admin approval.`,
        });
      } catch (e) { /* notification is best-effort */ }
    }

    const user = await db.getUserById(id);
    return {
      user: user && accountProfile(user),
      token,
      emailVerificationRequired: !requiresApproval,
      emailVerificationSent: emailSent,
      accountPendingApproval: requiresApproval,
      verificationRequired: isDeliveryPartner,
    };
  }),

  login: publicProcedure.input(loginSchema).mutation(async ({ input, ctx }) => {
    const ip = getClientIp(ctx.req);
    const normalizedIdentifier = input.identifier.toLowerCase().trim();
    const identifierType = normalizedIdentifier.includes("@") ? "email" : "username";
    const maskedIdentifier = identifierType === "email"
      ? maskEmail(normalizedIdentifier)
      : `${normalizedIdentifier.slice(0, 2)}***`;

    console.info(`[AUTH LOGIN] request_received identifier_type=${identifierType} identifier=${maskedIdentifier}`);

    if (!checkRateLimit(normalizedIdentifier)) {
      console.warn(`[AUTH LOGIN] failure_reason=rate_limited identifier_type=${identifierType} identifier=${maskedIdentifier}`);
      throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Too many login attempts for this account. Please try again in 15 minutes." });
    }

    const user = await db.getUserByLoginIdentifier(normalizedIdentifier);
    console.info(`[AUTH LOGIN] user_found=${user ? "yes" : "no"} identifier_type=${identifierType} identifier=${maskedIdentifier}`);
    if (!user || !user.passwordHash) {
      console.warn(`[AUTH LOGIN] failure_reason=${!user ? "user_not_found" : "missing_password_hash"} identifier_type=${identifierType} identifier=${maskedIdentifier}`);
      throw new TRPCError({ code: "UNAUTHORIZED", message: "Invalid email/username or password" });
    }

    if (user.lockedUntil && new Date(user.lockedUntil) > new Date()) {
      console.warn(`[AUTH LOGIN] failure_reason=account_locked userId=${user.id}`);
      const minutesLeft = Math.ceil((new Date(user.lockedUntil).getTime() - Date.now()) / 60000);
      throw new TRPCError({ code: "FORBIDDEN", message: `Account locked. Try again in ${minutesLeft} minutes.` });
    }

    if (!user.isActive) {
      console.warn(`[AUTH LOGIN] failure_reason=account_inactive userId=${user.id}`);
      throw new TRPCError({ code: "FORBIDDEN", message: "Account has been deactivated. Contact support." });
    }

    const valid = await bcrypt.compare(input.password, user.passwordHash);
    console.info(`[AUTH LOGIN] bcrypt_compare=${valid} userId=${user.id}`);
    if (!valid) {
      console.warn(`[AUTH LOGIN] failure_reason=invalid_password userId=${user.id}`);
      await db.incrementFailedLogin(user.id);
      if ((user.failedLoginAttempts || 0) + 1 >= 10) {
        await db.lockAccount(user.id, new Date(Date.now() + 30 * 60 * 1000));
      }
      await createAuditLog({
        userId: user.id,
        userRole: user.dropiRole,
        action: "auth.login_failed",
        resourceType: "user",
        resourceId: String(user.id),
        severity: "warning",
        channel: user.channel as any,
        isAIAction: user.isAIAgent,
        isPhantomMode: false,
        ipAddress: ip,
        userAgent: getDeviceInfo(ctx.req),
        details: { identifierType, reason: "invalid_password" },
      });
      throw new TRPCError({ code: "UNAUTHORIZED", message: "Invalid email/username or password" });
    }

    await db.resetFailedLogin(user.id);
    await db.updateUserLastLogin(user.id, ip, getDeviceInfo(ctx.req));

    const token = await sdk.createSessionToken(user.openId, { name: user.name || "" });
    console.info(`[AUTH LOGIN] jwt_created=true userId=${user.id}`);

    await db.createSession({
      userId: user.id,
      token,
      deviceInfo: getDeviceInfo(ctx.req),
      ipAddress: ip,
      isPhantom: false,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });

    await createAuditLog({
      userId: user.id,
      userRole: user.dropiRole,
      action: "auth.login",
      resourceType: "user",
      resourceId: String(user.id),
      severity: "info",
      channel: user.channel as any,
      isAIAction: user.isAIAgent,
      isPhantomMode: false,
      ipAddress: ip,
      userAgent: getDeviceInfo(ctx.req),
      details: { identifierType },
    });

    return { user: accountProfile(user), token };
  }),

  logout: protectedProcedure.mutation(async ({ ctx }) => {
    const user = ctx.user!;
    await createAuditLog({
      userId: user.id,
      userRole: user.dropiRole,
      action: "auth.logout",
      resourceType: "user",
      resourceId: String(user.id),
      severity: "info",
      channel: user.channel as any,
      isAIAction: user.isAIAgent,
      isPhantomMode: false,
      ipAddress: getClientIp(ctx.req),
      userAgent: getDeviceInfo(ctx.req),
    });

    if (ctx.sessionToken) {
      await db.deleteSessionByToken(ctx.sessionToken);
    }
    return { success: true };
  }),

  me: protectedProcedure.query(async ({ ctx }) => {
    return ctx.user && accountProfile(ctx.user);
  }),

  forgotPassword: publicProcedure.input(forgotPasswordSchema).mutation(async ({ input, ctx }) => {
    const normalizedIdentifier = ("identifier" in input ? input.identifier : input.email)
      .toLowerCase()
      .trim();
    const identifierType = normalizedIdentifier.includes("@") ? "email" : "username";
    const maskedIdentifier = maskRecoveryIdentifier(normalizedIdentifier);

    if (!checkWindowLimit(recoveryRequests, normalizedIdentifier, RECOVERY_RATE_LIMIT_MAX)) {
      console.warn(`[PASSWORD RESET] outcome=rate_limited identifier_type=${identifierType} identifier=${maskedIdentifier}`);
      throw new TRPCError({
        code: "TOO_MANY_REQUESTS",
        message: "Too many password recovery requests. Please try again in 15 minutes.",
      });
    }

    const user = await db.getUserByLoginIdentifier(normalizedIdentifier);
    // Always return generic success to prevent account enumeration. The server
    // records only a masked diagnostic outcome for owner troubleshooting.
    if (!user) {
      console.info(`[PASSWORD RESET] outcome=user_not_found identifier_type=${identifierType} identifier=${maskedIdentifier}`);
      return { success: true, message: "If this account is registered, a 6-digit code has been sent." };
    }

    const normalizedEmail = user.email?.toLowerCase().trim() || "";
    if (!normalizedEmail) {
      console.error(`[PASSWORD RESET] outcome=missing_email userId=${user.id}`);
      return { success: true, message: "If this account is registered, a 6-digit code has been sent." };
    }

    console.info(`[PASSWORD RESET] outcome=user_found userId=${user.id} identifier_type=${identifierType}`);

    // Generate 6-digit verification code. db.setResetToken protects it at rest.
    const code = String(randomInt(100000, 1_000_000));
    const expiry = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes
    await db.setResetToken(user.id, code, expiry);
    const recoveryDeliveryEmail = resolveRecoveryDeliveryEmail(normalizedEmail);
    const recoveryAccountLabel = resolveCanonicalTestRecoveryLabel(normalizedEmail);

    await createAuditLog({
      userId: user.id,
      userRole: user.dropiRole,
      action: "auth.forgot_password",
      resourceType: "user",
      resourceId: String(user.id),
      severity: "info",
      channel: user.channel as any,
      isAIAction: user.isAIAgent,
      isPhantomMode: false,
      ipAddress: getClientIp(ctx.req),
      userAgent: getDeviceInfo(ctx.req),
      details: {
        email: normalizedEmail,
        identifierType,
        codeGenerated: true,
        recoveryDeliveryRoutedToBaseInbox: recoveryDeliveryEmail !== normalizedEmail,
        canonicalTestRecovery: Boolean(recoveryAccountLabel),
      },
    });

    console.info(`[PASSWORD RESET] outcome=delivery_attempted userId=${user.id} routed_to_base=${recoveryDeliveryEmail !== normalizedEmail}`);
    const emailSent = await sendRecoveryEmail(recoveryDeliveryEmail, code, recoveryAccountLabel);
    if (!emailSent) {
      await db.clearResetToken(user.id);
      console.error("[PASSWORD RESET] outcome=provider_rejected");
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "Unable to send reset code right now. Please try again later.",
      });
    }

    console.info(`[PASSWORD RESET] outcome=provider_accepted userId=${user.id}`);
    return { success: true, message: "If this account is registered, a 6-digit code has been sent." };
  }),

  resetPassword: publicProcedure.input(resetPasswordSchema).mutation(async ({ input, ctx }) => {
    const resetKey = getClientIp(ctx.req);
    if (!checkWindowLimit(resetAttempts, resetKey, RESET_RATE_LIMIT_MAX)) {
      throw new TRPCError({
        code: "TOO_MANY_REQUESTS",
        message: "Too many reset attempts. Please request a new code or try again later.",
      });
    }

    const user = await db.getUserByResetToken(input.token);
    if (!user) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid or expired reset token" });
    }

    // Missing or malformed expiry is invalid: recovery credentials fail closed.
    if (isOneTimeCodeExpired(user.resetTokenExpiry)) {
      await db.clearResetToken(user.id);
      throw new TRPCError({ code: "BAD_REQUEST", message: "Reset token has expired. Please request a new one." });
    }

    // db.updateUserPassword atomically revokes every existing session.
    const passwordHash = await bcrypt.hash(input.newPassword, 12);
    await db.updateUserPassword(user.id, passwordHash);
    await db.clearResetToken(user.id);

    await createAuditLog({
      userId: user.id,
      userRole: user.dropiRole,
      action: "auth.reset_password",
      resourceType: "user",
      resourceId: String(user.id),
      severity: "warning",
      channel: user.channel as any,
      isAIAction: user.isAIAgent,
      isPhantomMode: false,
      ipAddress: getClientIp(ctx.req),
      userAgent: getDeviceInfo(ctx.req),
      details: { sessionsRevoked: true },
    });

    return { success: true };
  }),

  changePassword: protectedProcedure.input(changePasswordSchema).mutation(async ({ input, ctx }) => {
    const user = ctx.user!;
    if (!user.passwordHash) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Account does not use password authentication" });
    }

    const valid = await bcrypt.compare(input.currentPassword, user.passwordHash);
    if (!valid) {
      throw new TRPCError({ code: "UNAUTHORIZED", message: "Current password is incorrect" });
    }

    // Credential changes revoke all existing sessions, including this one.
    const passwordHash = await bcrypt.hash(input.newPassword, 12);
    await db.updateUserPassword(user.id, passwordHash);

    await createAuditLog({
      userId: user.id,
      userRole: user.dropiRole,
      action: "auth.change_password",
      resourceType: "user",
      resourceId: String(user.id),
      severity: "warning",
      channel: user.channel as any,
      isAIAction: user.isAIAgent,
      isPhantomMode: false,
      ipAddress: getClientIp(ctx.req),
      userAgent: getDeviceInfo(ctx.req),
      details: { sessionsRevoked: true },
    });

    return { success: true, reauthenticationRequired: true };
  }),

  // Verify email with 6-digit code.
  verifyEmail: protectedProcedure.input(z.object({
    code: z.string().length(6),
  })).mutation(async ({ input, ctx }) => {
    const userId = ctx.user!.id;
    const user = await db.getUserById(userId);
    if (!user) throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });

    if (user.emailVerified) {
      return { success: true, message: "Email already verified" };
    }

    if (
      !verifyOneTimeCode(
        user.emailVerifyToken,
        "email-verification",
        input.code,
      )
    ) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid verification code" });
    }

    if (isOneTimeCodeExpired(user.emailVerifyExpires)) {
      await db.clearEmailVerifyToken(userId, user);
      throw new TRPCError({ code: "BAD_REQUEST", message: "Verification code has expired. Please request a new one." });
    }

    if (!ctx.session) throw new TRPCError({ code: "UNAUTHORIZED", message: "Sign in again to verify your email." });
    if (!await db.markEmailVerified(userId, user, ctx.session.id)) {
      if ((await db.getUserById(userId))?.emailVerified) return { success: true, message: "Email already verified" };
      throw new TRPCError({ code: "CONFLICT", message: "This verification code changed or expired. Use the most recent code." });
    }

    await createAuditLog({
      userId,
      userRole: user.dropiRole,
      action: "auth.email_verified",
      resourceType: "user",
      resourceId: String(userId),
      severity: "info",
      channel: user.channel as any,
      isAIAction: user.isAIAgent,
      isPhantomMode: false,
      ipAddress: getClientIp(ctx.req),
      userAgent: getDeviceInfo(ctx.req),
    });

    return { success: true, message: "Email verified successfully" };
  }),

  // Resend verification code.
  resendVerificationCode: protectedProcedure.mutation(async ({ ctx }) => {
    const userId = ctx.user!.id;
    console.log("[EMAIL VERIFY] request_received authenticated_user=yes");

    const user = await db.getUserById(userId);
    if (!user) throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });

    if (user.emailVerified) {
      return { success: true, alreadyVerified: true, message: "Email already verified" };
    }

    if (!user.email) {
      console.error("[EMAIL VERIFY] mail_transport_invoked=no code_persisted=no response_status=failure reason=no_email");
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "No email address on file. Please contact support.",
      });
    }

    if (shouldThrottleVerificationResend(user.emailVerifyToken, user.emailVerifyExpires)) {
      throw new TRPCError({
        code: "TOO_MANY_REQUESTS",
        message: "Please wait one minute before requesting another verification code.",
      });
    }

    if (!ctx.session) throw new TRPCError({ code: "UNAUTHORIZED", message: "Sign in again to request a verification code." });
    const issued = issueEmailVerificationCode();
    const reserved = await db.setEmailVerifyToken(userId, issued.emailVerifyToken, issued.emailVerifyExpires, user, ctx.session.id);
    if (!reserved) {
      if ((await db.getUserById(userId))?.emailVerified) {
        return { success: true, alreadyVerified: true, message: "Email already verified" };
      }
      throw new TRPCError({ code: "CONFLICT", message: "The account or verification request changed. Refresh your session before requesting another code." });
    }
    console.log("[EMAIL VERIFY] code_persisted=yes");

    console.log("[EMAIL VERIFY] mail_transport_invoked=yes");
    const sent = await sendVerificationEmail(user.email, issued.code);
    console.log(`[EMAIL VERIFY] mail_delivery_success=${sent}`);

    if (!sent) {
      await db.clearEmailVerifyToken(userId, issued);
      console.error("[EMAIL VERIFY] response_status=failure reason=delivery_failed");
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "Unable to send verification code right now. Please try again later.",
      });
    }

    await createAuditLog({
      userId,
      userRole: user.dropiRole,
      action: "auth.resend_verification",
      resourceType: "user",
      resourceId: String(userId),
      severity: "info",
      channel: user.channel as any,
      isAIAction: user.isAIAgent,
      isPhantomMode: false,
      ipAddress: getClientIp(ctx.req),
      userAgent: getDeviceInfo(ctx.req),
    });

    console.log("[EMAIL VERIFY] response_status=success");
    return { success: true, alreadyVerified: false, message: "Verification code sent" };
  }),

  savedAddresses: protectedProcedure.input(preferenceScope).query(async ({ input, ctx }) => {
    const ownerId = requireSavedAddressOwner(ctx, input.expectedUserId);
    const database = await db.getDb();
    if (!database) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Saved addresses are unavailable." });
    return readSavedAddresses(database, ownerId);
  }),

  changeSavedAddress: protectedProcedure.input(preferenceScope.and(addressChangeSchema)).mutation(async ({ input, ctx }) => {
    const ownerId = requireSavedAddressOwner(ctx, input.expectedUserId);
    const database = await db.getDb();
    if (!database) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Saved addresses are unavailable." });
    return database.transaction(async (tx) => {
      // The quota check, duplicate check and erasure all serialize on the account row.
      const [owner] = await tx.select({ isActive: users.isActive, isAIAgent: users.isAIAgent })
        .from(users).where(eq(users.id, ownerId)).for("update");
      if (!owner?.isActive || owner.isAIAgent) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Saved addresses require your own active account session." });
      }

      const owned = eq(savedAccountAddresses.ownerId, ownerId);
      if (input.action === "remove") {
        const selected = and(owned, eq(savedAccountAddresses.id, input.id));
        if (input.expectedAddress) {
          const [original] = await tx.select(savedAddressFields).from(savedAccountAddresses).where(selected).limit(1);
          // A prior removal can have committed before its response reached the app.
          if (original) requireUnchangedSavedAddress(savedAddressForClient(original), input.expectedAddress);
        }
        await tx.delete(savedAccountAddresses).where(selected);
      } else {
        const addresses = await readSavedAddresses(tx, ownerId);
        const original = addresses.find(({ id }) => id === input.id);
        // A retry derives the requested point from the same address the user edited.
        const previous = input.expectedAddress ?? original;
        // The save input trims street text. A legacy row can still have outer spaces.
        const location = input.capturedLocation === undefined
          ? (previous?.address.trim() === input.address ? previous.location : null)
          : input.capturedLocation;
        const desired = { label: input.label, address: input.address, location };

        if (input.expectedAddress) {
          if (!input.id) throw new TRPCError({ code: "BAD_REQUEST", message: "An address ID is required for this edit." });
          if (!sameSavedAddressSnapshot(original, input.expectedAddress) && sameSavedAddressSnapshot(original, desired)) {
            return addresses;
          }
          requireUnchangedSavedAddress(original, input.expectedAddress);
        }
        const labelKey = input.label.normalize("NFC").toLowerCase();
        const duplicate = addresses.find(({ label, id }) =>
          id !== input.id && label.trim().normalize("NFC").toLowerCase() === labelKey);
        if (duplicate) {
          if (!input.id && sameSavedAddressSnapshot(duplicate, desired)) {
            return addresses;
          }
          throw new TRPCError({ code: "CONFLICT", message: "Use a different label for this address." });
        }

        const labelIsVisible = hasVisibleMarketplaceText(desired.label);
        const addressIsVisible = hasVisibleMarketplaceText(desired.address);
        if (!labelIsVisible || !addressIsVisible) {
          // A legacy save already reflected by the current row can still be confirmed.
          if (sameSavedAddressSnapshot(original, desired)) return addresses;
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: labelIsVisible ? "Enter a readable street address." : "Enter a readable address label.",
          });
        }

        if (input.id) {
          if (!original) {
            throw new TRPCError({ code: "NOT_FOUND", message: "This saved address is unavailable." });
          }
          await tx.update(savedAccountAddresses).set(desired)
            .where(and(owned, eq(savedAccountAddresses.id, input.id)));
        } else {
          if (addresses.length >= SAVED_ADDRESS_LIMIT) {
            throw new TRPCError({ code: "BAD_REQUEST", message: "Remove a saved address before adding another." });
          }
          await tx.insert(savedAccountAddresses).values({
            id: randomUUID(), ownerId, label: input.label, address: input.address, location: input.capturedLocation ?? null,
          });
        }
      }
      return readSavedAddresses(tx, ownerId);
    });
  }),

  currencyPreference: protectedProcedure.input(preferenceScope).query(async ({ input, ctx }) => {
    const ownerId = requirePersonalCurrencySettings(ctx, input.expectedUserId);
    const database = await db.getDb();
    if (!database) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Display currency is unavailable." });
    return readCurrencyPreference(database, ownerId);
  }),

  setCurrencyPreference: protectedProcedure.input(preferenceScope.extend({
    displayCurrency: fiatCurrency.nullable(),
  })).mutation(async ({ input, ctx }) => {
    const ownerId = requirePersonalCurrencySettings(ctx, input.expectedUserId);
    const database = await db.getDb();
    if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });

    return database.transaction(async (tx) => {
      // Keep the account row locked through confirmation, including when a second session saves.
      await tx.update(users).set({ displayCurrency: input.displayCurrency }).where(personalAccountFilter(ownerId));
      return readCurrencyPreference(tx, ownerId);
    });
  }),

  profileLanguage: protectedProcedure.input(preferenceScope).query(async ({ input, ctx }) => {
    const ownerId = requireProfileLanguageOwner(ctx, input.expectedUserId);
    const database = await db.getDb();
    if (!database) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Profile language is unavailable." });
    return readProfileLanguage(database, ownerId);
  }),

  setProfileLanguage: protectedProcedure.input(preferenceScope.extend({
    profileLanguage,
  })).mutation(async ({ input, ctx }) => {
    const ownerId = requireProfileLanguageOwner(ctx, input.expectedUserId);
    const database = await db.getDb();
    if (!database) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Profile language is unavailable." });
    return database.transaction(async (tx) => {
      await tx.update(users).set({ profileLanguage: input.profileLanguage }).where(personalAccountFilter(ownerId));
      return readProfileLanguage(tx, ownerId);
    });
  }),

  updateProfile: protectedProcedure.input(z.object({
    name: z.string().min(2).optional(),
    zone: z.string().optional(),
    profilePhotoUrl: z.string().optional(),
  })).mutation(async ({ input, ctx }) => {
    const database = await db.getDb();
    if (!database) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Profile settings are unavailable." });
    const owner = and(eq(users.id, ctx.user!.id), eq(users.isActive, true));
    const changes: Partial<Pick<typeof users.$inferInsert, "name" | "zone" | "profilePhotoUrl">> = {};
    if (input.name) changes.name = input.name;
    if (input.zone !== undefined) changes.zone = input.zone;
    if (input.profilePhotoUrl !== undefined) changes.profilePhotoUrl = input.profilePhotoUrl || null;

    return database.transaction(async (tx) => {
      // Read back the state committed by this change before another session can update it.
      if (Object.keys(changes).length > 0) {
        await tx.update(users).set(changes).where(owner);
      }
      const [updated] = await tx.select().from(users).where(owner).limit(1);
      if (!updated) throw new TRPCError({ code: "FORBIDDEN", message: "The account is unavailable." });
      return accountProfile(updated);
    });
  }),

  uploadProfilePhoto: protectedProcedure.input(z.object({
    fileBase64: z.string(), // base64-encoded image
    contentType: z.string().default("image/jpeg"),
    fileName: z.string().default("profile.jpg"),
  })).mutation(async ({ input, ctx }) => {
    const { storagePut } = await import("./storage");
    const userId = ctx.user!.id;

    // Validate file size (max 5MB)
    const sizeBytes = Buffer.from(input.fileBase64, "base64").length;
    if (sizeBytes > 5 * 1024 * 1024) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "File too large. Maximum 5MB." });
    }

    // Validate content type
    const allowed = ["image/jpeg", "image/png", "image/webp"];
    if (!allowed.includes(input.contentType)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Only JPEG, PNG, and WebP images are allowed." });
    }

    // Upload to S3
    const ext = input.contentType.split("/")[1] || "jpg";
    const key = `profile-photos/user_${userId}.${ext}`;
    const buffer = Buffer.from(input.fileBase64, "base64");
    const { url } = await storagePut(key, buffer, input.contentType);

    // Save URL to user record
    const db2 = await db.getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });
    const { users } = await import("../drizzle/schema");
    const { eq } = await import("drizzle-orm");
    await db2.update(users).set({ profilePhotoUrl: url }).where(eq(users.id, userId));

    return { success: true, url };
  }),
});

// ===== ADMIN AUTH ROUTER =====
export const adminAuthRouter = router({
  listUsers: adminProcedure.input(z.object({
    channel: z.enum(["C1", "C2", "C3", "ADMIN"]).optional(),
    role: z.string().optional(),
    search: z.string().optional(),
    page: z.number().min(1).default(1),
    limit: z.number().min(1).max(100).default(50),
  }).default({ page: 1, limit: 50 })).query(async ({ input }) => {
    const page = await db.listUsers(input);
    return { users: page.users.map(accountProfile), total: page.total };
  }),

  phantomLogin: adminProcedure.input(z.object({
    targetUserId: z.number(),
  })).mutation(async ({ input, ctx }) => {
    const user = ctx.user!;
    const targetUser = await db.getUserById(input.targetUserId);
    if (!targetUser) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Target user not found" });
    }

    // Create phantom session token
    const token = await sdk.createSessionToken(targetUser.openId, {
      name: `[PHANTOM] ${targetUser.name}`,
      expiresInMs: 2 * 60 * 60 * 1000,
      phantomAdminId: user.id,
    });

    // Store phantom session
    await db.createSession({
      userId: targetUser.id,
      token,
      deviceInfo: getDeviceInfo(ctx.req),
      ipAddress: getClientIp(ctx.req),
      isPhantom: true,
      phantomAdminId: user.id,
      expiresAt: new Date(Date.now() + 2 * 60 * 60 * 1000), // 2 hours for phantom
    });

    // CRITICAL audit log
    await createAuditLog({
      userId: user.id,
      userRole: user.dropiRole,
      action: "admin.phantom_login",
      resourceType: "user",
      resourceId: String(input.targetUserId),
      severity: "critical",
      channel: "ADMIN",
      isAIAction: user.isAIAgent,
      isPhantomMode: true,
      phantomAdminId: user.id,
      ipAddress: getClientIp(ctx.req),
      userAgent: getDeviceInfo(ctx.req),
      details: { targetUser: targetUser.email, targetRole: targetUser.dropiRole },
    });

    return { token, user: accountProfile(targetUser) };
  }),

  exitPhantom: phantomProcedure.mutation(async ({ ctx }) => {
    let phantomAdminId: number;
    try {
      phantomAdminId = requirePhantomAdminId(ctx.session);
    } catch {
      throw new TRPCError({ code: "FORBIDDEN", message: "Current session is not a valid phantom session" });
    }
    if (!ctx.sessionToken) {
      throw new TRPCError({ code: "FORBIDDEN", message: "Phantom session token is unavailable" });
    }

    const targetUser = ctx.user!;
    const adminUser = await db.getUserById(phantomAdminId);
    const isAdmin = adminUser?.role === "admin" || adminUser?.dropiRole === "system_administrator";
    if (!adminUser || !adminUser.isActive || !isAdmin) {
      throw new TRPCError({ code: "FORBIDDEN", message: "Phantom administrator is no longer authorized" });
    }

    await db.deleteSessionByToken(ctx.sessionToken);
    const token = await sdk.createSessionToken(adminUser.openId, {
      name: adminUser.name || "",
      expiresInMs: 7 * 24 * 60 * 60 * 1000,
    });
    await db.createSession({
      userId: adminUser.id,
      token,
      deviceInfo: getDeviceInfo(ctx.req),
      ipAddress: getClientIp(ctx.req),
      isPhantom: false,
      phantomAdminId: null,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });

    await createAuditLog({
      userId: adminUser.id,
      userRole: adminUser.dropiRole,
      action: "admin.phantom_exit",
      resourceType: "user",
      resourceId: String(targetUser.id),
      severity: "critical",
      channel: "ADMIN",
      isAIAction: adminUser.isAIAgent,
      isPhantomMode: true,
      phantomAdminId,
      ipAddress: getClientIp(ctx.req),
      userAgent: getDeviceInfo(ctx.req),
      details: {
        targetUserId: targetUser.id,
        targetRole: targetUser.dropiRole,
        targetChannel: targetUser.channel,
      },
    });

    return { token, user: accountProfile(adminUser) };
  }),

  toggleUserActive: adminProcedure.input(z.object({
    userId: z.number(),
    isActive: z.boolean(),
  })).mutation(async ({ input, ctx }) => {
    const user = ctx.user!;
    const targetUser = await db.getUserById(input.userId);
    if (!targetUser) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Target user not found" });
    }
    if (!input.isActive && input.userId === user.id) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Administrators cannot deactivate their own active session.",
      });
    }

    // Deactivation revokes every target session inside the same DB transaction.
    await db.toggleUserActive(input.userId, input.isActive);

    await createAuditLog({
      userId: user.id,
      userRole: user.dropiRole,
      action: input.isActive ? "admin.activate_user" : "admin.deactivate_user",
      resourceType: "user",
      resourceId: String(input.userId),
      severity: "critical",
      channel: "ADMIN",
      isAIAction: user.isAIAgent,
      isPhantomMode: false,
      ipAddress: getClientIp(ctx.req),
      userAgent: getDeviceInfo(ctx.req),
      details: {
        targetUserId: input.userId,
        targetRole: targetUser.dropiRole,
        targetChannel: targetUser.channel,
        isActive: input.isActive,
        sessionsRevoked: !input.isActive,
      },
    });

    return { success: true };
  }),

  changeUserRole: adminProcedure.input(z.object({
    userId: z.number(),
    dropiRole: z.string(),
    channel: z.enum(["C1", "C2", "C3", "ADMIN"]),
  })).mutation(async ({ input, ctx }) => {
    const user = ctx.user!;
    const targetUser = await db.getUserById(input.userId);
    const oldRole = targetUser?.dropiRole;
    const oldChannel = targetUser?.channel;

    await db.changeUserRole(input.userId, input.dropiRole, input.channel);

    await createAuditLog({
      userId: user.id,
      userRole: user.dropiRole,
      action: "admin.change_role",
      resourceType: "user",
      resourceId: String(input.userId),
      severity: "critical",
      channel: "ADMIN",
      isAIAction: user.isAIAgent,
      isPhantomMode: false,
      ipAddress: getClientIp(ctx.req),
      userAgent: getDeviceInfo(ctx.req),
      details: { oldRole, oldChannel, newRole: input.dropiRole, newChannel: input.channel },
    });

    return { success: true };
  }),
});
