// Cloudflare Pages Function for a privacy-minimal approximate visit counter.
// Bind a Cloudflare D1 database as DB. Do not publish private visitor information.
// Only the public all-time total is returned here; daily figures and CV download data
// are available only through /api/analytics with the private ANALYTICS_TOKEN.
import { json, ensureSchema, recordVisit } from '../_lib/analytics.js';

export async function onRequest(context) {
  const { request, env } = context;
  if (!env.DB) return json({ error: 'Database binding DB is not configured' }, 503);
  const method = request.method.toUpperCase();
  try {
    if (method === 'GET') {
      await ensureSchema(env.DB);
      const row = await env.DB.prepare('SELECT visits FROM site_counter WHERE id = 1').first();
      return json({ visits: Number(row?.visits ?? 0), measurement: 'approximate visits' });
    }
    if (method === 'POST') {
      const { visits } = await recordVisit(env, request);
      return json({ visits, measurement: 'approximate visits' });
    }
    return json({ error: 'Method not allowed' }, 405, { allow: 'GET, POST' });
  } catch (error) {
    console.error('Visitor counter error:', error);
    return json({ error: 'Visitor counter temporarily unavailable' }, 503);
  }
}
