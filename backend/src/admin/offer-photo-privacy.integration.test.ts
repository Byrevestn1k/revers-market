import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { ExternalUrlPhotoStorage, type StoredPhoto } from '../photo-storage.js';

function withGpsExif(jpeg: Buffer): Buffer {
  const tiff = Buffer.alloc(80);
  tiff.write('II', 0); tiff.writeUInt16LE(42, 2); tiff.writeUInt32LE(8, 4);
  tiff.writeUInt16LE(1, 8); tiff.writeUInt16LE(0x8825, 10); tiff.writeUInt16LE(4, 12);
  tiff.writeUInt32LE(1, 14); tiff.writeUInt32LE(26, 18);
  tiff.writeUInt16LE(2, 26); tiff.writeUInt16LE(1, 28); tiff.writeUInt16LE(2, 30);
  tiff.writeUInt32LE(2, 32); tiff.write('N', 36);
  tiff.writeUInt16LE(2, 40); tiff.writeUInt16LE(5, 42); tiff.writeUInt32LE(3, 44); tiff.writeUInt32LE(56, 48);
  for (const [i, value] of [50, 30, 0].entries()) { tiff.writeUInt32LE(value, 56 + 8 * i); tiff.writeUInt32LE(1, 60 + 8 * i); }
  const exif = Buffer.concat([Buffer.from('Exif\0\0'), tiff]);
  const marker = Buffer.alloc(4); marker.writeUInt16BE(0xffe1, 0); marker.writeUInt16BE(exif.length + 2, 2);
  return Buffer.concat([jpeg.subarray(0, 2), marker, exif, jpeg.subarray(2)]);
}

const db = process.env.DATABASE_URL;
const enabled = Boolean(db && process.env.OFFER_PHOTO_TEST_DATABASE_URL === db && new URL(db).port === '55433' && new URL(db).pathname === '/navpaky_admin_integration_20261110');
if (enabled) {
  const { createApp } = await import('../app.js');
  const { pool } = await import('../db/client.js');
  const app = createApp(), users: string[] = [], cookies: string[] = [];
  const storage = new ExternalUrlPhotoStorage('offers');
  const productStorage = new ExternalUrlPhotoStorage('products'), requestStorage = new ExternalUrlPhotoStorage('buy-requests');
  let buyRequest = '', product = '', offer = '', order = '', photo: StoredPhoto, productPhoto: StoredPhoto, requestPhoto: StoredPhoto;
  describe('seller offer photo privacy on isolated database', () => {
    beforeAll(async () => {
      for (let i = 0; i < 3; i++) {
        const suffix = randomBytes(8).toString('hex');
        const id = (await pool.query("INSERT INTO users(username,username_normalized,country_code,phone,password_hash) VALUES($1,$1,'UA',$2,'test') RETURNING id", [`photo_${suffix}`, `+380${randomBytes(4).readUInt32BE().toString().padStart(10, '0').slice(-9)}`])).rows[0].id;
        users.push(id);
        const token = randomBytes(32).toString('hex');
        await pool.query("INSERT INTO user_sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '1 day')", [id, createHash('sha256').update(token).digest('hex')]);
        cookies.push(`navpaky_session=${token}`);
      }
      const category = (await pool.query("SELECT id FROM categories WHERE code='grains'")).rows[0].id;
      buyRequest = (await pool.query("INSERT INTO buy_requests(buyer_id,category_id,title,requested_quantity,unit,currency,geo_area) VALUES($1,$2,'Photo privacy test',1,'kg','UAH','test') RETURNING id", [users[0], category])).rows[0].id;
      offer = (await pool.query("INSERT INTO offers(buy_request_id,seller_id,offered_quantity,unit,unit_price,currency,delivery) VALUES($1,$2,1,'kg',1,'UAH','test') RETURNING id", [buyRequest, users[1]])).rows[0].id;
      const image = withGpsExif(await sharp({ create: { width: 5, height: 5, channels: 3, background: '#334455' } }).jpeg().toBuffer());
      expect((await sharp(image).metadata()).exif).toBeDefined();
      photo = await storage.store(`${offer}/${randomUUID()}`, { dataUrl: `data:image/jpeg;base64,${image.toString('base64')}` }, 0);
      product = (await pool.query("INSERT INTO products(owner_id,category_id,title,quantity,unit,price,currency,delivery_mode,geo_zone,status) VALUES($1,$2,'Photo test',1,'kg',1,'UAH','pickup','test','active') RETURNING id", [users[1], category])).rows[0].id;
      productPhoto = await productStorage.store(product, { dataUrl: `data:image/jpeg;base64,${image.toString('base64')}` }, 0);
      requestPhoto = await requestStorage.store(buyRequest, { dataUrl: `data:image/jpeg;base64,${image.toString('base64')}` }, 0);
      await pool.query('INSERT INTO product_photos(product_id,storage_key,url) VALUES($1,$2,$3)', [product, productPhoto.storageKey, productPhoto.url]);
      await pool.query('INSERT INTO buy_request_photos(buy_request_id,storage_key,url) VALUES($1,$2,$3)', [buyRequest, requestPhoto.storageKey, requestPhoto.url]);
      await pool.query('INSERT INTO offer_photos(offer_id,storage_key,url) VALUES($1,$2,$3)', [offer, photo.storageKey, photo.url]);
      order = (await pool.query("INSERT INTO orders(source,buy_request_id,offer_id,buyer_id,seller_id,status,currency,subtotal,quantity,conditions_snapshot) VALUES('buy_request',$1,$2,$3,$4,'selected','UAH',1,1,$5::jsonb) RETURNING id", [buyRequest, offer, users[0], users[1], JSON.stringify({ photos: [{ url: photo.url }] })])).rows[0].id;
    });
    afterAll(async () => {
      if (order) await pool.query('DELETE FROM orders WHERE id=$1', [order]);
      if (buyRequest) await pool.query('DELETE FROM buy_requests WHERE id=$1', [buyRequest]);
      if (product) await pool.query('DELETE FROM products WHERE id=$1', [product]);
      if (photo) await storage.remove(photo.storageKey);
      if (productPhoto) await productStorage.remove(productPhoto.storageKey);
      if (requestPhoto) await requestStorage.remove(requestPhoto.storageKey);
      if (users.length) await pool.query('DELETE FROM users WHERE id=ANY($1::uuid[])', [users]);
      await pool.end();
    });
    it('authorizes originals and cached thumbnails before conditional and range responses', async () => {
      const original = await request(app).get(photo.url).set('Cookie', cookies[1]);
      expect(original.status).toBe(200); expect(original.headers['cache-control']).toMatch(/no-store/);
      expect((await sharp(original.body).metadata()).exif).toBeUndefined();
      for (const publicPhoto of [productPhoto, requestPhoto]) {
        const result = await request(app).get(publicPhoto.url);
        expect(result.status).toBe(200);
        expect((await sharp(result.body).metadata()).exif).toBeUndefined();
      }
      expect((await request(app).get(photo.url).set('Cookie', cookies[0])).status).toBe(200);
      expect((await request(app).head(photo.url).set('Cookie', cookies[0])).status).toBe(200);
      expect((await request(app).get(photo.url).set('Cookie', cookies[0]).set('If-None-Match', original.headers.etag)).status).toBe(304);
      expect((await request(app).get(photo.url).set('Cookie', cookies[0]).set('Range', 'bytes=0-2')).status).toBe(206);
      const thumb = await request(app).get('/api/photo-thumbnail').query({ path: photo.url }).set('Cookie', cookies[0]);
      expect(thumb.status).toBe(200); expect(thumb.headers['cache-control']).toMatch(/no-store/);
      for (const cookie of ['', cookies[2]]) {
        for (const method of ['get', 'head'] as const) {
          expect((await request(app)[method](photo.url).set('Cookie', cookie).set('Range', 'bytes=0-2').set('If-None-Match', original.headers.etag)).status).toBe(404);
          expect((await request(app)[method]('/api/photo-thumbnail').query({ path: photo.url }).set('Cookie', cookie).set('If-None-Match', thumb.headers.etag)).status).toBe(404);
        }
      }
      const suffix = photo.url.slice('/uploads/offers/'.length);
      for (const alias of [`/uploads/Offers/${suffix}`, `/uploads%2foffers/${suffix}`, `/uploads/offers%5c${suffix}`, `/uploads/OFFERS~1/${suffix}`]) {
        expect((await request(app).get(alias).set('Cookie', cookies[2])).status).toBe(404);
      }
      await pool.query('DELETE FROM offer_photos WHERE offer_id=$1', [offer]);
      expect((await request(app).get(photo.url).set('Cookie', cookies[0])).status).toBe(200);
      expect((await request(app).get(photo.url).set('Cookie', cookies[1])).status).toBe(200);
      expect((await request(app).get(photo.url).set('Cookie', cookies[2])).status).toBe(404);
    }, 60000);
  });
} else describe.skip('offer photo privacy requires isolated database', () => { it('requires explicit isolated database', () => {}); });
