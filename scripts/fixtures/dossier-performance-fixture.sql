-- Isolated synthetic benchmark only; never a production migration.
-- Mirror the three (clinic_id, patient_id) indexes from src/db/schema.ts.
CREATE INDEX IF NOT EXISTS treatments_clinic_patient_idx ON treatments(clinic_id,patient_id);
CREATE INDEX IF NOT EXISTS financials_clinic_patient_idx ON financial_items(clinic_id,patient_id);
CREATE INDEX IF NOT EXISTS implant_cases_clinic_patient_idx ON implant_cases(clinic_id,patient_id);
INSERT INTO patients(id,clinic_id,file_number,full_name)
SELECT 'perf-p-'||n,'minadental_main','perf-'||n,'Synthetic benchmark' FROM generate_series(0,100) n;
INSERT INTO treatments(id,clinic_id,patient_id,patient_name,doctor_name,title,date_key,status,final_price)
SELECT 'perf-t-'||p||'-'||n,'minadental_main','perf-p-'||p,'Synthetic','Synthetic','Benchmark','1405-09-18','completed',100
FROM generate_series(0,100) p CROSS JOIN LATERAL generate_series(1,CASE WHEN p=0 THEN 2000 ELSE 100 END) n;
INSERT INTO financial_items(id,clinic_id,patient_id,patient_name,kind,title,amount,due_date_key)
SELECT 'perf-f-'||p||'-'||n,'minadental_main','perf-p-'||p,'Synthetic','installment','Benchmark',100,'1405-09-18'
FROM generate_series(0,100) p CROSS JOIN LATERAL generate_series(1,CASE WHEN p=0 THEN 2000 ELSE 100 END) n;
INSERT INTO implant_cases(id,clinic_id,patient_id,patient_name,doctor_name,brand,surgery_date_key,healing_date_key,impression_date_key,lab_order_date_key,delivery_date_key)
SELECT 'perf-i-'||p||'-'||n,'minadental_main','perf-p-'||p,'Synthetic','Synthetic','Synthetic','1405-09-18','1405-09-18','1405-09-18','1405-09-18','1405-09-18'
FROM generate_series(0,100) p CROSS JOIN LATERAL generate_series(1,CASE WHEN p=0 THEN 500 ELSE 20 END) n;
ANALYZE treatments;
ANALYZE financial_items;
ANALYZE implant_cases;
