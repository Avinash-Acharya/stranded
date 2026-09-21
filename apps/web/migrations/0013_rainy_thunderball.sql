CREATE TABLE `auto_topup` (
	`organization_id` text PRIMARY KEY NOT NULL,
	`subscription_id` text,
	`threshold_cents` integer NOT NULL,
	`amount_cents` integer NOT NULL,
	`last_charged_at` integer,
	`last_error` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade
);
