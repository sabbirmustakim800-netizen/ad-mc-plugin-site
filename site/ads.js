// Ad units shown on the ad-only server page (/a/<slug>) and the watch-to-earn page (/earn).
// Each unit is a direct copy of the ad code given by the ad network.

const HEAD_SCRIPTS = `
<script data-cfasync="false" src="https://afders.org/1/4234360a68bcb12830ec70db5cfea0d0"></script>
<script data-cfasync="false" src="https://bicea.org/14/a1b42c885c45f33ae8e320a8defcbf4a"></script>
`;

const CONTAINER_UNIT = `
<script async fetchpriority="high" data-cfasync="false" src="https://bicea.org/21/96c1f90896ed86d6f4c509c475886eb7"></script>
<div id="container-96c1f90896ed86d6f4c509c475886eb7"></div>
`;

const DIRECT_LINK = 'https://arwf.org/4/3c427011782e658bf0e84a01a56c9e93';

// [key, width, height]
const IFRAME_UNITS = [
  ['231216d10888990d8e9796425823705c', 728, 90],
  ['d4a3735913505d7fd30295e8ff6cbde1', 468, 60],
  ['99d0c126c86c08eec5f6b115f15e7b9e', 300, 250],
  ['3f09a262dcfb21d3c3de462481a8ece2', 160, 300],
  ['af0caccd5487054dc7c24bde795b06fc', 320, 50],
  ['145c41e61ff7fe24040ac507ce0ed70d', 160, 600],
];

function iframeUnit(key, width, height) {
  return `<div class="unit" style="max-width:${width}px;min-height:${height}px">
<script>atOptions = {'key':'${key}','format':'iframe','height':${height},'width':${width},'params':{}};</script>
<script data-cfasync="false" src="https://bicea.org/22/${key}"></script>
</div>`;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function renderAdPage(serverName) {
  const units = IFRAME_UNITS.map(([key, w, h]) => iframeUnit(key, w, h)).join('\n');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Ads</title>
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #0d1117; color: #c9d1d9; }
  .wrap { max-width: 1000px; margin: 0 auto; padding: 16px 10px 40px; display: flex; flex-wrap: wrap; gap: 18px; align-items: flex-start; justify-content: center; }
  .unit { flex: 0 0 auto; overflow: hidden; display: flex; align-items: center; justify-content: center; }
  .unit iframe, .unit img { max-width: 100%; }
  .container-unit { width: 100%; min-height: 90px; }
  .offer { display: inline-block; padding: 10px 18px; border-radius: 8px; background: #1f6feb; color: #fff; font: 600 15px/1.2 Arial, sans-serif; text-decoration: none; }
  .offer:hover { background: #388bfd; }
</style>
${HEAD_SCRIPTS}
</head>
<body>
<!-- Ads for ${escapeHtml(serverName)} -->
<div class="wrap">
  <div class="container-unit">${CONTAINER_UNIT}</div>
  ${units}
  <div class="unit" style="width:100%"><a class="offer" href="${DIRECT_LINK}" target="_blank" rel="noopener sponsored">Sponsored offer</a></div>
</div>
</body>
</html>`;
}

/** Page where players watch a 30-second ad, earn credits, and get a deposit code. */
export function renderEarnPage({ adSeconds, creditPerAd, depositHours }) {
  const creditWord = creditPerAd === 1 ? 'credit' : 'credits';
  const modalAd = `${CONTAINER_UNIT}${iframeUnit('99d0c126c86c08eec5f6b115f15e7b9e', 300, 250)}`;
  const cfg = JSON.stringify({ adSeconds, creditPerAd, depositHours }).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Earn credits by watching ads</title>
<link rel="stylesheet" href="/style.css">
<style>
  .page.stack { flex-direction: column; align-items: center; justify-content: flex-start; gap: 18px; padding-bottom: 48px; }
  .earn h2 { margin: 0 0 6px; font-size: 17px; }
  .balance { margin: 18px 0 0; padding: 16px; border-radius: 10px; background: #0d1117; border: 1px solid #2b3441; display: flex; flex-direction: column; align-items: center; gap: 2px; }
  .balance-label { font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em; color: #9aa7b4; }
  .balance-num { font-size: 38px; font-weight: 800; color: #7ee2a8; line-height: 1.1; }
  .balance-who { font-size: 13px; color: #9aa7b4; }
  .code-box { margin-top: 18px; padding-top: 18px; border-top: 1px solid #2b3441; }
  .code-out { margin-top: 14px; text-align: center; }
  .code-value { font-family: Consolas, "Courier New", monospace; font-size: 26px; font-weight: 800; letter-spacing: 0.12em; color: #7ee2a8; background: #0d1117; border: 1px dashed #2f6b44; border-radius: 10px; padding: 12px; margin-bottom: 10px; user-select: all; word-break: break-all; }
  .watch { width: 100%; max-width: 520px; background: #161b22; border: 1px solid #2b3441; border-radius: 14px; padding: 24px 26px; text-align: center; box-shadow: 0 18px 50px rgba(0, 0, 0, 0.45); }
  .watch h2 { margin: 0 0 8px; font-size: 20px; }
  .big { width: 100%; padding: 15px 18px; font-size: 17px; }
  .watch .big { margin-top: 8px; }
  .tiny { font-size: 12px; margin: 10px 0 0; color: #9aa7b4; }
  .note-ok { margin-top: 14px; padding: 10px 12px; border-radius: 8px; background: #12331f; border: 1px solid #1f5a35; color: #7ee2a8; font-size: 14px; }
  .modal { position: fixed; inset: 0; background: rgba(1, 4, 9, 0.9); display: flex; align-items: center; justify-content: center; padding: 16px; z-index: 50; overflow-y: auto; }
  .modal[hidden] { display: none; }
  .modal-card { width: 100%; max-width: 420px; background: #161b22; border: 1px solid #2b3441; border-radius: 14px; padding: 20px; text-align: center; }
  .modal-head { font-size: 16px; font-weight: 700; margin-bottom: 6px; }
  .modal-timer { font-size: 34px; font-weight: 800; color: #7ee2a8; margin-bottom: 10px; }
  .ad-box { display: flex; flex-direction: column; gap: 10px; align-items: center; margin-bottom: 14px; min-height: 250px; }
  .ad-box .unit { overflow: hidden; display: flex; justify-content: center; }
  .ad-box iframe { max-width: 100%; }
</style>
${HEAD_SCRIPTS}
</head>
<body>
<main class="page stack">
  <section class="card earn">
    <div class="badge">ad-mc-plugin · rewards</div>
    <h1>Earn credits by watching ads</h1>
    <p class="sub">Watch a ${adSeconds}-second ad and earn ${creditPerAd} ${creditWord}. Then get a deposit code and enter it in the game with <code>/admc deposit CODE</code>.</p>

    <label for="player">Minecraft username</label>
    <div class="row">
      <input id="player" type="text" placeholder="Your in-game name" maxlength="24" spellcheck="false" autocomplete="off">
      <button id="loadBtn" type="button">Continue</button>
    </div>
    <div id="msg" class="error" hidden></div>

    <div id="account" hidden>
      <div class="balance">
        <div class="balance-label">Credits</div>
        <div id="balance" class="balance-num">0</div>
        <div id="who" class="balance-who"></div>
      </div>

      <div class="code-box">
        <h2>Deposit code</h2>
        <p class="sub">Get a code here, then enter it in-game: <code>/admc deposit CODE</code>. The server gives you the money.</p>
        <button id="codeBtn" type="button">Get deposit code</button>
        <div id="codeOut" class="code-out" hidden>
          <div id="codeValue" class="code-value"></div>
          <button id="copyCode" type="button" class="btn ghost">Copy code</button>
          <p id="codeInfo" class="sub"></p>
        </div>
      </div>
    </div>
  </section>

  <section class="watch">
    <h2>Start watching ad</h2>
    <p class="sub">One ad = ${adSeconds} seconds = ${creditPerAd} ${creditWord}. Keep this page open until the timer ends.</p>
    <button id="startBtn" type="button" class="big" disabled>Start watching ad</button>
    <p id="watchNote" class="tiny">Enter your Minecraft username above first.</p>
  </section>
</main>

<div id="adModal" class="modal" hidden>
  <div class="modal-card">
    <div class="modal-head">Your ad is playing…</div>
    <div class="modal-timer"><span id="timer">${adSeconds}</span>s</div>
    <div class="ad-box">${modalAd}</div>
    <button id="claimBtn" type="button" class="big" disabled>Wait ${adSeconds}s…</button>
  </div>
</div>

<script>window.ADMC_EARN = ${cfg};</script>
<script src="/earn.js"></script>
</body>
</html>`;
}
