CREATE TABLE `insights` (
	`id` text PRIMARY KEY NOT NULL,
	`company_id` text,
	`alert_id` text,
	`kind` text NOT NULL,
	`model` text NOT NULL,
	`prompt` text,
	`content` text NOT NULL,
	`snapshot_hash` text NOT NULL,
	`dropped_count` integer NOT NULL,
	`created_at` text NOT NULL,
	`created_by` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `insights_company_idx` ON `insights` (`company_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `insights_alert_idx` ON `insights` (`alert_id`);--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`message` text NOT NULL,
	`href` text NOT NULL,
	`created_at` text NOT NULL,
	`read_at` text
);
--> statement-breakpoint
CREATE INDEX `notifications_user_idx` ON `notifications` (`user_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `monitoring_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`period_from` text,
	`period_to` text,
	`markdown` text NOT NULL,
	`created_at` text NOT NULL,
	`created_by` text NOT NULL,
	`model` text
);
--> statement-breakpoint
CREATE INDEX `reports_created_idx` ON `monitoring_reports` (`created_at`);--> statement-breakpoint
ALTER TABLE `companies` ADD `rule_settings` text;