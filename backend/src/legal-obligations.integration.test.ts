import { afterAll, describe, expect, it } from 'vitest';
import { randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';

const enabled = !!process.env.LEGAL_TEST_DATABASE_URL && process.env.LEGAL_TEST_DATABASE_URL === process.env.DATABASE_URL;
if (enabled) {
  const { createApp } = await import('./app.js'); const { pool } = await import('./db/client.js');
  const app = createApp(); const origin = process.env.FRONTEND_URL ?? 'http://localhost:5173';
  const buyer = request.agent(app), seller = request.agent(app);
  describe('legal acceptance and existing obligations on isolated PostgreSQL', () => {
    afterAll(async () => { await pool.end(); });
    it('permits existing deal communication, completion and reviews while blocking new transactions', async () => {
      const password = `Qa1${randomBytes(24).toString('hex')}`;
      for (const [index,agent] of [buyer,seller].entries()) {
        const suffix = randomUUID().replaceAll('-','').slice(0,12);
        const registered = await agent.post('/api/auth/register').send({ username:`legal_qa_${suffix}`,email:`legal_${suffix}@example.com`,countryCode:'UA',phone:`+380${String(Math.floor(Math.random()*1e9)).padStart(9,'0')}`,password,passwordConfirmation:password });
        expect(registered.status, JSON.stringify(registered.body)).toBe(201);
      }
      const categoryId = (await buyer.get('/api/categories')).body.categories.find((entry: {code:string}) => entry.code === 'grains').id;
      const product = await seller.post('/api/products').send({categoryId,title:'Навчальний товар',description:'',quantity:5,unit:'kg',price:145,currency:'UAH',deliveryMode:'pickup',geoZone:'Київська область',status:'active',photos:[]});
      expect(product.status, JSON.stringify(product.body)).toBe(201); const productId = product.body.product.id;
      const wanted = await buyer.post('/api/buy-requests').send({categoryId,title:'Навчальний запит',description:'',delivery:'no',minPrice:0,maxPrice:150,quantity:5,unit:'kg',currency:'UAH',geoArea:'Київська область',fulfillmentMode:'multiple_sellers'});
      expect(wanted.status, JSON.stringify(wanted.body)).toBe(201); const requestId = wanted.body.buyRequest.id;
      const offer = await seller.post(`/api/buy-requests/${requestId}/offers`).send({requestKey:randomUUID(),productId,quantity:5,unit:'kg',price:145,currency:'UAH',delivery:'Самовивіз'});
      expect(offer.status, JSON.stringify(offer.body)).toBe(201); const offerId = offer.body.offer.id;
      const revision = (await pool.query('SELECT xmin::text AS revision FROM offers WHERE id=$1',[offerId])).rows[0].revision;
      const selected = await buyer.post(`/api/offers/${offerId}/accept`).send({expectedRevision:revision,quantity:5,selectionKey:randomUUID()});
      expect(selected.status, JSON.stringify(selected.body)).toBe(201); const orderId = selected.body.order.id;
      const chat = await buyer.get(`/api/orders/${orderId}/conversation`); expect(chat.status).toBe(200); const conversationId = chat.body.conversation.id;
      const page = await pool.query("INSERT INTO information_pages(slug,legal) VALUES($1,true) RETURNING id", [`qa-obligations-${randomUUID()}`]);
      const doc = await pool.query("INSERT INTO information_page_revisions(page_id,number,title,content,published_at,effective_at,require_acceptance) VALUES($1,1,'Навчальний документ','[]',now(),now(),true) RETURNING id", [page.rows[0].id]);
      const docId = doc.rows[0].id;
      const guest = request.agent(app); const suffix = randomUUID().replaceAll('-','').slice(0,12);
      expect((await guest.post('/api/auth/register').send({ username:`legal_new_${suffix}`,email:`legal_new_${suffix}@example.com`,countryCode:'UA',phone:`+380${String(Math.floor(Math.random()*1e9)).padStart(9,'0')}`,password,passwordConfirmation:password })).status).toBe(201);
      expect((await guest.post('/api/auth/logout')).status).toBe(204);
      expect((await guest.post('/api/auth/login').send({username:`legal_new_${suffix}`,password})).status).toBe(200);
      expect((await guest.get('/api/information/acceptances')).status).toBe(200);
      expect((await guest.post('/api/feedback').set('Origin',origin).set('X-Requested-With','XMLHttpRequest').set('Idempotency-Key',randomUUID()).send({category:'question',message:'Тестове звернення',email:'qa@example.com'})).status).toBe(201);
      expect((await seller.post('/api/products').send({})).body.error).toBe('DOCUMENT_ACCEPTANCE_REQUIRED');
      expect((await buyer.post('/api/buy-requests').send({})).body.error).toBe('DOCUMENT_ACCEPTANCE_REQUIRED');
      expect((await seller.patch(`/api/products/${productId}`).send({title:'Редагування'})).body.error).toBe('DOCUMENT_ACCEPTANCE_REQUIRED');
      expect((await buyer.patch(`/api/buy-requests/${requestId}`).send({title:'Редагування'})).body.error).toBe('DOCUMENT_ACCEPTANCE_REQUIRED');
      expect((await seller.post(`/api/buy-requests/${requestId}/offers`).send({})).body.error).toBe('DOCUMENT_ACCEPTANCE_REQUIRED');
      expect((await buyer.post(`/api/offers/${offerId}/accept`).send({})).body.error).toBe('DOCUMENT_ACCEPTANCE_REQUIRED');
      expect((await buyer.post(`/api/offers/${offerId}/reject`)).body.error).not.toBe('DOCUMENT_ACCEPTANCE_REQUIRED');
      expect((await seller.delete(`/api/offers/${offerId}`)).body.error).not.toBe('DOCUMENT_ACCEPTANCE_REQUIRED');
      expect((await guest.post('/api/reports').send({})).body.error).not.toBe('DOCUMENT_ACCEPTANCE_REQUIRED');
      expect((await buyer.post(`/api/conversations/${conversationId}/messages`).send({body:'Навчальне повідомлення',requestKey:randomUUID()})).status).toBe(201);
      expect((await seller.post(`/api/orders/${orderId}/seller-confirm`)).status).toBe(200);
      expect((await buyer.post(`/api/orders/${orderId}/complete`).send({actualQuantity:5})).status).toBe(200);
      expect((await seller.post(`/api/orders/${orderId}/complete`)).status).toBe(200);
      expect((await buyer.post(`/api/orders/${orderId}/reviews`).send({rating:12})).status).toBe(201);
      expect((await seller.post(`/api/orders/${orderId}/reviews`).send({rating:10})).status).toBe(201);
      for (const agent of [buyer,seller]) expect((await agent.post(`/api/information/acceptances/${docId}`).set('Origin',origin).set('X-Requested-With','XMLHttpRequest')).status).toBe(201);
      const allowed = await seller.patch(`/api/products/${productId}`).send({title:'Після прийняття'});
      expect(allowed.body.error).not.toBe('DOCUMENT_ACCEPTANCE_REQUIRED');
      const nextProduct = await seller.post('/api/products').send({categoryId,title:'Другий навчальний товар',description:'',quantity:5,unit:'kg',price:145,currency:'UAH',deliveryMode:'pickup',geoZone:'Київська область',status:'active',photos:[]});
      expect(nextProduct.status,JSON.stringify(nextProduct.body)).toBe(201);
      expect((await seller.patch(`/api/products/${nextProduct.body.product.id}`).send({title:'Оновлений навчальний товар'})).status).toBe(200);
      const nextRequest = await buyer.post('/api/buy-requests').send({categoryId,title:'Другий навчальний запит',description:'',delivery:'no',minPrice:0,maxPrice:150,quantity:5,unit:'kg',currency:'UAH',geoArea:'Київська область',fulfillmentMode:'multiple_sellers'});
      expect(nextRequest.status,JSON.stringify(nextRequest.body)).toBe(201);
      expect((await buyer.patch(`/api/buy-requests/${nextRequest.body.buyRequest.id}`).send({title:'Оновлений навчальний запит'})).status).toBe(200);
      const nextOffer = await seller.post(`/api/buy-requests/${nextRequest.body.buyRequest.id}/offers`).send({requestKey:randomUUID(),productId:nextProduct.body.product.id,quantity:5,unit:'kg',price:145,currency:'UAH',delivery:'Самовивіз'});
      expect(nextOffer.status,JSON.stringify(nextOffer.body)).toBe(201);
      const nextRevision = (await pool.query('SELECT xmin::text AS revision FROM offers WHERE id=$1',[nextOffer.body.offer.id])).rows[0].revision;
      expect((await buyer.post(`/api/offers/${nextOffer.body.offer.id}/accept`).send({expectedRevision:nextRevision,quantity:5,selectionKey:randomUUID()})).status).toBe(201);
    },90000);
  });
} else describe.skip('legal obligations require an isolated database', () => { it('requires explicit opt-in', () => {}); });
