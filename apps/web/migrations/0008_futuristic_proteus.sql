CREATE TABLE `agent_listing` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`agent_name` text NOT NULL,
	`display_name` text NOT NULL,
	`category` text,
	`summary` text,
	`purpose` text,
	`pricing_note` text,
	`demo` text NOT NULL,
	`demo_recorded_at` integer,
	`published_at` integer,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `agent_listing_org_agent_uidx` ON `agent_listing` (`organization_id`,`agent_name`);--> statement-breakpoint
CREATE INDEX `agent_listing_publishedAt_idx` ON `agent_listing` (`published_at`);