ALTER TABLE feedback_requests ADD COLUMN operation_hash bytea UNIQUE, ADD COLUMN payload_hash bytea;
ALTER TABLE notifications ADD COLUMN feedback_id uuid REFERENCES feedback_requests(id) ON DELETE SET NULL;
