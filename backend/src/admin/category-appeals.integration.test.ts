import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createHash, randomBytes } from 'node:crypto';
const enabled = Boolean(process.env.ADMIN_TEST_DATABASE_URL && process.env.ADMIN_TEST_DATABASE_URL === process.env.DATABASE_URL && new URL(process.env.DATABASE_URL!).pathname === '/admin_part2_test');
if (enabled) {
  const { createApp } = await import('../app.js');
  const { pool } = await import('../db/client.js');
  const app = createApp(), users: Record<string,string> = {}, cookies: Record<string,string> = {};
  const origin = process.env.FRONTEND_URL ?? 'http://localhost:5173';
  let appeal: string, decision: string, failedAppeal: string, failedDecision: string;
  describe('category appeal administration — isolated DB', () => {
    beforeAll(async () => {
      for (const role of ['legacy', 'moderator']) {
        const suffix = randomBytes(6).toString('hex');
        const id = (await pool.query("INSERT INTO users(username,username_normalized,country_code,phone,password_hash) VALUES($1,$1,'UA',$2,'test') RETURNING id", [`appeal_${suffix}`, `+380${Date.now().toString().slice(-8)}${Object.keys(users).length}`])).rows[0].id;
        users[role] = id;
        const token = randomBytes(32).toString('hex');
        await pool.query("INSERT INTO user_sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '1 day')", [id, createHash('sha256').update(token).digest('hex')]);
        cookies[role] = `navpaky_session=${token}`;
        if (role === 'moderator') await pool.query("INSERT INTO admin_user_roles(user_id,role_id) VALUES($1,'moderator')", [id]);
      }
      process.env.MODERATOR_USER_IDS = users.legacy;
      const category = (await pool.query("SELECT id FROM categories WHERE code='grains'")).rows[0].id;
      const create = async () => {
        const d = (await pool.query("INSERT INTO category_block_decisions(user_id,target_type,category_id,title,reason,rules_version,status) VALUES($1,'product',$2,$3,'test','test','appealed') RETURNING id", [users.legacy, category, `Test ${randomBytes(4).toString('hex')}`])).rows[0].id;
        const a = (await pool.query("INSERT INTO category_appeals(user_id,target_type,category_id,title,decision_id) VALUES($1,'product',$2,$3,$4) RETURNING id", [users.legacy, category, `Appeal ${randomBytes(4).toString('hex')}`, d])).rows[0].id;
        return [a,d];
      };
      [appeal, decision] = await create(); [failedAppeal, failedDecision] = await create();
    });
    afterAll(async () => {
      delete process.env.MODERATOR_USER_IDS;
      await pool.query('DROP TRIGGER IF EXISTS qa_reject_appeal_audit ON audit_logs');
      await pool.query('DROP FUNCTION IF EXISTS qa_reject_appeal_audit()');
      await pool.query('DELETE FROM audit_logs WHERE actor_id=ANY($1::uuid[])', [Object.values(users)]);
      await pool.query('DELETE FROM category_appeals WHERE user_id=ANY($1::uuid[])', [Object.values(users)]);
      await pool.query('DELETE FROM category_block_decisions WHERE user_id=ANY($1::uuid[])', [Object.values(users)]);
      await pool.query('DELETE FROM users WHERE id=ANY($1::uuid[])', [Object.values(users)]);
    });
    const patch = (role: string, id: string, body: object, headers = true) => {
      const call = request(app).patch(`/api/moderation/category-appeals/${id}`).set('Cookie', cookies[role]);
      if (headers) call.set('Origin', origin).set('X-Admin-Action', '1');
      return call.send(body);
    };
    it('denies legacy IDs and enforces permissions and mutation protection', async () => {
      expect((await request(app).get('/api/moderation/category-appeals').set('Cookie', cookies.legacy)).status).toBe(403);
      expect((await patch('legacy', appeal, { status: 'resolved', reason: 'review_completed', version: 0 })).status).toBe(403);
      expect((await patch('moderator', appeal, { status: 'resolved', reason: 'review_completed', version: 0 }, false)).status).toBe(403);
      expect((await patch('moderator', appeal, { status: 'resolved', reason: 'unknown', version: 0 })).status).toBe(400);
      await pool.query("UPDATE user_sessions SET created_at=now()-interval '2 hours' WHERE user_id=$1", [users.moderator]);
      expect((await patch('moderator', appeal, { status: 'resolved', reason: 'review_completed', version: 0 })).status).toBe(401);
      await pool.query('UPDATE user_sessions SET created_at=now() WHERE user_id=$1', [users.moderator]);
      const list = await request(app).get('/api/moderation/category-appeals').set('Cookie', cookies.moderator);
      expect(list.status).toBe(200); expect(list.body.appeals.find((a: { id: string }) => a.id === appeal).version).toBe(0);
    });
    it('serializes conflicting decisions and records exactly one audit', async () => {
      const body = { reason: 'review_completed', version: 0 };
      const results = await Promise.all([patch('moderator', appeal, { ...body, status: 'resolved' }), patch('moderator', appeal, { ...body, status: 'dismissed' })]);
      expect(results.map(r => r.status).sort()).toEqual([200,409]);
      const state = await pool.query('SELECT a.status,a.moderation_version,d.status AS decision_status FROM category_appeals a JOIN category_block_decisions d ON d.id=a.decision_id WHERE a.id=$1', [appeal]);
      expect(state.rows[0].moderation_version).toBe(1); expect(state.rows[0].status).toBe(state.rows[0].decision_status);
      const audit = await pool.query("SELECT metadata FROM audit_logs WHERE entity_id=$1 AND action='admin.category_appeals.decision'", [appeal]);
      expect(audit.rowCount).toBe(1); expect(audit.rows[0].metadata).toMatchObject({ reason: 'review_completed', result: 'success' });
    });
    it('rejects non-string statuses without changing data or logging private text', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        await pool.query("UPDATE category_appeals SET description='secret-appeal-marker' WHERE id=$1", [failedAppeal]);
        for (const status of [['resolved'], { value: 'resolved', private: 'secret-appeal-marker' }, null, 123, true]) {
          const result = await patch('moderator', failedAppeal, { status, reason: 'review_completed', version: 0 });
          expect(result.status).toBe(400);
          expect(JSON.stringify(result.body)).not.toContain('secret-appeal-marker');
        }
        expect(JSON.stringify(log.mock.calls)).not.toContain('secret-appeal-marker');
        expect((await pool.query('SELECT status,moderation_version FROM category_appeals WHERE id=$1', [failedAppeal])).rows[0]).toEqual({ status: 'open', moderation_version: 0 });
        expect((await pool.query("SELECT count(*)::int AS n FROM audit_logs WHERE entity_id=$1 AND action='admin.category_appeals.decision'", [failedAppeal])).rows[0].n).toBe(0);
      } finally { log.mockRestore(); }
    });
    it('rolls back both states when audit insertion fails', async () => {
      await pool.query("CREATE FUNCTION qa_reject_appeal_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='admin.category_appeals.decision' THEN RAISE EXCEPTION 'secret-appeal-marker'; END IF; RETURN NEW; END $$");
      await pool.query('CREATE TRIGGER qa_reject_appeal_audit BEFORE INSERT ON audit_logs FOR EACH ROW EXECUTE FUNCTION qa_reject_appeal_audit()');
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await patch('moderator', failedAppeal, { status: 'resolved', reason: 'review_completed', version: 0 });
        expect(result.status).toBe(500); expect(result.body.reference).toMatch(/^[0-9a-f-]{36}$/);
        expect(JSON.stringify(result.body)).not.toContain('secret-appeal-marker');
        expect(JSON.stringify(log.mock.calls)).not.toContain('secret-appeal-marker');
        expect(JSON.stringify(log.mock.calls)).toContain('CATEGORY_APPEAL_UPDATE_FAILED');
      }
      finally { log.mockRestore(); await pool.query('DROP TRIGGER qa_reject_appeal_audit ON audit_logs'); await pool.query('DROP FUNCTION qa_reject_appeal_audit()'); }
      expect((await pool.query('SELECT status,moderation_version FROM category_appeals WHERE id=$1', [failedAppeal])).rows[0]).toEqual({ status: 'open', moderation_version: 0 });
      expect((await pool.query('SELECT status FROM category_block_decisions WHERE id=$1', [failedDecision])).rows[0].status).toBe('appealed');
    });
  });
} else describe.skip('category appeals require isolated DB', () => { it('requires explicit isolated DB', () => {}); });
