// The screens of casual mode, and the switch between the two sides. Gold is Base, and Base is for ever. White is casual.
import { ago, clean } from './text.js';
import { adder, attached, withAdded } from './attach.js';
import * as casual from './casual.js';
import { all, has, note, toggle } from './device.js';
import { addressOf } from './names.js';
import { tag } from './profile.js';
import { make as makeStories } from './stories-ui.js';
import { $, btn, el, icon, option, round, seal, sheet, toast } from './ui.js';
const TO = { everyone: ['Everyone', 'Anyone who opens Zocial'], friends: ['Friends', 'People on your friends list'], me: ['Only me', 'Nobody else sees it on Zocial'], channel: ['A channel', 'Everyone reading that channel'] };
const FACE = { everyone: 'face', friends: 'face', me: 'hide', channel: 'talk' };

/** app: { main, go, me, connect, logo, back, none, share, why, words, hidden } from app.js */
export function make(app) {
  const { main, go, me, none } = app, on = () => casual.ready(me()), last = () => { try { const w = JSON.parse(note('casualto')); return TO[w?.to] ? w : { to: 'everyone' }; } catch { return { to: 'everyone' }; } };
  /** The switch: base, casual, snap, far or bsky. write: it is on a writing page, so it goes to the other writing pages. Bluesky has none. */
  const SIDES = [['home', 'Home', '#/'], ['base', 'On Base', '#/base', '#/write'], ['casual', 'Casual', '#/casual', '#/small'], ['snap', 'Hypersnap', '#/snap', '#/snapwrite'], ['far', 'Farcaster', '#/far', '#/farwrite'], ['bsky', 'Bluesky', '#/bsky']];
  const modes = (at, write) => {
    const l = write ? SIDES.filter((s) => s[3]) : SIDES, to = ([k, , read, pen]) => { if (k !== 'home') casual.setMode(k); go(write ? pen : read); }, i = l.findIndex(([k]) => k === at);
    return el('div', { class: 'modes', role: 'radiogroup', 'aria-label': 'Where your posts go', onkeydown: (e) => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (d) { e.preventDefault(); to(l[(i + d + l.length) % l.length]); setTimeout(() => $('.modes [aria-checked=true]')?.focus(), 80); } } },
      l.map((s, n) => el('button', { type: 'button', role: 'radio', 'aria-checked': String(n === i), tabIndex: n === i ? 0 : -1, textContent: s[1], onclick: () => n === i || to(s) })));
  };
  const says = (b, t) => el('p', { class: 'says' }, el('b', { textContent: b }), ` ${t}`);
  const fail = (e, title) => { console.error(e); toast(title, app.why(e)); };

  async function turnOn() {
    if (!me() && !(await app.connect())) return false;
    if (on()) return true;
    return sheet('Turn on casual', (close) => [el('h2', { textContent: 'Write without the fee' }), el('ul', { class: 'terms' }, [['check', 'Your wallet asks once', 'A free signature on this device, good for 90 days. No money moves.'], ['shut', 'You can delete what you write', 'And you can turn casual off whenever you like.'], ['hide', 'The ZAO keeps casual posts', 'They are not on Base. The ZAO could read them, even "only me".']].map(([i, b, s]) => el('li', {}, icon(i), el('span', {}, el('b', { textContent: b }), s)))),
      el('button', { type: 'button', class: 'act', textContent: 'Turn on casual', onclick: async (e) => {
        const b = e.currentTarget; b.disabled = true; b.textContent = 'Waiting for your wallet';
        try { await casual.start(me()); close(true); toast('Casual is on', 'Good for 90 days on this device.'); } catch (x) { fail(x, 'Casual is still off'); b.disabled = false; b.textContent = 'Turn on casual'; }
      } })]);
  }
  const start = async (then = '#/casual') => { if (await turnOn()) then === location.hash ? app.show() : go(then); };
  const settings = () => sheet('Casual mode', (close) => [el('h2', { textContent: on() ? 'Casual is on' : 'Casual is off' }), el('p', { textContent: on() ? 'On this device for up to 90 days. Then your wallet asks again.' : 'Your wallet asks once to turn it on.' }),
    on() && option('face', 'Friends list', 'Who can read your friends posts', () => { close(); go('#/friends'); }),
    on() ? option('off', 'Turn casual off on this device', 'Your posts stay until you delete them', async () => { close(); try { await casual.stop(me()); toast('Casual is off on this device'); app.show(); } catch (e) { fail(e, 'Not turned off'); } }) : option('check', 'Turn casual on', '', () => { close(); start(); })]);
  const tools = () => el('div', { class: 'right2' }, on() && round('face', 'Friends list', () => go('#/friends')), round('more', 'Casual mode settings', settings));
  const bar = () => el('header', { class: 'top' }, el('div', { class: 'bar' }, app.logo(), tools())); // on a computer the menu is at the side, and the tools sit next to the line below

  const seenBy = (p) => (p.to === 'channel' ? `# ${p.channel}` : TO[p.to]?.[0] ?? '');
  function post(p, gone) {
    const mine = p.who === me()?.toLowerCase(), got = attached(clean(p.text)), person = `#/u/${p.who}`;
    const n = el('article', { class: 'post' }, el('a', { class: 'line', href: person, tabIndex: -1, 'aria-hidden': 'true' }, seal(p.who)), el('div', { class: 'body' },
      el('div', { class: 'who' }, el('a', { href: person, title: p.who }, mine ? el('b', { textContent: 'You' }) : tag(p.who)), el('time', { textContent: ago(p.at).replace(' ago', ''), title: new Date(p.at * 1000).toLocaleString() }), el('span', { class: 'kind' }, icon('talk'), 'Casual')),
      ...(got?.over ? [got.over({ words: app.words(p.text, got) || null })] : [app.words(p.text, got), got?.node]),
      el('div', { class: 'foot' }, el('span', {}, icon(FACE[p.to] ?? 'face'), p.to === 'channel' ? el('a', { href: `#/casual/${p.channel}`, textContent: seenBy(p) }) : seenBy(p)), el('span', {}, mine && el('button', { type: 'button', class: 'del', textContent: 'Delete', onclick: () => remove(p, () => { n.remove(); gone(); }) }), !mine && el('button', { type: 'button', class: 'del', textContent: 'Report', onclick: () => app.report((reason) => casual.report(me(), p.id, reason)) }), p.to === 'everyone' && round('send', 'Share', () => app.share({ words: p.text, casual: true }))))));
    return n;
  }
  const remove = (p, done) => sheet('Delete this post', (close) => [el('h2', { textContent: 'Delete this post?' }), el('p', { textContent: 'It goes from Zocial for everyone. You cannot bring it back.' }), btn('Delete it', async () => { close(); try { await casual.remove(me(), p.id); done(); toast('Deleted'); } catch (e) { fail(e, 'Not deleted'); } }, 'white')]);
  const bones = () => Array.from({ length: 4 }, () => el('div', { class: 'post bone', 'aria-hidden': 'true' }, el('span', { class: 'seal' }), el('div', { class: 'body' }, el('i'), el('i'), el('i'))));

  const stories = makeStories({ main, go, me, none, why: app.why, words: app.words, hidden: app.hidden, report: app.report, show: app.show, start: (then) => start(then) });

  async function feed(r, stale) {
    casual.setMode('casual');
    const ch = r.channel ?? '', list = el('section', { 'aria-label': 'Casual posts' }), chan = el('nav', { class: 'chan', 'aria-label': 'Channels' }), known = () => [...new Set([ch, ...all('channels')].filter(Boolean))].slice(0, 20);
    const chips = () => { const l = known(); chan.hidden = !l.length; chan.replaceChildren(...['', ...l].map((c) => el('a', { href: c ? `#/casual/${c}` : '#/casual', 'aria-current': c === ch ? 'page' : null, textContent: c ? `# ${c}` : 'All' }))); };
    if (ch && !has('channels', ch)) toggle('channels', ch);
    main.replaceChildren(bar(), modes('casual'), el('div', { class: 'saysrow' }, says('Free, and you can delete it.', 'Kept by The ZAO, not on Base.'), tools()), !on() && none('Casual is off on this device.', 'Turn it on to write small things for free. Your wallet asks you once, then not again for 90 days.', btn('Turn on casual', () => start(), 'white')) || '', !ch && stories.rail(stale) || '', chan, list); chips();
    const more = el('div', { class: 'older' }, btn('Older posts', () => step())); let before, shown = 0;
    const empty = () => { if (!list.querySelector('.post') && !more.isConnected) list.replaceChildren(...(on() ? [none(ch ? `Nothing in # ${ch} yet.` : 'Nothing casual yet.', 'Say the first small thing. You can delete it later.', btn('Write something', () => go('#/small'), 'white'))] : [])); };
    const step = async () => {
      if (!shown) { list.setAttribute('aria-busy', 'true'); list.replaceChildren(el('span', { class: 'sr', role: 'status', textContent: 'Getting casual posts' }), ...bones()); } else $('button', more).disabled = true;
      try {
        // A page can be all from people you hid: keep reading, up to five pages for one press.
        let posts, seen = [];
        for (let i = 0; i < 5 && !seen.length; i++) { posts = await casual.feed(me(), { before, channel: ch || undefined }); if (stale()) return; before = posts.at(-1)?.id ?? before; seen = posts.filter((p) => !app.hidden(p.who)); if (posts.length < 20) break; }
        if (!shown) list.replaceChildren(); more.remove(); list.removeAttribute('aria-busy');
        list.append(...seen.map((p) => post(p, empty))); shown += posts.length;
        if (posts.length === 20) { list.append(more); $('button', more).disabled = false; } empty();
      } catch (e) {
        if (stale()) return; console.error(e); if (e.status === 403) return app.show(); // the approval ran out
        if (shown) { $('button', more).disabled = false; return toast('Could not read more', 'Try again in a moment.'); }
        list.removeAttribute('aria-busy'); list.replaceChildren(none('Casual posts did not load.', 'Check your connection, then try again.', btn('Try again', step, 'white')));
      }
    };
    await step();
  }

  const pickWho = (now) => sheet('Who sees it', (close) => {
    const err = el('p', { class: 'err', role: 'status' }), inp = el('input', { value: now.channel ?? '', maxLength: 24, autocapitalize: 'none', autocomplete: 'off', spellcheck: false, 'aria-label': 'Channel name', placeholder: 'channel name' });
    const use = () => { const c = inp.value.trim().toLowerCase(); if (!casual.isChannel(c)) { err.textContent = 'Use 2 to 24 small letters or numbers, no spaces.'; return inp.focus(); } close({ to: 'channel', channel: c }); };
    inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); use(); } };
    const f = el('div', { hidden: now.to !== 'channel' }, el('label', { class: 'field' }, '#', inp), err, btn('Use this channel', use, 'white'));
    const rows = Object.entries(TO).map(([k, [n, s]]) => el('button', { type: 'button', class: 'radio', role: 'radio', 'aria-checked': String(k === now.to), onclick: (e) => { if (k !== 'channel') return close({ to: k }); rows.forEach((x) => x.setAttribute('aria-checked', String(x === e.currentTarget))); f.hidden = false; inp.focus(); } }, el('span', {}, n, el('small', { textContent: s }))));
    return [el('h2', { textContent: 'Who sees it?' }), el('div', { role: 'radiogroup', 'aria-label': 'Who sees it' }, rows), f];
  });

  async function write(r, stale) {
    if (!on()) { main.replaceChildren(el('div', { class: 'pen' }, el('div', { class: 'bar' }, round('shut', 'Close', () => go('#/casual'))), modes('casual', true), none('Casual is off on this device.', 'Turn it on to write small things for free. Your wallet asks you once, then not again for 90 days.', btn('Turn on casual', () => start('#/small'), 'white')))); return; }
    casual.setMode('casual'); let who = last(), busy = false;
    const t = el('textarea', { 'aria-label': 'Your casual post', placeholder: 'Say something small', value: note('casualdraft') }), count = el('span', { class: 'count', role: 'status' }), err = el('p', { class: 'err' });
    const send = el('button', { type: 'button', class: 'act', textContent: 'Post', onclick: () => post2() }), see = el('button', { type: 'button', class: 'cto', onclick: async () => { const w = await pickWho(who); if (w) { who = w; note('casualto', JSON.stringify(w)); face(); } } });
    const face = () => { see.replaceChildren(icon(FACE[who.to]), who.to === 'channel' ? `# ${who.channel}` : TO[who.to][0]); see.setAttribute('aria-label', `Who sees it: ${see.textContent}`); };
    const full = () => clean(withAdded(t.value, extra.now()));
    const check = () => { note('casualdraft', t.value); const n = [...full()].length, over = n - casual.MOST; count.textContent = over > 0 ? `${over} too many` : n > casual.MOST * .8 ? `${casual.MOST - n} left` : ''; count.classList.toggle('bad', over > 0); err.textContent = over > 0 ? `Cut ${over} characters and you can post it.` : ''; send.disabled = busy || over > 0 || !full(); };
    const extra = adder(() => check());
    async function post2() {
      if (busy) return; busy = true; check(); send.textContent = 'Posting';
      try { await casual.write(me(), full(), who.to, who.channel); if (who.channel && !has('channels', who.channel)) toggle('channels', who.channel); t.value = ''; note('casualdraft', ''); if (!stale()) go(who.channel ? `#/casual/${who.channel}` : '#/casual'); toast('Posted', 'Delete it any time.'); }
      catch (e) { fail(e, 'Not posted'); if (e.status === 403 && !stale()) return app.show(); } finally { busy = false; send.textContent = 'Post'; if (send.isConnected) check(); }
    }
    main.replaceChildren(el('div', { class: 'pen' }, el('div', { class: 'bar' }, round('shut', 'Close', () => go('#/casual')), count), modes('casual', true), t, extra.box, err, el('div', { class: 'row' }, extra.buttons, see),
      el('p', { class: 'fine' }, el('b', { textContent: 'The ZAO keeps casual posts and could read them' }), ', even "only me". You can delete yours any time.'), send));
    t.oninput = check; face(); check(); t.focus({ preventScroll: true });
  }

  async function friends(r, stale) {
    if (!on()) return go('#/casual');
    const err = el('p', { class: 'err', role: 'status' }), inp = el('input', { 'aria-label': 'Wallet address or name', placeholder: 'Wallet address or name', autocapitalize: 'none', autocomplete: 'off', spellcheck: false }), plus = el('button', { textContent: 'Add' }), list = el('section'); let pals = [];
    const fill = () => list.replaceChildren(...(pals.length ? pals.map((a) => el('div', { class: 'pal' }, seal(a), tag(a), btn('Remove', async (e) => { e.currentTarget.disabled = true; try { await casual.friend(me(), a, false); pals = pals.filter((x) => x !== a); toast('Removed', 'They cannot read your friends posts now.'); } catch (x) { fail(x, 'Not removed'); } fill(); }))) : [none('Nobody here yet.', 'Add someone and they can read the posts you mark for friends.')]));
    const add = async (e) => {
      e.preventDefault(); const v = inp.value.trim(); err.textContent = '';
      if (!/^(0x[0-9a-f]{40}|[a-z0-9-]+(\.[a-z0-9-]+)+)$/i.test(v)) { err.textContent = 'That is not a wallet address or a name like zaal.eth.'; return; }
      plus.disabled = true; plus.textContent = 'Adding';
      try {
        const a = /^0x/i.test(v) ? v.toLowerCase() : await addressOf(v);
        if (!a) err.textContent = 'No wallet has that name.'; else if (a === me().toLowerCase()) err.textContent = 'That is you.'; else if (pals.includes(a)) err.textContent = 'They are on your list already.';
        else { await casual.friend(me(), a, true); pals.push(a); inp.value = ''; fill(); toast('Added', 'They can read your friends posts now.'); }
      } catch (x) { fail(x, 'Not added'); } finally { plus.disabled = false; plus.textContent = 'Add'; }
    };
    main.replaceChildren(el('div', { class: 'friends' }, el('header', { class: 'top' }, el('div', { class: 'bar' }, round('back', 'Back', () => go('#/casual')), el('h1', { textContent: 'Friends list' }))), says('This works one way.', 'People here can read your friends posts. To read theirs, they add you.'), el('form', { onsubmit: add }, el('label', { class: 'field' }, icon('plus'), inp, plus)), err, list));
    list.replaceChildren(...bones());
    const load = async () => { try { const l = await casual.friends(me()); if (stale()) return; pals = l; fill(); } catch (e) { if (stale()) return; if (e.status === 403) return go('#/casual'); console.error(e); list.replaceChildren(none('Your list did not load.', 'Check your connection, then try again.', btn('Try again', load, 'white'))); } };
    await load();
  }
  return { modes, says, feed, write, friends, story: stories.write, rail: stories.rail };
}
