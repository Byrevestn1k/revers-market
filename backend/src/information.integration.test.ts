import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash, randomBytes } from 'node:crypto';
import request from 'supertest';

const enabled = !!process.env.ADMIN_TEST_DATABASE_URL && process.env.ADMIN_TEST_DATABASE_URL === process.env.DATABASE_URL;
if (enabled) {
  const { createApp } = await import('./app.js');
  const { pool } = await import('./db/client.js');
  const app = createApp(), origin = process.env.FRONTEND_URL ?? 'http://localhost:5173';
  let adminCookie = '', userCookie = '', pageId = '', draftId = '', legalId = '', legalDraft = '';
  const adminPost = (path: string, body: object) => request(app).post(path).set('Cookie', adminCookie).set('Origin', origin).set('X-Admin-Action', '1').send(body);
  describe('information pages and footer with isolated PostgreSQL', () => {
    beforeAll(async () => {
      for (const role of ['super_admin', 'ordinary']) {
        const suffix = randomBytes(6).toString('hex');
        const result = await pool.query("INSERT INTO users(username,username_normalized,country_code,phone,password_hash) VALUES($1,$1,'UA',$2,'test') RETURNING id", [`cms_${suffix}`, `+380${Date.now().toString().slice(-7)}${role === 'ordinary' ? 1 : 0}`]);
        const id = result.rows[0].id, token = randomBytes(32).toString('hex');
        await pool.query("INSERT INTO user_sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '1 day')", [id, createHash('sha256').update(token).digest('hex')]);
        if (role === 'super_admin') { await pool.query("INSERT INTO admin_user_roles(user_id,role_id) VALUES($1,'super_admin')", [id]); adminCookie = `navpaky_session=${token}`; }
        else userCookie = `navpaky_session=${token}`;
      }
    });
    afterAll(async () => { await pool.end(); });
    it('protects administration and unpublished drafts', async () => {
      expect((await request(app).get('/api/admin/information/pages')).status).toBe(401);
      expect((await request(app).get('/api/admin/information/pages').set('Cookie', userCookie)).status).toBe(403);
      expect((await request(app).get('/api/information/pages/terms')).status).toBe(404);
      expect((await request(app).post('/api/admin/information/pages').set('Cookie', userCookie).set('Origin', origin).set('X-Admin-Action', '1').send({ slug: 'forbidden' })).status).toBe(403);
      for (const path of ['/auth/login','/auth/register','/discover','/dashboard','/my/feedback','/feedback']) {
        const shell = await request(app).get(path); expect(shell.status).toBe(200); expect(shell.headers['cache-control']).toBe('no-store');
      }
    }, 30000);
    it('creates, saves and publishes an edition without exposing its draft', async () => {
      const created = await adminPost('/api/admin/information/pages', { slug: 'qa-information' });
      expect(created.status).toBe(201); pageId = created.body.id;
      expect((await adminPost(`/api/admin/information/pages/${pageId}/drafts`, { title: 'Тест', content: [{ type: 'html', html: '<script>alert(1)</script>' }] })).status).toBe(400);
      const saved = await adminPost(`/api/admin/information/pages/${pageId}/drafts`, { title: 'Тест', seoTitle: '<script>$&</script>', content: [{ type: 'paragraph', text: [{ text: '<script>alert(1)</script>' }] }] });
      expect(saved.status).toBe(201); draftId = saved.body.id;
      expect((await request(app).get('/api/information/pages/qa-information')).status).toBe(404);
      expect((await adminPost(`/api/admin/information/pages/${pageId}/publish`, { draftId })).status).toBe(200);
      const published = await request(app).get('/api/information/pages/qa-information');
      expect(published.status).toBe(200); expect(published.body.page.id).toBe(draftId);
      const shell = await request(app).get('/legal/qa-information');
      expect(shell.headers['x-robots-tag']).toBeUndefined(); expect(shell.text).toContain('&lt;script&gt;$&amp;&lt;/script&gt;');
      await expect(pool.query("UPDATE information_page_revisions SET title='changed' WHERE id=$1", [draftId])).rejects.toThrow();
      await expect(pool.query('DELETE FROM information_page_revisions WHERE id=$1', [draftId])).rejects.toThrow();
      const next = await adminPost(`/api/admin/information/pages/${pageId}/drafts`, { title: 'Нова редакція', content: [] });
      expect(next.status).toBe(201); expect((await request(app).get('/api/information/pages/qa-information')).body.page.id).toBe(draftId);
      const history = await request(app).get(`/api/admin/information/pages/${pageId}`).set('Cookie', adminCookie);
      expect(history.body.revisions.map((revision: { number: number }) => revision.number)).toEqual([2, 1]);
      const first = history.body.revisions.find((revision: { id: string }) => revision.id === draftId);
      expect(first.author_id).toBeTruthy(); expect(first.published_by).toBeTruthy();
      const restored = await adminPost(`/api/admin/information/pages/${pageId}/drafts`, { title: first.title, content: first.content, seoTitle: first.seo_title, seoDescription: first.seo_description });
      expect(restored.status).toBe(201); expect(restored.body.number).toBe(3);
      expect((await adminPost(`/api/admin/information/pages/${pageId}/publish`, { draftId: restored.body.id })).status).toBe(200);
      expect((await request(app).get('/api/information/pages/qa-information')).body.page.number).toBe(3);
      expect((await pool.query("SELECT count(*) FROM audit_logs WHERE entity_id=$1 AND action LIKE 'admin.content.%'", [pageId])).rows[0].count).toBe('6');
      expect((await request(app).delete(`/api/admin/information/pages/${pageId}`).set('Cookie', adminCookie).set('Origin', origin).set('X-Admin-Action', '1').send({})).status).toBe(200);
      expect((await request(app).get('/api/information/pages/qa-information')).status).toBe(410);
      expect((await pool.query('SELECT count(*) FROM information_page_revisions WHERE page_id=$1', [pageId])).rows[0].count).toBe('3');
    }, 30000);
    it('protects mandatory footer links on the server', async () => {
      const current = await request(app).get('/api/admin/information/footer').set('Cookie', adminCookie);
      expect(current.status).toBe(200);
      const footer = current.body.footer; footer.groups[1].items[0].visible = false;
      const result = await request(app).put('/api/admin/information/footer').set('Cookie', adminCookie).set('Origin', origin).set('X-Admin-Action', '1').send(footer);
      expect(result.status).toBe(400);
      expect((await request(app).get('/api/information/footer')).body.footer.groups[1].items[0].visible).toBe(true);
      footer.groups[1].items[0].visible = true; footer.slogan = 'Перевірений слоган';
      expect((await request(app).put('/api/admin/information/footer').set('Cookie', adminCookie).set('Origin', origin).set('X-Admin-Action', '1').send(footer)).status).toBe(200);
      expect((await request(app).get('/api/information/footer')).body.footer.slogan).toBe('Перевірений слоган');
      const source = footer.groups.find((group: {items:{kind:string}[]}) => group.items.some(item => item.kind === 'feedback'));
      const [feedback] = source.items.splice(source.items.findIndex((item: {kind:string}) => item.kind === 'feedback'),1);
      feedback.label = 'Зв’язатися'; footer.groups[0].items.unshift(feedback);
      expect((await request(app).put('/api/admin/information/footer').set('Cookie',adminCookie).set('Origin',origin).set('X-Admin-Action','1').send(footer)).status).toBe(200);
      const publicFooter = (await request(app).get('/api/information/footer')).body.footer;
      expect(publicFooter.groups[0].items[0]).toMatchObject({kind:'feedback',label:'Зв’язатися',visible:true});
      feedback.visible = false;
      expect((await request(app).put('/api/admin/information/footer').set('Cookie',adminCookie).set('Origin',origin).set('X-Admin-Action','1').send(footer)).status).toBe(400);
    }, 30000);
    it('records only explicit acceptance of a current published legal edition', async () => {
      const pages = await request(app).get('/api/admin/information/pages').set('Cookie', adminCookie);
      const terms = pages.body.data.find((page: { slug: string }) => page.slug === 'terms');
      expect((await request(app).delete(`/api/admin/information/pages/${terms.id}`).set('Cookie', adminCookie).set('Origin', origin).set('X-Admin-Action', '1').send({})).status).toBe(403);
      // Never publish an owner's legal draft during QA: use a disposable synthetic page.
      const created = await adminPost('/api/admin/information/pages', { slug: 'qa-only-legal-document' });
      expect(created.status).toBe(201); legalId = created.body.id;
      await pool.query('UPDATE information_pages SET legal=true WHERE id=$1', [legalId]);
      expect((await adminPost(`/api/admin/information/pages/${legalId}/drafts`, { title: 'Навчальний документ', content: [], effectiveDate:'2030-02-30' })).status).toBe(400);
      const draft = await adminPost(`/api/admin/information/pages/${legalId}/drafts`, { title: 'Навчальний документ', content: [], effectiveDate:'2030-04-20', requireAcceptance:true });
      expect(draft.status).toBe(201); legalDraft = draft.body.id;
      const draftDetails = await request(app).get(`/api/admin/information/pages/${legalId}`).set('Cookie', adminCookie);
      expect(draftDetails.body.revisions[0]).toMatchObject({ id:legalDraft, draft_effective_date:'2030-04-20', require_acceptance:true, effective_at:null, published_at:null });
      expect((await request(app).get(`/api/admin/information/pages/${legalId}`).set('Cookie', userCookie)).status).toBe(403);
      expect((await request(app).get('/api/information/pages/qa-only-legal-document')).status).toBe(404);
      expect((await adminPost(`/api/admin/information/pages/${legalId}/publish`, { draftId: legalDraft, requireAcceptance: true })).status).toBe(200);
      const before = await request(app).get('/api/information/acceptances').set('Cookie', userCookie);
      expect(before.body.documents.find((item: { id: string }) => item.id === legalDraft).accepted).toBe(false);
      expect((await request(app).get('/api/auth/me').set('Cookie', userCookie)).status).toBe(200);
      expect((await request(app).get('/api/products').set('Cookie', userCookie)).status).toBe(200);
      expect((await request(app).get('/api/buy-requests').set('Cookie', userCookie)).status).toBe(200);
      expect((await request(app).patch('/api/notifications/read').set('Cookie', userCookie).send({})).status).toBe(200);
      const accepted = await request(app).post(`/api/information/acceptances/${legalDraft}`).set('Cookie', userCookie).set('Origin', origin).set('X-Requested-With', 'XMLHttpRequest');
      expect(accepted.status).toBe(201);
      expect((await request(app).get('/api/information/acceptances').set('Cookie', userCookie)).body.documents.find((item: { id: string }) => item.id === legalDraft).accepted).toBe(true);
      expect((await request(app).post(`/api/information/acceptances/${legalDraft}`).set('Cookie', adminCookie).set('Origin', origin).set('X-Requested-With', 'XMLHttpRequest')).status).toBe(201);
      const history = await request(app).get(`/api/admin/information/pages/${legalId}`).set('Cookie', adminCookie);
      const old = history.body.revisions.find((item: { id: string }) => item.id === legalDraft);
      const next = await adminPost(`/api/admin/information/pages/${legalId}/drafts`, { title: old.title, content: old.content, seoTitle: old.seo_title, seoDescription: old.seo_description });
      expect(next.status).toBe(201);
      expect((await adminPost(`/api/admin/information/pages/${legalId}/publish`, { draftId: next.body.id, requireAcceptance: true })).status).toBe(200);
      const current = (await request(app).get('/api/information/acceptances').set('Cookie', userCookie)).body.documents.find((item: { id: string }) => item.id === next.body.id);
      expect(current.accepted).toBe(false);
      expect((await request(app).patch('/api/notifications/read').set('Cookie', userCookie).send({})).status).toBe(200);
      expect((await request(app).post(`/api/information/acceptances/${legalDraft}`).set('Cookie', userCookie).set('Origin', origin).set('X-Requested-With', 'XMLHttpRequest')).status).toBe(409);
      expect((await request(app).post(`/api/information/acceptances/${next.body.id}`).set('Cookie', userCookie).set('Origin', origin).set('X-Requested-With', 'XMLHttpRequest')).status).toBe(201);
      expect((await request(app).get('/api/information/acceptances').set('Cookie', userCookie)).body.documents.find((item: { id: string }) => item.id === next.body.id).accepted).toBe(true);
    }, 30000);
  });
} else describe.skip('information pages require an isolated database', () => { it('requires explicit opt-in', () => {}); });
