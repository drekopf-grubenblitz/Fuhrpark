CREATE TABLE fleet_records (
  kind TEXT NOT NULL CHECK (kind IN ('vehicles','services','inspections')),
  id TEXT NOT NULL,
  vehicle_id TEXT,
  plate_key TEXT,
  revision TEXT NOT NULL,
  payload TEXT NOT NULL CHECK (json_valid(payload)),
  PRIMARY KEY (kind,id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX fleet_vehicle_plate ON fleet_records (plate_key) WHERE kind = 'vehicles';
--> statement-breakpoint
CREATE INDEX fleet_vehicle_relations ON fleet_records (vehicle_id,kind);
--> statement-breakpoint
CREATE TABLE fleet_comments (
  id TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('vehicles','services')),
  record_id TEXT NOT NULL,
  text TEXT NOT NULL,
  author TEXT NOT NULL,
  authored_at TEXT NOT NULL,
  crossed INTEGER NOT NULL DEFAULT 0 CHECK (crossed IN (0,1)),
  revision TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX fleet_comment_record ON fleet_comments (kind,record_id,authored_at);
--> statement-breakpoint
CREATE TABLE fleet_comment_events (
  id TEXT PRIMARY KEY NOT NULL,
  comment_id TEXT NOT NULL REFERENCES fleet_comments(id),
  action TEXT NOT NULL CHECK (action IN ('crossed','restored')),
  author TEXT NOT NULL,
  occurred_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX fleet_comment_history ON fleet_comment_events (comment_id,occurred_at);
