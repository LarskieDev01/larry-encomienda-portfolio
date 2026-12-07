// Shared helpers for the portfolio's privacy-minimal analytics (Cloudflare Pages Functions + D1).
// Stored data: event timestamps, daily totals and short-lived duplicate-check keys.
// No IP addresses, user agents, cookies or referrer URLs are stored. Duplicate checks use a
// one-way SHA-256 hash that changes every day and is deleted after it expires.

export const CV_PATH = '/assets/Larry_Encomienda_Senior_Data_Engineer_CV.pdf';
export const REPORT_TIME_ZONE = 'Asia/Riyadh';

const VISIT_DEDUPE_SECONDS = 30 * 60;
const DOWNLOAD_DEDUPE_SECONDS = 10 * 60;
const BOT_PATTERN = /bot|crawl|spider|slurp|preview|fetch|curl|wget|python|httpclient|axios|okhttp|headless|lighthouse|pingdom|uptime|monitor|facebookexternalhit|whatsapp|telegram|discord|slack|skype/i;

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS site_counter (
     id INTEGER PRIMARY KEY CHECK (id = 1),
     visits INTEGER NOT NULL DEFAULT 0 CHECK (visits >= 0))`,
  `INSERT OR IGNORE INTO site_counter (id, visits) VALUES (1, 0)`,
  `CREATE TABLE IF NOT EXISTS daily_metrics (
     day TEXT NOT NULL,
     metric TEXT NOT NULL CHECK (metric IN ('visit', 'cv_download')),
     count INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
     PRIMARY KEY (day, metric))`,
  `CREATE TABLE IF NOT EXISTS cv_downloads (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     downloaded_at TEXT NOT NULL,
     day TEXT NOT NULL,
     source TEXT NOT NULL CHECK (source IN ('website', 'direct_or_external')))`,
  `CREATE INDEX IF NOT EXISTS idx_cv_downloads_day ON cv_downloads (day)`,
  `CREATE TABLE IF NOT EXISTS event_dedupe (
     key TEXT PRIMARY KEY,
     expires_at INTEGER NOT NULL)`,
];

let schemaReady = null;
export function ensureSchema(db) {
  if (!schemaReady) {
    schemaReady = db.batch(SCHEMA.map((sql) => db.prepare(sql))).catch((error) => {
      schemaReady = null;
      throw error;
    });
  }
  return schemaReady;
}

export const json = (data, status = 200, extraHeaders = {}) => new Response(JSON.stringify(data), {
  status,
  headers: {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    ...extraHeaders,
  },
});

export function reportDay(date = new Date()) {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone: REPORT_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

export function isLikelyBot(request) {
  const ua = request.headers.get('user-agent') || '';
  return ua.length < 10 || BOT_PATTERN.test(ua);
}

export function isSameOrigin(request) {
  const url = new URL(request.url);
  const fetchSite = request.headers.get('sec-fetch-site');
  if (fetchSite) return fetchSite === 'same-origin';
  const origin = request.headers.get('origin');
  if (origin) return origin === url.origin;
  const referer = request.headers.get('referer');
  return !!referer && referer.startsWith(url.origin + '/');
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Returns true the first time an event is seen for this browser within the window.
async function claimEvent(db, env, request, eventName, windowSeconds, day) {
  const now = Math.floor(Date.now() / 1000);
  const salt = env.ANALYTICS_SALT || env.ANALYTICS_TOKEN || 'portfolio-analytics';
  const ip = request.headers.get('cf-connecting-ip') || '';
  const ua = request.headers.get('user-agent') || '';
  const key = (await sha256Hex([eventName, day, ip, ua, salt].join('|'))).slice(0, 32);
  await db.prepare('DELETE FROM event_dedupe WHERE expires_at < ?').bind(now).run();
  const inserted = await db
    .prepare('INSERT OR IGNORE INTO event_dedupe (key, expires_at) VALUES (?, ?)')
    .bind(key, now + windowSeconds)
    .run();
  return (inserted.meta?.changes ?? 0) > 0;
}

export async function recordVisit(env, request) {
  const db = env.DB;
  await ensureSchema(db);
  const day = reportDay();
  const countable = isSameOrigin(request) && !isLikelyBot(request)
    && await claimEvent(db, env, request, 'visit', VISIT_DEDUPE_SECONDS, day);
  if (countable) {
    const [row] = await db.batch([
      db.prepare(`INSERT INTO site_counter (id, visits) VALUES (1, 1)
                  ON CONFLICT(id) DO UPDATE SET visits = visits + 1 RETURNING visits`),
      db.prepare(`INSERT INTO daily_metrics (day, metric, count) VALUES (?, 'visit', 1)
                  ON CONFLICT(day, metric) DO UPDATE SET count = count + 1`).bind(day),
    ]);
    return { visits: Number(row.results?.[0]?.visits ?? 0), counted: true };
  }
  const row = await db.prepare('SELECT visits FROM site_counter WHERE id = 1').first();
  return { visits: Number(row?.visits ?? 0), counted: false };
}

export async function recordCvDownload(env, request) {
  if (request.method !== 'GET' || isLikelyBot(request)) return false;
  // PDF viewers may fetch a file in pieces; count only the first piece of a download.
  const range = request.headers.get('range');
  if (range && !/^bytes=0-/i.test(range.trim())) return false;
  const db = env.DB;
  await ensureSchema(db);
  const now = new Date();
  const day = reportDay(now);
  if (!await claimEvent(db, env, request, 'cv_download', DOWNLOAD_DEDUPE_SECONDS, day)) return false;
  const source = isSameOrigin(request) ? 'website' : 'direct_or_external';
  await db.batch([
    db.prepare('INSERT INTO cv_downloads (downloaded_at, day, source) VALUES (?, ?, ?)').bind(now.toISOString(), day, source),
    db.prepare(`INSERT INTO daily_metrics (day, metric, count) VALUES (?, 'cv_download', 1)
                ON CONFLICT(day, metric) DO UPDATE SET count = count + 1`).bind(day),
  ]);
  return true;
}
