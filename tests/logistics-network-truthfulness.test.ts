import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const screen = readFileSync("app/(tabs)/droneport.tsx", "utf8");

it("keeps the Logistics Network route and displays the unavailable state for all station types", () => {
  const tabs = readFileSync("app/(tabs)/_layout.tsx", "utf8");
  expect(tabs).toMatch(/href: DRONEPORT_ROLES\.includes\(role\) \? "\/droneport" : null/);
  expect(screen).toContain("Live network unavailable");
  expect(screen).toContain("DronePorts, vehicle depots and transfer hubs");
});

it("does not surface sample capacity or dispatch controls while live data is unavailable", () => {
  expect(screen).not.toMatch(
    /\b(?:STATIONS|FlatList|dronesAvailable|vehiclesAvailable|activeTransfers|batteryInventory)\b/,
  );
  expect(screen).not.toMatch(
    /onPress=|Request Drone|Request Vehicle|Initiate Transfer|Schedule Maint\./,
  );
  expect(screen).toContain("Dispatch, transfers and maintenance scheduling are currently unavailable.");
});
