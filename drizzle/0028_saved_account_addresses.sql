CREATE TABLE `savedAccountAddresses` (
  `id` varchar(36) NOT NULL,
  `ownerId` int NOT NULL,
  `label` varchar(48) NOT NULL,
  `address` text NOT NULL,
  PRIMARY KEY (`id`),
  KEY `saved_account_addresses_owner` (`ownerId`),
  CONSTRAINT `savedAccountAddresses_ownerId_users_id_fk`
    FOREIGN KEY (`ownerId`) REFERENCES `users` (`id`) ON DELETE CASCADE
);
