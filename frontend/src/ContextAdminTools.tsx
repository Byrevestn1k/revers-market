import { useEffect, useRef, useState } from 'react';
import { actionRegistry, reasonLabels } from './admin/action-registry';
import './context-admin-tools.css';

type Resource = 'products' | 'requests' | 'users';
type Session = { user: { id: string }; permissions: string[] };
type RecordDetail = { id: string; version: number; hidden?: boolean; restrictedUntil?: string | null };
const api = import.meta.env.VITE_API_URL ?? '';

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${api}${path}`, { ...init, credentials: 'include', cache: 'no-store', headers: { 'Content-Type': 'application/json', 'X-Admin-Action': '1', ...init?.headers } });
  const body = await response.json();
  if (!response.ok) throw Object.assign(new Error(body.message ?? 'Дію не виконано. Перевірте права та повторіть спробу.'), { status: response.status, code: body.error, retryAfter: Number(response.headers.get('Retry-After')) });
  return body as T;
}

export default function ContextAdminTools({ resource, id, signedIn, onUpdated }: { resource: Resource; id: string; signedIn: boolean; onUpdated?: () => void }) {
  const [session, setSession] = useState<Session | null>(null), [record, setRecord] = useState<RecordDetail | null>(null);
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [action, setAction] = useState('');
  const [accessLost, setAccessLost] = useState(false);
  const [reason, setReason] = useState(''), [until, setUntil] = useState(''), [confirm, setConfirm] = useState(false), [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null), pending = useRef<{ signature: string; key: string } | null>(null);
  const config = actionRegistry[resource];
  const readPermission = `${resource}.read`;
  useEffect(() => {
    let active = true;
    let retry: number | undefined;
    setSession(null); setRecord(null); setAccessLost(false);
    const check = () => { void call<Session>('/api/admin/session').then(value => { if (active) setSession(value); }).catch((caught: { status?: number; retryAfter?: number }) => {
      if (!active) return;
      if (caught.status === 429) retry = window.setTimeout(check, Math.min(60, Math.max(1, caught.retryAfter || 60)) * 1000);
      else setSession(null);
    }); };
    if (signedIn) check();
    return () => { active = false; if (retry !== undefined) window.clearTimeout(retry); };
  }, [signedIn, resource, id]);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (action && !element.open) element.showModal();
    if (!action && element.open) element.close();
  }, [action]);
  const refresh = async () => {
    try {
      const current = await call<Session>('/api/admin/session'); setSession(current);
      if (!current.permissions.includes(readPermission)) { setRecord(null); setAccessLost(true); return; }
      const result = await call<{ data: RecordDetail }>(`/api/admin/${resource}/${encodeURIComponent(id)}`);
      setRecord(result.data); setError('');
    } catch (caught) { setRecord(null); if ((caught as { status?: number }).status === 401 || (caught as { status?: number }).status === 403) { setAccessLost(true); setSession(null); } else setError(caught instanceof Error ? caught.message : 'Не вдалося завантажити дані'); }
  };
  if (!session?.permissions.includes(readPermission)) return accessLost ? <p role="alert">Адміністративний доступ змінився або сесія завершилася.</p> : null;
  const canAct = session.permissions.includes(config.permission) && !(resource === 'users' && session.user.id === id);
  const isRestricted = Boolean(record?.restrictedUntil && Date.parse(record.restrictedUntil) > Date.now());
  const offeredAction = resource === 'users' ? (isRestricted ? 'unrestrict' : 'restrict') : (record?.hidden ? 'restore' : 'hide');
  const targetType = resource === 'products' ? 'product' : resource === 'requests' ? 'buy_request' : 'user';
  const reportFilter = encodeURIComponent(JSON.stringify({ targetId: id, targetType }));
  const auditFilter = encodeURIComponent(JSON.stringify({ entityId: id }));
  const close = () => { if (!busy) { setAction(''); setConfirm(false); setError(''); } };
  const submit = async () => {
    if (!record || busy) return;
    const payload = { action, reason, version: record.version, ...(action === 'restrict' ? { until: new Date(until).toISOString() } : {}) };
    const signature = JSON.stringify(payload);
    if (pending.current?.signature !== signature) pending.current = { signature, key: crypto.randomUUID() };
    setBusy(true); setError('');
    try {
      await call(`/api/admin/${resource}/${encodeURIComponent(id)}/actions`, { method: 'POST', body: JSON.stringify({ ...payload, requestKey: pending.current.key }) });
      pending.current = null; setAction(''); setConfirm(false); setNotice('Рішення збережено в журналі.'); await refresh(); onUpdated?.();
    } catch (caught) {
      const problem = caught as Error & { status?: number; code?: string };
      setConfirm(false);
      if (problem.status === 409) { pending.current = null; setAction(''); await refresh(); onUpdated?.(); setError('Дані змінилися. Перевірте актуальний стан перед повторною дією.'); return; }
      setError(problem.message);
      if (problem.status === 401 || (problem.status === 403 && ['PERMISSION_DENIED', 'ADMIN_FORBIDDEN'].includes(problem.code ?? ''))) { setAccessLost(true); setSession(null); setAction(''); }
    } finally { setBusy(false); }
  };
  const validUntil = action !== 'restrict' || (Boolean(until) && Number.isFinite(Date.parse(until)) && Date.parse(until) > Date.now() && Date.parse(until) <= Date.now() + 30 * 86400000);
  return <div className="context-admin-tools">
    <details onToggle={event => { if (event.currentTarget.open) { setNotice(''); void refresh(); } }}>
      <summary>Адміністрування</summary>
      <div className="context-admin-menu">
        <a href={`/admin/${resource}/${encodeURIComponent(id)}/show`}>Відкрити в адмінпанелі</a>
        {session.permissions.includes('moderation.read') && <a href={`/admin/moderation?filter=${reportFilter}`}>Пов’язані скарги</a>}
        {session.permissions.includes('audit.read') && <a href={`/admin/audit?filter=${auditFilter}`}>Історія адміністративних дій</a>}
        {record && canAct && <button type="button" onClick={() => { setAction(offeredAction); setReason(''); setUntil(''); setError(''); setConfirm(false); }}>{config.actions[offeredAction]}</button>}
        {error && !action && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
      </div>
    </details>
    <dialog ref={dialog} onCancel={event => { event.preventDefault(); close(); }} aria-labelledby="context-admin-title">
      <h2 id="context-admin-title">{config.actions[action]}</h2>
      <p>Дію буде записано в журнал. Оберіть причину та підтвердьте рішення.</p>
      <label>Причина рішення <select value={reason} onChange={event => { setReason(event.target.value); setConfirm(false); }} required><option value="">Оберіть причину</option>{Object.entries(reasonLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      {action === 'restrict' && <label>Обмежити до (не більше 30 днів) <input type="datetime-local" value={until} onChange={event => { setUntil(event.target.value); setConfirm(false); }} /></label>}
      {error && <p role="alert">{error}</p>}
      {confirm && <p>Підтвердити: {config.actions[action]}? Причина: {reasonLabels[reason]}.</p>}
      <div className="context-admin-actions"><button type="button" disabled={busy} onClick={close}>Скасувати</button>{confirm ? <button type="button" disabled={busy} onClick={() => void submit()}>Підтвердити</button> : <button type="button" disabled={busy || !reason || !validUntil} onClick={() => setConfirm(true)}>Перевірити рішення</button>}</div>
    </dialog>
  </div>;
}
