# Larry Encomienda Portfolio — Version 4

This package contains the updated portfolio website with the following improvements:

- Databricks Lakehouse Fundamentals is now the featured credential
- Timeline side rail corrected to show NOW at the top and 2015 at the bottom
- Professional headshot added to the hero section
- Enhanced futuristic background glow effects and motion styling
- Cleaner premium look while keeping the site simple, fast, and recruiter-friendly
- Existing Cloudflare visitor counter files retained

## Main files
- `index.html`
- `styles.css`
- `script.js`
- `visitor-counter.js`
- `functions/api/visits.js`
- `schema-d1.sql`

## Added assets
- `assets/profile/larry-headshot.webp`
- `assets/certificates/databricks-lakehouse-clear.webp`

## Deployment
Deploy to Cloudflare Pages as a static site with Pages Functions enabled.
If using D1 visitor tracking, bind the `DB` database in Cloudflare Pages settings.

## Analytics (visits and CV downloads)
Privacy-minimal analytics run on Pages Functions and D1 (Cloudflare free tier).

- `functions/api/visits.js`: public all-time visit total shown in the footer.
- `functions/_middleware.js`: counts CV download requests for
  `assets/Larry_Encomienda_Senior_Data_Engineer_CV.pdf` without changing the file served.
- `functions/api/analytics.js`: private CSV/JSON export (returns 404 without a valid token).
- `_routes.json`: runs Functions only for `/api/*` and the CV file; everything else stays static.

Stored data: daily totals, CV download timestamps and short-lived, daily-rotating one-way hashes
used only to ignore repeat events. No IP addresses, user agents, cookies or referrer URLs are stored.
Bots, cross-site visit requests, partial (range) requests and repeats within 30 minutes (visits)
or 10 minutes (downloads) are not counted. Tables are created automatically (see `schema-d1.sql`).

Cloudflare Pages settings (production):
- D1 binding: variable name `DB`.
- Secret: `ANALYTICS_TOKEN` (random, at least 24 characters; keep it private).

Export (keep the token private):
- Daily visits and downloads: `/api/analytics?token=YOUR_TOKEN`
- Every CV download with timestamp: `/api/analytics?report=downloads&token=YOUR_TOKEN`
- Add `&format=json` for JSON. Days and local times use Asia/Riyadh.
