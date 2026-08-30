ALTER TABLE `member` ADD `username` text;--> statement-breakpoint
CREATE UNIQUE INDEX `member_org_username_uidx` ON `member` (`organization_id`,`username`);