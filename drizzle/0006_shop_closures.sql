CREATE TABLE `shop_closures` (
	`id` int AUTO_INCREMENT NOT NULL,
	`start_date` date NOT NULL,
	`end_date` date NOT NULL,
	`start_time` time,
	`end_time` time,
	`reason` varchar(255),
	`show_reason` boolean NOT NULL DEFAULT false,
	`created_by` int,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `shop_closures_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `shop_closures` ADD CONSTRAINT `shop_closures_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;