// Uses the practice site in a real Chrome the way a person would. Run: node test/browser.mjs <folder for pictures>
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const out = process.argv[2] || os.tmpdir(), PORT = 3421, CDP = 9337, SITE = `http://127.0.0.1:${PORT}/`;
const chromePath = process.env.CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome'].find((p) => fs.existsSync(p));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'zsocial-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const site = spawn(process.execPath, ['scripts/practice.mjs'], { env: { ...process.env, PORT: String(PORT) }, stdio: 'inherit' });
const chrome = spawn(chromePath, ['--headless=new', '--disable-gpu', `--remote-debugging-port=${CDP}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
let failed = 0;
try {
  const until = async (f, what, tries = 100) => { for (let i = 0; i < tries; i++) { try { const v = await f(); if (v) return v; } catch {} await sleep(150); } throw new Error('timed out: ' + what); };
  await until(async () => (await fetch(SITE)).ok, 'site');
  const tab = await until(async () => (await (await fetch(`http://127.0.0.1:${CDP}/json`)).json()).find((t) => t.type === 'page'), 'chrome');
  const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const waiting = new Map(), problems = [];
  ws.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') problems.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') problems.push(m.params.entry.text + ' ' + (m.params.entry.url || '')); };
  const cdp = (method, params = {}) => new Promise((r, j) => { waiting.set(++id, (m) => (m.error ? j(new Error(m.error.message)) : r(m.result))); ws.send(JSON.stringify({ id, method, params })); });
  const js = async (expression) => { const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; };
  const size = (width, height, mobile = false) => cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  const shot = async (name) => fs.writeFileSync(path.join(out, name), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  const status = () => js(`document.getElementById('status').textContent`);
  const type = (t) => js(`(()=>{const x=document.getElementById('text');x.value=${JSON.stringify(t)};x.dispatchEvent(new Event('input'))})()`);
  const check = async (name, f) => { try { await f(); console.log('PASS', name); } catch (e) { failed++; console.log('FAIL', name, '-', e.message); } };
  for (const d of ['Page', 'Runtime', 'Log']) await cdp(d + '.enable');
  await size(1100, 1000); await cdp('Page.navigate', { url: SITE });
  await until(() => js(`document.querySelectorAll('.post').length === 6`), 'feed');
  await shot('1-feed.png');

  await check('newest first, line break kept, reply shows what it answers', async () => {
    const w = await js(`[...document.querySelectorAll('.words')].map(x=>x.textContent)`);
    assert.match(w[0], /answer someone/); assert.equal(w[1], 'Two lines work too.\nSo do emoji 🎵');
    assert.match(await js(`document.querySelector('.post .tags').textContent`), /answering No\. 1/);
  });
  await check('cannot post until the permanent box is ticked', async () => {
    await type('hello'); assert.equal(await js(`document.getElementById('send').disabled`), true);
    await js(`document.getElementById('forever').click()`); assert.equal(await js(`document.getElementById('send').disabled`), false);
  });
  await check('stops at 280 characters', async () => { await type('a'.repeat(281)); assert.equal(await js(`document.getElementById('send').disabled`), true); assert.equal(await js(`document.getElementById('count').textContent`), '-1'); });
  const nasty = '<img src=x onerror="document.title=\'hacked\'"> My first words on chain 🎵';
  await check('posts with the wallet, and code in a post stays plain text', async () => {
    await type(nasty); await js(`document.getElementById('send').click()`);
    await until(async () => /Done\. That is practice post No\. 7/.test(await status()), 'post: ' + await status());
    await until(() => js(`document.querySelector('.big .words')?.textContent === ${JSON.stringify(nasty)}`), 'own post page');
    assert.equal(await js(`document.querySelectorAll('#feed img').length`), 0); assert.ok(await js(`!document.querySelector('.words *')`)); assert.doesNotMatch(await js('document.title'), /hacked/);
    assert.equal(await js(`document.getElementById('text').value`), '');
  });
  await check('replies land under the post and are counted', async () => {
    await js(`document.querySelector('.big .reply').click()`); await type('Answering myself'); await js(`document.getElementById('send').click()`);
    await until(() => js(`document.querySelectorAll('.post').length === 2 && /Reply \\(1\\)/.test(document.querySelector('.big .reply').textContent)`), 'reply');
    assert.equal(await js(`document.getElementById('replying').hidden`), true);
  });
  await shot('2-post.png');
  await check('my posts shows only mine', async () => { await js(`document.getElementById('me').click()`); await until(() => js(`document.getElementById('title').textContent.startsWith('Posts by') && document.querySelectorAll('.post').length === 2`), 'mine'); });
  await check('a post number that does not exist says so', async () => { await js(`location.hash='#/p/999'`); await until(() => js(`/no post No. 999/.test(document.getElementById('feed').textContent)`), 'missing post'); });
  await check('cancelling in the wallet keeps the words', async () => {
    await js(`(()=>{const f=window.fetch;window.__f=f;window.fetch=async(u,o)=>String(o?.body).includes('eth_sendTransaction')?new Response(JSON.stringify({jsonrpc:'2.0',id:JSON.parse(o.body).id,error:{code:4001,message:'User rejected'}}),{headers:{'content-type':'application/json'}}):f(u,o)})()`);
    await type('keep me'); await js(`document.getElementById('send').click()`);
    await until(async () => /Cancelled/.test(await status()), 'cancel, saw: ' + await status()); assert.equal(await js(`document.getElementById('text').value`), 'keep me');
    await js(`window.fetch=window.__f`);
  });
  await check('older posts load with none missed or repeated', async () => {
    const { encodeFunctionData } = await import('viem'); const { art } = await import('../scripts/chain.mjs');
    const { address } = await (await fetch(SITE + 'config.json')).json();
    for (let i = 9; i <= 47; i++) await fetch(SITE + 'rpc', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_sendTransaction', params: [{ from: '0x' + 'a1'.repeat(20), to: address, data: encodeFunctionData({ abi: art.abi, functionName: 'post', args: [`post ${i}`, 0n] }) }] }) });
    await js(`location.hash='#/'`); await until(() => js(`document.querySelectorAll('.post').length === 20`), 'first page');
    for (const n of [40, 47]) { await js(`document.getElementById('more').click()`); await until(() => js(`document.querySelectorAll('.post').length === ${n}`), 'page to ' + n); }
    assert.deepEqual(await js(`[...document.querySelectorAll('.no')].map(x=>+x.textContent.slice(4))`), Array.from({ length: 47 }, (_, i) => 47 - i));
    assert.equal(await js(`document.getElementById('more').hidden`), true);
  });
  await check('every wallet has a face, always the same one, and the next number is right', async () => {
    assert.ok(await js(`[...document.querySelectorAll('.post')].every(p=>p.querySelector('.face svg'))`));
    assert.equal(await js(`new Set([...document.querySelectorAll('.post')].filter(p=>/\\(you\\)/.test(p.textContent)).map(p=>p.querySelector('.face').innerHTML+p.className.match(/c\\d/)[0])).size`), 1);
    await until(() => js(`document.querySelector('#next b').textContent === 'No. 48'`), 'next number');
  });
  await check('the font and pictures load under the page security rule', async () => {
    await js('document.fonts.ready'); assert.ok(await js(`document.fonts.check('800 40px Gabarito') && [...document.fonts].some(f=>f.status==='loaded')`));
    assert.ok(await js(`[...document.images].every(i=>i.complete && i.naturalWidth>0)`));
  });
  await js(`scrollTo(0,0)`); await type('New song out on Friday.'); await shot('4-connected.png'); await type('');
  await size(375, 812, true); await cdp('Page.navigate', { url: SITE + '?phone' }); await until(() => js(`document.querySelectorAll('.post').length > 0`), 'phone feed');
  await check('fits a phone with no sideways scroll', async () => assert.ok(await js(`document.documentElement.scrollWidth <= innerWidth`)));
  await sleep(300); await shot('3-phone.png');
  await js(`document.getElementById('connect').click()`); await until(() => js(`!document.getElementById('me').hidden`), 'connected'); await js(`document.querySelectorAll('.reply')[1].click()`); await type('Loud and clear'); await sleep(300); await js(`scrollTo(0,0)`); await shot('5-phone-reply.png');
  await check('still fits the phone while replying', async () => assert.ok(await js(`document.documentElement.scrollWidth <= innerWidth`)));
  await check('no errors on the page', async () => assert.deepEqual(problems.filter((p) => !/favicon/.test(p)), []));
  await cdp('Browser.close').catch(() => {});
} catch (e) { failed++; console.log('STOPPED', e.message); }
finally { site.kill(); chrome.kill(); await sleep(800); try { fs.rmSync(profile, { recursive: true, force: true }); } catch {} }
console.log(failed ? `${failed} FAILED` : 'ALL PASS'); process.exit(failed ? 1 : 0);
