import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, rmdir, symlink, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
const root = process.env.ADMIN_NTFS_QA_ROOT;
const database = process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL) : null;
const enabled = process.platform === 'win32' && !!root && resolve(root) === resolve(process.env.TEMP!, 'navpaky-ntfs-sol-qa') && !!database && process.env.DATABASE_URL === process.env.ADMIN_TEST_DATABASE_URL && database.hostname === '127.0.0.1' && database.port === '55434' && database.pathname === '/admin_part2_test';
if (enabled) {
  const { createApp } = await import('../app.js');
  const { pool } = await import('../db/client.js');
  describe('case-sensitive NTFS upload regression', () => {
    it('rejects a junction in a differently cased directory', async () => {
      const id=randomUUID(), alternateId=randomUUID(), base=resolve(root!), normal=join(base,'offers'), alternate=join(base,'Offers'), hidden=join(base,'buy-requests'), publicDir=join(normal,id), hiddenDir=join(hidden,id), junction=join(alternate,id), canonicalJunction=join(normal,alternateId);
      const users: string[] = [];
      try {
        await mkdir(publicDir,{recursive:true}); await mkdir(hiddenDir,{recursive:true}); await mkdir(alternate,{recursive:true});
        await writeFile(join(publicDir,'0.png'), Buffer.from([1,2,3,4]));
        await writeFile(join(hiddenDir,'0.png'), Buffer.from([5,6,7,8]));
        await symlink(hiddenDir,junction,'junction');
        expect(await readFile(join(junction,'0.png'))).toEqual(Buffer.from([5,6,7,8]));
        const app=createApp({uploadsRoot:base});
        const tokens: string[] = [];
        for (let n=0;n<2;n++) {
          const suffix=randomBytes(6).toString('hex');
          const userId=(await pool.query("INSERT INTO users(username,username_normalized,country_code,phone,password_hash) VALUES($1,$1,'UA',$2,'test') RETURNING id",[`ntfs_${suffix}`,`+380${Date.now().toString().slice(-8)}${n}`])).rows[0].id;
          users.push(userId); const token=randomBytes(32).toString('hex'); tokens.push(token);
          await pool.query("INSERT INTO user_sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '1 day')",[userId,createHash('sha256').update(token).digest('hex')]);
        }
        const category=(await pool.query("SELECT id FROM categories WHERE code='grains'")).rows[0].id;
        await pool.query("INSERT INTO buy_requests(id,buyer_id,category_id,title,requested_quantity,unit,currency,geo_area,moderation_hidden) VALUES($1,$2,$3,'Hidden NTFS request',1,'kg','UAH','test',true)",[id,users[0],category]);
        await pool.query("INSERT INTO offers(id,buy_request_id,seller_id,offered_quantity,unit,unit_price,currency,delivery) VALUES($1,$1,$2,1,'kg',1,'UAH','test')",[id,users[1]]);
        await pool.query('INSERT INTO offer_photos(offer_id,storage_key,url) VALUES($1,$2,$3)',[id,`${id}/0.png`,`/uploads/offers/${id}/0.png`]);
        expect((await request(app).get(`/uploads/offers/${id}/0.png`).set('Cookie',`navpaky_session=${tokens[0]}`)).body).toEqual(Buffer.from([1,2,3,4]));
        expect((await request(app).get(`/uploads/offers/${id}/0.png`).set('Cookie',`navpaky_session=${tokens[0]}`).set('Range','bytes=999-1000')).status).toBe(416);
        await pool.query('INSERT INTO buy_request_photos(buy_request_id,storage_key,url) VALUES($1,$2,$3)',[id,`${id}/0.png`,`/uploads/buy-requests/${id}/0.png`]);
        expect((await request(app).get(`/uploads/buy-requests/${id}/0.png`)).status).toBe(404);
        expect((await request(app).get(`/uploads/buy-requests/${id}/0.png`).set('Cookie',`navpaky_session=${tokens[0]}`)).status).toBe(200);
        const result=await request(app).get(`/uploads/Offers/${id}/0.png`);
        const range=await request(app).get(`/uploads/Offers/${id}/0.png`).set('Range','bytes=0-1');
        console.log(`NTFS fixed status=${result.status} range=${range.status}`);
        expect(result.status).toBe(404); expect(range.status).toBe(404);
        expect((await request(app).head(`/uploads/Offers/${id}/0.png`)).status).toBe(404);
        expect((await request(app).get(`/uploads/Offers/${id}/0.png`).set('Cookie',`navpaky_session=${tokens[1]}`)).status).toBe(404);
        expect((await request(app).head(`/uploads/Offers/${id}/0.png`).set('Cookie',`navpaky_session=${tokens[1]}`)).status).toBe(404);
        expect((await request(app).get(`/uploads/Offers/${id}/0.png`).set('Cookie',`navpaky_session=${tokens[1]}`).set('Range','bytes=0-1')).status).toBe(404);
        expect((await request(app).get('/api/photo-thumbnail').query({path:`/uploads/Offers/${id}/0.png`})).status).toBe(404);
        await symlink(hiddenDir,canonicalJunction,'junction');
        for (const method of ['get','head'] as const) expect((await request(app)[method](`/uploads/offers/${alternateId}/0.png`)).status).toBe(404);
        expect((await request(app).get(`/uploads/offers/${alternateId}/0.png`).set('Range','bytes=0-1')).status).toBe(404);
        expect((await request(app).get(`/uploads/unknown/${id}/0.png`)).status).toBe(404);
      } finally {
        await pool.query('DELETE FROM buy_requests WHERE id=$1',[id]);
        if(users.length) await pool.query('DELETE FROM users WHERE id=ANY($1::uuid[])',[users]);
        await rmdir(junction).catch(()=>undefined);
        await rmdir(canonicalJunction).catch(()=>undefined);
        await unlink(join(publicDir,'0.png')).catch(()=>undefined); await unlink(join(hiddenDir,'0.png')).catch(()=>undefined);
        await rmdir(publicDir).catch(()=>undefined); await rmdir(hiddenDir).catch(()=>undefined);
        await rmdir(normal).catch(()=>undefined); await rmdir(alternate).catch(()=>undefined); await rmdir(hidden).catch(()=>undefined);
      }
    },60_000);
  });
} else describe.skip('case-sensitive NTFS regression requires explicit isolated setup', () => { it('requires Windows, isolated DB and test root', () => {}); });
