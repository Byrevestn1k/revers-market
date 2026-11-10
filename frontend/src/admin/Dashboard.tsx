import { useEffect, useRef, useState } from 'react';
import { usePermissions, Title } from 'react-admin';
import { Alert, Box, Button, Card, CardContent, TextField, Typography, MenuItem } from '@mui/material';
import * as echarts from 'echarts/core';
import { LineChart, BarChart } from 'echarts/charts';
import { GridComponent, TooltipComponent, LegendComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { adminDownload, adminRequest } from './api';
echarts.use([LineChart, BarChart, GridComponent, TooltipComponent, LegendComponent, CanvasRenderer]);
type Report = { period: { from: string; to: string }; categoryId: string | null; metrics: { id: string; label: string; value: number | null; unit?: string; description: string }[]; series: { date: string; users: number; products: number; requests: number; offers: number; deals: number }[]; generatedAt: string };
type CategoryRow = { category: string; products: number; requests: number; unanswered: number; answered: number; withDeal: number; sellers: number; responseRate: number | null; dealRate: number | null; daily: { date: string; products: number; requests: number }[] };
type Comparison = { period: { from: string; to: string }; categoryId: string | null; previousPeriod: { from: string; to: string }; metrics: { id: string; label: string; unit?: string; current: number | null; previous: number | null; change: number | null; percentChange: number | null }[] };
type Subscriptions = { period: { from: string; to: string }; categoryId: string | null; created: number; currentlyActive: number; generatedAt: string };
const today = () => new Date().toISOString().slice(0, 10);
const monthAgo = () => new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
function Chart({ report, type }: { report: Report; type: 'line' | 'bar' }) {
  const element = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!element.current) return;
    const chart = echarts.init(element.current);
    const series = [{ key: 'users', label: 'Реєстрації' }, { key: 'products', label: 'Товари' }, { key: 'requests', label: 'Запити' }, { key: 'offers', label: 'Пропозиції' }, { key: 'deals', label: 'Угоди' }] as const;
    chart.setOption({ animation: false, tooltip: { trigger: 'axis', renderMode: 'richText' }, legend: { bottom: 0, type: 'scroll' }, grid: { left: 42, right: 12, top: 20, bottom: 80 }, xAxis: { type: 'category', data: report.series.map(row => row.date.slice(0, 10)) }, yAxis: { type: 'value', minInterval: 1 }, series: series.map(s => ({ name: s.label, type, data: report.series.map(row => row[s.key]), smooth: false })) });
    const observer = new ResizeObserver(() => chart.resize()); observer.observe(element.current);
    return () => { observer.disconnect(); chart.dispose(); };
  }, [report, type]);
  return <div ref={element} role="img" aria-label="Щоденна кількість створених записів" style={{ height: 340, width: '100%' }} />;
}
function Funnel({ report }: { report: Report }) {
  const stages = [
    ['requests', 'Запити'], ['answeredRequests', 'З пропозиціями'],
    ['requestsWithAcceptedOffer', 'З прийняттям зараз'], ['requestsWithDeal', 'З угодою'],
    ['requestsWithCompletedDeal', 'Із завершеною угодою'],
  ];
  const values = new Map(report.metrics.map(metric => [metric.id, metric.value]));
  return <Card sx={{ mt: 2 }}><CardContent><Typography variant="h6">Шлях запитів періоду</Typography>
    <Typography variant="body2">Кожен запит рахується один раз на кожному етапі. Прийнята кількість може зменшитися після скасування, тому етапи не завжди послідовні. Завершена часткова угода не означає виконання всього запиту.</Typography>
    <Box component="table" sx={{ width: '100%', mt: 2, textAlign: 'left', borderSpacing: 1 }}><tbody>{stages.map(([id, label]) => <tr key={id}><th scope="row">{label}</th><td>{values.get(id)?.toLocaleString('uk-UA') ?? 'Даних немає'}</td></tr>)}</tbody></Box>
  </CardContent></Card>;
}
export function Dashboard() {
  const { permissions } = usePermissions<string[]>();
  const [from, setFrom] = useState(monthAgo);
  const [to, setTo] = useState(today);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [chartType, setChartType] = useState<'line' | 'bar'>('line');
  const [section, setSection] = useState<'dashboard' | 'categories' | 'comparison' | 'subscriptions'>('dashboard');
  const [categories, setCategories] = useState<CategoryRow[] | null>(null);
  const [categoryPeriod, setCategoryPeriod] = useState<{ from: string; to: string; categoryId?: string } | null>(null);
  const [categoryId, setCategoryId] = useState('');
  const [categoryOptions, setCategoryOptions] = useState<{ id: string; name: string; path?: string }[]>([]);
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [subscriptions, setSubscriptions] = useState<Subscriptions | null>(null);
  const requestId = useRef(0);
  const canRead = permissions?.includes('analytics.read');
  async function load() {
    const current = ++requestId.current;
    setError(''); setLoading(true); setReport(null); setCategories(null); setCategoryPeriod(null); setComparison(null); setSubscriptions(null);
    try {
      const query = new URLSearchParams({ from: `${from}T00:00:00Z`, to: `${to}T00:00:00Z` });
      if (categoryId) query.set('categoryId', categoryId);
      if (section === 'categories') { const data = await adminRequest<{ categories: CategoryRow[]; period: { from: string; to: string }; categoryId: string | null }>(`/api/admin/analytics/categories?${query}`); if (current === requestId.current) { setCategories(data.categories); setCategoryPeriod({ ...data.period, ...(data.categoryId ? { categoryId: data.categoryId } : {}) }); } }
      else if (section === 'comparison') { const data = await adminRequest<Comparison>(`/api/admin/analytics/comparison?${query}`); if (current === requestId.current) setComparison(data); }
      else if (section === 'subscriptions') { const data = await adminRequest<Subscriptions>(`/api/admin/analytics/subscriptions?${query}`); if (current === requestId.current) setSubscriptions(data); }
      else { const data = await adminRequest<Report>(`/api/admin/dashboard?${query}`); if (current === requestId.current) setReport(data); }
    }
    catch (e) { if (current === requestId.current) setError(e instanceof Error ? e.message : 'Помилка звіту'); }
    finally { if (current === requestId.current) setLoading(false); }
  }
  async function exportReport(kind: 'dashboard' | 'categories' | 'comparison' | 'subscriptions', period: { from: string; to: string } | null, filter: string | null = null) {
    if (!period) return;
    setError('');
    try {
      const query = new URLSearchParams(period); if (filter) query.set('categoryId', filter);
      const url = URL.createObjectURL(await adminDownload(`/api/admin/analytics/${kind}.csv?${query}`));
      const link = document.createElement('a'); link.href = url; link.download = `${kind}.csv`; link.click();
      URL.revokeObjectURL(url);
    } catch (e) { setError(e instanceof Error ? e.message : 'Помилка експорту'); }
  }
  useEffect(() => { if (canRead) void load(); }, [canRead, section]);
  useEffect(() => { if (canRead) void adminRequest<{ categories: { id: string; name: string; path?: string }[] }>('/api/categories').then(data => setCategoryOptions(data.categories)).catch(() => setError('Не вдалося завантажити перелік категорій')); }, [canRead]);
  return <Box sx={{ py: 2, minWidth: 0 }}><Title title="Головна панель" />
    <Typography variant="h4" gutterBottom>ДещоТреба · Адміністрування</Typography>
    {!canRead ? <Alert severity="info">Виберіть доступний розділ у меню. Перегляд статистики потребує окремого дозволу.</Alert> : <>
      <Box component="form" onSubmit={e => { e.preventDefault(); void load(); }} sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, my: 2 }}>
        <TextField label="Розділ" select value={section} onChange={e => setSection(e.target.value as 'dashboard' | 'categories' | 'comparison' | 'subscriptions')}><MenuItem value="dashboard">Головна</MenuItem><MenuItem value="categories">Категорії</MenuItem><MenuItem value="comparison">Порівняння</MenuItem><MenuItem value="subscriptions">Підписки</MenuItem></TextField>
        <TextField label="Категорія" select value={categoryId} onChange={e => { setCategoryId(e.target.value); setReport(null); setCategories(null); setCategoryPeriod(null); setComparison(null); setSubscriptions(null); requestId.current += 1; setLoading(false); }} sx={{ minWidth: 200, maxWidth: '100%' }}><MenuItem value="">Усі категорії</MenuItem>{categoryOptions.map(category => <MenuItem key={category.id} value={category.id}>{category.path || category.name}</MenuItem>)}</TextField>
        <TextField label="Від (UTC, включно)" type="date" value={from} onChange={e => setFrom(e.target.value)} required slotProps={{ inputLabel: { shrink: true } }} />
        <TextField label="До (UTC, не включно)" type="date" value={to} onChange={e => setTo(e.target.value)} required slotProps={{ inputLabel: { shrink: true } }} />
        <Button type="submit" variant="contained" disabled={loading}>Показати</Button>
        {section === 'dashboard' && <TextField label="Графік" select value={chartType} onChange={e => setChartType(e.target.value as 'line' | 'bar')}><MenuItem value="line">Лінії</MenuItem><MenuItem value="bar">Стовпчики</MenuItem></TextField>}
      </Box>
      {error && <Alert severity="error">{error}</Alert>}
      {loading && <Typography role="status">Завантаження…</Typography>}
      {categories && <Card><CardContent><Typography variant="h6">Категорії та їхні підкатегорії</Typography><Typography variant="body2">Товари й запити створені в періоді. Продавці — окремі автори цих товарів. Наявність угоди та пропозиції визначається на момент звіту; одна часткова угода не означає виконання запиту.</Typography>
        <Button onClick={() => void exportReport('categories', categoryPeriod)} disabled={!categoryPeriod}>Експортувати CSV</Button>
        {!categories.length ? <Typography>Даних за період немає</Typography> : categories.map(row => <Box key={row.category} component="section" sx={{ borderTop: 1, borderColor: 'divider', py: 2 }}><Typography variant="h6">{row.category}</Typography>
          <Typography>Товари: {row.products}; запити: {row.requests}; без пропозицій: {row.unanswered}; автори товарів: {row.sellers}.</Typography>
          <Typography>З пропозицією: {row.responseRate === null ? 'немає даних' : `${row.responseRate.toLocaleString('uk-UA', { maximumFractionDigits: 1 })}%`}; з угодою: {row.dealRate === null ? 'немає даних' : `${row.dealRate.toLocaleString('uk-UA', { maximumFractionDigits: 1 })}%`}.</Typography>
          {row.unanswered > 0 && row.sellers === 0 && <Typography>Є запити без пропозицій; товарів від продавців за цей період немає.</Typography>}
          <details><summary>Динаміка за днями (UTC)</summary>{row.daily.map(day => <Typography key={day.date} variant="body2">{day.date}: товари {day.products}, запити {day.requests}</Typography>)}</details>
        </Box>)}</CardContent></Card>}
      {comparison && <Card><CardContent><Typography variant="h6">Порівняння періодів</Typography>
        <Typography variant="body2">Попередній період: {comparison.previousPeriod.from.slice(0, 10)} — {comparison.previousPeriod.to.slice(0, 10)} (кінцева дата не входить). Поточні стани запитів можуть змінюватися після завершення періоду; два звіти можуть бути створені в різний час. Відсоткова зміна недоступна при нульовій базі. Для відсоткових KPI абсолютна зміна — у процентних пунктах.</Typography>
        {comparison.categoryId && <Typography variant="body2">Реєстрації користувачів показано для всього майданчика: до них фільтр категорії не застосовується.</Typography>}
        <Button onClick={() => void exportReport('comparison', comparison.period, comparison.categoryId)}>Експортувати CSV</Button>
        {comparison.metrics.map(m => <Box component="section" key={m.id} sx={{ borderTop: 1, borderColor: 'divider', py: 1, overflowWrap: 'anywhere' }}><Typography variant="subtitle1">{m.label}</Typography><Typography variant="body2">Зараз: {m.current?.toLocaleString('uk-UA', { maximumFractionDigits: 2 }) ?? 'немає даних'}; раніше: {m.previous?.toLocaleString('uk-UA', { maximumFractionDigits: 2 }) ?? 'немає даних'}; зміна: {m.change?.toLocaleString('uk-UA', { maximumFractionDigits: 2 }) ?? 'немає даних'}{m.change !== null && m.unit === '%' ? ' п.п.' : ''}; відносно: {m.percentChange === null ? 'немає даних' : `${m.percentChange.toLocaleString('uk-UA', { maximumFractionDigits: 2 })}%`}.</Typography></Box>)}
      </CardContent></Card>}
      {subscriptions && <Card><CardContent><Typography variant="h6">Підписки на попит</Typography>
        <Typography>Створено за період і збережено зараз: {subscriptions.created}</Typography>
        <Typography>З них активні зараз: {subscriptions.currentlyActive}</Typography>
        <Typography variant="body2">Видалені підписки не враховано. Активність — поточний стан, а не на кінець періоду. Даних про реальну доставку та ефективність сповіщень немає.</Typography>
        <Button onClick={() => void exportReport('subscriptions', subscriptions.period, subscriptions.categoryId)}>Експортувати CSV</Button>
      </CardContent></Card>}
      {report && <>{report.categoryId && <Alert severity="info">Реєстрації користувачів у картці та на графіку показані для всього майданчика; фільтр категорії до них не застосовується.</Alert>}<Button onClick={() => void exportReport('dashboard', report.period, report.categoryId)}>Експортувати CSV</Button><Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 2 }}>
        {report.metrics.map(metric => <Card key={metric.id}><CardContent><Typography color="text.secondary">{metric.label}</Typography><Typography variant="h4">{metric.value === null ? 'Даних поки немає' : `${metric.value.toLocaleString('uk-UA')}${metric.unit ? ` ${metric.unit}` : ''}`}</Typography><Typography variant="body2" sx={{ mt: 1 }}>{metric.description.replace('accepted_quantity > 0', 'прийнятою кількістю понад 0').replace('last_seen_at не є історією активності', 'час останнього відвідування не є історією активності')}</Typography></CardContent></Card>)}
      </Box><Funnel report={report} /><Card sx={{ mt: 2 }}><CardContent><Typography variant="h6">Створені записи за днями (UTC)</Typography>{report.series.length ? <Chart report={report} type={chartType} /> : <Typography>Даних поки немає</Typography>}</CardContent></Card>
      <Typography variant="body2" sx={{ my: 2 }}>Оновлено: {new Date(report.generatedAt).toLocaleString('uk-UA')}. Дані відображають наявні записи; історія видалених записів не відновлюється.</Typography></>}
      <Alert severity="info">Повне та часткове виконання запитів поки недоступне: у частині старих угод не збережено достовірну кількість або одиницю. Даних для DAU, WAU, MAU, утримання, пошуків і переглядів карти немає. Географічний звіт недоступний до перевірки захисту малих груп і комбінацій фільтрів.</Alert>
    </>}
  </Box>;
}
