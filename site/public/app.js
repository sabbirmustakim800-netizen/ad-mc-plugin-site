const $ = (id) => document.getElementById(id);

const form = $('joinForm');
const input = $('code');
const btn = $('joinBtn');
const errorBox = $('error');
const result = $('result');

function showError(msg) {
  errorBox.textContent = msg;
  errorBox.hidden = false;
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  errorBox.hidden = true;
  const code = input.value.trim();
  if (!code) return;
  btn.disabled = true;
  btn.textContent = 'Connecting…';
  try {
    const res = await fetch('/api/join', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code }),
    });
    const data = await res.json().catch(() => ({ ok: false, error: 'Bad response from site.' }));
    if (!res.ok || !data.ok) {
      showError(data.error || 'Could not connect. Try again.');
      return;
    }
    $('serverName').textContent = data.server.name;
    $('adLink').value = data.server.linkUrl;
    $('openAd').href = data.server.linkUrl;
    result.hidden = false;
    input.value = '';
  } catch {
    showError('Could not reach the website. Check your connection.');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Connect';
  }
});

$('copyBtn').addEventListener('click', async () => {
  const val = $('adLink').value;
  try {
    await navigator.clipboard.writeText(val);
    $('copyBtn').textContent = 'Copied!';
  } catch {
    $('adLink').select();
    document.execCommand('copy');
    $('copyBtn').textContent = 'Copied!';
  }
  setTimeout(() => { $('copyBtn').textContent = 'Copy'; }, 1500);
});

$('againBtn').addEventListener('click', () => {
  result.hidden = true;
  errorBox.hidden = true;
  input.focus();
});

// Prefill from ?code=XXXX-XXXX
const q = new URLSearchParams(location.search).get('code');
if (q) {
  input.value = q;
  form.requestSubmit();
}
