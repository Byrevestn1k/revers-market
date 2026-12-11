import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash, randomBytes } from 'node:crypto';
import request from 'supertest';
import sharp from 'sharp';

const enabled = !!process.env.FEEDBACK_TEST_DATABASE_URL && process.env.FEEDBACK_TEST_DATABASE_URL === process.env.DATABASE_URL;
if (enabled) {
  const { createApp } = await import('./app.js'); const { pool } = await import('./db/client.js');
  const { validateFeedbackImages } = await import('./feedback.js');
  const app = createApp(); const origin = process.env.FRONTEND_URL ?? 'http://localhost:5173';
  let admin = '', user = '', other = '', attachment = '', feedbackId = '', userId = '';
  const post = (cookie = '') => request(app).post('/api/feedback').set('Cookie', cookie).set('Origin', origin).set('X-Requested-With','XMLHttpRequest');
  const adminAction = (path: string) => request(app).post(path).set('Cookie', admin).set('Origin', origin).set('X-Admin-Action','1');
  describe('feedback on an isolated database', () => {
    beforeAll(async () => {
      for (const role of ['admin','user','other']) {
        const suffix = randomBytes(6).toString('hex');
        const result = await pool.query("INSERT INTO users(username,username_normalized,country_code,phone,password_hash) VALUES($1,$1,'UA',$2,'test') RETURNING id", [`feedback_${suffix}`, `+380${Math.floor(Math.random()*1e9).toString().padStart(9,'0')}`]);
        const id = result.rows[0].id; const token = randomBytes(32).toString('hex');
        await pool.query("INSERT INTO user_sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '1 day')", [id,createHash('sha256').update(token).digest('hex')]);
        const cookie = `navpaky_session=${token}`;
        if (role === 'admin') { admin = cookie; await pool.query("INSERT INTO admin_user_roles(user_id,role_id) VALUES($1,'super_admin')", [id]); }
        else if (role === 'user') { user = cookie; userId = id; } else other = cookie;
      }
    },30000);
    afterAll(async () => { await pool.end(); });
    it('rejects mismatched image formats and strips metadata', async () => {
      const png = await sharp({ create:{width:2,height:2,channels:3,background:'#fff'} }).withMetadata().png().toBuffer();
      await expect(validateFeedbackImages([`data:image/jpeg;base64,${png.toString('base64')}`])).rejects.toThrow();
      await expect(validateFeedbackImages(['data:image/png;base64,YWJj'])).rejects.toThrow();
      const [clean] = await validateFeedbackImages([`data:image/png;base64,${png.toString('base64')}`]);
      expect((await sharp(clean).metadata()).exif).toBeUndefined();
    });
    it('accepts guests, authenticated users, images and optional diagnostics', async () => {
      const png = await sharp({ create:{width:2,height:2,channels:3,background:'#fff'} }).png().toBuffer();
      const dataUrl = `data:image/png;base64,${png.toString('base64')}`;
      const info = { version:'test',browser:'test',os:'test',screen:'320x640',mode:'browser',route:'/messages/secret?token=secret',time:'2026-01-01T00:00:00Z' };
      const created = await post(user).send({category:'bug',message:'<script>alert(1)</script>',email:'qa@example.com',attachments:[dataUrl],technicalInfo:info});
      expect(created.status).toBe(201);
      const mine = await request(app).get('/api/feedback/mine').set('Cookie',user);
      const item = mine.body.data.find((entry: {number:string}) => entry.number === created.body.number); feedbackId = item.id; attachment = item.attachments[0].id;
      expect(item.message).toBe('<script>alert(1)</script>');
      expect((await request(app).get(`/api/feedback/attachments/${attachment}`).set('Cookie',user)).status).toBe(200);
      expect((await request(app).get(`/api/feedback/attachments/${attachment}`).set('Cookie',other)).status).toBe(404);
      expect((await request(app).get(`/uploads/feedback/${attachment}`)).status).toBe(404);
      expect((await request(app).get('/api/feedback/mine').set('Cookie',other)).body.data.some((entry: {id:string}) => entry.id === feedbackId)).toBe(false);
      for (const category of ['improvement','complaint','question','other']) expect((await post().send({category,message:'Guest test',email:'guest@example.com'})).status).toBe(201);
      expect((await post().send({category:'other',message:'spam',email:'guest@example.com'})).status).toBe(429);
    },30000);
    it('restricts administration, updates status, replies and creates notifications', async () => {
      expect((await request(app).get('/api/admin/feedback').set('Cookie',user)).status).toBe(403);
      const list = await request(app).get('/api/admin/feedback?category=bug&status=new').set('Cookie',admin);
      expect(list.status).toBe(200); const item = list.body.data.find((row: {id:string}) => row.id === feedbackId); expect(item.diagnostics.route).toBe('/');
      expect((await request(app).get(`/api/admin/feedback/attachments/${attachment}`).set('Cookie',admin)).status).toBe(200);
      expect((await request(app).get(`/api/admin/feedback/attachments/${attachment}`).set('Cookie',user)).status).toBe(403);
      const day = new Date().toISOString().slice(0,10);
      expect((await request(app).get(`/api/admin/feedback?from=${day}&to=${day}`).set('Cookie',admin)).body.data.some((row: {id:string}) => row.id === feedbackId)).toBe(true);
      expect((await request(app).patch(`/api/admin/feedback/${feedbackId}`).set('Cookie',admin).set('Origin',origin).set('X-Admin-Action','1').send({status:'in_progress'})).status).toBe(200);
      const response = await adminAction(`/api/admin/feedback/${feedbackId}/replies`).send({message:'Відповідь для тесту'}); expect(response.status).toBe(201); expect(response.body.emailStatus).toBe('not_required');
      const mine = await request(app).get('/api/feedback/mine').set('Cookie',user); expect(mine.body.data.find((row: {id:string}) => row.id === feedbackId).replies[0].message).toBe('Відповідь для тесту');
      expect((await pool.query("SELECT count(*)::int AS count FROM notifications WHERE user_id=$1 AND title LIKE 'Відповідь на звернення%'", [userId])).rows[0].count).toBe(1);
      expect((await pool.query("SELECT count(*)::int AS count FROM audit_logs WHERE entity_id=$1 AND action IN ('admin.feedback.status','admin.feedback.reply')", [feedbackId])).rows[0].count).toBe(2);
      const all = await request(app).get('/api/admin/feedback').set('Cookie',admin);
      const guest = all.body.data.find((row: {user_id:string | null}) => !row.user_id);
      expect(guest).toBeTruthy(); expect((await adminAction(`/api/admin/feedback/${guest.id}/replies`).send({message:'Відповідь гостю'})).body.emailStatus).toBe('not_configured');
    },30000);
    it('paginates personal and administrative request lists', async () => {
      await pool.query("INSERT INTO feedback_requests(user_id,category,message,email) SELECT $1,'other','pagination fixture','qa@example.com' FROM generate_series(1,101)", [userId]);
      const first = await request(app).get('/api/feedback/mine?page=1').set('Cookie',user);
      const second = await request(app).get('/api/feedback/mine?page=2').set('Cookie',user);
      expect(first.body.data).toHaveLength(100); expect(first.body.hasMore).toBe(true);
      expect(second.body.data.length).toBeGreaterThan(0); expect(second.body.hasMore).toBe(false);
      expect(first.body.data.some((row: {id:string}) => second.body.data.some((other: {id:string}) => row.id === other.id))).toBe(false);
      const adminFirst = await request(app).get('/api/admin/feedback?q=pagination%20fixture&page=1').set('Cookie',admin);
      const adminSecond = await request(app).get('/api/admin/feedback?q=pagination%20fixture&page=2').set('Cookie',admin);
      expect(adminFirst.body.data).toHaveLength(100); expect(adminFirst.body.hasMore).toBe(true);
      expect(adminSecond.body.data).toHaveLength(1); expect(adminSecond.body.hasMore).toBe(false);
      expect((await request(app).get('/api/feedback/mine?page=0').set('Cookie',user)).status).toBe(400);
    },30000);
  });
} else describe.skip('feedback requires an isolated database', () => { it('requires explicit opt-in', () => {}); });
