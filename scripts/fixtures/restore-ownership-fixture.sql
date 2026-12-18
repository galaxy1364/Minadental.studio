-- Supplemental synthetic ownership fixture. No production migration or full-schema parity claim.
CREATE TABLE inventory_items (
 id text PRIMARY KEY, clinic_id text NOT NULL, name text NOT NULL, category text NOT NULL,
 quantity integer NOT NULL DEFAULT 0, min_quantity integer NOT NULL DEFAULT 0,
 unit text NOT NULL DEFAULT 'عدد', expiry_key text NOT NULL DEFAULT '', supplier text NOT NULL DEFAULT '',
 updated_at timestamp NOT NULL DEFAULT now()
);
CREATE TABLE reminders (
 id text PRIMARY KEY, clinic_id text NOT NULL, title text NOT NULL, notes text NOT NULL DEFAULT '',
 patient_id text NOT NULL DEFAULT '', patient_name text NOT NULL DEFAULT '', due_date_key text NOT NULL,
 time text NOT NULL DEFAULT '', category text NOT NULL DEFAULT 'appointment', priority text NOT NULL DEFAULT 'medium',
 done boolean NOT NULL DEFAULT false, recurrence text NOT NULL DEFAULT 'none', assigned_to_staff_id text NOT NULL DEFAULT '',
 assigned_to_name text NOT NULL DEFAULT '', completed_at_key text NOT NULL DEFAULT '', updated_at timestamp NOT NULL DEFAULT now()
);
