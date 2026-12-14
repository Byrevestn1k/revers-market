-- Publication dates remain in effective_at; this field stores only an editor's draft choice.
ALTER TABLE information_page_revisions ADD COLUMN draft_effective_date date;
