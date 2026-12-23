CREATE TABLE `events` (
	`owner` text NOT NULL,
	`run` text NOT NULL,
	`seq` integer NOT NULL,
	`token` text NOT NULL,
	`stamp` integer NOT NULL,
	`post` text NOT NULL,
	`snapshot` text NOT NULL,
	PRIMARY KEY(`owner`, `run`, `seq`)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `event_key` ON `events` (`owner`,`run`,`token`);--> statement-breakpoint
CREATE INDEX `recent_events` ON `events` (`owner`,`stamp`);