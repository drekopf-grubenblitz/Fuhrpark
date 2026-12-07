ALTER TABLE fleet_comments ADD COLUMN deleted_at TEXT;
--> statement-breakpoint
ALTER TABLE fleet_comments ADD COLUMN deleted_by TEXT;
