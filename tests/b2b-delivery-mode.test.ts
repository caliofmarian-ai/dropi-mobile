import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { b2bDeliveryModeLabel } from "../shared/b2b-delivery-mode";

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
});
