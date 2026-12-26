CREATE TABLE `decks` (
	`user_id` text NOT NULL,
	`id` text NOT NULL,
	`title` text NOT NULL,
	`text` text NOT NULL,
	`folder` text DEFAULT '' NOT NULL,
	`label` text DEFAULT '' NOT NULL,
	`rehearsal` text,
	`rev` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	CONSTRAINT `decks_pk` PRIMARY KEY(`user_id`, `id`),
	CONSTRAINT `fk_decks_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `pictures` (
	`user_id` text NOT NULL,
	`hash` text NOT NULL,
	`key` text NOT NULL,
	`type` text NOT NULL,
	`size` integer NOT NULL,
	`width` integer NOT NULL,
	`height` integer NOT NULL,
	`lum` text NOT NULL,
	`ready` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `pictures_pk` PRIMARY KEY(`user_id`, `hash`),
	CONSTRAINT `fk_pictures_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `remotes` (
	`id` text PRIMARY KEY,
	`user_id` text NOT NULL,
	`code_hash` text NOT NULL UNIQUE,
	`phone_hash` text UNIQUE,
	`script` text NOT NULL,
	`state` text NOT NULL,
	`wish` text,
	`wish_seq` integer DEFAULT 0 NOT NULL,
	`phone_seen_at` integer,
	`expires_at` integer NOT NULL,
	CONSTRAINT `fk_remotes_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `shares` (
	`id` text PRIMARY KEY,
	`user_id` text NOT NULL,
	`deck_id` text NOT NULL,
	`token` text NOT NULL UNIQUE,
	`password_hash` text,
	`expires_at` integer,
	`active` integer DEFAULT true NOT NULL,
	`opens` integer DEFAULT 0 NOT NULL,
	`tries` integer DEFAULT 0 NOT NULL,
	`tries_since` integer,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_shares_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `remotes_user_idx` ON `remotes` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `shares_user_deck_idx` ON `shares` (`user_id`,`deck_id`);