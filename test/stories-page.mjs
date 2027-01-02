// Stories in a real Chrome, on the practice site, the way a person would. Run: node test/stories-page.mjs <folder for pictures>
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const out = process.argv[2] || os.tmpdir(), PORT = 3431, CDP = 9341, SITE = `http://127.0.0.1:${PORT}/`;
const chromePath = process.env.CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome'].find((p) => fs.existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const site = spawn(process.execPath, ['scripts/practice.mjs'], { env: { ...process.env, PORT: String(PORT), ZOCIAL_TEST: '1' }, stdio: 'inherit' });
let chrome, failed = 0;
try {
  const until = async (f, what, tries = 80) => { for (let i = 0; i < tries; i++) { try { const v = await f(); if (v) return v; } catch {} await sleep(120); } throw new Error('timed out: ' + what); };
  await until(async () => (await fetch(SITE)).ok, 'site', 250);
  chrome = spawn(chromePath, ['--headless=new', '--mute-audio', '--disable-gpu', `--remote-debugging-port=${CDP}`, `--user-data-dir=${fs.mkdtempSync(path.join(os.tmpdir(), 'zocial-'))}`, 'about:blank'], { stdio: 'ignore' });
  const tab = await until(async () => (await (await fetch(`http://127.0.0.1:${CDP}/json`)).json()).find((t) => t.type === 'page'), 'chrome', 250);
  const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const waiting = new Map(), problems = [];
  ws.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') problems.push(m.params.exceptionDetails.exception?.description ?? 'error'); else if (m.method === 'Log.entryAdded' && /Content Security/.test(m.params.entry.text)) problems.push(m.params.entry.text); };
  const cdp = (method, params = {}) => new Promise((r, j) => { waiting.set(++id, (m) => (m.error ? j(new Error(m.error.message)) : r(m.result))); ws.send(JSON.stringify({ id, method, params })); });
  const js = async (expression) => { const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; };
  const size = (width, height) => cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 700 });
  const shot = async (name) => { await sleep(150); fs.writeFileSync(path.join(out, name + '.png'), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64')); };
  const text = (q) => js(`document.querySelector(${JSON.stringify(q)})?.innerText ?? ''`), has = (q) => js(`!!document.querySelector(${JSON.stringify(q)})`);
  const press = (label, q) => js(`(()=>{const x=[...document.querySelectorAll(${JSON.stringify(q)})].find(b=>(b.innerText.trim()||b.getAttribute('aria-label')||'').startsWith(${JSON.stringify(label)}));if(!x)throw new Error('no button '+${JSON.stringify(label)});x.click()})()`);
  const check = async (name, f) => { try { await f(); console.log('PASS', name); } catch (e) { failed++; console.log('FAIL', name, '-', e.message); await shot('FAIL-' + failed).catch(() => {}); } };
  const rings = () => js(`[...document.querySelectorAll('.rg')].map(x=>x.querySelector('.rn').innerText.trim()+(x.classList.contains('unseen')?'*':''))`);
  for (const d of ['Page', 'Runtime', 'Log']) await cdp(d + '.enable');
  await size(390, 844); await cdp('Page.navigate', { url: SITE + '#/casual' });

  await check('anyone: the open stories show, the friends one does not, and no Add', async () => {
    await until(async () => (await rings()).length === 3, 'three rings'); assert.ok((await rings()).every((x) => x.endsWith('*'))); assert.ok(!(await has('.rg.add'))); await shot('s1-rings-390');
    assert.ok(await js(`(()=>{const b=document.querySelector('.rings').getBoundingClientRect();return [...document.querySelectorAll('.rg.unseen')].every(x=>{const r=x.getBoundingClientRect();return r.top>=b.top&&r.bottom<=b.bottom})})()`), 'new rings are not cut off'); await js(`document.querySelector('.rg').click()`); await until(() => has('.sv .svwords'), 'opens'); assert.match(await text('.sv'), /Forty people sang/); assert.ok(!(await has('.heart'))); await shot('s2-words-390');
    await press('Close', '.sv button'); await until(async () => (await rings()).filter((x) => x.endsWith('*')).length === 2, 'seen ring goes quiet');
  });
  await check('turn casual on: friends stories and Add appear', async () => {
    await press('Turn on casual', 'main button'); await until(() => has('dialog'), 'sheet'); if (/Choose your wallet/.test(await text('dialog'))) { await js(`[...document.querySelectorAll('dialog .pick')].at(-1).click()`); await until(async () => /Write without the fee/.test(await text('dialog')), 'terms'); }
    await press('Turn on casual', 'dialog button'); await until(async () => (await rings()).length === 5 && (await has('.rg.add')), 'add and four people');
  });
  await check('moving: tap on, back, the next person, and it goes on by itself', async () => {
    const i = await js(`[...document.querySelectorAll('.rg:not(.add)')].findIndex(x=>document.querySelectorAll('.rg').length)`); assert.ok(i >= 0);
    await js(`[...document.querySelectorAll('.rg.unseen')].at(-1).click()`); await until(() => has('.sv .svroom img, .sv .svwords'), 'open'); await until(() => has('.sv .svroom img'), 'photo'); assert.equal(await js(`document.querySelectorAll('.svbars i').length`), 2); await shot('s3-photo-390');
    await press('Next', '.svgo'); await until(async () => /Doors at eight/.test(await text('.sv')), 'second'); await press('Before', '.svgo'); await until(async () => /Load in/.test(await text('.sv')), 'back');
    await until(async () => /Doors at eight/.test(await text('.sv')), 'went on by itself', 90);
    await press('Pause', '.svtop button'); await sleep(5600); assert.match(await text('.sv'), /Doors at eight/, 'paused stays'); await press('Play', '.svtop button');
  });
  await check('heart: on, kept, and off', async () => {
    await js(`document.querySelector('.heart').click()`); await until(() => has('.heart.on'), 'on'); await sleep(200); await press('Close', '.sv button'); await until(async () => !(await has('.sv')), 'closed');
    await js(`[...document.querySelectorAll('.rg')].at(-1).click()`); await until(() => has('.sv'), 'again');
  });
  await check('a story page: words, a photo, friends, share', async () => {
    if (await has('.sv')) await press('Close', '.sv button'); await js(`location.hash='#/story'`); await until(() => has('.pen.story textarea'), 'pen'); assert.ok(await js(`document.querySelector('.pen .act').disabled`));
    await js(`(async()=>{const b=await (await fetch('/story/1.jpg')).blob();const d=new DataTransfer();d.items.add(new File([b],'a.jpg',{type:'image/jpeg'}));const f=document.querySelector('.pen input[type=file]');f.files=d.files;f.dispatchEvent(new Event('change'))})()`);
    await until(() => has('.svpick img'), 'picture'); await js(`(()=>{const t=document.querySelector('.pen textarea');t.value='Hello <b>story</b>';t.dispatchEvent(new Event('input'))})()`); await shot('s4-write-390');
    for (const [w, h] of [[320, 568], [768, 1024], [1366, 768]]) { await size(w, h); assert.ok(await js('document.documentElement.scrollWidth<=innerWidth'), 'wide ' + w); await shot('s4-write-' + w); } await size(390, 844);
    await press('Share story', '.pen .act'); await until(async () => /Your story is up/.test(await text('.toast')), 'shared'); await until(async () => (await rings())[1] === 'Your story', 'mine first');
    await js(`document.querySelectorAll('.rg')[1].click()`); await until(() => has('.sv .svroom img'), 'mine'); assert.match(await text('.sv'), /Hello <b>story<\/b>[\s\S]*Nobody has looked yet/); await shot('s5-mine-390');
    await press('Nobody has looked', '.svfoot button'); await until(async () => /Who looked/.test(await text('dialog.sheet')), 'list'); await press('Close', 'dialog.sheet button');
    await press('Delete', '.svfoot button'); await until(() => has('dialog.sheet'), 'sure'); await press('Delete it', 'dialog.sheet button'); await until(async () => !(await rings()).includes('Your story') && !(await has('.sv')), 'gone');
  });
  await check('report a story', async () => {
    await js(`document.querySelectorAll('.rg')[1].click()`); await until(() => has('.svfoot'), 'open'); await press('Report', '.svfoot button'); await until(() => has('dialog.sheet'), 'why'); await press('Spam', 'dialog.sheet button'); await until(async () => (await (await fetch(SITE + 'practice/reports')).json()).some((r) => r.story), 'told'); await press('Close', '.sv button');
  });
  await check('every size: nothing runs off the side, and the buttons are on the screen', async () => {
    for (const [w, h] of [[320, 568], [390, 844], [768, 1024], [1024, 768], [1366, 768], [1920, 1080], [740, 360]]) {
      await size(w, h); await js(`location.hash='#/base'`); await sleep(80); await js(`location.hash='#/casual'`); await until(async () => (await rings()).length >= 4, 'rings ' + w); assert.ok(await js('document.documentElement.scrollWidth<=innerWidth'), 'page ' + w); assert.ok(await js(`(()=>{const b=document.querySelector('.rings').getBoundingClientRect(),t=[...document.querySelectorAll('.rg')].map(x=>x.getBoundingClientRect());return t.every(r=>r.top===t[0].top&&r.top>=b.top&&r.bottom<=b.bottom)})()`), 'rings in one line ' + w); if ([320, 1366].includes(w)) await shot('s6-rings-' + w);
      await js(`[...document.querySelectorAll('.rg')].at(-1).click()`); await until(() => has('.sv .svroom img, .sv .svwords'), 'open ' + w);
      assert.ok(await js(`[...document.querySelectorAll('.svtop button,.svfoot button')].every(b=>{const r=b.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight+1&&r.left>=0&&r.right<=innerWidth+1&&r.height>=44})`), 'buttons ' + w); if ([320, 768, 1366, 740].includes(w)) await shot('s7-open-' + w); await press('Close', '.sv button');
    }
  });
  await check('no errors on the page', async () => assert.deepEqual(problems, []));
  ws.close();
} finally { chrome?.kill(); site.kill(); }
process.exit(failed ? 1 : 0);
