CREATE TABLE `wallet_entry` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`kind` text NOT NULL,
	`occurred_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`note` text,
	`entry_key` text,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `wallet_entry_org_idx` ON `wallet_entry` (`organization_id`,`occurred_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `wallet_entry_entryKey_uidx` ON `wallet_entry` (`entry_key`);