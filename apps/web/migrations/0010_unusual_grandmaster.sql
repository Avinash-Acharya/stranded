CREATE TABLE `payer_binding` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`provider` text NOT NULL,
	`lookup_key` text NOT NULL,
	`end_user_id` text NOT NULL,
	`agent_name` text NOT NULL,
	`plan_id` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`end_user_id`) REFERENCES `end_user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `payer_binding_org_key_uidx` ON `payer_binding` (`organization_id`,`lookup_key`);--> statement-breakpoint
CREATE INDEX `payer_binding_endUserId_idx` ON `payer_binding` (`end_user_id`);--> statement-breakpoint
CREATE TABLE `processor_endpoint` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`provider` text NOT NULL,
	`path_secret_hash` text NOT NULL,
	`signing_secret_ciphertext` text,
	`signing_secret_iv` text,
	`last_event_at` integer,
	`last_error_at` integer,
	`last_error` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `processor_endpoint_org_provider_uidx` ON `processor_endpoint` (`organization_id`,`provider`);--> statement-breakpoint
CREATE TABLE `processor_event` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`provider` text NOT NULL,
	`event_type` text NOT NULL,
	`outcome` text NOT NULL,
	`received_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `processor_event_org_idx` ON `processor_event` (`organization_id`,`received_at`);--> statement-breakpoint
CREATE TABLE `unmatched_payment` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`provider` text NOT NULL,
	`event_id` text NOT NULL,
	`event_type` text NOT NULL,
	`provider_customer_id` text,
	`provider_subscription_id` text,
	`payer_email` text,
	`amount` integer,
	`currency` text,
	`received_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`resolved_at` integer,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `unmatched_payment_org_idx` ON `unmatched_payment` (`organization_id`,`resolved_at`);--> statement-breakpoint
ALTER TABLE `end_user_entitlement_event` ADD `plan_id` text;--> statement-breakpoint
ALTER TABLE `end_user_entitlement_event` ADD `grant_runs` integer;--> statement-breakpoint
ALTER TABLE `end_user_entitlement_event` ADD `expires_at` integer;--> statement-breakpoint
ALTER TABLE `end_user_entitlement_event` ADD `grant_key` text;--> statement-breakpoint
CREATE UNIQUE INDEX `end_user_entitlement_event_grantKey_uidx` ON `end_user_entitlement_event` (`grant_key`);