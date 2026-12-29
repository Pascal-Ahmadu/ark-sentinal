CREATE TABLE `loan_facilities` (
	`id` text PRIMARY KEY NOT NULL,
	`company_id` text NOT NULL,
	`lender` text NOT NULL,
	`reference` text NOT NULL,
	`principal_kobo` integer NOT NULL,
	`instalment_kobo` integer NOT NULL,
	`frequency` text NOT NULL,
	`first_due_date` text NOT NULL,
	`instalments` integer NOT NULL,
	`grace_days` integer NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `loans_company_idx` ON `loan_facilities` (`company_id`);--> statement-breakpoint
CREATE TABLE `reconciliations` (
	`id` text PRIMARY KEY NOT NULL,
	`company_id` text NOT NULL,
	`account_id` text NOT NULL,
	`file_name` text NOT NULL,
	`created_at` text NOT NULL,
	`created_by` text NOT NULL,
	`period_from` text,
	`period_to` text,
	`line_count` integer NOT NULL,
	`matched` integer NOT NULL,
	`mismatched` integer NOT NULL,
	`statement_only` integer NOT NULL,
	`ledger_only` integer NOT NULL,
	`statement_closing_kobo` integer,
	`ledger_closing_kobo` integer NOT NULL,
	`difference_kobo` integer,
	`detail` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `reconciliations_company_idx` ON `reconciliations` (`company_id`,`created_at`);