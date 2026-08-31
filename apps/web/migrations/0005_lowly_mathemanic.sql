CREATE TABLE `feedback_post` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`organization_id` text,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`body` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `feedback_post_userId_idx` ON `feedback_post` (`user_id`);--> statement-breakpoint
CREATE INDEX `feedback_post_status_idx` ON `feedback_post` (`status`);--> statement-breakpoint
CREATE INDEX `feedback_post_createdAt_idx` ON `feedback_post` (`created_at`);--> statement-breakpoint
CREATE TABLE `feedback_vote` (
	`id` text PRIMARY KEY NOT NULL,
	`post_id` text NOT NULL,
	`user_id` text NOT NULL,
	`value` integer NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`post_id`) REFERENCES `feedback_post`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `feedback_vote_post_user_uidx` ON `feedback_vote` (`post_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `feedback_vote_postId_idx` ON `feedback_vote` (`post_id`);