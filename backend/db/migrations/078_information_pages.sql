-- Drafts and published versions are separate: publishing never rewrites history.
CREATE TABLE information_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  legal boolean NOT NULL DEFAULT false,
  mandatory boolean NOT NULL DEFAULT false,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE information_page_revisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id uuid NOT NULL REFERENCES information_pages(id),
  number integer NOT NULL CHECK (number > 0),
  title text NOT NULL,
  content jsonb NOT NULL,
  seo_title text NOT NULL DEFAULT '',
  seo_description text NOT NULL DEFAULT '',
  author_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  published_by uuid,
  effective_at timestamptz,
  require_acceptance boolean NOT NULL DEFAULT false,
  UNIQUE (page_id, number),
  UNIQUE (page_id, id),
  CHECK (published_at IS NOT NULL OR (effective_at IS NULL AND published_by IS NULL))
);
CREATE TABLE information_page_heads (
  page_id uuid PRIMARY KEY REFERENCES information_pages(id),
  draft_id uuid,
  published_id uuid,
  FOREIGN KEY (page_id, draft_id) REFERENCES information_page_revisions(page_id, id),
  FOREIGN KEY (page_id, published_id) REFERENCES information_page_revisions(page_id, id)
);
CREATE FUNCTION information_revision_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.published_at IS NOT NULL THEN
    RAISE EXCEPTION 'Published information revisions are immutable';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;
CREATE TRIGGER information_revision_immutable_trigger BEFORE UPDATE OR DELETE ON information_page_revisions
  FOR EACH ROW EXECUTE FUNCTION information_revision_immutable();
CREATE TABLE legal_document_acceptances (
  user_id uuid NOT NULL REFERENCES users(id),
  revision_id uuid NOT NULL REFERENCES information_page_revisions(id),
  accepted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, revision_id)
);
CREATE TABLE information_footer (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  slogan text NOT NULL DEFAULT '',
  info_text text NOT NULL DEFAULT '',
  groups jsonb NOT NULL DEFAULT '[]'::jsonb
);
INSERT INTO information_footer(slogan,info_text,groups) VALUES ('Поруч і для тебе','',
  '[{"title":"Про нас","items":[{"kind":"page","slug":"about","label":"Про платформу","visible":true},{"kind":"how","label":"Як це працює","visible":true},{"kind":"page","slug":"contacts","label":"Контакти","visible":true},{"kind":"page","slug":"updates","label":"Новини та оновлення","visible":true}]},{"title":"Правова інформація","items":[{"kind":"page","slug":"terms","label":"Умови користування","visible":true},{"kind":"page","slug":"privacy","label":"Політика конфіденційності","visible":true},{"kind":"page","slug":"listing-rules","label":"Правила розміщення оголошень","visible":true}]},{"title":"Допомога","items":[{"kind":"help","label":"Центр допомоги","visible":true},{"kind":"page","slug":"safety","label":"Повідомити про порушення","visible":true},{"kind":"install","label":"Встановити застосунок","visible":true}]}]'::jsonb);
INSERT INTO admin_permissions(id) VALUES ('content.read'), ('content.manage') ON CONFLICT DO NOTHING;
INSERT INTO admin_role_permissions(role_id, permission_id)
SELECT roles.role_id, permissions.permission_id FROM (VALUES ('super_admin'), ('admin')) roles(role_id)
CROSS JOIN (VALUES ('content.read'), ('content.manage')) permissions(permission_id)
ON CONFLICT DO NOTHING;
