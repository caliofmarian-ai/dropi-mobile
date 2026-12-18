-- Buyer disclosure receipts only; no acquisition or reservation authority.
CREATE TABLE `p2pFoodAcknowledgements` (
	`id` int AUTO_INCREMENT NOT NULL,
	`buyerId` int NOT NULL,
	`listingId` int NOT NULL,
	`policyVersion` varchar(80) NOT NULL,
	`disclosureRevision` varchar(64) NOT NULL,
	`snapshot` json NOT NULL,
	`acknowledgedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `p2pFoodAcknowledgements_id` PRIMARY KEY(`id`),
	CONSTRAINT `p2pFoodAcknowledgements_buyer_revision_uidx` UNIQUE(`buyerId`,`listingId`,`policyVersion`,`disclosureRevision`)
);

--> statement-breakpoint
ALTER TABLE `p2pFoodAcknowledgements` ADD CONSTRAINT `p2pFoodAcknowledgements_listingId_p2pCommunityListings_id_fk` FOREIGN KEY (`listingId`) REFERENCES `p2pCommunityListings`(`id`) ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX `p2pFoodAcknowledgements_listing_idx` ON `p2pFoodAcknowledgements` (`listingId`);
