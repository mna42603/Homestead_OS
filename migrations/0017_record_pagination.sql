-- Stable cursor scans should follow farm, owner and state directly, without sorting history.
-- This migration also makes older service builds refuse this database (unknown migration),
-- protecting partitioned Garden documents from an older client that only reads one row.
CREATE INDEX data_records_owner_page_idx ON data_records(farm_context_id, owner, status, id);
CREATE INDEX data_records_type_page_idx ON data_records(farm_context_id, owner, record_type, status, id);
