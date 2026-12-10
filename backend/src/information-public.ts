import { Router } from 'express';
import { pool } from './db/client.js';
import { requireAuth } from './auth.js';

export function informationPublicRouter() {
  const router = Router();
  router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  router.get('/footer', async (_req, res, next) => {
    try { const result = await pool.query('SELECT slogan,info_text AS "infoText",groups FROM information_footer WHERE id=true'); if (!result.rowCount) { res.status(404).json({ error: 'FOOTER_NOT_FOUND' }); return; } res.json({ footer: result.rows[0] }); } catch (error) { next(error); }
  });
  router.get('/pages/:slug', async (req, res, next) => {
    try {
      if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(req.params.slug)) { res.status(404).json({ error: 'PAGE_NOT_FOUND' }); return; }
      const result = await pool.query(`SELECT p.slug,p.legal,r.id,r.number,r.title,r.content,r.seo_title AS "seoTitle",r.seo_description AS "seoDescription",r.published_at AS "publishedAt",r.effective_at AS "effectiveAt",r.require_acceptance AS "requireAcceptance"
        FROM information_pages p JOIN LATERAL (SELECT * FROM information_page_revisions WHERE page_id=p.id AND published_at IS NOT NULL AND effective_at <= now() ORDER BY effective_at DESC,number DESC LIMIT 1) r ON true WHERE p.slug=$1 AND p.archived_at IS NULL`, [req.params.slug]);
      if (!result.rowCount) {
        const archived = await pool.query('SELECT 1 FROM information_pages WHERE slug=$1 AND archived_at IS NOT NULL', [req.params.slug]);
        res.status(archived.rowCount ? 410 : 404).json({ error: 'PAGE_NOT_FOUND' }); return;
      }
      res.json({ page: result.rows[0] });
    } catch (error) { next(error); }
  });
  router.get('/acceptances', requireAuth, async (req, res, next) => {
    try {
      const result = await pool.query(`SELECT p.slug,r.id,r.number,r.title,EXISTS(SELECT 1 FROM legal_document_acceptances a WHERE a.user_id=$1 AND a.revision_id=r.id) AS accepted
        FROM information_pages p JOIN LATERAL (SELECT * FROM information_page_revisions WHERE page_id=p.id AND published_at IS NOT NULL AND effective_at<=now() ORDER BY effective_at DESC,number DESC LIMIT 1) r ON true
        WHERE p.legal AND p.archived_at IS NULL AND r.require_acceptance`, [req.authUser!.id]);
      res.json({ documents: result.rows });
    } catch (error) { next(error); }
  });
  router.post('/acceptances/:id', requireAuth, async (req, res, next) => {
    try {
      const expected = new URL(process.env.FRONTEND_URL ?? 'http://localhost:5173').origin;
      if (req.get('Origin') !== expected || req.get('X-Requested-With') !== 'XMLHttpRequest') { res.status(403).json({ error: 'CSRF_REJECTED' }); return; }
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(req.params.id))) { res.status(400).json({ error: 'INVALID_REVISION' }); return; }
      const result = await pool.query(`INSERT INTO legal_document_acceptances(user_id,revision_id)
        SELECT $1,r.id FROM information_pages p JOIN LATERAL (SELECT * FROM information_page_revisions WHERE page_id=p.id AND published_at IS NOT NULL AND effective_at<=now() ORDER BY effective_at DESC,number DESC LIMIT 1) r ON true
        WHERE p.legal AND p.archived_at IS NULL AND r.require_acceptance AND r.id=$2 ON CONFLICT DO NOTHING RETURNING revision_id`, [req.authUser!.id, req.params.id]);
      if (!result.rowCount) { res.status(409).json({ error: 'REVISION_NOT_CURRENT_OR_ALREADY_ACCEPTED' }); return; }
      res.status(201).json({ accepted: true });
    } catch (error) { next(error); }
  });
  return router;
}
