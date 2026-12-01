import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { b2bDeliveries } from "../drizzle/schema";
import type { TrpcContext } from "../server/_core/context";
import { operationsRouter } from "../server/operations-router";
import { b2bDeliveryModeLabel } from "../shared/b2b-delivery-mode";

const { getDb } = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock("../server/db", async (importOriginal) => ({
  ...await importOriginal<typeof import("../server/db")>(),
  getDb,
}));
vi.mock("../server/audit-middleware", () => ({ logProcedureCall: vi.fn().mockResolvedValue(undefined) }));

function missionReader(id = 11) {
  return operationsRouter.createCaller({
    user: { id, role: "user", dropiRole: "delivery_partner", channel: "C1", isActive: true } as TrpcContext["user"],
    req: {} as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  });
}

describe("B2B delivery mode display", () => {
  it("shows a recorded category without turning it into a concrete vehicle", () => {
    expect(b2bDeliveryModeLabel("drone")).toBe("Mode: Drone");
    expect(b2bDeliveryModeLabel("terrestrial")).toBe("Mode: Terrestrial");
  });

  it("uses an unavailable state for absent and unsupported values", () => {
    for (const mode of [null, undefined, "", "auto", "van", "any"]) {
      expect(b2bDeliveryModeLabel(mode)).toBe("Delivery mode unavailable");
    }
  });

  it("uses the stored B2B mode in both role lists", () => {
    const merchantOrders = readFileSync("app/merchant/orders.tsx", "utf8");
    const activeDeliveries = readFileSync("app/(tabs)/active.tsx", "utf8");
    const operations = readFileSync("server/operations-router.ts", "utf8");
    const list = operations.slice(operations.indexOf("myPilotMissions:"), operations.indexOf("myPilotMissionById:"));

    expect(list).toContain("recordedDeliveryMode: row.deliveryMode");
    expect(activeDeliveries).toContain("b2bDeliveryModeLabel(mission.recordedDeliveryMode)");
    expect(merchantOrders).toContain("b2bDeliveryModeLabel(item.deliveryMode)");
    expect(merchantOrders).not.toMatch(/icon: "(🚗|🚁)"/);
  });

  it.each([
    { deliveryMode: null, preferredMode: "drone" },
    { deliveryMode: "terrestrial", preferredMode: "drone" },
    { deliveryMode: "drone", preferredMode: "any" },
  ])("returns $deliveryMode without a vehicle assignment for an eligible B2B reader", async ({ deliveryMode, preferredMode }) => {
    const row = { id: 7, storeId: 3, assignedPilotId: 11, status: "assigned", deliveryMode, preferredMode };
    getDb.mockResolvedValue({
      select: () => ({
        from: (table: object) => ({
          where: () => ({ limit: async () => table === b2bDeliveries ? [row] : [{ name: "QA store" }] }),
        }),
      }),
    });
    expect(await missionReader().myPilotMissionById({ id: 7 })).toMatchObject({
      recordedDeliveryMode: deliveryMode,
      deliveryMode: deliveryMode === "drone" ? "drone" : null,
      vehicleType: null,
    });
  });

  it("distinguishes an unavailable mission read from a genuinely missing mission", async () => {
    getDb.mockResolvedValueOnce(null);
    await expect(missionReader().myPilotMissionById({ id: 7 })).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });

    getDb.mockResolvedValueOnce({
      select: () => ({ from: () => ({ where: () => ({ limit: async () => [] }) }) }),
    });
    await expect(missionReader().myPilotMissionById({ id: 7 })).resolves.toBeNull();
  });

  it("preserves the assigned pilot's access boundary", async () => {
    getDb.mockResolvedValueOnce({
      select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ assignedPilotId: 11 }] }) }) }),
    });
    await expect(missionReader(12).myPilotMissionById({ id: 7 })).rejects.toThrow("Mission not accessible for current user");
  });

  it("offers a retry without exposing cached mission controls after an unavailable read", () => {
    const mission = readFileSync("app/mission/[id].tsx", "utf8");
    const fallback = mission.slice(mission.indexOf("if (!mission)"), mission.indexOf("const syncStatusToServer"));
    expect(mission).toContain("missionReadUnavailable = missionQuery.isError || missionQuery.isPaused");
    expect(mission).toContain("validMissionId && !missionReadUnavailable ? missionQuery.data : null");
    expect(fallback).toContain('showRetry ? "Mission data unavailable" : "Mission not found"');
    expect(fallback).toContain("missionQuery.refetch({ cancelRefetch: false })");
    expect(fallback).not.toContain("pilotUpdateStatus");
  });

  it("uses the recorded mode and exits before rendering execution controls without an assigned vehicle", () => {
    const mission = readFileSync("app/mission/[id].tsx", "utf8");
    const blockedView = mission.slice(mission.indexOf("if (!vehicleType || !vehicleInfo || !modeInfo)"), mission.indexOf("const allChecked"));
    expect(mission).toContain("b2bDeliveryModeLabel(mission.recordedDeliveryMode)");
    expect(blockedView).toContain("{recordedMode}");
    expect(blockedView).toContain("Vehicle assignment unavailable");
    expect(blockedView).not.toMatch(/handleAcceptMission|handleLaunch/);
    expect(mission).not.toContain("mission.deliveryMode");
  });
});
