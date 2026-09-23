CREATE TABLE `notification` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`body` text,
	`href` text,
	`critical` integer DEFAULT false NOT NULL,
	`dedupe_key` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`read_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `notification_user_created_idx` ON `notification` (`user_id`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `notification_user_dedupe_uidx` ON `notification` (`user_id`,`dedupe_key`);--> statement-breakpoint
ALTER TABLE `agent_review` ADD `reply_body` text;--> statement-breakpoint
ALTER TABLE `agent_review` ADD `reply_at` integer;