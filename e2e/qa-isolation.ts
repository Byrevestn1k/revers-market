import type { APIRequestContext } from '@playwright/test'
import { Client } from 'pg'

export async function verifyQaIsolation(request: APIRequestContext) {
    const url = new URL(process.env.DATABASE_URL ?? '')
    if (url.hostname !== '127.0.0.1' || url.port !== '55443' || url.pathname !== '/step36_redesign_qa' || process.env.E2E_BASE_URL !== 'http://127.0.0.1:5181' || !process.env.STEP36_QA_SYSTEM_ID || !process.env.STEP36_QA_NONCE) throw new Error('Unsafe QA test environment')
    const db = new Client({ connectionString: url.toString() })
    await db.connect()
    try {
        const actual = (await db.query<{ db: string; id: string; user: string }>("SELECT current_database() db, current_user AS \"user\", system_identifier::text id FROM pg_control_system()")).rows[0]
        const response = await request.get('/api/__qa_identity')
        if (!response.ok()) throw new Error('The browser proxy does not reach the guarded QA API')
        const api = await response.json()
        if (actual.db !== 'step36_redesign_qa' || actual.user !== 'step36qa' || actual.id !== process.env.STEP36_QA_SYSTEM_ID || api.db !== actual.db || api.user !== actual.user || api.id !== actual.id || api.nonce !== process.env.STEP36_QA_NONCE || api.environment !== 'test') throw new Error('Test and API database identities do not match')
    } finally { await db.end() }
}
