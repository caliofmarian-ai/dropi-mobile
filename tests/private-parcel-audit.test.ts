import { describe, expect, it, vi } from "vitest";
import { logProcedureCall } from "../server/audit-middleware";
import type { TrpcContext } from "../server/_core/context";

const { createAuditLog } = vi.hoisted(() => ({ createAuditLog: vi.fn() }));
vi.mock("../server/db", () => ({ createAuditLog }));

describe("P2P audit minimization", () => {
  it.each([
    ["p2p.createCommunityOffer", "mutation", "WRITE"],
    ["p2p.createCommunityOfferWithReceipt", "mutation", "WRITE"],
    ["p2p.myCommunityOfferSubmissionReceipt", "query", "READ"],
  ] as const)("omits Community Offer upload and attempt input for %s", async (path, procedureType, accessKind) => {
    for (const success of [true, false]) {
      await logProcedureCall({
        ctx: { user: { id: 41, channel: "C1", dropiRole: "customer" }, req: { headers: {} } } as TrpcContext,
        path, procedureType, startTime: Date.now(), success,
        input: { attemptId: "synthetic-attempt", images: [{ fileBase64: "synthetic-photo", fileName: "synthetic-device.jpg" }] },
      });
      expect(createAuditLog).toHaveBeenLastCalledWith(expect.objectContaining({
        userId: 41, action: path,
        details: expect.objectContaining({ accessKind, input: null, decision: null, success }),
      }));
    }
  });

  it("omits a private address mutation's label, id, address and point from generic audit details", async () => {
    await logProcedureCall({
      ctx: { user: { id: 41, channel: "C1", dropiRole: "customer" }, req: { headers: {} } } as TrpcContext,
      path: "dropiAuth.changeSavedAddress", procedureType: "mutation", startTime: Date.now(), success: true,
      input: {
        id: "synthetic-address-id", label: "Synthetic label", address: "Synthetic lane",
        capturedLocation: { latitude: 10, longitude: 20 },
      },
    });
    expect(createAuditLog).toHaveBeenLastCalledWith(expect.objectContaining({
      resourceId: null, details: expect.objectContaining({ input: null, decision: null }),
    }));
  });

  it.each([true, false])("omits raw parcel input when success is %s", async (success) => {
    await logProcedureCall({
      ctx: {
        user: { id: 41, channel: "C1", dropiRole: "customer" },
        req: { headers: {}, ip: "127.0.0.1" },
      } as TrpcContext,
      path: "p2p.createPrivateParcel",
      procedureType: "mutation",
      startTime: Date.now(),
      success,
      input: {
        id: "raw-extra-field",
        pickupAddress: "Example pickup",
        deliveryAddress: "Example destination",
        packageDescription: "Example contents",
        pickupLocation: { latitude: 10, longitude: 20 },
        deliveryLocation: { latitude: 30, longitude: 40 },
        weightGrams: 500,
      },
    });
    expect(createAuditLog).toHaveBeenLastCalledWith(expect.objectContaining({
      userId: 41,
      action: "p2p.createPrivateParcel",
      resourceId: null,
      details: expect.objectContaining({ accessKind: "WRITE", input: null, decision: null, success }),
    }));
  });
});
