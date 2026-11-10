import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { link, mkdir, readFile, rmdir, unlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { ExternalUrlPhotoStorage, type StoredPhoto } from '../photo-storage.js';
const enabled = Boolean(process.env.ADMIN_TEST_DATABASE_URL && process.env.ADMIN_TEST_DATABASE_URL === process.env.DATABASE_URL && new URL(process.env.DATABASE_URL!).pathname === '/admin_part2_test');
if (enabled) {
  const { createApp } = await import('../app.js');
  const { pool } = await import('../db/client.js');
  const app = createApp(), users: Record<string,string> = {}, cookies: Record<string,string> = {};
  const productStorage = new ExternalUrlPhotoStorage('products'), requestStorage = new ExternalUrlPhotoStorage('buy-requests'), offerStorage = new ExternalUrlPhotoStorage('offers');
  let product: string, buyRequest: string, deal: string, productPhoto: StoredPhoto, requestPhoto: StoredPhoto, offerPhoto: StoredPhoto;
  describe('moderated listing photos — isolated DB', () => {
    beforeAll(async () => {
      for (const role of ['buyer', 'seller', 'stranger']) {
        const suffix = randomBytes(6).toString('hex');
        const id = (await pool.query("INSERT INTO users(username,username_normalized,country_code,phone,password_hash) VALUES($1,$1,'UA',$2,'test') RETURNING id", [`photo_${suffix}`, `+380${Date.now().toString().slice(-8)}${Object.keys(users).length}`])).rows[0].id;
        users[role] = id;
        const token = randomBytes(32).toString('hex');
        await pool.query("INSERT INTO user_sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '1 day')", [id,createHash('sha256').update(token).digest('hex')]);
        cookies[role] = `navpaky_session=${token}`;
      }
      const category = (await pool.query("SELECT id FROM categories WHERE code='grains'")).rows[0].id;
      product = (await pool.query("INSERT INTO products(owner_id,category_id,title,quantity,unit,price,currency,delivery_mode,geo_zone,status) VALUES($1,$2,'Photo product',1,'kg',1,'UAH','pickup','test','active') RETURNING id", [users.seller,category])).rows[0].id;
      buyRequest = (await pool.query("INSERT INTO buy_requests(buyer_id,category_id,title,requested_quantity,unit,currency,geo_area) VALUES($1,$2,'Photo request',1,'kg','UAH','test') RETURNING id", [users.buyer,category])).rows[0].id;
      const bytes = await sharp({ create: { width: 5, height: 5, channels: 3, background: '#334455' } }).png().toBuffer();
      const dataUrl = `data:image/png;base64,${bytes.toString('base64')}`;
      productPhoto = await productStorage.store(product, { dataUrl }, 0);
      requestPhoto = await requestStorage.store(buyRequest, { dataUrl }, 0);
      offerPhoto = await offerStorage.store(`${randomUUID()}/${randomUUID()}`, { dataUrl }, 0);
      await pool.query('INSERT INTO product_photos(product_id,storage_key,url) VALUES($1,$2,$3)', [product,productPhoto.storageKey,productPhoto.url]);
      await pool.query('INSERT INTO buy_request_photos(buy_request_id,storage_key,url) VALUES($1,$2,$3)', [buyRequest,requestPhoto.storageKey,requestPhoto.url]);
      deal = (await pool.query("INSERT INTO orders(source,buy_request_id,buyer_id,seller_id,status,currency,subtotal,quantity,conditions_snapshot) VALUES('buy_request',$1,$2,$3,'selected','UAH',1,1,$4::jsonb) RETURNING id", [buyRequest,users.buyer,users.seller,JSON.stringify({photos:[{url:productPhoto.url},{url:requestPhoto.url}]})])).rows[0].id;
      await pool.query("INSERT INTO order_items(order_id,product_id,quantity,unit,unit_price,currency,product_title_snapshot) VALUES($1,$2,1,'kg',1,'UAH','Photo product')", [deal,product]);
    });
    afterAll(async () => {
      if (deal) await pool.query('DELETE FROM orders WHERE id=$1', [deal]);
      if (buyRequest) await pool.query('DELETE FROM buy_requests WHERE id=$1', [buyRequest]);
      if (product) await pool.query('DELETE FROM products WHERE id=$1', [product]);
      if (productPhoto) await productStorage.remove(productPhoto.storageKey);
      if (requestPhoto) await requestStorage.remove(requestPhoto.storageKey);
      if (offerPhoto) await offerStorage.remove(offerPhoto.storageKey);
      await pool.query('DELETE FROM users WHERE id=ANY($1::uuid[])', [Object.values(users)]);
    });
    it('checks visibility before originals and cached thumbnails and keeps participant snapshots', async () => {
      expect((await request(app).get(offerPhoto.url)).status).toBe(200);
      const etags: Record<string,string> = {};
      const thumbnailEtags: Record<string,string> = {};
      for (const photo of [productPhoto,requestPhoto]) {
        const original = await request(app).get(photo.url); expect(original.status).toBe(200); expect(original.headers['cache-control']).toMatch(/no-store/);
        etags[photo.url] = original.headers.etag;
        expect((await request(app).get(photo.url).set('Range','bytes=0-2')).status).toBe(206);
        const outOfRange = await request(app).get(photo.url).set('Range','bytes=999999-1000000');
        expect(outOfRange.status).toBe(416); expect(outOfRange.headers['content-range']).toMatch(/^bytes \*\//);
        expect((await request(app).get(photo.url).set('If-None-Match',original.headers.etag)).status).toBe(304);
        const thumbnail = await request(app).get('/api/photo-thumbnail').query({path:photo.url}); expect(thumbnail.status).toBe(200); expect(thumbnail.headers['cache-control']).toMatch(/no-store/);
        thumbnailEtags[photo.url] = thumbnail.headers.etag;
      }
      await pool.query('UPDATE products SET moderation_hidden=true WHERE id=$1', [product]);
      await pool.query('UPDATE buy_requests SET moderation_hidden=true WHERE id=$1', [buyRequest]);
      for (const photo of [productPhoto,requestPhoto]) {
        expect((await request(app).get(photo.url)).status).toBe(404);
        expect((await request(app).head(photo.url)).status).toBe(404);
        expect((await request(app).get(photo.url).set('Range','bytes=0-2')).status).toBe(404);
        expect((await request(app).get(photo.url).set('If-None-Match',etags[photo.url])).status).toBe(404);
        expect((await request(app).get(photo.url).set('Cookie', cookies.stranger)).status).toBe(404);
        expect((await request(app).get('/api/photo-thumbnail').query({path:photo.url})).status).toBe(404);
        expect((await request(app).head('/api/photo-thumbnail').query({path:photo.url})).status).toBe(404);
        expect((await request(app).get('/api/photo-thumbnail').query({path:photo.url}).set('Range','bytes=0-2')).status).toBe(404);
        expect((await request(app).get('/api/photo-thumbnail').query({path:photo.url}).set('If-None-Match',thumbnailEtags[photo.url])).status).toBe(404);
        expect((await request(app).get(photo.url.replace('/uploads/', '/uploads/%70roducts/../'))).status).toBe(404);
        expect((await request(app).get(photo.url).set('Cookie', cookies.buyer)).status).toBe(200);
        expect((await request(app).get(photo.url).set('Cookie', cookies.seller)).status).toBe(200);
        expect((await request(app).get('/api/photo-thumbnail').query({path:photo.url}).set('Cookie', cookies.buyer)).status).toBe(200);
      }
      const suffix = requestPhoto.url.slice('/uploads/buy-requests/'.length);
      const aliases = [`/uploads/BUY-RE~1/${suffix}`, `/uploads/%42UY-RE~1/${suffix}`, `/uploads%2fBUY-RE~1/${suffix}`, `/uploads%5cBUY-RE~1%5c${suffix}`, `/uploads/buy-requests%5c..%5cBUY-RE~1%5c${suffix}`, `/uploads/BUY-REQUESTS/${suffix}`];
      if (process.platform === 'win32') {
        const directory = fileURLToPath(new URL('../../uploads/buy-requests', import.meta.url));
        const escaped = directory.replace(/'/g, "''");
        const shortName = execFileSync('powershell.exe', ['-NoProfile','-Command', `$f=New-Object -ComObject Scripting.FileSystemObject; $f.GetFolder('${escaped}').ShortName`], { encoding: 'utf8' }).trim();
        console.log(`NTFS short-name: ${shortName === 'buy-requests' ? 'unavailable' : 'available'}`);
        if (shortName.toLowerCase() !== 'buy-requests') {
          const canonical = await readFile(join(directory, ...suffix.split('/')));
          const shortPath = await readFile(join(dirname(directory), shortName, ...suffix.split('/')));
          expect(shortPath.equals(canonical)).toBe(true);
          aliases.push(`/uploads/${shortName}/${suffix}`);
        }
      }
      for (const path of aliases) {
        expect((await request(app).get(path)).status).toBe(404);
        expect((await request(app).head(path)).status).toBe(404);
        expect((await request(app).get(path).set('Range','bytes=0-2')).status).toBe(404);
        expect((await request(app).get('/api/photo-thumbnail').query({path})).status).toBe(404);
      }
      expect((await request(app).get('/uploads/unknown/hidden.png')).status).toBe(404);
      const linkedRoot = fileURLToPath(new URL('../../uploads/offers', import.meta.url));
      const linkedId = randomUUID(), linkedDir = join(linkedRoot, linkedId), linkedFile = join(linkedDir, '0.png');
      await mkdir(linkedDir, { recursive: true });
      try {
        await link(join(fileURLToPath(new URL('../../uploads/buy-requests', import.meta.url)), ...suffix.split('/')), linkedFile);
        expect((await request(app).get(`/uploads/offers/${linkedId}/0.png`)).status).toBe(404);
      } finally { await unlink(linkedFile).catch(() => undefined); await rmdir(linkedDir).catch(() => undefined); }
      const direct = (await pool.query("INSERT INTO orders(source,buyer_id,seller_id,status,currency,subtotal,quantity,conditions_snapshot) VALUES('direct_product',$1,$2,'in_progress','UAH',1,1,$3::jsonb) RETURNING id", [users.stranger,users.seller,JSON.stringify({photos:[{url:productPhoto.url}]})])).rows[0].id;
      try {
        await pool.query("INSERT INTO order_items(order_id,product_id,quantity,unit,unit_price,currency,product_title_snapshot) VALUES($1,$2,1,'kg',1,'UAH','Photo product')", [direct,product]);
        expect((await request(app).get(productPhoto.url).set('Cookie', cookies.stranger)).status).toBe(200);
        expect((await request(app).get('/api/photo-thumbnail').query({path:productPhoto.url}).set('Cookie', cookies.stranger)).status).toBe(200);
      } finally { await pool.query('DELETE FROM orders WHERE id=$1', [direct]); }
      const category = (await pool.query('SELECT category_id FROM products WHERE id=$1', [product])).rows[0].category_id;
      const otherRequest = (await pool.query("INSERT INTO buy_requests(buyer_id,category_id,title,requested_quantity,unit,currency,geo_area) VALUES($1,$2,'Unrelated request',1,'kg','UAH','test') RETURNING id", [users.stranger,category])).rows[0].id;
      try {
        await pool.query("INSERT INTO orders(source,buy_request_id,buyer_id,seller_id,status,currency,subtotal,quantity,conditions_snapshot) VALUES('buy_request',$1,$2,$3,'selected','UAH',1,1,$4::jsonb)", [otherRequest,users.stranger,users.seller,JSON.stringify({photos:[{url:productPhoto.url},{url:requestPhoto.url}]})]);
        expect((await request(app).get(productPhoto.url).set('Cookie', cookies.stranger)).status).toBe(404);
        expect((await request(app).get(requestPhoto.url).set('Cookie', cookies.stranger)).status).toBe(404);
      } finally { await pool.query('DELETE FROM buy_requests WHERE id=$1', [otherRequest]); }
      const shared = (await pool.query("INSERT INTO products(owner_id,category_id,title,quantity,unit,price,currency,delivery_mode,geo_zone,status) VALUES($1,$2,'Shared photo',1,'kg',1,'UAH','pickup','test','active') RETURNING id", [users.seller,category])).rows[0].id;
      try {
        await pool.query('INSERT INTO product_photos(product_id,storage_key,url) VALUES($1,$2,$3)', [shared,productPhoto.storageKey,productPhoto.url]);
        expect((await request(app).get(productPhoto.url)).status).toBe(404);
        expect((await request(app).get('/api/photo-thumbnail').query({path:productPhoto.url})).status).toBe(404);
      } finally { await pool.query('DELETE FROM products WHERE id=$1', [shared]); }
      await pool.query('DELETE FROM product_photos WHERE product_id=$1', [product]);
      expect((await request(app).get(productPhoto.url)).status).toBe(404);
      expect((await request(app).get(productPhoto.url).set('Cookie', cookies.buyer)).status).toBe(200);
      expect((await request(app).get(productPhoto.url).set('Cookie', cookies.seller)).status).toBe(200);
      await pool.query('INSERT INTO product_photos(product_id,storage_key,url) VALUES($1,$2,$3)', [product,productPhoto.storageKey,productPhoto.url]);
      await pool.query("UPDATE products SET moderation_hidden=false,status='sold' WHERE id=$1", [product]);
      await pool.query("UPDATE buy_requests SET moderation_hidden=false,status='cancelled' WHERE id=$1", [buyRequest]);
      for (const photo of [productPhoto,requestPhoto]) expect((await request(app).get(photo.url)).status).toBe(404);
      await pool.query("UPDATE products SET status='active' WHERE id=$1", [product]);
      await pool.query("UPDATE buy_requests SET status='open' WHERE id=$1", [buyRequest]);
      for (const photo of [productPhoto,requestPhoto]) {
        expect((await request(app).get(photo.url)).status).toBe(200);
        expect((await request(app).get('/api/photo-thumbnail').query({path:photo.url})).status).toBe(200);
      }
    }, 60_000);
  });
} else describe.skip('photo moderation requires isolated DB', () => { it('requires explicit isolated DB', () => {}); });
