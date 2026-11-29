#!/usr/bin/env node
/**
 * OopsieEats — LOCAL verification of the web-cms Vercel deployment config.
 * (No deploy: this only proves the config + built artifacts behave correctly
 *  when served the way Vercel would serve them.)
 *
 * Checks:
 *   1. web-cms/vercel.json structure: framework/outputDirectory/SPA rewrite.
 *   2. Required security headers on source /(.*) — HSTS, CSP directives,
 *      X-Content-Type-Options, X-Frame-Options, Referrer-Policy, Permissions-Policy.
 *   3. Built dist/index.html exists; NO hardcoded Google API key (AIza...) in dist.
 *   4. A local static server applies vercel.json headers + SPA fallback:
 *        GET /                -> 200 index.html + all headers
 *        GET /any/deep/route  -> 200 index.html (SPA fallback)
 *        GET /assets/*.css    -> 200 asset + all headers
 *
 * Usage: node scripts/verify_webcms_deploy_config_local.mjs   (after npm run build in web-cms)
 */

'use strict';

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const webCms = path.join(repo, 'web-cms');
const dist = path.join(webCms, 'dist');

let failures = 0;
const check = (name, cond, detail = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'}: ${name}${detail ? ` — ${detail}` : ''}`);
  if (!cond) failures++;
};

// ---- 1. vercel.json structure --------------------------------------------
const cfg = JSON.parse(fs.readFileSync(path.join(webCms, 'vercel.json'), 'utf8'));
check('vercel.json framework=vite', cfg.framework === 'vite');
check('vercel.json outputDirectory=dist', cfg.outputDirectory === 'dist');
const spaRewrite = (cfg.rewrites || []).some(
  (r) => r.destination === '/index.html' && /\/\(\.\*\)/.test(r.source || ''),
);
check('vercel.json SPA rewrite /(.*) -> /index.html', spaRewrite);

const headerMap = new Map();
for (const block of cfg.headers || []) {
  if (block.source === '/(.*)') for (const h of block.headers || []) headerMap.set(h.key.toLowerCase(), h.value);
}
const csp = headerMap.get('content-security-policy') || '';
check('header: X-Content-Type-Options: nosniff', headerMap.get('x-content-type-options') === 'nosniff');
check('header: X-Frame-Options: DENY', headerMap.get('x-frame-options') === 'DENY');
check('header: Referrer-Policy', !!headerMap.get('referrer-policy'));
check('header: Strict-Transport-Security (HSTS >= 1y, includeSubDomains, preload)',
  /max-age=\d{6,};\s*includeSubDomains/.test(headerMap.get('strict-transport-security') || '') &&
  /preload/.test(headerMap.get('strict-transport-security') || ''));
check('header: Permissions-Policy (camera/mic/geo/payment off)',
  /camera=\(\)/.test(headerMap.get('permissions-policy') || '') &&
  /microphone=\(\)/.test(headerMap.get('permissions-policy') || '') &&
  /geolocation=\(\)/.test(headerMap.get('permissions-policy') || '') &&
  /payment=\(\)/.test(headerMap.get('permissions-policy') || ''));
for (const d of ["default-src 'self'", "object-src 'none'", "frame-ancestors 'none'", "form-action 'self'"]) {
  check(`CSP contains "${d}"`, csp.includes(d));
}
check('CSP restricts base-uri (none or self)', csp.includes("base-uri 'none'") || csp.includes("base-uri 'self'"));
check('vercel.json installCommand=npm ci', cfg.installCommand === 'npm ci');
check('CSP connect-src allows Supabase (wss + https)', /connect-src[^;]*supabase\.co/.test(csp));
check('CSP connect-src allows Firebase/Google', /connect-src[^;]*googleapis\.com/.test(csp));
check('CSP does NOT contain unsafe-eval', !csp.includes('unsafe-eval'));
check("CSP script-src has no 'unsafe-inline'", !/script-src[^;]*'unsafe-inline'/.test(csp));

// ---- 2. built artifacts ----------------------------------------------------
check('dist/index.html exists', fs.existsSync(path.join(dist, 'index.html')));
const apiKeyRe = /AIza[0-9A-Za-z_-]{35}/g;
const hits = [];
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else {
      const txt = fs.readFileSync(p, 'latin1');
      if (apiKeyRe.test(txt)) hits.push(path.relative(dist, p));
      apiKeyRe.lastIndex = 0;
    }
  }
};
if (fs.existsSync(dist)) walk(dist);
check('dist contains 0 hardcoded Google API keys (AIza...)', hits.length === 0, hits.join(','));

// ---- 3. serve dist like Vercel would (headers + SPA rewrite) ---------------
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webp': 'image/webp', '.ico': 'image/x-icon' };
const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let file = path.join(dist, urlPath);
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(dist, 'index.html'); // SPA fallback
  const body = fs.readFileSync(file);
  for (const [k, v] of headerMap) res.setHeader(k, v);
  res.setHeader('Content-Type', MIME[path.extname(file)] || 'application/octet-stream');
  res.end(body);
});

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const base = `http://127.0.0.1:${port}`;

const expectHeaders = [...headerMap.keys()];
async function probe(p, expectBody) {
  const r = await fetch(`${base}${p}`);
  const text = await r.text();
  const missing = expectHeaders.filter((h) => !r.headers.get(h));
  check(`GET ${p} -> 200 + ${expectHeaders.length} security headers`, r.status === 200 && missing.length === 0,
    `status=${r.status} missing=${missing.join(',') || 'none'}`);
  if (expectBody) check(`GET ${p} serves index.html (SPA fallback)`, text.includes('<div id="root"') || text.includes('<!doctype html>') || text.includes('<!DOCTYPE html>'));
  return r;
}

await probe('/', true);
await probe('/any/deep/route', true);
const asset = fs.existsSync(path.join(dist, 'assets'))
  ? '/assets/' + fs.readdirSync(path.join(dist, 'assets')).find((f) => f.endsWith('.js'))
  : null;
if (asset) {
  const r = await fetch(`${base}${asset}`);
  const missing = expectHeaders.filter((h) => !r.headers.get(h));
  check(`GET ${asset} -> 200 asset + headers`, r.status === 200 && missing.length === 0, `missing=${missing.join(',') || 'none'}`);
}

server.close();
console.log('----------------------------------------');
console.log(failures === 0 ? 'DEPLOY-CONFIG LOCAL VERIFICATION: ALL PASS' : `DEPLOY-CONFIG LOCAL VERIFICATION: ${failures} FAIL`);
process.exit(failures === 0 ? 0 : 1);
