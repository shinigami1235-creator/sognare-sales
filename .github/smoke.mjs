// Opens the app in a real browser and fails if the page throws, logs an error, or a file 404s.
// npm install --no-save playwright@1 && npx playwright install --with-deps chromium && node .github/smoke.mjs [folder] [page]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, normalize } from 'node:path';
import { chromium } from 'playwright';

const root = process.argv[2] || '.';
const page = process.argv[3] || 'index.html';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(req.url.split('?')[0])).replace(/^(\.\.[/\\])+/, '');
  try {
    const body = await readFile(join(root, path.endsWith('/') ? path + 'index.html' : path));
    res.writeHead(200, { 'content-type': types[extname(path)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('missing'); }
}).listen(0);
const url = `http://localhost:${server.address().port}/${page}`;
const errors = [];
const browser = await chromium.launch();
const tab = await browser.newPage();
tab.on('pageerror', e => errors.push(`page error: ${e.message}`));
tab.on('console', m => { if (m.type() === 'error') errors.push(`console error: ${m.text()}`); });
tab.on('response', r => { if (r.status() >= 400 && r.url().startsWith('http://localhost')) errors.push(`${r.status()}: ${r.url()}`); });
await tab.goto(url, { waitUntil: 'load' });
await tab.waitForTimeout(1500);   // let start-up code and the service worker run
const title = await tab.title();
await browser.close();
server.close();
console.log(`opened ${page} ("${title}")`);
for (const e of errors) console.log('FAIL ' + e);
console.log(errors.length ? `${errors.length} problem(s). Not deploying.` : 'Page loads clean.');
process.exit(errors.length ? 1 : 0);
