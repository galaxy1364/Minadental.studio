-- Supplemental synthetic dossier fixture. Not a production migration or full schema parity.
ALTER TABLE patients ADD COLUMN secondary_phone text NOT NULL DEFAULT '';
ALTER TABLE patients ADD COLUMN national_id text NOT NULL DEFAULT '';
ALTER TABLE patients ADD COLUMN birth_year text NOT NULL DEFAULT '';
ALTER TABLE patients ADD COLUMN medical_alerts text NOT NULL DEFAULT '';
ALTER TABLE patients ADD COLUMN notes text NOT NULL DEFAULT '';
ALTER TABLE patients ADD COLUMN created_by_uid text NOT NULL DEFAULT '';
ALTER TABLE patients ADD COLUMN is_locked boolean NOT NULL DEFAULT false;
ALTER TABLE patients ADD COLUMN created_at timestamp NOT NULL DEFAULT now();
ALTER TABLE patients ADD COLUMN updated_at timestamp NOT NULL DEFAULT now();
ALTER TABLE treatments ADD COLUMN patient_name text NOT NULL DEFAULT '';
ALTER TABLE treatments ADD COLUMN doctor_id text NOT NULL DEFAULT '';
ALTER TABLE treatments ADD COLUMN doctor_name text NOT NULL DEFAULT '';
ALTER TABLE treatments ADD COLUMN tooth_palmer text NOT NULL DEFAULT '';
ALTER TABLE treatments ADD COLUMN service_id text NOT NULL DEFAULT '';
ALTER TABLE treatments ADD COLUMN title text NOT NULL DEFAULT '';
ALTER TABLE treatments ADD COLUMN base_price integer NOT NULL DEFAULT 0;
ALTER TABLE treatments ADD COLUMN discount integer NOT NULL DEFAULT 0;
ALTER TABLE treatments ADD COLUMN final_price integer NOT NULL DEFAULT 0;
ALTER TABLE treatments ADD COLUMN paid_amount integer NOT NULL DEFAULT 0;
ALTER TABLE treatments ADD COLUMN lab_cost integer NOT NULL DEFAULT 0;
ALTER TABLE treatments ADD COLUMN date_key text NOT NULL DEFAULT '';
ALTER TABLE treatments ADD COLUMN status text NOT NULL DEFAULT '';
ALTER TABLE treatments ADD COLUMN price_locked boolean NOT NULL DEFAULT false;
ALTER TABLE treatments ADD COLUMN notes text NOT NULL DEFAULT '';
ALTER TABLE treatments ADD COLUMN updated_at timestamp NOT NULL DEFAULT now();
ALTER TABLE implant_cases ADD COLUMN patient_name text NOT NULL DEFAULT '';
ALTER TABLE implant_cases ADD COLUMN tooth_palmer text NOT NULL DEFAULT '';
ALTER TABLE implant_cases ADD COLUMN doctor_name text NOT NULL DEFAULT '';
ALTER TABLE implant_cases ADD COLUMN brand text NOT NULL DEFAULT '';
ALTER TABLE implant_cases ADD COLUMN surgery_date_key text NOT NULL DEFAULT '';
ALTER TABLE implant_cases ADD COLUMN healing_date_key text NOT NULL DEFAULT '';
ALTER TABLE implant_cases ADD COLUMN impression_date_key text NOT NULL DEFAULT '';
ALTER TABLE implant_cases ADD COLUMN lab_order_date_key text NOT NULL DEFAULT '';
ALTER TABLE implant_cases ADD COLUMN delivery_date_key text NOT NULL DEFAULT '';
ALTER TABLE implant_cases ADD COLUMN stage text NOT NULL DEFAULT '';
ALTER TABLE implant_cases ADD COLUMN reminder_days_before integer NOT NULL DEFAULT 0;
ALTER TABLE implant_cases ADD COLUMN notes text NOT NULL DEFAULT '';
ALTER TABLE implant_cases ADD COLUMN updated_at timestamp NOT NULL DEFAULT now();
ALTER TABLE lab_orders ADD COLUMN patient_name text NOT NULL DEFAULT '';
ALTER TABLE lab_orders ADD COLUMN tooth_palmer text NOT NULL DEFAULT '';
ALTER TABLE lab_orders ADD COLUMN doctor_name text NOT NULL DEFAULT '';
ALTER TABLE lab_orders ADD COLUMN lab_name text NOT NULL DEFAULT '';
ALTER TABLE lab_orders ADD COLUMN lab_type text NOT NULL DEFAULT '';
ALTER TABLE lab_orders ADD COLUMN work_type text NOT NULL DEFAULT '';
ALTER TABLE lab_orders ADD COLUMN shade text NOT NULL DEFAULT '';
ALTER TABLE lab_orders ADD COLUMN send_date_key text NOT NULL DEFAULT '';
ALTER TABLE lab_orders ADD COLUMN due_date_key text NOT NULL DEFAULT '';
ALTER TABLE lab_orders ADD COLUMN received_date_key text NOT NULL DEFAULT '';
ALTER TABLE lab_orders ADD COLUMN cost integer NOT NULL DEFAULT 0;
ALTER TABLE lab_orders ADD COLUMN stage text NOT NULL DEFAULT '';
ALTER TABLE lab_orders ADD COLUMN reminder_days_before integer NOT NULL DEFAULT 0;
ALTER TABLE lab_orders ADD COLUMN notes text NOT NULL DEFAULT '';
ALTER TABLE lab_orders ADD COLUMN updated_at timestamp NOT NULL DEFAULT now();
CREATE TABLE appointments (
 id text PRIMARY KEY,
 clinic_id text NOT NULL DEFAULT '',
 patient_id text NOT NULL DEFAULT '',
 patient_name text NOT NULL DEFAULT '',
 patient_phone text NOT NULL DEFAULT '',
 doctor_name text NOT NULL DEFAULT '',
 unit_name text NOT NULL DEFAULT '',
 date_key text NOT NULL DEFAULT '',
 time text NOT NULL DEFAULT '',
 duration_min integer NOT NULL DEFAULT 0,
 start_at timestamptz,
 end_at timestamptz,
 reason text NOT NULL DEFAULT '',
 tooth_palmer text NOT NULL DEFAULT '',
 session_step text NOT NULL DEFAULT '',
 estimated_cost integer NOT NULL DEFAULT 0,
 status text NOT NULL DEFAULT '',
 reminder_days_before integer NOT NULL DEFAULT 0,
 notes text NOT NULL DEFAULT '',
 updated_at timestamp NOT NULL DEFAULT now()
);
CREATE TABLE clinic_messages (
 id text PRIMARY KEY,
 clinic_id text NOT NULL DEFAULT '',
 target_name text NOT NULL DEFAULT '',
 target_phone text NOT NULL DEFAULT '',
 category text NOT NULL DEFAULT '',
 title text NOT NULL DEFAULT '',
 body text NOT NULL DEFAULT '',
 sent_date_key text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT '',
 updated_at timestamp NOT NULL DEFAULT now()
);
CREATE TABLE patient_attachments (id text PRIMARY KEY, clinic_id text NOT NULL, patient_id text NOT NULL);
CREATE TABLE patient_consents (id text PRIMARY KEY, clinic_id text NOT NULL, patient_id text NOT NULL);
