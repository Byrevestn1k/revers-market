import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
const enabled = Boolean(process.env.ADMIN_TEST_DATABASE_URL && process.env.ADMIN_TEST_DATABASE_URL === process.env.DATABASE_URL && new URL(process.env.DATABASE_URL!).pathname === '/admin_part2_test');
if (enabled) {
  const { createApp } = await import('../app.js');
  const { pool } = await import('../db/client.js');
  const app = createApp(), users: Record<string, string> = {}, cookies: Record<string, string> = {};
  const origin = process.env.FRONTEND_URL ?? 'http://localhost:5173';
  let buyRequest: string, offer: string;
  describe('Sol P3 regression — isolated DB', () => {
    beforeAll(async () => {
      for (const role of ['super_admin', 'ordinary', 'seller']) {
        const suffix = randomBytes(6).toString('hex');
        const id = (await pool.query("INSERT INTO users(username,username_normalized,country_code,phone,password_hash) VALUES($1,$1,'UA',$2,'test') RETURNING id", [`p3_${suffix}`, `+380${Date.now().toString().slice(-8)}${Object.keys(users).length}`])).rows[0].id;
        users[role] = id;
        const token = randomBytes(32).toString('hex');
        await pool.query("INSERT INTO user_sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '1 day')", [id, createHash('sha256').update(token).digest('hex')]);
        cookies[role] = `navpaky_session=${token}`;
        if (role === 'super_admin') await pool.query("INSERT INTO admin_user_roles(user_id,role_id) VALUES($1,'super_admin')", [id]);
      }
      const category = (await pool.query("SELECT id FROM categories WHERE code='grains'")).rows[0].id;
      buyRequest = (await pool.query("INSERT INTO buy_requests(buyer_id,category_id,title,requested_quantity,unit,currency,geo_area) VALUES($1,$2,'Test request',10,'kg','UAH','test') RETURNING id", [users.ordinary, category])).rows[0].id;
      offer = (await pool.query("INSERT INTO offers(buy_request_id,seller_id,offered_quantity,unit,unit_price,currency,delivery) VALUES($1,$2,1,'kg',1,'UAH','test') RETURNING id", [buyRequest, users.seller])).rows[0].id;
    });
    afterAll(async () => {
      await pool.query('DELETE FROM audit_logs WHERE actor_id=ANY($1::uuid[])', [Object.values(users)]);
      await pool.query('DELETE FROM buy_requests WHERE id=$1', [buyRequest]);
      await pool.query('DELETE FROM users WHERE id=ANY($1::uuid[])', [Object.values(users)]);
    });
    it('returns the original restriction after expiry, but rejects a new expired request', async () => {
      const payload = { action: 'restrict', reason: 'review_completed', version: 0, requestKey: randomUUID(), until: new Date(Date.now() + 1500).toISOString() };
      const call = (body: object) => request(app).post(`/api/admin/users/${users.ordinary}/actions`).set('Cookie', cookies.super_admin).set('Origin', origin).set('X-Admin-Action', '1').send(body);
      const first = await call(payload); expect(first.status).toBe(200);
      await new Promise(resolve => setTimeout(resolve, 1700));
      const again = await call(payload); expect(again.status).toBe(200); expect(again.body).toEqual(first.body);
      expect((await call({ ...payload, requestKey: randomUUID() })).body.error).toBe('INVALID_RESTRICTION_EXPIRY');
    });
    it('rejects uppercase self grants', async () => {
      const result = await request(app).post('/api/admin/grants').set('Cookie', cookies.super_admin).set('Origin', origin).set('X-Admin-Action', '1').send({ userId: users.super_admin.toUpperCase(), roleId: 'analyst', reason: 'access_assignment' });
      expect(result.status).toBe(403); expect(result.body.error).toBe('SELF_GRANT_FORBIDDEN');
    });
    it('rejects inherited object-property sort names', async () => {
      for (const sort of ['constructor', '__proto__', 'toString']) expect((await request(app).get('/api/admin/users').query({ sort }).set('Cookie', cookies.super_admin)).status).toBe(400);
    });
    it('does not reveal hidden state to a non-buyer accepting an offer', async () => {
      const call = () => request(app).post(`/api/offers/${offer}/accept`).set('Cookie', cookies.seller).send({});
      const visible = await call(); expect(visible.status).toBe(403); expect(visible.body.error).toBe('FORBIDDEN');
      await pool.query('UPDATE buy_requests SET moderation_hidden=true WHERE id=$1', [buyRequest]);
      const hidden = await call(); expect(hidden.status).toBe(403); expect(hidden.body.error).toBe('FORBIDDEN');
    });
  });
} else describe.skip('Sol P3 regression requires isolated DB', () => { it('requires explicit isolated DB', () => {}); });
