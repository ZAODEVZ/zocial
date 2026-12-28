// Music over a post, used in a real Chrome with practice songs. Run: node test/drop.mjs <folder for pictures>
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const out = process.argv[2] || os.tmpdir(), PORT = 3431, CDP = 9347, SITE = `http://127.0.0.1:${PORT}/`, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chromePath = process.env.CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome'].find((p) => fs.existsSync(p)), profile = fs.mkdtempSync(path.join(os.tmpdir(), 'zocial-'));
const site = spawn(process.execPath, ['scripts/practice.mjs'], { env: { ...process.env, PORT: String(PORT), ZOCIAL_TEST: '1', ZOCIAL_DROPS: '1' }, stdio: 'inherit' }); let chrome, failed = 0;
try {
  const until = async (f, what, tries = 80) => { for (let i = 0; i < tries; i++) { try { const v = await f(); if (v) return v; } catch {} await sleep(150); } throw new Error('timed out: ' + what); };
  await until(async () => (await fetch(SITE)).ok, 'site', 200);
  chrome = spawn(chromePath, ['--headless=new', '--mute-audio', '--disable-gpu', `--remote-debugging-port=${CDP}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
  const tab = await until(async () => (await (await fetch(`http://127.0.0.1:${CDP}/json`)).json()).find((t) => t.type === 'page'), 'chrome', 300), ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const waiting = new Map(), problems = [];
  ws.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') problems.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') problems.push(`${m.params.entry.text} ${m.params.entry.url ?? ''}`); };
  const cdp = (method, params = {}) => new Promise((r, j) => { waiting.set(++id, (m) => (m.error ? j(new Error(m.error.message)) : r(m.result))); ws.send(JSON.stringify({ id, method, params })); });
  const js = async (expression) => { const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; };
  const size = (width, height) => cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 700 }), shot = async (name) => fs.writeFileSync(path.join(out, name), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  const text = (q = 'main') => js(`document.querySelector(${JSON.stringify(q)})?.innerText ?? ''`), has = (q) => js(`!!document.querySelector(${JSON.stringify(q)})`);
  // A real press, as a browser only lets sound start after one.
  const tap = async (q) => { const [x, y] = await js(`(()=>{const n=document.querySelector(${JSON.stringify(q)});n.scrollIntoView({block:'nearest',inline:'nearest'});const r=n.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`), e = { x, y, button: 'left', clickCount: 1 }; await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', ...e }); await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', ...e }); };
  const wide = () => js('document.documentElement.scrollWidth <= innerWidth'), open = async (h) => { await js(`location.hash=${JSON.stringify(h)}`); await sleep(100); }, state = (n) => js(`document.querySelectorAll('.drop')[${n}]?.dataset.s`);
  const check = async (name, f) => { try { await f(); console.log('PASS', name); } catch (e) { failed++; console.log('FAIL', name, '-', e.message, '|', problems.at(-1) ?? ''); await shot('fail.png').catch(() => {}); } };
  for (const d of ['Page', 'Runtime', 'Log']) await cdp(d + '.enable'); await size(390, 844); await cdp('Page.navigate', { url: SITE + '#/base' });
  await until(async () => (await js(`document.querySelectorAll('.drop .dname b .mv').length`)) > 10, 'posts with a song');

  await check('a song shows over words and over a photo, quiet until someone plays it, and the name is not written twice', async () => {
    assert.equal(await js(`document.querySelectorAll('.drop.on-words').length`), 1); assert.equal(await js(`document.querySelectorAll('.drop.on-pic').length`), 1);
    assert.doesNotMatch(await text('.drop .words'), /by Practice|songchainn/i); assert.equal(await state(0), 'idle'); await sleep(500); await shot('d1-feed-390.png');
  });
  await check('one tap: it starts where they picked, the words move, and only one song plays', async () => {
    await tap('.drop.on-words .dkey'); await until(async () => (await state(0)) === 'playing', 'playing');
    await until(() => js(`[...document.querySelectorAll('.drop.on-words .words .mv')].some(n=>n.style.transform)`), 'words move'); await sleep(900); await shot('d2-playing-390.png');
    assert.ok(await js(`[...document.querySelectorAll('.drop.on-words .words .mv')].filter(n=>n.style.transform).length > 3`)); assert.ok(await wide());
  });
  await check('scrolling to the next post mixes into its song', async () => {
    await js(`document.querySelector('.drop.on-pic').scrollIntoView({block:'center'})`); await until(async () => (await js(`document.querySelector('.drop.on-pic').dataset.s`)) === 'playing', 'next one plays'); assert.equal(await js(`document.querySelector('.drop.on-words').dataset.s`), 'idle'); await sleep(700); await shot('d3-photo-390.png');
  });
  await check('scrolled away it goes quiet, back again it plays, and Stop keeps it off', async () => {
    await js(`[...document.querySelectorAll('.post')].at(-1).scrollIntoView({block:'end'})`); await until(async () => (await js(`document.querySelectorAll('.drop[data-s=playing]').length`)) === 0, 'quiet');
    await js(`document.querySelector('.drop.on-pic').scrollIntoView({block:'center'})`); await until(async () => (await js(`document.querySelector('.drop.on-pic').dataset.s`)) === 'playing', 'again'); await tap('.drop.on-pic .dkey'); await sleep(300); await js(`document.querySelector('.drop.on-words').scrollIntoView({block:'center'})`); await sleep(1200); assert.equal(await js(`document.querySelectorAll('.drop[data-s=playing]').length`), 0);
  });
  await check('the crate: flip, it plays by itself, search, and tap when it hits', async () => {
    await js(`[...document.querySelectorAll('button')].find(b=>/Connect wallet/.test(b.innerText))?.click()`); await sleep(1200); await js(`document.querySelector('dialog .btn:last-child')?.click()`);
    await open('#/write'); await until(() => has('.write .tune'), 'pen'); await js(`{const t=document.getElementById('text');t.value='First one with a song on it.';t.dispatchEvent(new Event('input'))}`); await sleep(200); await shot('d4-write-390.png'); assert.ok(await wide());
    await tap('.write .tune'); await until(() => has('.rec.front'), 'crate'); await until(async () => (await js(`document.querySelector('.rec.front').dataset.s`)) === 'playing', 'plays by itself'); await sleep(500); await shot('d5-crate-390.png');
    await js(`document.querySelectorAll('.rec')[1].scrollIntoView({inline:'center',block:'nearest'})`); await until(async () => /Rain/.test(await text('.rec.front')) && (await js(`document.querySelector('.rec.front').dataset.s`)) === 'playing', 'the next one'); assert.equal(await js(`document.querySelectorAll('.rec[data-s=playing]').length`), 1);
    await js(`{const i=document.querySelector('dialog input');i.value='back room';i.dispatchEvent(new Event('input'))}`); await until(async () => (await js(`document.querySelectorAll('.rec').length`)) === 1, 'found'); await sleep(500);
    await tap('dialog .act'); await until(async () => (await js(`document.querySelector('.hits')?.dataset.s`)) === 'playing', 'the moment'); await sleep(2600); await tap('.hits'); await until(async () => /Starts at 0:0[1-4]/.test(await text('.told')), 'marked'); await sleep(200); await shot('d6-moment-390.png');
    await tap('dialog .act'); await until(() => has('.put .drop'), 'on the post'); await sleep(400); await shot('d7-added-390.png'); assert.match(await text('.put'), /Practice One/); assert.ok(await wide());
  });
  await check('written on Base, it comes back as a post with the song', async () => {
    await tap('.hold'); await until(() => has('dialog'), 'sure'); await tap('dialog .gold'); await until(async () => /^#\/done\/15/.test(await js('location.hash')), 'written', 120); await open('#/p/15'); await until(() => has('.main-post .drop.on-words'), 'shown'); await until(async () => /Practice One/.test(await text('.main-post .dname')), 'named'); assert.equal((await text('.main-post .words')).trim(), 'First one with a song on it.');
  });
  await check('30 seconds heard is one stream, reported once', async () => {
    const played = async () => (await fetch(SITE + 'practice/played')).json(); assert.deepEqual(await played(), []); await tap('.main-post .dkey'); await until(async () => (await played()).length === 1, 'counted', 260); assert.equal((await played())[0].song, '1'); assert.equal((await played())[0].player, 'zocial'); await sleep(1500); assert.equal((await played()).length, 1);
  });
  await check('it fits every screen', async () => {
    for (const [w, h] of [[320, 640], [768, 1024], [1024, 768], [1366, 768], [1920, 1080]]) { await size(w, h); await open('#/base'); await until(() => has('.drop.on-pic .shot img'), 'feed'); await js(`document.querySelector('.drop').scrollIntoView({block:'start'})`); await sleep(500); await shot(`d8-feed-${w}.png`); assert.ok(await wide(), 'feed ' + w);
      await open('#/write'); await until(() => has('.write .tune'), 'pen'); await sleep(150); await shot(`d8-write-${w}.png`); assert.ok(await wide(), 'write ' + w); await tap('.write .tune'); await until(() => has('.rec.front'), 'crate'); await sleep(700); await shot(`d8-crate-${w}.png`);
      if (w === 320 || w === 1366) { await tap('dialog .act'); await until(() => has('.hits'), 'moment'); await sleep(500); await shot(`d8-moment-${w}.png`); } await js(`[...document.querySelectorAll('dialog .btn')].at(-1).click()`); }
  });
  await check('no errors on the page', async () => assert.deepEqual(problems.filter((p) => !/favicon|weserv|practice%2Fback-room|practice\.invalid/.test(p)), []));
  await cdp('Browser.close').catch(() => {});
} catch (e) { failed++; console.log('STOPPED', e.message); }
finally { site.kill(); chrome?.kill(); await sleep(800); try { fs.rmSync(profile, { recursive: true, force: true }); } catch {} }
console.log(failed ? `${failed} FAILED` : 'ALL PASS'); process.exit(failed ? 1 : 0);
