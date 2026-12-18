export function b2bDeliveryModeLabel(mode: unknown): string {
  switch (mode) {
    case "drone":
      return "Mode: Drone";
    case "terrestrial":
      return "Mode: Terrestrial";
    default:
      return "Delivery mode unavailable";
  }
}
