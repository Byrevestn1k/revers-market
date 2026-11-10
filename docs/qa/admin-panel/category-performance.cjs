// Isolated database only. Fixture writes are rolled back; ANALYZE updates test statistics.
const fs = require('fs');
const { Client } = require('pg');
const { randomBytes } = require('crypto');
const url = process.env.ADMIN_PERF_DATABASE_URL;
if (!url || new URL(url).pathname !== '/part3test' || !['localhost', '127.0.0.1'].includes(new URL(url).hostname) || new URL(url).port !== '55433') throw Error('Requires isolated part3test on localhost:55433');
const db = new Client({ connectionString: url });
function collect(plan, result = []) {
  result.push({ node: plan['Node Type'], relation: plan['Relation Name'], index: plan['Index Name'], loops: plan['Actual Loops'], rows: plan['Actual Rows'], msPerLoop: plan['Actual Total Time'] });
  for (const child of plan.Plans || []) collect(child, result);
  return result;
}
(async () => {
  await db.connect();
  try {
    await db.query('BEGIN');
    if (process.env.ADMIN_PERF_JIT_OFF === '1') await db.query('SET LOCAL jit=off');
    const suffix = randomBytes(5).toString('hex');
    const users = await db.query("INSERT INTO users(username,username_normalized,country_code,phone,password_hash) VALUES($1,$1,'UA',$3,'x'),($2,$2,'UA',$4,'x') RETURNING id", [`perf_b_${suffix}`, `perf_s_${suffix}`, '+380990000031', '+380990000032']);
    const [buyer, seller] = users.rows.map(x => x.id);
    const category = (await db.query("SELECT id FROM categories WHERE code='grains'")).rows[0].id;
    const source = fs.readFileSync('backend/src/admin/category-analytics.ts', 'utf8');
    const sql = source.match(/db\.query\(`(WITH RECURSIVE[\s\S]*?)`, \[period\.from/)[1];
    let previous = 0;
    for (const size of (process.env.ADMIN_PERF_SIZES || '1000,5000,10000').split(',').map(Number)) {
      const add = size - previous;
      await db.query("INSERT INTO products(owner_id,category_id,title,quantity,unit,price,currency,delivery_mode,geo_zone,created_at) SELECT $1,$2,'Perf product',1,'kg',1,'UAH','pickup','test','2020-01-01'::timestamptz + (g % 30)*interval '1 day' FROM generate_series(1,$3::int) g", [seller, category, add]);
      const inserted = await db.query("INSERT INTO buy_requests(buyer_id,category_id,title,requested_quantity,unit,currency,geo_area,created_at) SELECT $1,$2,'Perf request',1,'kg','UAH','test','2020-01-01'::timestamptz + (g % 30)*interval '1 day' FROM generate_series(1,$3::int) g RETURNING id", [buyer, category, add]);
      await db.query("INSERT INTO offers(buy_request_id,seller_id,offered_quantity,unit,unit_price,currency,delivery,status) SELECT unnest($1::uuid[]),$2,1,'kg',1,'UAH','test','submitted'", [inserted.rows.map(r => r.id), seller]);
      await db.query('ANALYZE products; ANALYZE buy_requests; ANALYZE offers; ANALYZE orders');
      const runs = [];
      let plan;
      for (let n = 0; n < 4; n++) {
        const result = await db.query('EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ' + sql, ['2020-01-01T00:00:00Z', '2020-02-01T00:00:00Z']);
        plan = result.rows[0]['QUERY PLAN'][0];
        if (n) runs.push(plan['Execution Time']);
      }
      console.log(JSON.stringify({ size, warmSqlMs: runs, planningMs: plan['Planning Time'], nodes: collect(plan.Plan).filter(x => x.loops > 100 || x.msPerLoop > 10) }));
      if (process.env.ADMIN_PERF_DETAIL === '1') console.log(JSON.stringify(plan));
      previous = size;
    }
    await db.query('ROLLBACK');
  } catch (error) { await db.query('ROLLBACK'); throw error; } finally { await db.end(); }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
