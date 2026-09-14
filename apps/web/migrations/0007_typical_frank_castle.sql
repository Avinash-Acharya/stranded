CREATE TABLE `end_user` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`user_id` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `end_user_org_user_uidx` ON `end_user` (`organization_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `end_user_organizationId_idx` ON `end_user` (`organization_id`);--> statement-breakpoint
CREATE INDEX `end_user_userId_idx` ON `end_user` (`user_id`);--> statement-breakpoint
CREATE TABLE `end_user_entitlement_event` (
	`id` text PRIMARY KEY NOT NULL,
	`end_user_id` text NOT NULL,
	`agent_name` text NOT NULL,
	`event_type` text NOT NULL,
	`occurred_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`note` text,
	FOREIGN KEY (`end_user_id`) REFERENCES `end_user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `end_user_entitlement_event_endUserId_idx` ON `end_user_entitlement_event` (`end_user_id`);--> statement-breakpoint
CREATE INDEX `end_user_entitlement_event_agentName_idx` ON `end_user_entitlement_event` (`agent_name`);