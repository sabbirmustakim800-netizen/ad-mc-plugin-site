import express from 'express';
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderAdPage } from './ads.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const BASE_URL = (process.env.BASE_URL || `http://localhost:${PORT}`).replace(/\/+$/, '');
const API_KEY = process.env.API_KEY || 'dev-api-key-change-me';
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, 'data');

fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'admc.db'));
db.exec('PRAGMA journal_mode = WAL;');
db.exec(`
CREATE TABLE IF NOT EXISTS servers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  server_id TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  join_code TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  linked_at INTEGER,
  views INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_servers_join ON servers(join_code);
CREATE INDEX IF NOT EXISTS idx_servers_slug ON servers(slug);
`);

// ---------- helpers ----------
const now = () => Date.now();
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function randomCode(len) {
  const bytes = crypto.randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}
function randomSlugCode(len = 4) {
  const bytes = crypto.randomBytes(len);
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < len; i++) out += abc[bytes[i] % abc.length];
  return out;
}
function slugify(name) {
  const base = String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 28);
  return base || 'server';
}
function formatJoinCode(code) {
  const c = String(code || '');
  return c.length === 8 ? `${c.slice(0, 4)}-${c.slice(4)}` : c;
}
function normalizeJoinCode(input) {
  return String(input || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}
function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
function requireApiKey(req, res, next) {
  const key = req.get('x-api-key') || '';
  if (!safeEqual(key, API_KEY)) return res.status(401).json({ ok: false, error: 'Invalid API key' });
  next();
}
const SERVER_ID_RE = /^[A-Za-z0-9-]{8,64}$/;
const SERVER_NAME_RE = /^[\p{L}\p{N} ._\-()]{1,40}$/u;

function linkUrlFor(slug) {
  return `${BASE_URL}/a/${slug}`;
}
function publicServer(row) {
  return {
    serverId: row.server_id,
    name: row.name,
    joinCode: formatJoinCode(row.join_code),
    slug: row.slug,
    linkUrl: linkUrlFor(row.slug),
    linked: row.linked_at !== null,
    linkedAt: row.linked_at,
    views: row.views,
  };
}

// ---------- app ----------
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '50kb' }));
app.use(express.static(path.join(__dirname, 'public'), { index: false }));

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

// ---------- plugin API (X-API-Key) ----------
app.post('/api/server/register', requireApiKey, (req, res) => {
  const serverId = String(req.body?.serverId || '').trim();
  const name = String(req.body?.name || '').trim();
  if (!SERVER_ID_RE.test(serverId)) return res.status(400).json({ ok: false, error: 'Invalid serverId' });
  if (!SERVER_NAME_RE.test(name)) return res.status(400).json({ ok: false, error: 'Invalid server name (1-40 letters, numbers, spaces, . _ - ( ))' });
  const t = now();
  let row = db.prepare('SELECT * FROM servers WHERE server_id = ?').get(serverId);
  if (!row) {
    let joinCode;
    do { joinCode = randomCode(8); } while (db.prepare('SELECT 1 FROM servers WHERE join_code = ?').get(joinCode));
    let slug;
    do { slug = `${slugify(name)}-${randomSlugCode(4)}`; } while (db.prepare('SELECT 1 FROM servers WHERE slug = ?').get(slug));
    db.prepare('INSERT INTO servers (server_id, name, join_code, slug, created_at, last_seen) VALUES (?, ?, ?, ?, ?, ?)')
      .run(serverId, name, joinCode, slug, t, t);
    row = db.prepare('SELECT * FROM servers WHERE server_id = ?').get(serverId);
  } else {
    db.prepare('UPDATE servers SET name = ?, last_seen = ? WHERE id = ?').run(name, t, row.id);
    row = db.prepare('SELECT * FROM servers WHERE id = ?').get(row.id);
  }
  res.json({ ok: true, ...publicServer(row), siteUrl: BASE_URL });
});

app.get('/api/server/status', requireApiKey, (req, res) => {
  const serverId = String(req.query.serverId || '').trim();
  if (!SERVER_ID_RE.test(serverId)) return res.status(400).json({ ok: false, error: 'Invalid serverId' });
  const row = db.prepare('SELECT * FROM servers WHERE server_id = ?').get(serverId);
  if (!row) return res.status(404).json({ ok: false, error: 'Server is not registered yet. Run /admc on the server.' });
  db.prepare('UPDATE servers SET last_seen = ? WHERE id = ?').run(now(), row.id);
  res.json({ ok: true, ...publicServer(row) });
});

// ---------- browser API ----------
// User enters the joining code from /admc. This connects the website with that server.
app.post('/api/join', (req, res) => {
  const raw = String(req.body?.code || '').trim();
  if (!raw) return res.status(400).json({ ok: false, error: 'Enter the server code.' });
  const code = normalizeJoinCode(raw);
  const row = code ? db.prepare('SELECT * FROM servers WHERE join_code = ?').get(code) : null;
  if (!row) return res.status(404).json({ ok: false, error: 'Wrong server code. Run /admc on your Minecraft server to get the code.' });
  const t = now();
  if (row.linked_at === null) {
    db.prepare('UPDATE servers SET linked_at = ?, last_seen = ? WHERE id = ?').run(t, t, row.id);
  } else {
    db.prepare('UPDATE servers SET last_seen = ? WHERE id = ?').run(t, row.id);
  }
  const fresh = db.prepare('SELECT * FROM servers WHERE id = ?').get(row.id);
  res.json({ ok: true, server: publicServer(fresh) });
});

// ---------- ad-only page for each server ----------
app.get('/a/:slug', (req, res) => {
  const row = db.prepare('SELECT * FROM servers WHERE slug = ?').get(String(req.params.slug || ''));
  if (!row) {
    return res.status(404).type('html').send('<!doctype html><meta charset="utf-8"><title>Not found</title><body style="background:#0d1117;color:#c9d1d9;font:16px Arial;text-align:center;padding:60px 20px">This ad link does not exist.</body>');
  }
  db.prepare('UPDATE servers SET views = views + 1 WHERE id = ?').run(row.id);
  res.setHeader('Cache-Control', 'no-store');
  res.type('html').send(renderAdPage(row.name));
});

app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  res.status(500).json({ ok: false, error: 'Server error' });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`ad-mc-plugin site running on http://0.0.0.0:${PORT} (public URL: ${BASE_URL})`);
  if (API_KEY === 'dev-api-key-change-me') console.warn('[warn] Using the default API_KEY. Set API_KEY in the environment and in the plugin config.yml.');
});
