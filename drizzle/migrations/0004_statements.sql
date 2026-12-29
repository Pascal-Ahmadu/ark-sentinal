CREATE TABLE `statement_lines` (
	`id` text PRIMARY KEY NOT NULL,
	`statement_id` text NOT NULL,
	`line` integer NOT NULL,
	`date` text NOT NULL,
	`description` text NOT NULL,
	`reference` text NOT NULL,
	`direction` text NOT NULL,
	`amount_kobo` integer NOT NULL,
	`balance_kobo` integer,
	`status` text NOT NULL,
	`matched_transaction_id` text,
	`ledger_amount_kobo` integer,
	`ledger_direction` text
);
--> statement-breakpoint
CREATE INDEX `statement_lines_statement_idx` ON `statement_lines` (`statement_id`);--> statement-breakpoint
CREATE INDEX `statement_lines_txn_idx` ON `statement_lines` (`matched_transaction_id`);--> statement-breakpoint
CREATE TABLE `statements` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`company_id` text NOT NULL,
	`file_name` text NOT NULL,
	`content_hash` text NOT NULL,
	`uploaded_by` text NOT NULL,
	`created_at` text NOT NULL,
	`period_from` text,
	`period_to` text,
	`lines_read` integer NOT NULL,
	`matched` integer NOT NULL,
	`mismatched` integer NOT NULL,
	`statement_only` integer NOT NULL,
	`ledger_only` integer NOT NULL,
	`issues` text NOT NULL,
	`missing_transaction_ids` text NOT NULL,
	`statement_opening_kobo` integer,
	`statement_closing_kobo` integer,
	`ledger_opening_kobo` integer NOT NULL,
	`ledger_closing_kobo` integer NOT NULL,
	`difference_kobo` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `statements_account_hash_uq` ON `statements` (`account_id`,`content_hash`);--> statement-breakpoint
CREATE INDEX `statements_account_idx` ON `statements` (`account_id`);--> statement-breakpoint
CREATE INDEX `statements_company_idx` ON `statements` (`company_id`);--> statement-breakpoint
CREATE INDEX `statements_created_idx` ON `statements` (`created_at`);