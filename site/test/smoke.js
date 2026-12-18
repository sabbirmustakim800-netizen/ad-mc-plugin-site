import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const PORT = 3998;
const BASE = `http://127.0.0.1:${PORT}`;
const API_KEY = 'smoke-test-key';
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'admc-smoke-'));

const server = spawn(process.execPath, ['server.js'], {
  cwd: root,
  env: { ...process.env, PORT: String(PORT), API_KEY, BASE_URL: 'https://ads.example.test', DATA_DIR: dataDir },
  stdio: ['ignore', 'pipe', 'pipe'],
});

let failed = 0;
let passed = 0;
function check(name, cond, extra = '') {
  if (cond) { passed++; console.log('PASS ', name); }
  else { failed++; console.log('FAIL ', name, extra); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitReady() {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(BASE + '/');
      if (r.ok) return;
    } catch {}
    await sleep(100);
  }
  throw new Error('server did not start');
}

async function req(method, p, { body, headers } = {}) {
  const res = await fetch(BASE + p, {
    method,
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(headers || {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: res.status, json, text };
}

try {
  await waitReady();
  const key = { 'X-API-Key': API_KEY };
  const serverId = '11111111-2222-3333-4444-555555555555';

  let r = await req('GET', '/');
  check('GET / -> 200', r.status === 200);
  check('home has heading', r.text.includes('Advertise your server with this website'));

  r = await req('POST', '/api/server/register', { body: { serverId, name: 'Test Server' } });
  check('register without key -> 401', r.status === 401);
  r = await req('POST', '/api/server/register', { body: { serverId, name: 'Bad<script>' }, headers: key });
  check('register invalid name -> 400', r.status === 400);

  r = await req('POST', '/api/server/register', { body: { serverId, name: 'Test Server' }, headers: key });
  check('register ok', r.status === 200 && r.json?.ok === true, JSON.stringify(r.json));
  const joinCode = r.json.joinCode;
  const linkUrl = r.json.linkUrl;
  check('join code formatted XXXX-XXXX', /^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(joinCode), joinCode);
  check('ad link uses slug', /^https:\/\/ads\.example\.test\/a\/test-server-[a-z0-9]{4}$/.test(linkUrl), linkUrl);
  check('not linked before join', r.json.linked === false);

  r = await req('POST', '/api/server/register', { body: { serverId, name: 'Test Server' }, headers: key });
  check('register again keeps same code/link', r.json.joinCode === joinCode && r.json.linkUrl === linkUrl);

  r = await req('GET', '/api/server/status?serverId=' + serverId, { headers: key });
  check('status ok, not linked', r.status === 200 && r.json.linked === false);

  r = await req('POST', '/api/join', { body: { code: 'ZZZZ-ZZZZ' } });
  check('wrong code -> 404', r.status === 404 && r.json.ok === false);

  r = await req('POST', '/api/join', { body: { code: joinCode.toLowerCase().replace('-', ' ') } });
  check('join with code connects server', r.status === 200 && r.json.ok === true && r.json.server.linked === true, JSON.stringify(r.json));
  check('join returns server ad link', r.json.server.linkUrl === linkUrl);

  r = await req('GET', '/api/server/status?serverId=' + serverId, { headers: key });
  check('status shows linked', r.status === 200 && r.json.linked === true && r.json.linkedAt > 0);

  const slugPath = new URL(linkUrl).pathname;
  r = await req('GET', slugPath);
  check('ad page -> 200', r.status === 200);
  check('ad page has ad scripts', r.text.includes('afders.org') && r.text.includes('arwf.org') && r.text.includes('bicea.org'));
  check('ad page has all 6 iframe keys', ['231216d10888990d8e9796425823705c', 'd4a3735913505d7fd30295e8ff6cbde1', '99d0c126c86c08eec5f6b115f15e7b9e', '3f09a262dcfb21d3c3de462481a8ece2', 'af0caccd5487054dc7c24bde795b06fc', '145c41e61ff7fe24040ac507ce0ed70d'].every((k) => r.text.includes(k)));
  check('ad page has container unit', r.text.includes('container-96c1f90896ed86d6f4c509c475886eb7'));
  check('ad page has no join form', !r.text.includes('joinForm'));

  r = await req('GET', '/a/does-not-exist');
  check('unknown ad link -> 404', r.status === 404);

  r = await req('GET', '/api/server/status?serverId=' + serverId, { headers: key });
  check('views counted', r.json.views === 1, String(r.json.views));
} catch (e) {
  failed++;
  console.log('FAIL  unexpected error:', e);
} finally {
  server.kill();
  await sleep(100);
  fs.rmSync(dataDir, { recursive: true, force: true });
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
