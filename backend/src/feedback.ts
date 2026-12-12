import { Router, type RequestHandler } from 'express';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { pool } from './db/client.js';
import { optionalAuth, requireAuth } from './auth.js';
import { createSearchRateLimiter } from './search-rate-limit.js';
import { mutationProtection, requirePermission } from './admin/access.js';
import { uuid } from './admin/grants.js';

const handle = (fn: RequestHandler): RequestHandler => (req, res, next) => { Promise.resolve(fn(req, res, next)).catch(next); };
const categories = ['bug', 'improvement', 'complaint', 'question', 'other'];
const statuses = ['new', 'in_progress', 'closed'];
const privateHeaders: RequestHandler = (_req, res, next) => { res.set('Cache-Control', 'no-store'); res.set('X-Content-Type-Options', 'nosniff'); next(); };
const sendError = (res: Parameters<RequestHandler>[1], message = 'Некоректні дані звернення') => res.status(400).json({ error: 'INVALID_FEEDBACK', message });

export async function validateFeedbackImages(input: unknown): Promise<Buffer[]> {
  if (!Array.isArray(input) || input.length > 3) throw new Error('attachments');
  const output: Buffer[] = [];
  for (const value of input) {
    if (typeof value !== 'string' || value.length > 2800000) throw new Error('attachment');
    const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
    if (!match) throw new Error('format');
    const bytes = Buffer.from(match[2], 'base64');
    if (bytes.length > 2 * 1024 * 1024) throw new Error('size');
    const image = sharp(bytes, { failOn: 'warning', limitInputPixels: 16000000 });
    const metadata = await image.metadata();
    if (metadata.format !== match[1] || (metadata.pages ?? 1) !== 1) throw new Error('format');
    output.push(await image.rotate().png().toBuffer());
  }
  return output;
}
function diagnostics(value: unknown): Record<string, string> | null {
  if (value == null) return null;
  if (typeof value !== 'object' || Array.isArray(value)) throw new Error('diagnostics');
  const data = value as Record<string, unknown>;
  const fields = ['version', 'browser', 'os', 'screen', 'mode', 'route', 'time'];
  if (Object.keys(data).some(key => !fields.includes(key))) throw new Error('diagnostics');
  const result: Record<string, string> = {};
  for (const key of fields) {
    if (typeof data[key] !== 'string' || (data[key] as string).length > 120) throw new Error('diagnostics');
    result[key] = data[key] as string;
  }
  // A narrow allowlist excludes identifiers, query strings and private routes.
  if (!['/', '/map', '/products', '/my/requests'].includes(result.route)) result.route = '/';
  return result;
}

export function feedbackRouter() {
  const router = Router();
  router.use(privateHeaders);
  router.post('/', createSearchRateLimiter({ all: true, max: 5, windowMs: 600000, errorCode: 'FEEDBACK_RATE_LIMIT' }), optionalAuth, handle(async (req, res) => {
    const origin = req.get('Origin');
    if (origin !== new URL(process.env.FRONTEND_URL ?? 'http://localhost:5173').origin || req.get('X-Requested-With') !== 'XMLHttpRequest') { res.status(403).json({ error: 'CSRF_REJECTED' }); return; }
    const { category, message, email, attachments = [], technicalInfo = null } = req.body ?? {};
    const operationKey = req.get('Idempotency-Key');
    if (!operationKey || !uuid(operationKey)) { sendError(res, 'Оновіть сторінку та повторіть надсилання.'); return; }
    if (!categories.includes(category) || typeof message !== 'string' || !message.trim() || message.length > 5000 || typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { sendError(res); return; }
    let files: Buffer[], info: Record<string, string> | null;
    try { files = await validateFeedbackImages(attachments); info = diagnostics(technicalInfo); if (category !== 'bug' && info) throw new Error('diagnostics'); } catch { sendError(res, 'Перевірте скриншоти та технічну інформацію'); return; }
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      const operationHash = createHash('sha256').update(operationKey).digest();
      const payloadHash = createHash('sha256').update(JSON.stringify({category,message:message.trim(),email:email.trim(),attachments,technicalInfo})).digest();
      const result = await db.query('INSERT INTO feedback_requests(user_id,category,message,email,diagnostics,operation_hash,payload_hash) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (operation_hash) DO NOTHING RETURNING number', [req.authUser?.id ?? null, category, message.trim(), email.trim(), info, operationHash, payloadHash]);
      if (!result.rowCount) {
        const existing = await db.query('SELECT number FROM feedback_requests WHERE operation_hash=$1 AND payload_hash=$2 AND user_id IS NOT DISTINCT FROM $3::uuid', [operationHash,payloadHash,req.authUser?.id ?? null]);
        await db.query('COMMIT');
        if (!existing.rowCount) { res.status(409).json({ error:'FEEDBACK_OPERATION_CONFLICT', message:'Не вдалося повторити цю операцію.' }); return; }
        res.status(200).json({ number:existing.rows[0].number }); return;
      }
      for (const file of files) await db.query("INSERT INTO feedback_attachments(feedback_id,content_type,data) SELECT id,'image/png',$2 FROM feedback_requests WHERE number=$1", [result.rows[0].number, file]);
      await db.query('COMMIT'); res.status(201).json({ number: result.rows[0].number });
    } catch (error) { await db.query('ROLLBACK'); throw error; } finally { db.release(); }
  }));
  router.get('/mine', requireAuth, handle(async (req, res) => {
    const page = Number(req.query.page ?? 1);
    if (!Number.isSafeInteger(page) || page < 1 || page > 10000) { sendError(res); return; }
    const rows = await pool.query(`SELECT f.id,f.number,f.category,f.message,f.status,f.created_at,f.updated_at,
      COALESCE((SELECT json_agg(json_build_object('id',a.id)) FROM feedback_attachments a WHERE a.feedback_id=f.id),'[]') AS attachments,
      COALESCE((SELECT json_agg(json_build_object('message',r.message,'createdAt',r.created_at) ORDER BY r.created_at) FROM feedback_replies r WHERE r.feedback_id=f.id),'[]') AS replies
      FROM feedback_requests f WHERE f.user_id=$1 ORDER BY f.created_at DESC,f.id DESC LIMIT 101 OFFSET $2`, [req.authUser!.id,(page-1)*100]);
    res.json({ data: rows.rows.slice(0,100), hasMore: rows.rows.length > 100 });
  }));
  router.get('/mine/:id', requireAuth, handle(async (req, res) => {
    if (!uuid(req.params.id)) { res.status(404).end(); return; }
    const rows = await pool.query(`SELECT f.id,f.number,f.category,f.message,f.status,f.created_at,f.updated_at,
      COALESCE((SELECT json_agg(json_build_object('id',a.id)) FROM feedback_attachments a WHERE a.feedback_id=f.id),'[]') AS attachments,
      COALESCE((SELECT json_agg(json_build_object('message',r.message,'createdAt',r.created_at) ORDER BY r.created_at) FROM feedback_replies r WHERE r.feedback_id=f.id),'[]') AS replies
      FROM feedback_requests f WHERE f.id=$1 AND f.user_id=$2`, [req.params.id,req.authUser!.id]);
    if (!rows.rowCount) { res.status(404).end(); return; }
    res.json({ data:rows.rows[0] });
  }));
  router.get('/attachments/:id', requireAuth, handle(async (req, res) => {
    if (!uuid(req.params.id)) { res.status(404).end(); return; }
    const result = await pool.query('SELECT a.data,a.content_type FROM feedback_attachments a JOIN feedback_requests f ON f.id=a.feedback_id WHERE a.id=$1 AND f.user_id=$2', [req.params.id, req.authUser!.id]);
    if (!result.rowCount) { res.status(404).end(); return; }
    res.type(result.rows[0].content_type).send(result.rows[0].data);
  }));
  return router;
}

async function sendReply(email: string, number: string, message: string): Promise<'sent' | 'not_configured' | 'failed'> {
  if (!process.env.SMTP_HOST) return 'not_configured';
  try {
    const mailer = await import('nodemailer');
    const transport = mailer.createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT ?? 587), secure: process.env.SMTP_SECURE === 'true', auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined });
    await transport.sendMail({ from: process.env.SMTP_FROM ?? 'no-reply@navpaky.local', to: email, subject: `Відповідь на звернення №${number}`, text: message });
    return 'sent';
  } catch { return 'failed'; }
}

export function feedbackAdminRouter() {
  const router = Router(); router.use(privateHeaders);
  router.get('/', requirePermission('feedback.read'), handle(async (req, res) => {
    const { q = '', status = '', category = '', from = '', to = '' } = req.query;
    const page = Number(req.query.page ?? 1);
    if (!Number.isSafeInteger(page) || page < 1 || page > 10000 || [q,status,category,from,to].some(v => typeof v !== 'string') || String(q).length > 200 || (status && !statuses.includes(String(status))) || (category && !categories.includes(String(category))) || [from,to].some(v => v && !/^\d{4}-\d{2}-\d{2}$/.test(String(v)))) { sendError(res); return; }
    const rows = await pool.query(`SELECT f.id,f.number,f.user_id,u.username,f.email,f.category,f.message,f.diagnostics,f.status,f.created_at,f.updated_at,
      COALESCE((SELECT json_agg(json_build_object('id',a.id)) FROM feedback_attachments a WHERE a.feedback_id=f.id),'[]') AS attachments,
      COALESCE((SELECT json_agg(json_build_object('message',r.message,'emailStatus',r.email_status,'createdAt',r.created_at) ORDER BY r.created_at) FROM feedback_replies r WHERE r.feedback_id=f.id),'[]') AS replies
      FROM feedback_requests f LEFT JOIN users u ON u.id=f.user_id
      WHERE ($1='' OR f.number::text=$1 OR f.message ILIKE '%'||$1||'%') AND ($2='' OR f.status=$2) AND ($3='' OR f.category=$3)
      AND ($4='' OR f.created_at >= nullif($4,'')::date) AND ($5='' OR f.created_at < nullif($5,'')::date+interval '1 day') ORDER BY f.created_at DESC,f.id DESC LIMIT 101 OFFSET $6`, [q,status,category,from,to,(page-1)*100]);
    const count = await pool.query("SELECT count(*)::int AS count FROM feedback_requests WHERE status='new'");
    res.json({ data: rows.rows.slice(0,100), hasMore: rows.rows.length > 100, newCount: count.rows[0].count });
  }));
  router.get('/attachments/:id', requirePermission('feedback.read'), handle(async (req,res) => {
    if (!uuid(req.params.id)) { res.status(404).end(); return; }
    const result = await pool.query('SELECT data,content_type FROM feedback_attachments WHERE id=$1', [req.params.id]);
    if (!result.rowCount) { res.status(404).end(); return; }
    res.type(result.rows[0].content_type).send(result.rows[0].data);
  }));
  router.patch('/:id', requirePermission('feedback.manage'), mutationProtection, handle(async (req,res) => {
    if (!uuid(req.params.id) || !statuses.includes(req.body?.status)) { sendError(res); return; }
    const db = await pool.connect();
    try { await db.query('BEGIN'); const result = await db.query('UPDATE feedback_requests SET status=$2,updated_at=now() WHERE id=$1 RETURNING id', [req.params.id,req.body.status]);
      if (!result.rowCount) { await db.query('ROLLBACK'); res.status(404).end(); return; }
      await db.query("INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,metadata) VALUES($1,'admin.feedback.status','feedback',$2,$3::jsonb)", [req.authUser!.id,req.params.id,JSON.stringify({status:req.body.status})]);
      await db.query('COMMIT'); res.json({ ok:true });
    } catch(error) { await db.query('ROLLBACK'); throw error; } finally { db.release(); }
  }));
  router.post('/:id/replies', requirePermission('feedback.manage'), mutationProtection, handle(async (req,res) => {
    const message = req.body?.message;
    const key = req.get('Idempotency-Key');
    if (!uuid(req.params.id) || !key || !uuid(key) || typeof message !== 'string' || !message.trim() || message.length > 5000) { sendError(res); return; }
    const operationHash = createHash('sha256').update(key).digest();
    const payloadHash = createHash('sha256').update(message.trim()).digest();
    const db = await pool.connect(); let result;
    try { await db.query('BEGIN'); const item = await db.query('SELECT id,number,user_id,email FROM feedback_requests WHERE id=$1 FOR UPDATE', [req.params.id]);
      if (!item.rowCount) { await db.query('ROLLBACK'); res.status(404).end(); return; }
      const f = item.rows[0];
      const reply = await db.query('INSERT INTO feedback_replies(feedback_id,author_id,message,email_status,operation_hash,payload_hash) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT (operation_hash) DO NOTHING RETURNING id', [f.id,req.authUser!.id,message.trim(),f.user_id ? 'not_required' : 'pending',operationHash,payloadHash]);
      if (!reply.rowCount) {
        const previous = await db.query('SELECT email_status FROM feedback_replies WHERE operation_hash=$1 AND payload_hash=$2 AND feedback_id=$3 AND author_id=$4', [operationHash,payloadHash,f.id,req.authUser!.id]);
        await db.query('COMMIT');
        if (!previous.rowCount) { res.status(409).json({error:'FEEDBACK_OPERATION_CONFLICT'}); return; }
        res.json({ emailStatus:previous.rows[0].email_status }); return;
      }
      await db.query('UPDATE feedback_requests SET updated_at=now() WHERE id=$1', [f.id]);
      if (f.user_id) await db.query("INSERT INTO notifications(user_id,type,title,body,feedback_id) VALUES($1,'system',$2,$3,$4)", [f.user_id,`Відповідь на звернення №${f.number}`,'Відкрийте розділ «Мої звернення».',f.id]);
      await db.query("INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,metadata) VALUES($1,'admin.feedback.reply','feedback',$2,'{}')", [req.authUser!.id,f.id]);
      await db.query('COMMIT'); result = { ...f, replyId: reply.rows[0].id };
    } catch(error) { await db.query('ROLLBACK'); throw error; } finally { db.release(); }
    const emailStatus = result.user_id ? 'not_required' : await sendReply(result.email, result.number, message.trim());
    if (!result.user_id) await pool.query('UPDATE feedback_replies SET email_status=$2 WHERE id=$1', [result.replyId,emailStatus]);
    res.status(201).json({ emailStatus });
  }));
  return router;
}
