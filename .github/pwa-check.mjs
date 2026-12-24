// Checks a static web app before it goes live on GitHub Pages. No packages needed, just Node.
// node .github/pwa-check.mjs [folder]
// Fails (exit 1) on: a script with a syntax error, a file the page or manifest points at that
// isn't there (letter case counts, since GitHub Pages is case-sensitive and Windows isn't),
// a broken manifest, a service worker precaching a missing file, or app files changed
// without a CACHE_VERSION bump (visitors would keep the old cached app).
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, posix } from 'node:path';

const root = process.argv[2] || '.';
const problems = [];
const ok = [];
const read = p => readFileSync(join(root, p), 'utf8');

// exact-case existence: walk each folder name instead of trusting the file system
function existsExact(rel) {
  let dir = root;
  for (const part of rel.split('/').filter(Boolean)) {
    if (part === '.') continue;
    if (!existsSync(dir) || !readdirSync(dir).includes(part)) return false;
    dir = join(dir, part);
  }
  return true;
}
const local = ref => ref && !/^([a-z]+:|\/\/|#|data:|mailto:|tel:|javascript:|\{|\$)/i.test(ref);
const clean = (ref, from = '') => posix.normalize(posix.join(posix.dirname(from), decodeURIComponent(ref.split(/[?#]/)[0]))).replace(/^\.\//, '').replace(/^\//, '');

const pages = readdirSync(root, { recursive: true })
  .map(String).map(p => p.replaceAll('\\', '/'))
  .filter(p => p.endsWith('.html') && !p.startsWith('node_modules/') && !p.startsWith('.'));
if (!pages.length) problems.push('no .html page found');
const tmp = mkdtempSync(join(tmpdir(), 'pwa-check-'));
let manifestPath = null;

for (const page of pages) {
  const html = read(page);
  // 1. every inline script must parse
  let n = 0;
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attrs = m[1];
    if (/\bsrc=/.test(attrs) || /type=["'](?!module|text\/javascript)/i.test(attrs)) continue;
    const file = join(tmp, `s${n++}.${/type=["']module/i.test(attrs) ? 'mjs' : 'js'}`);
    writeFileSync(file, m[2]);
    try { execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' }); }
    catch (e) { problems.push(`${page}: inline script ${n} has a syntax error: ${String(e.stderr).split('\n').find(l => /Error/.test(l)) || 'see node --check'}`); }
  }
  ok.push(`${page}: ${n} inline script(s) parse`);
  // 2. every local file the page points at must exist
  for (const m of html.matchAll(/\b(?:src|href)=["']([^"']+)["']/gi)) {
    const ref = m[1];
    if (!local(ref)) continue;
    const rel = clean(ref, page);
    if (rel === '' || rel.endsWith('/')) continue;
    if (!existsExact(rel)) problems.push(`${page} points at ${ref}, which isn't in the repo (check letter case)`);
    if (/rel=["']manifest/i.test(html.slice(Math.max(0, m.index - 80), m.index + 80)) && rel.endsWith('json')) manifestPath = rel;
  }
}

// 3. external .js files must parse
for (const f of readdirSync(root, { recursive: true }).map(String).map(p => p.replaceAll('\\', '/'))) {
  if (!/\.m?js$/.test(f) || f.startsWith('node_modules/') || f.startsWith('.')) continue;
  try { execFileSync(process.execPath, ['--check', join(root, f)], { stdio: 'pipe' }); }
  catch (e) { problems.push(`${f} has a syntax error: ${String(e.stderr).split('\n').find(l => /Error/.test(l)) || ''}`); }
}

// 4. manifest
if (!manifestPath && existsExact('manifest.json')) manifestPath = 'manifest.json';
if (manifestPath && existsExact(manifestPath)) {
  try {
    const mf = JSON.parse(read(manifestPath));
    for (const icon of mf.icons || []) {
      const rel = clean(icon.src, manifestPath);
      if (!existsExact(rel)) problems.push(`manifest icon ${icon.src} is missing (check the folder and letter case)`);
    }
    if (!(mf.icons || []).some(i => /(^|\s)(192x192|512x512)(\s|$)/.test(i.sizes || ''))) problems.push('manifest has no 192x192 or 512x512 icon, so phones won\'t offer "Install app"');
    ok.push(`${manifestPath}: ${(mf.icons || []).length} icon(s) checked`);
  } catch (e) { problems.push(`${manifestPath} isn't valid JSON: ${e.message}`); }
}

// 5. service worker precache list and cache version
const swPath = ['service-worker.js', 'sw.js'].find(existsExact);
if (swPath) {
  const sw = read(swPath);
  for (const m of sw.matchAll(/["'`]((?:\.\/|\/)?[\w\-./]+\.(?:html|js|mjs|css|json|png|jpg|jpeg|svg|webp|ico|woff2?|mp3|ogg|wav))["'`]/g)) {
    const rel = clean(m[1], swPath);
    if (!existsExact(rel)) problems.push(`${swPath} precaches ${m[1]}, which isn't in the repo`);
  }
  const ver = sw.match(/(CACHE_VERSION|CACHE_NAME|VERSION)\s*=\s*["'`]([^"'`]+)["'`]/);
  if (!ver) problems.push(`${swPath} has no CACHE_VERSION constant to bump`);
  else {
    let changed = [];
    let before = null;
    try {
      changed = execFileSync('git', ['-C', root, 'diff', '--name-only', 'HEAD~1', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').filter(Boolean);
      before = execFileSync('git', ['-C', root, 'show', `HEAD~1:${swPath}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    } catch { /* first commit or shallow history: nothing to compare */ }
    const appChanged = changed.some(f => !f.startsWith('.github/') && !/\.md$/i.test(f) && f !== swPath);
    const oldVer = before && before.match(/(CACHE_VERSION|CACHE_NAME|VERSION)\s*=\s*["'`]([^"'`]+)["'`]/);
    if (appChanged && oldVer && oldVer[2] === ver[2]) problems.push(`app files changed but ${ver[1]} is still "${ver[2]}", so visitors keep the old version. Bump it.`);
    else ok.push(`${swPath}: ${ver[1]} "${ver[2]}"`);
  }
}

for (const line of ok) console.log('ok   ' + line);
for (const line of problems) console.log('FAIL ' + line);
console.log(problems.length ? `\n${problems.length} problem(s). Not deploying.` : '\nAll checks passed.');
process.exit(problems.length ? 1 : 0);
