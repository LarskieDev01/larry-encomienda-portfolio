// Counts CV download requests without changing or delaying the PDF response.
// _routes.json limits Functions to /api/* and the CV file, so other static assets never run this.
import { CV_PATH, recordCvDownload } from './_lib/analytics.js';

export async function onRequest(context) {
  const { request, env, next, waitUntil } = context;
  const response = await next();
  const { pathname } = new URL(request.url);
  if (pathname === CV_PATH && env.DB && [200, 206, 304].includes(response.status)) {
    waitUntil(recordCvDownload(env, request).catch((error) => console.error('CV download tracking error:', error)));
  }
  return response;
}
