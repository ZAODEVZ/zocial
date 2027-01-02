// Uses the practice site in a real Chrome the way a person would. Run: node test/browser.mjs <folder for pictures>
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const out = process.argv[2] || os.tmpdir(), PORT = 3421, CDP = 9337, SITE = `http://127.0.0.1:${PORT}/`;
const chromePath = process.env.CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome'].find((p) => fs.existsSync(p));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'zocial-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const site = spawn(process.execPath, ['scripts/practice.mjs'], { env: { ...process.env, PORT: String(PORT), ZOCIAL_TEST: '1' }, stdio: 'inherit' });
let chrome;
let failed = 0;
try {
  const until = async (f, what, tries = 100) => { for (let i = 0; i < tries; i++) { try { const v = await f(); if (v) return v; } catch {} await sleep(150); } throw new Error('timed out: ' + what); };
  await until(async () => (await fetch(SITE)).ok, 'site', 300);
  chrome = spawn(chromePath, ['--headless=new', '--mute-audio', '--disable-gpu', `--remote-debugging-port=${CDP}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
  const tab = await until(async () => (await (await fetch(`http://127.0.0.1:${CDP}/json`)).json()).find((t) => t.type === 'page'), 'chrome', 300);
  const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const waiting = new Map(), problems = [];
  ws.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') problems.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') problems.push(m.params.entry.text + ' ' + (m.params.entry.url || '')); };
  const cdp = (method, params = {}) => new Promise((r, j) => { waiting.set(++id, (m) => (m.error ? j(new Error(m.error.message)) : r(m.result))); ws.send(JSON.stringify({ id, method, params })); });
  const js = async (expression) => { const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; };
  const size = (width, height, mobile = false) => cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  const shot = async (name) => fs.writeFileSync(path.join(out, name), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  const text = (q = 'main') => js(`document.querySelector(${JSON.stringify(q)})?.innerText ?? ''`);
  const has = (q) => js(`!!document.querySelector(${JSON.stringify(q)})`);
  const click = (q) => js(`(()=>{const x=document.querySelector(${JSON.stringify(q)}); if(!x) throw new Error('nothing to click: ' + ${JSON.stringify(q)}); x.click()})()`);
  const press = (label, q = 'button,a') => js(`(()=>{const x=[...document.querySelectorAll(${JSON.stringify(q)})].filter(b=>b.offsetParent!==null||b.closest('dialog')).find(b=>(b.innerText.trim()||b.getAttribute('aria-label')||'').startsWith(${JSON.stringify(label)})); if(!x) throw new Error('no button: ' + ${JSON.stringify(label)}); x.click()})()`);
  const type = (t) => js(`(()=>{const x=document.getElementById('text');x.value=${JSON.stringify(t)};x.dispatchEvent(new Event('input'))})()`);
  const open = async (hash) => { await js(`location.hash=${JSON.stringify(hash)}`); await sleep(60); };
  const posts = () => js(`document.querySelectorAll('main .post:not(.bone)').length`);
  const mouse = async (q, ms) => { const [x, y] = await js(`(()=>{const r=document.querySelector(${JSON.stringify(q)}).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`); const e = { x, y, button: 'left', clickCount: 1 }; await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', ...e }); await sleep(ms); await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', ...e }); };
  const only = process.env.ONLY; // part of a name, to run just that check. Connecting always runs.
  const check = async (name, f) => { if (only && !name.includes(only) && !name.includes('connecting')) return; try { await f(); console.log('PASS', name); } catch (e) { failed++; console.log('FAIL', name, '-', e.message, '| on screen:', await text('.toast').catch(() => ''), '|', problems.at(-1) ?? ''); } };
  for (const d of ['Page', 'Runtime', 'Log']) await cdp(d + '.enable');
  await size(1280, 900); await cdp('Page.navigate', { url: SITE + '#/base' });
  await until(async () => (await posts()) === 12, 'feed');
  await until(() => has('.shot img'), 'photo'); await sleep(300); await shot('1-home-computer.png');

  await check('feed: newest first, line break kept, quote, song card, reactions', async () => {
    const w = await js(`[...document.querySelectorAll('.post .words')].map(x=>x.textContent)`);
    assert.equal(w[0], 'Soundcheck done.\nDoors at eight.'); assert.equal(w[3], 'On repeat since Sunday.');
    assert.match(await text('.quote'), /Two mixes/); assert.match(await text('.sp'), /Back room take nine[\s\S]*Listen on Audius/);
    assert.match(await text('.post .said'), /🔥 3\s*🎶 1/);
  });
  await check('nobody can post without a wallet, and connecting shows the address', async () => {
    assert.ok(!(await has('.inline'))); await press('Connect wallet'); await until(() => has('.meb'), 'connected'); await until(async () => /Set up your profile/.test(await text('dialog')), 'offers a profile'); await sleep(300); await shot('25-welcome.png'); await press('Close', 'dialog button'); assert.match(await text('.meb'), /0xa1a1…a1a1/i); await until(() => has('.inline'), 'inline');
  });
  await check('likes: the wallet is asked once for a new person, then never for them', async () => {
    const first = `main .post:not(.bone)`, n = () => js(`document.querySelector('${first} .said')?.innerText.replace(/\\s+/g,' ')`);
    await js(`window.asked=0; const f=window.fetch; window.fetch=(u,o)=>{ if(String(o?.body).includes('personal_sign')||String(o?.body).includes('eth_sendTransaction')) window.asked++; return f(u,o); }; 0`);
    await until(() => has(first + ' [aria-label=React]'), 'posts'); await click(first + ' [aria-label=React]'); await sleep(80); assert.match(await text('.picker'), /asks once/); await click('.picker button');
    await until(() => has('dialog'), 'asks'); await sleep(500); await shot('2-like-first-time.png'); await press('Yes, for 0x');
    await until(async () => /🔥 4/.test(await n()), 'liked'); assert.ok(await has(first + ' .said .on')); assert.equal(await js('window.asked'), 1);
    await click(first + ' [aria-label=React]'); await sleep(50); assert.match(await text('.picker'), /No fee\.$/); await click('.picker button:nth-child(2)'); await until(async () => /🔥 3 🎶 2/.test(await n()), 'changed');
    assert.equal(await js('window.asked'), 1); assert.ok(!(await has('dialog')));
    await sleep(200); await open('#/you-do-not-exist'); await open('#/base'); await until(async () => /🔥 3 🎶 2/.test(await n()), 'still there after reading again');
    await click(first + ' .said .on'); await until(async () => /🔥 3 🎶 1/.test(await n()), 'taken back');
    const next = `[data-post="11"]`; await click(next + ' [aria-label=React]'); await sleep(50); await click('.picker button'); await until(() => has('dialog'), 'someone new asks'); assert.match(await text('dialog'), /Like without asking/);
    await press('Close'); assert.ok(!(await has(next + ' .said')));
  });
  await check('likes: on slow internet a quick change of mind is kept, and a refused one is put back', async () => {
    const first = `main .post:not(.bone)`, n = () => js(`document.querySelector('${first} .said')?.innerText.replace(/\\s+/g,' ')`), tap = async (i) => { await click(first + ' [aria-label=React]'); await sleep(50); await click(`.picker button:nth-child(${i})`); };
    await js(`(()=>{const f=window.fetch;window.__slow=f;window.__sent=0;window.__back=0;window.fetch=async(u,o)=>{if(!/\\/like$/.test(String(u)))return f(u,o);window.__sent++;await new Promise(r=>setTimeout(r,1500));const r=await(window.__refuse?new Response('{"error":"No"}',{status:500}):f(u,o));window.__back++;return r}})()`);
    try {
      await tap(1); await until(async () => /🔥 4 🎶 1/.test(await n()), 'first shows'); await tap(2); await until(async () => /🔥 3 🎶 2/.test(await n()), 'change shows at once');
      assert.equal(await js('window.__back'), 0, 'changed before the first answer'); await until(() => js('window.__back===2'), 'both sent'); assert.equal(await js('window.__sent'), 2);
      await open('#/you-do-not-exist'); await open('#/base'); await until(async () => /🔥 3 🎶 2/.test(await n()), 'the last one is saved');
      await js('window.__refuse=true'); await tap(1); await until(async () => /🔥 4 🎶 1/.test(await n()), 'shows'); await until(async () => /🔥 3 🎶 2/.test(await n()), 'put back');
      await js('window.__refuse=false'); await click(first + ' .said .on'); await until(async () => /🔥 3 🎶 1/.test(await n()), 'taken back'); await until(() => js('window.__back===4'), 'saved');
    } finally { await js('window.fetch=window.__slow'); }
  });
  await check('likes: the choice can be changed, and off means every like goes on Base', async () => {
    await click('.meb'); await until(() => has('dialog'), 'wallet'); await press('Likes'); await until(async () => /Now: asks once/.test(await text('dialog')), 'likes'); await sleep(500); await shot('2-like-choices.png');
    await press('Write each like on Base'); await until(async () => /Saved/.test(await text('.toast')), 'saved'); await until(async () => (await posts()) === 12, 'feed again');
  });
  await check('react, change it, take it back: counted once, and no post number used', async () => {
    const first = `main .post:not(.bone)`, n = () => js(`document.querySelector('${first} .said')?.innerText.replace(/\\s+/g,' ')`);
    await click(first + ' [aria-label=React]'); await sleep(80); await shot('2-react.png'); assert.match(await text('.picker'), /network fee/);
    await click('.picker button'); await until(async () => /🔥 4/.test(await n()), 'reacted'); assert.ok(await has(first + ' .said .on'));
    await until(async () => /It counts/.test(await text('.toast')), 'done'); await click(first + ' [aria-label=React]'); await sleep(50); await click('.picker button:nth-child(2)'); await until(async () => /🔥 3 🎶 2/.test(await n()), 'changed');
    await until(async () => /It counts/.test(await text('.toast')), 'done'); await click(first + ' .said .on'); await until(async () => /🔥 3 🎶 1/.test(await n()), 'taken back'); assert.ok(!(await has(first + ' .said .on')));
    assert.match(await text('.inline em'), /No\. 13/);
  });
  const nasty = '<img src=x onerror="document.title=\'hacked\'"> 🎵 https://audius.co/practice/back-room-take-nine';
  await check('write page: counts, stops at 280, a short tap asks first', async () => {
    await open('#/write'); await until(() => has('#text'), 'write'); assert.equal(await js(`document.querySelector('.hold').disabled`), true);
    await type('a'.repeat(281)); assert.equal(await text('.left'), '-1'); assert.equal(await js(`document.querySelector('.hold').disabled`), true);
    await type(nasty); assert.equal(await js(`document.querySelector('.hold').disabled`), false);
    await mouse('.hold', 60); await until(() => has('dialog[open]'), 'question'); assert.match(await text('dialog'), /nobody can edit or delete/i); await press('Close', 'dialog button'); assert.ok(await has('#text'));
  });
  await check('cancelling in the wallet keeps the words', async () => {
    await js(`(()=>{const f=window.fetch;window.__f=f;window.fetch=async(u,o)=>String(o?.body).includes('eth_sendTransaction')?new Response(JSON.stringify([JSON.parse(o.body)].flat().map((q)=>({jsonrpc:'2.0',id:q.id,error:{code:4001,message:'User rejected'}}))),{headers:{'content-type':'application/json'}}):f(u,o)})()`);
    await mouse('.hold', 1100); await until(async () => /Cancelled/.test(await text('.toast')), 'cancelled'); assert.equal(await js(`document.getElementById('text').value`), nasty); await js(`window.fetch=window.__f`);
  });
  await check('hold to write: gold card with the number, and code in a post stays plain text', async () => {
    await mouse('.hold', 1100); await until(() => has('.plate'), 'done card'); assert.equal(await text('.plate .n'), 'No. 13'); assert.equal(await js(`document.querySelector('.plate .t').textContent`), nasty.replace(/https.*/, '').trim() + '\n🎶 Back room take nine'); assert.match(await text('.plate'), /Practice post/);
    assert.doesNotMatch(await js('document.title'), /hacked/); assert.equal(await js(`localStorage.getItem('zocial.draft')`), null);
  });
  await check('share picture draws the card, 1080 by 1350', async () => {
    await js(`(()=>{const f=URL.createObjectURL;URL.createObjectURL=(b)=>{if(b.type==='image/png')window.__png=b;return f.call(URL,b)}})()`); await press('Share picture'); await until(() => js('!!window.__png'), 'picture');
    const [w, h, data] = await js(`(async()=>{const i=await createImageBitmap(window.__png);const r=new FileReader();return [i.width,i.height,await new Promise(ok=>{r.onload=()=>ok(r.result.split(',')[1]);r.readAsDataURL(window.__png)})]})()`); assert.deepEqual([w, h], [1080, 1350]); fs.writeFileSync(path.join(out, 'shared.png'), Buffer.from(data, 'base64'));
  });
  let hash;
  await check('photo: made smaller, hidden data gone, posted, stored and shown', async () => {
    await open('#/write'); await until(() => has('#text'), 'write'); await type('Look at this');
    await js(`(async()=>{const c=document.createElement('canvas');c.width=3000;c.height=2000;const x=c.getContext('2d');for(let i=0;i<3000;i+=20){x.fillStyle='hsl('+i/8+' 80% 50%)';x.fillRect(i,0,20,2000)};const b=await new Promise(r=>c.toBlob(r,'image/jpeg',.9));const a=new Uint8Array(await b.arrayBuffer());
      const exif=new TextEncoder().encode('Exif\\0\\0GPS-SECRET-PLACE');const seg=new Uint8Array(4+exif.length);seg.set([255,225,0,exif.length+2]);seg.set(exif,4);
      const f=new File([a.slice(0,2),seg,a.slice(2)],'me.jpg',{type:'image/jpeg'});const d=new DataTransfer();d.items.add(f);const i=document.getElementById('file');i.files=d.files;i.dispatchEvent(new Event('change'))})()`);
    await until(() => has('.preview img'), 'preview'); await sleep(150); await shot('3-write-photo.png'); await mouse('.hold', 1100); await until(() => has('.plate.pic img'), 'photo card'); await sleep(500); await shot('4-done-photo.png');
    const r = await js(`(async()=>{const c=await(await fetch('config.json')).json();const p=document.querySelector('.plate.pic > img');return [p.naturalWidth,p.naturalHeight]})()`); assert.deepEqual(r, [1600, 1067]);
    const { decodeFunctionResult, encodeFunctionData } = await import('viem'); const { art } = await import('../scripts/chain.mjs'); const { address } = await (await fetch(SITE + 'config.json')).json();
    const q = await (await fetch(SITE + 'rpc', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: address, data: encodeFunctionData({ abi: art.abi, functionName: 'get', args: [14n] }) }] }) })).json();
    const p = decodeFunctionResult({ abi: art.abi, functionName: 'get', data: q.result }); hash = p.photo.slice(2);
    let f; await until(async () => { f = await fetch(SITE + 'photos/' + hash + '.jpg'); return f.ok; }, 'stored'); const b = Buffer.from(await f.arrayBuffer());
    assert.ok(b.length < 500_000 && !b.includes('GPS-SECRET')); 
  });
  await check('a photo that was swapped is never shown, and one taken down says so', async () => {
    await cdp('Page.navigate', { url: SITE + '?again#/p/14' }); await until(() => has('.main-post .shot img'), 'photo from storage'); await shot('5-post-photo.png');
    await fetch(SITE + 'practice/takedown?hash=' + hash); await cdp('Page.navigate', { url: SITE + '?again2#/p/14' }); await until(async () => /took this photo down/.test(await text()), 'taken down');
    await js(`(()=>{const f=window.fetch;window.fetch=async(u,o)=>String(u).includes('/photos/')?f('zao-logo.png'):f(u,o)})()`); await open('#/p/8'); await until(async () => /not loading right now/.test(await text()), 'swapped photo refused'); assert.ok(!(await has('.main-post .shot img')));
  });
  await check('answer someone: lands under the post and is counted', async () => {
    await cdp('Page.navigate', { url: SITE + '?b#/p/5' }); await until(async () => (await posts()) === 3, 'answers'); await click('.ask'); await until(() => has('.write .quote'), 'quote'); await type('Keep the quiet one'); await mouse('.hold', 1100);
    await until(async () => (await posts()) === 4 && /Keep the quiet one/.test(await text('.thread')), 'answer'); assert.match(await text('.main-post .acts'), /4/); await sleep(200); await shot('6-post.png');
  });
  await check('person page: posts, first post, days, follow and the Following feed', async () => {
    await open('#/base'); await until(async () => (await posts()) > 5, 'feed'); await js(`[...document.querySelectorAll('.post .who a:not(.no)')].find(a=>!/You/.test(a.textContent)).click()`); await until(() => has('.facts b'), 'facts'); await until(async () => (await posts()) > 0, 'their posts');
    assert.match(await text('.facts'), /posts?\s*No\. \d+\s*first post/); await press('Follow'); assert.match(await text('.id .btn'), /Following/); await sleep(200); await shot('7-person.png');
    await open('#/following'); await until(async () => (await posts()) > 0, 'following'); assert.equal(await js(`new Set([...document.querySelectorAll('.post .who b')].map(x=>x.textContent)).size`), 1);
  });
  await check('save, music, find by words, number and wallet, and hide a person', async () => {
    await open('#/base'); await until(async () => (await posts()) > 5, 'feed'); await click('main .post [aria-label=Save]'); assert.ok(await has('main .post .acts .on')); await open('#/saved'); await until(async () => (await posts()) === 1, 'saved');
    await open('#/music'); await until(async () => (await posts()) === 2, 'music');
    await open('#/find'); await until(async () => /New here/.test(await text()) && /Most answered/.test(await text()), 'find'); await sleep(200); await shot('8-find.png');
    const look = (q) => js(`(()=>{const f=document.querySelector('main form.find');f.querySelector('input').value=${JSON.stringify(q)};f.requestSubmit()})()`);
    await look('fader'); await until(async () => (await posts()) === 1 && /third fader/.test(await text()), 'words'); await look('zzzz'); await until(async () => /Nothing with those words/.test(await text()), 'nothing'); await look('No. 9'); await until(async () => /No\. 9/.test(await text('.bar h1')), 'number'); await until(() => has('.main-post'), 'post');
    await press('More'); await until(() => has('dialog'), 'menu'); await press('Hide this person', 'dialog button'); await until(async () => /You hid this person/.test(await text()), 'hidden'); await press('Show'); await until(() => has('.main-post'), 'shown');
  });
  await check('report reaches the server without saying who sent it', async () => {
    await press('More'); await until(() => has('dialog'), 'menu'); await press('Report', 'dialog button'); await until(async () => /What is wrong/.test(await text('dialog')), 'reasons'); await press('Spam', 'dialog button'); await until(async () => /Thank you/.test(await text('.toast')), 'thanks');
    assert.deepEqual(await (await fetch(SITE + 'practice/reports')).json(), [{ post: '9', reason: 'spam' }]);
  });
  await check('answers to you, and disconnect', async () => {
    await open('#/answers'); await until(async () => /No answers yet/.test(await text()), 'none yet'); await fetch(SITE + 'practice/answer?to=13'); await cdp('Page.navigate', { url: SITE + '?c#/' }); await until(() => has('.side .news'), 'gold dot'); await open('#/answers'); await until(async () => /answered your No\. 13[\s\S]*Heard you/.test(await text('.ans.new')), 'answer'); await sleep(150); await shot('9-answers.png'); assert.ok(!(await has('.side .news')));
    await open('#/base'); await open('#/answers'); await until(() => has('.ans'), 'again'); assert.ok(!(await has('.ans.new')));
    await click('.meb'); await until(() => has('dialog'), 'wallet'); await press('Disconnect', 'dialog button'); await until(async () => /Connect to see your answers/.test(await text()), 'left'); assert.equal(await js(`localStorage.getItem('zocial.wallet')`), null);
  });
  await check('a post that does not exist says so', async () => { await open('#/p/999'); await until(async () => /There is no No\. 999 yet/.test(await text()), 'missing'); });
  await check('casual: turn it on once, write for friends, see it, delete it', async () => {
    await open('#/casual'); await until(async () => /Casual is off/.test(await text()), 'off'); await until(async () => (await posts()) === 2, 'open posts'); await press('Turn on casual', 'main button'); await until(() => has('dialog'), 'wallet or terms');
    if (/Choose your wallet/.test(await text('dialog'))) { await js(`[...document.querySelectorAll('dialog .pick')].at(-1).click()`); await until(async () => /Write without the fee/.test(await text('dialog')), 'terms'); }
    await press('Turn on casual', 'dialog button'); await until(async () => (await posts()) === 3 && /friends only/.test(await text()), 'friends post shows');
    await open('#/small'); await until(() => has('.pen textarea'), 'pen'); await js(`(()=>{const t=document.querySelector('.pen textarea');t.value='Small thing <b>one</b>';t.dispatchEvent(new Event('input'))})()`); await click('.pen .row > .cto'); await until(() => has('dialog .radio'), 'who'); await js(`[...document.querySelectorAll('dialog .radio')][1].click()`);
    await until(async () => /Friends/.test(await text('.pen .row')), 'picked'); await sleep(100); await shot('11-casual-write.png'); await press('Post', '.pen .act'); await until(async () => (await posts()) === 4, 'posted'); assert.match(await text('main .post'), /You[\s\S]*Small thing <b>one<\/b>[\s\S]*Friends/); await sleep(200); await shot('12-casual.png');
    await press('Delete', 'main .post button'); await until(() => has('dialog'), 'sure'); await press('Delete it', 'dialog button'); await until(async () => (await posts()) === 3, 'gone'); await cdp('Page.navigate', { url: SITE + '?d#/casual' }); await until(async () => (await posts()) === 3, 'still gone, still on');
  });
  await check('casual: a page that is all from someone you hid does not hide everyone else', async () => {
    const X = '0x' + 'ab'.repeat(20), Y = '0x' + 'cd'.repeat(20), one = (id, who, text) => ({ id, who, text, to: 'everyone', channel: null, at: 1 });
    const pages = [Array.from({ length: 20 }, (_, i) => one(100 - i, X, 'noise')), [one(50, Y, 'Still here')]];
    await js(`(()=>{localStorage.setItem('was',localStorage.getItem('zocial.muted')??'');localStorage.setItem('zocial.muted',${JSON.stringify(JSON.stringify([X]))});window.realFetch=fetch;const pages=${JSON.stringify(pages)};window.fetch=(u,o)=>/\\/casual(\\?|$)/.test(String(u))?Promise.resolve(new Response(JSON.stringify({posts:pages[/before/.test(o?.body??u)?1:0]}))):realFetch(u,o)})()`);
    await open('#/casual/none1'); await open('#/casual'); await until(async () => /Still here/.test(await text()), 'the next page is read'); assert.doesNotMatch(await text(), /noise/);
    await js(`(()=>{window.fetch=realFetch;const w=localStorage.getItem('was');localStorage.removeItem('was');w?localStorage.setItem('zocial.muted',w):localStorage.removeItem('zocial.muted')})()`);
  });
  await check('casual: a channel, too long, and the friends list', async () => {
    await open('#/casual/beats'); await until(async () => (await posts()) === 1 && /drum pack/.test(await text()), 'channel'); await open('#/casual'); await until(() => has('.chan a'), 'chips'); assert.match(await text('.chan'), /# beats/);
    await open('#/small'); await until(() => has('.pen textarea'), 'pen'); await js(`(()=>{const t=document.querySelector('.pen textarea');t.value='x'.repeat(1003);t.dispatchEvent(new Event('input'))})()`); assert.match(await text('.pen'), /3 too many[\s\S]*Cut 3 characters/); assert.ok(await js(`document.querySelector('.pen .act').disabled`)); await js(`(()=>{const t=document.querySelector('.pen textarea');t.value='';t.dispatchEvent(new Event('input'))})()`);
    await open('#/friends'); await until(async () => /Nobody here yet/.test(await text()), 'empty'); const add = (v) => js(`(()=>{const f=document.querySelector('.friends form');f.querySelector('input').value=${JSON.stringify(v)};f.requestSubmit()})()`);
    await add('nonsense'); await until(async () => /not a wallet address/.test(await text('.err')), 'refused'); await add('0x' + 'c3'.repeat(20)); await until(() => has('.pal'), 'added'); await press('Remove', '.pal button'); await until(async () => /Nobody here yet/.test(await text()), 'removed');
  });
  await check('share: every place, with the link back', async () => {
    await open('#/p/5'); await until(() => has('.main-post'), 'post'); await press('Share', '.main-post button'); await until(() => has('.outs2 a'), 'sheet'); const l = await js(`[...document.querySelectorAll('.outs2 a')].map(a=>decodeURIComponent(a.href))`); assert.equal(l.length, 6); assert.ok(l.every((u) => u.includes('#/p/5'))); await until(() => js(`[...document.querySelectorAll('.outs2 img')].every(i=>i.complete&&i.naturalWidth>0)`), 'icons'); await sleep(300); await shot('13-share.png'); await press('Close', 'dialog button');
  });
  await check('fonts and pictures load under the page security rule', async () => { await js('document.fonts.ready'); assert.ok(await js(`['Figtree'].every(n=>[...document.fonts].some(f=>f.family.replaceAll('"','')===n&&f.status==='loaded'))`)); });
  await check('computer windows of every size: nothing cut off', async () => {
    for (const w of [1000, 1015, 1100, 1239, 1240, 1366, 1920]) for (const p of ['#/', '#/base', '#/find', '#/post/5']) {
      await size(w, 600); await open(p); await sleep(60);
      assert.ok(await js(`document.documentElement.scrollWidth <= innerWidth && document.querySelector('.side .logo').getBoundingClientRect().left >= 0`), w + ' wide, ' + p);
    }
    await size(1015, 543); await open('#/base'); await shot('10-small-window.png');
  });
  await size(375, 812, true); await cdp('Page.navigate', { url: SITE + '?phone#/base' }); await until(async () => (await posts()) > 5, 'phone'); await until(async () => { await js(`scrollBy(0,300)`); return has('.shot img'); }, 'photo loads when scrolled near'); await js(`scrollTo(0,0)`); await js(`document.querySelector('.dock button')?.click()`); await until(() => has('.dock .seal'), 'connected');
  for (const [name, h, q] of [['home', '#/', '.zs'], ['base', '#/base', '.post'], ['battles', '#/battles', '.ring'], ['post', '#/p/5', '.thread .post'], ['person', '#/u/' + 'YOU', '.facts b'], ['write', '#/write', '#text'], ['done', '#/done/13', '.plate'], ['find', '#/find', '.rank'], ['photo', '#/photo/10', 'figure img'], ['music', '#/music', '.sp'], ['casual', '#/casual', '.modes'], ['small', '#/small', '.modes'], ['friends', '#/friends', '.modes, .says']]) await check('phone ' + name + ': no sideways scroll, buttons big enough', async () => {
    await open(h.replace('YOU', '0x' + 'a1'.repeat(20))); await until(() => has(q), name); await until(async () => !(await has('.bone')), 'loaded'); await sleep(250); await shot('p-' + name + '.png');
    assert.ok(await js(`document.documentElement.scrollWidth <= innerWidth`), 'sideways');
    for (const b of { post: ['.ask', '.quick button'], write: ['.hold'], small: [], done: [], photo: ['figcaption'] }[name] ?? ['.dock .new']) assert.ok(await js(`(()=>{const b=document.querySelector('${b}'),r=b.getBoundingClientRect();return r.bottom<=innerHeight+1&&b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))})()`), b + ' is covered or off the screen');
    assert.deepEqual(await js(`[...document.querySelectorAll('button,.dock a,.tabs a,.btn')].filter(b=>b.offsetParent&&!b.closest('.said')&&!b.closest('.toast')).map(b=>[b.className+'|'+(b.getAttribute('aria-label')||b.innerText),b.getBoundingClientRect()]).filter(([,r])=>r.height<43.5||r.width<43.5).map(([n,r])=>n+' '+Math.round(r.width)+'x'+Math.round(r.height))`), []);
  });
  await check('home: posts, songs and battles together, and the kinds show only their own', async () => {
    await size(1366, 607); await open('#/'); await until(() => has('.list2 .ring'), 'mixed'); assert.ok(await has('.list2 .post') && await has('.list2 .zs') && await has('.stage .zs')); await sleep(300); await shot('12-home-feed.png');
    await open('#/battles'); await until(async () => (await has('.ring')) && !(await has('.list2 .post, .list2 .zs')), 'battles only'); await open('#/people'); await until(async () => (await has('.list2 .post')) && !(await has('.ring, .list2 .zs')), 'people only');
    await open('#/music'); await until(async () => (await js(`document.querySelectorAll('.list2 .zs').length`)) === 2, 'songs');
  });
  await check('every picture shows whole and fits the screen', async () => {
    for (const [w, h] of [[1366, 607], [1280, 480], [360, 640]]) for (const p of ['#/base', '#/', '#/p/8']) {
      await size(w, h); await open(p); await until(async () => { await js(`scrollBy(0,400)`); return has('main .shot img'); }, 'photo'); await sleep(120);
      assert.deepEqual(await js(`[...document.querySelectorAll('main .shot img,main .pic2 img,main .zs .art img,.stage .art img')].map(i=>[i,i.closest('.shot,.pic2,.art').getBoundingClientRect()]).filter(([i,r])=>getComputedStyle(i).objectFit!=='contain'||r.height>innerHeight-90||r.width>innerWidth||i.getBoundingClientRect().height>r.height+1).map(([i,r])=>i.alt+' '+Math.round(r.width)+'x'+Math.round(r.height))`), [], `${w}x${h} ${p}`);
    }
  });
  const tip = (st) => until(() => has(`[data-tip="${st}"]`), 'tip ' + st), held = () => mouse('.tp-act button.tp-go', 1500);
  await check('tip: who gets what is shown, a short press asks, and holding sends it to all five', async () => {
    await size(1366, 607); await open('#/base'); await until(() => has('[data-post="12"] .tipbtn'), 'button'); await press('Tip', '[data-post="12"] a'); await tip('pick');
    assert.match(await text('.tp-to'), /WaveWarZ Africa\s*\$0\.20[\s\S]*ZABAL GAMEZ\s*\$0\.20/); await until(() => js(`[...document.querySelectorAll('.tp-to img')].every(i=>i.naturalWidth>50)`), 'pictures'); await sleep(900); await shot('14-tip.png');
    await press('$5'); assert.match(await text('.tp-to'), /\$1\.00/); await press('Other'); await js(`(()=>{const i=document.querySelector('.tp-much input');i.value='7.35';i.oninput()})()`); assert.match(await text('.tp-to'), /\$1\.47/); assert.match(await text('.tp-act'), /Hold to send \$7\.35/);
    await js(`(()=>{const i=document.querySelector('.tp-much input');i.value='501';i.oninput()})()`); assert.match(await text('.tp-act'), /\$500 is the most/); assert.ok(await js(`document.querySelector('.tp-act .tp-go').disabled`));
    await press('$1'); await mouse('.tp-act .tp-go', 80); await until(() => has('dialog'), 'asks first'); assert.match(await text('dialog'), /cannot be taken back/); await press('Close', 'dialog button');
    await held(); await tip('sent'); await sleep(1700); assert.match(await text('.tp-act'), /Shared 5 ways/); await shot('14-tip-sent.png'); await open('#/p/12'); await until(async () => /\$1\.00 tipped/.test(await text('.main-post')), 'total on the post');
  });
  await check('tip: saying no, a changed split and too little money all send nothing', async () => {
    await open('#/tip/12'); await tip('pick'); await fetch(SITE + 'practice/no'); await held(); await tip('no'); assert.match(await text('.tp-note'), /Nothing was sent/);
    await fetch(SITE + 'practice/split'); await held(); await tip('changed'); assert.equal(await js(`document.querySelectorAll('.tp-to li').length`), 2); assert.match(await text('.tp-to'), /\$0\.50/);
    await press('Other'); await js(`(()=>{const i=document.querySelector('.tp-much input');i.value='499';i.oninput()})()`); await held(); await tip('short'); assert.match(await text('.tp-act'), /You have \$24\.00[\s\S]*Not enough USDC/); await sleep(200); await shot('14-tip-short.png');
    await open('#/p/12'); await until(async () => /\$1\.00 tipped/.test(await text('.main-post')), 'still one dollar');
  });
  await check('tip: when the wallet goes quiet the page never says it failed, remembers it, and finds out by itself', async () => {
    const names = () => js(`document.querySelectorAll('.tp-to li').length`), total = async (x) => { await open('#/p/11'); await until(async () => x.test(await text('.main-post')), 'total ' + x); };
    await open('#/tip/11'); await tip('pick'); assert.equal(await names(), 3); await fetch(SITE + 'practice/odd?how=sent'); await held(); await tip('unsure'); assert.match(await text('.tp-act'), /before you tip again/); assert.ok(!/Hold to send|did not go through/.test(await text('.tp-act'))); await sleep(200); await shot('14-tip-unsure.png');
    await fetch(SITE + 'practice/split?who=6'); await open('#/base'); await open('#/tip/11'); await until(() => has('[data-tip="unsure"],[data-tip="sent"]'), 'still remembered'); assert.equal(await names(), 3, 'the split it was sent with'); await tip('sent'); await total(/\$1\.00 tipped/);
    await open('#/tip/11'); await tip('pick'); await fetch(SITE + 'practice/odd?how=lost'); await held(); await tip('unsure'); await cdp('Page.navigate', { url: SITE + '?back#/tip/11' }); await tip('unsure'); await press('I looked'); await tip('pick'); await total(/\$1\.00 tipped/);
    await open('#/tip/11'); await tip('pick'); await js(`window.asked=0;{const f=window.fetch;window.fetch=(u,o)=>{if(String(o?.body).includes('eth_sendTransaction'))window.asked++;return f(u,o)}}0`); const b = await js(`(()=>{const r=document.querySelector('.tp-act button.tp-go').getBoundingClientRect();return[r.x+99,r.y+20]})()`);
    await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: b[0], y: b[1], button: 'left', clickCount: 1 }); await sleep(300); await open('#/base'); await sleep(1300); assert.equal(await js('window.asked'), 0, 'left while holding'); await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: b[0], y: b[1], button: 'left', clickCount: 1 });
  });
  await check('your tips: share them out, only saved when it is whole, and there after a reload', async () => {
    const say = () => text('.tp-sum span'); await open('#/split'); await until(() => has('.tp-parts'), 'split'); assert.match(await text('.tp-parts li'), /Your own wallet\s*\$1\.00/); assert.ok(await js(`document.querySelector('.tp-under .tp-go').disabled`));
    await click('[aria-label="More to Zoostr"]'); assert.match(await say(), /5% too much/); await press('Share evenly'); assert.match(await say(), /All 100%/); await click('[aria-label="Less to Zoostr"]'); assert.match(await say(), /5% still to give/); assert.ok(await js(`document.querySelector('.tp-under .tp-go').disabled`));
    await press('Share evenly'); await sleep(600); await shot('15-split.png'); await mouse('.tp-under .tp-go', 1500); await until(async () => /Saved on Base/.test(await text('.toast')), 'saved'); await sleep(6500); assert.match(await text('.toast'), /Saved on Base/, 'still there to read'); await click('.toast'); assert.ok(!(await has('.toast')), 'a tap puts it away'); await open('#/base'); await open('#/split'); await until(async () => /\$0\.50 per/.test(await text('.tp-parts')), 'kept');
  });
  await check('tip screens fit a phone and small windows, pictures whole', async () => {
    for (const [w, h] of [[375, 812], [360, 640], [320, 568], [1280, 480], [1024, 768]]) for (const p of ['#/tip/12', '#/tip/7', '#/split']) {
      await size(w, h, w < 500); await open('#/base'); await open(p); await until(() => has('[data-tip="pick"], .tp-parts'), p); await sleep(900); await shot(`16-${p.slice(2).replace('/', '-')}-${w}.png`);
      assert.ok(await js(`document.documentElement.scrollWidth <= innerWidth`), `sideways ${w} ${p}`);
      assert.deepEqual(await js(`[...document.querySelectorAll('.tp button,.tp a')].filter(b=>b.offsetParent).map(b=>[b.getAttribute('aria-label')||b.innerText,b.getBoundingClientRect()]).filter(([,r])=>r.height<43.5||r.width<41.5).map(([n,r])=>n+' '+Math.round(r.width)+'x'+Math.round(r.height))`), [], `${w} ${p}`);
      if (p !== '#/split' && h >= 607) assert.ok(await js(`document.querySelector('.tp-act .tp-go').getBoundingClientRect().bottom<=innerHeight`), `send button off the screen ${w}x${h}`);
    }
  });
  await check('hypersnap: anyone can read, and the wallet lets this browser in with two signatures', async () => {
    const node = async (how = '') => (await fetch(SITE + 'practice/snap?how=' + how)).json(), pen = (v) => js(`(()=>{const t=document.querySelector('.pen textarea');t.value=${JSON.stringify(v)};t.dispatchEvent(new Event('input'))})()`), casts = () => js(`document.querySelectorAll('.list2 .cast:not(.bone)').length`);
    await open('#/snap'); await until(async () => (await casts()) === 3 && /tape hiss/.test(await text()), 'channel read'); assert.match(await text(), /@lowend said it first/); await sleep(600); await shot('17-snap.png');
    await click('.cast [aria-label=Like]'); await until(() => has('dialog'), 'asks first'); await press('Do it here', 'dialog button'); await until(async () => /Connect|Sign with your wallet/.test(await text('.turn')), 'turn on page');
    if (await js(`[...document.querySelectorAll('.turn button')].some(b=>/Connect wallet/.test(b.innerText))`)) { await press('Connect wallet', '.turn button'); await until(() => js(`document.querySelector('dialog .pick')||document.querySelector('.signs')`), 'wallet'); if (await has('dialog .pick')) await js(`[...document.querySelectorAll('dialog .pick')].at(-1).click()`); }
    await until(async () => /@you\.eth/.test(await text('.turn')) && /Sign with your wallet/.test(await text('.turn')), 'account found'); await sleep(200); await shot('18-snap-on.png');
    await fetch(SITE + 'practice/no'); await press('Sign with your wallet', '.turn button'); await until(async () => /It did not go through[\s\S]*You said no/.test(await text('.turn')), 'no is no'); assert.equal((await node()).keys, 0);
    await press('Try again', '.turn button'); await until(async () => /You can write on Hypersnap/.test(await text('.turn')), 'on'); assert.equal((await node()).keys, 1);
    await press('Write something', '.turn button'); await until(() => has('.pen textarea'), 'pen'); await pen('Hello @lowend <b>x</b> https://a.example/one'); await sleep(150); await shot('19-snap-write.png'); await press('Post', '.pen .act');
    await until(async () => (await casts()) === 4 && /Hello @lowend <b>x<\/b>/.test(await text('.list2 .cast')), 'posted'); const [c] = (await node()).casts; assert.equal(c.text, 'Hello  <b>x</b> https://a.example/one'); assert.deepEqual([c.mentions, c.spots, c.embeds, c.url], [[902], [6], ['https://a.example/one'], 'https://farcaster.xyz/~/channel/zao']);
    const second = '.list2 .cast:nth-of-type(2)'; await click(`${second} [aria-label=Like]`); await until(async () => (await node()).likes.some((l) => l.kind === 1), 'liked'); await click(`${second} [aria-label=Repost]`); await until(async () => (await node()).likes.some((l) => l.kind === 2), 'reposted'); assert.ok(await has(`${second} .loved`)); await click(`${second} [aria-label=Like]`); await until(async () => !(await node()).likes.some((l) => l.kind === 1), 'taken back');
    await click(`${second} [aria-label^=Answers]`); await until(async () => /1 answer[\s\S]*Leave it in/i.test(await text()), 'answers'); await click('.askrow'); await until(async () => /You are answering Night Shift[\s\S]*tape hiss/.test(await text('.reply2')), 'what is answered'); await pen('Agreed'); await press('Answer', '.pen .act'); await until(async () => /2 answers[\s\S]*Agreed/i.test(await text()), 'answered'); assert.equal((await node()).casts[0].parent.fid, 901); await sleep(300); await shot('20-snap-post.png');
    await click('.list2 .cast .facebtn'); await until(() => has('dialog .meis'), 'person'); await until(() => js(`!document.querySelector('dialog .btn').disabled`), 'known'); await press('Follow', 'dialog button'); await until(async () => /Following/.test(await text('dialog')), 'following'); assert.deepEqual((await node()).links, ['777>901']); await press('Close', 'dialog button');
    await open('#/snap'); await until(async () => (await casts()) === 4, 'back'); await click('.list2 .cast [aria-label=Share]'); await until(() => has('dialog'), 'share'); await press('Delete it', 'dialog button'); await until(async () => /Delete this post/.test(await text('dialog')), 'sure'); await press('Delete it', 'dialog .btn'); await until(async () => (await casts()) === 3, 'gone'); assert.equal((await node()).casts.length, 1);
    await open('#/snapwrite'); await until(() => has('.pen textarea'), 'pen'); await pen('x'.repeat(330)); assert.match(await text('.pen'), /Goes out as a long post/); await pen('é'.repeat(513)); assert.match(await text('.pen'), /Too long/); assert.ok(await js(`document.querySelector('.pen .act').disabled`)); await pen('');
  });
  await check('hypersnap: a node that is down or slow, an approval that ended, and turning it off', async () => {
    const node = async (how = '') => (await fetch(SITE + 'practice/snap?how=' + how)).json();
    await node('down'); await open('#/snap/wavewarz'); await until(async () => /did not answer/.test(await text()), 'down is said'); await node('ok'); await press('Try again', 'main button'); await until(async () => /New here/.test(await text()), 'back'); assert.match(await text(), /No\. 903/);
    await node('forget'); await open('#/snapwrite'); await until(() => has('.pen textarea'), 'pen'); await js(`(()=>{const t=document.querySelector('.pen textarea');t.value='After it ended';t.dispatchEvent(new Event('input'))})()`); await press('Post', '.pen .act'); await until(async () => /Hypersnap is off in this browser/.test(await text()), 'says it ended'); assert.equal((await node()).casts.filter((c) => /ended/.test(c.text)).length, 0);
    await node('slow'); await open('#/snapon'); await until(async () => /Check again|Sign with/.test(await text('.turn')), 'page'); if (/Check again/.test(await text('.turn'))) await press('Start again', '.turn button'); else await press('Sign with your wallet', '.turn button'); await until(async () => /slow to answer/.test(await text('.turn')), 'slow is said', 250); await node('ok'); await press('Check again', '.turn button'); await until(async () => /You can write/.test(await text('.turn')), 'on after all');
    await open('#/snap'); await until(() => has('[aria-label="Hypersnap settings"]'), 'settings'); await click('[aria-label="Hypersnap settings"]'); await until(async () => /for 90 more days/.test(await text('dialog')), 'says how long'); await press('Turn it off', 'dialog button'); await until(async () => (await node()).keys === 0, 'key taken back'); 
  });
  await check('bluesky: popular, older posts, a topic, a person, one post, hiding, and when it is down', async () => {
    const casts = () => js(`document.querySelectorAll('.list2 .cast:not(.bone)').length`), how = (h) => fetch(SITE + 'practice/bsky?how=' + h);
    await open('#/snap'); await until(() => has('.modes'), 'switch'); await press('Bluesky', '.modes button'); await until(async () => (await casts()) === 3, 'popular'); assert.match(await text(), /1.2K/); assert.match(await text(), /<b>x<\/b>/); assert.doesNotMatch(await text(), /Not for strangers|labelled one/); await sleep(300); await shot('23-bsky.png');
    await press('Older posts', '.older button'); await until(async () => (await casts()) === 4 && !(await has('.older')), 'older, then the end');
    await press('#music', '.chan a'); await until(async () => (await casts()) === 2, 'topic'); assert.match(await text(), /More about #music on Bluesky/); await press('Another', '.chan button'); await until(() => has('dialog input'), 'find'); await js(`document.querySelector('dialog input').value='@mara.example.com'`); await press('Open it', 'dialog button'); await until(async () => (await casts()) === 1 && /@mara\.example\.com/.test(await text('.chan')), 'person, no repost');
    await click('.cast [aria-label^=Answers]'); await until(async () => /1 answer[\s\S]*That last note/i.test(await text()), 'answers'); assert.doesNotMatch(await text(), /Hidden answer/); assert.ok(await js(`document.querySelector('.askrow').href.startsWith('https://bsky.app/profile/')`)); await sleep(200); await shot('24-bsky-post.png');
    await open('#/bsky'); await until(async () => (await casts()) === 3, 'back'); await click('.cast [aria-label=Share]'); await until(() => has('dialog'), 'share'); await press('Hide this person', 'dialog button'); await until(async () => (await casts()) === 2, 'hidden'); await open('#/bsky/u/mara.example.com'); await until(async () => /You hid this person/.test(await text()), 'says so'); await press('Show them again', 'main button'); await until(async () => (await casts()) === 1, 'shown again');
    await open('#/bsky/u/quiet.example.com'); await until(async () => /Only for people signed in to Bluesky/.test(await text()), 'shy'); await open('#/bsky/u/nobody.example.com'); await until(async () => /Nobody has that name/.test(await text()), 'nobody');
    await how('down'); await open('#/bsky'); await until(async () => /Bluesky did not answer/.test(await text()), 'down is said'); await how('ok'); await press('Try again', 'main button'); await until(async () => (await casts()) === 3, 'back up');
    await js(`document.querySelector('.modes [aria-checked=true]').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true}))`); await until(async () => (await js('location.hash')) === '#/far', 'arrow keys'); await open('#/snapwrite'); await until(() => has('.modes'), 'writing'); assert.doesNotMatch(await text('.modes'), /Bluesky/);
  });
  await check('farcaster: read by itself, open a post, and hand the words over', async () => {
    const casts = () => js(`document.querySelectorAll('.list2 .cast:not(.bone)').length`), pen = (v) => js(`(()=>{const t=document.querySelector('.pen textarea');t.value=${JSON.stringify(v)};t.dispatchEvent(new Event('input'))})()`), href = () => js(`document.querySelector('.pen .act').getAttribute('href')`);
    await open('#/snap/zao'); await until(async () => (await casts()) >= 3, 'hypersnap'); assert.doesNotMatch(await text(), /Side B/); assert.match(await text('.list2 .tag'), /Hypersnap/);
    await press('Farcaster', '.modes button'); await until(async () => (await casts()) === 2, 'farcaster'); assert.match(await text(), /The main Farcaster network/); assert.match(await text(), /Side B starts too fast/); assert.doesNotMatch(await text(), /tape hiss/); assert.match(await text('.list2 .tag'), /Farcaster/); await sleep(500); await shot('26-far.png');
    assert.ok(!(await has('.list2 [aria-label=Like]')) && !(await has('.list2 [aria-label=Repost]'))); assert.match(await js(`document.querySelector('.list2 [aria-label="Like or answer on Farcaster"]').href`), /^https:\/\/farcaster\.xyz\/~\/conversations\/0x/);
    await click('.list2 [aria-label^=Answers]'); await until(async () => /1 answer[\s\S]*Then slow it down/i.test(await text()), 'answers'); assert.match(await js(`document.querySelector('.askrow').href`), /farcaster\.xyz/); await sleep(300); await shot('27-far-post.png');
    await open('#/farwrite'); await until(() => has('.pen textarea'), 'pen'); assert.equal(await href(), null); await pen('Side A & side B #1 https://a.example/one'); const u = new URL(await href()); assert.equal(u.origin + u.pathname, 'https://farcaster.xyz/~/compose'); assert.equal(u.searchParams.get('text'), 'Side A & side B #1'); assert.equal(u.searchParams.get('embeds[]'), 'https://a.example/one'); assert.equal(u.searchParams.get('channelKey'), 'zao'); await sleep(200); await shot('28-far-write.png');
    await pen('é'.repeat(513)); assert.equal(await href(), null); assert.match(await text('.pen'), /Too long/); await press('Start over', '.pen button'); assert.equal(await js(`document.querySelector('.pen textarea').value`), '');
    await fetch(SITE + 'practice/far?how=down'); await open('#/far/wavewarz'); await until(async () => /Farcaster did not answer/.test(await text()), 'down is said'); await fetch(SITE + 'practice/far?how=ok'); await press('Try again', 'main button'); await until(async () => /Nothing in \/wavewarz on Farcaster/.test(await text()), 'empty is said'); await open('#/far/zao');
  });
  await check('apps: find one, open it, save it, and put three side by side', async () => {
    const n = () => js(`document.querySelectorAll('.apps .aapp:not(.bone)').length`), typed = (v) => js(`(()=>{const i=document.querySelector('main .find input');i.value=${JSON.stringify(v)};i.dispatchEvent(new Event('input'))})()`);
    await open('#/find'); await until(() => has('.appsin'), 'way in'); await sleep(300); await shot('29-find-apps.png'); await click('.appsin'); await until(async () => (await n()) >= 21, 'the list'); await sleep(900); await shot('30-apps.png');
    assert.ok(await js(`[...document.querySelectorAll('.apps img')].every(i=>i.complete&&i.naturalWidth>40)`), 'logos'); assert.ok(!(await js(`document.querySelector('main').innerText.includes('\\u2014')`)), 'no long dash');
    await typed('iphone'); assert.equal(await n(), 1); await typed('qqqq'); assert.match(await text(), /No app like that/); await press('See all', 'main .btn'); assert.ok((await n()) >= 21); await press('Tools', '.chan button'); const tools = await n(); assert.ok(tools > 2 && tools < 21); await press('Saved', '.chan button'); assert.match(await text(), /No apps saved yet/); await press('All', '.chan button');
    await js(`document.querySelector('.apps a[href="#/apps/tabbycats"]').click()`); await until(async () => /TabbyCats[\s\S]*What people like[\s\S]*Things to weigh/.test(await text()), 'one app'); assert.equal(await js(`document.querySelector('.does2 a').href`), 'https://tabbycats.party/'); await click('.keepit'); await press('Compare', '.does2 button'); await until(async () => /Pick one more/.test(await text('.tray')), 'tray'); await sleep(300); await shot('31-app.png');
    await open('#/apps'); await until(async () => (await n()) >= 21, 'back'); await press('Saved', '.chan button'); assert.equal(await n(), 1); await press('All', '.chan button'); for (const id of ['juke', 'quilcast']) await click(`[data-pick=${id}]`); assert.match(await text('.tray'), /3 picked/); await click('[data-pick=farcaster]'); assert.match(await text('.toast'), /3 at most/); await sleep(300); await shot('32-apps-picked.png');
    await press('Side by side', '.tray a'); await until(async () => /Good for[\s\S]*Things to weigh[\s\S]*On Hypersnap/.test(await text('.versus')), 'side by side'); assert.equal(await js('location.hash'), '#/apps/vs/tabbycats+juke+quilcast'); assert.equal(await js(`document.querySelectorAll('.heads2 .cell').length`), 3); await sleep(400); await shot('33-versus.png');
    await open('#/apps/nobody'); await until(async () => /not on the list/.test(await text()), 'unknown app');
  });
  await check('hypersnap screens fit a phone and small windows', async () => {
    for (const [w, h] of [[375, 812], [320, 568], [1280, 600]]) for (const p of ['#/snap', '#/snapwrite', '#/snapon', '#/casual', '#/far', '#/farwrite', '#/bsky', '#/write']) {
      await size(w, h, w < 500); await open('#/base'); await open(p); await sleep(700); if (p !== '#/write') await shot(`21-${p.slice(2)}-${w}.png`); assert.ok(await js(`document.documentElement.scrollWidth <= innerWidth`), `sideways ${w} ${p}`);
      assert.deepEqual(await js(`[...document.querySelectorAll('.modes button')].filter(b=>b.scrollWidth>b.clientWidth).map(b=>b.innerText)`), [], `switch cut ${w} ${p}`);
    } await size(1280, 900);
  });
  await check('ask the ZAO Brain and put the answer in a post', async () => {
    await open('#/write'); await until(() => has('.write textarea'), 'pen'); await press('Add', '.write .cto'); await until(() => has('dialog .modes'), 'sheet'); await press('Brain', 'dialog [role=radio]'); await js(`(()=>{const i=document.querySelector('dialog input');i.value='what is a fractal';i.dispatchEvent(new Event('input'))})()`);
    await until(async () => /small groups talk/.test(await text('dialog')), 'answer'); await sleep(200); await shot('22-brain.png'); await press('Add', 'dialog .add'); await until(async () => /From the ZAO Brain/.test(await text('.put')), 'in the post'); await click('.put .icon');
  });
  await check('casual: report a post, and never your own', async () => {
    await open('#/casual'); await until(async () => (await posts()) >= 2, 'feed'); await press('Report', 'main .post .del'); await until(() => has('dialog'), 'why'); await press('Spam', 'dialog button'); await until(async () => /The ZAO will look/.test(await text('.toast')), 'sent'); assert.ok((await (await fetch(SITE + 'practice/reports')).json()).some((r) => r.casual && r.reason === 'spam'));
  });
  await check('phone sizes: post words 16 to 18, nothing over 30, one header row of one height', async () => {
    const other = await js(`fetch('api/profiles?q=night').then(r=>r.json()).then(r=>Object.keys(r.profiles)[0])`), pages = [['home', '#/'], ['base', '#/base'], ['music', '#/music'], ['person', '#/u/' + other], ['post', '#/p/5'], ['casual', '#/casual'], ['bsky', '#/bsky'], ['far', '#/far/zao'], ['farwrite', '#/farwrite'], ['apps', '#/apps'], ['app', '#/apps/tabbycats'], ['versus', '#/apps/vs/tabbycats+juke+quilcast'], ['find', '#/find'], ['write', '#/write'], ['edit', '#/me']], bad = [];
    for (const w of [320, 360, 390, 430]) for (const [name, h] of pages) {
      await size(w, 800, true); await open('#/saved'); await open(h); await sleep(650); await shot(`phone-${w}-${name}.png`);
      bad.push(...(await js(`(()=>{const out=[],px=(n)=>parseFloat(getComputedStyle(n).fontSize),seen=(n)=>n.offsetParent&&n.getBoundingClientRect().width>1;
        for(const n of document.querySelectorAll('body *')){if(!seen(n)||![...n.childNodes].some(c=>c.nodeType===3&&c.data.trim()))continue;if(px(n)>30)out.push('big '+px(n)+' '+n.className+' '+n.textContent.slice(0,20))}
        for(const n of document.querySelectorAll('main .words, main .says2'))if(seen(n)&&(px(n)<16||px(n)>18))out.push('words '+px(n)+' '+n.className);
        const bar=document.querySelector('main .bar');if(bar){const k=[...bar.querySelectorAll('.icon,.btn')].filter(seen).map(n=>Math.round(n.getBoundingClientRect().height));if(new Set(k).size>1)out.push('header '+k);if(bar.getBoundingClientRect().height>56)out.push('header tall')}
        if(document.documentElement.scrollWidth>innerWidth)out.push('sideways');return out})()`)).map((x) => `${w} ${name}: ${x}`));
    }
    await size(1280, 900); assert.deepEqual([...new Set(bad)], []);
  });
  await check('wide sizes: 768, 1024, 1366 and 1920 show every page whole', async () => {
    const other = await js(`fetch('api/profiles?q=night').then(r=>r.json()).then(r=>Object.keys(r.profiles)[0])`), pages = [['home', '#/'], ['base', '#/base'], ['music', '#/music'], ['battles', '#/battles'], ['person', '#/u/' + other], ['post', '#/p/5'], ['casual', '#/casual'], ['snap', '#/snap'], ['far', '#/far/zao'], ['farwrite', '#/farwrite'], ['apps', '#/apps'], ['app', '#/apps/tabbycats'], ['versus', '#/apps/vs/tabbycats+juke+quilcast'], ['bsky', '#/bsky'], ['find', '#/find'], ['write', '#/write'], ['edit', '#/me'], ['tip', '#/tip/' + other], ['split', '#/split']], bad = [];
    for (const [w, h] of [[768, 1024], [1024, 768], [1366, 768], [1920, 1080]]) for (const [name, at] of pages) {
      await size(w, h); await open('#/saved'); await open(at); await sleep(800); await shot(`wide-${w}-${name}.png`);
      bad.push(...(await js(`(()=>{const out=[],W=innerWidth;if(document.documentElement.scrollWidth>W)out.push('sideways '+document.documentElement.scrollWidth);
        for(const n of document.querySelectorAll('main :is(button,a,input,textarea,h1,h2,p,img),.side *,.aside *')){const b=n.getBoundingClientRect();if(!n.offsetParent||!b.width||n.closest('.faces2,.faces,.kinds,.chan,.tp-to,.tp-ph,.whole,#light,.cover,.hold,.sr'))continue;if(b.left<-1||b.right>W+1)out.push('outside '+n.tagName+'.'+n.className+' '+Math.round(b.right))}
        for(const n of document.querySelectorAll('button,.btn')){if(n.offsetParent&&n.scrollWidth>n.clientWidth+2&&!n.closest('.faces2,.sp,.zs,.hold'))out.push('cut '+n.className+' '+n.innerText.slice(0,20))}
        if(innerWidth<1000&&document.querySelector('main').getBoundingClientRect().width>660&&!document.querySelector('.tp,.pform,.turn')&&document.body.classList.contains('app')&&!document.body.classList.contains('vs'))out.push('stretched');
        const play=location.hash==='#/'&&W<1000&&document.querySelector('.list2 .zs .play2');if(play){const y=play.getBoundingClientRect().bottom,d=document.querySelector('.dock');if(y>(d&&d.offsetHeight?d.getBoundingClientRect().top:innerHeight))out.push('play button hidden '+Math.round(y))}
        const bar=document.querySelector('main .bar');if(bar&&bar.offsetParent){const k=[...bar.querySelectorAll('.icon,.btn')].filter(n=>n.offsetParent).map(n=>Math.round(n.getBoundingClientRect().height));if(new Set(k).size>1)out.push('header '+k)}return out})()`)).map((x) => `${w} ${name}: ${x}`));
    }
    await size(1280, 900); assert.deepEqual([...new Set(bad)], []);
  });
  // ---------- your own profile ----------
  const field = (q, v) => js(`(()=>{const x=document.querySelector(${JSON.stringify(q)});x.value=${JSON.stringify(v)};x.dispatchEvent(new Event('input'))})()`);
  const giveFile = (q, w, h) => js(`(async()=>{const c=document.createElement('canvas');c.width=${w};c.height=${h};const x=c.getContext('2d');for(let i=0;i<${w};i+=40){x.fillStyle='hsl('+i/6+' 70% 45%)';x.fillRect(i,0,40,${h})}x.fillStyle='#fff';x.beginPath();x.arc(${w}/2,${h}/2,Math.min(${w},${h})/3,0,7);x.fill();const b=await new Promise(r=>c.toBlob(r,'image/jpeg',.9)),a=new Uint8Array(await b.arrayBuffer()),n=new TextEncoder().encode('Exif\\0\\0GPS-SECRET-PLACE'),g=new Uint8Array(4+n.length);g.set([255,225,0,n.length+2]);g.set(n,4);const d=new DataTransfer();d.items.add(new File([a.slice(0,2),g,a.slice(2)],'me.jpg',{type:'image/jpeg'}));const i=document.querySelector(${JSON.stringify(q)});i.files=d.files;i.dispatchEvent(new Event('change'))})()`);
  const YOU = '0x' + 'a1'.repeat(20), api = async (p) => (await fetch(SITE + 'api/' + p)).json();
  await check('profile: starts filled in, shows what others will see, says what is wrong, and saves with one signature', async () => {
    await size(1366, 768); await open('#/u/' + YOU); if (!(await has('.meb'))) { await press('Connect', 'button'); await until(() => has('.meb'), 'connected'); await sleep(400); if (await has('dialog')) await press('Close', 'dialog button'); }
    await until(async () => /Set up your profile/.test(await text('.id .does')), 'offered on your own page'); await press('Set up your profile', '.does button'); await until(() => has('.pform'), 'form');
    assert.equal(await js(`document.querySelector('#pf-name').value`), 'Test Person'); assert.equal(await js(`document.querySelector('#pf-bio').value`), 'I test things. All day.'); assert.equal(await js(`document.querySelector('#pf-place').value`), 'Kitwe'); assert.match(await text('.ptop'), /Test Person\s*0xa1a1…a1a1/i);
    await giveFile('#pf-face', 900, 1300); await until(() => has('.id .seal img'), 'picture shown'); await giveFile('#pf-cover', 2000, 1500); await until(() => has('.cover.pic img'), 'cover shown'); assert.ok(await has('.move-face input') && await has('.move-cover input'));
    await field('#pf-name', 'zaal.eth'); await press('Save', '.psave button'); assert.match(await text('.wrong'), /cannot look like/); assert.ok(!(await has('.toast .spin')));
    await field('#pf-name', 'Z.a.a.I'); await press('Save', '.psave button'); assert.match(await text('.wrong'), /kept for Zaal/); assert.ok(!(await has('.toast .spin'))); await field('#pf-name', 'Studio Late'); await field('.pform input[type=url]', 'http://bad.example'); await press('Save', '.psave button'); assert.match(await text('.wrong'), /starts with https/); await field('.pform input[type=url]', 'studio.example/late');
    await press('Pick a song', '.pform button'); await until(() => has('dialog input'), 'songs'); assert.ok(!(await has('dialog .modes'))); await js(`(()=>{const i=document.querySelector('dialog input');i.value='back';i.dispatchEvent(new Event('input'))})()`); await until(() => has('dialog .add'), 'found'); await click('dialog .add'); await until(() => has('.mysong .sp'), 'song on the page');
    await press('Pick a post', '.pform button'); await until(() => has('dialog'), 'posts'); if (await has('dialog .opt')) await click('dialog .opt'); else await press('Close', 'dialog button');
    await sleep(400); await shot('26-edit-1366.png'); for (const w of [390, 320]) { await size(w, 780, true); await sleep(350); await js('scrollTo(0,0)'); await sleep(150); await shot(`26-edit-${w}.png`); await js(`document.querySelector('#pf-name').scrollIntoView({block:'center'})`); await sleep(150); await shot(`27-form-${w}.png`); assert.ok(await js('document.documentElement.scrollWidth <= innerWidth'), 'sideways ' + w); } await size(1366, 768); await sleep(150); await until(() => has('.psave'), 'form drawn again for this size'); assert.equal(await js(`document.querySelector('#pf-name').value`), 'Studio Late');
    await js(`window.sent=0;window.said='';{const f=window.fetch;window.fetch=(u,o)=>{if(String(o?.body).includes('eth_sendTransaction'))window.sent++;if(String(o?.body).includes('personal_sign'))window.said=JSON.stringify(o.body);return f(u,o)}};0`);
    await press('Save', '.psave button'); await until(async () => /Your profile is saved/.test(await text('.toast')), 'saved'); assert.equal(await js('window.sent'), 0);
    const p = (await api('profile?who=' + YOU)); assert.equal(p.n, 1); assert.equal(p.profile.name, 'Studio Late'); assert.deepEqual(p.profile.links, ['https://studio.example/late']);
    for (const k of ['face', 'cover']) { const b = Buffer.from(await (await fetch(SITE + 'photos/' + p.profile[k] + '.jpg')).arrayBuffer()); assert.ok(b.length > 1000 && b.length < 400_000 && !b.includes('GPS-SECRET'), k); }
    await until(async () => /Studio Late/.test(await text('.id h1')), 'on the page'); await sleep(500); await shot('28-page-1366.png');
  });
  await check('profile: the name and picture show everywhere, always with the wallet beside it', async () => {
    await until(() => has('.meb .seal img'), 'side'); assert.match(await text('.meb'), /Studio Late\s*0xa1a1…a1a1/i); await open('#/find'); await until(() => has('form.find'), 'find'); await js(`(()=>{const i=document.querySelector('main .find input');i.value='night';i.closest('form').requestSubmit()})()`); await until(async () => /People[\s\S]*Night Desk\s*0x/.test(await text()), 'found by name'); await sleep(200); await shot('29-search.png');
    await open('#/base'); await until(async () => /Night Desk\s*0x\w{4}…\w{4}/.test(await text()), 'in the feed'); const bad = await js(`[...document.querySelectorAll('.nm')].filter(n=>!/0x|\\.eth/.test(n.innerText)).length`); assert.equal(bad, 0); await sleep(200); await shot('30-feed.png');
    await open('#/'); await until(() => has('.faces2 .nm'), 'faces'); await sleep(500); await shot('31-home.png');
  });
  await check('profile: someone else sees it without Edit, can follow, tip and report it, and what is kept on top is first', async () => {
    const other = await js(`fetch('api/profiles?q=night').then(r=>r.json()).then(r=>Object.keys(r.profiles)[0])`); await open('#/u/' + other); await until(async () => /Night Desk/.test(await text('.id h1')), 'page'); await until(async () => /Kept on top[\s\S]*Found the hum/.test(await text('.pinned')), 'on top'); assert.doesNotMatch(await text('.id .does'), /Edit|Set up/); assert.match(await text('.id .does'), /Follow[\s\S]*Tip/);
    for (const [w, h] of [[320, 640], [390, 844], [1366, 768]]) { await size(w, h, w < 500); await sleep(500); await js('scrollTo(0,0)'); await sleep(100); await shot(`32-other-${w}.png`); assert.ok(await js('document.documentElement.scrollWidth <= innerWidth'), 'sideways ' + w); }
    await click('.cover .r'); await until(() => has('dialog'), 'menu'); await press('Report this profile', 'dialog button'); await until(async () => /What is wrong/.test(await text('dialog')), 'why'); await press('Spam', 'dialog button'); await until(async () => /The ZAO will look/.test(await text('.toast')), 'sent'); assert.ok((await (await fetch(SITE + 'practice/reports')).json()).some((r) => r.profile === other && r.reason === 'spam'));
    await open('#/tip/' + other); await until(async () => /Night Desk\s*0x/.test(await text('.tp-them')), 'tip page names both'); await until(() => has('[data-tip="pick"] .tp-go'), 'ready'); await sleep(200); await click('.tp-go'); await until(async () => /Send \$\d+(\.\d\d)? to Night Desk \(0x\w{4}…\w{4}\)\?/.test(await text('dialog')), 'the question names both'); await sleep(300); await shot('33-tip-ask.png'); await press('Close', 'dialog button'); for (const w of [320, 768, 1366]) { await size(w, 800, w < 500); await sleep(700); await shot(`33-tip-${w}.png`); assert.match(await text('.tp-them'), /Night Desk\s*0x\w{4}…\w{4}/); assert.ok(await js('document.documentElement.scrollWidth <= innerWidth')); } 
  });
  await check('profile: saying no keeps the words, a server that is down breaks nothing, and removing brings the old page back', async () => {
    await open('#/me'); await until(() => has('.pform'), 'form'); assert.equal(await js(`document.querySelector('#pf-name').value`), 'Studio Late'); await field('#pf-bio', 'Changed words');
    await fetch(SITE + 'practice/profiles?how=down'); await press('Save', '.psave button'); await until(async () => /Not saved/.test(await text('.toast')), 'says so', 200); assert.equal(await js(`document.querySelector('#pf-bio').value`), 'Changed words');
    await cdp('Page.navigate', { url: SITE + '?down#/base' }); await until(async () => (await posts()) > 5, 'feed still works'); assert.doesNotMatch(await text(), /Night Desk/); await open('#/me'); await until(async () => /did not open/.test(await text()), 'the editor says so');
    await fetch(SITE + 'practice/profiles?how=ok'); await press('Try again', 'main button'); await until(() => has('.pform'), 'back'); assert.equal(await js(`document.querySelector('#pf-bio').value`), 'Changed words'); // kept on this device
    await press('Remove my profile', '.pform button'); await until(() => has('dialog'), 'sure'); await press('Remove it', 'dialog button'); await until(async () => /Your profile is gone/.test(await text('.toast')), 'gone'); assert.equal((await api('profile?who=' + YOU)).profile, null); await until(async () => /0xa1a1…a1a1/i.test(await text('.id h1')), 'today\'s page again'); await size(1280, 900);
  });
  // The Hypersnap checks break the pretend node on purpose: only those answers from it are left out.
  await check('no errors on the page', async () => assert.deepEqual(problems.filter((p) => !/favicon|\/photos\/|practice%2Fback-room|practice\.invalid|status of (400|404|503) .*\/(snapnode|farnode|bskynode|api\/profile)/.test(p)), []));
  await cdp('Browser.close').catch(() => {});
} catch (e) { failed++; console.log('STOPPED', e.message); }
finally { site.kill(); chrome?.kill(); await sleep(800); try { fs.rmSync(profile, { recursive: true, force: true }); } catch {} }
console.log(failed ? `${failed} FAILED` : 'ALL PASS'); process.exit(failed ? 1 : 0);
