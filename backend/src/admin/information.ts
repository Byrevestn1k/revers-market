import { Router, type RequestHandler } from 'express';
import { pool } from '../db/client.js';
import { validateInformationContent } from '../information-content.js';
import { validateFooter, type FooterSettings } from '../information-footer.js';
import { getAdminAccess, mutationProtection, requirePermission } from './access.js';
import { uuid } from './grants.js';
import type { PoolClient } from 'pg';

const handle = (fn: RequestHandler): RequestHandler => (req, res, next) => { Promise.resolve(fn(req, res, next)).catch(next); };
const validSlug = (value: unknown): value is string => typeof value === 'string' && value.length <= 80 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value);
const validText = (value: unknown, limit: number): value is string => typeof value === 'string' && value.trim().length > 0 && value.length <= limit;
async function canManage(db: PoolClient, userId: string) {
  const access = await getAdminAccess(userId, db);
  const active = await db.query('SELECT 1 FROM users WHERE id=$1 AND (restricted_until IS NULL OR restricted_until<=now())', [userId]);
  return !!active.rowCount && access.permissions.includes('admin.access') && access.permissions.includes('content.manage');
}

export function informationAdminRouter() {
  const router = Router();
  router.get('/footer', requirePermission('content.read'), handle(async (_req, res) => {
    const result = await pool.query('SELECT slogan,info_text AS "infoText",groups FROM information_footer WHERE id=true');
    res.json({ footer: result.rows[0] });
  }));
  router.put('/footer', requirePermission('content.manage'), mutationProtection, handle(async (req, res) => {
    if (!validateFooter(req.body)) { res.status(400).json({ error: 'INVALID_FOOTER' }); return; }
    const footer = req.body as FooterSettings;
    const slugs = [...new Set(footer.groups.flatMap(group => group.items.filter(item => item.kind === 'page').map(item => item.slug!)))];
    const db = await pool.connect();
    try {
      await db.query('BEGIN'); await db.query("SELECT pg_advisory_xact_lock(hashtext('admin-grants'))");
      if (!await canManage(db, req.authUser!.id)) { await db.query('ROLLBACK'); res.status(403).json({ error: 'PERMISSION_DENIED' }); return; }
      const found = await db.query(`SELECT p.slug FROM information_pages p WHERE p.slug=ANY($1::text[]) AND p.archived_at IS NULL
        AND (p.slug=ANY($2::text[]) OR EXISTS (SELECT 1 FROM information_page_revisions r WHERE r.page_id=p.id AND r.published_at IS NOT NULL AND r.effective_at<=now()))`, [slugs, ['about', 'terms', 'privacy', 'cookies', 'listing-rules', 'prohibited', 'safety', 'contacts', 'updates']]);
      if (found.rowCount !== slugs.length) { await db.query('ROLLBACK'); res.status(400).json({ error: 'PAGE_NOT_FOUND', message: 'Опублікуйте додану сторінку, перш ніж посилатися на неї у футері.' }); return; }
      await db.query('UPDATE information_footer SET slogan=$1,info_text=$2,groups=$3::jsonb WHERE id=true', [footer.slogan, footer.infoText, JSON.stringify(footer.groups)]);
      await db.query("INSERT INTO audit_logs(actor_id,action,entity_type,metadata) VALUES($1,'admin.content.footer','information_footer','{\"result\":\"success\"}')", [req.authUser!.id]);
      await db.query('COMMIT'); res.json({ footer });
    } catch (error) { await db.query('ROLLBACK'); throw error; } finally { db.release(); }
  }));
  router.get('/pages', requirePermission('content.read'), handle(async (_req, res) => {
    const result = await pool.query(`SELECT p.id,p.slug,p.legal,p.mandatory,h.draft_id AS "draftId",h.published_id AS "publishedId",
      coalesce(d.title,v.title,p.slug) AS title FROM information_pages p LEFT JOIN information_page_heads h ON h.page_id=p.id
      LEFT JOIN information_page_revisions d ON d.id=h.draft_id LEFT JOIN information_page_revisions v ON v.id=h.published_id WHERE p.archived_at IS NULL ORDER BY p.slug`);
    res.json({ data: result.rows });
  }));
  router.get('/pages/:id', requirePermission('content.read'), handle(async (req, res) => {
    if (!uuid(req.params.id)) { res.status(400).json({ error: 'INVALID_ID' }); return; }
    const page = await pool.query('SELECT p.*,h.draft_id,h.published_id FROM information_pages p LEFT JOIN information_page_heads h ON h.page_id=p.id WHERE p.id=$1', [req.params.id]);
    if (!page.rowCount) { res.status(404).json({ error: 'PAGE_NOT_FOUND' }); return; }
    const revisions = await pool.query("SELECT id,number,title,content,seo_title,seo_description,author_id,created_at,published_at,published_by,effective_at,require_acceptance,to_char(draft_effective_date,'YYYY-MM-DD') AS draft_effective_date FROM information_page_revisions WHERE page_id=$1 ORDER BY number DESC", [req.params.id]);
    res.json({ page: page.rows[0], revisions: revisions.rows });
  }));
  router.post('/pages', requirePermission('content.manage'), mutationProtection, handle(async (req, res) => {
    const { slug } = req.body ?? {};
    if (!validSlug(slug)) { res.status(400).json({ error: 'INVALID_SLUG' }); return; }
    const db = await pool.connect();
    try {
      await db.query('BEGIN'); await db.query("SELECT pg_advisory_xact_lock(hashtext('admin-grants'))");
      if (!await canManage(db, req.authUser!.id)) { await db.query('ROLLBACK'); res.status(403).json({ error: 'PERMISSION_DENIED' }); return; }
      const inserted = await db.query('INSERT INTO information_pages(slug) VALUES($1) ON CONFLICT DO NOTHING RETURNING id', [slug]);
      if (!inserted.rowCount) { await db.query('ROLLBACK'); res.status(409).json({ error: 'SLUG_EXISTS' }); return; }
      const id = inserted.rows[0].id;
      await db.query('INSERT INTO information_page_heads(page_id) VALUES($1)', [id]);
      await db.query("INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,metadata) VALUES($1,'admin.content.create','information_page',$2,'{\"result\":\"success\"}')", [req.authUser!.id, id]);
      await db.query('COMMIT'); res.status(201).json({ id });
    } catch (error) { await db.query('ROLLBACK'); throw error; } finally { db.release(); }
  }));
  router.delete('/pages/:id', requirePermission('content.manage'), mutationProtection, handle(async (req, res) => {
    if (!uuid(req.params.id)) { res.status(400).json({ error: 'INVALID_ID' }); return; }
    const db = await pool.connect();
    try {
      await db.query('BEGIN'); await db.query("SELECT pg_advisory_xact_lock(hashtext('admin-grants'))");
      if (!await canManage(db, req.authUser!.id)) { await db.query('ROLLBACK'); res.status(403).json({ error: 'PERMISSION_DENIED' }); return; }
      const page = await db.query('SELECT slug,mandatory FROM information_pages WHERE id=$1 AND archived_at IS NULL FOR UPDATE', [req.params.id]);
      if (!page.rowCount) { await db.query('ROLLBACK'); res.status(404).json({ error: 'PAGE_NOT_FOUND' }); return; }
      if (page.rows[0].mandatory) { await db.query('ROLLBACK'); res.status(403).json({ error: 'MANDATORY_PAGE' }); return; }
      const footer = await db.query('SELECT groups FROM information_footer WHERE id=true');
      if ((footer.rows[0]?.groups ?? []).some((group: { items: { kind: string; slug?: string }[] }) => group.items.some(item => item.kind === 'page' && item.slug === page.rows[0].slug))) { await db.query('ROLLBACK'); res.status(409).json({ error: 'PAGE_LINKED_IN_FOOTER', message: 'Спочатку приберіть посилання з футера.' }); return; }
      await db.query('UPDATE information_pages SET archived_at=now() WHERE id=$1', [req.params.id]);
      await db.query("INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,metadata) VALUES($1,'admin.content.archive','information_page',$2,'{\"result\":\"success\"}')", [req.authUser!.id, req.params.id]);
      await db.query('COMMIT'); res.json({ archived: true });
    } catch (error) { await db.query('ROLLBACK'); throw error; } finally { db.release(); }
  }));
  router.post('/pages/:id/drafts', requirePermission('content.manage'), mutationProtection, handle(async (req, res) => {
    const { title, content, seoTitle = '', seoDescription = '', effectiveDate = '', requireAcceptance = false } = req.body ?? {};
    const validDate = typeof effectiveDate === 'string' && (effectiveDate === '' || (/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate) && !effectiveDate.startsWith('0000-') && !Number.isNaN(Date.parse(`${effectiveDate}T00:00:00Z`)) && new Date(`${effectiveDate}T00:00:00Z`).toISOString().slice(0,10) === effectiveDate));
    if (!uuid(req.params.id) || !validText(title, 200) || !validateInformationContent(content) || typeof seoTitle !== 'string' || seoTitle.length > 200 || typeof seoDescription !== 'string' || seoDescription.length > 500 || !validDate || typeof requireAcceptance !== 'boolean') { res.status(400).json({ error: 'INVALID_CONTENT' }); return; }
    const db = await pool.connect();
    try {
      await db.query('BEGIN'); await db.query("SELECT pg_advisory_xact_lock(hashtext('admin-grants'))");
      if (!await canManage(db, req.authUser!.id)) { await db.query('ROLLBACK'); res.status(403).json({ error: 'PERMISSION_DENIED' }); return; }
      const page = await db.query('SELECT id,legal FROM information_pages WHERE id=$1 AND archived_at IS NULL FOR UPDATE', [req.params.id]);
      if (!page.rowCount) { await db.query('ROLLBACK'); res.status(404).json({ error: 'PAGE_NOT_FOUND' }); return; }
      if (requireAcceptance && !page.rows[0].legal) { await db.query('ROLLBACK'); res.status(400).json({ error: 'INVALID_CONTENT' }); return; }
      const draft = await db.query(`INSERT INTO information_page_revisions(page_id,number,title,content,seo_title,seo_description,author_id,draft_effective_date,require_acceptance)
        SELECT $1,coalesce(max(number),0)+1,$2,$3::jsonb,$4,$5,$6,$7::date,$8 FROM information_page_revisions WHERE page_id=$1 RETURNING id,number`, [req.params.id, title.trim(), JSON.stringify(content), seoTitle, seoDescription, req.authUser!.id, effectiveDate || null, requireAcceptance]);
      await db.query('UPDATE information_page_heads SET draft_id=$2 WHERE page_id=$1', [req.params.id, draft.rows[0].id]);
      await db.query("INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,metadata) VALUES($1,'admin.content.draft','information_page',$2,$3::jsonb)", [req.authUser!.id, req.params.id, JSON.stringify({ result: 'success', revision: draft.rows[0].number })]);
      await db.query('COMMIT'); res.status(201).json(draft.rows[0]);
    } catch (error) { await db.query('ROLLBACK'); throw error; } finally { db.release(); }
  }));
  router.post('/pages/:id/publish', requirePermission('content.manage'), mutationProtection, handle(async (req, res) => {
    const { draftId, effectiveAt, requireAcceptance = false } = req.body ?? {};
    const effective = typeof effectiveAt === 'string' ? new Date(effectiveAt) : new Date();
    if (!uuid(req.params.id) || !uuid(draftId) || (effectiveAt !== undefined && typeof effectiveAt !== 'string') || !Number.isFinite(effective.getTime()) || typeof requireAcceptance !== 'boolean') { res.status(400).json({ error: 'INVALID_PUBLICATION' }); return; }
    const db = await pool.connect();
    try {
      await db.query('BEGIN'); await db.query("SELECT pg_advisory_xact_lock(hashtext('admin-grants'))");
      if (!await canManage(db, req.authUser!.id)) { await db.query('ROLLBACK'); res.status(403).json({ error: 'PERMISSION_DENIED' }); return; }
      const page = await db.query('SELECT p.legal,h.draft_id FROM information_pages p JOIN information_page_heads h ON h.page_id=p.id WHERE p.id=$1 AND p.archived_at IS NULL FOR UPDATE OF p,h', [req.params.id]);
      if (!page.rowCount) { await db.query('ROLLBACK'); res.status(404).json({ error: 'PAGE_NOT_FOUND' }); return; }
      if (page.rows[0].draft_id !== draftId || (requireAcceptance && !page.rows[0].legal)) { await db.query('ROLLBACK'); res.status(409).json({ error: 'DRAFT_CONFLICT' }); return; }
      const result = await db.query('UPDATE information_page_revisions SET published_at=now(),effective_at=$3,require_acceptance=$4,published_by=$5 WHERE id=$1 AND page_id=$2 AND published_at IS NULL RETURNING number,published_at', [draftId, req.params.id, effective, requireAcceptance, req.authUser!.id]);
      if (!result.rowCount) { await db.query('ROLLBACK'); res.status(409).json({ error: 'DRAFT_CONFLICT' }); return; }
      await db.query('UPDATE information_page_heads SET published_id=$2,draft_id=NULL WHERE page_id=$1', [req.params.id, draftId]);
      await db.query("INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,metadata) VALUES($1,'admin.content.publish','information_page',$2,$3::jsonb)", [req.authUser!.id, req.params.id, JSON.stringify({ result: 'success', revision: result.rows[0].number, effectiveAt: effective.toISOString(), requireAcceptance })]);
      await db.query('COMMIT'); res.json({ id: draftId, ...result.rows[0] });
    } catch (error) { await db.query('ROLLBACK'); throw error; } finally { db.release(); }
  }));
  return router;
}
