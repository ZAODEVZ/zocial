// Hypersnap inside Zocial: read a channel, write as your own Farcaster account, answer, like, repost, follow and delete.
// Lilac means Hypersnap: open to every Farcaster app, but not on Base. The rules of the network are in hypersnap/post.js.
import { adder, withAdded } from './attach.js';
import * as base from './base.js';
import * as casual from './casual.js';
import { all, has, note, toggle } from './device.js';
import * as hs from './hypersnap/post.js';
import * as snap from './snap.js';
import { bytes, clean, pieces } from './text.js';
import { $, btn, el, icon, option, round, sheet, toast } from './ui.js';
const DAYS = 90, CHANNELS = ['zao', 'wavewarz', 'music'];

/** app: { main, go, me, connect, logo, none, why, modes, says, show, face, cast, look } */
export function make(app) {
  const { main, go, me, none } = app;
  // ---------- which account this wallet writes as, in this browser ----------
  const book = () => { try { return JSON.parse(note('snapme')) || {}; } catch { return {}; } };
  const keep = (who, v) => { const b = book(); if (v) b[who.toLowerCase()] = v; else delete b[who.toLowerCase()]; note('snapme', JSON.stringify(b)); };
  /** { fid, until } when this browser may write for the connected wallet, or null. */
  const self = () => { const m = me() && book()[me().toLowerCase()]; return m && m.until > Date.now() + 60_000 ? m : null; };
  let mineOn = null; // { fid, like: Set, repost: Set } of post keys
  const loadMine = () => { const f = self()?.fid; if (!f) return Promise.resolve(null); if (mineOn?.fid !== f) { const m = { fid: f, like: new Set(), repost: new Set() }; m.got = snap.reactionsBy(f).then((r) => { for (const k of ['like', 'repost']) for (const x of r[k]) m[k].add(x); }, () => {}); mineOn = m; } return mineOn.got.then(() => mineOn); };
  const fresh = new Map(), gone = new Set(); // posts written here that a node may not list yet, and ones deleted here
  const why = (e) => (/65 bytes/.test(e?.message) ? 'This wallet signs in a way Hypersnap does not take. Use the one that holds your Farcaster account.' : e?.code === 4001 ? 'You said no in your wallet. Nothing was sent.' : app.why(e));
  async function failed(e, title) {
    console.error(e); const m = self(); if (e?.unsure) return toast('Hypersnap did not answer', 'It may still have gone through. Look in the channel before you try again.');
    if (m && /signer|key|turn on/i.test(String(e?.message)) && (await hs.state(m.fid).catch(() => 'on')) !== 'on') { keep(me(), null); toast('Hypersnap is off in this browser', 'The approval ended. Turn it on again.'); return app.show(); }
    toast(title, why(e));
  }
  /** Runs do(fid) when this browser may write. If not, it says how, and offers the post on Farcaster itself. */
  async function need(run, page, label) {
    const m = self(); if (m) return run(m.fid);
    const pick = await sheet(label, (close) => [el('h2', { textContent: label }), el('p', { textContent: 'You need a Farcaster account for this. It is free either way.' }),
      option('check', 'Do it here', 'Your wallet signs once for this browser, for 90 days', () => close('here')),
      page && option('out', 'Open it on Farcaster', 'Use the app you are signed in to', () => { open(page, '_blank', 'noopener'); close(); })]);
    if (pick) go('#/snapon');
  }
  const react = (kind) => (c, node) => need(async (fid) => {
    const on = node.getAttribute('aria-pressed') !== 'true', m = await loadMine(), paint = (v) => { v ? m[kind].add(c.key) : m[kind].delete(c.key); node.classList.toggle(kind === 'like' ? 'loved' : 'did', v); node.setAttribute('aria-pressed', String(v)); };
    paint(on); try { await hs.react(fid, kind, snap.keyParts(c.key), on); if (kind === 'repost') toast(on ? 'Reposted, under your name' : 'Repost taken back'); } catch (e) { paint(!on); failed(e, 'Not done'); }
  }, snap.pageOf(c), kind === 'like' ? 'Like this post' : 'Repost this');
  const like = react('like'), repost = react('repost');
  const isMine = (c) => self()?.fid === c.fid;
  const remove = (c, done) => sheet('Delete this post', (close) => [el('h2', { textContent: 'Delete this post?' }), el('p', { textContent: 'It is taken off Hypersnap. Other apps on the open network may already have a copy, and we cannot reach those.' }),
    btn('Delete it', async () => { close(); try { await hs.remove(self().fid, c.hash); gone.add(c.key); fresh.delete(c.key); done(); toast('Deleted from Hypersnap'); } catch (e) { failed(e, 'Not deleted'); } }, 'white')]);
  /** Someone's name and face, with follow. */
  const person = (c, who) => sheet(who.name, (close) => {
    const own = isMine(c), f = own ? '' : btn('Follow', () => {}, 'white');
    if (f) { let on = false; const say = () => { f.textContent = on ? 'Following' : 'Follow'; f.classList.toggle('white', !on); }; const m = self(); if (m) { f.disabled = true; snap.follows(m.fid, c.fid).then((v) => { on = v; say(); }, () => {}).finally(() => { f.disabled = false; }); }
      f.onclick = () => (self() ? (async () => { f.disabled = true; try { await hs.follow(self().fid, c.fid, !on); on = !on; say(); toast(on ? `You follow ${who.name}` : 'Not following any more', on ? 'Everyone can see who you follow.' : ''); } catch (e) { failed(e, 'Not done'); } f.disabled = false; })() : (close(), need(() => {}, `https://farcaster.xyz/${who.handle || `~/profiles/${c.fid}`}`, `Follow ${who.name}`))); }
    return [el('div', { class: 'meis' }, app.face(who), el('span', {}, who.name, el('small', { textContent: who.handle ? `@${who.handle}` : `Account ${c.fid}` }))), f,
      !own && option('hide', has('muted', `fid:${c.fid}`) ? 'Show this person again' : 'Hide this person', 'Only for you, on this device', () => { close(); toggle('muted', `fid:${c.fid}`); app.show(); }),
      option('out', 'Open on Farcaster', '', () => { open(`https://farcaster.xyz/${who.handle || `~/profiles/${c.fid}`}`, '_blank', 'noopener'); close(); })];
  });

  // ---------- reading ----------
  const bones = () => Array.from({ length: 3 }, () => el('article', { class: 'post2 cast bone' }, el('div', { class: 'by' }, el('span', { class: 'face' }), el('div', {}, el('i'))), el('i'), el('i')));
  const pickChannel = (use) => sheet('Pick a channel', (close) => {
    const inp = el('input', { autocapitalize: 'none', autocomplete: 'off', spellcheck: false, maxLength: 32, 'aria-label': 'Channel name', placeholder: 'channel name' }), err = el('p', { class: 'err', role: 'status' });
    const open1 = () => { const v = inp.value.trim().toLowerCase().replace(/^\//, ''); if (!snap.isChannel(v)) { err.textContent = 'Small letters, numbers and dashes only.'; return inp.focus(); } close(); use(v); };
    inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); open1(); } };
    return [el('h2', { textContent: 'Pick a channel' }), el('div', { class: 'picks' }, known('').map((c) => el('button', { type: 'button', textContent: `/${c}`, onclick: () => { close(); use(c); } }))), el('label', { class: 'field' }, '/', inp), err, btn('Open it', open1, 'white')];
  });
  const known = (ch) => [...new Set([ch, ...CHANNELS, ...all('schannels')].filter(Boolean))].slice(0, 14);
  async function settings() {
    const m = self(); if (!m) return go('#/snapon'); const who = await snap.person(m.fid).catch(() => ({ name: `No. ${m.fid}`, face: '', handle: '' })), left = Math.max(1, Math.round((m.until - Date.now()) / 864e5));
    sheet('Hypersnap settings', (close) => [el('h2', { textContent: 'On in this browser' }), el('div', { class: 'meis' }, app.face(who), el('span', {}, who.name, el('small', { textContent: `Your Farcaster account, for ${left} more ${left === 1 ? 'day' : 'days'}` }))),
      el('ul', { class: 'terms' }, [['face', 'It writes as you', 'Posts, answers, likes, reposts and follows are public.'], ['hide', 'It cannot touch your money', 'Or your account. It can only do the things above.']].map(([i, b, s]) => el('li', {}, icon(i), el('span', {}, el('b', { textContent: b }), s)))),
      btn('Turn it off in this browser', async (e) => { const b = e.currentTarget; b.disabled = true; b.textContent = 'Turning it off'; try { await hs.turnOff(m.fid); keep(me(), null); close(); toast('Hypersnap is off here', 'Your posts stay up.'); app.show(); } catch (x) { console.error(x); b.disabled = false; b.textContent = 'Turn it off in this browser'; toast('Not turned off yet', 'Hypersnap did not answer. Try again in a moment.'); } }, 'white')]);
  }
  const tools = () => el('div', { class: 'right2' }, round('more', 'Hypersnap settings', settings));
  const hiddenOne = (c) => gone.has(c.key) || app.hidden(c);
  async function read(r, stale) {
    casual.setMode('snap'); const ch = r.channel ?? (snap.isChannel(note('snapch')) ? note('snapch') : 'zao'); note('snapch', ch); if (!CHANNELS.includes(ch) && !has('schannels', ch)) toggle('schannels', ch);
    const box = el('section', { class: 'list2', 'aria-label': `Posts in ${ch}`, 'aria-busy': 'true' }, bones()), miss = el('p', { class: 'miss2', role: 'status', hidden: true });
    main.replaceChildren(el('header', { class: 'top' }, el('div', { class: 'bar' }, app.logo(), tools())), app.modes('snap'), el('div', { class: 'saysrow' }, app.says('Free, and open to every Farcaster app.', 'Posts go out under your own Farcaster name.'), tools()),
      el('nav', { class: 'chan', 'aria-label': 'Channels' }, known(ch).map((c) => el('a', { href: `#/snap/${c}`, 'aria-current': c === ch ? 'page' : null, textContent: `/${c}` })), el('button', { type: 'button', class: 'other', textContent: 'Another', onclick: () => pickChannel((c) => go(`#/snap/${c}`)) })), miss, box);
    const row = $('.chan'), on = $('.chan [aria-current]'); row.scrollLeft = on.offsetLeft - row.offsetLeft - (row.clientWidth - on.offsetWidth) / 2;
    try {
      const { posts, missing } = await snap.channel(ch, { size: 40 }); await loadMine(); if (stale()) return; box.removeAttribute('aria-busy');
      for (const p of posts) fresh.delete(p.key); const list = [...[...fresh.values()].filter((c) => c.channel === ch).reverse(), ...posts].filter((c) => !hiddenOne(c));
      if (missing.length) { miss.hidden = false; miss.textContent = `${missing[0]} did not answer. These are from ${missing[0] === 'Farcaster' ? 'Hypersnap' : 'Farcaster'}.`; }
      box.replaceChildren(...(list.length ? list.map((c) => app.cast(c)) : [none(`Nothing in /${ch} yet.`, 'Check the name, or be the first.', btn('Write something', () => go('#/snapwrite'), 'white'))])); app.look();
    } catch (e) { if (stale()) return; console.error(e); box.removeAttribute('aria-busy'); box.replaceChildren(none('Hypersnap and Farcaster did not answer.', 'They are run by other people, so this can happen. Try again in a moment.', btn('Try again', app.show, 'white'))); }
  }
  /** One post with its answers. */
  async function one(r, stale) {
    const box = el('section', { class: 'list2', 'aria-label': 'Post and answers', 'aria-busy': 'true' }, bones()); main.replaceChildren(el('header', { class: 'top' }, el('div', { class: 'bar' }, round('back', 'Back', app.back), el('h1', { textContent: 'Post' }))), box);
    try {
      const [c, l] = await Promise.all([fresh.get(r.cast) ?? snap.one(r.cast), snap.answersTo(snap.keyParts(r.cast)).catch(() => null), loadMine()]); if (stale()) return; box.removeAttribute('aria-busy');
      if (!c || gone.has(r.cast)) return box.replaceChildren(none('This post is gone.', 'Its writer deleted it, or it never reached this node.', btn('Back to Hypersnap', () => go('#/snap'), 'white')));
      for (const a of l ?? []) fresh.delete(a.key); const back = [...(l ?? []), ...[...fresh.values()].filter((x) => x.answers === r.cast)].filter((x) => !hiddenOne(x)), blocked = app.hidden(c);
      box.replaceChildren(blocked ? el('div', { class: 'hid' }, el('span', { textContent: 'This post is hidden here.' })) : app.cast(c), el('a', { class: 'askrow', href: `#/snapwrite/${r.cast}` }, el('span', { class: 'askbox', textContent: 'Write your answer' })),
        el('h2', { class: 'h', textContent: !l ? 'The answers did not load' : back.length ? `${back.length} ${back.length === 1 ? 'answer' : 'answers'}` : 'No answers yet' }), ...back.map((x) => app.cast(x))); app.look();
    } catch (e) { if (stale()) return; console.error(e); box.replaceChildren(none('This post did not load.', 'Hypersnap did not answer. Try again in a moment.', btn('Try again', app.show, 'white'))); }
  }

  // ---------- turning it on ----------
  async function turnOn(r, stale) {
    casual.setMode('snap'); const wrap = (...k) => { if (!stale()) main.replaceChildren(el('div', { class: 'turn' }, el('div', { class: 'bar' }, round('back', 'Back', () => go('#/snap')), el('h1', { textContent: 'Hypersnap' })), ...k.filter(Boolean))); }, lead = (t) => el('p', { class: 'lead', textContent: t }), link = (t, f) => el('button', { type: 'button', class: 'plain2', textContent: t, onclick: f }), busy = (t) => el('button', { type: 'button', class: 'act', disabled: true }, el('span', { class: 'spin' }), t), just = () => link('Just read', () => go('#/snap'));
    if (!me()) return wrap(el('h2', { textContent: 'Write as yourself, on the open network' }), lead('Connect the wallet that holds your Farcaster account. If you made the account in the Farcaster app, that wallet is inside the app. You can read everything here without one.'), btn('Connect wallet', async () => { if (await app.connect() && !stale()) app.show(); }, 'white'), just());
    wrap(el('h2', { textContent: 'Looking for your account' }), el('div', { class: 'meis bone', 'aria-hidden': 'true' }, el('span', { class: 'face' }), el('span', {}, el('i'))));
    const address = me(); let fid, st; try { fid = await hs.accountOf(address); st = fid && await hs.state(fid); } catch (e) { console.error(e); return wrap(el('h2', { textContent: 'Hypersnap did not answer' }), lead('Nothing was turned on. Try again in a moment.'), btn('Try again', app.show, 'white'), just()); }
    if (stale()) return; if (!fid) return wrap(el('h2', { textContent: 'This wallet has no Farcaster account' }), lead('To write here you sign with the wallet that holds your account. If you made it in the Farcaster app, that wallet is inside the app. You can read everything here without one.'), btn('Use another wallet', async () => { base.leave(); await app.connect(); }, 'white'), just());
    const who = await snap.person(fid).catch(() => ({ name: `No. ${fid}`, face: '', handle: '' })), card = () => el('div', { class: 'meis' }, app.face(who), el('span', {}, who.handle ? `@${who.handle}` : who.name, el('small', { textContent: 'Your Farcaster account, held by this wallet' })));
    const done = () => { keep(address, { fid, until: self()?.until ?? Date.now() + DAYS * 864e5 }); mineOn = null; wrap(el('h2', { textContent: 'You can write on Hypersnap' }), card(), lead('On in this browser for 90 days. Your wallet will not ask again until then.'), btn('Write something', () => go('#/snapwrite'), 'white'), link('Back to the channel', () => go('#/snap'))); };
    const draw = (at, say, button) => { const step = (i, h, p) => el('li', { class: at > i ? 'ok' : at === i ? 'now' : '', 'aria-current': at === i ? 'step' : null }, el('span', {}, at > i ? icon('check') : String(i + 1)), el('span', {}, el('b', { textContent: h }), el('small', { textContent: p })));
      wrap(el('h2', { textContent: 'Write as yourself, on the open network' }), card(), el('ol', { class: 'signs' }, step(0, 'Sign once', 'To say this browser may write for you.'), step(1, 'Sign again', 'To say the request came from your account.'), step(2, 'Hypersnap lets you in', 'A few seconds, then you can post.')),
        say && el('div', { class: 'why', role: 'status' }, el('b', { textContent: say[0] }), el('p', { textContent: say[1] })), el('p', { class: 'fine2', textContent: 'Free, and no money can move. For 90 days this browser can post, answer, like, repost, follow and delete for you. You can turn it off any time. Your wallet may first ask to switch to Ethereum, only for the signature.' }), button, at === 2 && say && link('Start again', sign)); };
    const again = async () => { draw(2, null, busy('Asking Hypersnap')); (await hs.state(fid).catch(() => 'waiting')) === 'on' ? done() : waiting(); };
    const waiting = () => draw(2, ['Hypersnap is slow to answer', 'Your signatures arrived. Come back in a minute, you do not need to sign again.'], btn('Check again', again, 'white'));
    async function sign() {
      let n = 0; draw(0, null, busy('Your wallet is asking, 1 of 2'));
      try {
        const got = await hs.turnOn(fid, address, async (t) => { draw(n, null, busy(`Your wallet is asking, ${++n} of 2`)); if (me() !== address) throw new Error('The wallet changed. Start again.'); return base.signForm(hs.typedJson(t), 1); }, (s) => { if (s === 'node') draw(2, null, busy('Asking Hypersnap')); });
        if (me() !== address) return app.show(); got === 'on' ? done() : waiting();
      } catch (e) { console.error(e); draw(0, ['It did not go through', `${why(e)} Nothing was turned on.`.replace('Nothing was sent. ', '')], el('button', { type: 'button', class: 'act', textContent: 'Try again', onclick: sign })); }
    }
    st === 'on' && self() ? done() : st === 'waiting' ? waiting() : st === 'on' ? done() : draw(0, null, el('button', { type: 'button', class: 'act', textContent: 'Sign with your wallet', onclick: sign }));
  }

  // ---------- writing ----------
  async function write(r, stale) {
    const m = self(), to = r.cast, back = () => go(to ? `#/cast/${to}` : '#/snap');
    if (!m) return main.replaceChildren(el('div', { class: 'pen' }, el('div', { class: 'bar' }, round('shut', 'Close', back)), !to && app.modes('snap', true) || '', none('Hypersnap is off in this browser.', 'Turn it on to post as your own Farcaster account. Your wallet signs once, then not again for 90 days.', btn('Turn on Hypersnap', () => go('#/snapon'), 'white'))));
    casual.setMode('snap'); const key = to ? `snapdraft.${to}` : 'snapdraft'; let ch = snap.isChannel(note('snapch')) ? note('snapch') : 'zao', busy = false;
    const t = el('textarea', { 'aria-label': to ? 'Your answer' : 'Your post on Hypersnap', placeholder: to ? 'Write your answer' : 'What do you want to say?', value: to ? '' : note(key) }), count = el('span', { class: 'count', role: 'status' }), err = el('p', { class: 'err' }), send = el('button', { type: 'button', class: 'act', textContent: to ? 'Answer' : 'Post', onclick: () => out() });
    const pick = el('button', { type: 'button', class: 'cto', onclick: () => pickChannel((c) => { ch = c; note('snapch', c); face(); }) }), face = () => { pick.replaceChildren(icon('talk'), `/${ch}`); pick.setAttribute('aria-label', `Channel: ${ch}`); };
    const full = () => clean(withAdded(t.value, extra.now())), who = el('b', { textContent: 'Public, under your Farcaster name.' });
    const check = () => { if (!to) note(key, t.value); const n = bytes(full()); count.textContent = n > hs.LONG ? 'Too long' : n > hs.SHORT ? 'Goes out as a long post' : n > 260 ? `${hs.SHORT - n} left` : ''; count.classList.toggle('bad', n > hs.LONG); err.textContent = n > hs.LONG ? 'Cut some words and you can post it.' : ''; send.disabled = busy || !n || n > hs.LONG; };
    const extra = adder(() => check()), ask = el('div', { class: 'reply2' });
    async function out() {
      if (busy) return; busy = true; check(); send.textContent = to ? 'Answering' : 'Posting'; const words = full();
      try {
        const { text, names } = await snap.takeNames(words), links = [...new Set(pieces(words).filter((x) => x.url).map((x) => x.text))].slice(0, 2);
        const { fid, hash } = await hs.post(m.fid, { text, names, links, ...(to ? { answers: snap.keyParts(to) } : { channel: ch }) }), c = { key: `${fid}:${hash}`, fid, hash, at: Math.floor(Date.now() / 1000), text: words, links, names: [], ...(to ? { answers: to } : { channel: ch }) };
        fresh.set(c.key, c); t.value = ''; if (!to) note(key, ''); if (!stale()) go(to ? `#/cast/${to}` : `#/snap/${ch}`); toast(to ? 'Answered' : 'Posted', 'It can take a moment to show in other apps.');
      } catch (e) { failed(e, 'Not posted'); } finally { busy = false; send.textContent = to ? 'Answer' : 'Post'; if (send.isConnected) check(); }
    }
    main.replaceChildren(el('div', { class: 'pen' }, el('div', { class: 'bar' }, round('shut', 'Close', back), count), to ? ask : app.modes('snap', true), t, extra.box, err, el('div', { class: 'row' }, extra.buttons, !to && pick || ''),
      el('p', { class: 'fine' }, who, ' Anyone on Farcaster or Hypersnap can read it. You can delete it, but copies may stay in other apps.'), send));
    t.oninput = check; face(); check(); t.focus({ preventScroll: true });
    snap.person(m.fid).then((p) => { if (p.handle) who.textContent = `Public, as @${p.handle}.`; }, () => {});
    if (to) { try { const c = fresh.get(to) ?? (await snap.one(to)); if (stale()) return; if (!c) return go('#/snap'); if (app.hidden(c)) return ask.replaceChildren(el('small', { textContent: 'You are answering a post you hid' })); const [p, w] = await Promise.all([snap.person(c.fid), snap.withNames(c)]); ask.replaceChildren(el('small', { textContent: `You are answering ${p.name}` }), clean(w).slice(0, 280) || 'A picture'); } catch { ask.replaceChildren(el('small', { textContent: 'You are answering a post' })); } }
  }
  return { read, one, turnOn, write, self, like, repost, isMine, remove, person, loadMine, mineOn: () => (self() ? (loadMine(), mineOn) : null) };
}
