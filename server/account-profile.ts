import type { User } from "../drizzle/schema";

// Only fields intended for account screens and client session state may cross this boundary.
export function accountProfile(user: User) {
  return {
    id: user.id,
    openId: user.openId,
    name: user.name,
    email: user.email,
    username: user.username,
    loginMethod: user.loginMethod,
    role: user.role,
    dropiRole: user.dropiRole,
    channel: user.channel,
    zone: user.zone,
    isActive: user.isActive,
    isVerified: user.isVerified,
    emailVerified: user.emailVerified,
    profilePhotoUrl: user.profilePhotoUrl,
    isAIAgent: user.isAIAgent,
    agentMode: user.agentMode,
    humanPairId: user.humanPairId,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    lastSignedIn: user.lastSignedIn,
  };
}
