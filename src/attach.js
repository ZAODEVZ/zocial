// What a link in a post turns into: a song that plays, somebody else's post, or a plain card. And the two sheets that put one there.
import { cut } from '../supabase/functions/zocial/find.mjs';
import { clipOf } from '../supabase/functions/zocial/clip.mjs';
import { cfg } from './base.js';
import { drop, pick } from './drop.js';
import * as music from './music.js';
import * as player from './player.js';
import { bare, lineFor, startOf } from './songs.js';
import { count } from './streams.js';
import { pieces, songOf } from './text.js';
import { btn, el, icon, sheet } from './ui.js';

const ask = async (path) => {
  const r = await fetch(`${cfg.api}/${path}`, { signal: AbortSignal.timeout(15_000) }), got = await r.json().catch(() => null);
  if (r.ok) return got;
  throw Object.assign(new Error(got?.error || 'That did not answer.'), { status: r.status });
};
const clips = new Map();
/** Somebody's post on another app: { app, url, name, handle, text }. A post that is gone there is gone here. */
const clip = (url) => { if (!clips.has(url)) { const g = ask(`clip?url=${encodeURIComponent(url)}`); clips.set(url, g); g.catch((e) => { if (e.status !== 404 && e.status !== 403) clips.delete(url); }); } return clips.get(url); };

const out = (url, text, c = 'real') => el('a', { class: c, href: url, target: '_blank', rel: 'noopener noreferrer nofollow ugc', textContent: text });
/** Someone else's post, inside yours. Their app and their name come first, so nobody takes it for your words. */
const quoted = (q) => el('figure', { class: 'theirs' }, el('figcaption', {}, el('span', { class: 'from', textContent: `From ${q.app}` }), el('b', { textContent: q.name, dir: 'auto' }), q.handle && el('small', { textContent: `@${q.handle}` })),
  q.text ? el('blockquote', { textContent: q.text, dir: 'auto' }) : el('p', { class: 'bare', textContent: 'They wrote no words with this one.' }), out(q.url, `See the real one on ${q.app}`));
const bone = () => el('div', { class: 'theirs bone' }, el('i'), el('i'), el('i'));
const thing = (s) => el('div', { class: 'thing' }, el('span', { class: 'from', textContent: s.kind }), el('b', { textContent: s.title }), (s.artist || s.about) && el('small', { textContent: s.artist || s.about }), s.kind !== 'Song' && out(s.url, 'Open it'));

const near = new IntersectionObserver((l) => { for (const e of l) if (e.isIntersecting) { near.unobserve(e.target); e.target.start(); } }, { rootMargin: '500px' });
/** The first link in a post that we can show as more than a link: { text, node } with the words that link takes up, or null. post is its number, for saying something about a song. */
export function attached(text, post) {
  for (const p of pieces(text)) {
    if (!p.url) continue;
    const song = songOf(p.text), c = clipOf(p.url);
    // A link with a start is a song over the post. over() gives the post with it, node is the plain player for places with no post around it.
    if (song && startOf(p.url) !== null) { const s = player.songAt({ ...song, url: bare(p.url) }); return { text: p.text, song: s, over: (o) => drop(p.url, o), get node() { return player.card(s, post); } }; }
    if (song && music.playable(p.url)) { const s = player.songAt(song); return { text: p.text, node: player.card(s, post), song: s }; }
    if (c) {
      const box = el('div', { class: 'put seen' }, bone());
      box.start = () => clip(c.url).then((q) => box.replaceChildren(quoted(q)), (e) => box.replaceChildren(el('div', { class: 'theirs' }, el('span', { class: 'from', textContent: `From ${c.app}` }), el('p', { class: 'bare', textContent: e.status === 404 ? 'That post is gone, or it is private.' : e.status === 403 ? 'They keep their posts for people signed in there.' : 'It did not load here.' }), out(c.url, `Open it on ${c.app}`))));
      near.observe(box); return { text: p.text, node: box };
    }
    if (song) return { text: p.text, node: el('a', { class: 'song', href: song.url, target: '_blank', rel: 'noopener noreferrer nofollow ugc' }, el('span', { class: 'play' }, icon('play', true)), el('span', {}, el('b', { textContent: song.title || `Listen on ${song.site}` }), el('small', { textContent: song.title ? `Listen on ${song.site}` : `Opens ${song.site}` }))) };
  }
  return null;
}
/** What is being added to a post, shown while writing. */
export const shown = (p) => (p.kind === 'Drop' ? drop(lineFor(p).split(' ').at(-1), { still: true }) : p.app ? quoted(p) : thing(p));
/** The words with what was added at the end. Only a link goes in, with a name when the link does not say one. */
export function withAdded(words, p) {
  if (!p) return words;
  const line = p.kind === 'Drop' ? lineFor(p) : p.kind === KIND.Brain ? `${cut(p.about || p.title, 130)}\n${p.url}` : p.app || p.site === 'Audius' ? p.url : p.kind === 'Song' ? `${p.title}${p.artist ? ` by ${p.artist}` : ''} ${p.url}` : `${p.title} ${p.url}`;
  return words.trim() ? `${words.trimEnd()}\n${line}` : line;
}

const WHY = { 404: ['That post is gone, or it is private.', 'Nothing to bring in.'], 403: ['That person keeps their posts for people signed in there.', 'We leave it that way. You can still share the link in your words.'] };
/** Gives the post to bring in, or null. */
export const bringIn = () => sheet('Bring in a post', (close) => {
  const inp = el('input', { type: 'url', inputMode: 'url', 'aria-label': 'Link to the post', placeholder: 'Paste the link', autocomplete: 'off', autofocus: true }), say = el('div', { role: 'status' }); let turn = 0;
  const run = async () => {
    const mine = ++turn, v = inp.value.trim(), c = clipOf(v);
    if (!v) return say.replaceChildren();
    if (!c) return say.replaceChildren(el('p', { class: 'err', textContent: 'Paste a link to one post on X, Bluesky, YouTube or TikTok.' }));
    say.replaceChildren(bone(), el('span', { class: 'sr', textContent: 'Looking for the post' }));
    try { const q = await clip(c.url); if (mine === turn) say.replaceChildren(quoted(q), el('button', { type: 'button', class: 'act', textContent: 'Put it in my post', onclick: () => close(q) })); }
    catch (e) { if (mine !== turn) return; const [b, t] = WHY[e.status] ?? [`${c.app} did not answer.`, 'Your link is fine. Try again in a moment.']; say.replaceChildren(el('div', { class: 'why' }, el('b', { textContent: b }), el('p', { textContent: t }), !WHY[e.status] && btn('Try again', run, 'white'))); }
  };
  inp.oninput = run;
  return [el('h2', { textContent: 'Bring in a post' }), el('p', { textContent: 'From X, Bluesky, YouTube or TikTok. It shows with their name and a link to the real one.' }), el('label', { class: 'field' }, icon('link'), inp), say];
});

const HINT = { Songs: 'Type a song or an artist, or paste a song link.', Hearths: 'Hearths are the homes of projects on Sparkz.', Tools: 'Tools that AI helpers can use. Each opens its own page.', Brain: 'Ask the ZAO Brain. It looks in our public research and gives you the answer to post.' };
const HOLD = { Songs: 'Song, artist or a link', Hearths: 'Name of a Hearth', Tools: 'What should it do', Brain: 'What do you want to know' }, KIND = { Songs: 'Song', Hearths: 'Hearth', Tools: 'Tool', Brain: 'From the ZAO Brain' };
/** Gives what was picked, { kind, title, url, ... }, or null. songs: a title for the sheet, when only a song that plays here will do. */
export function add(songs = '') {
  const hear = new Audio(); hear.preload = 'none'; count(hear, () => playing); player.tune.rest();
  let tab = 'Songs', site = 'All', turn = 0, late, playing = '';
  return sheet(songs || 'Add something', (close) => {
    const inp = el('input', { type: 'search', 'aria-label': 'Search', autocomplete: 'off', autofocus: true }), say = el('p', { class: 'hush', role: 'status' }), list = el('div');
    const picks = el('div', { class: 'picks', role: 'group', 'aria-label': 'Where to look for songs' }), tabs = el('div', { class: 'modes in', role: 'radiogroup', 'aria-label': 'What to add' });
    const quiet = () => { hear.pause(); playing = ''; }, to = (t) => { quiet(); tab = t; chips(); run(); };
    const chips = () => {
      tabs.replaceChildren(...Object.keys(HINT).map((s) => el('button', { type: 'button', role: 'radio', tabIndex: s === tab ? 0 : -1, 'aria-checked': String(s === tab), textContent: s, onclick: () => to(s) })));
      picks.hidden = tab !== 'Songs'; inp.placeholder = HOLD[tab];
      picks.replaceChildren(...['All', 'Sparkz', 'SONGCHAINN', 'Audius'].map((s) => el('button', { type: 'button', 'aria-pressed': String(s === site), textContent: s, onclick: () => { site = s; chips(); run(); } })));
    };
    tabs.onkeydown = (e) => { const k = Object.keys(HINT), d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); to(k[(k.indexOf(tab) + d + k.length) % k.length]); tabs.querySelector('[aria-checked=true]').focus(); };
    const mark = () => { for (const b of list.querySelectorAll('.lis')) { const on = b.of === playing; b.classList.toggle('on', on); b.querySelector('.i').replaceWith(icon(on ? 'pause' : 'play', !on)); b.setAttribute('aria-label', `${on ? 'Stop' : 'Hear'} ${b.name2}`); } };
    hear.onended = () => { playing = ''; mark(); }; hear.onerror = () => { if (playing) { playing = ''; mark(); say.textContent = 'That one would not play. You can still add it.'; } };
    const plus = (s) => el('button', { type: 'button', class: 'add', textContent: 'Add', 'aria-label': `Add ${s.title}`, onclick: () => close({ kind: KIND[tab], ...s }) });
    const song = (s) => {
      const b = el('button', { type: 'button', class: 'lis', 'aria-label': `Hear ${s.title}`, onclick: () => { if (playing === s.url) quiet(); else { playing = s.url; hear.src = s.audio; hear.play().catch(() => {}); } mark(); } }, icon('play', true)); b.of = s.url; b.name2 = s.title;
      return el('div', { class: 'hit' }, b, el('span', {}, el('b', { textContent: s.title }), el('small', { textContent: [s.artist, s.long && music.clock(s.long), s.site].filter(Boolean).join(' · ') })), plus(s));
    };
    const page = (s) => el('div', { class: 'hit page' }, el('span', {}, el('b', { textContent: s.title }), el('small', { textContent: s.about }), out(s.url, new URL(s.url).hostname.replace('www.', ''))), plus(s));
    const run = async () => {
      const mine = ++turn, q = inp.value.trim(), link = /^https?:/i.test(q); quiet();
      if (!q) { list.replaceChildren(); say.textContent = HINT[tab]; return; }
      if (music.plain(q).length < 2) { list.replaceChildren(); say.textContent = 'Type at least two letters.'; return; }
      say.textContent = 'Looking'; list.replaceChildren(...Array.from({ length: 3 }, () => el('div', { class: 'hit bone', 'aria-hidden': 'true' }, tab === 'Songs' && el('span', { class: 'lis' }), el('span', {}, el('i'), el('i')))));
      try {
        let got = [], missing = [], other = null;
        if (tab !== 'Songs') got = (await ask(`find?in=${tab.toLowerCase()}&q=${encodeURIComponent(q)}`)).found;
        else if (link) { const s = await music.lookup(q); got = s ? [s] : []; other = !songs && !s && songOf(q); }
        else ({ songs: got, missing } = await music.search(q, site));
        if (mine !== turn) return;
        got = got.slice(0, 20); list.replaceChildren(...got.map(tab === 'Songs' ? song : page));
        if (other) { list.append(btn('Add this link', () => close({ kind: 'Song', title: other.title || `A song on ${other.site}`, artist: '', site: 'Audius', url: other.url }), 'white')); say.textContent = `We cannot play ${other.site} here, but the link opens there.`; return; }
        say.textContent = missing.length ? `${missing.join(' and ')} did not answer. ${got.length ? 'These are from the others.' : 'Try again in a moment.'}` : got.length ? `${got.length} found` : link ? 'That is not a song link we know.' : 'Nothing by that name. Try fewer words.';
      } catch (e) { console.warn(e); if (mine === turn) { list.replaceChildren(btn('Try again', run)); say.textContent = 'That did not load. Check your connection.'; } }
    };
    inp.oninput = () => { clearTimeout(late); turn++; late = setTimeout(run, 450); }; inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(late); run(); } };
    chips(); run();
    return [el('h2', { textContent: songs || 'Add something' }), !songs && tabs, el('label', { class: 'field' }, icon('find'), inp), picks, say, list];
  }).then((v) => { hear.pause(); hear.removeAttribute('src'); clearTimeout(late); turn++; return v; });
}
/** The two buttons and the place for what was added. now() gives it, set(p) puts it, changed() is called after. */
export function adder(changed) {
  let it = null; const box = el('div', { class: 'put', hidden: true });
  const set = (p) => { it = p; box.replaceChildren(...(p ? [shown(p), el('button', { type: 'button', class: 'icon', 'aria-label': 'Take it out', onclick: () => set(null) }, icon('shut'))] : [])); box.hidden = !p; changed(); };
  const reach = (f) => async () => { const p = await f(); if (p) set(p); };
  return { box, set, now: () => it, buttons: el('span', { class: 'reach' }, el('button', { type: 'button', class: 'cto tune', onclick: reach(pick) }, icon('song'), 'Music'), el('button', { type: 'button', class: 'cto', onclick: reach(add) }, icon('plus'), 'Add'), el('button', { type: 'button', class: 'cto', onclick: reach(bringIn) }, icon('get'), 'Bring in')) };
}
