import express from 'express';
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderAdPage, renderEarnPage } from './ads.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const BASE_URL = (process.env.BASE_URL || `http://localhost:${PORT}`).replace(/\/+$/, '');
const API_KEY = process.env.API_KEY || 'dev-api-key-change-me';
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, 'data');
// Rewards settings (see .env.example).
const AD_SECONDS = Math.max(1, Math.floor(Number(process.env.AD_SECONDS || 30) || 30));
const CREDIT_PER_AD = Math.max(1, Math.floor(Number(process.env.CREDIT_PER_AD || 1) || 1));
const DEPOSIT_CODE_HOURS = Math.max(1, Number(process.env.DEPOSIT_CODE_HOURS || 24) || 24);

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
CREATE TABLE IF NOT EXISTS players (
  name_lower TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  credits INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS watch_sessions (
  token TEXT PRIMARY KEY,
  player TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  ready_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS deposit_codes (
  code TEXT PRIMARY KEY,
  player TEXT NOT NULL,
  credits INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER,
  server_id TEXT
);
CREATE INDEX IF NOT EXISTS idx_codes_player ON deposit_codes(player);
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
function normalizeDepositCode(input) {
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
// Minecraft Java names and Geyser/Bedrock names (letters, numbers, _ . - and spaces).
const PLAYER_NAME_RE = /^[\p{L}\p{N}_.\- ]{2,24}$/u;

function cleanPlayerName(input) {
  const name = String(input || '').trim().replace(/\s+/g, ' ');
  return PLAYER_NAME_RE.test(name) ? name : null;
}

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

function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch { /* ignore */ }
    throw e;
  }
}

function getOrCreatePlayer(rawName, t) {
  const name = cleanPlayerName(rawName);
  if (!name) return null;
  const lower = name.toLowerCase();
  const row = db.prepare('SELECT * FROM players WHERE name_lower = ?').get(lower);
  if (!row) {
    db.prepare('INSERT INTO players (name_lower, name, credits, created_at, last_seen) VALUES (?, ?, 0, ?, ?)')
      .run(lower, name, t, t);
  } else if (row.name !== name) {
    db.prepare('UPDATE players SET name = ?, last_seen = ? WHERE name_lower = ?').run(name, t, lower);
  } else {
    db.prepare('UPDATE players SET last_seen = ? WHERE name_lower = ?').run(t, lower);
  }
  return db.prepare('SELECT * FROM players WHERE name_lower = ?').get(lower);
}

/** Refunds unused deposit codes that have expired. Call inside tx(). */
function refundExpiredCodes(playerLower, t) {
  const rows = db.prepare('SELECT * FROM deposit_codes WHERE player = ? AND used_at IS NULL AND expires_at <= ?').all(playerLower, t);
  for (const c of rows) {
    db.prepare('UPDATE players SET credits = credits + ? WHERE name_lower = ?').run(c.credits, playerLower);
    db.prepare('DELETE FROM deposit_codes WHERE code = ?').run(c.code);
  }
}

function pendingCodeFor(playerLower, t) {
  const c = db.prepare('SELECT * FROM deposit_codes WHERE player = ? AND used_at IS NULL AND expires_at > ? ORDER BY created_at DESC LIMIT 1').get(playerLower, t);
  return c ? { code: formatJoinCode(c.code), credits: c.credits, expiresAt: c.expires_at } : null;
}

// ---------- app ----------
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '50kb' }));
app.use(express.static(path.join(__dirname, 'public'), { index: false }));

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

app.get('/earn', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.type('html').send(renderEarnPage({
    adSeconds: AD_SECONDS,
    creditPerAd: CREDIT_PER_AD,
    depositHours: DEPOSIT_CODE_HOURS,
  }));
});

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

// Plugin redeems a player's deposit code: marks it used and tells the plugin how many credits to pay.
app.post('/api/earn/redeem', requireApiKey, (req, res) => {
  const serverId = String(req.body?.serverId || '').trim();
  const name = cleanPlayerName(req.body?.player);
  const code = normalizeDepositCode(req.body?.code);
  if (!SERVER_ID_RE.test(serverId)) return res.status(400).json({ ok: false, error: 'Invalid serverId' });
  if (!name) return res.status(400).json({ ok: false, error: 'Invalid player name' });
  if (code.length !== 8) return res.status(400).json({ ok: false, error: 'Wrong deposit code.' });
  const lower = name.toLowerCase();
  const t = now();
  const out = tx(() => {
    const c = db.prepare('SELECT * FROM deposit_codes WHERE code = ?').get(code);
    if (!c) return { status: 404, error: 'Wrong deposit code.' };
    if (c.used_at !== null) return { status: 409, error: 'This deposit code is already used.' };
    if (c.expires_at <= t) return { status: 410, error: 'This deposit code expired. Get a new code from the website.' };
    if (c.player !== lower) return { status: 403, error: 'This deposit code belongs to a different player.' };
    const p = db.prepare('SELECT * FROM players WHERE name_lower = ?').get(c.player);
    db.prepare('UPDATE deposit_codes SET used_at = ?, server_id = ? WHERE code = ?').run(t, serverId, code);
    return { credits: c.credits, player: p ? p.name : name };
  });
  if (out.error) return res.status(out.status).json({ ok: false, error: out.error });
  res.json({ ok: true, player: out.player, credits: out.credits });
});

// ---------- browser API: server connect ----------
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

// ---------- browser API: watch ads -> credits -> deposit code ----------
app.post('/api/earn/me', (req, res) => {
  const t = now();
  const out = tx(() => {
    const p = getOrCreatePlayer(req.body?.player, t);
    if (!p) return { status: 400, error: 'Enter your Minecraft username (2-24 letters, numbers, space, _ . -).' };
    refundExpiredCodes(p.name_lower, t);
    const fresh = db.prepare('SELECT * FROM players WHERE name_lower = ?').get(p.name_lower);
    return {
      player: { name: fresh.name, credits: fresh.credits },
      pendingCode: pendingCodeFor(fresh.name_lower, t),
    };
  });
  if (out.error) return res.status(out.status).json({ ok: false, error: out.error });
  res.json({ ok: true, ...out, adSeconds: AD_SECONDS, creditPerAd: CREDIT_PER_AD, depositHours: DEPOSIT_CODE_HOURS });
});

app.post('/api/earn/start', (req, res) => {
  const t = now();
  const p = getOrCreatePlayer(req.body?.player, t);
  if (!p) return res.status(400).json({ ok: false, error: 'Enter your Minecraft username (2-24 letters, numbers, space, _ . -).' });
  const cur = db.prepare('SELECT * FROM watch_sessions WHERE player = ? AND used = 0 AND expires_at > ? ORDER BY started_at DESC LIMIT 1')
    .get(p.name_lower, t);
  if (cur) {
    return res.json({ ok: true, token: cur.token, seconds: AD_SECONDS, readyAt: cur.ready_at, expiresAt: cur.expires_at, resumed: true });
  }
  db.prepare('DELETE FROM watch_sessions WHERE expires_at < ?').run(t - 86400000);
  const token = crypto.randomBytes(16).toString('hex');
  const readyAt = t + AD_SECONDS * 1000;
  const expiresAt = readyAt + 10 * 60 * 1000;
  db.prepare('INSERT INTO watch_sessions (token, player, started_at, ready_at, expires_at, used) VALUES (?, ?, ?, ?, ?, 0)')
    .run(token, p.name_lower, t, readyAt, expiresAt);
  res.json({ ok: true, token, seconds: AD_SECONDS, readyAt, expiresAt, resumed: false });
});

app.post('/api/earn/complete', (req, res) => {
  const token = String(req.body?.token || '').trim();
  const t = now();
  const s = token ? db.prepare('SELECT * FROM watch_sessions WHERE token = ?').get(token) : null;
  if (!s) return res.status(404).json({ ok: false, error: 'Ad session not found. Press "Start watching ad" again.' });
  if (s.used) return res.status(409).json({ ok: false, error: 'This ad was already claimed.' });
  if (t < s.ready_at) {
    const left = Math.ceil((s.ready_at - t) / 1000);
    return res.status(400).json({ ok: false, error: `Keep watching the ad. ${left} second(s) left.`, remainingSeconds: left });
  }
  if (t > s.expires_at) return res.status(410).json({ ok: false, error: 'This ad expired. Start a new ad.' });
  tx(() => {
    db.prepare('UPDATE watch_sessions SET used = 1 WHERE token = ?').run(token);
    db.prepare('UPDATE players SET credits = credits + ?, last_seen = ? WHERE name_lower = ?').run(CREDIT_PER_AD, t, s.player);
  });
  const p = db.prepare('SELECT * FROM players WHERE name_lower = ?').get(s.player);
  res.json({ ok: true, credits: CREDIT_PER_AD, balance: p ? p.credits : 0 });
});

app.post('/api/earn/deposit-code', (req, res) => {
  const t = now();
  const out = tx(() => {
    const p0 = getOrCreatePlayer(req.body?.player, t);
    if (!p0) return { status: 400, error: 'Enter your Minecraft username (2-24 letters, numbers, space, _ . -).' };
    const lower = p0.name_lower;
    refundExpiredCodes(lower, t);
    const cur = pendingCodeFor(lower, t);
    if (cur) {
      return { code: cur.code.replace('-', ''), credits: cur.credits, expiresAt: cur.expiresAt, balance: p0.credits };
    }
    const p = db.prepare('SELECT * FROM players WHERE name_lower = ?').get(lower);
    if (p.credits <= 0) return { status: 400, error: 'You have no credits yet. Watch an ad first.' };
    let code;
    do { code = randomCode(8); } while (db.prepare('SELECT 1 FROM deposit_codes WHERE code = ?').get(code));
    const expiresAt = t + Math.round(DEPOSIT_CODE_HOURS * 3600 * 1000);
    db.prepare('INSERT INTO deposit_codes (code, player, credits, created_at, expires_at) VALUES (?, ?, ?, ?, ?)')
      .run(code, lower, p.credits, t, expiresAt);
    db.prepare('UPDATE players SET credits = 0, last_seen = ? WHERE name_lower = ?').run(t, lower);
    return { code, credits: p.credits, expiresAt, balance: 0 };
  });
  if (out.error) return res.status(out.status).json({ ok: false, error: out.error });
  res.json({ ok: true, code: formatJoinCode(out.code), credits: out.credits, expiresAt: out.expiresAt, balance: out.balance });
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
