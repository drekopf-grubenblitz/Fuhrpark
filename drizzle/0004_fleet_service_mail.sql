CREATE TABLE fleet_service_mail (
  id TEXT PRIMARY KEY NOT NULL,
  order_kind TEXT NOT NULL DEFAULT 'services' CHECK (order_kind = 'services'),
  order_id TEXT NOT NULL,
  mail_kind TEXT NOT NULL CHECK (mail_kind IN ('request','reminder','confirmation')),
  opened_by TEXT NOT NULL,
  opened_at TEXT NOT NULL,
  sent_by TEXT,
  sent_at TEXT,
  FOREIGN KEY (order_kind, order_id) REFERENCES fleet_records(kind,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX fleet_service_mail_order ON fleet_service_mail (order_id,opened_at DESC);
