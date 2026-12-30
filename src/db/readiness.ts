import { getTableColumns, getTableName } from 'drizzle-orm';
import * as tables from './schema.ts';

// Read catalog metadata only. Every table exported by the app schema is required.
export const mappedColumns = Object.values(tables).flatMap(table =>
  Object.values(getTableColumns(table)).map(column => getTableName(table) + '.' + column.name)
);

// Standalone release check also verifies SQL migrations outside Drizzle.
const extra = {
  "financial_installment_settlements": "source_id payment_id clinic_id actor_uid amount settled_date_key created_at operation_id",
  "financial_operation_cancellations": "operation_id clinic_id actor_uid entity_id cancelled_at",
  "financial_operation_receipts": "operation_id clinic_id actor_uid entity_id request_hash committed_at operation_kind",
  "revoked_staff_sessions": "session_id staff_id expires_at revoked_at"
};
export const releaseColumns = mappedColumns.concat(Object.entries(extra).flatMap(
  ([table, columns]) => columns.split(' ').map(name => table + '.' + name)
));

export const readinessQuery = `SELECT NOT EXISTS (
  SELECT FROM unnest($1::text[]) AS expected(key)
  LEFT JOIN pg_catalog.pg_attribute a
    ON a.attrelid = to_regclass('public.' || split_part(expected.key, '.', 1))
   AND a.attname = split_part(expected.key, '.', 2)::name
   AND a.attnum > 0 AND NOT a.attisdropped
  WHERE a.attnum IS NULL OR NOT has_column_privilege(a.attrelid, a.attnum, 'SELECT')
) AS ready`;
