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
  env: {
    ...process.env,
    PORT: String(PORT),
    API_KEY,
    BASE_URL: 'https://ads.example.test',
    DATA_DIR: dataDir,
    AD_SECONDS: '1',
    CREDIT_PER_AD: '2',
  },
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
  check('home links to rewards page', r.text.includes('href="/earn"'));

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

  // ---------- watch ads -> credits -> deposit code ----------
  const player = 'Steve';
  r = await req('GET', '/earn');
  check('earn page -> 200', r.status === 200);
  check('earn page has Start watching ad', r.text.includes('Start watching ad'));
  check('earn page has ad units', r.text.includes('bicea.org') && r.text.includes('99d0c126c86c08eec5f6b115f15e7b9e'));
  check('earn page has no join form', !r.text.includes('joinForm'));

  r = await req('POST', '/api/earn/me', { body: { player: 'x' } });
  check('earn invalid player -> 400', r.status === 400);
  r = await req('POST', '/api/earn/start', { body: { player: 'Bad<script>' } });
  check('watch start invalid player -> 400', r.status === 400);

  r = await req('POST', '/api/earn/me', { body: { player } });
  check('earn me -> new player with 0 credits', r.status === 200 && r.json.player.name === 'Steve' && r.json.player.credits === 0 && r.json.pendingCode === null, JSON.stringify(r.json));

  r = await req('POST', '/api/earn/deposit-code', { body: { player } });
  check('deposit code with no credits -> 400', r.status === 400);

  r = await req('POST', '/api/earn/start', { body: { player } });
  check('watch start -> token', r.status === 200 && r.json.ok === true && typeof r.json.token === 'string' && r.json.seconds === 1, JSON.stringify(r.json));
  const token = r.json.token;

  r = await req('POST', '/api/earn/complete', { body: { token } });
  check('complete before ad ends -> 400', r.status === 400 && r.json.remainingSeconds >= 1, JSON.stringify(r.json));

  r = await req('POST', '/api/earn/start', { body: { player } });
  check('watch start again resumes same session', r.json.token === token && r.json.resumed === true, JSON.stringify(r.json));

  await sleep(1100);
  r = await req('POST', '/api/earn/complete', { body: { token } });
  check('complete after ad ends adds credits', r.status === 200 && r.json.credits === 2 && r.json.balance === 2, JSON.stringify(r.json));
  r = await req('POST', '/api/earn/complete', { body: { token } });
  check('complete twice -> 409', r.status === 409);
  r = await req('POST', '/api/earn/complete', { body: { token: 'nope' } });
  check('complete unknown token -> 404', r.status === 404);

  r = await req('POST', '/api/earn/me', { body: { player } });
  check('me shows balance 2', r.json.player.credits === 2, JSON.stringify(r.json));

  r = await req('POST', '/api/earn/deposit-code', { body: { player } });
  check('deposit code created', r.status === 200 && /^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(r.json.code) && r.json.credits === 2 && r.json.balance === 0 && r.json.expiresAt > Date.now(), JSON.stringify(r.json));
  const depositCode = r.json.code;

  r = await req('POST', '/api/earn/deposit-code', { body: { player } });
  check('deposit code returns same pending code', r.json.code === depositCode && r.json.credits === 2, JSON.stringify(r.json));

  r = await req('POST', '/api/earn/me', { body: { player } });
  check('me shows pending code and 0 balance', r.json.player.credits === 0 && r.json.pendingCode?.code === depositCode, JSON.stringify(r.json));

  r = await req('POST', '/api/earn/redeem', { body: { serverId, code: depositCode, player }, headers: { 'X-API-Key': 'wrong' } });
  check('redeem wrong api key -> 401', r.status === 401);
  r = await req('POST', '/api/earn/redeem', { body: { serverId, code: depositCode, player: 'Alex' }, headers: key });
  check('redeem other player -> 403', r.status === 403, JSON.stringify(r.json));
  r = await req('POST', '/api/earn/redeem', { body: { serverId, code: 'ZZZZ-ZZZZ', player }, headers: key });
  check('redeem wrong code -> 404', r.status === 404);
  r = await req('POST', '/api/earn/redeem', { body: { serverId, code: depositCode.toLowerCase().replace('-', ' '), player: 'steve' }, headers: key });
  check('redeem ok (case-insensitive player, code without dash)', r.status === 200 && r.json.credits === 2 && r.json.player === 'Steve', JSON.stringify(r.json));
  r = await req('POST', '/api/earn/redeem', { body: { serverId, code: depositCode, player }, headers: key });
  check('redeem twice -> 409', r.status === 409);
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
