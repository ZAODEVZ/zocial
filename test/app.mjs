// The real site (public/, live Base) in a Chrome that acts like a phone. Signs and sends nothing. Run: node test/app.mjs <folder for pictures> [address]
import assert from 'node:assert/strict'; import { spawn } from 'node:child_process'; import fs from 'node:fs'; import http from 'node:http'; import os from 'node:os'; import path from 'node:path';
const out = process.argv[2] || os.tmpdir(), PORT = 3422, CDP = 9338, SITE = process.argv[3] || `http://127.0.0.1:${PORT}/`, ROOT = path.resolve(import.meta.dirname, '../public');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.png': 'image/png' };
const server = http.createServer((q, s) => { const f = path.join(ROOT, q.url.split('?')[0].replace(/\/$/, '/index.html')); if (!f.startsWith(ROOT) || !fs.existsSync(f)) return s.writeHead(404).end(); s.writeHead(200, { 'content-type': TYPES[path.extname(f)] ?? 'text/plain' }).end(fs.readFileSync(f)); }).listen(PORT, '127.0.0.1');
const chromePath = process.env.CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome'].find((p) => fs.existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), profile = fs.mkdtempSync(path.join(os.tmpdir(), 'zocial-app-'));
const until = async (f, what, tries = 130) => { for (let i = 0; i < tries; i++) { try { const v = await f(); if (v) return v; } catch {} await sleep(150); } throw new Error('timed out: ' + what); };
const chrome = spawn(chromePath, ['--headless=new', '--disable-gpu', `--remote-debugging-port=${CDP}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
let failed = 0; const check = async (name, f) => { try { await f(); console.log('PASS', name); } catch (e) { failed++; console.log('FAIL', name, '-', e.message); } };
try {
  const tab = await until(async () => (await (await fetch(`http://127.0.0.1:${CDP}/json`)).json()).find((t) => t.type === 'page'), 'chrome');
  const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const waiting = new Map(), said = [], went = [];
  ws.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id); } else if (m.method === 'Log.entryAdded') said.push(m.params.entry.text + (m.params.entry.url ? ' ' + m.params.entry.url : '')); else if (m.method === 'Runtime.exceptionThrown') said.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); else if (m.method === 'Page.frameRequestedNavigation') went.push(m.params.url); };
  const cdp = (method, params = {}) => new Promise((r, j) => { waiting.set(++id, (m) => (m.error ? j(new Error(m.error.message)) : r(m.result))); ws.send(JSON.stringify({ id, method, params })); });
  const js = async (expression, userGesture = false) => { const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; };
  const shot = async (name) => fs.writeFileSync(path.join(out, name), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  const press = (t) => js(`(()=>{const b=[...document.querySelectorAll('dialog button,main button')].find(x=>x.innerText.replace(/^\\w\\n+/,'').trim().startsWith(${JSON.stringify(t)}));if(!b)throw new Error('no button '+${JSON.stringify(t)});if(b.disabled)throw new Error('not ready '+${JSON.stringify(t)});b.click()})()`, true);
  const phone = async (ua) => { await cdp('Emulation.setUserAgentOverride', { userAgent: ua }); await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 1, mobile: true }); await cdp('Emulation.setTouchEmulationEnabled', { enabled: true }); await cdp('Page.navigate', { url: SITE + '?t=' + Math.random() }); await until(() => js(`!!document.querySelector('main .none-yet, main .post:not(.bone)')`), 'feed'); };
  for (const d of ['Page', 'Runtime', 'Log']) await cdp(d + '.enable');
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `if(/iPhone/.test(navigator.userAgent))addEventListener('beforeinstallprompt',e=>{e.preventDefault();e.stopImmediatePropagation()});window.__opened=[];window.open=(u)=>{__opened.push(String(u));return {closed:false,close(){},focus(){},postMessage(){}}};` });
  await phone('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36');
  await check('it can be installed as an app', async () => {
    const m = await cdp('Page.getAppManifest'); assert.deepEqual(m.errors, []); assert.equal(JSON.parse(m.data).display, 'standalone');
    const { installabilityErrors: e } = await cdp('Page.getInstallabilityErrors'); assert.deepEqual(e.map((x) => x.errorId).filter((x) => x !== 'in-incognito'), []);
    assert.ok(await js(`!!document.querySelector('.getcard') && document.documentElement.scrollWidth <= innerWidth`)); await shot('app-1-home.png');
  });
  await check('a wallet with a name shows it', async () => { await js(`location.hash='#/p/1'`); await until(() => js(`document.querySelector('.main-post .who b')?.textContent === 'zaal.eth'`), 'zaal.eth'); await until(() => js(`!!document.querySelector('.main-post .shot img')`), 'photo'); await shot('app-4-no1.png'); await js(`location.hash='#/'`); await until(() => js(`document.querySelector('.post .who b')?.textContent === 'zaal.eth'`), 'name in the feed'); });
  await check('phone: the wallet list loads', async () => {
    await press('Connect'); await until(() => js(`document.querySelectorAll('dialog .pick:not(:disabled)').length === 2`), 'both wallets ready'); await shot('app-2-wallets.png');
  });
  await check('Base Account opens its own window from inside the app', async () => { await press('Base Account'); assert.match(await until(() => js(`window.__opened[0]`), 'window'), /^https:\/\/keys\.coinbase\.com\/connect/); });
  await phone('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1');
  await check('iPhone: how to put it on the home screen', async () => { await js(`document.querySelector('.getcard .btn').click()`); await until(() => js(`/Add to Home Screen/.test(document.querySelector('dialog')?.innerText)`), 'steps'); await shot('app-3-iphone.png'); await press('Close'); });
  await check('MetaMask: jumps to the app', async () => {
    await press('Connect'); await until(() => js(`document.querySelectorAll('dialog .pick:not(:disabled)').length === 2`), 'ready'); await press('MetaMask');
    await until(async () => went.some((u) => /^(metamask:|https:\/\/metamask\.app\.link)/.test(u)) || (await js(`window.__opened.some(u=>/metamask/.test(u))`)), 'jump to MetaMask'); 
  });
  await check('nothing blocked or broken on the page', async () => assert.deepEqual(said.filter((t) => !/favicon|ERR_UNKNOWN_URL_SCHEME|^Banner not shown|^Failed to launch 'metamask:'/.test(t)), []));
  console.log('went:', went.filter((u) => !u.startsWith(SITE)).map((u) => u.slice(0, 60)));
} catch (e) { failed++; console.log('STOPPED', e.message); } finally { chrome.kill(); server.close(); await sleep(500); try { fs.rmSync(profile, { recursive: true, force: true }); } catch {} console.log(failed ? `${failed} FAILED` : 'ALL PASS'); process.exit(failed ? 1 : 0); }
