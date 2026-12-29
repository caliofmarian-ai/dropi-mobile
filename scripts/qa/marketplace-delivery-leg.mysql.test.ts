import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { deliveries, orders } from "../../drizzle/schema";
import { getDb } from "../../server/db";
import {
  loadLatestMarketplaceDeliveries,
  readMarketplaceTransportAssignment,
} from "../../server/marketplace-courier-transport";

it("returns only the latest leg of each selected order, including a newer leg for a different courier", async () => {
  const database = new URL(process.env.DATABASE_URL || "");
  expect(database.hostname).toBe("127.0.0.1");
  expect(database.pathname).toBe("/dropi_privacy_qa");
  const db = (await getDb())!;
  const [first, second, unrelated, empty] = await db.insert(orders).values(
    Array.from({ length: 4 }, () => ({
      orderUid: randomUUID(), customerId: 1, merchantId: 2, pilotId: 21, status: "in_execution" as const,
    })),
  ).$returningId();

  const recordedAt = new Date("2026-12-29T12:00:00Z");
  const earlier = new Date(recordedAt.getTime() - 60_000);
  await db.insert(deliveries).values([
    { orderId: first.id, pilotId: 21, droneId: "Older vehicle", updatedAt: recordedAt },
    { orderId: first.id, pilotId: 22, droneId: "Current vehicle", updatedAt: recordedAt },
    { orderId: second.id, pilotId: 21, droneId: "Other order vehicle", updatedAt: recordedAt },
    { orderId: second.id, pilotId: 22, droneId: "Higher ID but earlier", updatedAt: earlier },
    { orderId: unrelated.id, pilotId: 21, droneId: "Unrelated vehicle", updatedAt: recordedAt },
  ].map((row) => ({ ...row, deliveryUid: randomUUID(), status: "in_flight" as const })));

  const legs = await loadLatestMarketplaceDeliveries(db, [first.id, second.id, empty.id]);
  expect(legs.size).toBe(2);
  expect(legs.get(first.id)).toMatchObject({ pilotId: 22, droneId: "Current vehicle" });
  expect(legs.get(second.id)).toMatchObject({ pilotId: 21, droneId: "Other order vehicle" });
  expect(readMarketplaceTransportAssignment(
    { id: first.id, pilotId: 21, status: "in_execution" }, legs.get(first.id),
  )).toBeNull();
  expect(readMarketplaceTransportAssignment(
    { id: second.id, pilotId: 21, status: "in_execution" }, legs.get(second.id),
  )?.vehicleId).toBe("Other order vehicle");
});
