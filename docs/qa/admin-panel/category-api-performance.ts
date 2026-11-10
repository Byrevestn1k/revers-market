// Run with DATABASE_URL=ADMIN_TEST_DATABASE_URL=isolated part3test on localhost:55433.
import { createHash, randomBytes } from 'node:crypto';
import request from 'supertest';
const url = process.env.DATABASE_URL;
if (!url || url !== process.env.ADMIN_TEST_DATABASE_URL || new URL(url).pathname !== '/part3test' || new URL(url).hostname !== '127.0.0.1' || new URL(url).port !== '55433') throw new Error('Requires isolated part3test');
async function main() {
const { pool } = await import('../../../backend/src/db/client.js');
const { createApp } = await import('../../../backend/src/app.js');
const ids: string[] = [];
try {
  const suffix = randomBytes(5).toString('hex');
  const users = await pool.query("INSERT INTO users(username,username_normalized,country_code,phone,password_hash) VALUES($1,$1,'UA',$3,'x'),($2,$2,'UA',$4,'x') RETURNING id", [`apib_${suffix}`, `apis_${suffix}`, '+380990000031', '+380990000032']);
  ids.push(...users.rows.map(row => row.id));
  const [buyer, seller] = ids;
  await pool.query("INSERT INTO admin_user_roles(user_id,role_id) VALUES($1,'analyst')", [buyer]);
  const token = randomBytes(32).toString('hex');
  await pool.query("INSERT INTO user_sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '1 hour')", [buyer, createHash('sha256').update(token).digest('hex')]);
  const category = (await pool.query("SELECT id FROM categories WHERE code='grains'")).rows[0].id;
  await pool.query("INSERT INTO products(owner_id,category_id,title,quantity,unit,price,currency,delivery_mode,geo_zone,created_at) SELECT $1,$2,'Perf product',1,'kg',1,'UAH','pickup','test','2020-01-01'::timestamptz + (g % 30)*interval '1 day' FROM generate_series(1,5000) g", [seller, category]);
  await pool.query("INSERT INTO buy_requests(buyer_id,category_id,title,requested_quantity,unit,currency,geo_area,created_at) SELECT $1,$2,'Perf request',1,'kg','UAH','test','2020-01-01'::timestamptz + (g % 30)*interval '1 day' FROM generate_series(1,5000) g", [buyer, category]);
  await pool.query("INSERT INTO offers(buy_request_id,seller_id,offered_quantity,unit,unit_price,currency,delivery,status) SELECT id,$1,1,'kg',1,'UAH','test','submitted' FROM buy_requests WHERE buyer_id=$2", [seller, buyer]);
  await pool.query('ANALYZE products; ANALYZE buy_requests; ANALYZE offers; ANALYZE orders');
  const app = createApp(); const times: number[] = [];
  for (let n = 0; n < 4; n++) {
    const query = new URLSearchParams({ from: `2019-12-31T00:00:00.00${n}Z`, to: '2020-02-01T00:00:00Z' });
    const start = performance.now();
    const result = await request(app).get(`/api/admin/analytics/categories?${query}`).set('Cookie', `navpaky_session=${token}`);
    if (result.status !== 200 || result.body.categories[0]?.requests !== 5000) throw new Error(`Unexpected report status ${result.status}`);
    if (n) times.push(Number((performance.now() - start).toFixed(2)));
  }
  console.log(JSON.stringify({ size: 5000, uncachedApiMs: times, transport: 'supertest localhost, includes RBAC, SQL and JSON' }));
} finally {
  if (ids.length) {
    await pool.query('DELETE FROM user_sessions WHERE user_id=ANY($1::uuid[])', [ids]);
    await pool.query('DELETE FROM buy_requests WHERE buyer_id=ANY($1::uuid[])', [ids]);
    await pool.query('DELETE FROM products WHERE owner_id=ANY($1::uuid[])', [ids]);
    await pool.query('DELETE FROM users WHERE id=ANY($1::uuid[])', [ids]);
  }
  await pool.end();
}
}
main().catch(error => { console.error(error); process.exitCode = 1; });
