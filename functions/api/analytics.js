// Private analytics export (CSV for Excel, or JSON).
// Requires the ANALYTICS_TOKEN secret, sent as "Authorization: Bearer <token>" or ?token=<token>.
// Without a valid token this endpoint answers 404, so it does not reveal that it exists.
//   /api/analytics?token=...                    daily visits and CV downloads (CSV)
//   /api/analytics?token=...&report=downloads   one row per CV download with its timestamp (CSV)
//   add &format=json for JSON
import { json, ensureSchema, reportDay, REPORT_TIME_ZONE } from '../_lib/analytics.js';

const notFound = () => new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });

async function tokensMatch(provided, expected) {
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(provided)),
    crypto.subtle.digest('SHA-256', enc.encode(expected)),
  ]);
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

const csvCell = (value) => {
  const s = String(value ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const toCsv = (header, rows) => '﻿' + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';

// sv-SE gives an Excel-friendly 'YYYY-MM-DD HH:MM:SS'.
const localTime = (iso) => new Intl.DateTimeFormat('sv-SE', {
  timeZone: REPORT_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
}).format(new Date(iso));

export async function onRequest({ request, env }) {
  if (request.method !== 'GET') return notFound();
  const expected = env.ANALYTICS_TOKEN;
  if (!expected || expected.length < 24) return notFound();
  const url = new URL(request.url);
  const auth = request.headers.get('authorization') || '';
  const provided = auth.startsWith('Bearer ') ? auth.slice(7) : (url.searchParams.get('token') || '');
  if (!provided || !(await tokensMatch(provided, expected))) return notFound();
  if (!env.DB) return json({ error: 'Database binding DB is not configured' }, 503);

  await ensureSchema(env.DB);
  const format = url.searchParams.get('format') === 'json' ? 'json' : 'csv';
  const report = url.searchParams.get('report') === 'downloads' ? 'downloads' : 'daily';
  const stamp = reportDay();

  if (report === 'downloads') {
    const { results } = await env.DB.prepare(
      'SELECT id, downloaded_at, day, source FROM cv_downloads ORDER BY id DESC LIMIT 50000').all();
    if (format === 'json') return json({ time_zone: REPORT_TIME_ZONE, downloads: results });
    const csv = toCsv(['download_id', 'timestamp_utc', `timestamp_${REPORT_TIME_ZONE.replace('/', '_')}`, 'day', 'source'],
      results.map((r) => [r.id, r.downloaded_at, localTime(r.downloaded_at), r.day, r.source]));
    return new Response(csv, { headers: {
      'content-type': 'text/csv; charset=utf-8', 'cache-control': 'no-store',
      'content-disposition': `attachment; filename="portfolio-cv-downloads-${stamp}.csv"`,
    } });
  }

  const [totals, daily] = await env.DB.batch([
    env.DB.prepare(`SELECT
        (SELECT visits FROM site_counter WHERE id = 1) AS total_visits,
        (SELECT COUNT(*) FROM cv_downloads) AS total_cv_downloads`),
    env.DB.prepare(`SELECT day,
        SUM(CASE WHEN metric = 'visit' THEN count ELSE 0 END) AS website_visits,
        SUM(CASE WHEN metric = 'cv_download' THEN count ELSE 0 END) AS cv_downloads
      FROM daily_metrics GROUP BY day ORDER BY day DESC`),
  ]);
  const t = totals.results[0] || {};
  if (format === 'json') {
    return json({ time_zone: REPORT_TIME_ZONE, total_visits: Number(t.total_visits ?? 0),
      total_cv_downloads: Number(t.total_cv_downloads ?? 0), daily: daily.results });
  }
  const rows = daily.results.map((r) => [r.day, r.website_visits, r.cv_downloads]);
  rows.push([], ['TOTAL (all time)', Number(t.total_visits ?? 0), Number(t.total_cv_downloads ?? 0)]);
  const csv = toCsv([`date_${REPORT_TIME_ZONE.replace('/', '_')}`, 'website_visits', 'cv_downloads'], rows);
  return new Response(csv, { headers: {
    'content-type': 'text/csv; charset=utf-8', 'cache-control': 'no-store',
    'content-disposition': `attachment; filename="portfolio-analytics-${stamp}.csv"`,
  } });
}
