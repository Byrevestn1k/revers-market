import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createHash, randomBytes } from 'node:crypto';

// Explicit opt-in: this suite creates privileged fixtures only in an isolated DB.
const enabled = Boolean(process.env.ADMIN_TEST_DATABASE_URL && process.env.ADMIN_TEST_DATABASE_URL === process.env.DATABASE_URL);
if (enabled) {
  const { createApp } = await import('../app.js');
  const { pool } = await import('../db/client.js');
  const app = createApp();
  const ids: string[] = [];
  const cookies: Record<string, string> = {};
  const roleIds: Record<string, string> = {};
  const origin = process.env.FRONTEND_URL ?? 'http://localhost:5173';
  describe('admin foundation — isolated PostgreSQL', () => {
    beforeAll(async () => {
      for (const role of ['ordinary', 'moderator', 'analyst', 'super_admin', 'admin']) {
        const suffix = randomBytes(6).toString('hex');
        const user = await pool.query(`INSERT INTO users(username,username_normalized,country_code,phone,password_hash)
          VALUES($1,$1,'UA',$2,'not-a-login-password') RETURNING id`, [`adm_${suffix}`, `+380${Date.now().toString().slice(-7)}${ids.length}`]);
        const id = user.rows[0].id;
        ids.push(id); roleIds[role] = id;
        const token = randomBytes(32).toString('hex');
        await pool.query("INSERT INTO user_sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '1 day')", [id, createHash('sha256').update(token).digest('hex')]);
        cookies[role] = `navpaky_session=${token}`;
        if (role !== 'ordinary') await pool.query('INSERT INTO admin_user_roles(user_id,role_id) VALUES($1,$2)', [id, role]);
      }
    });
    afterAll(async () => {
      await pool.query("DELETE FROM audit_logs WHERE actor_id=ANY($1::uuid[]) OR metadata->>'userId'=ANY($2::text[])", [ids, ids]);
      await pool.query('DELETE FROM users WHERE id=ANY($1::uuid[])', [ids]);
    });
    it('denies guests on every admin module and direct mutations', async () => {
      for (const path of ['session', 'dashboard', 'users', 'products', 'requests', 'offers', 'deals', 'roles', 'audit', 'moderation', 'export']) {
        expect((await request(app).get(`/api/admin/${path}`)).status).toBe(401);
      }
      expect((await request(app).post('/api/admin/grants').send({})).status).toBe(401);
    });
    it('ordinary users and legacy moderator env cannot enter the admin namespace', async () => {
      process.env.MODERATOR_USER_IDS = roleIds.ordinary;
      try { expect((await request(app).get('/api/admin/session').set('Cookie', cookies.ordinary)).status).toBe(403); }
      finally { delete process.env.MODERATOR_USER_IDS; }
    });
    it('Moderator cannot grant roles and Analyst cannot mutate or read user data', async () => {
      for (const role of ['moderator', 'analyst']) {
        expect((await request(app).post('/api/admin/grants').set('Cookie', cookies[role]).set('Origin', origin).set('X-Admin-Action', '1').send({ userId: roleIds[role], roleId: 'admin', reason: 'access_assignment' })).status).toBe(403);
      }
      expect((await request(app).get('/api/admin/users').set('Cookie', cookies.analyst)).status).toBe(403);
      expect((await request(app).get('/api/admin/dashboard').set('Cookie', cookies.moderator)).status).toBe(403);
      expect((await request(app).get('/api/admin/products').set('Cookie', cookies.moderator)).status).toBe(200);
    });
    it('returns only allowed fields and real metrics with missing activity data', async () => {
      const users = await request(app).get('/api/admin/users?perPage=2').set('Cookie', cookies.admin);
      expect(users.status).toBe(200);
      const report = await pool.query(`INSERT INTO reports(reporter_id,target_type,target_id,reason,details) VALUES($1,'user',$2,'private-secret-reason','private-secret-details') RETURNING id`, [roleIds.ordinary, roleIds.admin]);
      try {
        const moderation = await request(app).get('/api/admin/moderation').set('Cookie', cookies.moderator);
        expect(moderation.status).toBe(200);
        expect(JSON.stringify(moderation.body)).not.toContain('private-secret');
        expect(moderation.body.data.find((row: { id: string }) => row.id === report.rows[0].id).reason).toBe('Інша причина');
      } finally { await pool.query('DELETE FROM reports WHERE id=$1', [report.rows[0].id]); }

      expect(users.body.data.length).toBeLessThanOrEqual(2);
      for (const row of users.body.data) expect(Object.keys(row).sort()).toEqual(['createdAt', 'id', 'lastSeenAt', 'nickname', 'restrictedUntil', 'username', 'version']);
      const metrics = await request(app).get('/api/admin/dashboard?from=2000-01-01&to=2000-01-02').set('Cookie', cookies.analyst);
      expect(metrics.status).toBe(200);
      expect(metrics.body.metrics.find((m: { id: string }) => m.id === 'dau').value).toBeNull();
      expect(metrics.body.metrics.find((m: { id: string }) => m.id === 'requestResponseRate').value).toBeNull();
      expect(metrics.body.metrics.find((m: { id: string }) => m.id === 'firstOfferHours').value).toBeNull();
      expect(JSON.stringify(metrics.body)).not.toMatch(/latitude|longitude|password|token|phone|address/i);
      expect((await request(app).get('/api/admin/dashboard?from=2000-01-01&to=2026-01-01').set('Cookie', cookies.analyst)).status).toBe(400);
      expect((await request(app).get('/api/admin/users?perPage=1000').set('Cookie', cookies.admin)).status).toBe(400);
      expect((await request(app).get('/api/admin/export').set('Cookie', cookies.analyst)).status).toBe(404);
    });
    it('counts a multi-seller request once and partial acceptance once per offer', async () => {
      const category = (await pool.query("SELECT id FROM categories WHERE code='grains'")).rows[0].id;
      const created: string[] = [];
      try {
        for (let n = 0; n < 2; n++) {
          const result = await pool.query(`INSERT INTO buy_requests(buyer_id,category_id,title,requested_quantity,unit,currency,geo_area,created_at)
            VALUES($1,$2,'Аналітичний запит',10,'kg','UAH','Без точних координат','2001-02-01T12:00:00Z') RETURNING id`, [roleIds.ordinary, category]);
          created.push(result.rows[0].id);
        }
        for (const [index, seller] of [roleIds.admin, roleIds.analyst].entries()) {
          await pool.query(`INSERT INTO offers(buy_request_id,seller_id,offered_quantity,accepted_quantity,unit,unit_price,currency,delivery,status,created_at)
            VALUES($1,$2,5,2,'kg',1,'UAH','Самовивіз','partially_accepted','2001-02-01T13:00:00Z')`, [created[0], seller]);
          await pool.query(`INSERT INTO orders(buy_request_id,buyer_id,seller_id,status,currency,subtotal,quantity,created_at)
            VALUES($1,$2,$3,$4,'UAH',2,2,'2001-02-01T14:00:00Z')`, [created[0], roleIds.ordinary, seller, index === 0 ? 'completed' : 'cancelled']);
        }
        await pool.query(`INSERT INTO offers(buy_request_id,seller_id,offered_quantity,unit,unit_price,currency,delivery,status,created_at)
          VALUES($1,$2,5,'kg',1,'UAH','Самовивіз','draft','2001-02-01T13:00:00Z')`, [created[1], roleIds.admin]);
        const response = await request(app).get('/api/admin/dashboard?from=2001-02-01&to=2001-02-02').set('Cookie', cookies.analyst);
        expect(response.status).toBe(200);
        const values = Object.fromEntries(response.body.metrics.map((m: { id: string; value: number | null }) => [m.id, m.value]));
        expect(values).toMatchObject({ requests: 2, offers: 3, deals: 2, completedDeals: 1, cancelledDeals: 1, products: 0, requestResponseRate: 50, offerAcceptanceRate: 100, unansweredRequests: 1, answeredRequests: 1, requestsWithAcceptedOffer: 1, meanOffers: 1, medianOffers: 1, firstOfferHours: null, requestsWithDeal: 1, requestsWithCompletedDeal: 1 });
        expect(response.body.series[0]).toMatchObject({ deals: 2, completedDeals: 1, cancelledDeals: 1 });
        const csv = await request(app).get('/api/admin/analytics/dashboard.csv?from=2001-02-01&to=2001-02-02').set('Cookie', cookies.analyst);
        expect(csv.text).toContain('"daily","completedDeals","","2001-02-01","1"');
        expect((await request(app).patch('/api/admin/products/00000000-0000-0000-0000-000000000000').set('Cookie', cookies.analyst).send({ status: 'active' })).status).toBe(404);
      } finally { await pool.query('DELETE FROM buy_requests WHERE id=ANY($1::uuid[])', [created]); }
    });
    it('filters dashboard, comparison and subscriptions by a category subtree', async () => {
      const grain = (await pool.query("SELECT id,parent_id FROM categories WHERE code='grains'")).rows[0];
      const other = (await pool.query('SELECT id FROM categories WHERE parent_id IS NULL AND id<>$1 LIMIT 1', [grain.parent_id])).rows[0].id;
      const requests: string[] = [], products: string[] = [];
      let direct: string | undefined;
      try {
        for (const category of [grain.id, other]) {
          requests.push((await pool.query(`INSERT INTO buy_requests(buyer_id,category_id,title,requested_quantity,unit,currency,geo_area,created_at)
            VALUES($1,$2,'Фільтр запит',10,'kg','UAH','test','2003-02-01T12:00:00Z') RETURNING id`, [roleIds.ordinary, category])).rows[0].id);
          products.push((await pool.query(`INSERT INTO products(owner_id,category_id,title,quantity,unit,price,currency,delivery_mode,geo_zone,created_at)
            VALUES($1,$2,'Фільтр товар',10,'kg',1,'UAH','pickup','test','2003-02-01T12:00:00Z') RETURNING id`, [roleIds.admin, category])).rows[0].id);
          await pool.query("INSERT INTO demand_subscriptions(user_id,category_id,country_code,active,created_at) VALUES($1,$2,'UA',true,'2003-02-01T12:00:00Z')", [roleIds.ordinary, category]);
        }
        for (const [index, seller] of [roleIds.admin, roleIds.analyst].entries()) {
          await pool.query(`INSERT INTO offers(buy_request_id,seller_id,offered_quantity,accepted_quantity,unit,unit_price,currency,delivery,status,created_at)
            VALUES($1,$2,5,2,'kg',1,'UAH','test','partially_accepted','2003-02-01T13:00:00Z')`, [requests[0], seller]);
          await pool.query(`INSERT INTO orders(buy_request_id,buyer_id,seller_id,status,currency,subtotal,quantity,unit,created_at)
            VALUES($1,$2,$3,$4,'UAH',2,2,'kg','2003-02-01T14:00:00Z')`, [requests[0], roleIds.ordinary, seller, index ? 'cancelled' : 'completed']);
        }
        direct = (await pool.query(`INSERT INTO orders(source,buyer_id,seller_id,status,currency,subtotal,quantity,unit,created_at)
          VALUES('direct_product',$1,$2,'completed','UAH',1,1,'kg','2003-02-01T14:00:00Z') RETURNING id`, [roleIds.ordinary,roleIds.admin])).rows[0].id;
        await pool.query(`INSERT INTO order_items(order_id,product_id,quantity,unit,unit_price,currency,product_title_snapshot)
          VALUES($1,$2,1,'kg',1,'UAH','test')`, [direct,products[0]]);
        const query = `from=2003-02-01&to=2003-02-02&categoryId=${grain.parent_id}`;
        for (const endpoint of ['/api/admin/dashboard', '/api/admin/analytics/dashboard.csv', '/api/admin/analytics/comparison', '/api/admin/analytics/comparison.csv', '/api/admin/analytics/subscriptions', '/api/admin/analytics/subscriptions.csv']) {
          expect((await request(app).get(`${endpoint}?${query}`).set('Cookie', cookies.moderator)).status).toBe(403);
          expect((await request(app).get(`${endpoint}?from=2003-02-01&to=2003-02-02&categoryId=bad`).set('Cookie', cookies.analyst)).status).toBe(400);
        }
        const response = await request(app).get(`/api/admin/dashboard?${query}`).set('Cookie', cookies.analyst);
        expect(response.status).toBe(200);
        const values = Object.fromEntries(response.body.metrics.map((m: { id: string; value: number | null }) => [m.id, m.value]));
        expect(values).toMatchObject({ products: 1, requests: 1, offers: 2, deals: 3, completedDeals: 2, cancelledDeals: 1, answeredRequests: 1, requestsWithDeal: 1, requestsWithCompletedDeal: 1 });
        expect(response.body.metrics.find((m: { id: string }) => m.id === 'users').label).toContain('усі категорії');
        const csv = await request(app).get(`/api/admin/analytics/dashboard.csv?${query}`).set('Cookie', cookies.analyst);
        expect(csv.text).toContain('"metric","deals","Створені угоди","","3"');
        const subs = await request(app).get(`/api/admin/analytics/subscriptions?${query}`).set('Cookie', cookies.analyst);
        expect(subs.body).toMatchObject({ categoryId: grain.parent_id, created: 1, currentlyActive: 1 });
        const subsCsv = await request(app).get(`/api/admin/analytics/subscriptions.csv?${query}`).set('Cookie', cookies.analyst);
        expect(subsCsv.text).toContain('"created_existing","1"');
        const compare = await request(app).get(`/api/admin/analytics/comparison?${query}`).set('Cookie', cookies.analyst);
        expect(compare.body.metrics.find((m: { id: string }) => m.id === 'deals').current).toBe(3);
        const compareCsv = await request(app).get(`/api/admin/analytics/comparison.csv?${query}`).set('Cookie', cookies.analyst);
        expect(compareCsv.text).toContain('"Створені угоди","","3"');
        const otherReport = await request(app).get(`/api/admin/dashboard?from=2003-02-01&to=2003-02-02&categoryId=${other}`).set('Cookie', cookies.analyst);
        expect(Object.fromEntries(otherReport.body.metrics.map((m: { id: string; value: number | null }) => [m.id, m.value]))).toMatchObject({ requests: 1, products: 1, offers: 0, deals: 0 });
      } finally {
        if (direct) await pool.query('DELETE FROM orders WHERE id=$1', [direct]);
        await pool.query("DELETE FROM demand_subscriptions WHERE user_id=$1 AND created_at='2003-02-01T12:00:00Z'", [roleIds.ordinary]);
        await pool.query('DELETE FROM buy_requests WHERE id=ANY($1::uuid[])', [requests]);
        await pool.query('DELETE FROM products WHERE id=ANY($1::uuid[])', [products]);
      }
    }, 30000);
    it('aggregates category descendants without multiplying requests and protects the report', async () => {
      const category = (await pool.query("SELECT id FROM categories WHERE code='grains'")).rows[0].id;
      const created: string[] = [];
      let productId: string | undefined;
      try {
        for (let n = 0; n < 2; n++) created.push((await pool.query(`INSERT INTO buy_requests(buyer_id,category_id,title,requested_quantity,unit,currency,geo_area,created_at)
          VALUES($1,$2,'Тестова категорія',10,'kg','UAH','private-category-marker','2002-02-01T12:00:00Z') RETURNING id`, [roleIds.ordinary, category])).rows[0].id);
        productId = (await pool.query(`INSERT INTO products(owner_id,category_id,title,quantity,unit,price,currency,delivery_mode,geo_zone,created_at)
          VALUES($1,$2,'Тестовий товар',10,'kg',1,'UAH','pickup','private-category-marker','2002-02-01T12:00:00Z') RETURNING id`, [roleIds.admin, category])).rows[0].id;
        for (const seller of [roleIds.admin, roleIds.analyst]) {
          await pool.query(`INSERT INTO offers(buy_request_id,seller_id,offered_quantity,unit,unit_price,currency,delivery,status)
            VALUES($1,$2,5,'kg',1,'UAH','Самовивіз','submitted')`, [created[0], seller]);
          await pool.query(`INSERT INTO orders(buy_request_id,buyer_id,seller_id,status,currency,subtotal,quantity)
            VALUES($1,$2,$3,'selected','UAH',2,2)`, [created[0], roleIds.ordinary, seller]);
        }
        const path = '/api/admin/analytics/categories?from=2002-02-01&to=2002-02-02';
        expect((await request(app).get(path)).status).toBe(401);
        expect((await request(app).get(path).set('Cookie', cookies.moderator)).status).toBe(403);
        const response = await request(app).get(path).set('Cookie', cookies.analyst);
        expect(response.status).toBe(200);
        expect(response.body.categories).toHaveLength(1);
        expect(response.body.categories[0]).toMatchObject({ products: 1, requests: 2, answered: 1, unanswered: 1, withDeal: 1, sellers: 1, responseRate: 50, dealRate: 50, daily: [{ date: '2002-02-01', products: 1, requests: 2 }] });
        expect(JSON.stringify(response.body)).not.toContain('private-category-marker');
        const exportPath = '/api/admin/analytics/categories.csv?from=2002-02-01&to=2002-02-02';
        expect((await request(app).get(exportPath).set('Cookie', cookies.moderator)).status).toBe(403);
        const csv = await request(app).get(exportPath).set('Cookie', cookies.analyst);
        expect(csv.status).toBe(200);
        expect(csv.headers['content-type']).toMatch(/text\/csv/);
        expect(csv.text).toContain('"1","2","1","1","1","1","50","50"');
        expect(csv.text).not.toContain('private-category-marker');
        const filteredPath = `${path}&categoryId=${category}`;
        expect((await request(app).get(filteredPath).set('Cookie', cookies.moderator)).status).toBe(403);
        const filtered = await request(app).get(filteredPath).set('Cookie', cookies.analyst);
        expect(filtered.status).toBe(200);
        expect(filtered.body.categoryId).toBe(category);
        expect(filtered.body.categories[0]).toMatchObject({ products: 1, requests: 2, answered: 1, unanswered: 1, withDeal: 1, sellers: 1 });
        const root = (await pool.query('SELECT parent_id FROM categories WHERE id=$1', [category])).rows[0].parent_id;
        const rootReport = await request(app).get(`${path}&categoryId=${root}`).set('Cookie', cookies.analyst);
        expect(rootReport.body.categories[0]).toMatchObject({ products: 1, requests: 2, answered: 1, withDeal: 1 });
        const filteredCsv = await request(app).get(`${exportPath}&categoryId=${category}`).set('Cookie', cookies.analyst);
        expect(filteredCsv.text).toContain('"1","2","1","1","1","1","50","50"');
        expect((await request(app).get(`${path}&categoryId=invalid`).set('Cookie', cookies.analyst)).status).toBe(400);
        const empty = await request(app).get(`${path}&categoryId=00000000-0000-0000-0000-000000000000`).set('Cookie', cookies.analyst);
        expect(empty.body.categories).toEqual([]);
        expect((await request(app).get('/api/admin/analytics/categories?from=2002-02-02&to=2002-02-01').set('Cookie', cookies.analyst)).status).toBe(400);
      } finally {
        await pool.query('DELETE FROM buy_requests WHERE id=ANY($1::uuid[])', [created]);
        if (productId) await pool.query('DELETE FROM products WHERE id=$1', [productId]);
      }
    });
    it('exports dashboard aggregates only to analytics readers', async () => {
      const path = '/api/admin/analytics/dashboard.csv?from=2004-01-01&to=2004-01-02';
      expect((await request(app).get(path)).status).toBe(401);
      expect((await request(app).get(path).set('Cookie', cookies.moderator)).status).toBe(403);
      const result = await request(app).get(path).set('Cookie', cookies.analyst);
      expect(result.status).toBe(200);
      expect(result.text).toContain('"type","metric","label","date_utc","value","unit"');
      expect(result.text).not.toMatch(/latitude|longitude|password|phone|address/i);
      expect((await request(app).get('/api/admin/analytics/dashboard.csv?from=2004-01-02&to=2004-01-01').set('Cookie', cookies.analyst)).status).toBe(400);
    });
    it('reports only aggregate existing subscriptions with current active state', async () => {
      const category = (await pool.query("SELECT id FROM categories WHERE code='grains'")).rows[0].id;
      const ids: string[] = [];
      try {
        for (const [user, active] of [[roleIds.admin, true], [roleIds.analyst, false]] as const) {
          const row = await pool.query(`INSERT INTO demand_subscriptions(user_id,category_id,country_code,active,created_at)
            VALUES($1,$2,'UA',$3,'2005-02-01T12:00:00Z') RETURNING id`, [user, category, active]);
          ids.push(row.rows[0].id);
        }
        const path = '/api/admin/analytics/subscriptions?from=2005-02-01&to=2005-02-02';
        expect((await request(app).get(path)).status).toBe(401);
        expect((await request(app).get(path).set('Cookie', cookies.moderator)).status).toBe(403);
        const result = await request(app).get(path).set('Cookie', cookies.analyst);
        expect(result.status).toBe(200);
        expect(result.body).toMatchObject({ created: 2, currentlyActive: 1 });
        expect(JSON.stringify(result.body)).not.toMatch(/latitude|longitude|phone|address|userId/i);
        const csvPath = '/api/admin/analytics/subscriptions.csv?from=2005-02-01&to=2005-02-02';
        expect((await request(app).get(csvPath).set('Cookie', cookies.moderator)).status).toBe(403);
        const csv = await request(app).get(csvPath).set('Cookie', cookies.analyst);
        expect(csv.status).toBe(200);
        expect(csv.text).toContain('"created_existing","2"');
        expect(csv.text).toContain('"currently_active","1"');
        expect((await request(app).get('/api/admin/analytics/subscriptions?from=2005-02-02&to=2005-02-01').set('Cookie', cookies.analyst)).status).toBe(400);
      } finally { await pool.query('DELETE FROM demand_subscriptions WHERE id=ANY($1::uuid[])', [ids]); }
    });
    it('compares adjacent periods and protects comparison exports', async () => {
      const path = '/api/admin/analytics/comparison?from=2003-02-02&to=2003-02-03';
      expect((await request(app).get(path)).status).toBe(401);
      expect((await request(app).get(path).set('Cookie', cookies.moderator)).status).toBe(403);
      const result = await request(app).get(path).set('Cookie', cookies.analyst);
      expect(result.status).toBe(200);
      expect(result.body.previousPeriod).toEqual({ from: '2003-02-01T00:00:00.000Z', to: '2003-02-02T00:00:00.000Z' });
      expect(result.body.metrics.find((m: {id:string}) => m.id === 'requests')).toMatchObject({ current: 0, previous: 0, change: 0, percentChange: null });
      const csv = '/api/admin/analytics/comparison.csv?from=2003-02-02&to=2003-02-03';
      expect((await request(app).get(csv).set('Cookie', cookies.moderator)).status).toBe(403);
      const exported = await request(app).get(csv).set('Cookie', cookies.analyst);
      expect(exported.status).toBe(200);
      expect(exported.text).toContain('"absolute_change","relative_change_percent"');
      expect(exported.text).not.toMatch(/latitude|longitude|password|phone|address/i);
    });
    it('protects critical operations against CSRF, self elevation, superadmin creation and stale sessions', async () => {
      const payload = { userId: roleIds.ordinary, roleId: 'analyst', reason: 'access_assignment' };
      expect((await request(app).post('/api/admin/grants').set('Cookie', cookies.super_admin).send(payload)).status).toBe(403);
      const mutate = (body: object) => request(app).post('/api/admin/grants').set('Cookie', cookies.super_admin).set('Origin', origin).set('X-Admin-Action', '1').send(body);
      expect((await mutate({ ...payload, userId: roleIds.super_admin })).status).toBe(403);
      expect((await mutate({ ...payload, roleId: 'super_admin' })).status).toBe(400);
      const granted = await mutate(payload);
      expect(granted.status).toBe(200);
      expect((await request(app).get('/api/admin/session').set('Cookie', cookies.ordinary)).body.roles).toContain('analyst');
      const revoked = await request(app).delete(`/api/admin/grants/${granted.body.data.id}`).set('Cookie', cookies.super_admin).set('Origin', origin).set('X-Admin-Action', '1').send({ reason: 'access_review' });
      expect(revoked.status).toBe(200);
      expect((await request(app).get('/api/admin/session').set('Cookie', cookies.ordinary)).status).toBe(403);
      const audit = await pool.query("SELECT metadata FROM audit_logs WHERE actor_id=$1 AND action='admin.grant_created'", [roleIds.super_admin]);
      expect(audit.rows[0].metadata).toMatchObject({ result: 'success', reason: 'access_assignment' });
      await pool.query("UPDATE user_sessions SET created_at=now()-interval '2 hours' WHERE user_id=$1", [roleIds.super_admin]);
      expect((await mutate(payload)).status).toBe(401);
    });
    it('expired grants are not permissions', async () => {
      await pool.query("UPDATE admin_user_roles SET created_at=now()-interval '2 days',expires_at=now()-interval '1 day' WHERE user_id=$1", [roleIds.moderator]);
      expect((await request(app).get('/api/admin/session').set('Cookie', cookies.moderator)).status).toBe(403);
    });
  });
} else describe.skip('admin isolated PostgreSQL (set ADMIN_TEST_DATABASE_URL=DATABASE_URL)', () => { it('requires explicit isolated DB opt-in', () => {}); });
