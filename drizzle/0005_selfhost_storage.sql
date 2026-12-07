CREATE TABLE fleet_file_blobs (
  storage_key TEXT PRIMARY KEY NOT NULL,
  content_type TEXT NOT NULL,
  contents BLOB NOT NULL
);
CREATE TABLE fleet_login_states (
  token_hash TEXT PRIMARY KEY NOT NULL,
  state TEXT NOT NULL,
  nonce TEXT NOT NULL,
  verifier TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE TABLE fleet_sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  actor_id TEXT NOT NULL REFERENCES fleet_users(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE INDEX fleet_sessions_expiry ON fleet_sessions(expires);
CREATE INDEX fleet_login_expiry ON fleet_login_states(expires);
