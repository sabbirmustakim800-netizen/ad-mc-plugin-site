const $ = (id) => document.getElementById(id);
const CFG = window.ADMC_EARN || { adSeconds: 30, creditPerAd: 1 };

let player = localStorage.getItem('admc_player') || '';
let watching = null;
let tickTimer = null;

function showMsg(text, ok = false) {
  const el = $('msg');
  if (!text) {
    el.hidden = true;
    return;
  }
  el.textContent = text;
  el.className = ok ? 'note-ok' : 'error';
  el.hidden = false;
}

async function api(path, body) {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body || {}),
  });
  const data = await res.json().catch(() => ({ ok: false, error: 'Bad response from site.' }));
  if (!res.ok || !data.ok) throw new Error(data.error || 'Something went wrong. Try again.');
  return data;
}

function creditWord(n) {
  return n === 1 ? 'credit' : 'credits';
}

function showCode(codeInfo, balance) {
  $('codeValue').textContent = codeInfo.code;
  const when = new Date(codeInfo.expiresAt).toLocaleString();
  $('codeInfo').textContent =
    `Worth ${codeInfo.credits} ${creditWord(codeInfo.credits)}. ` +
    `Use in-game: /admc deposit ${codeInfo.code}. Expires ${when}.`;
  $('codeOut').hidden = false;
  if (typeof balance === 'number') $('balance').textContent = balance;
}

function setAccount(data) {
  $('balance').textContent = data.player.credits;
  $('who').textContent = 'Playing as ' + data.player.name;
  $('account').hidden = false;
  $('startBtn').disabled = false;
  $('watchNote').textContent = 'Ready. Press the button to watch an ad.';
  if (data.pendingCode) showCode(data.pendingCode);
  else $('codeOut').hidden = true;
}

async function loadPlayer() {
  const name = $('player').value.trim();
  if (!name) {
    showMsg('Enter your Minecraft username first.');
    return;
  }
  try {
    showMsg('');
    $('loadBtn').disabled = true;
    const data = await api('/api/earn/me', { player: name });
    player = data.player.name;
    localStorage.setItem('admc_player', player);
    $('player').value = player;
    setAccount(data);
  } catch (e) {
    showMsg(e.message);
  } finally {
    $('loadBtn').disabled = false;
  }
}

$('loadBtn').addEventListener('click', loadPlayer);
$('player').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') loadPlayer();
});

function resetModal() {
  $('claimBtn').disabled = true;
  $('claimBtn').textContent = `Wait ${CFG.adSeconds}s…`;
  $('adModal').querySelector('.modal-head').textContent = 'Your ad is playing…';
  $('timer').textContent = CFG.adSeconds;
}

function closeModal() {
  $('adModal').hidden = true;
  document.body.style.overflow = '';
  clearInterval(tickTimer);
  resetModal();
}

function tick() {
  if (!watching) return;
  const left = Math.max(0, Math.ceil((watching.readyAt - Date.now()) / 1000));
  $('timer').textContent = left;
  if (left <= 0) {
    clearInterval(tickTimer);
    $('adModal').querySelector('.modal-head').textContent = 'Ad finished!';
    $('claimBtn').disabled = false;
    $('claimBtn').textContent = `Claim ${CFG.creditPerAd} ${creditWord(CFG.creditPerAd)}`;
  } else {
    $('claimBtn').textContent = `Wait ${left}s…`;
  }
}

function openModal() {
  resetModal();
  $('adModal').hidden = false;
  document.body.style.overflow = 'hidden';
  tick();
  clearInterval(tickTimer);
  tickTimer = setInterval(tick, 250);
}

$('startBtn').addEventListener('click', async () => {
  if (!player) {
    $('player').focus();
    return;
  }
  $('startBtn').disabled = true;
  try {
    showMsg('');
    const data = await api('/api/earn/start', { player });
    watching = { token: data.token, readyAt: data.readyAt };
    openModal();
  } catch (e) {
    showMsg(e.message);
    $('startBtn').disabled = false;
  }
});

$('claimBtn').addEventListener('click', async () => {
  if (!watching) return;
  $('claimBtn').disabled = true;
  try {
    const data = await api('/api/earn/complete', { token: watching.token });
    watching = null;
    closeModal();
    $('balance').textContent = data.balance;
    showMsg(`You earned ${data.credits} ${creditWord(data.credits)}! Your balance is ${data.balance}.`, true);
    $('startBtn').disabled = false;
  } catch (e) {
    watching = null;
    closeModal();
    $('startBtn').disabled = false;
    showMsg(e.message);
  }
});

$('codeBtn').addEventListener('click', async () => {
  if (!player) {
    $('player').focus();
    return;
  }
  $('codeBtn').disabled = true;
  try {
    showMsg('');
    const data = await api('/api/earn/deposit-code', { player });
    showCode(data, data.balance);
  } catch (e) {
    showMsg(e.message);
  } finally {
    $('codeBtn').disabled = false;
  }
});

$('copyCode').addEventListener('click', async () => {
  const val = $('codeValue').textContent;
  try {
    await navigator.clipboard.writeText(val);
  } catch {
    const range = document.createRange();
    range.selectNodeContents($('codeValue'));
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    document.execCommand('copy');
    sel.removeAllRanges();
  }
  $('copyCode').textContent = 'Copied!';
  setTimeout(() => {
    $('copyCode').textContent = 'Copy code';
  }, 1500);
});

if (player) {
  $('player').value = player;
  loadPlayer();
}
