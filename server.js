// Local proxy for 3d printhub.html -> Tencent TokenHub Hy3D 3.6 Flash.
// Holds the API key server-side (.env) and serves the page. Run: npm start
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = dirname(fileURLToPath(import.meta.url));
function loadEnv() {
  const env = {};
  const p = join(DIR, '.env');
  if (existsSync(p)) for (const line of readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
    if (m) env[m[1]] = m[2];
  }
  return { ...env, ...process.env };
}
const ENV = loadEnv();
const KEY = ENV.TOKENHUB_API_KEY || '';
const MODEL = ENV.TOKENHUB_MODEL || 'hy-3d-3.6-flash';
const FACE_COUNT = Number(ENV.FACE_COUNT || 300000);
const PORT = Number(ENV.PORT || 8787);
const HOST = ENV.HOST || '127.0.0.1';
const HTML_FILE = join(DIR, '3d printhub.html');
const BASES = [...new Set([
  ENV.TOKENHUB_BASE || '',
  'https://tokenhub-intl.tencentcloudmaas.com',
  'https://tokenhub.tencentmaas.com',
].filter(Boolean))];
const jobBase = new Map();   // jobId -> base that accepted it
const fileCache = new Map(); // jobId -> [{type,name,url}]

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function tErr(json, status) {
  const e = json?.error;
  if (typeof e === 'string') return e;
  return e?.message || json?.message || json?.msg || ('Tencent API error (HTTP ' + status + ')');
}
async function tPost(base, path, body) {
  const res = await fetch(base + path, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* non-JSON */ }
  return { status: res.status, json, text };
}
async function submit(image_base64) {
  let last = null;
  for (const base of BASES) {
    const r = await tPost(base, '/v1/api/3d/submit', {
      model: MODEL,
      image_base64,
      generate_type: 'Geometry',
      face_count: FACE_COUNT,
      result_format: 'stl',
    });
    const id = r.json?.id || r.json?.data?.id;
    if (id) return { id: String(id), base };
    last = r;
    console.log('[submit]', base, r.status, tErr(r.json, r.status));
  }
  throw new Error(last ? tErr(last.json, last.status) : 'Could not reach Tencent TokenHub.');
}
async function query(jobId) {
  const base = jobBase.get(jobId) || BASES[0];
  const r = await tPost(base, '/v1/api/3d/query', { model: MODEL, id: jobId });
  if (!r.json?.status && r.status !== 200) throw new Error(tErr(r.json, r.status));
  return r.json || {};
}
async function resolvedFiles(jobId) {
  if (fileCache.has(jobId)) return fileCache.get(jobId);
  const q = await query(jobId);
  const files = (q.data || []).filter((d) => d && d.url).map((d) => ({
    type: String(d.type || ''), name: String(d.name || ''), url: d.url,
  }));
  if (files.length) fileCache.set(jobId, files);
  return files;
}
function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
  res.end(body);
}
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new Error('Request too large.')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const server = createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://localhost');
    const path = decodeURIComponent(u.pathname);

    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      });
      return res.end();
    }

    if (path === '/' || path === '/index.html' || path === '/3d printhub.html') {
      if (req.method !== 'GET') { res.writeHead(405); return res.end(); }
      const html = readFileSync(HTML_FILE);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
      return res.end(html);
    }
    if (path === '/favicon.ico') { res.writeHead(204); return res.end(); }

    if (path === '/api/generate' && req.method === 'POST') {
      if (!KEY) return sendJson(res, 500, { ok: false, error: 'API key missing. Add TOKENHUB_API_KEY to .env next to server.js.' });
      let body = {};
      try { body = JSON.parse(await readBody(req, 12 * 1024 * 1024)); }
      catch { return sendJson(res, 400, { ok: false, error: 'Invalid JSON body.' }); }
      if (!body.image_base64 || typeof body.image_base64 !== 'string') {
        return sendJson(res, 400, { ok: false, error: 'Missing image_base64.' });
      }
      const { id, base } = await submit(body.image_base64);
      jobBase.set(id, base);
      console.log('[generate] job', id, 'via', base, MODEL, FACE_COUNT + ' faces');
      return sendJson(res, 200, { ok: true, jobId: id });
    }

    if (path === '/api/status' && req.method === 'GET') {
      const job = u.searchParams.get('job');
      if (!job) return sendJson(res, 400, { ok: false, error: 'Missing job id.' });
      const q = await query(job);
      const status = String(q.status || '');
      const done = ['completed', 'done', 'succeeded'].includes(status.toLowerCase());
      let files = [];
      if (done) {
        const resolved = await resolvedFiles(job);
        files = resolved.map((f, i) => ({
          type: f.type, name: f.name,
          url: '/api/file?job=' + encodeURIComponent(job) + '&idx=' + i,
        }));
      }
      return sendJson(res, 200, {
        ok: true, status,
        error: tErr(q, 200) !== 'Tencent API error (HTTP 200)' ? tErr(q, 200) : '',
        preview_image_url: q.preview_image_url || '',
        files,
      });
    }

    if (path === '/api/file' && req.method === 'GET') {
      const job = u.searchParams.get('job');
      const idx = Number(u.searchParams.get('idx') || 0);
      if (!job) return sendJson(res, 400, { ok: false, error: 'Missing job id.' });
      const files = await resolvedFiles(job);
      const f = files[idx];
      if (!f) return sendJson(res, 404, { ok: false, error: 'File not ready or not found. Job ids expire after 24 hours.' });
      const upstream = await fetch(f.url);
      if (!upstream.ok) return sendJson(res, 502, { ok: false, error: 'Could not download the model file (HTTP ' + upstream.status + ').' });
      const buf = Buffer.from(await upstream.arrayBuffer());
      const ext = (f.type || f.name || new URL(f.url).pathname.split('.').pop() || 'stl').toLowerCase().replace(/[^a-z0-9]/g, '') || 'stl';
      const fname = (f.name && /\.[a-z0-9]+$/i.test(f.name) ? f.name : 'model.' + ext);
      const download = u.searchParams.get('download') === '1';
      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Length': buf.length,
        'Content-Disposition': (download ? 'attachment' : 'inline') + '; filename="' + fname + '"',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'private, max-age=300',
      });
      return res.end(buf);
    }

    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
  } catch (e) {
    console.error('[error]', e.message);
    if (!res.headersSent) sendJson(res, 500, { ok: false, error: e.message });
    else res.end();
  }
});

if (!KEY) console.warn('WARNING: TOKENHUB_API_KEY is not set (.env missing or empty). Generation will fail.');
server.listen(PORT, HOST, () => {
  console.log('3d printhub: http://' + HOST + ':' + PORT + '/');
  console.log('Model:', MODEL, '| faces:', FACE_COUNT, '| bases:', BASES.join(', '));
});
