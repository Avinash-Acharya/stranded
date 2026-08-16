CREATE TABLE `activation_event` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`kind` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `activation_event_organizationId_idx` ON `activation_event` (`organization_id`);--> statement-breakpoint
CREATE INDEX `activation_event_kind_idx` ON `activation_event` (`kind`);--> statement-breakpoint
CREATE TABLE `captured_email` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `captured_email_email_idx` ON `captured_email` (`email`);