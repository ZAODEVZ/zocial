// The top of a person's page, and the page where you change your own. While you edit you see the very same top that others will see.
import { EMPTY, BIO, fit, fitLink, isEmpty, LINKS, NAME, notYours, PLACE } from '../supabase/functions/zocial/profile.mjs';
import { add, attached } from './attach.js';
import * as base from './base.js';
import { note } from './device.js';
import { records } from './names.js';
import * as photo from './photo.js';
import * as profile from './profile.js';
import { ofWallet } from './snap.js';
import { ago, clean, short } from './text.js';
import { $, btn, el, icon, option, seal, sealSvg, sheet, someone, toast } from './ui.js';

const bare = (u) => u.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '');
/** Fills the cover, the picture and the words of a page. p: what they chose, or null. pics: pictures not saved yet, { face, cover }. */
export function dress(box, a, p, pics = {}) {
  const cover = $('.cover', box), face = $('.id .seal', box), show = (hash, blob, done, not) => { if (blob) done(URL.createObjectURL(blob)); else if (hash) photo.load(hash).then(({ url }) => done(url), not); else not(); };
  const old = $(':scope > svg, :scope > img', cover), turn = (box.turn = (box.turn ?? 0) + 1), put = (n) => { if (box.turn !== turn) return; old?.remove(); cover.prepend(n); cover.classList.toggle('pic', n.matches('img')); };
  show(p?.cover, pics.cover, (url) => put(el('img', { src: url, alt: '' })), () => put(sealSvg(a, true)));
  show(p?.face, pics.face, (url) => { if (box.turn === turn) face.replaceChildren(el('img', { src: url, alt: '' })); }, () => { if (box.turn === turn) face.replaceChildren(someone(a)); });
  $('.id h1', box).textContent = p?.name || profile.proof(a);
  $('.id .said2', box).replaceChildren(...[p?.name && el('p', { class: 'proof', title: a, textContent: profile.proof(a) }), p?.bio && el('p', { class: 'bio', dir: 'auto', textContent: p.bio }),
    (p?.place || p?.links.length) && el('p', { class: 'has' }, p.place && el('span', { dir: 'auto' }, icon('spot'), p.place), p.links.map((u) => el('a', { href: u, target: '_blank', rel: 'noopener noreferrer nofollow ugc' }, icon('link'), el('span', { textContent: bare(u) }))))].filter(Boolean));
  const song = p?.song ?? '', at = $('.id .mysong', box);
  if (at.song !== song) { at.song = song; const got = song && attached(song); at.replaceChildren(...(got ? [el('small', { textContent: 'Favourite song' }), got.node] : [])); }
}
/** buttons: what stands next to the picture. */
export const topOf = (a, buttons, round1 = []) => el('div', { class: 'ptop' }, el('div', { class: 'cover' }, sealSvg(a, true), round1),
  el('section', { class: 'id' }, el('div', { class: 'row' }, el('span', { class: 'seal' }, someone(a)), el('div', { class: 'does' }, buttons)), el('h1', { title: a, textContent: profile.proof(a) }), el('div', { class: 'said2' }), el('div', { class: 'mysong' })));

/** app: { main, go, me, connect, none, why, same } from app.js */
export function make(app) {
  const { main, go, me } = app;
  let busy = false;
  /** What we already know about someone, to start from: their linked Farcaster account first, then their ENS name. */
  async function known(a, may) {
    const [f, e] = await Promise.all([ofWallet(a).catch(() => null), records(a).catch(() => null)]), ok = (k, ...l) => l.find((x) => x && !fit({ ...EMPTY, [k]: x }).error && !(k === 'name' && notYours(x, may))) ?? (k === 'links' ? [] : '');
    const cut = (s, n) => { const c = [...clean(s ?? '').replace(/\s+/g, ' ')]; return c.length <= n ? c.join('') : c.slice(0, n).join('').replace(/\s+\S*$/, ''); };
    const v = fit({ ...EMPTY, name: ok('name', f?.name, cut(f?.name, NAME), f?.handle, e?.name), bio: ok('bio', cut(f?.bio, BIO), cut(e?.bio, BIO)), place: ok('place', cut(f?.place, PLACE)), links: [f?.link, e?.link].map((l) => fitLink(l ?? '')).filter(Boolean).filter((l, i, all) => all.indexOf(l) === i) }).values ?? EMPTY;
    return { values: v, face: f?.pic || e?.pic || '', cover: f?.cover || '', from: f ? 'Farcaster' : e?.name ? 'ENS' : '' };
  }
  /** Asks once, right after someone connects for the first time on this device. */
  async function welcome() {
    const a = me(); if (!a || !profile.works() || note('hello.' + a.toLowerCase())) return;
    try { const r = await profile.mine(a); if (r.profile || r.hidden || !app.same(a, me()) || $('dialog')) return; } catch { return; }
    note('hello.' + a.toLowerCase(), '1');
    const yes = await sheet('Set up your profile', (close) => [el('h2', { textContent: 'Set up your profile' }), el('p', { textContent: 'A picture, a name and a few words, so people know who is talking. It is free, and you can change it any time.' }), btn('Set it up', () => close(true), 'gold')]);
    if (yes) go('#/me');
  }

  let picked = null; // pictures chosen but not saved yet: turning a phone or resizing a window draws the page again
  async function page(r, stale) {
    const a = me(), bar = (...k) => el('header', { class: 'top' }, el('div', { class: 'bar' }, el('h1', { textContent: 'Edit your profile' }), k));
    if (!a) return main.replaceChildren(bar(btn('Close', () => go('#/'))), app.none('Connect to set up your profile.', 'Your wallet signs it for free, so nobody else can change it.', btn('Connect wallet', () => app.connect(), 'gold')));
    main.replaceChildren(bar(btn('Close', () => go(`#/u/${a}`))), el('div', { class: 'hint', role: 'status', textContent: 'Getting your profile' }));
    let had, start, from = '';
    try { had = await profile.mine(a); } catch (e) { if (!stale()) main.replaceChildren(bar(btn('Close', () => go(`#/u/${a}`))), app.none('Your profile did not open.', 'Nothing is lost. Your page still works as before.', btn('Try again', () => page(r, stale), 'white'))); return console.warn(e); }
    if (stale()) return;
    if (had.hidden) return main.replaceChildren(bar(btn('Close', () => go(`#/u/${a}`))), app.none('The ZAO hid your profile.', 'Your posts are still there. You can take the profile away.', btn('Remove my profile', () => remove(had, a), 'white')));
    const pics = { face: null, cover: null }, KEY = 'profile.' + a.toLowerCase();
    let v = had.profile ? { ...had.profile } : { ...EMPTY };
    if (!had.profile) { const k = await known(a, had.may); if (stale()) return; v = { ...k.values }; from = k.from; start = k; }
    let typed = [...v.links]; const first = JSON.stringify(v); let kept = null; try { kept = JSON.parse(note(KEY) || 'null'); } catch { /* starts fresh */ }
    if (kept?.n === had.n && kept.v) { v = { ...v, ...kept.v, face: v.face, cover: v.cover }; typed = Array.isArray(kept.typed) ? kept.typed.map(String) : typed; } // words not saved last time
    const again = picked?.who === a && picked.n === had.n; if (again) { Object.assign(pics, picked.pics); v.face = picked.face; v.cover = picked.cover; }

    const top = topOf(a, []), dirty = () => JSON.stringify(v) !== first || Boolean(pics.face || pics.cover) || typed.some((t) => t && !v.links.includes(fitLink(t)));
    const err = el('p', { class: 'wrong', role: 'alert', hidden: true }), hold = btn('Save', () => save(), 'gold');
    const see = () => { const f = fit({ ...v, links: typed.filter((t) => fitLink(t)) }).values; dress(top, a, f ?? { ...v, links: typed.map(fitLink).filter(Boolean) }, pics); };
    const changed = () => { err.hidden = true; for (const n of form.querySelectorAll('[aria-invalid]')) n.removeAttribute('aria-invalid'); note(KEY, JSON.stringify({ n: had.n, v: { name: v.name, bio: v.bio, place: v.place, song: v.song, pin: v.pin }, typed })); picked = { who: a, n: had.n, pics: { ...pics }, face: v.face, cover: v.cover }; hold.disabled = busy; see(); };
    const line = (k, label, most, props = {}, small = '') => {
      const id = 'pf-' + k, left = el('span', { class: 'left' }), i = el(k === 'bio' ? 'textarea' : 'input', { id, value: v[k], maxLength: most * 2, autocomplete: 'off', dir: 'auto', ...props }), count = () => { const n = most - [...i.value].length; left.textContent = n < 25 ? String(n) : ''; left.classList.toggle('over', n < 0); };
      i.oninput = () => { v[k] = i.value; count(); changed(); }; count(); return el('div', { class: 'fld' }, el('label', { htmlFor: id }, label, left), i, small && el('small', { textContent: small }));
    };
    // ---------- pictures ----------
    const LOOKS = { face: ['picture', 480, 480, 180_000], cover: ['cover', 1500, 500, 380_000] };
    async function take(k, file, remote) {
      const [name, w, h, most] = LOOKS[k];
      try {
        const bmp = await photo.open(file, remote); let at = 50, turn = 0;
        const cut = async () => { const mine = ++turn, got = await photo.fill(bmp, w, h, at / 100, most); if (mine !== turn || stale()) return; pics[k] = got.blob; v[k] = got.hash; changed(); };
        await cut(); const spare = Math.abs(bmp.width / bmp.height - w / h) > .02, box = $(`.move-${k}`, form);
        box.replaceChildren(...(spare ? [el('label', {}, `Move the ${name}`, el('input', { type: 'range', min: 0, max: 100, value: 50, oninput: (e) => { at = Number(e.target.value); cut(); } }))] : []));
        $(`.off-${k}`, form).hidden = false; return true;
      } catch (e) { if (!remote) { console.warn(e); toast('That picture did not work', app.why(e)); } return false; }
    }
    const pic = (k, label, does) => {
      const file = el('input', { type: 'file', accept: 'image/*', hidden: true, id: `pf-${k}`, onchange: (e) => { const [f] = e.target.files; if (f) take(k, f); e.target.value = ''; } });
      return el('div', { class: 'fld picf' }, el('span', { class: 'lab', textContent: label }), file, el('div', { class: 'row2' }, btn(does, () => file.click(), 'white'), el('button', { type: 'button', class: `btn off-${k}`, hidden: !v[k], textContent: 'Take it off', onclick: (e) => { v[k] = ''; pics[k] = null; $(`.move-${k}`, form).replaceChildren(); e.currentTarget.hidden = true; changed(); } })), el('div', { class: `move move-${k}` }));
    };
    // ---------- links, song, post on top ----------
    const links = el('div', { class: 'fld' }, el('span', { class: 'lab', textContent: `Links, up to ${LINKS}` }), Array.from({ length: LINKS }, (_, i) => {
      const n = el('input', { type: 'url', inputMode: 'url', autocapitalize: 'none', autocomplete: 'off', 'aria-label': `Link ${i + 1}`, placeholder: i ? '' : 'yoursite.com', value: typed[i] ? bare(typed[i]) : '', maxLength: 200 });
      n.oninput = () => { typed[i] = n.value.trim(); changed(); }; return n;
    }));
    const song = el('div', { class: 'fld' }), pin = el('div', { class: 'fld' });
    const paintSong = () => { const s = v.song && attached(v.song); song.replaceChildren(el('span', { class: 'lab', textContent: 'Favourite song' }), el('div', { class: 'row2' }, btn(v.song ? 'Pick another' : 'Pick a song', async () => { const s2 = await add('Your favourite song'); if (s2 && !stale()) { v.song = s2.url; paintSong(); changed(); } }, 'white'), v.song && btn('Take it off', () => { v.song = ''; paintSong(); changed(); })), !s && v.song ? el('small', { textContent: bare(v.song) }) : ''); };
    const paintPin = () => pin.replaceChildren(el('span', { class: 'lab', textContent: 'Post on top of your page' }), el('small', { textContent: v.pin ? `No. ${v.pin} stands first on your page.` : 'Pick one of your posts to show first.' }), el('div', { class: 'row2' }, btn(v.pin ? 'Pick another' : 'Pick a post', pickPost, 'white'), v.pin > 0 && btn('Take it off', () => { v.pin = 0; paintPin(); changed(); })));
    async function pickPost() {
      let l; try { l = await base.read('byAuthor', [a, 0n, 30n]); } catch (e) { return toast('Your posts did not load', app.why(e)); }
      const got = await sheet('Pick a post', (close) => [el('h2', { textContent: 'Which one goes first?' }), ...(l.length ? l.map((p) => option('keep', clean(p.text).slice(0, 90) || 'A photo', `No. ${p.id}, ${ago(p.time)}`, () => close(Number(p.id)))) : [el('p', { textContent: 'You have not written on Base yet.' })])]);
      if (got && !stale()) { v.pin = got; paintPin(); changed(); }
    }
    const form = el('form', { class: 'pform', onsubmit: (e) => { e.preventDefault(); save(); } },
      from && el('p', { class: 'hint2', textContent: `We started it with what you show on ${from}. Change anything you like. Nothing is saved until you press Save.` }),
      pic('face', 'Picture', 'Choose a picture'), pic('cover', 'Cover, the wide picture', 'Choose a cover'), line('name', 'Name', NAME, {}, `Your wallet, ${short(a)}, always shows next to it.`), line('bio', 'About you', BIO, { rows: 3 }), line('place', 'Where you are', PLACE, { placeholder: 'A city is enough' }), links, song, pin,
      had.profile && el('div', { class: 'fld' }, el('button', { type: 'button', class: 'del', textContent: 'Remove my profile', onclick: () => remove(had, a) })));
    paintSong(); paintPin();
    main.replaceChildren(bar(), el('p', { class: 'hint', textContent: 'This is how others see you.' }), top, form, el('div', { class: 'psave' }, err, el('div', { class: 'row2' }, btn('Cancel', async () => {
      if (dirty() && !(await sheet('Leave without saving', (close) => [el('h2', { textContent: 'Leave without saving?' }), el('p', { textContent: 'Your page stays as it was.' }), btn('Leave', () => close(true), 'white')]))) return;
      note(KEY, ''); picked = null; go(`#/u/${a}`);
    }), hold), el('small', { textContent: 'Your wallet signs it. Free, and not on Base.' })));
    see();
    if (start && !again) for (const k of ['face', 'cover']) if (start[k] && !v[k]) take(k, start[k], true); // their own public picture, drawn again here and kept by us

    async function save() {
      if (busy) return;
      const f = fit({ ...v, links: typed.filter(Boolean) });
      const taken = !f.error && notYours(f.values.name, had.may), wrong = f.error ? f : taken ? { at: 'name', error: taken } : isEmpty(f.values) ? { at: 'name', error: 'Fill in something first.' } : null;
      if (wrong) { err.textContent = wrong.error; err.hidden = false; const n = wrong.at === 'links' ? [...links.querySelectorAll('input')].find((i) => i.value && !fitLink(i.value)) : $('#pf-' + wrong.at, form); if (n && n.type !== 'file') { n.setAttribute('aria-invalid', 'true'); n.focus(); } return; }
      busy = true; hold.disabled = true; toast('Waiting for your wallet', 'Read it, then sign. It is free.', { busy: true });
      try {
        if (!app.same(a, me())) throw new Error('Your wallet changed. Open this page again.');
        await profile.save(a, had.n, f.values, pics, () => toast('Saving', '', { busy: true }));
        note(KEY, ''); picked = null; note('hello.' + a.toLowerCase(), '1'); toast('Your profile is saved'); if (!stale()) go(`#/u/${a}`);
      } catch (e) { console.warn(e); toast('Not saved', e?.code === 4001 ? 'You said no in your wallet. What you typed is still here.' : app.why(e)); }
      finally { busy = false; hold.disabled = false; }
    }
  }
  async function remove(had, a) {
    const yes = await sheet('Remove my profile', (close) => [el('h2', { textContent: 'Remove your profile?' }), el('p', { textContent: 'Your picture, name, words, links and song go away for everyone. Your posts stay. You can set it up again later.' }), btn('Remove it', () => close(true), 'white')]);
    if (!yes || busy) return; busy = true; toast('Waiting for your wallet', 'Read it, then sign. It is free.', { busy: true });
    try { await profile.save(a, had.n, null); note('profile.' + a.toLowerCase(), ''); toast('Your profile is gone', 'Your posts are still here.'); go(`#/u/${a}`); } catch (e) { console.warn(e); toast('Not removed', app.why(e)); } finally { busy = false; }
  }
  return { page, welcome };
}
