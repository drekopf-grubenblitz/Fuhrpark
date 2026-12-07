CREATE TABLE fleet_users (
  id TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL UNIQUE,
  user_id TEXT UNIQUE,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','editor')),
  active INTEGER NOT NULL CHECK (active IN (0,1)),
  owner INTEGER NOT NULL DEFAULT 0 CHECK (owner IN (0,1)),
  version INTEGER NOT NULL DEFAULT 1
);
--> statement-breakpoint
CREATE UNIQUE INDEX fleet_one_owner ON fleet_users(owner) WHERE owner = 1;
--> statement-breakpoint
CREATE TABLE fleet_access_audit (
  id TEXT PRIMARY KEY NOT NULL,
  actor TEXT NOT NULL,
  email TEXT NOT NULL,
  before_state TEXT,
  after_state TEXT,
  changed_at TEXT NOT NULL
);
