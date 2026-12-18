// Ad units shown on the ad-only server page (/a/<slug>).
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
