-- Minimal disposable synthetic schema for the GATE 000 session/catalog suite.
-- It is intentionally not a production schema migration or a full schema parity test.
CREATE TABLE users (
 id serial PRIMARY KEY, uid text NOT NULL UNIQUE, email text NOT NULL,
 display_name text NOT NULL DEFAULT '', created_at timestamp NOT NULL DEFAULT now(),
 updated_at timestamp NOT NULL DEFAULT now()
);
CREATE TABLE clinics (
 id serial PRIMARY KEY, clinic_id text NOT NULL UNIQUE, clinic_name text NOT NULL,
 owner_email text NOT NULL, services_json text NOT NULL DEFAULT '[]', labs_json text NOT NULL DEFAULT '[]',
 reminder_prefs_json text NOT NULL DEFAULT '{}', next_file_number integer NOT NULL DEFAULT 1050,
 updated_at timestamp NOT NULL DEFAULT now()
);
CREATE TABLE staff_members (
 id text PRIMARY KEY, clinic_id text NOT NULL, name text NOT NULL, email text NOT NULL,
 phone text NOT NULL DEFAULT '', role text NOT NULL, share_model text NOT NULL,
 share_percent integer NOT NULL DEFAULT 50, fixed_surgery_fee integer NOT NULL DEFAULT 0,
 permissions_json text NOT NULL DEFAULT '[]', active boolean NOT NULL DEFAULT true,
 updated_at timestamp NOT NULL DEFAULT now(), UNIQUE (clinic_id,email)
);
CREATE TABLE audit_logs (
 id serial PRIMARY KEY, clinic_id text NOT NULL, actor_uid text NOT NULL, actor_email text NOT NULL,
 action text NOT NULL, entity_type text NOT NULL, entity_id text NOT NULL,
 created_at timestamp NOT NULL DEFAULT now()
);
