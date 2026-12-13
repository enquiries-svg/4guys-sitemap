// Builds stock/index.html, a plain "all stock" page listing every vehicle.
//
// Why: the /vehicles search page only shows 24 cars, and its "Next" button is a
// script, not a link, so Google can only follow links to those 24. Every other
// vehicle page is known to Google only from sitemap.xml, which it treats as low
// priority ("Discovered - currently not indexed"). This page gives Google a normal
// link to every vehicle, written straight into the HTML (no JavaScript needed).
//
// It is styled to match the /vehicles page (4Guys red, Barlow Condensed headings,
// Roboto cards) and is a real page people can use, so it is not hidden from anyone.
// Link to it from the main site footer, e.g. "All stock".
//
// Served by GitHub Pages at https://sitemap.4guys.co.nz/stock/
// Reads vehicles.json (written earlier in the same workflow run by
// build-search-index.js). Refuses to write if the stock list looks partial, so a
// bad night never replaces a good page with a near-empty one. Also makes sure the
// page itself is listed in sitemap.xml.
//
// Run with: node build-stock-page.js   (after build-search-index.js)

const fs = require('fs');
const path = require('path');

const INPUT_FILE = 'vehicles.json';
const OUTPUT_DIR = 'stock';
const OUTPUT_FILE = path.join(OUTPUT_DIR, 'index.html');
const SITEMAP_FILE = 'sitemap.xml';
const PAGE_URL = 'https://sitemap.4guys.co.nz/stock/';
const SITE = 'https://www.4guys.co.nz';
const MIN_VEHICLES = 150; // same guard as the landing-page price refresh
const FEATURED_COUNT = 8;
const LOGO_URL = 'https://images.squarespace-cdn.com/content/v1/5ed9898b8d9a667545a1ef44/1593656391625-APMPCMKRRCDJ63T7R92S/4Guys%2BLong%2BTransparent%2BBackground.png?format=300w';

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const money = (n) => '$' + Number(n).toLocaleString('en-NZ');
const kms = (n) => (n ? Number(n).toLocaleString('en-NZ') + 'km' : '');
// Same address format as sitemap.xml and the page's own canonical (with the slash).
const link = (v) => `${SITE}/vehicle-details/?id=${encodeURIComponent(v.id)}`;
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ') : '');
const shortTrans = (t) => ({ Automatic: 'Auto', Manual: 'Man' }[t] || t || '');
const slug = (m) => 'make-' + String(m).toLowerCase().replace(/[^a-z0-9]+/g, '-');

function splitTitle(v) {
  const head = `${v.year} ${v.make} ${v.model}`;
  const t = String(v.title || '').trim();
  const rest = t.toLowerCase().startsWith(head.toLowerCase())
    ? t.slice(head.length).trim()
    : t.replace(/^\d{4}\s+/, '');
  return { head, rest };
}

function nzDate(iso) {
  const d = iso ? new Date(iso) : new Date();
  return d.toLocaleDateString('en-NZ', { timeZone: 'Pacific/Auckland', day: 'numeric', month: 'short', year: 'numeric' });
}

function chips(v) {
  return ['Used', v.body, shortTrans(v.transmission), ['4WD', 'AWD'].includes(v.drive) ? v.drive : '',
    v.seats ? `Seats ${v.seats}` : '', kms(v.km), cap(v.fuel)]
    .filter(Boolean).map((b) => `<span class="chip">${esc(b)}</span>`).join('');
}

function card(v) {
  const { head, rest } = splitTitle(v);
  const img = v.image
    ? `<img src="${esc(v.image)}" alt="${esc(String(v.title || '').trim())}" loading="lazy" width="480" height="360">`
    : '';
  return `<article class="card">
<a class="ph" href="${link(v)}">${img}</a>
<div class="cb"><h3><a href="${link(v)}"><b>${esc(head)}</b> ${esc(rest)}</a></h3>
<div class="chips">${chips(v)}</div>
<div class="price">${money(v.price)}</div>
<a class="btn" href="${link(v)}">View Details</a></div>
</article>`;
}

function row(v) {
  const { head, rest } = splitTitle(v);
  const spec = [v.body, kms(v.km), cap(v.fuel), v.transmission].filter(Boolean).join(' · ');
  return `<li><a href="${link(v)}"><span class="rt"><b>${esc(head)}</b> <span class="trim">${esc(rest)}</span></span><span class="rs">${esc(spec)}</span><span class="rp">${money(v.price)}</span><span class="go" aria-hidden="true">View</span></a></li>`;
}

function build(data) {
  const cars = data.vehicles.filter((v) => v && v.id && v.price);
  // Newest cars that already have a real photo. When AutoPlay has no photo yet, the
  // feed's image URL reuses the vehicle's own id (image.ashx?id=<vehicle id>) and shows
  // an "Image coming soon" tile, so those are left out of the photo row (they are
  // still listed below with everything else).
  const hasPhoto = (v) => {
    const m = String(v.image || '').match(/[?&]id=(\d+)/);
    return Boolean(m) && m[1] !== String(v.id);
  };
  const featured = cars.filter(hasPhoto).sort((a, b) => Number(b.id) - Number(a.id)).slice(0, FEATURED_COUNT);

  const byMake = new Map();
  for (const v of cars) {
    if (!byMake.has(v.make)) byMake.set(v.make, []);
    byMake.get(v.make).push(v);
  }
  const makes = [...byMake.keys()].sort((a, b) => byMake.get(b).length - byMake.get(a).length || a.localeCompare(b));

  const jump = makes.map((m) => `<a href="#${slug(m)}">${esc(m)} <span>${byMake.get(m).length}</span></a>`).join('');
  const sections = makes.map((m) => {
    const list = byMake.get(m).sort((a, b) => String(a.model).localeCompare(String(b.model)) || b.year - a.year || a.price - b.price);
    return `<section class="make" id="${slug(m)}"><h2>${esc(m)} <span>${list.length}</span></h2><ul class="rows">${list.map(row).join('')}</ul></section>`;
  }).join('\n');

  const itemList = {
    '@context': 'https://schema.org', '@type': 'ItemList', name: 'Used cars for sale at 4Guys Autobarn',
    numberOfItems: cars.length,
    itemListElement: cars.map((v, i) => ({ '@type': 'ListItem', position: i + 1, url: link(v) })),
  };

  return `<!doctype html>
<html lang="en-NZ">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>All ${cars.length} Used Cars for Sale | 4Guys Autobarn Hamilton</title>
<meta name="description" content="All ${cars.length} used cars for sale at 4Guys Autobarn, Hamilton. Browse every car in the yard by make, with prices and kilometres.">
<link rel="canonical" href="${PAGE_URL}">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@700;800&family=Roboto:wght@400;500;700;900&display=swap" rel="stylesheet">
<style>
:root{--bg:#f2efe4;--ink:#1d1d1b;--soft:#414042;--red:#e30a21;--line:#ccc;--muted:#6b6a66;--hd:#f5f4f0}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 Roboto,system-ui,sans-serif;overflow-x:clip}
a{color:inherit}
.wrap{max-width:1300px;margin:0 auto;padding-left:max(4vw,16px);padding-right:max(4vw,16px)}
header{background:var(--hd);box-shadow:0 2px 6px rgba(0,0,0,.08)}
header .wrap{display:flex;align-items:center;justify-content:space-between;gap:16px;min-height:64px;flex-wrap:wrap}
header img{height:44px;width:auto;display:block}
nav{display:flex;gap:clamp(12px,2vw,30px);flex-wrap:wrap;font:700 19px/1 "Barlow Condensed",sans-serif;text-transform:uppercase}
nav a{text-decoration:none}nav a:hover{color:var(--red)}
.top{background:#fff;border-bottom:1px solid #e6e3d8}
.top .wrap{display:flex;justify-content:space-between;align-items:end;gap:20px;flex-wrap:wrap;padding-block:26px 22px}
h1{margin:0;font:800 clamp(30px,4vw,44px)/1.02 "Barlow Condensed",sans-serif;text-transform:uppercase}
h1 em{font-style:normal;color:var(--red)}
.sub{margin:6px 0 0;color:var(--muted);font-size:15px}
.cta{display:inline-flex;align-items:center;gap:10px;background:var(--red);color:#fff;text-decoration:none;font-weight:500;padding:12px 20px;border-radius:5px;white-space:nowrap}
.cta:hover{background:#c20819}
.jump{display:flex;flex-wrap:wrap;gap:8px;padding-block:18px 6px}
.jump a{text-decoration:none;font-size:14px;background:#fff;border:1px solid var(--line);border-radius:999px;padding:5px 12px;white-space:nowrap}
.jump a span{color:var(--red);font-weight:700}.jump a:hover{border-color:var(--red)}
h2{font:800 28px/1.1 "Barlow Condensed",sans-serif;text-transform:uppercase;margin:34px 0 14px}
h2 span{color:var(--red)}
.grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:26px}
.card{background:#fff;border:1px solid var(--line);border-radius:10px;overflow:hidden;display:flex;flex-direction:column}
.ph{display:block;background:#e9e9e9;aspect-ratio:4/3}
.ph img{display:block;width:100%;height:100%;object-fit:cover}
.cb{padding:12px 6px 8px;display:flex;flex-direction:column;gap:8px;flex:1}
.card h3{margin:0;font:400 16.8px/1.2 Roboto,sans-serif;color:var(--soft);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.card h3 a{text-decoration:none}.card h3 b{font-weight:900}
.chips{display:flex;flex-wrap:wrap;gap:4px}
.chip{font-size:12px;color:#777;border:1px solid #c9c9c9;border-radius:999px;padding:2px 8px;white-space:nowrap}
.price{margin-top:auto;background:#f3f3f3;text-align:center;font-weight:700;font-size:19.2px;color:#212529;padding:20px 0}
.btn{display:block;text-align:center;text-decoration:none;font-weight:700;font-size:14.4px;border:1px solid var(--red);border-radius:5px;padding:7px 0}
.btn:hover{background:var(--red);color:#fff}
.all{columns:2 560px;column-gap:36px}
.make{break-inside:avoid-column;margin-bottom:8px}
.make h2{margin:26px 0 10px;font-size:24px}
.rows{list-style:none;margin:0;padding:0;background:#fff;border:1px solid var(--line);border-radius:10px;overflow:hidden}
.rows li+li{border-top:1px solid #ebebeb}
.rows a{display:grid;grid-template-columns:minmax(0,1fr) auto auto;grid-template-areas:"t p g" "s p g";column-gap:14px;row-gap:2px;align-items:center;padding:10px 14px;text-decoration:none}
.rows a:hover{background:#fbf3f3}.rows a:hover .go{background:var(--red);color:#fff}
.rt{grid-area:t;font-size:15px;color:var(--soft);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.rt b{font-weight:900}
.trim{color:#6a6a6a}
.rs{grid-area:s;font-size:13px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rp{grid-area:p;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}
.go{grid-area:g;font-size:13px;font-weight:700;border:1px solid var(--red);border-radius:5px;padding:4px 10px}
footer{margin-top:48px;background:#1d1d1b;color:#e9e7df}
footer .wrap{display:flex;justify-content:space-between;flex-wrap:wrap;gap:16px;padding-block:28px;font-size:15px}
footer b{font:800 22px "Barlow Condensed",sans-serif;text-transform:uppercase;color:#fff}
footer a{color:#fff}
@media(max-width:1100px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:600px){.grid{gap:14px}nav{font-size:15px;gap:10px}header img{height:36px}.jump{flex-wrap:nowrap;overflow-x:auto;padding-bottom:10px}.rows a{grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"t p" "s g"}.go{justify-self:end}.cta{width:100%;justify-content:center}}
@media(max-width:420px){.grid{grid-template-columns:minmax(0,1fr)}}
</style>
</head>
<body>
<header><div class="wrap">
<a href="${SITE}/"><img src="${LOGO_URL}" alt="4Guys Autobarn" width="142" height="52"></a>
<nav><a href="${SITE}/vehicles">Vehicles</a><a href="${SITE}/car-finance">Finance</a><a href="${SITE}/service-centre">Workshop</a><a href="${SITE}/trading-or-selling">Sell</a><a href="${SITE}/blog">Blog</a><a href="${SITE}/contact-us">Contact</a></nav>
</div></header>
<div class="top"><div class="wrap">
<div><h1><em>${cars.length}</em> cars for sale</h1><p class="sub">Every car in the yard on one page, grouped by make. Updated daily, last updated ${esc(nzDate(data.updated))}.</p></div>
<a class="cta" href="${SITE}/vehicles">Search and filter stock <span aria-hidden="true">&rarr;</span></a>
</div></div>
<main class="wrap">
<div class="jump" aria-label="Jump to make">${jump}</div>
<h2>Just arrived</h2>
<div class="grid">${featured.map(card).join('\n')}</div>
<h2>All stock by make</h2>
<div class="all">${sections}</div>
</main>
<footer><div class="wrap">
<div><b>4Guys Autobarn</b><br>Hamilton, open 7 days a week</div>
<div><a href="mailto:enquiries@4guys.co.nz">enquiries@4guys.co.nz</a><br>(07) 849 0083</div>
</div></footer>
<script type="application/ld+json">${JSON.stringify(itemList).replace(/</g, '\\u003c')}</script>
</body>
</html>
`;
}

// Adds the stock page to sitemap.xml if it isn't already there. Safe to run every time.
function ensureInSitemap() {
  if (!fs.existsSync(SITEMAP_FILE)) return;
  const xml = fs.readFileSync(SITEMAP_FILE, 'utf8');
  if (xml.includes(`<loc>${PAGE_URL}</loc>`) || !xml.includes('</urlset>')) return;
  const today = new Date().toISOString().slice(0, 10);
  const entry = `<url>\n<loc>${PAGE_URL}</loc>\n<lastmod>${today}</lastmod>\n</url>\n`;
  fs.writeFileSync(SITEMAP_FILE, xml.replace('</urlset>', entry + '</urlset>'));
  console.log('Added the stock page to sitemap.xml');
}

function main() {
  const data = JSON.parse(fs.readFileSync(INPUT_FILE, 'utf8'));
  const count = Array.isArray(data.vehicles) ? data.vehicles.length : 0;
  if (count < MIN_VEHICLES) {
    console.error(`Only ${count} vehicles in ${INPUT_FILE} (need at least ${MIN_VEHICLES}). Keeping the previous stock page.`);
    process.exit(1);
  }
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  fs.writeFileSync(OUTPUT_FILE, build(data));
  console.log(`Wrote ${OUTPUT_FILE} with ${count} vehicles.`);
  ensureInSitemap();
}

main();
