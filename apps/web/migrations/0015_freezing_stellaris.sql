CREATE TABLE `agent_review` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`agent_name` text NOT NULL,
	`end_user_id` text NOT NULL,
	`rating` integer NOT NULL,
	`body` text,
	`author_name` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`end_user_id`) REFERENCES `end_user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `agent_review_org_agent_user_uidx` ON `agent_review` (`organization_id`,`agent_name`,`end_user_id`);--> statement-breakpoint
CREATE INDEX `agent_review_org_agent_idx` ON `agent_review` (`organization_id`,`agent_name`);