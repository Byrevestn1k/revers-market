-- These pages were already publicly available; legal documents remain drafts.
UPDATE information_page_revisions r SET published_at=now(), effective_at=now()
FROM information_pages p WHERE r.page_id=p.id AND p.slug IN ('about','contacts','updates') AND r.number=1;
UPDATE information_page_heads h SET published_id=h.draft_id, draft_id=NULL
FROM information_pages p WHERE h.page_id=p.id AND p.slug IN ('about','contacts','updates');
