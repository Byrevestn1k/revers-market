// Test-only API wrapper. Never start a writable API until the database has been identified.
import express from 'express'
import { pool } from '../backend/src/db/client.js'
import { createApp } from '../backend/src/app.js'

const url = new URL(process.env.DATABASE_URL ?? '')
if (url.hostname !== '127.0.0.1' || url.port !== '55443' || url.pathname !== '/step36_redesign_qa' || !process.env.STEP36_QA_SYSTEM_ID || !process.env.STEP36_QA_NONCE || process.env.NODE_ENV !== 'test') throw new Error('QA environment mismatch')
void (async () => {
    const identity = await pool.query<{ db: string; id: string; user: string }>("SELECT current_database() db, current_user AS \"user\", system_identifier::text id FROM pg_control_system()")
    if (identity.rows[0]?.db !== 'step36_redesign_qa' || identity.rows[0]?.user !== 'step36qa' || identity.rows[0]?.id !== process.env.STEP36_QA_SYSTEM_ID) throw new Error('Connected database is not the isolated QA database')
    const wrapper = express()
    wrapper.get('/api/__qa_identity', (_req, res) => res.json({ ...identity.rows[0], nonce: process.env.STEP36_QA_NONCE, environment: process.env.NODE_ENV }))
    wrapper.use(createApp())
    wrapper.listen(3101, '127.0.0.1', () => console.log('Isolated QA API listening on 127.0.0.1:3101'))
})().catch(error => { console.error(error); process.exit(1) })
