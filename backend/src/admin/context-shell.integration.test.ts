import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createHash, randomBytes } from 'node:crypto';

const enabled = Boolean(process.env.ADMIN_TEST_DATABASE_URL && process.env.ADMIN_TEST_DATABASE_URL === process.env.DATABASE_URL && new URL(process.env.DATABASE_URL!).pathname === '/admin_part2_test');
if (enabled) {
  const { createApp } = await import('../app.js');
  const { pool } = await import('../db/client.js');
  const app = createApp(), users: Record<string, string> = {}, cookies: Record<string, string> = {};
  let product = '', buyRequest = '';
  describe('hidden contextual page shell — isolated DB', () => {
    beforeAll(async () => {
      for (const role of ['owner', 'moderator', 'analyst']) {
        const name = `qa_shell_${randomBytes(6).toString('hex')}`;
        const row = await pool.query("INSERT INTO users(username,username_normalized,country_code,phone,password_hash) VALUES($1,$1,'UA',$2,'test') RETURNING id", [name, `+380${Date.now().toString().slice(-8)}${Object.keys(users).length}`]);
        users[role] = row.rows[0].id;
        const token = randomBytes(32).toString('hex');
        await pool.query("INSERT INTO user_sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '1 day')", [users[role], createHash('sha256').update(token).digest('hex')]);
        cookies[role] = `navpaky_session=${token}`;
        if (role !== 'owner') await pool.query('INSERT INTO admin_user_roles(user_id,role_id) VALUES($1,$2)', [users[role],role]);
      }
      const category = (await pool.query("SELECT id FROM categories WHERE code='grains'")).rows[0].id;
      product = (await pool.query("INSERT INTO products(owner_id,category_id,title,quantity,unit,price,currency,delivery_mode,geo_zone,status,moderation_hidden) VALUES($1,$2,'private-shell-product',1,'kg',1,'UAH','pickup','test','active',true) RETURNING id", [users.owner,category])).rows[0].id;
      buyRequest = (await pool.query("INSERT INTO buy_requests(buyer_id,category_id,title,requested_quantity,unit,currency,geo_area,moderation_hidden) VALUES($1,$2,'private-shell-request',1,'kg','UAH','test',true) RETURNING id", [users.owner,category])).rows[0].id;
    });
    afterAll(async () => {
      if (buyRequest) await pool.query('DELETE FROM buy_requests WHERE id=$1', [buyRequest]);
      if (product) await pool.query('DELETE FROM products WHERE id=$1', [product]);
      await pool.query('DELETE FROM users WHERE id=ANY($1::uuid[])', [Object.values(users)]);
    });
    it('returns only a no-store shell to a permitted moderator; guest and analyst get 404', async () => {
      for (const [path,id] of [['products',product], ['buy-requests',buyRequest]]) {
        expect((await request(app).get(`/${path}/${id}`)).status).toBe(404);
        expect((await request(app).get(`/${path}/${id}`).set('Cookie', cookies.analyst)).status).toBe(404);
        const allowed = await request(app).get(`/${path}/${id}`).set('Cookie', cookies.moderator);
        expect(allowed.status).toBe(200); expect(allowed.headers['cache-control']).toMatch(/no-store/);
        expect(allowed.text).not.toContain('private-shell-');
        expect((await request(app).get(`/api/${path}/${id}`).set('Cookie', cookies.moderator)).status).toBe(404);
        expect((await request(app).get(`/${path}/00000000-0000-4000-8000-000000000000`).set('Cookie', cookies.moderator)).status).toBe(404);
      }
    }, 30000);
  });
}
