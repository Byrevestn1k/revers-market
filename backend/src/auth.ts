import { randomBytes, createHash } from 'node:crypto'
import bcrypt from 'bcryptjs'
import type { NextFunction, Request, RequestHandler, Response } from 'express'
import { pool } from './db/client.js'
import { normalizePhone, validateRegistration, isValidEmail, type RegistrationInput } from './validation.js'
import { createEmailVerification, emailTaken, normalizeEmail, sendVerificationEmail, verifyEmailToken } from './email-verification.js'

const SESSION_COOKIE = 'navpaky_session'
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7

export type AuthUser = { id: string; username: string; countryCode: string; phone: string; email: string | null; emailVerified: boolean; pendingEmail?: string | null }


const normalizeUsername = (username: string) => username.trim().toLowerCase()
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')
const getCookie = (request: Request) => request.headers.cookie?.match(/(?:^|; )navpaky_session=([^;]+)/)?.[1]

export const publicUser = (row: { id: string; username: string; country_code: string; phone: string; email?: string | null; email_verified?: boolean; pending_email?: string | null }): AuthUser => ({
    id: row.id,
    username: row.username,
    countryCode: row.country_code,
    phone: row.phone,
    email: row.email ?? null,
    emailVerified: Boolean(row.email_verified),
    pendingEmail: row.pending_email ?? null,
})

const setSessionCookie = (response: Response, token: string) => {
    const secure = process.env.NODE_ENV === 'production'
    response.setHeader('Set-Cookie', `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_MS / 1000}${secure ? '; Secure' : ''}`)
}

export const clearSessionCookie = (response: Response) => {
    response.setHeader('Set-Cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`)
}

export const createSession = async (userId: string, response: Response) => {
    const token = randomBytes(32).toString('base64url')
    // A new login replaces the browser cookie in all tabs. Revoke the previous
    // browser session and its device subscriptions before issuing the new one.
    const previous = response.req ? requestSessionHash(response.req) : null
    const client = await pool.connect()
    let sessionId: string
    try {
        await client.query('BEGIN')
        if (previous) {
            await client.query('DELETE FROM push_subscriptions WHERE session_hash = $1', [previous])
            await client.query('UPDATE user_sessions SET revoked_at=now() WHERE token_hash=$1 AND revoked_at IS NULL', [previous])
        }
        const session = await client.query('INSERT INTO user_sessions (user_id, token_hash, expires_at) VALUES ($1, $2, $3) RETURNING id', [userId, hashToken(token), new Date(Date.now() + SESSION_TTL_MS)])
        sessionId = session.rows[0].id
        await client.query('COMMIT')
    } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
    setSessionCookie(response, token)
    return sessionId
}

export const requestSessionHash = (request: Request) => {
    const token = getCookie(request)
    return token ? hashToken(token) : null
}

const resolveSessionUser = async (request: Request, updateActivity = true): Promise<AuthUser | null> => {
    const token = getCookie(request)
    if (!token) return null
    const result = await pool.query(
        `SELECT u.id, u.username, u.country_code, u.phone, u.email, u.email_verified, u.pending_email, s.id AS auth_session_id
         FROM user_sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now() AND (u.restricted_until IS NULL OR u.restricted_until <= now())`
        , [hashToken(token)],
    )
    if (result.rowCount) request.authSessionId = result.rows[0].auth_session_id
    if (result.rowCount && updateActivity) await pool.query("UPDATE users SET last_seen_at = now() WHERE id = $1 AND (last_seen_at IS NULL OR last_seen_at < now() - interval '5 minutes')", [result.rows[0].id])
    return result.rowCount ? publicUser(result.rows[0]) : null
}

export const requireAuth: RequestHandler = async (request, response, next: NextFunction) => {
    try {
        const user = await resolveSessionUser(request)
        if (!user) {
            response.status(401).json({ error: 'AUTH_REQUIRED', message: 'Потрібно увійти в обліковий запис' })
            return
        }
        request.authUser = user
        // Read-only access and the acceptance endpoint remain available so a
        // user can review the document before accepting it. The gate is active
        // only for editions an administrator explicitly marks as required.
        const path = request.originalUrl.split('?')[0]
        const existingObligation = (request.method === 'POST' && /^\/api\/orders\/[0-9a-f-]{36}\/(seller-confirm|complete|fail|dispute|dispute\/resolve|reviews)$/i.test(path))
            || (request.method === 'PATCH' && /^\/api\/orders\/[0-9a-f-]{36}\/status$/i.test(path))
            || (request.method === 'POST' && /^\/api\/conversations\/[0-9a-f-]{36}\/messages$/i.test(path))
            || (request.method === 'PATCH' && /^\/api\/conversations\/[0-9a-f-]{36}\/read$/i.test(path))
            || (request.method === 'DELETE' && /^\/api\/offers\/[0-9a-f-]{36}$/i.test(path))
            || (request.method === 'POST' && /^\/api\/offers\/[0-9a-f-]{36}\/reject$/i.test(path))
            || (request.method === 'POST' && path === '/api/reports')
            || (request.method === 'PATCH' && path === '/api/notifications/read')
        if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method) && !existingObligation && !/^\/api\/information\/acceptances\/[0-9a-f-]+$/i.test(path)) {
            const pending = await pool.query(`SELECT p.slug,r.id,r.number FROM information_pages p
              JOIN LATERAL (SELECT id,number,require_acceptance FROM information_page_revisions WHERE page_id=p.id AND published_at IS NOT NULL AND effective_at<=now() ORDER BY effective_at DESC,number DESC LIMIT 1) r ON true
              WHERE p.legal AND p.archived_at IS NULL AND r.require_acceptance AND NOT EXISTS
              (SELECT 1 FROM legal_document_acceptances a WHERE a.user_id=$1 AND a.revision_id=r.id) LIMIT 1`, [user.id])
            if (pending.rowCount) { response.status(403).json({ error: 'DOCUMENT_ACCEPTANCE_REQUIRED', message: 'Потрібно ознайомитися з новою редакцією документа та прийняти її.', document: pending.rows[0] }); return }
        }
        next()
    } catch (error) {
        next(error)
    }
}

export const optionalAuth: RequestHandler = async (request, _response, next: NextFunction) => {
    try {
        const user = await resolveSessionUser(request)
        if (user) request.authUser = user
        next()
    } catch (error) { next(error) }
}

export const readOnlyAuth: RequestHandler = async (request, _response, next: NextFunction) => {
    try {
        const user = await resolveSessionUser(request, false)
        if (user) request.authUser = user
        next()
    } catch (error) { next(error) }
}

declare global {
    namespace Express { interface Request { authUser?: AuthUser; authSessionId?: string } }
}

export const register = async (input: RegistrationInput, response: Response) => {
    const errors = validateRegistration(input)
    if (errors.length) return { status: 400, body: { error: 'VALIDATION_ERROR', message: 'Перевірте дані форми', fields: errors } }

    const username = input.username.trim()
    const email = input.email.trim()
    const countryCode = input.countryCode.trim().toUpperCase()
    const phone = normalizePhone(countryCode, input.phone)
    const passwordHash = await bcrypt.hash(input.password, 12)

    if (await emailTaken(email)) {
        return { status: 409, body: { error: 'EMAIL_TAKEN', message: 'Ця електронна пошта вже зареєстрована', fields: ['Введіть коректну електронну пошту'] } }
    }
    const duplicate = await pool.query('SELECT username_normalized, phone FROM users WHERE username_normalized = $1 OR phone = $2 LIMIT 1', [normalizeUsername(username), phone])
    if (duplicate.rowCount) {
        const row = duplicate.rows[0]
        if (row.username_normalized === normalizeUsername(username)) return { status: 409, body: { error: 'USERNAME_TAKEN', message: 'Цей логін уже зареєстрований', fields: ['Цей логін уже зареєстрований'] } }
        return { status: 409, body: { error: 'PHONE_TAKEN', message: 'Цей номер телефону вже зареєстрований', fields: ['Цей номер телефону вже зареєстрований'] } }
    }

    try {
        const result = await pool.query(
            `INSERT INTO users (username, username_normalized, email, email_normalized, country_code, phone, password_hash)
             VALUES ($1, $2, $3, $4, $5, $6, $7)
             RETURNING id, username, country_code, phone, email, email_verified`,
            [username, normalizeUsername(username), email, normalizeEmail(email), countryCode, phone, passwordHash],
        )
        const user = result.rows[0]
        let emailVerificationSent = false
        try {
            const token = await createEmailVerification(user.id, email)
            emailVerificationSent = await sendVerificationEmail(email, token)
        } catch (mailError) { console.error('verification email failed:', mailError) }
        const sessionId = await createSession(user.id, response)
        return { status: 201, body: { user: publicUser(user), sessionId, emailVerificationSent } }
    } catch (error: unknown) {
        if ((error as { code?: string }).code === '23505') {
            return { status: 409, body: { error: 'ACCOUNT_NOT_AVAILABLE', message: 'Не вдалося створити обліковий запис із вказаними даними' } }
        }
        throw error
    }
}

/** Логін за логіном АБО електронною поштою. */
export const login = async (usernameOrEmail: string, password: string, response: Response) => {
    const identifier = usernameOrEmail.trim()
    const byEmail = isValidEmail(identifier)
    const result = await pool.query(
        `SELECT id, username, country_code, phone, email, email_verified, password_hash
         FROM users WHERE ${byEmail ? 'email_normalized = $1' : 'username_normalized = $1'}`,
        [byEmail ? normalizeEmail(identifier) : normalizeUsername(identifier)],
    )
    const user = result.rows[0]
    if (!user || !user.password_hash || !(await bcrypt.compare(password, user.password_hash))) {
        return { status: 401, body: { error: 'INVALID_CREDENTIALS', message: 'Неправильні облікові дані' } }
    }
    const sessionId = await createSession(user.id, response)
    return { status: 200, body: { user: publicUser(user), sessionId } }
}

/** Повторна відправка листа підтвердження. */
export const resendVerification = async (user: AuthUser) => {
    const targetEmail = user.pendingEmail ?? user.email
    if (!targetEmail) return { status: 400, body: { error: 'NO_EMAIL', message: 'Електронну пошту не вказано' } }
    if (user.emailVerified) return { status: 400, body: { error: 'ALREADY_VERIFIED', message: 'Пошта вже підтверджена' } }
    try {
        const token = await createEmailVerification(user.id, targetEmail, false)
        const sent = await sendVerificationEmail(targetEmail, token)
        return { status: 200, body: { ok: true, emailVerificationSent: sent } }
    } catch { return { status: 429, body: { error: 'VERIFICATION_UNAVAILABLE', message: 'Не вдалося надіслати лист. Спробуйте через хвилину.' } } }
}

export const confirmEmail = async (token: string) => {
    if (!token) return { status: 400, body: { error: 'TOKEN_REQUIRED', message: 'Токен не вказано' } }
    const verified = await verifyEmailToken(token)
    if (!verified.ok) return { status: 400, body: { error: 'INVALID_TOKEN', message: 'Посилання недійсне або застаріле. Надішліть лист ще раз у профілі.' } }
    return { status: 200, body: { ok: true } }
}

export const logout = async (request: Request, response: Response) => {
    const token = getCookie(request)
    const expected = request.body?.expectedUserId
    const expectedSession = request.body?.expectedSessionId
    if (expected !== undefined && (typeof expected !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(expected))) return { status: 400, body: { error: 'INVALID_USER' } }
    if (expected !== undefined && (typeof expectedSession !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(expectedSession))) return { status: 400, body: { error: 'INVALID_SESSION' } }
    if (expected !== undefined && !token) return { status: 401, body: { error: 'AUTH_REQUIRED' } }
    if (token) {
        const client = await pool.connect()
        try {
            await client.query('BEGIN')
            if (expected !== undefined) {
                const active = await client.query('SELECT id,user_id FROM user_sessions WHERE token_hash=$1 AND revoked_at IS NULL AND expires_at > now()', [hashToken(token)])
                if (!active.rowCount) { await client.query('ROLLBACK'); return { status: 401, body: { error: 'AUTH_REQUIRED' } } }
                if (active.rows[0].user_id !== expected || active.rows[0].id !== expectedSession) { await client.query('ROLLBACK'); return { status: 409, body: { error: 'PUSH_ACCOUNT_CHANGED' } } }
            }
            await client.query('DELETE FROM push_subscriptions WHERE session_hash = $1', [hashToken(token)])
            const revoked = await client.query('UPDATE user_sessions SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL AND ($2::uuid IS NULL OR (user_id=$2 AND id=$3 AND expires_at > now())) RETURNING user_id', [hashToken(token), expected ?? null, expectedSession ?? null])
            if (expected !== undefined && !revoked.rowCount) { await client.query('ROLLBACK'); return { status: 401, body: { error: 'AUTH_REQUIRED' } } }
            await client.query('COMMIT')
        } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
    }
    // New clients retain the revoked cookie so a delayed response cannot clear
    // a different account's newer cookie. Old clients retain existing behavior.
    if (expected === undefined) clearSessionCookie(response)
    return { status: 204 }
}

export const authCookieName = SESSION_COOKIE
