import { beforeEach, describe, expect, it, vi } from "vitest";

const authMock = vi.hoisted(() => ({
  getSessionToken: vi.fn(),
}));

vi.mock("../lib/_core/auth", () => authMock);

const { getTrpcAuthHeaders } = await import("../lib/_core/trpc-auth");

describe("getTrpcAuthHeaders", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("uses the canonical mobile session token store for Authorization", async () => {
    authMock.getSessionToken.mockResolvedValue("jwt-session-token");

    await expect(getTrpcAuthHeaders()).resolves.toEqual({
      Authorization: ["Bearer", "jwt-session-token"].join(" "),
    });
  });

  it("omits Authorization when there is no authenticated mobile session", async () => {
    authMock.getSessionToken.mockResolvedValue(null);

    await expect(getTrpcAuthHeaders()).resolves.toEqual({});
  });
});

const webStorage = vi.hoisted(() => ({ multiGet: vi.fn() }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: webStorage }));

describe("web tRPC session headers", () => {
  it.each([
    ["dropi-session", "false", { Authorization: "Bearer dropi-session" }],
    [null, null, {}],
    ["previous-session", "true", {}],
  ])("uses the current DROPi session and keeps demo and cookie-only requests token-free", async (token, demo, headers) => {
    const { getTrpcAuthHeaders: webHeaders } = await import("../lib/_core/trpc-auth.web");
    webStorage.multiGet.mockResolvedValue([["@dropi_token", token], ["@dropi_demo", demo]]);
    await expect(webHeaders()).resolves.toEqual(headers);
    expect(webStorage.multiGet).toHaveBeenCalledWith(["@dropi_token", "@dropi_demo"]);
  });

  it("allows cookie-only requests when browser storage is unavailable", async () => {
    const { getTrpcAuthHeaders: webHeaders } = await import("../lib/_core/trpc-auth.web");
    webStorage.multiGet.mockRejectedValueOnce(new Error("Local storage unavailable"));
    await expect(webHeaders()).resolves.toEqual({});
  });
});
