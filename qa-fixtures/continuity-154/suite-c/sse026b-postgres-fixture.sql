-- psql -X -v ON_ERROR_STOP=1 -d minadental_test_sync_feed -f this-file
-- Run after candidate SQL, as owner in disposable DB only. No production data.
BEGIN;
DO $$ BEGIN IF current_database() <> 'minadental_test_sync_feed' THEN RAISE EXCEPTION 'FIXTURE_ONLY'; END IF; END $$;
CREATE TABLE md_sync_candidate.fixture_entity (id text PRIMARY KEY, clinic_id text NOT NULL, archived boolean NOT NULL DEFAULT false, marker text NOT NULL);
CREATE TRIGGER fixture_capture AFTER INSERT OR UPDATE OR DELETE ON md_sync_candidate.fixture_entity FOR EACH ROW EXECUTE FUNCTION md_sync_candidate.capture_row('patient');
INSERT INTO md_sync_candidate.fixture_entity VALUES ('p1','clinic-a',false,'synthetic');
SAVEPOINT discarded;
UPDATE md_sync_candidate.fixture_entity SET marker='rollback' WHERE id='p1';
ROLLBACK TO SAVEPOINT discarded;
UPDATE md_sync_candidate.fixture_entity SET archived=true WHERE id='p1';
UPDATE md_sync_candidate.fixture_entity SET archived=false WHERE id='p1';
UPDATE md_sync_candidate.fixture_entity SET marker=marker WHERE id='p1';
DELETE FROM md_sync_candidate.fixture_entity WHERE id='p1';
INSERT INTO md_sync_candidate.fixture_entity VALUES ('p2','clinic-b',false,'synthetic');
DO $$ BEGIN
 IF (SELECT last_seq FROM md_sync_candidate.clinic_clock WHERE clinic_id='clinic-a') <> 4 THEN RAISE EXCEPTION 'COUNTER_MISMATCH'; END IF;
 IF (SELECT array_agg(operation ORDER BY seq) FROM md_sync_candidate.change_log WHERE clinic_id='clinic-a') IS DISTINCT FROM ARRAY['invalidate','invalidate','invalidate','delete'] THEN RAISE EXCEPTION 'EVENT_MISMATCH'; END IF;
 IF (SELECT last_seq FROM md_sync_candidate.clinic_clock WHERE clinic_id='clinic-b') <> 1 THEN RAISE EXCEPTION 'SCOPE_MISMATCH'; END IF;
 BEGIN
 UPDATE md_sync_candidate.fixture_entity SET clinic_id='clinic-a' WHERE id='p2';
 RAISE EXCEPTION 'EXPECTED_IDENTITY_REJECTION';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'CHANGE_IDENTITY_IMMUTABLE' THEN RAISE; END IF;
 END;
END $$;
ROLLBACK;
