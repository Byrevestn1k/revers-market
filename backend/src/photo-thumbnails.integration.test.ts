import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import request from 'supertest'
import sharp from 'sharp'
import { ExternalUrlPhotoStorage } from './photo-storage.js'

if (process.env.DATABASE_URL) {
    const { createApp } = await import('./app.js')
    const { pool } = await import('./db/client.js')

    describe('photo thumbnails', () => {
        it('serves a burst of distinct thumbnails without dropping normal requests', async () => {
            const storage = new ExternalUrlPhotoStorage('products')
            const photos: { storageKey: string; url: string }[] = []
            const id = randomUUID()
            const suffix = randomUUID().replaceAll('-', '').slice(0, 12)
            const user = (await pool.query("INSERT INTO users(username,username_normalized,country_code,phone,password_hash) VALUES($1,$1,'UA',$2,'test') RETURNING id", [`thumb_${suffix}`, `+380${Date.now().toString().slice(-9)}`])).rows[0].id
            const category = (await pool.query("SELECT id FROM categories WHERE code='grains'")).rows[0].id
            const bytes = await sharp({ create: { width: 640, height: 480, channels: 3, background: '#b7c3d1' } }).png().toBuffer()
            try {
                await pool.query("INSERT INTO products(id,owner_id,category_id,title,quantity,unit,price,currency,delivery_mode,geo_zone,status) VALUES($1,$2,$3,'Thumbnail test',1,'kg',1,'UAH','pickup','test','active')", [id,user,category])
                for (let index = 0; index < 12; index++) {
                    const photo = await storage.store(id, { dataUrl: `data:image/png;base64,${bytes.toString('base64')}` }, index)
                    photos.push(photo)
                    await pool.query('INSERT INTO product_photos(product_id,storage_key,url,sort_order) VALUES($1,$2,$3,$4)', [id,photo.storageKey,photo.url,index])
                }
                const app = createApp()
                const responses = await Promise.all(photos.map(photo => request(app).get('/api/photo-thumbnail').query({ path: photo.url })))
                expect(responses.map(response => response.status)).toEqual(Array(12).fill(200))
                for (const response of responses) {
                    expect(response.headers['content-type']).toMatch(/^image\/webp/)
                    expect((await sharp(response.body).metadata()).width).toBeLessThanOrEqual(320)
                }
                expect((await request(app).get('/api/photo-thumbnail').query({ path: '/uploads/products/../../.env' })).status).toBe(404)
            } finally {
                for (const photo of photos) await storage.remove(photo.storageKey)
                await pool.query('DELETE FROM products WHERE id=$1', [id])
                await pool.query('DELETE FROM users WHERE id=$1', [user])
            }
        }, 60_000)
    })
} else {
    describe.skip('photo thumbnails (requires DATABASE_URL)', () => {
        it('serves thumbnails', () => {})
    })
}
