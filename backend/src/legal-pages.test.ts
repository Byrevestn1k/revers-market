import { describe, expect, it, vi } from 'vitest'
import request from 'supertest'

const db = vi.hoisted(() => ({ query: vi.fn(), connect: vi.fn() }))
vi.mock('./db/client.js', () => ({ pool: db, checkDatabase: vi.fn() }))
import { createApp } from './app.js'

describe('public legal entry routes', () => {
  it.each(['about', 'terms', 'privacy', 'cookies', 'listing-rules', 'prohibited', 'safety', 'contacts'])('serves %s without authentication or database access', async slug => {
    const response = await request(createApp()).get(`/legal/${slug}`)
    expect(response.status).toBe(200)
    expect(response.headers['content-type']).toContain('text/html')
    expect(response.headers['cache-control']).toBe('no-store')
    expect(response.headers['x-robots-tag']).toBe('noindex, nofollow')
    expect(db.query).not.toHaveBeenCalled()
    expect(db.connect).not.toHaveBeenCalled()
  })
})
