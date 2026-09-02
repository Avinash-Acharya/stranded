ALTER TABLE `user` ADD `plan` text DEFAULT 'pro' NOT NULL;--> statement-breakpoint
ALTER TABLE `user` ADD `plan_granted_at` integer;--> statement-breakpoint
ALTER TABLE `user` ADD `plan_note` text;