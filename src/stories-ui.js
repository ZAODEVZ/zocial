// The screens of stories: the row of rings on the casual page, the full screen where they play, and the page where you make one.
// The rules are on the server, see supabase/functions/zocial/stories.mjs. Words go in as text, never as HTML.
import { AT_ONCE, WORDS } from '../supabase/functions/zocial/stories.mjs';
import { ago, clean } from './text.js';
import * as casual from './casual.js';
import { note } from './device.js';
import { soft } from './light.js';
import * as photo from './photo.js';
import { tag } from './profile.js';
import { $, btn, el, icon, round, seal, sheet, toast } from './ui.js';
const PHOTO_MS = 6000, still = matchMedia('(prefers-reduced-motion: reduce)');
const readMs = (s) => Math.min(15_000, Math.max(s.photo ? PHOTO_MS : 4500, 2500 + s.text.length * 65)); // long words stay longer
const looked = () => { try { return JSON.parse(note('storyseen')) || []; } catch { return []; } };
/** One entry per person. Yours first, then who has something new, newest first, then the ones you have seen. */
export function people(list, mine, seen = []) {
  const by = new Map(); for (const s of list) { const k = s.who; by.set(k, [...(by.get(k) ?? []), { ...s, seen: s.seen || seen.includes(s.id) }]); }
  return [...by].map(([who, stories]) => ({ who, stories, mine: who === mine, fresh: who !== mine && stories.some((s) => !s.seen) }))
    .sort((a, b) => b.mine - a.mine || b.fresh - a.fresh || b.stories.at(-1).id - a.stories.at(-1).id);
}

/** app: { main, go, me, why, words, hidden, report, modes, turnOn, show } */
export function make(app) {
  const { main, go, me } = app, my = () => me()?.toLowerCase(), fail = (e, title) => { console.error(e); toast(title, app.why(e)); };
  const pictures = new Map(); // story number -> promise of a picture kept on this page only
  const picture = (s) => { if (!pictures.has(s.id)) { const p = (async () => { const r = await fetch(s.photo, { signal: AbortSignal.timeout(15_000) }); if (!r.ok) throw new Error('photo'); return URL.createObjectURL(await r.blob()); })(); pictures.set(s.id, p); p.catch(() => pictures.delete(s.id)); } return pictures.get(s.id); };
  const forget = () => { for (const p of pictures.values()) p.then(URL.revokeObjectURL, () => {}); pictures.clear(); };

  /** The row at the top of casual. It fills itself, and stays away when it cannot load: the posts below still work. */
  function rail(stale) {
    const row = el('div', { class: 'rings' }, [1, 2, 3, 4, 5].map(() => el('span', { class: 'rg0' }))), box = el('section', { class: 'stories', 'aria-label': 'Stories', 'aria-busy': 'true' }, row); // empty cards keep the place, so the posts do not jump
    const face = (s) => { const n = el('span', { class: `rbg t${s.id % 4}`, 'aria-hidden': 'true' }, s.pictured ? '' : el('span', { textContent: clean(s.text).slice(0, 90) })); if (s.pictured && s.photo) picture(s).then((src) => { if (n.isConnected) n.append(el('img', { src, alt: '' })); }, () => {}); return n; };
    const ring = (p, all) => el('button', { type: 'button', class: `rg${p.fresh ? ' unseen' : ''}`, onclick: () => play(all, all.indexOf(p), load) }, face(p.stories.at(-1)), el('span', { class: 'hoop' }, seal(p.who)), el('span', { class: 'rn' }, p.mine ? 'Your story' : tag(p.who)), p.fresh && el('span', { class: 'sr', textContent: ', new' }));
    const load = async () => {
      let list; try { list = await casual.stories(me()); } catch (e) { console.error(e); if (box.ariaBusy) box.hidden = true; return; }
      if (stale()) return; if (!Array.isArray(list)) { box.hidden = true; return; } box.ariaBusy = null;
      const was = looked(), here = was.filter((id) => list.some((s) => s.id === id)); if (here.length !== was.length) note('storyseen', here.length ? JSON.stringify(here) : '');
      const all = people(list.filter((s) => s.who === my() || !app.hidden(s.who)), my(), here), on = casual.ready(me());
      const add = on && el('button', { type: 'button', class: 'rg add', onclick: () => go('#/story') }, el('span', { class: 'rbg' }, seal(me())), el('span', { class: 'hoop' }, icon('plus')), el('span', { class: 'rn', textContent: 'Add story' }));
      box.hidden = !on && !all.length; row.replaceChildren(...[add, ...all.map((p) => ring(p, all))].filter(Boolean));
    };
    load(); return box;
  }

  function play(all, at, done) {
    let n = Math.max(0, all[at].stories.findIndex((s) => !s.seen)), timer, began, left, held = false, paused = still.matches, turn = 0, anim;
    if (all[at].mine) n = 0;
    const d = el('dialog', { class: 'sv', 'aria-label': 'Stories' }), close = () => { stop(); removeEventListener('hashchange', close); document.removeEventListener('visibilitychange', away); d.close(); d.remove(); forget(); done(); };
    const stop = () => { clearTimeout(timer); timer = 0; anim?.pause(); };
    const run = () => { if (timer || held || paused || document.hidden || !left || $('dialog.sheet')) return; began = Date.now(); anim?.play(); timer = setTimeout(() => { timer = 0; next(); }, left); };
    const wait = () => { if (timer) left = Math.max(300, left - (Date.now() - began)); stop(); };
    const away = () => (document.hidden ? wait() : run());
    const next = () => { const p = all[at]; if (n < p.stories.length - 1) n++; else if (at < all.length - 1) { at++; n = Math.max(0, all[at].stories.findIndex((s) => !s.seen)); } else return close(); draw(); };
    const prev = () => { if (n > 0) n--; else if (at > 0) { at--; n = all[at].stories.length - 1; } draw(); };
    /** Asks something in a sheet while the story waits behind it. */
    const during = async (f) => { wait(); held = true; try { return await f(); } finally { held = false; if (d.isConnected) run(); } };

    async function draw() {
      const p = all[at], s = p.stories[n], mineNow = ++turn, words = clean(s.text); stop(); d.className = s.pictured ? 'sv' : `sv t${s.id % 4}`; left = 0; anim = null;
      if (!s.seen && !p.mine) { s.seen = true; note('storyseen', JSON.stringify([s.id, ...looked().filter((x) => x !== s.id)].slice(0, 500))); if (casual.ready(me())) casual.look(me(), s.id).catch((e) => console.error(e)); }
      const bars = p.stories.map((_, i) => el('i', { class: i < n ? 'full' : '' }, el('u'))), pause = round(paused ? 'play' : 'pause', paused ? 'Play' : 'Pause', () => { paused = !paused; if (paused) wait(); else run(); pause.replaceChildren(icon(paused ? 'play' : 'pause')); pause.setAttribute('aria-label', paused ? 'Play' : 'Pause'); });
      const room = el('div', { class: `svroom${s.pictured ? ' pic' : ''}` }), heart = !p.mine && casual.ready(me()) && el('button', { type: 'button', class: `heart${s.heart ? ' on' : ''}`, 'aria-pressed': String(Boolean(s.heart)), 'aria-label': 'Heart', onclick: async () => {
        const want = !s.heart, paint = (v) => { s.heart = v; heart.classList.toggle('on', v); heart.setAttribute('aria-pressed', String(v)); heart.replaceChildren(icon('love', v)); }; paint(want);
        try { await casual.look(me(), s.id, want); } catch (e) { paint(!want); fail(e, 'The heart did not go through'); }
      } }, icon('love', s.heart));
      const foot = p.mine
        ? [el('button', { type: 'button', class: 'cto', onclick: () => during(() => who(s)) }, icon('face'), s.views ? `${s.views} looked${s.hearts ? `, ${s.hearts} ${s.hearts === 1 ? 'heart' : 'hearts'}` : ''}` : 'Nobody has looked yet'), el('button', { type: 'button', class: 'cto', onclick: () => during(() => remove(s)) }, 'Delete')]
        : [el('button', { type: 'button', class: 'cto', onclick: () => during(() => app.report((reason) => casual.reportStory(me(), s.id, reason))) }, icon('flag'), 'Report'), heart];
      d.replaceChildren(el('div', { class: 'svbox' }, el('div', { class: 'svbars', 'aria-hidden': 'true' }, bars),
        el('div', { class: 'svtop' }, el('a', { href: `#/u/${p.who}`, class: 'svwho' }, seal(p.who), el('span', {}, p.mine ? el('b', { textContent: 'Your story' }) : tag(p.who), el('small', { textContent: `${ago(s.at)}${s.to === 'friends' ? ', friends only' : ''}` }))), pause, round('shut', 'Close', close)),
        room, el('button', { type: 'button', class: 'svgo back', 'aria-label': 'Before', onclick: prev, disabled: at === 0 && n === 0 }), el('button', { type: 'button', class: 'svgo on', 'aria-label': 'Next', onclick: next }), el('div', { class: 'svfoot' }, foot)));
      for (const b of d.querySelectorAll('.svgo')) hold(b);
      const say = words && el('p', { class: `svwords${words.length > 120 ? ' long' : ''}`, dir: 'auto' }, app.words(s.text));
      if (s.pictured) {
        room.append(el('span', { class: 'spin' }));
        try { if (!s.photo) throw new Error('no address'); const url = await picture(s); if (mineNow !== turn) return; const img = el('img', { src: url, alt: words ? '' : `Photo from ${p.mine ? 'you' : 'this person'}` }); await img.decode(); if (mineNow !== turn) return; room.replaceChildren(img, say || ''); $('.soft', d)?.remove(); d.prepend(soft(img)); }
        catch { if (mineNow !== turn) return; room.replaceChildren(el('p', { class: 'svwords long', textContent: 'The photo did not load.' }), say || ''); }
      } else room.append(say);
      const following = p.stories[n + 1] ?? all[at + 1]?.stories[0]; if (following?.photo) picture(following).catch(() => {});
      left = readMs({ ...s, text: words }); const bar = bars[n].firstChild;
      if (!still.matches) { anim = bar.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: left, fill: 'forwards' }); anim.pause(); } else bars[n].classList.add('full');
      run();
    }
    /** Keep a finger down and it waits. A short tap goes on. */
    function hold(b) {
      let t = 0; b.onpointerdown = () => { t = Date.now(); held = true; wait(); d.classList.add('held'); };
      b.onpointerup = b.onpointercancel = b.onpointerleave = () => { if (!held || !t) return; held = false; d.classList.remove('held'); run(); };
      const act = b.onclick; b.onclick = (e) => { const long = t && Date.now() - t > 350; t = 0; if (!long) act(e); }; b.oncontextmenu = (e) => e.preventDefault();
    }
    const who = (s) => sheet('Who looked', (shut) => { const list = el('div', { class: 'svlist' }, el('p', { textContent: 'Getting the list' })); casual.viewers(me(), s.id).then((l) => list.replaceChildren(...(l.length ? l.map((v) => el('a', { class: 'pal', href: `#/u/${v.who}`, onclick: () => { shut(); close(); } }, seal(v.who), tag(v.who), v.heart && icon('love', true))) : [el('p', { textContent: 'Nobody has looked yet. People who are not signed in are not counted.' })])), (e) => list.replaceChildren(el('p', { textContent: app.why(e) }))); return [el('h2', { textContent: 'Who looked' }), list]; });
    const remove = (s) => sheet('Delete this story', (shut) => [el('h2', { textContent: 'Delete this story?' }), el('p', { textContent: 'It goes from Zocial for everyone, with its photo. You cannot bring it back.' }), btn('Delete it', async () => { shut(); try { await casual.unstory(me(), s.id); toast('Deleted'); close(); } catch (e) { fail(e, 'Not deleted'); } }, 'white')]);
    d.oncancel = (e) => { e.preventDefault(); close(); };
    d.onkeydown = (e) => { if (e.key === 'ArrowRight') next(); else if (e.key === 'ArrowLeft') prev(); else return; e.preventDefault(); $('.svgo.on', d)?.focus(); };
    addEventListener('hashchange', close); document.addEventListener('visibilitychange', away);
    document.body.append(d); d.showModal(); draw();
  }

  async function write(r, stale) {
    const back = () => go('#/casual');
    if (!casual.ready(me())) { main.replaceChildren(el('div', { class: 'pen' }, el('div', { class: 'bar' }, round('shut', 'Close', back)), app.none('Casual is off on this device.', 'Stories are part of casual. Turn it on and your wallet asks you once, then not again for 90 days.', btn('Turn on casual', () => app.start('#/story'), 'white')))); return; }
    let pic = null, to = note('storyto') === 'friends' ? 'friends' : 'everyone', busy = false, getting = false;
    const t = el('textarea', { 'aria-label': 'Words on your story', placeholder: 'Say it, or add a photo', value: note('storydraft') }), count = el('span', { class: 'count', role: 'status' }), file = el('input', { type: 'file', accept: 'image/*', hidden: true }), room = el('div', { class: 'svpick' });
    const send = el('button', { type: 'button', class: 'act', textContent: 'Share story', onclick: () => share() }), see = el('button', { type: 'button', class: 'cto', onclick: async () => { const w = await pickWho(); if (w) { to = w; note('storyto', w); check(); } } });
    const pickWho = () => sheet('Who sees it', (close) => [el('h2', { textContent: 'Who sees it?' }), el('div', { role: 'radiogroup', 'aria-label': 'Who sees it' }, [['everyone', 'Everyone', 'Anyone who opens Zocial'], ['friends', 'Friends', 'People on your friends list']].map(([k, n, s]) => el('button', { type: 'button', class: 'radio', role: 'radio', 'aria-checked': String(k === to), onclick: () => close(k) }, el('span', {}, n, el('small', { textContent: s })))))]);
    const add = el('button', { type: 'button', class: 'cto', onclick: () => file.click() }), check = () => {
      note('storydraft', t.value); const n = [...clean(t.value)].length, over = n - WORDS; count.textContent = over > 0 ? `${over} too many` : n > WORDS * .7 ? `${WORDS - n} left` : ''; count.classList.toggle('bad', over > 0);
      send.disabled = busy || getting || over > 0 || (!n && !pic); see.replaceChildren(icon('face'), to === 'friends' ? 'Friends' : 'Everyone'); see.setAttribute('aria-label', `Who sees it: ${see.textContent}`); add.replaceChildren(icon('photo'), getting ? 'Getting it ready' : pic ? 'Change photo' : 'Photo'); t.placeholder = pic ? 'Add words if you like' : 'Say it, or add a photo';
    };
    const paint = async () => { if (!pic) return room.replaceChildren(); const v = await photo.load(pic.hash); if (pic) room.replaceChildren(el('img', { src: v.url, width: v.width, height: v.height, alt: 'Your photo' }), round('shut', 'Remove photo', () => { pic = null; paint(); check(); t.focus(); })); };
    const take = async (f) => { if (!f) return; getting = true; check(); try { pic = await photo.prepare(f); } catch (e) { toast('That photo did not work', e.message); } getting = false; if (!stale()) { await paint(); check(); } };
    file.onchange = () => { const f = file.files[0]; file.value = ''; take(f); };
    t.onpaste = (e) => { const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith('image/')); if (f) { e.preventDefault(); take(f); } };
    async function share() {
      if (busy) return; busy = true; check(); send.textContent = 'Sharing';
      try { await casual.story(me(), { text: clean(t.value), to, blob: pic?.blob }); t.value = ''; pic = null; note('storydraft', ''); if (!stale()) go('#/casual'); toast('Your story is up', 'It ends in 24 hours. Delete it any time.'); }
      catch (e) { fail(e, 'Not shared'); if (e.status === 403 && !stale()) return app.show(); } finally { busy = false; send.textContent = 'Share story'; if (send.isConnected) check(); }
    }
    main.replaceChildren(el('div', { class: 'pen story' }, el('div', { class: 'bar' }, round('shut', 'Close', back), el('h1', { textContent: 'New story' }), count), room, t, file, el('div', { class: 'row' }, add, see),
      el('p', { class: 'fine' }, el('b', { textContent: 'Gone after 24 hours.' }), ` The ZAO keeps it until then and could see it. You can see who looked. Up to ${AT_ONCE} at once.`), send));
    t.oninput = check; check(); t.focus({ preventScroll: true });
  }
  return { rail, write };
}
