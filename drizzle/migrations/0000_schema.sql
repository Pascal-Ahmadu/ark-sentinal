CREATE TABLE `accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`company_id` text NOT NULL,
	`bank` text NOT NULL,
	`account_suffix` text NOT NULL,
	`opening_balance_kobo` integer NOT NULL,
	`opening_date` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `accounts_company_idx` ON `accounts` (`company_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `accounts_bank_suffix_uq` ON `accounts` (`bank`,`account_suffix`);--> statement-breakpoint
CREATE TABLE `alerts` (
	`id` text PRIMARY KEY NOT NULL,
	`company_id` text NOT NULL,
	`account_id` text,
	`rule` text NOT NULL,
	`severity` text NOT NULL,
	`status` text NOT NULL,
	`message` text NOT NULL,
	`data` text NOT NULL,
	`transaction_ids` text NOT NULL,
	`fingerprint` text NOT NULL,
	`created_at` text NOT NULL,
	`resolved_at` text,
	`resolution_note` text
);
--> statement-breakpoint
CREATE INDEX `alerts_company_idx` ON `alerts` (`company_id`);--> statement-breakpoint
CREATE INDEX `alerts_status_idx` ON `alerts` (`status`);--> statement-breakpoint
CREATE UNIQUE INDEX `alerts_fingerprint_uq` ON `alerts` (`fingerprint`);--> statement-breakpoint
CREATE TABLE `audit_log` (
	`id` text PRIMARY KEY NOT NULL,
	`actor_user_id` text NOT NULL,
	`action` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`at` text NOT NULL,
	`details` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `audit_log_entity_idx` ON `audit_log` (`entity_type`,`entity_id`);--> statement-breakpoint
CREATE INDEX `audit_log_at_idx` ON `audit_log` (`at`);--> statement-breakpoint
CREATE INDEX `audit_log_action_idx` ON `audit_log` (`action`);--> statement-breakpoint
CREATE TABLE `companies` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`sector` text NOT NULL,
	`liquidity_floor_kobo` integer NOT NULL,
	`large_transfer_threshold_kobo` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `credentials` (
	`id` text PRIMARY KEY NOT NULL,
	`password_hash` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `emails` (
	`id` text PRIMARY KEY NOT NULL,
	`import_run_id` text NOT NULL,
	`message_id` text NOT NULL,
	`from_address` text NOT NULL,
	`from_name` text NOT NULL,
	`to_address` text NOT NULL,
	`subject` text NOT NULL,
	`received_at` text NOT NULL,
	`content_type` text NOT NULL,
	`body` text NOT NULL,
	`body_text` text NOT NULL,
	`content_hash` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `emails_run_idx` ON `emails` (`import_run_id`);--> statement-breakpoint
CREATE INDEX `emails_message_idx` ON `emails` (`message_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `emails_content_hash_uq` ON `emails` (`content_hash`);--> statement-breakpoint
CREATE TABLE `import_exceptions` (
	`id` text PRIMARY KEY NOT NULL,
	`import_run_id` text NOT NULL,
	`email_id` text NOT NULL,
	`reason` text NOT NULL,
	`message` text NOT NULL,
	`bank` text,
	`account_suffix` text,
	`reference` text,
	`duplicate_of_transaction_id` text
);
--> statement-breakpoint
CREATE INDEX `exceptions_run_idx` ON `import_exceptions` (`import_run_id`);--> statement-breakpoint
CREATE INDEX `exceptions_reason_idx` ON `import_exceptions` (`reason`);--> statement-breakpoint
CREATE TABLE `import_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`file_name` text NOT NULL,
	`format` text NOT NULL,
	`actor_user_id` text NOT NULL,
	`started_at` text NOT NULL,
	`finished_at` text,
	`status` text NOT NULL,
	`emails_read` integer NOT NULL,
	`posted` integer NOT NULL,
	`duplicates` integer NOT NULL,
	`set_aside` integer NOT NULL,
	`error` text
);
--> statement-breakpoint
CREATE INDEX `import_runs_started_idx` ON `import_runs` (`started_at`);--> statement-breakpoint
CREATE TABLE `alert_observations` (
	`id` text PRIMARY KEY NOT NULL,
	`alert_id` text NOT NULL,
	`author_user_id` text NOT NULL,
	`text` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `observations_alert_idx` ON `alert_observations` (`alert_id`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`created_at` text NOT NULL,
	`expires_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `sessions_user_idx` ON `sessions` (`user_id`);--> statement-breakpoint
CREATE TABLE `transactions` (
	`id` text PRIMARY KEY NOT NULL,
	`company_id` text NOT NULL,
	`account_id` text NOT NULL,
	`bank` text NOT NULL,
	`account_suffix` text NOT NULL,
	`reference` text NOT NULL,
	`direction` text NOT NULL,
	`amount_kobo` integer NOT NULL,
	`occurred_at` text NOT NULL,
	`description` text NOT NULL,
	`counterparty` text,
	`reported_balance_kobo` integer,
	`source_email_id` text NOT NULL,
	`import_run_id` text NOT NULL,
	`posted_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `transactions_identity_uq` ON `transactions` (`bank`,`account_suffix`,`reference`);--> statement-breakpoint
CREATE INDEX `transactions_account_time_idx` ON `transactions` (`account_id`,`occurred_at`);--> statement-breakpoint
CREATE INDEX `transactions_company_idx` ON `transactions` (`company_id`);--> statement-breakpoint
CREATE INDEX `transactions_run_idx` ON `transactions` (`import_run_id`);--> statement-breakpoint
CREATE INDEX `transactions_email_idx` ON `transactions` (`source_email_id`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`name` text NOT NULL,
	`role` text NOT NULL,
	`party_id` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);--> statement-breakpoint
CREATE INDEX `users_party_idx` ON `users` (`party_id`);