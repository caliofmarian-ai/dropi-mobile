ALTER TABLE `p2pParcelRequests`
  ADD COLUMN `pickupLocation` json,
  ADD COLUMN `deliveryLocation` json;
