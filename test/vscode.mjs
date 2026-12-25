// Drives a real VS Code window with a throwaway profile. Usage: node test/vscode.mjs view|chat|codex (they can run side by side)
import { chromium } from 'playwright-core';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const part = process.argv[2], port = { view: 9341, chat: 9342, codex: 9343 }[part], started = Date.now();
const A = '/Applications/Visual Studio Code.app/Contents/', root = path.resolve('.'), shots = path.join(root, '.test/shots');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ic-')), ws = path.join(profile, 'ws'), exts = path.join(profile, 'ext');
fs.mkdirSync(shots, { recursive: true }); fs.cpSync(path.join(root, '.test/samples'), ws, { recursive: true }); fs.mkdirSync(exts); fs.copyFileSync(path.join(ws, 'logo.svg'), path.join(ws, 'chosen.svg'));
const real = path.join(os.homedir(), '.vscode/extensions');
for (const p of { chat: ['anthropic.claude-code-', 'google.google-antigravity-'], codex: ['openai.chatgpt-'] }[part] ?? []) {
  const n = fs.readdirSync(real).filter(x => x.startsWith(p)).sort().at(-1);
  if (n) fs.cpSync(path.join(real, n), path.join(exts, n), { recursive: true });
}
execFileSync(A + 'Resources/app/bin/code', ['--install-extension', path.join(root, `image-comment-${JSON.parse(fs.readFileSync('package.json')).version}.vsix`), `--extensions-dir=${exts}`, `--user-data-dir=${profile}/u`], { stdio: 'ignore' });
fs.mkdirSync(path.join(profile, 'u/User'), { recursive: true });
fs.writeFileSync(path.join(profile, 'u/User/settings.json'), JSON.stringify({ 'security.workspace.trust.enabled': false, 'workbench.startupEditor': 'none', 'workbench.editorAssociations': { 'chosen.svg': 'imageComment.svg' }, 'telemetry.telemetryLevel': 'off', 'update.mode': 'none', 'workbench.colorTheme': 'Default Dark Modern' }));
const code = spawn(A + 'MacOS/' + fs.readdirSync(A + 'MacOS')[0], ['--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}/u`, `--extensions-dir=${exts}`, '--skip-welcome', '--skip-release-notes', '--disable-workspace-trust', ws], { stdio: 'ignore' });
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, what, ms = 15000) { const end = Date.now() + ms; let last; while (Date.now() < end) { try { const v = await fn(); if (v) return v; } catch (e) { last = e; } await wait(200); } throw new Error('Timed out: ' + what + ' ' + (last ?? '')); }
const check = (name, ok, extra = '') => { console.log(`[${part} ${((Date.now() - started) / 1000).toFixed(0)}s]`, ok ? 'PASS' : 'FAIL', name, extra); if (!ok) process.exitCode = 1; };
let browser;
try {
  browser = await until(() => chromium.connectOverCDP(`http://127.0.0.1:${port}`), 'connect', 30000);
  const page = await until(() => browser.contexts()[0].pages().find(p => p.url().includes('workbench')), 'window');
  page.setDefaultTimeout(6000);
  const errors = []; page.on('console', m => { if (m.type() === 'error' && /image-comment|Content Security/i.test(m.text() + m.location().url) && !/openai\.com|<script>|inline script/i.test(m.text())) errors.push(m.text()); });
  const shot = n => page.screenshot({ path: path.join(shots, n + '.png') });
  const old = new Set();
  const open = async f => {
    for (const x of page.frames()) old.add(x);
    await page.keyboard.press('Meta+P'); await wait(600); await page.keyboard.type(f); await wait(900); await page.keyboard.press('Enter');
    const v = await until(async () => { for (const x of page.frames()) if (!old.has(x) && await x.$('#picture').catch(() => null)) return x; }, `${f} viewer`);
    await until(async () => await v.isVisible('#picture') || (await v.textContent('#cover')) !== 'Loading', `${f} loaded`);
    return v;
  };
  const text = (v, id) => v.textContent('#' + id);
  // Drags between two image pixels.
  const drag = async (v, a, b) => {
    const r = await (await v.$('#picture')).boundingBox(), w = await v.evaluate(() => document.getElementById('img').naturalWidth), k = r.width / w, p = q => [r.x + q[0] * k, r.y + q[1] * k];
    await page.mouse.move(...p(a)); await page.mouse.down(); await page.mouse.move(...p([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])); await page.mouse.move(...p(b)); await page.mouse.up();
  };
  await page.waitForSelector('.explorer-viewlet [aria-label^="page.png"]', { timeout: 20000 }); await wait(1500);
  let v = await open('page.png');
  check('opens by default with its size', /800 × 600 pixels/.test(await text(v, 'message')), await text(v, 'message'));
  // VS Code asks once whether to keep a new default viewer. Answer it, as it covers other buttons.
  const keep = page.getByRole('button', { name: 'Keep Image Comment' }); await wait(800);
  if (await keep.isVisible().catch(() => false)) { await keep.click(); await wait(300); check('VS Code asks once about the default viewer', !(await keep.isVisible())); }
  const notes = path.join(ws, '.image-comments');
  if (part === 'view') {
    await shot('1-open');
    const r = await (await v.$('#picture')).boundingBox(), k = r.width / 800;
    await page.mouse.move(r.x + 300 * k, r.y + 150 * k); await wait(200);
    check('color under the pointer', /#e62828\s+x (299|300|301), y (149|150|151)/.test(await text(v, 'pixel')), await text(v, 'pixel'));
    await page.mouse.move(r.x + 750 * k, r.y + 300 * k); await wait(200);
    check('see-through color', /#00000000/.test(await text(v, 'pixel')), await text(v, 'pixel'));
    await page.mouse.move(r.x + 300 * k, r.y + 150 * k); await page.mouse.wheel(0, -300); await wait(300);
    check('scroll zooms around the pointer', /x (299|300|301), y (149|150|151)/.test((await page.mouse.move(r.x + 300 * k, r.y + 150 * k), await wait(200), await text(v, 'pixel'))) && await text(v, 'zoom') !== `${Math.round(k * 100)}%`, `${await text(v, 'zoom')} ${await text(v, 'pixel')}`);
    await v.click('#actual'); check('actual size', await text(v, 'zoom') === '100%');
    const b0 = await (await v.$('#picture')).boundingBox(); await drag(v, [300, 300], [350, 340]); const b1 = await (await v.$('#picture')).boundingBox();
    check('drag moves the image', Math.abs(b1.x - b0.x - 50) < 2 && Math.abs(b1.y - b0.y - 40) < 2);
    await v.click('#fit'); await v.click('#comment'); await drag(v, [300, 300], [301, 301]);
    check('tiny box refused', /too small/.test(await text(v, 'message')) && !(await v.isVisible('#form')));
    await page.keyboard.press('Enter'); check('keyboard can make a box', await v.isVisible('#form')); await page.keyboard.press('Escape'); check('Escape cancels', !(await v.isVisible('#form')));
    await v.click('#out'); await v.click('#comment'); await drag(v, [600, 300], [850, 500]);
    check('box stops at the image edge', /Boxed 20\d × 20\d pixels at x (599|600)/.test(await text(v, 'message')), await text(v, 'message'));
    await v.fill('#text', 'x'); await v.click('#add');
    check('no AI installed is explained', /Use Copy/.test(await text(v, 'formError')), await text(v, 'formError')); await v.click('#cancel');
    fs.copyFileSync(path.join(ws, 'tiny.png'), path.join(ws, 'page.png'));
    await until(async () => /^8 × 8/.test(await text(v, 'message')), 'refresh'); check('refreshes when the file changes', true);
    for (const f of ['photo #1.jpg', 'photo #1.gif', 'photo #1.bmp']) { v = await open(f); check(`${f} opens`, /800 × 600/.test(await text(v, 'message')), await text(v, 'message')); }
    v = await open('tiny.png'); await v.click('#in'); for (let i = 0; i < 14; i++) await v.click('#in'); await shot('2-tiny'); check('small image zooms in sharp', (await v.getAttribute('#picture', 'class')) === 'sharp', await text(v, 'zoom'));
    v = await open('broken.png'); check('damaged file is explained', /could not be shown/.test(await text(v, 'cover')), await text(v, 'cover'));
    // SVG files keep opening as text, so pick this viewer for one.
    await page.keyboard.press('Meta+P'); await wait(600); await page.keyboard.type('logo.svg'); await wait(900); await page.keyboard.press('Enter'); await wait(1200);
    check('SVG still opens as text', await page.isVisible('.monaco-editor .view-line'));
    v = await open('chosen.svg');
    check('SVG can be viewed, its scripts do not run', /pixels/.test(await text(v, 'message')) && (await v.title()) !== 'ran', await text(v, 'message')); await shot('3-svg');
  } else for (const target of part === 'codex' ? ['codex'] : ['claude', 'antigravity']) {
    if (target !== 'antigravity') { await page.keyboard.press('Meta+Shift+P'); await wait(700); await page.keyboard.type(target === 'codex' ? 'Open Codex Sidebar' : 'Claude Code: Open in Side Bar'); await wait(900); await page.keyboard.press('Enter'); await wait(4000); }
    if (target === 'codex') for (let i = 0; i < 8; i++) { let hit; for (const f of page.frames()) { const b = f.getByRole('button', { name: /^(Next|Done|Get started|Skip)$/ }).last(); if (f !== v && await b.isVisible().catch(() => false)) { await b.click(); hit = true; break; } } await wait(700); if (!hit && i > 1) break; }
    await v.click('#comment'); await drag(v, [210, 110], [390, 190]);
    await v.click('#add'); check('empty comment refused', /Write a comment/.test(await text(v, 'formError')));
    await v.fill('#text', 'make this button bigger'); await v.selectOption('#target', target); await shot(`4-${target}-form`); await v.click('#add');
    await until(async () => /Added to/.test(await text(v, 'message')) || await text(v, 'formError'), 'add result', 30000);
    check(`${target} accepted`, /Added to/.test(await text(v, 'message')), await text(v, 'formError'));
    let seen = '';
    await until(async () => { for (const f of page.frames()) { if (f === page.mainFrame() || f === v) continue; const t = await f.evaluate(() => document.body?.innerText + ' ' + [...document.querySelectorAll('img[alt],[aria-label],[title]')].map(e => `${e.alt ?? ''} ${e.getAttribute('aria-label') ?? ''} ${e.title ?? ''}`).join(' ')).catch(() => ''); const note = fs.readdirSync(notes).filter(x => x.endsWith('.md')).sort().at(-1); if (t.includes(note)) return seen = note; } }, 'note in chat', 12000).catch(() => {});
    // Antigravity shows an agreement before its first chat. Only the user can accept that, so the message box cannot be read here.
    let setup = false; for (const f of page.frames()) setup ||= await f.evaluate(() => /Before you get started/.test(document.body?.innerText)).catch(() => false);
    if (!seen && target === 'antigravity' && setup) console.log(`[${part}] SKIP note is visible in the antigravity chat (first-run agreement is showing)`);
    else { check(`note is visible in the ${target} chat`, !!seen, seen); if (!seen) for (const f of page.frames()) if (f !== v && f !== page.mainFrame()) console.log('FRAME', f.url().slice(0, 60), (await f.evaluate(() => document.body?.innerText).catch(e => e.message) ?? '').replace(/\s+/g, ' ').slice(0, 160)); } 
    if (target === 'antigravity' && !seen) console.log('first add was lost');
    await v.click('#again'); await until(async () => await v.isVisible('#again'), 'added again'); check('can add again without new files', fs.readdirSync(notes).filter(x => x.endsWith('.md')).length === (target === 'antigravity' ? 2 : 1));
    await wait(1000); await shot(`5-${target}-chat`);
  }
  if (part !== 'view') {
    const f = fs.readdirSync(notes); console.log(f.join(' ')); console.log(fs.readFileSync(path.join(notes, f.find(x => x.endsWith('.md'))), 'utf8').replaceAll(profile, ''));
    const png = fs.readFileSync(path.join(notes, f.find(x => x.endsWith('.png'))));
    const c = await v.evaluate(async b64 => { const b = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), x => x.charCodeAt(0))])); const x = Object.assign(document.createElement('canvas'), { width: b.width, height: b.height }).getContext('2d'); x.drawImage(b, 0, 0); const d = x.getImageData(0, 0, b.width, b.height).data; let red = 0; for (let i = 0; i < d.length; i += 4) red += d[i] === 230 && d[i + 1] === 40 && d[i + 2] === 40; return { w: b.width, h: b.height, red: red * 4 / d.length }; }, png.toString('base64'));
    check('picture shows exactly the boxed part', c.red === 1 && Math.abs(c.w - 180) < 3 && Math.abs(c.h - 80) < 3, JSON.stringify(c));
    check('notes are hidden from Git', fs.readFileSync(path.join(notes, '.gitignore'), 'utf8') === '*\n');
  }
  check('no page errors', !errors.length, errors.slice(0, 5).join('\n'));
} catch (e) { console.log('ERROR', e.message); process.exitCode = 1; await browser?.contexts()[0]?.pages()[0]?.screenshot({ path: path.join(shots, `error-${part}.png`) }).catch(() => {}); }
finally { await browser?.close().catch(() => {}); code.kill(); await wait(1500); fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); process.exit(); }
