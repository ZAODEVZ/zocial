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
  chrome = spawn(chromePath, ['--headless=new', '--disable-gpu', `--remote-debugging-port=${CDP}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
  const tab = await until(async () => (await (await fetch(`http://127.0.0.1:${CDP}/json`)).json()).find((t) => t.type === 'page'), 'chrome');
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
  await size(1280, 900); await cdp('Page.navigate', { url: SITE });
  await until(async () => (await posts()) === 12, 'feed');
  await until(() => has('.shot img'), 'photo'); await sleep(300); await shot('1-home-computer.png');

  await check('feed: newest first, line break kept, quote, song card, reactions', async () => {
    const w = await js(`[...document.querySelectorAll('.post .words')].map(x=>x.textContent)`);
    assert.equal(w[0], 'Soundcheck done.\nDoors at eight.'); assert.equal(w[3], 'On repeat since Sunday.');
    assert.match(await text('.quote'), /Two mixes/); assert.match(await text('.song'), /Back room take nine\s*Listen on Audius/);
    assert.match(await text('.post .said'), /🔥 3\s*🎶 1/);
  });
  await check('nobody can post without a wallet, and connecting shows the address', async () => {
    assert.ok(!(await has('.inline'))); await press('Connect wallet'); await until(() => has('.meb'), 'connected'); assert.match(await text('.meb'), /0xa1a1…a1a1/i); await until(() => has('.inline'), 'inline');
  });
  await check('likes: the wallet is asked once for a new person, then never for them', async () => {
    const first = `main .post:not(.bone)`, n = () => js(`document.querySelector('${first} .said')?.innerText.replace(/\\s+/g,' ')`);
    await js(`window.asked=0; const f=window.fetch; window.fetch=(u,o)=>{ if(String(o?.body).includes('personal_sign')||String(o?.body).includes('eth_sendTransaction')) window.asked++; return f(u,o); }; 0`);
    await click(first + ' [aria-label=React]'); await sleep(80); assert.match(await text('.picker'), /asks once/); await click('.picker button');
    await until(() => has('dialog'), 'asks'); await sleep(500); await shot('2-like-first-time.png'); await press('Yes, for 0x');
    await until(async () => /🔥 4/.test(await n()), 'liked'); assert.ok(await has(first + ' .said .on')); assert.equal(await js('window.asked'), 1);
    await click(first + ' [aria-label=React]'); await sleep(50); assert.match(await text('.picker'), /No fee\.$/); await click('.picker button:nth-child(2)'); await until(async () => /🔥 3 🎶 2/.test(await n()), 'changed');
    assert.equal(await js('window.asked'), 1); assert.ok(!(await has('dialog')));
    await sleep(200); await open('#/you-do-not-exist'); await open('#/'); await until(async () => /🔥 3 🎶 2/.test(await n()), 'still there after reading again');
    await click(first + ' .said .on'); await until(async () => /🔥 3 🎶 1/.test(await n()), 'taken back');
    const next = `[data-post="11"]`; await click(next + ' [aria-label=React]'); await sleep(50); await click('.picker button'); await until(() => has('dialog'), 'someone new asks'); assert.match(await text('dialog'), /Like without asking/);
    await press('Close'); assert.ok(!(await has(next + ' .said')));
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
    await open('#/'); await until(async () => (await posts()) > 5, 'feed'); await js(`[...document.querySelectorAll('.post .who a:not(.no)')].find(a=>!/You/.test(a.textContent)).click()`); await until(() => has('.facts b'), 'facts'); await until(async () => (await posts()) > 0, 'their posts');
    assert.match(await text('.facts'), /posts?\s*No\. \d+\s*first post/); await press('Follow'); assert.match(await text('.id .btn'), /Following/); await sleep(200); await shot('7-person.png');
    await open('#/following'); await until(async () => (await posts()) > 0, 'following'); assert.equal(await js(`new Set([...document.querySelectorAll('.post .who b')].map(x=>x.textContent)).size`), 1);
  });
  await check('save, music, find by words, number and wallet, and hide a person', async () => {
    await open('#/'); await until(async () => (await posts()) > 5, 'feed'); await click('main .post [aria-label=Save]'); assert.ok(await has('main .post .acts .on')); await open('#/saved'); await until(async () => (await posts()) === 1, 'saved');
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
    await open('#/'); await open('#/answers'); await until(() => has('.ans'), 'again'); assert.ok(!(await has('.ans.new')));
    await click('.meb'); await until(() => has('dialog'), 'wallet'); await press('Disconnect', 'dialog button'); await until(async () => /Connect to see your answers/.test(await text()), 'left'); assert.equal(await js(`localStorage.getItem('zocial.wallet')`), null);
  });
  await check('a post that does not exist says so', async () => { await open('#/p/999'); await until(async () => /There is no No\. 999 yet/.test(await text()), 'missing'); });
  await check('fonts and pictures load under the page security rule', async () => { await js('document.fonts.ready'); assert.ok(await js(`['Inter','Space Grotesk'].every(n=>[...document.fonts].some(f=>f.family.replaceAll('"','')===n&&f.status==='loaded'))`)); });
  await check('computer windows of every size: nothing cut off', async () => {
    for (const w of [1000, 1015, 1100, 1239, 1240, 1366, 1920]) for (const p of ['#/', '#/find', '#/post/5']) {
      await size(w, 600); await open(p); await sleep(60);
      assert.ok(await js(`document.documentElement.scrollWidth <= innerWidth && document.querySelector('.side .logo').getBoundingClientRect().left >= 0`), w + ' wide, ' + p);
    }
    await size(1015, 543); await open('#/'); await shot('10-small-window.png');
  });
  await size(375, 812, true); await cdp('Page.navigate', { url: SITE + '?phone#/' }); await until(async () => (await posts()) > 5, 'phone'); await until(async () => { await js(`scrollBy(0,300)`); return has('.shot img'); }, 'photo loads when scrolled near'); await js(`scrollTo(0,0)`); await js(`document.querySelector('.dock button').click()`); await until(() => has('.dock .seal'), 'connected');
  for (const [name, h, q] of [['home', '#/', '.post'], ['post', '#/p/5', '.thread .post'], ['person', '#/u/' + 'YOU', '.facts b'], ['write', '#/write', '#text'], ['done', '#/done/13', '.plate'], ['find', '#/find', '.rank'], ['photo', '#/photo/10', 'figure img']]) await check('phone ' + name + ': no sideways scroll, buttons big enough', async () => {
    await open(h.replace('YOU', '0x' + 'a1'.repeat(20))); await until(() => has(q), name); await until(async () => !(await has('.bone')), 'loaded'); await sleep(250); await shot('p-' + name + '.png');
    assert.ok(await js(`document.documentElement.scrollWidth <= innerWidth`), 'sideways');
    for (const b of { post: ['.ask', '.quick button'], write: ['.hold'], done: [], photo: ['figcaption'] }[name] ?? ['.dock .new']) assert.ok(await js(`(()=>{const b=document.querySelector('${b}'),r=b.getBoundingClientRect();return r.bottom<=innerHeight+1&&b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))})()`), b + ' is covered or off the screen');
    assert.deepEqual(await js(`[...document.querySelectorAll('button,.dock a,.tabs a,.btn')].filter(b=>b.offsetParent&&!b.closest('.said')&&!b.closest('.toast')).map(b=>[b.className+'|'+(b.getAttribute('aria-label')||b.innerText),b.getBoundingClientRect()]).filter(([,r])=>r.height<43.5||r.width<43.5).map(([n,r])=>n+' '+Math.round(r.width)+'x'+Math.round(r.height))`), []);
  });
  await check('no errors on the page', async () => assert.deepEqual(problems.filter((p) => !/favicon|\/photos\//.test(p)), []));
  await cdp('Browser.close').catch(() => {});
} catch (e) { failed++; console.log('STOPPED', e.message); }
finally { site.kill(); chrome?.kill(); await sleep(800); try { fs.rmSync(profile, { recursive: true, force: true }); } catch {} }
console.log(failed ? `${failed} FAILED` : 'ALL PASS'); process.exit(failed ? 1 : 0);
