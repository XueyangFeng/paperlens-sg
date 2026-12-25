CREATE TABLE `papers` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`title` text NOT NULL,
	`created` integer NOT NULL,
	`state` text NOT NULL,
	`count` integer NOT NULL,
	`mode` text NOT NULL,
	`job` text,
	`extension` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `owned` ON `papers` (`owner`,`created`);