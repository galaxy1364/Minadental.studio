-- Apply only to an authorized isolated fixture database first.
-- Production application requires separate migration approval and backup.
BEGIN;
CREATE TABLE IF NOT EXISTS revoked_staff_sessions (
  session_id text PRIMARY KEY,
  staff_id text NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS revoked_staff_sessions_expiry_idx ON revoked_staff_sessions (expires_at);
COMMIT;
-- Expired rows may later be removed by a separately reviewed retention job.
-- Never remove unexpired revocations: that can reactivate a stolen token.
