ALTER TABLE feedback_replies ADD COLUMN operation_hash bytea UNIQUE, ADD COLUMN payload_hash bytea;
