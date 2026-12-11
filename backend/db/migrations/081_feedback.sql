CREATE TABLE feedback_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  category text NOT NULL CHECK (category IN ('bug','improvement','complaint','question','other')),
  message text NOT NULL CHECK (length(message) BETWEEN 1 AND 5000),
  email text NOT NULL CHECK (length(email) <= 254),
  diagnostics jsonb,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','in_progress','closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX feedback_requests_user_idx ON feedback_requests(user_id, created_at DESC);
CREATE INDEX feedback_requests_status_idx ON feedback_requests(status, created_at DESC);
CREATE TABLE feedback_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  feedback_id uuid NOT NULL REFERENCES feedback_requests(id) ON DELETE CASCADE,
  content_type text NOT NULL,
  data bytea NOT NULL
);
CREATE TABLE feedback_replies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  feedback_id uuid NOT NULL REFERENCES feedback_requests(id) ON DELETE CASCADE,
  author_id uuid REFERENCES users(id) ON DELETE SET NULL,
  message text NOT NULL,
  email_status text NOT NULL CHECK (email_status IN ('not_required','pending','sent','not_configured','failed')),
  created_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO admin_permissions(id) VALUES ('feedback.read'),('feedback.manage');
INSERT INTO admin_role_permissions(role_id,permission_id)
SELECT role_id,permission_id FROM (VALUES ('super_admin'),('admin'),('support_agent')) r(role_id)
CROSS JOIN (VALUES ('feedback.read'),('feedback.manage')) p(permission_id);
