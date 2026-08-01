-- Audit/history contract v1: application code writes immutable history with
-- operation metadata so linked writes remain attributable without copying secrets.
DROP TRIGGER data_records_history_insert;
DROP TRIGGER data_records_history_update;

ALTER TABLE data_record_history ADD COLUMN operation_id TEXT;
ALTER TABLE data_record_history ADD COLUMN correlation_id TEXT;
ALTER TABLE data_record_history ADD COLUMN causation_id TEXT;
ALTER TABLE data_record_history ADD COLUMN source_kind TEXT NOT NULL DEFAULT 'legacy';
CREATE INDEX data_record_history_operation_idx ON data_record_history (farm_context_id, operation_id, history_id);

ALTER TABLE change_journal ADD COLUMN correlation_id TEXT;
ALTER TABLE change_journal ADD COLUMN causation_id TEXT;
ALTER TABLE change_journal ADD COLUMN source_kind TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE change_journal ADD COLUMN client_id TEXT;

ALTER TABLE data_operations ADD COLUMN correlation_id TEXT;
ALTER TABLE data_operations ADD COLUMN causation_id TEXT;
ALTER TABLE data_operations ADD COLUMN source_kind TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE data_operations ADD COLUMN client_id TEXT;
