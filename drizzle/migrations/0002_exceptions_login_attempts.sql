CREATE TABLE `login_attempts` (
	`id` text PRIMARY KEY NOT NULL,
	`failures` integer NOT NULL,
	`first_failure_at` text NOT NULL,
	`locked_until` text
);
--> statement-breakpoint
ALTER TABLE `import_exceptions` ADD `candidate` text;--> statement-breakpoint
ALTER TABLE `import_exceptions` ADD `status` text DEFAULT 'open' NOT NULL;--> statement-breakpoint
ALTER TABLE `import_exceptions` ADD `resolved_at` text;--> statement-breakpoint
ALTER TABLE `import_exceptions` ADD `resolved_by` text;--> statement-breakpoint
ALTER TABLE `import_exceptions` ADD `resolution_note` text;--> statement-breakpoint
ALTER TABLE `import_exceptions` ADD `posted_transaction_id` text;--> statement-breakpoint
CREATE INDEX `exceptions_status_idx` ON `import_exceptions` (`status`);