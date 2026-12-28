// Tipping someone, and choosing where your own tips go. The rules about money are in tips.js. Nothing in here shows until config.json
// has the address of the tip contract, so the live site has no tips before it is launched.
import { hearthAt, HEARTHS } from './hearths.js';
import { DAYS, LIMITS, make as makePass, reason } from './pass.js';
import { evenly, amountOf, dollars, make as makeTips, sharesOf, WHOLE } from './tips.js';
import { short } from './text.js';
import { note as keep } from './device.js';
import { btn, el, icon, sealSvg, sheet, toast } from './ui.js';
const WHY = { time: 'your pass is over.', left: 'it is more than your pass has left.', most: 'it is more than your pass sends at once.', gas: 'your pass has no money left for network fees.', none: 'your pass is off.', allow: 'your pass needs your yes again to use your USDC.', again: 'the last one did not go through.' };
const D = 1_000_000n, SUMS = [1n, 2n, 5n], calm = matchMedia('(prefers-reduced-motion: reduce)'), wide = matchMedia('(min-width: 900px)');

/** app: { base, me, connect, go, back, named, proof, wearing, why, tidy, faceOf } */
export function make(app) {
  /** A name people choose themselves never stands alone where money moves. */
  const both = (a, name = app.named(a)) => (name === short(a) ? name : `${name} (${short(a)})`);
  const { base, me } = app, main = document.querySelector('main'), at = () => base.cfg.tips;
  const same = (a, b) => Boolean(a && b) && a.toLowerCase() === b.toLowerCase();
  let card; const pass = () => (card ??= makePass({ at: at(), home: base.cfg.home, here: location.origin, chainId: base.cfg.chainId, me, send: base.send, rpc: (method, params) => base.client.request({ method, params }), keep: { get: (k) => localStorage.getItem('zocial.' + k), set: (k, v) => localStorage.setItem('zocial.' + k, v), drop: (k) => localStorage.removeItem('zocial.' + k) } }));
  let money; const tips = () => (money ??= makeTips({ at: at(), me, send: base.send, aside: (who) => pass().aside(who), rpc: (method, params) => base.client.request({ method, params }), call: async ({ from, to, data }) => (await base.client.call({ account: from, to, data })).data ?? '0x' }));
  const works = () => Boolean(at());
  const landed = []; // tips that got there, so a lost one is never mixed up with them
  let going = null; // a tip on its way. It carries on when the page is left, and shows again when it is opened

  // Tips we cannot tell about yet, one for each person, kept on this device so that a reload does not forget them.
  const book = () => { try { return JSON.parse(keep('tips')) || {}; } catch { return {}; } };
  const remember = (person, rec) => { const b = book(), k = person.toLowerCase(); if (rec) b[k] = rec; else delete b[k]; try { keep('tips', JSON.stringify(b)); } catch { /* no room on this device */ } };
  const unsure = (person) => { const r = book()[person.toLowerCase()]; return r?.at === at() ? r : null; };
  /** 'sent', 'failed', or '' while nobody can say. */
  async function outcome(rec) {
    if (rec.hash) { const r = await base.client.getTransactionReceipt({ hash: rec.hash }).catch(() => null); if (r) return r.status === 'success' ? 'sent' : 'failed'; }
    if (Date.now() - rec.when < 8000) return ''; // a server can still be a moment behind
    if (rec.quick) return ''; // only its receipt can tell
    const hash = await tips().found({ from: rec.from, person: rec.person, post: BigInt(rec.post ?? 0), amount: BigInt(rec.sum), since: rec.since, skip: rec.skip }).catch(() => ''); if (hash) rec.hash = hash;
    return hash ? 'sent' : '';
  }

  const note = (h, p, stop) => el('div', { class: `tp-note${stop ? ' tp-stop' : ''}`, role: stop ? 'alert' : 'status' }, el('b', { textContent: h }), el('p', { textContent: p }));
  const busy = (t) => el('button', { type: 'button', class: 'tp-go', disabled: true, textContent: t });
  const receipt = (hash, t, c = '') => base.chain.scan && hash && el('a', { class: `tp-go ${c}`, href: `${base.chain.scan}/tx/${hash}`, target: '_blank', rel: 'noopener noreferrer', textContent: t });
  const face = (part) => { const h = hearthAt(part.to); return h ? el('img', { src: h.pic, alt: '' }) : sealSvg(part.to); };
  const nameOf = (part, person) => hearthAt(part.to)?.name ?? (same(part.to, person) ? (same(person, me()) ? 'Your own wallet' : 'Their own wallet') : short(part.to));
  /** Hold it for a moment. A tap, a key or a screen reader gets a plain question instead. */
  function hold(label, question, done) {
    let k, did = false; const b = el('button', { type: 'button', class: 'tp-go' }, el('i'), el('span', { textContent: label }));
    const up = () => { clearTimeout(k); if (b.classList.contains('tp-down')) { b.classList.remove('tp-down'); b.held?.(false); } };
    b.onpointerdown = (e) => { did = false; if (b.disabled || e.button) return; b.classList.add('tp-down'); b.held?.(true); k = setTimeout(() => { did = true; up(); if (!b.isConnected) return; navigator.vibrate?.(30); done(); }, 1200); };
    b.onpointerup = b.onpointerleave = b.onpointercancel = b.onblur = up; b.oncontextmenu = (e) => e.preventDefault();
    b.onclick = async () => { if (did) { did = false; return; } up(); if (await sheet(question[0], (close) => [el('h2', { textContent: question[0] }), el('p', { textContent: question[1] }), btn(question[2], () => close(true), 'gold')]) && b.isConnected) done(); }; // the page may have changed under it, with another wallet
    return b;
  }

  // ---------- the money moving. It rests while nothing happens, runs while you hold, and stops when it is there ----------
  function flow(stage) {
    let raf = 0, off = 0, last = 0, fast = 0.3;
    const run = (t) => {
      raf = requestAnimationFrame(run); const { cv, row, parts, own } = stage; if (!cv?.isConnected || document.hidden || t - last < 30) return;
      const dt = Math.min(0.06, (t - last) / 1000), w = cv.clientWidth, h = cv.clientHeight, d = Math.min(2, devicePixelRatio || 1); last = t; if (!w) return;
      if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
      stage.push *= 0.93; const want = { idle: 0.36, hold: 2.6, ask: 0.7, send: 2.1, sent: 0.1, still: 0 }[stage.mode] + stage.push * 1.8; fast += (want - fast) * 0.12; if (!calm.matches) off += dt * fast * 95;
      const g = cv.getContext('2d'), x0 = cv.getBoundingClientRect().left, mid = w / 2, hot = Math.min(1, fast / 2.2); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h); g.lineCap = 'round'; g.strokeStyle = '#fec107';
      const ends = row ? [...row.children].map((n, i) => { const r = n.lastChild.getBoundingClientRect(); return [r.left + r.width / 2 - x0, parts[i].share / 100]; }) : own ? [[wide.matches ? 0 : mid, 100]] : [];
      ends.forEach(([x, n], i) => {
        if (x < -20 || x > w + 20) return;
        const thick = 2 + n / 100 * (ends.length > 1 ? 9 : 5), side = own && x === 0, s = side ? w - cv.parentNode.clientWidth / 2 : mid + (x - mid) * 0.12;
        const path = () => { g.beginPath(); g.moveTo(s, h); if (side) g.bezierCurveTo(s, h * 0.1, w * 0.4, h * 0.5, 0, h * 0.32); else g.bezierCurveTo(s, h * 0.42, x, h * 0.62, x, 0); g.stroke(); };
        g.setLineDash([]); g.globalAlpha = 0.1 + hot * 0.13; g.lineWidth = thick * 3.4; path(); g.globalAlpha = stage.mode === 'sent' ? 0.65 : 0.3; g.lineWidth = thick * 0.55; path(); if (stage.mode === 'still') return;
        for (const [len, fat, a, c] of [[26, 1.9, 0.16, '#fec107'], [17, 1.1, 0.5, '#fec107'], [7, 0.8, 1, '#fff3cd']]) { g.lineDashOffset = -off - i * 23 + len; g.setLineDash([len, 58 - hot * 22 - len]); g.globalAlpha = a; g.lineWidth = thick * fat; g.strokeStyle = c; path(); } g.strokeStyle = '#fec107';
      });
    };
    raf = requestAnimationFrame(run); app.tidy.push(() => cancelAnimationFrame(raf));
  }

  // ---------- tip someone ----------
  async function page(r, stale) {
    if (!works()) return app.go('#/');
    let person = r.address, post = r.id ?? 0n;
    if (r.id) { try { person = (base.known.get(r.id) ?? (await base.read('get', [r.id]))).author; } catch { return stale() || app.go(`#/p/${r.id}`); } if (stale()) return; }
    if (same(person, me())) { history.replaceState(null, '', '#/split'); return split(r, stale); }
    const stage = { mode: 'still', push: 0, cv: null, row: null, parts: [], own: false }; flow(stage);
    let q = null, mine = null, again = false, sum = going && same(going.person, person) ? going.sum : D, name = '', other = false, handle = '';
    const pic = el('div', { class: 'tp-ph' }, el('div', { class: 'tp-bk' }, sealSvg(person, true)), el('div', { class: 'tp-pic' }, sealSvg(person, true))), title = el('b'), wallet = el('small', { class: 'tp-at' });
    // The chosen name, then what the wallet proved, and always the wallet itself.
    const tell = () => { const s = short(person), at = handle && `@${handle}`, proof = app.proof(person); name = app.named(person); if (name === s && at) name = at; title.textContent = name; wallet.textContent = name === s ? '' : [proof, at, s].filter((x, i, l) => x && x !== name && l.indexOf(x) === i).join(', '); };
    const heard = (k) => { if (same(k, person) && !stale()) tell(); }; tell(); app.wearing.add(heard); app.tidy.push(() => app.wearing.delete(heard));
    app.faceOf(person).then((f) => { // the picture this wallet proved is its own, on Farcaster
      if (!f || stale()) return; handle = f.handle; tell();
      if (f.face) { const i = new Image(); i.onload = () => { if (!stale()) pic.replaceChildren(el('img', { class: 'tp-bk', src: f.face, alt: '' }), el('img', { class: 'tp-pic', src: f.face, alt: `${name}` })); }; i.src = f.face; }
    }).catch(() => {});

    function draw(st, top, ...kids) {
      const tight = ['sent', 'changed', 'short', 'no', 'failed', 'unsure'].includes(st) || other;
      main.replaceChildren(el('div', { class: `tp${q?.own ? ' tp-direct' : ''}${tight ? ' tp-tight' : ''}`, 'data-tip': st }, el('div', { class: 'tp-glow' }),
        el('div', { class: 'tp-them' }, pic, el('button', { type: 'button', class: 'tp-shut', 'aria-label': 'Close', onclick: app.back }, icon('shut')), el('h1', {}, el('small', { textContent: top }), title, wallet)),
        el('div', { class: 'tp-act' }, kids.filter(Boolean))));
    }
    const canvas = () => (stage.cv = el('canvas', { 'aria-hidden': 'true' }));
    const much = (m) => el('p', { class: 'tp-much' }, el('span', { textContent: dollars(m).replace(/\.00$/, '') }), el('small', { textContent: 'USDC' }));
    const bill = () => el('p', { class: 'tp-bill' }, el('span', {}, 'Zocial takes ', el('b', { textContent: '$0.00' })), el('span', {}, 'Base fee ', el('b', { textContent: 'about $0.002' })));
    function people(m) {
      stage.parts = q?.parts ?? []; stage.own = Boolean(q?.own); stage.row = null; if (!q || q.own) return null;
      const a = sharesOf(q.parts, m), many = q.parts.length > 6;
      return (stage.row = el('ul', { class: `tp-to${many ? ' tp-many' : ''}`, 'aria-label': 'Who gets what', tabIndex: many ? 0 : null }, q.parts.map((p, i) => { const n = el('li', {}, el('span', { textContent: nameOf(p, person) }), el('b', { textContent: dollars(a[i]) }), el('i', {}, face(p))); n.style.setProperty('--i', i); return n; })));
    }
    /** st: what is going on. x: more about it, such as the receipt or how much they have. */
    function paint(st, x = {}) {
      if (stale()) return; if (x.q) q = x.q;
      stage.mode = { sent: 'sent', sending: 'send', wallet: 'ask', allow: 'ask', checking: 'ask', unsure: 'still', reading: 'still', unread: 'still', short: 'still' }[st] ?? 'idle';
      if (st === 'reading' || st === 'unread') return draw(st, 'Tip', el('div', { class: 'tp-wait' }), canvas(), much(sum), st === 'reading' ? note('Finding out who gets it', 'One moment.') : note('We could not read where this tip goes', 'Nothing can be sent until we know. Check your connection.', true), st === 'unread' && el('button', { type: 'button', class: 'tp-go', textContent: 'Try again', onclick: read }));
      if (st === 'sent') {
        other = false; draw(st, 'Your tip is with', people(sum), canvas(), much(sum), note('It got there', q.own ? 'All of it is in their own wallet.' : q.parts.length === 1 ? `All of it went where they chose.` : `Shared ${q.parts.length} ways, just as they chose.`), bill(), el('button', { type: 'button', class: 'tp-go', textContent: 'Done', onclick: app.back }), receipt(x.hash, 'See the receipt', 'tp-quiet'));
        return arrive();
      }
      if (['checking', 'allow', 'wallet', 'sending', 'unsure'].includes(st)) {
        other = false; return draw(st, 'Tip', people(sum), canvas(), much(sum), st === 'checking' ? note('Checking', 'Making sure nothing changed since you looked.') : st === 'allow' ? note('Your wallet asks twice', x.kept ? `First to let Zocial tips use ${dollars(sum + x.kept)} of your USDC: ${dollars(sum)} for this tip, and the ${dollars(x.kept)} your pass still has. Then to send it.` : `First to let Zocial tips use ${dollars(sum)} of your USDC, no more than that. Then to send it.`) : st === 'wallet' ? note('Say yes in your wallet', `Check it says ${dollars(sum)} USDC.`) : st === 'sending' ? note('On its way', 'A few seconds. You can close this, the tip still goes.') : note('We cannot tell yet if it went', x.rec?.hash ? 'Look at the receipt before you tip again, so you do not pay twice.' : 'Look in your wallet before you tip again, so you do not pay twice. We keep checking.', true), bill(),
          st === 'unsure' ? receipt(x.rec?.hash, 'Look at the receipt') || busy('Look in your wallet') : busy(st === 'checking' ? 'One moment' : st === 'allow' ? 'Step 1 of 2' : st === 'wallet' ? 'Waiting for your wallet' : `Sending ${dollars(sum)}`), st === 'unsure' && el('button', { type: 'button', class: 'tp-go tp-quiet', textContent: 'I looked, it did not go', onclick: () => { remember(person, null); if (x.job) x.job.st = 'done'; read(); } }));
      }
      choose(st, x);
    }
    function arrive() { // each one fills up in turn
      const box = main.firstChild; if (calm.matches || !stage.row) return box.classList.add('tp-got');
      const a = sharesOf(q.parts, sum), t0 = performance.now(); requestAnimationFrame(() => requestAnimationFrame(() => box.classList.add('tp-got')));
      [...stage.row.children].forEach((n, i) => { const b = n.children[1], f = (t) => { const k = Math.max(0, Math.min(1, (t - t0 - i * 130) / 800)); b.textContent = k < 1 ? `$${(Number(a[i]) * k / 1e6).toFixed(2)}` : dollars(a[i]); if (k < 1 && b.isConnected) requestAnimationFrame(f); }; requestAnimationFrame(f); });
    }
    function choose(st, x) {
      const B = el('div'), C = el('div'), err = el('p', { class: 'tp-err', role: 'status' }), inp = el('input', { inputMode: 'decimal', autocomplete: 'off', 'aria-label': 'Amount in dollars', placeholder: '0.00', maxLength: 8 }), type = el('label', { class: 'tp-much' }, '$', inp, el('small', { textContent: 'USDC' }));
      let ok = sum; const pick = (n) => { other = !n; inp.value = ''; err.textContent = ''; ok = n ? n * D : null; if (n) { sum = ok; stage.push = 1; } fill(); if (!n) inp.focus(); };
      const radios = [...SUMS, 0n].map((n) => el('button', { type: 'button', role: 'radio', textContent: n ? `$${n}` : 'Other', onclick: () => pick(n) })), sums = el('div', { class: 'tp-sums', role: 'radiogroup', 'aria-label': 'How much' }, radios);
      sums.onkeydown = (e) => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: 3, ArrowUp: 3 }[e.key]; if (!d) return; e.preventDefault(); const i = (radios.indexOf(document.activeElement) + d) % 4; pick([...SUMS, 0n][i]); radios[i].focus(); };
      function fill() {
        radios.forEach((b, i) => { const on = i === 3 ? other : !other && ok === SUMS[i] * D; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; });
        if (stage.row) { const a = ok ? sharesOf(q.parts, ok) : null; [...stage.row.children].forEach((n, i) => { n.children[1].textContent = a ? dollars(a[i]) : '$0.00'; }); }
        if (!other) B.replaceChildren(much(sum)); else if (!B.contains(type)) B.replaceChildren(type, err);
        const no = mine && ok ? mine.wrong(ok) : 'none', why = no || (again ? 'again' : ''), quick = !why, has = why === 'short' ? mine.has : st === 'short' && ok > x.has ? x.has : null;
        const warn = st === 'changed' ? note(`${both(person, name)} just changed who gets it`, 'Nothing was sent. This is the new split.', true) : st === 'no' ? note('You said no in your wallet', 'Nothing was sent.') : st === 'failed' ? note('That did not go through', x.said, true) : st === 'short' || has != null ? note(`You have ${dollars(has ?? x.has)} USDC on Base`, 'Add some, or tip less.', true) : null;
        const go = !me() ? el('button', { type: 'button', class: 'tp-go', textContent: 'Connect your wallet to tip', onclick: app.connect }) : !ok ? busy('Type an amount') : has != null ? busy('Not enough USDC') : hold(`Hold to send ${dollars(ok)}`, [`Send ${dollars(ok)} to ${both(person, name)}?`, `It is USDC on Base, and a tip cannot be taken back. ${quick ? 'It goes at once, with your pass.' : 'Your wallet asks you to confirm.'}`, `Send ${dollars(ok)}`], () => send(ok, quick));
        go.held = (on) => { stage.mode = on ? 'hold' : st === 'short' ? 'still' : 'idle'; };
        C.replaceChildren(...[warn, bill(), go, mine && ok && has == null && el('p', { class: 'tp-pass', role: 'status', textContent: quick ? `Goes at once. Your pass has ${dollars(mine.left)} left.` : `Your wallet asks this time: ${WHY[why]}` }), el('p', { class: 'tp-fine', textContent: `${q.own ? 'It all goes to their own wallet. ' : q.parts.length > 6 ? `${q.parts.length} share this, swipe to see them all. ` : ''}USDC on Base, all of it or none. A tip cannot be taken back.` })].filter(Boolean));
      }
      inp.oninput = () => { inp.style.width = `${Math.max(2.4, inp.value.length) * 0.54}em`; ok = amountOf(inp.value); if (ok) sum = ok; stage.push = 1; const n = Number(inp.value.trim().replace(',', '.')); err.textContent = !inp.value.trim() || ok ? '' : n > 500 ? '$500 is the most in one go' : 'Use dollars and cents, like 1.50'; fill(); };
      draw(st, 'Tip', people(sum), canvas(), B, sums, C); other ||= !SUMS.includes(sum / D) || sum % D > 0n; if (other) { inp.value = dollars(sum).slice(1); inp.oninput(); } else fill();
    }
    async function read() {
      paint('reading'); try { [q, mine] = await Promise.all([tips().quote(person, D), ready()]); } catch (e) { console.error(e); return paint('unread'); }
      paint('pick');
    }
    /** The pass, with a quick answer to whether it can send this much. No pass, or no answer: the wallet is asked, as always. */
    async function ready() { try { const p = me() && (await pass().now()); if (!p) return null; const low = (await pass().wrong(p, 1n)) === 'gas'; return { ...p, wrong: (n) => reason(p, n) || (low ? 'gas' : '') }; } catch (e) { console.error(e); return null; } }
    async function send(amount, quick = false) {
      if (going) return toast('One thing at a time', 'Your last tip is still on its way.');
      sum = amount; const from = me(), job = going = { person, sum, st: 'checking', x: {}, paint, q, look: () => !stale() };
      const step = (st, x = {}) => { Object.assign(job, { st, x, q: x.q ?? job.q }); job.paint(st, x); }, say = (t, m) => { if (!job.look()) toast(t, m); }; // told in a corner when nobody is looking at it
      step('checking'); const seen = q; let rec;
      try {
        const [now, since] = await Promise.all([tips().quote(person, amount), tips().height().then(String, () => null)]), wants = sharesOf(seen.parts, amount);
        if (now.version !== seen.version || now.parts.length !== wants.length || now.parts.some((p, i) => p.amount !== wants[i] || !same(p.to, seen.parts[i].to))) throw Object.assign(new Error('changed'), { name: 'SplitHasChanged' });
        const got = await (quick ? pass() : tips()).tip(now, post, (s, hash, kept) => {
          if (s !== 'allow') { rec = { at: at(), quick, from, person, post: String(post), since, skip: [...landed], sum: String(amount), hash, when: Date.now(), own: seen.own, parts: seen.parts.map((p) => ({ to: p.to, share: Number(p.share) })) }; remember(person, rec); } // from here on it may go, whatever happens to this page
          step(s === 'tip' ? 'wallet' : s, { hash, kept });
        });
        remember(person, null); going = null; again = false; landed.push(got.hash); if (quick) mine = await ready(); say('Your tip got there', `${dollars(amount)} to ${both(person, name)}.`); step('sent', got);
      } catch (e) {
        console.error(e); going = null;
        if (e.sent) { if (rec) { rec.hash = e.hash ?? rec.hash; remember(person, rec); } say('We cannot tell yet if your tip went', quick ? 'Look at the receipt before you tip again.' : 'Look in your wallet before you tip again.'); step('unsure', { rec, job }); return settle(rec, job); }
        remember(person, null);
        if (e.code === 4001 || e.cause?.code === 4001) { say('Not sent', 'You said no in your wallet.'); return step('no'); }
        if (e.name === 'Short') { say('Not sent', 'Not enough USDC on Base.'); return step('short', { has: e.has }); }
        if (e.name === 'SplitHasChanged') { say('Not sent', `${both(person, name)} changed who gets it.`); const n = await tips().quote(person, D).catch(() => null); return n ? step('changed', { q: n }) : step('unread'); }
        if (quick) { // the next hold goes by wallet, whatever was wrong with the pass
          again = true; mine = await ready(); if (e.why === 'short') { say('Not sent', 'Not enough USDC on Base.'); return step('short', { has: mine?.has ?? 0n }); }
          const m = `${e.name === 'Pass' || e.name === 'NoGas' ? `Your pass could not send it: ${WHY[e.why ?? 'gas'] ?? WHY.none}` : app.why(e)} Hold again and your wallet asks.`; say('Not sent', m); return step('failed', { said: m });
        }
        say('Not sent', app.why(e)); step('failed', { said: app.why(e) });
      }
    }
    /** Keeps asking Base about a tip we could not tell about, for as long as someone looks at it. */
    async function settle(rec, job) {
      for (let i = 0; rec && i < 40 && job.look() && job.st === 'unsure'; i++) {
        const r = await outcome(rec); if (job.st !== 'unsure') return;
        if (r) { remember(person, null); job.st = r; return job.look() && job.paint(r, r === 'sent' ? { hash: rec.hash } : { said: 'Base refused it. Nothing was sent.' }); }
        await new Promise((ok) => setTimeout(ok, 3000));
      }
    }
    if (going && same(going.person, person)) { // back on the page while it is on its way: the split it was sent with, never a newer one
      Object.assign(going, { paint, look: () => !stale() }); q = going.q; return paint(going.st, going.x);
    }
    const old = unsure(person);
    if (old && (!me() || same(old.from, me()))) { q = { person, own: old.own, parts: old.parts }; sum = BigInt(old.sum); const job = { st: 'unsure', paint, look: () => !stale() }; paint('unsure', { rec: old, job }); return settle(old, job); }
    await read();
  }

  // ---------- tipping without being asked each time ----------
  const day = (s) => new Date(Number(s) * 1000).toLocaleDateString('en', { day: 'numeric', month: 'long' });
  /** The card about the pass, on the page of your tips. Not there where a pass cannot work. */
  function passCard(stale) {
    if (!pass().offered()) return null; const box = el('section', { class: 'tp-card', 'aria-label': 'Tip without being asked' }); let limit = LIMITS[0], days = DAYS[1], busyNow = false;
    const pick = (label, l, name, get, set) => { const b = l.map((v) => el('button', { type: 'button', role: 'radio', textContent: name(v), onclick: () => { set(v); mark(); } })), mark = () => b.forEach((x, i) => { const on = l[i] === get(); x.setAttribute('aria-checked', String(on)); x.tabIndex = on ? 0 : -1; }); mark(); const row = el('div', { class: 'tp-sums', role: 'radiogroup', 'aria-label': label }, b); row.onkeydown = (e) => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: l.length - 1, ArrowUp: l.length - 1 }[e.key]; if (!d || busyNow) return; e.preventDefault(); const i = (l.indexOf(get()) + d) % l.length; set(l[i]); mark(); b[i].focus(); tellRisk(); }; row.addEventListener('click', () => tellRisk()); return row; };
    const risk = el('p', { class: 'tp-risk' }), tellRisk = () => { risk.textContent = `Whoever has this browser can send up to $${limit} of your USDC to anyone, and the few cents it keeps for fees. Nothing more. At most $5 at once.`; };
    const work = async (go, f) => { if (busyNow) return; busyNow = true; go.disabled = true; try { await f(); } catch (e) { console.error(e); toast(e.sent ? 'Look in your wallet first' : e.allowed ? 'It is not on' : 'Nothing changed', e.sent ? 'We cannot tell yet if it went.' : e.allowed ? 'The USDC you allowed in the first step is still allowed. Only a pass you turned on yourself can use it.' : app.why(e).replace('Nothing was written.', '').trim()); } finally { busyNow = false; } if (!stale()) await draw(); };
    const steps = { allow: ['Your wallet asks twice', 'First: how much of your USDC it may use.'], open: ['Now the second one', 'It turns the pass on, and gives it a few cents for network fees.'], sending: ['Turning it on', 'A few seconds.'], close: ['Waiting for your wallet', 'This closes it. That is the one that matters.'], unallow: ['It is closed', 'One more: your wallet takes back the USDC it allowed.'], gas: ['It is closed', 'Bringing back what is left for fees.'] };
    const tell = (s) => toast(...steps[s], { busy: true });
    const off = (all) => async () => { const { rest } = await pass().off(tell, all); toast(all ? 'Every pass is closed' : 'Your pass is off', rest.includes('allow') ? all ? 'The USDC it allowed is still allowed. No pass can use it.' : 'The USDC it allowed is still allowed. Only a pass on another device could use it.' : rest.includes('gas') ? 'A few cents for fees stayed in this browser. Your next pass uses them.' : 'Your wallet asks again for each tip.'); };
    async function draw() {
      let p, bad = false; try { p = await pass().now(); } catch (e) { console.error(e); bad = true; } if (stale()) return;
      const lost = el('button', { type: 'button', class: 'tp-link', textContent: 'Lost a phone or browser? Close every pass', onclick: () => work(lost, async () => { if (await sheet('Close every pass?', (close) => [el('h2', { textContent: 'Close every pass?' }), el('p', { textContent: 'It closes them on every phone and browser you ever used. You only need your wallet. Small network fee.' }), btn('Close them all', () => close(true), 'gold')])) await off(true)(); }) });
      if (bad) return box.replaceChildren(el('h3', { textContent: 'Tip without being asked' }), el('p', { class: 'tp-risk', textContent: 'We could not read it from Base. Nothing changed.' }), lost);
      if (p) { const over = p.until * 1000n < BigInt(Date.now()), go = el('button', { type: 'button', class: 'tp-go', textContent: 'Turn it off', onclick: () => work(go, off(false)) }); return box.replaceChildren(el('h3', { textContent: over ? 'Your pass is over' : 'Your pass is on' }), el('p', { class: 'tp-left' }, el('b', { textContent: dollars(p.left) }), over ? ' was not used' : ` left, until ${day(p.until)}`), el('p', { class: 'tp-risk', textContent: over ? 'Turn it off to bring back what is left for fees. Then you can start a new one.' : `Tips from this browser go at once, up to ${dollars(p.most)} each. Your wallet is not asked. Turning it off can make your other devices ask again.` }), go, lost); }
      const go = el('button', { type: 'button', class: 'tp-go', textContent: 'Turn it on', onclick: () => work(go, async () => { await pass().on(limit, days, tell); toast('Your pass is on', 'Tips from this browser now go at once.'); }) }); tellRisk();
      box.replaceChildren(el('h3', { textContent: 'Tip without being asked' }), el('p', { class: 'tp-risk', textContent: 'Your wallet says yes at the start, for a small amount and a short time. It is off until you turn it on. If you have a pass on another device, that one can ask your wallet again.' }), pick('The most it can spend', LIMITS, (v) => `$${v}`, () => limit, (v) => { limit = v; }), pick('How long', DAYS, (v) => (v === 1 ? '1 day' : `${v} days`), () => days, (v) => { days = v; }), risk, go, lost);
    }
    draw(); return box;
  }

  // ---------- where your own tips go ----------
  async function split(r, stale) {
    if (!works()) return app.go('#/');
    const frame = (...k) => main.replaceChildren(el('div', { class: 'tp tp-mine' }, el('div', { class: 'tp-glow' }), el('div', { class: 'bar' }, el('button', { type: 'button', class: 'icon', 'aria-label': 'Back', onclick: app.back }, icon('back')), el('h1', { textContent: 'Your tips' })), k));
    if (!me()) return frame(el('h2', { textContent: 'Where your tips go' }), el('p', { class: 'tp-lead', textContent: 'Connect your wallet to choose.' }), el('button', { type: 'button', class: 'tp-go', textContent: 'Connect wallet', onclick: app.connect }));
    frame(el('h2', { textContent: 'Where your tips go' }), el('p', { class: 'tp-lead', role: 'status', textContent: 'Reading it from Base.' }));
    const who = me(); let had; try { had = await tips().splitOf(who); } catch (e) { console.error(e); if (!stale()) frame(el('h2', { textContent: 'Where your tips go' }), note('We could not read it', 'Nothing changed. Check your connection.', true), el('button', { type: 'button', class: 'tp-go', textContent: 'Try again', onclick: () => split(r, stale) })); return; }
    if (stale()) return;
    const now = new Map(had.map((p) => [p.to.toLowerCase(), Number(p.share)])), none = !had.length; if (none) now.set(who.toLowerCase(), WHOLE);
    // Someone already in the split who is not one of our Hearths stays in the list, so saving never drops them by surprise.
    const known = [{ name: 'Your own wallet', to: who, own: true }, ...HEARTHS], rows = [...known, ...had.filter((p) => !known.some((h) => same(h.to, p.to))).map((p) => ({ name: short(p.to), to: p.to }))].map((h) => ({ ...h, n: now.get(h.to.toLowerCase()) ?? 0 }));
    const start = rows.map((x) => x.n).join(), say = el('span', { role: 'status' }), sync = [], total = el('div', { class: 'tp-sum' }), list = el('ul', { class: 'tp-parts' }), top = el('div');
    const save = hold('Hold to save it on Base', ['Save where your tips go?', 'Anyone can see it, and you can change it whenever you like. Small network fee.', 'Save it'], store);
    function check() { const s = rows.reduce((a, x) => a + x.n, 0), pc = (n) => `${+(n / 100).toFixed(2)}%`; say.textContent = s === WHOLE ? 'All 100% shared out' : s < WHOLE ? `${pc(WHOLE - s)} still to give` : `${pc(s - WHOLE)} too much`; total.classList.toggle('tp-bad', s !== WHOLE); save.disabled = s !== WHOLE || rows.map((x) => x.n).join() === start; sync.forEach((f) => f()); }
    for (const x of rows) {
      const set = (n) => { x.n = Math.max(0, Math.min(WHOLE, n)); check(); }, inp = el('input', { inputMode: 'numeric', maxLength: 5, 'aria-label': `Percent to ${x.name}` }), less = el('button', { type: 'button', 'aria-label': `Less to ${x.name}`, textContent: '−', onclick: () => set(x.n - 500) }), more = el('button', { type: 'button', 'aria-label': `More to ${x.name}`, textContent: '+', onclick: () => set(x.n + 500) }), small = el('small'), bar = el('i', { 'aria-hidden': 'true' });
      inp.oninput = () => set(Math.round((Number(inp.value.replace(/[^\d.]/g, '')) || 0) * 100)); inp.onfocus = () => inp.select();
      sync.push(() => { if (Math.round(Number(inp.value) * 100) !== x.n || !inp.value) inp.value = String(+(x.n / 100).toFixed(2)); less.disabled = !x.n; more.disabled = x.n === WHOLE; small.textContent = x.n ? `${dollars(BigInt(x.n) * 100n)} per $1` : 'Nothing'; li.classList.toggle('tp-in', x.n > 0); bar.style.setProperty('--n', x.n / 100); });
      const li = el('li', {}, el('span', { class: 'tp-dp' }, face(x)), el('b', {}, x.name, small), el('div', { class: 'tp-step' }, less, el('label', {}, inp, '%'), more), bar); list.append(li);
    }
    total.append(say, el('button', { type: 'button', textContent: 'Share evenly', onclick: () => { let on = rows.filter((x) => x.n); if (on.length < 2) on = rows.filter((x) => !x.own); rows.forEach((x) => { x.n = 0; }); const e = evenly(on.length); on.forEach((x, i) => { x.n = e[i]; }); check(); } }));
    let saving = false;
    async function store() {
      if (saving) return; saving = true; const parts = rows.filter((x) => x.n).map((x) => ({ to: x.to, share: x.n })), own = parts.length === 1 && same(parts[0].to, who); save.disabled = true;
      try { await tips().saveSplit(own ? [] : parts, (s) => toast(s === 'tip' ? 'Waiting for your wallet' : 'Saving it on Base', s === 'tip' ? 'Open it and confirm. Small network fee.' : '', { busy: true })); toast('Saved on Base', 'Every tip from now on goes this way.'); if (!stale()) await split(r, stale); }
      catch (e) { console.error(e); toast(e.sent ? 'Look in your wallet first' : 'Not saved', e.sent ? 'We cannot tell yet if it was saved.' : app.why(e)); if (!stale()) check(); } finally { saving = false; }
    }
    frame(el('h2', { textContent: 'Where your tips go' }), el('p', { class: 'tp-lead', textContent: none ? 'Right now it all goes to your own wallet. Share it with the Hearths you are part of, if you like.' : 'When someone tips you, it goes straight to these. You pick how much each one gets.' }), list, el('p', { class: 'tp-fine', textContent: 'Anyone can see your split. You can change it whenever you like. Tips already sent stay where they went.' }), passCard(stale), el('div', { class: 'tp-under' }, total, save)); check();
  }

  return { works, page, split,
    button: (p) => works() && !same(p.author, me()) && el('a', { class: 'tipbtn', href: `#/tip/${p.id}`, 'aria-label': `Tip ${both(p.author)}`, textContent: 'Tip' }),
    /** What a post was tipped so far, in words, or ''. */
    got: async (p) => { if (!works()) return ''; const n = await tips().tipped(p.id, p.author).catch(() => 0n); return n ? `${dollars(n)} tipped` : ''; } };
}
