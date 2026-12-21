CREATE TABLE `recurring_series` (
	`id` int AUTO_INCREMENT NOT NULL,
	`client_id` int NOT NULL,
	`service_id` int NOT NULL,
	`staff_id` int NOT NULL,
	`frequency` enum('weekly','biweekly','every_4_weeks','monthly') NOT NULL,
	`time_slot` varchar(8) NOT NULL,
	`start_date` date NOT NULL,
	`occurrences` int NOT NULL,
	`notes` text,
	`is_active` boolean NOT NULL DEFAULT true,
	`created_by` int,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `recurring_series_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `appointments` ADD `recurring_series_id` int;--> statement-breakpoint
ALTER TABLE `recurring_series` ADD CONSTRAINT `recurring_series_client_id_clients_id_fk` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `recurring_series` ADD CONSTRAINT `recurring_series_service_id_services_id_fk` FOREIGN KEY (`service_id`) REFERENCES `services`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `recurring_series` ADD CONSTRAINT `recurring_series_staff_id_users_id_fk` FOREIGN KEY (`staff_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `recurring_series` ADD CONSTRAINT `recurring_series_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `appointments` ADD CONSTRAINT `appointments_recurring_series_id_recurring_series_id_fk` FOREIGN KEY (`recurring_series_id`) REFERENCES `recurring_series`(`id`) ON DELETE set null ON UPDATE no action;