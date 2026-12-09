import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';

if (process.env.DATABASE_URL) {
  const { createApp } = await import('./app.js');
  const { pool } = await import('./db/client.js');
  const { notifyProductSubscriptions } = await import('./product-subscriptions.js');
  describe('product subscriptions', () => {
    const app = createApp();
    const buyer = request.agent(app), seller = request.agent(app);
    const users: string[] = [];
    let categoryId: string;
    const suffix = randomUUID().replaceAll('-', '').slice(0, 10);
    beforeAll(async () => {
      vi.stubGlobal('fetch', async () => ({ ok: false, json: async () => ({}) }));
      for (const [index, agent] of [buyer, seller].entries()) {
        const username = `psub_${index}_${suffix}`;
        const response = await agent.post('/api/auth/register').send({ username, email: `${username}@example.invalid`, countryCode: 'UA', phone: `+380${index ? '67' : '50'}${String(Date.now() + index).slice(-7)}`, password: 'StrongPassword1', passwordConfirmation: 'StrongPassword1' });
        expect(response.status).toBe(201); users.push(response.body.user.id);
      }
      const categories = (await buyer.get('/api/categories')).body.categories;
      categoryId = categories.find((item: { code: string }) => item.code === 'grains').id;
    }, 30000);
    afterAll(async () => { await pool.query('DELETE FROM users WHERE id=ANY($1::uuid[])', [users]); vi.unstubAllGlobals(); });
    it('notifies buyers about matching published products and respects ownership and status', async () => {
      const created = await buyer.post('/api/product-subscriptions').send({ categoryId, criteriaMode: 'simple', countryCodes: ['UA'] });
      expect(created.status, JSON.stringify(created.body)).toBe(201);
      const id = created.body.subscription.id;
      expect((await buyer.get(`/api/product-subscriptions/${id}`)).status).toBe(200);
      expect((await seller.get(`/api/product-subscriptions/${id}`)).status).toBe(404);
      expect((await seller.patch(`/api/product-subscriptions/${id}`).send({ active: false })).status).toBe(404);
      const listing = await seller.post('/api/products').send({ categoryId, title: `Зерно ${suffix}`, description: '', quantity: 1, unit: 'kg', price: 10, currency: 'UAH', deliveryMode: 'pickup', geoZone: 'Рівне', settlementCode: 'UA56060470010041018', latitude: null, longitude: null, publicLocation: { latitude: 50.62, longitude: 26.25, settlementCode: 'UA56060470010041018', confirmCity: true }, mapLocationMode: 'pin', status: 'active' });
      expect(listing.status, JSON.stringify(listing.body)).toBe(201);
      const notifications = (await buyer.get('/api/notifications?context=buying')).body.notifications;
      expect(notifications.filter((item: { productId: string }) => item.productId === listing.body.product.id)).toHaveLength(1);
      const matches = await buyer.get(`/api/product-subscriptions/${id}/matches`);
      expect(matches.status).toBe(200);
      expect(matches.body.markers.map((item: { id: string }) => item.id)).toContain(listing.body.product.id);
      await notifyProductSubscriptions(pool, listing.body.product.id);
      expect((await buyer.get('/api/notifications?context=buying')).body.notifications.filter((item: { productId: string }) => item.productId === listing.body.product.id)).toHaveLength(1);
      const body = { categoryId, description: '', quantity: 1, unit: 'kg', price: 10, currency: 'UAH', deliveryMode: 'pickup', geoZone: 'Рівне', settlementCode: 'UA56060470010041018', latitude: null, longitude: null, publicLocation: { latitude: 50.62, longitude: 26.25, settlementCode: 'UA56060470010041018', confirmCity: true }, mapLocationMode: 'pin' };
      const draft = await seller.post('/api/products').send({ ...body, title: `Пшениця ${suffix}`, status: 'draft' });
      expect(draft.status, JSON.stringify(draft.body)).toBe(201);
      expect((await buyer.get('/api/notifications?context=buying')).body.notifications.filter((item: { productId: string }) => item.productId === draft.body.product.id)).toHaveLength(0);
      const published = await seller.patch(`/api/products/${draft.body.product.id}`).send({ status: 'active' });
      expect(published.status, JSON.stringify(published.body)).toBe(200);
      expect((await buyer.get('/api/notifications?context=buying')).body.notifications.filter((item: { productId: string }) => item.productId === draft.body.product.id)).toHaveLength(1);
      const own = await buyer.post('/api/products').send({ ...body, title: `Ячмінь ${suffix}`, status: 'active' });
      expect(own.status, JSON.stringify(own.body)).toBe(201);
      expect((await buyer.get('/api/notifications?context=buying')).body.notifications.filter((item: { productId: string }) => item.productId === own.body.product.id)).toHaveLength(0);
      expect((await buyer.patch(`/api/product-subscriptions/${id}`).send({ active: false })).status).toBe(200);
      const later = await seller.post('/api/products').send({ ...body, title: `Кукурудза ${suffix}`, status: 'active' });
      expect(later.status, JSON.stringify(later.body)).toBe(201);
      expect((await buyer.get('/api/notifications?context=buying')).body.notifications.filter((item: { productId: string }) => item.productId === later.body.product.id)).toHaveLength(0);
    }, 30000);
    it('matches a radius using only the confirmed public point and excludes distant products', async () => {
      const geography = await import('./delivery-geography.js');
      const verify = vi.spyOn(geography, 'verifiedSubscriptionCenter').mockResolvedValue(true);
      const created = await buyer.post('/api/product-subscriptions').send({ categoryId, criteriaMode: 'simple', center: { latitude: 50.62, longitude: 26.25 }, radiusKm: 5 });
      expect(created.status, JSON.stringify(created.body)).toBe(201);
      const id = created.body.subscription.id;
      verify.mockResolvedValue(false); // Existing verified centers do not depend on provider availability.
      const body = { categoryId, description: '', quantity: 1, unit: 'kg', price: 10, currency: 'UAH', deliveryMode: 'pickup', geoZone: 'Рівне', settlementCode: 'UA56060470010041018', latitude: null, longitude: null, mapLocationMode: 'pin', status: 'active' };
      const near = await seller.post('/api/products').send({ ...body, title: `Овес ${suffix}`, publicLocation: { latitude: 50.647, longitude: 26.25, settlementCode: 'UA56060470010041018', confirmCity: true } });
      const far = await seller.post('/api/products').send({ ...body, title: `Просо ${suffix}`, publicLocation: { latitude: 50.683, longitude: 26.25, settlementCode: 'UA56060470010041018', confirmCity: true } });
      expect(near.status, JSON.stringify(near.body)).toBe(201); expect(far.status, JSON.stringify(far.body)).toBe(201);
      const notifications = (await buyer.get('/api/notifications?context=buying')).body.notifications;
      expect(notifications.filter((item: { productId: string }) => item.productId === near.body.product.id)).toHaveLength(1);
      expect(notifications.filter((item: { productId: string }) => item.productId === far.body.product.id)).toHaveLength(0);
      expect(JSON.stringify(notifications)).not.toContain('50.647');
      const matches = await buyer.get(`/api/product-subscriptions/${id}/matches`);
      const ids = matches.body.markers.map((item: { id: string }) => item.id);
      expect(ids).toContain(near.body.product.id); expect(ids).not.toContain(far.body.product.id);
      expect((await buyer.patch(`/api/product-subscriptions/${id}`).send({ active: false })).status).toBe(200);
      verify.mockRestore();
    }, 30000);
  });
}
