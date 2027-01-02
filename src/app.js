import { ago, bytes, chars, clean, forPicture, outward, MAX_BYTES, MAX_CHARS, pieces, problem, route, short, songOf } from './text.js';
import * as music from './music.js';
import * as player from './player.js';
import * as songs from './songs.js';
import * as streams from './streams.js';
import { watch as watchDrops } from './drop.js';
import { adder, attached, withAdded } from './attach.js';
import { make as makeBsky } from './bsky-ui.js';
import { HOSTS } from './bsky.js';
import { make as makeCasual } from './casual-ui.js';
import { KINDS, make as makeFeed } from './feed.js';
import { whole } from './light.js';
import { make as makeSnap } from './snap-ui.js';
import { make as makeFar } from './far-ui.js';
import { make as makeApps, card as appsCard } from './apps-ui.js';
import { make as makeTipping } from './tip-ui.js';
import { NODES, ofWallet } from './snap.js';
import * as casualSide from './casual.js';
import { $, btn, copy, el, hush, hushOld, icon, option, round, seal, sealSvg, sheet, toast } from './ui.js';
import * as base from './base.js';
import { getAddress } from 'viem';
import { known, NONE, read, why } from './base.js';
import * as photo from './photo.js';
import * as auto from './auto.js';
import { start as startNames } from './names.js';
import * as profile from './profile.js';
import { named, tag } from './profile.js';
import { dress, make as makeProfile, topOf } from './profile-ui.js';
import { all, has, note, toggle } from './device.js';

const SMILES = ['🔥', '🎶', '👏', '😂', '💛', '🎧'], PAGE = 20n, SCAN = 300;
const main = $('main'), phone = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent)), wide = matchMedia('(min-width: 1000px)');
const me = () => base.wallet?.address, same = (a, b) => Boolean(a && b) && a.toLowerCase() === b.toLowerCase();
const wearing = new Set(); // pages that show one person, told when that person's profile comes in
let hidden = { posts: new Set(), people: new Set() }, view = 0, tidy = [];
const mineOn = new Map(); // post number -> the reaction this wallet has on it
const mine = (id) => mineOn.get(id) || auto.mine(id); // on Base, or one of the likes that do not ask
const photoOf = (p) => (p.photo === NONE ? '' : p.photo.slice(2));
const day = (t) => new Date(Number(t) * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const where = () => (base.chain.practice ? 'Practice post' : `Written on ${base.chain.name}`);
const linkTo = (id) => location.href.replace(/#.*$/, '') + `#/p/${id}`;
const go = (hash) => { location.hash = hash; };

// ---------- one post ----------
/** got is what attached() made of a link in these words, so that link is not shown twice. */
function words(p, got) {
  let text = clean(typeof p === 'string' ? p : p.text);
  if (got && text.endsWith(got.text)) text = text.slice(0, -got.text.length).trim();
  const draw = () => pieces(text).map((x) => (x.url ? el('a', { class: 'out', href: x.url, target: '_blank', rel: 'noopener noreferrer nofollow ugc', textContent: x.text }) : x.text));
  if (!text) return '';
  const n = el('p', { class: 'words', dir: 'auto' }, draw()), s = got?.song;
  // "Title by Artist" goes in with some links. The card under it says the same, so it is not shown twice.
  const once = () => { const name = `${s.title} by ${s.artist}`; if (!s.artist || !text.endsWith(name)) return; text = text.slice(0, -name.length).trim(); if (text) n.replaceChildren(...draw()); else n.hidden = true; };
  if (s) { once(); if (!s.artist) player.fill(s).then(once, () => {}); }
  return n;
}
/** The words, the photo and what a link turned into. With a song over the post they become one thing. */
function inside(p, got) {
  const w = words(p, got), pic = photoOf(p) && photo.canPhoto() && shot(p);
  return got?.over ? [got.over({ words: w || null, pic: pic || null })] : [w, got?.node, pic];
}
const near = new IntersectionObserver((l) => { for (const e of l) if (e.isIntersecting) { near.unobserve(e.target); e.target.start(); } }, { rootMargin: '600px' });
function shot(p) {
  const box = el('div', { class: 'shot coming', role: 'img', 'aria-label': 'Photo loading' }, icon('photo'));
  box.start = async () => {
    try {
      const { url, width, height } = await photo.load(photoOf(p));
      box.replaceWith(el('a', { class: 'shot', href: `#/photo/${p.id}`, 'aria-label': 'Open the photo' }, whole(el('img', { src: url, width, height, alt: `Photo with post No. ${p.id}` }))));
    } catch (e) {
      const gone = e.down ? el('div', { class: 'shot none' }, icon('off'), el('p', {}, el('b', { textContent: 'The ZAO took this photo down.' }), p.text ? ' The words are still there.' : ''))
        : el('div', { class: 'shot none' }, icon('photo'), el('p', { textContent: 'This photo is not loading right now.' }), btn('Try again', () => gone.replaceWith(shot(p))));
      box.replaceWith(gone);
    }
  };
  near.observe(box);
  return box;
}
function chips(p) {
  const l = p.reactions.map((n, i) => [i + 1, Number(n) + auto.extra(p.id, i)]).filter(([, n]) => n > 0);
  return l.length > 0 && el('div', { class: 'said' }, l.map(([k, n]) => {
    const on = mine(p.id) === k;
    return el('button', { type: 'button', class: on ? 'on' : '', 'aria-pressed': String(on), 'aria-label': `${SMILES[k - 1]} ${n}. ${on ? 'Take yours back' : 'React the same'}`, textContent: `${SMILES[k - 1]} ${n}`, onclick: () => react(p, on ? 0 : k) });
  }));
}
function acts(p) {
  const saved = has('saved', p.id);
  const keep = el('button', { type: 'button', class: saved ? 'on' : '', 'aria-label': saved ? 'Saved' : 'Save', onclick: () => { const on = toggle('saved', p.id); toast(on ? 'Saved on this device' : 'Not saved any more'); repaint(p.id); } }, icon('keep', saved));
  return el('div', { class: 'acts' },
    el('button', { type: 'button', class: mine(p.id) ? 'loved' : '', 'aria-label': 'React', onclick: (e) => openPicker(p, e.currentTarget) }, icon('love')),
    el('button', { type: 'button', 'aria-label': `Answer. ${p.replies} so far`, onclick: () => go(`#/write/${p.id}`) }, icon('talk'), p.replies > 0n ? String(p.replies) : ''),
    el('button', { type: 'button', 'aria-label': 'Share', onclick: () => share({ id: p.id }) }, icon('send')), keep, tipping.button(p));
}
const who = (a) => (same(a, me()) ? el('b', { textContent: 'You' }) : tag(a));
function card(p, { quote = true } = {}) {
  const key = { 'data-post': String(p.id) }, person = `#/u/${p.author}`;
  if (hidden.posts.has(String(p.id)) || hidden.people.has(p.author.toLowerCase())) return el('div', { class: 'hid', ...key }, el('span', { textContent: `This post is hidden in this app. It is still on ${base.chain.name}.` }));
  if (has('muted', p.author)) return el('div', { class: 'hid', ...key }, el('span', { textContent: 'You hid this person on this device.' }), btn('Show', () => { toggle('muted', p.author); show(); }));
  const got = attached(p.text, String(p.id)), pic = photoOf(p), parent = quote && p.replyTo > 0n && known.get(p.replyTo);
  const n = el('article', { class: 'post', ...key },
    el('a', { class: 'line', href: person, tabIndex: -1, 'aria-hidden': 'true' }, seal(p.author)),
    el('div', { class: 'body' },
      el('div', { class: 'who' }, el('a', { href: person, title: p.author }, who(p.author)), el('time', { textContent: ago(p.time).replace(' ago', ''), title: new Date(Number(p.time) * 1000).toLocaleString() }), el('a', { class: 'no', href: `#/p/${p.id}` }, icon('lock'), `On Base, No. ${p.id}`), round('more', `Menu for No. ${p.id}`, () => menu(p), 'dots')),
      parent && el('a', { class: 'quote', href: `#/p/${p.replyTo}`, 'aria-label': `Answering No. ${p.replyTo}` }, seal(parent.author), el('span', { textContent: isGone(parent) ? `No. ${p.replyTo}` : clean(parent.text) || 'A photo' })),
      ...inside(p, got), chips(p), acts(p)));
  if (chars(clean(p.text)) < 34 && !got && !pic && !parent) n.classList.add('loud');
  n.quote = quote;
  return n;
}
const isGone = (p) => hidden.posts.has(String(p.id)) || hidden.people.has(p.author.toLowerCase()) || has('muted', p.author);
/** Reads the posts being answered and this wallet's reactions, so cards can be drawn in one go. */
async function ready(posts) {
  const missing = [...new Set(posts.map((p) => p.replyTo).filter((id) => id > 0n && !known.has(id)))];
  const ids = posts.map((p) => p.id);
  await Promise.all([missing.length && read('getMany', [missing]).catch(() => {}), me() && ids.length && read('reactionsOf', [me(), ids]).then((k) => ids.forEach((id, i) => mineOn.set(id, Number(k[i])))).catch(() => {}), auto.load(ids, me())]);
  return posts;
}
function repaint(id) {
  const p = known.get(id); if (!p) return;
  for (const n of document.querySelectorAll(`[data-post="${id}"]`)) {
    if (n.matches('.post')) { const pic = $('.shot:not(.coming)', n), c = card(p, { quote: n.quote }), hole = $('.shot', c); if (pic && hole) hole.replaceWith(pic); n.replaceWith(c); }
    else if (n.matches('.main-post')) { $('.said', n)?.remove(); const s = chips(p); if (s) $('.stamp', n).before(s); $('.acts', n).replaceWith(acts(p)); }
  }
}

// ---------- reacting ----------
function openPicker(p, from) {
  const open = $('.picker'); open?.remove();
  if (open?.post === p.id) return;
  const on = mine(p.id) || 0, free = isFree(p);
  const box = el('div', { class: 'picker', role: 'group', 'aria-label': 'React' }, el('div', {}, smiles(p)), el('p', { textContent: `${on ? 'Pick another to change it, or tap yours to take it back. ' : ''}${!free ? 'Your wallet asks you to confirm. Small network fee.' : me() && auto.may(me(), p.author) ? 'No fee.' : 'No fee. Your wallet asks once.'}` }));
  box.post = p.id;
  const shut = (e) => { if (e.type === 'keydown' ? e.key === 'Escape' : !box.contains(e.target) && !from.contains(e.target)) { box.remove(); removeEventListener('pointerdown', shut); removeEventListener('keydown', shut); if (e.type === 'keydown') from.focus(); } };
  addEventListener('pointerdown', shut); addEventListener('keydown', shut);
  from.closest('.acts').before(box); $('button', box).focus({ preventScroll: true });
}
const isFree = (p) => auto.works() && auto.mode() !== 'base' && !mineOn.get(p.id);
const smiles = (p) => SMILES.map((s, i) => { const on = mine(p.id) === i + 1; return el('button', { type: 'button', class: on ? 'on' : '', 'aria-pressed': String(on), 'aria-label': `React ${s}`, textContent: s, onclick: () => react(p, on ? 0 : i + 1) }); });
let busy = false;
async function react(p, kind) {
  $('.picker')?.remove();
  if (me() && mineOn.has(p.id) && isFree(p) && auto.may(me(), p.author)) return keep(p, kind).catch((e) => { console.error(e); toast('Not done', why(e)); });
  if (busy) return toast('One thing at a time', 'Finish the one in your wallet first.');
  busy = true;
  try {
    if (!me() && !(await connect())) return;
    if (!mineOn.has(p.id)) await ready([p]);
    if (isFree(p) && (await likeFree(p, kind))) return;
    if (auto.mine(p.id)) return toast('Likes are set to Base now', 'This one was made without asking. Change that under Your wallet, Likes.');
    toast('Waiting for your wallet', `Open it and confirm ${kind ? `the ${SMILES[kind - 1]}` : 'taking yours back'}. Small network fee.`, { busy: true });
    await base.write('react', [p.id, BigInt(kind)], 'Reacted', () => toast(base.chain.practice ? 'Writing it' : `Writing it on ${base.chain.name}`, '', { busy: true }));
    mineOn.set(p.id, kind); await read('get', [p.id]); repaint(p.id); paintQuick();
    toast(kind ? `${SMILES[kind - 1]} It counts` : 'Taken back');
  } catch (e) { console.error(e); toast('Not done', why(e)); } finally { busy = false; }
}
/** A like that does not open the wallet, or only the first time for this person. Gives false when it should go on Base instead. */
async function likeFree(p, kind) {
  if (!auto.may(me(), p.author)) {
    const name = same(p.author, me()) ? 'your own posts' : named(p.author);
    const pick = auto.mode() === 'all' ? auto.EVERYONE : await sheet('Like without asking', (close) => [
      el('h2', { textContent: 'Like without asking each time?' }), el('p', { textContent: 'Your wallet signs once, for free. This device can then like for you. It cannot post or pay.' }),
      option('face', `Yes, for ${name}`, 'Asks again when you like someone new', () => close(p.author)),
      option('check', 'Yes, for everyone', 'Lasts 90 days on this device', () => close(auto.EVERYONE)),
      option('link', 'No, write this one on Base', 'Your wallet confirms it. Small network fee', () => close('base'))]);
    if (!pick) return true;
    if (pick === 'base') return false;
    toast('Waiting for your wallet', 'Read it, then sign. It is free.', { busy: true });
    await auto.approve(me(), pick);
    if (pick === auto.EVERYONE) note('likes', 'all');
    hush();
  }
  await keep(p, kind);
  return true;
}
const sending = new Map(); // wallet and post -> { want, saved }
/** Shows a free like at once and sends it. A change of mind while one is on its way goes next, and only the last one counts. */
async function keep(p, kind) {
  const who = me(), key = `${who} ${p.id}`, on = sending.get(key), show = (k) => { if (!same(me(), who)) return; auto.show(p.id, k); repaint(p.id); paintQuick(); };
  const job = on ?? { saved: auto.mine(p.id) }; job.want = kind; show(kind);
  if (on) return;
  sending.set(key, job);
  try { do { const k = job.want; await auto.like(who, p.id, k); job.saved = k; } while (job.want !== job.saved); }
  catch (e) { show(job.saved); throw e; } finally { sending.delete(key); }
}
const LIKES = { ask: 'Asks once for each new person', all: 'Asks once for everyone', base: 'Each one is written on Base' };
const likes = () => sheet('Likes', (close) => [el('h2', { textContent: 'Likes' }), el('p', { textContent: `Now: ${LIKES[auto.mode()].toLowerCase()}.` }), ...[['ask', 'face', 'Ask once for each new person', 'After that, liking them is one tap. No fee'], ['all', 'check', 'Ask once for everyone', 'Your wallet signs once, for 90 days. No fee'], ['base', 'link', 'Write each like on Base', 'Your wallet confirms every one. Small network fee']].map(([k, i, t, small]) => option(i, t, small, async () => {
  close();
  try { if (k !== 'all') await auto.stop(me()); note('likes', k); toast('Saved', LIKES[k]); show(); } catch (e) { console.error(e); toast('Not changed', why(e)); }
}))]);

// ---------- sheets ----------
async function connect(e) {
  const w = await pickWallet(); if (w && e?.type) people.welcome(); // only after someone pressed Connect, never in the middle of a post or a like
  return w;
}
async function pickWallet() {
  const l = base.choices();
  const kit = (key, name, small) => {
    const b = el('button', { type: 'button', class: 'pick', disabled: true, onclick: () => ready && close(ready) }, el('span', { class: 'w', textContent: name[0] }), el('span', {}, name, el('small', { textContent: 'Getting ready' })));
    let ready, close; const say = (t) => { $('small', b).textContent = t; };
    base.kit(key).then((w) => { ready = w; b.disabled = false; say(small); }, (e) => { console.error(e); say('Not available right now'); });
    return (c) => { close = c; return b; };
  };
  const kits = base.chain.practice ? [] : [kit('base-account', 'Base Account', 'Your face, finger or passkey. No app needed'), phone && !l.length && kit('metamask-app', 'MetaMask', 'Opens the app to sign, then comes back')].filter(Boolean);
  const w = l.length === 1 && !kits.length ? l[0] : await sheet('Connect a wallet', (close) => [
    el('h2', { textContent: 'Choose your wallet' }), el('p', { textContent: 'It signs your posts. Zocial never sees your key.' }),
    ...l.map((x) => el('button', { type: 'button', class: 'pick', onclick: () => close(x) }, el('span', { class: 'w', textContent: x.name[0] }), x.name)), ...kits.map((k) => k(close)),
  ]);
  if (!w) return null;
  try { return await base.use(w); } catch (e) { toast('Not connected', e?.code === 4001 ? 'You can try again any time.' : why(e)); return null; }
}
const account = () => (me() ? sheet('Your wallet', (close) => [
  el('div', { class: 'self' }, seal(me()), el('div', {}, el('h2', {}, tag(me())), el('p', { textContent: `Connected on ${base.chain.name}` }))),
  option('home', 'Your posts', 'Your page, as others see it', () => { close(); go(`#/u/${me()}`); }),
  profile.works() && option('pen', 'Edit your profile', 'Your picture, name and a few words', () => { close(); go('#/me'); }),
  tipping.works() && option('send', 'Your tips', 'Choose where they go', () => { close(); go('#/split'); }),
  auto.works() && option('face', 'Likes', LIKES[auto.mode()], () => { close(); likes(); }),
  option('link', 'Copy address', 'The full address of this wallet', () => { copy(me(), 'Address copied'); close(); }),
  option('out', 'Disconnect', `Your posts stay on ${base.chain.name}`, () => { close(); base.leave(); }),
]) : connect());
const menu = (p) => sheet(`Post No. ${p.id}`, (close) => [
  option('link', 'Copy link', `To post No. ${p.id}`, () => { close(); copy(linkTo(p.id), 'Link copied'); }),
  base.chain.scan && option('check', 'Check it', 'See the record on Basescan', async () => { const u = await base.recordOf(p); close(); open(u, '_blank', 'noopener'); }),
  !same(p.author, me()) && option('hide', has('muted', p.author) ? 'Show this person again' : 'Hide this person', 'Only for you, on this device', () => { close(); toggle('muted', p.author); show(); }),
  photo.canPhoto() && option('flag', 'Report', `Tell The ZAO. We can hide it here, but not remove it from ${base.chain.name}`, () => { close(); report(p); }),
]);
const REASONS = [['illegal', 'Against the law'], ['private', 'Shares someone’s private life'], ['hate', 'Hate or threats'], ['spam', 'Spam or a scam'], ['stolen', 'Someone else’s work']];
/** send(reason) sends it. Only the post and the reason go, not who sent it. */
const reportOn = (send, kept = 'We only keep the post number and the reason, not who sent it.') => sheet('Report', (close) => [el('h2', { textContent: 'What is wrong with it?' }), el('p', { textContent: kept }), ...REASONS.map(([k, t]) => option('flag', t, '', async () => {
  close(); let ok = false; try { ok = (await send(k)) !== false; } catch (e) { console.warn(e); }
  toast(ok ? 'Thank you. The ZAO will look at it' : 'That did not send', ok ? '' : 'Try again in a moment.');
}))]);
const report = (p) => reportOn(async (reason) => (await fetch(`${base.cfg.api}/report`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ post: Number(p.id), reason }) })).ok);
/** what: a post on Base { id }, casual words { words, casual }, or something from elsewhere { words, url, more }. */
function share(what) {
  const other = what.casual || what.url, p = other ? null : known.get(what.id), text = other ? what.words : p && !isGone(p) ? p.text : '', url = what.url ?? (what.casual ? location.href.replace(/#.*$/, '') + '#/casual' : linkTo(what.id));
  return sheet('Share', (close) => [el('h2', { textContent: 'Share it' }), el('div', { class: 'what' }, other ? icon('talk') : el('span', { class: 'n', textContent: String(what.id) }), el('p', { dir: 'auto', textContent: forPicture(text).slice(0, 110) || 'A photo' })),
    el('p', { textContent: what.casual ? 'Copies you share stay out there, even if you delete the post here.' : 'It opens there with your words and a link back. You press post.' }),
    el('div', { class: 'outs2' }, outward(text, url).map((o) => el('a', { href: o.href, target: '_blank', rel: 'noopener noreferrer', onclick: () => close() }, el('img', { src: `share-${o.name.toLowerCase()}.svg`, alt: '', width: 28, height: 28 }), o.name))),
    option('link', 'Copy the link', '', () => { close(); copy(url, 'Link copied'); }),
    navigator.share && option('send', 'More ways to share', 'Anything on this device that can share', async () => { close(); try { await navigator.share({ title: other ? 'Zocial' : `Zocial No. ${what.id}`, url }); } catch { /* closed */ } }), ...(what.more?.(close) ?? [])]);
}

// ---------- the app on your device ----------
let offer = null; // the browser's own install question, when it has one
const canGet = () => !matchMedia('(display-mode: standalone)').matches && !navigator.standalone && !(phone && window.ethereum);
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); offer = e; });
addEventListener('appinstalled', () => { offer = null; toast('Zocial is on your device', 'Open it like any other app.'); show(); });
async function getApp() {
  if (offer) { const o = offer; offer = null; return o.prompt(); }
  const ios = phone && !/Android/i.test(navigator.userAgent);
  const steps = ios ? ['Tap the Share button of your browser.', 'Choose Add to Home Screen.', 'Tap Add.'] : phone ? ['Open the menu of your browser, the three dots.', 'Choose Install app, or Add to Home screen.'] : ['In Chrome or Edge, press the install icon at the right end of the address bar.', 'In Safari on a Mac, open File, then Add to Dock.'];
  await sheet('Get the app', () => [el('h2', { textContent: 'Get the Zocial app' }), el('p', { textContent: 'It opens in its own window, with its own icon. No app store.' }), el('ol', { class: 'steps' }, steps.map((t) => el('li', { textContent: t })))]);
}
const appCard = () => !wide.matches && canGet() && !note('noapp') && el('div', { class: 'getcard' }, el('img', { src: 'icon-192.png', alt: '', width: 40, height: 40 }), el('span', {}, el('b', { textContent: 'Zocial is an app too' }), 'Put it on your home screen'), btn('Get it', getApp, 'gold'), round('shut', 'Not now', (e) => { note('noapp', '1'); e.currentTarget.closest('.getcard').remove(); }));

// ---------- frame ----------
const bones = (n = 4) => [el('p', { class: 'sr', role: 'status', textContent: `Reading from ${base.chain.name}` }), ...Array.from({ length: n }, (_, k) => el('div', { class: 'post bone' }, el('span', { class: 'seal' }), el('div', { class: 'body' }, el('i'), el('i'), el('i'), k === 1 && el('i', { class: 'p' }))))];
const none = (title, text, button, art) => el('section', { class: 'none-yet' }, art && el('div', { class: 'art' }, sealSvg(art, true)), el('h2', { textContent: title }), el('p', { textContent: text }), button);
const broken = (e, again) => { console.error(e); return none(`${base.chain.name} is not answering right now.`, 'The posts are safe. This page could not read them. Try again in a moment.', btn('Try again', again, 'white')); };
const back = () => (history.length > 1 ? history.back() : go('#/'));
const head = (title, ...right) => el('header', { class: 'top' }, el('div', { class: 'bar' }, round('back', 'Back', back), el('h1', { textContent: title }), right));
const light = () => document.documentElement.dataset.theme === 'light';
/** Dark or light, kept on this device. */
function dressPage(v) { document.documentElement.dataset.theme = v === 'light' ? 'light' : 'dark'; $('meta[name=theme-color]')?.setAttribute('content', light() ? '#eff1f3' : '#0b0c0d'); for (const b of document.querySelectorAll('.theme')) { b.replaceChildren(icon(light() ? 'moon' : 'sun')); b.setAttribute('aria-label', light() ? 'Dark look' : 'Light look'); } }
const themeButton = () => round(light() ? 'moon' : 'sun', light() ? 'Dark look' : 'Light look', () => { note('theme', light() ? 'dark' : 'light'); dressPage(note('theme')); }, 'theme');
dressPage(note('theme'));
/** The line that opens the writing page. */
const composer = () => me() && el('a', { class: 'inline', href: '#/write' }, seal(me()), el('span', { class: 'sayit', textContent: 'Say something that stays' }), el('em'), icon('photo'), icon('song'));
const logo = () => el('a', { class: 'logo', href: '#/' }, el('img', { src: 'zao-logo.png', alt: 'The ZAO', width: 36, height: 36 }), 'Zocial');
let fresh = false; // someone answered you
const FULL = ['write', 'done', 'photo', 'small', 'story', 'tip', 'split', 'me', 'snapwrite', 'snapon', 'farwrite']; // pages that take the whole screen
function frame(r) {
  const small = ['casual', 'small', 'story', 'friends'].includes(r.page), sn = ['snap', 'cast', 'snapwrite', 'snapon'].includes(r.page), sky = ['bsky', 'bskypost'].includes(r.page), far = ['far', 'fcast', 'farwrite'].includes(r.page), pen = sn ? '#/snapwrite' : far ? '#/farwrite' : small ? '#/small' : '#/write', homeAt = sn ? '#/snap' : far ? '#/far' : sky ? '#/bsky' : small ? '#/casual' : '#/';
  const on = { latest: 'home', following: 'home', music: 'home', people: 'home', battles: 'home', base: 'home', casual: 'home', snap: 'home', far: 'home', bsky: 'home', apps: 'apps', app: 'apps', appsvs: 'apps', find: 'find', saved: 'keep', answers: 'bell' }[r.page] ?? (r.page === 'person' && same(r.address, me()) ? 'me' : '');
  const full = FULL.includes(r.page);
  document.body.className = full ? '' : `app${on === 'home' ? ' home' : ''}${r.page === 'post' ? ' has-answer' : ''}`;
  document.body.classList.toggle('casual', small); document.body.classList.toggle('snap', sn); document.body.classList.toggle('bsky', sky); document.body.classList.toggle('far', far); document.body.classList.toggle('vs', r.page === 'appsvs'); player.tune.paint();
  main.className = '';
  for (const q of ['.side', '.aside', '.dock']) $(q).hidden = full;
  const item = (k, label, href) => el('a', { href, class: k === on ? 'on' : '', 'aria-current': k === on ? 'page' : null }, icon(k), el('span', { class: 'lab', textContent: label }), k === 'bell' && fresh ? el('span', { class: 'sr', textContent: ', new' }) : '', k === 'bell' && fresh && el('span', { class: 'news' }));
  const get = canGet() && el('button', { type: 'button', class: 'getit', onclick: getApp }, icon('get'), el('span', { class: 'lab', textContent: 'Get the app' }));
  $('.side').replaceChildren(logo(), item('home', 'Home', homeAt), item('find', 'Find', '#/find'), item('bell', 'Answers to you', '#/answers'), item('keep', 'Saved', '#/saved'), item('apps', 'Apps', '#/apps'),
    me() ? el('a', { class: 'btn gold', href: pen, 'aria-label': 'Write' }, icon('pen'), el('span', { textContent: 'Write' })) : el('button', { type: 'button', class: 'btn gold', onclick: connect }, icon('face'), el('span', { textContent: 'Connect wallet' })), get || '', el('div', { class: 'low' },
    me() ? el('button', { type: 'button', class: 'meb', onclick: account }, seal(me()), el('span', {}, tag(me()), el('small', { textContent: 'Your wallet' }))) : '', themeButton()));
  const tab = (k, label, href, c = '') => el('a', { href, 'aria-label': label, class: `${c}${k === on ? ' on' : ''}`, 'aria-current': k === on ? 'page' : null }, icon(k));
  $('.dock').replaceChildren(tab('home', 'Home', homeAt), tab('find', 'Find', '#/find'), tab('plus', 'Write', pen, 'new'), tab('keep', 'Saved', '#/saved'),
    me() ? el('a', { href: `#/u/${me()}`, 'aria-label': 'You', class: on === 'me' ? 'on' : '' }, seal(me())) : el('button', { type: 'button', 'aria-label': 'Connect wallet', onclick: connect }, icon('face')));
  if (!full && wide.matches) paintAside(r);
}
/** under: what goes between the bar and the kinds, such as the row of faces. */
function tabs(on, under = '') {
  return el('div', { class: 'heads' }, el('header', { class: 'top' },
    el('div', { class: 'bar' }, logo(), el('div', { class: 'right' }, themeButton(), el('a', { class: 'icon', href: '#/find', 'aria-label': 'Find' }, icon('find')), me() ? el('a', { class: `icon${fresh ? ' dot' : ''}`, href: '#/answers', 'aria-label': fresh ? 'Answers to you, new' : 'Answers to you' }, icon('bell')) : btn('Connect', connect, 'gold')))), casual.modes(on === 'base' ? 'base' : 'home'),
    on !== 'base' && el('nav', { class: 'kinds', 'aria-label': 'What to show' }, KINDS.map(([k, t, h]) => el('a', { href: h, class: k === on ? 'on' : '', 'aria-current': k === on ? 'page' : null, textContent: t }))), under);
}
/** A list that grows. next() gives the next posts and says when it is finished. */
async function list(box, next, stale, { empty, opts } = {}) {
  box.replaceChildren(...bones());
  const more = el('div', { class: 'older' }, btn('Older posts', () => step()));
  let any = false;
  const step = async () => {
    const b = $('button', more); b.disabled = true;
    try {
      const { posts, end } = await next(); await ready(posts); if (stale()) return;
      if (!any) box.replaceChildren();
      more.remove(); any ||= posts.length > 0; box.append(...posts.map((p) => card(p, opts)));
      if (!end) box.append(more); else if (!any && empty) box.append(empty());
    } catch (e) { if (stale()) return; if (any) { toast('Could not read more', 'Try again in a moment.'); console.error(e); } else box.replaceChildren(broken(e, () => list(box, next, stale, { empty, opts }))); }
    b.disabled = false;
  };
  await step();
}
const pager = (f, page = PAGE) => { let skip = 0n; return async () => { const posts = await read(...f(skip, page)); skip += BigInt(posts.length); return { posts, end: posts.length < Number(page) }; }; };
/** The newest few hundred posts, for search, music and most answered. Kept for a minute. */
let scan = null;
function recent() {
  if (!scan || Date.now() - scan.at > 60_000) {
    const at = Date.now();
    const got = (async () => { const total = await read('count'), jobs = []; for (let top = total, i = 0; top > 0n && i < SCAN / 50; top -= 50n, i++) jobs.push(read('latest', [top + 1n, 50n])); return { total, posts: (await Promise.all(jobs)).flat() }; })();
    scan = { at, got }; got.catch(() => { scan = null; });
  }
  return scan.got;
}
const some = ({ total }) => total > SCAN && el('p', { class: 'hint', textContent: `From the newest ${SCAN} posts.` });
const rank = (p) => el('a', { class: 'rank', href: `#/p/${p.id}` }, seal(p.author), el('span', {}, el('p', { textContent: clean(p.text) || 'A photo' }), el('small', { textContent: `No. ${p.id}` })), el('span', { class: 'c' }, String(p.replies), el('small', { textContent: p.replies === 1n ? 'answer' : 'answers' })));
const top = (posts, n) => posts.filter((p) => p.replies > 0n && !isGone(p)).sort((a, b) => Number(b.replies - a.replies) || Number(b.id - a.id)).slice(0, n);
const lucky = () => el('button', { type: 'button', class: 'lucky', onclick: async () => { try { const n = Number(await read('count')); if (n) go(`#/p/${1 + Math.floor(Math.random() * n)}`); else toast('No posts yet'); } catch (e) { toast('Not now', why(e)); } } }, el('b', {}, 'Open a post', el('br'), 'from the past'), icon('dice'));
function searchBox(value = '') {
  const i = el('input', { type: 'search', value, placeholder: 'Words, names or a number', 'aria-label': 'Words, names, a wallet or a number', enterKeyHint: 'search' });
  return el('form', { class: 'find', role: 'search', onsubmit: (e) => { e.preventDefault(); search(i.value.trim()); } }, icon('find'), i);
}
let looking = '';
function search(q) {
  if (/^(no\.?\s*)?[1-9]\d{0,8}$/i.test(q)) return go(`#/p/${q.replace(/\D/g, '')}`);
  if (/^0x[0-9a-f]{40}$/i.test(q)) return go(`#/u/${q}`);
  looking = q; route(location.hash).page === 'find' ? show() : go('#/find');
}
async function paintAside(r) {
  const a = $('.aside'), here = view; let has = false; if (['latest', 'music', 'people', 'battles'].includes(r.page)) { if ($('.stage', a)) return; const box = el('div'); a.replaceChildren(searchBox(), box); has = await feed.aside(box); if (here !== view) return; }
  if (!has) a.replaceChildren(...(r.page === 'find' ? [] : [searchBox(), lucky()]));
  if (!base.cfg.address || r.page === 'find') return;
  try { const s = await recent(), l = top(s.posts, 3); if (l.length && a.childElementCount === 2 && here === view) a.append(el('section', { class: 'mostly' }, el('h2', { class: 'h', textContent: 'Most answered' }), some(s) || '', ...l.map(rank))); } catch { /* the feed says it */ }
}

const casual = makeCasual({ main, go, me, connect, logo, none, share, words, why, report: reportOn, show: () => show(), hidden: (who) => hidden.people.has(who) || has('muted', who) });
const tipping = makeTipping({ base, me, connect, go, back: () => back(), named: profile.called, proof: profile.proof, wearing, why, tidy, faceOf: async (a) => {
  const p = profile.of(a) ?? (profile.works() ? (await profile.mine(a).catch(() => null))?.profile : null), far = base.chain.practice && !base.cfg.real ? null : await ofWallet(a).catch(() => null);
  const face = p?.face ? (await photo.load(p.face).catch(() => null))?.url : ''; return p || far ? { handle: far?.handle ?? '', face: face || far?.face || '' } : null;
} });
const people = makeProfile({ main, go, me, connect: () => connect(), none, why, same });
const feed = makeFeed({ main, rail: casual.rail, composer, snap: () => snapSide, go, me, card, ready, share, none, tabs, isGone, hidden, broken: (e, again) => broken(e, again), bones: (n) => bones(n), show: () => show() });
const snapSide = makeSnap({ main, go, me, connect, logo, none, why, modes: casual.modes, says: casual.says, back: () => back(), show: () => show(), face: feed.face, cast: feed.cast, look: feed.look, hidden: feed.hidden });
const farSide = makeFar({ main, go, logo, none, modes: casual.modes, says: casual.says, back: () => back(), show: () => show(), cast: feed.cast, look: feed.look, hidden: feed.hidden, snap: () => snapSide });
const appsSide = makeApps({ main, go, head, none, share, show: () => show() });
const bskySide = makeBsky({ main, go, logo, none, modes: casual.modes, says: casual.says, back: () => back(), show: () => show(), sky: feed.sky, look: feed.look, hidden: feed.skyHidden });
player.onSay((post) => go(`#/write/${post}`));
player.onHome((s) => go(s.post ? `#/p/${s.post}` : '#/music'));

// ---------- pages ----------
const pages = {
  latest: (r, stale) => feed.page(r, stale), music: (r, stale) => feed.page(r, stale), people: (r, stale) => feed.page(r, stale), battles: (r, stale) => feed.page(r, stale),
  async base(r, stale) {
    const box = el('section'), pill = el('div', { class: 'fresh', hidden: true }, btn('', () => { scrollTo(0, 0); show(); }, 'gold'));
    const inline = composer();
    casualSide.setMode('base');
    main.replaceChildren(...[tabs('base'), casual.says('Public, and there for good.', 'Written on Base for a small network fee. Nobody can delete it, not even you.'), appCard(), pill, inline, box].filter(Boolean));
    feed.centre();
    let next = 0n, seen = null;
    await list(box, async () => { if (next === 1n) return { posts: [], end: true }; const posts = await read('latest', [next, PAGE]); if (posts.length) { next = posts.at(-1).id; seen ??= posts[0].id; } return { posts, end: posts.length < Number(PAGE) || next === 1n }; }, stale,
      { empty: () => none('No posts yet. Yours can be No. 1.', 'Write a few words. They stay for ever.', btn('Write the first one', () => go('#/write'), 'gold'), '0x' + '4'.repeat(40)) });
    if (stale()) return;
    if (inline) $('em', inline).textContent = `No. ${(seen ?? 0n) + 1n}`;
    const look = setInterval(async () => { if (document.hidden) return; const n = await read('count').catch(() => null); if (n === null || stale() || n <= (seen ?? 0n)) return; const k = n - (seen ?? 0n); $('button', pill).textContent = k === 1n ? '1 new post' : `${k} new posts`; pill.hidden = false; }, 20_000);
    tidy.push(() => clearInterval(look));
  },
  async following(r, stale) {
    const box = el('section'), l = all('following').slice(0, 40);
    main.replaceChildren(tabs('following'), box);
    if (!l.length) return box.append(none('Follow someone to fill this page.', 'Who you follow is kept on this device only. Nobody else can see it.', btn('Find people', () => go('#/find'), 'gold'), '0x' + '7'.repeat(40)));
    let pool = null;
    await list(box, async () => { pool ??= (await Promise.all(l.map((a) => read('byAuthor', [a, 0n, 50n])))).flat().sort((a, b) => Number(b.id - a.id)); return { posts: pool.splice(0, 20), end: !pool.length }; }, stale, { empty: () => none('Nothing from them yet.', 'When someone you follow writes, it shows here.') });
  },
  async post(r, stale) {
    const dots = el('span'), box = el('section', { class: 'thread' }), top = el('div'); main.replaceChildren(head(`No. ${r.id}`, dots), top, box); top.replaceChildren(...bones(1));
    try {
      if (r.id > (await read('count'))) { if (!stale()) top.replaceChildren(none(`There is no No. ${r.id} yet.`, 'It could be yours.', btn('Write something', () => go('#/write'), 'gold'))); return; }
      const p = await read('get', [r.id]); await ready([p]); if (stale()) return;
      if (isGone(p)) return top.replaceChildren(card(p));
      const got = attached(p.text, String(p.id)), parent = p.replyTo > 0n && known.get(p.replyTo), check = base.chain.scan && el('a', { href: `${base.chain.scan}/block/${p.blockNumber}`, target: '_blank', rel: 'noopener', textContent: 'Check it' });
      if (check) base.recordOf(p).then((u) => { check.href = u; });
      dots.replaceWith(round('more', 'More', () => menu(p)));
      top.replaceChildren(el('article', { class: 'main-post', 'data-post': String(p.id) },
        el('a', { class: 'who', href: `#/u/${p.author}` }, seal(p.author), el('span', {}, who(p.author), el('time', { textContent: ago(p.time), title: new Date(Number(p.time) * 1000).toLocaleString() }))),
        parent && el('a', { class: 'quote', href: `#/p/${p.replyTo}` }, seal(parent.author), el('span', { textContent: isGone(parent) ? `No. ${p.replyTo}` : clean(parent.text) || 'A photo' })),
        ...inside(p, got), chips(p),
        el('p', { class: 'stamp' }, `${where()}, ${day(p.time)}. `, check), acts(p)));
      tipping.got(p).then((t) => { if (t && !stale()) $('.main-post .stamp').before(el('p', { class: 'tipped', textContent: t })); });
      main.append(el('div', { class: 'answer' }, el('div', { class: 'quick', role: 'group', 'aria-label': 'React' }, smiles(p)), el('a', { class: 'ask', href: `#/write/${p.id}` }, me() && seal(me()), el('span', { class: 'askbox', textContent: `Answer No. ${p.id}` }))));
      quickFor = p;
      await list(box, pager((skip, n) => ['repliesTo', [p.id, skip, n]]), stale, { opts: { quote: false } });
      const more = $('.older button', box); if (more) more.textContent = 'More answers';
    } catch (e) { if (!stale()) top.replaceChildren(broken(e, show)); }
  },
  async person(r, stale) {
    const a = r.address, own = same(a, me()), facts = el('div', { class: 'facts' }), year = el('div', { class: 'year' }), box = el('section');
    const follow = () => { const on = has('following', a); return btn(on ? 'Following' : 'Follow', (e) => { const now = toggle('following', a); e.currentTarget.replaceWith(follow()); toast(now ? 'Following' : 'Not following any more', 'Kept on this device only.'); }, on ? '' : 'white'); };
    const bar = el('nav', { class: 'tabs', 'aria-label': 'Their posts' });
    const menu2 = () => sheet('This wallet', (close) => [own && profile.works() && option('pen', 'Edit your profile', '', () => { close(); go('#/me'); }), option('link', 'Copy link', 'To this page', () => { close(); copy(location.href, 'Link copied'); }), option('link', 'Copy address', a, () => { close(); copy(a, 'Address copied'); }), !own && option('hide', has('muted', a) ? 'Show this person again' : 'Hide this person', 'Only for you, on this device', () => { close(); toggle('muted', a); show(); }),
      !own && profile.of(a) && option('flag', 'Report this profile', 'The picture, the name or the words', () => { close(); reportOn((reason) => profile.report(a, reason), 'We only keep the wallet and the reason, not who sent it.'); })]);
    const edit = own && profile.works() && btn(profile.of(a) ? 'Edit profile' : 'Set up your profile', () => go('#/me'), 'white');
    const top = topOf(a, [own ? edit || btn('Wallet', account, 'white') : follow(), !own && tipping.works() && el('a', { class: 'tipbtn', href: `#/tip/${a}`, textContent: 'Tip' })], [round('back', 'Back', back, 'l'), round('more', 'More', menu2, 'r')]), pinned = el('section', { class: 'pinned' });
    $('.id', top).append(facts, year); main.replaceChildren(top, pinned, bar, box);
    const wear = () => {
      const p = has('muted', a) ? null : profile.of(a); dress(top, a, p); if (edit) edit.textContent = p ? 'Edit profile' : 'Set up your profile';
      if (!p?.pin) return pinned.replaceChildren();
      const id = BigInt(p.pin); read('get', [id]).then(async (q) => { if (stale() || !same(q.author, a)) return; await ready([q]); if (!stale() && profile.of(a)?.pin === p.pin) pinned.replaceChildren(el('p', { class: 'pinl' }, icon('keep', true), 'Kept on top'), card(q)); }).catch(() => {});
    };
    wear(); const heard = (k) => { if (same(k, a) && !stale()) { wear(); document.title = `${named(a)} | Zocial`; } }; wearing.add(heard); tidy.push(() => wearing.delete(heard));
    box.replaceChildren(...bones(2));
    try {
      const total = Number(await read('countBy', [a])), jobs = [];
      for (let s = 0; s < Math.min(total, 500); s += 50) jobs.push(read('byAuthor', [a, BigInt(s), 50n]));
      const [posts, first] = await Promise.all([Promise.all(jobs).then((x) => x.flat()), total > 500 ? read('byAuthor', [a, BigInt(total - 1), 1n]).then((x) => x[0]) : null]);
      if (stale()) return;
      const got = posts.reduce((n, p) => n + Number(p.replies), 0), one = first ?? posts.at(-1);
      const fact = (b, t) => el('div', {}, el('b', { textContent: b }), el('span', { textContent: t }));
      facts.replaceChildren(fact(String(total), total === 1 ? 'post' : 'posts'), one ? fact(`No. ${one.id}`, 'first post') : '', fact(`${got}${total > 500 ? '+' : ''}`, got === 1 ? 'answer received' : 'answers received'));
      if (total) year.replaceChildren(el('p', {}, el('span', { textContent: own ? 'Days you wrote' : 'Days they wrote' }), el('span', { textContent: 'Last 15 weeks' })), days(posts));
      const song = (p) => songOf(p.text), kinds = [['Posts', (p) => p.replyTo === 0n], ['Answers', (p) => p.replyTo > 0n], ['Music', song]];
      const pick = async (k) => {
        const pool = posts.filter(kinds[k][1]), mine = ++picked; bar.replaceChildren(...kinds.map(([t], i) => el('button', { type: 'button', class: i === k ? 'on' : '', 'aria-pressed': String(i === k), textContent: t, onclick: () => pick(i) })));
        await list(box, async () => ({ posts: pool.splice(0, 20), end: !pool.length }), () => stale() || mine !== picked, { empty: () => none(['No posts yet.', 'No answers yet.', 'No songs yet.'][k], own ? 'When you write one, it shows here.' : 'When they write one, it shows here.') });
      };
      let picked = 0; await pick(0);
    } catch (e) { if (!stale()) box.replaceChildren(broken(e, show)); }
  },
  async find(r, stale) {
    const box = el('section'), q = looking; main.replaceChildren(el('header', { class: 'top' }, el('div', { class: 'bar' }, el('h1', { textContent: 'Find' }))), searchBox(q), box);
    if (!q) box.append(appsCard(), lucky());
    const rest = el('section'), folk = el('section'); box.append(folk, rest);
    if (q) profile.search(q).then((l) => { const go2 = l.filter((a) => !hidden.people.has(a) && !has('muted', a)); if (!stale() && go2.length) folk.replaceChildren(el('h2', { class: 'h', textContent: 'People' }), el('div', { class: 'faces' }, go2.map((a) => el('a', { href: `#/u/${a}` }, seal(a), tag(a))))); }).catch(() => {}); rest.replaceChildren(...bones(2));
    try {
      const s = await recent(); if (stale()) return;
      if (q) {
        const pool = s.posts.filter((p) => !isGone(p) && clean(p.text).toLowerCase().includes(q.toLowerCase()));
        rest.before(el('div', { class: 'hid' }, el('span', { textContent: `Posts with “${q.slice(0, 40)}”${s.total > SCAN ? `, from the newest ${SCAN}` : ''}` }), btn('Clear', () => { looking = ''; show(); })));
        return list(rest, async () => ({ posts: pool.splice(0, 20), end: !pool.length }), stale, { empty: () => none('Nothing with those words.', 'Try another word, a wallet address or a post number.') });
      }
      // New here: every post they ever wrote is among the newest ones.
      const by = new Map(); for (const p of s.posts) by.set(p.author, (by.get(p.author) ?? 0) + 1);
      const people = [...by.keys()].filter((a) => !hidden.people.has(a.toLowerCase()) && !has('muted', a) && !same(a, me())).slice(0, 12);
      const counts = s.total > SCAN ? await Promise.all(people.map((a) => read('countBy', [a]))) : people.map((a) => BigInt(by.get(a)));
      if (stale()) return;
      const fresh = people.filter((a, i) => counts[i] === BigInt(by.get(a))), t = top(s.posts, 10);
      rest.replaceChildren(...(fresh.length ? [el('h2', { class: 'h', textContent: 'New here' }), el('div', { class: 'faces' }, fresh.map((a) => el('a', { href: `#/u/${a}` }, seal(a), tag(a))))] : []), ...(t.length ? [el('h2', { class: 'h', textContent: 'Most answered' }), some(s) || '', ...t.map(rank)] : []));
      if (!rest.childElementCount) rest.append(none('Nobody here yet.', 'The first posts will show here.'));
    } catch (e) { if (!stale()) rest.replaceChildren(broken(e, show)); }
  },
  async saved(r, stale) {
    const box = el('section'), ids = all('saved').filter((x) => /^[1-9]\d{0,8}$/.test(x)).map(BigInt);
    const far = el('section', { class: 'list2' }), some2 = ids.length || all('saved').some((x) => x.startsWith('c:')); main.replaceChildren(head('Saved'), ...(some2 ? [el('p', { class: 'hint', textContent: 'Kept on this device only. Nobody else sees it.' })] : []), box, far);
    feed.saved(stale).then((l) => { if (!stale()) { far.append(...l); feed.look(); } });
    if (!ids.length && some2) return;
    if (!ids.length) return box.append(none('Nothing saved yet.', 'Tap the bookmark under a post to keep it here. It stays on this device and nobody else sees it.', btn('See the latest', () => go('#/'), 'white')));
    await list(box, async () => { const total = await read('count'), l = ids.splice(0, 20).filter((id) => id <= total); return { posts: l.length ? await read('getMany', [l]) : [], end: !ids.length }; }, stale);
  },
  async answers(r, stale) {
    const box = el('section'); main.replaceChildren(head('Answers to you'), box);
    if (!me()) return box.append(none('Connect to see your answers.', 'When someone answers one of your posts, it shows here.', btn('Connect wallet', connect, 'gold')));
    box.replaceChildren(...bones(3));
    try {
      const l = await answers(); if (stale()) return;
      const last = Number(note('heard.' + me().toLowerCase()) || 0);
      box.replaceChildren(...l.map((p) => el('a', { class: `ans${Number(p.id) > last ? ' new' : ''}`, href: `#/p/${p.id}` }, seal(p.author), el('div', {}, el('small', { textContent: `${named(p.author)} answered your No. ${p.replyTo}, ${ago(p.time)}` }), el('p', { class: 'words', dir: 'auto', textContent: clean(p.text) || 'A photo' }), Number(p.id) > last && el('span', { class: 'sr', textContent: 'New' })))));
      if (!l.length) box.append(none('No answers yet.', 'When someone answers one of your posts, it shows here.', btn('Write something', () => go('#/write'), 'gold')));
      else note('heard.' + me().toLowerCase(), String(l[0].id));
      if (fresh) { fresh = false; frame(r); }
    } catch (e) { if (!stale()) box.replaceChildren(broken(e, show)); }
  },
  async photo(r, stale) {
    try {
      const p = known.get(r.id) ?? (await read('get', [r.id])); await ready([p]);
      if (!photoOf(p) || isGone(p)) return go(`#/p/${r.id}`);
      const { url, width, height } = await photo.load(photoOf(p)); if (stale()) return;
      const f = el('figcaption', {}, words(p), chips(p)); main.className = 'viewer';
      main.replaceChildren(el('div', { class: 'bar' }, round('shut', 'Close', back), el('a', { class: 'no', href: `#/p/${p.id}`, textContent: `No. ${p.id}` })), el('figure', {}, el('img', { src: url, width, height, alt: `Photo with post No. ${p.id}` })), f);
    } catch { if (!stale()) go(`#/p/${r.id}`); }
  },
  casual: (r, stale) => casual.feed(r, stale), small: (r, stale) => casual.write(r, stale), story: (r, stale) => casual.story(r, stale), friends: (r, stale) => casual.friends(r, stale),
  snap: (r, stale) => snapSide.read(r, stale), cast: (r, stale) => snapSide.one(r, stale), snapwrite: (r, stale) => snapSide.write(r, stale), snapon: (r, stale) => snapSide.turnOn(r, stale), far: (r, stale) => farSide.read(r, stale), fcast: (r, stale) => farSide.one(r, stale), farwrite: (r, stale) => farSide.write(r, stale),
  apps: (r, stale) => appsSide.list(r, stale), app: (r, stale) => appsSide.one(r, stale), appsvs: (r, stale) => appsSide.versus(r, stale), bsky: (r, stale) => bskySide.read(r, stale), bskypost: (r, stale) => bskySide.one(r, stale),
  tip: (r, stale) => tipping.page(r, stale), split: (r, stale) => tipping.split(r, stale), me: (r, stale) => people.page(r, stale),
  write: writePage,
  done: donePage,
};
let quickFor = null;
const paintQuick = () => { if (quickFor) $('.quick')?.replaceChildren(...smiles(quickFor)); };
async function answers() {
  const mine = (await read('byAuthor', [me(), 0n, 50n])).filter((p) => p.replies > 0n).slice(0, 15);
  const l = (await Promise.all(mine.map((p) => read('repliesTo', [p.id, p.replies > 20n ? p.replies - 20n : 0n, 20n])))).flat();
  return l.filter((p) => !same(p.author, me()) && !isGone(p)).sort((a, b) => Number(b.id - a.id));
}
async function listen() { if (!me() || !base.cfg.address) return; try { const [p] = await answers(); const now = Boolean(p) && Number(p.id) > Number(note('heard.' + me().toLowerCase()) || 0); if (now !== fresh) { fresh = now; const r = route(location.hash); frame(r); if ($('.kinds')) $('.top .right a[href="#/answers"]')?.classList.toggle('dot', fresh); } } catch { /* next time */ } }
function days(posts) {
  const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), n = new Map(), key = (d) => d.toDateString(); s.setAttribute('viewBox', '0 0 335 49'); s.setAttribute('role', 'img');
  for (const p of posts) { const k = key(new Date(Number(p.time) * 1000)); n.set(k, (n.get(k) ?? 0) + 1); }
  let wrote = 0;
  for (let i = 0; i < 104; i++) { const d = new Date(); d.setDate(d.getDate() - (103 - i)); const c = n.get(key(d)) ?? 0; if (c) wrote++; const q = document.createElementNS(NS, 'rect'); for (const [k, v] of Object.entries({ x: Math.floor(i / 4) * 13, y: (i % 4) * 13, width: 10, height: 10, rx: 2.5, fill: ['#1d1d1f', '#6b5410', '#b98c0a', '#fec107'][Math.min(c, 3)] })) q.setAttribute(k, v); s.append(q); }
  s.setAttribute('aria-label', `Wrote on ${wrote} of the last 104 days`);
  return s;
}

// ---------- writing ----------
let draft = null; // { blob, hash } of the photo being added
async function writePage(r, stale) {
  const to = r.id ?? 0n, text = el('textarea', { id: 'text', 'aria-label': 'Your words', placeholder: to ? `Answer No. ${to}` : 'Say something that stays', value: note('draft'), maxLength: 2000 });
  const next = el('span', { class: 'next' }), left = el('span', { class: 'left', title: 'Characters left' }), room = el('div'), form = el('form', { class: 'write', onsubmit: (e) => e.preventDefault() });
  const file = el('input', { type: 'file', accept: 'image/*', hidden: true, id: 'file' });
  const hold = holdButton(() => send());
  let getting = false; const extra = adder(() => count()), full = () => clean(withAdded(text.value, extra.now()));
  const put = (s) => { const { selectionStart: a, selectionEnd: b, value: v } = text; text.value = v.slice(0, a) + s + v.slice(b); text.focus(); text.selectionStart = text.selectionEnd = a + s.length; count(); };
  const count = () => {
    const t = full(), n = MAX_CHARS - chars(t), over = n < 0 || bytes(t) > MAX_BYTES;
    left.textContent = over && n >= 0 ? 'Too long' : String(n); left.classList.toggle('over', over);
    hold.disabled = busy || getting || !base.cfg.address || Boolean(problem(t, Boolean(draft))); note('draft', text.value);
  };
  const paint = async () => {
    form.classList.toggle('pic', Boolean(draft) || getting);
    keepNote.replaceChildren(...(draft || getting ? [el('b', { textContent: 'Your words are public and permanent.' }), ' Nobody can edit or delete them. The photo is kept by The ZAO, who can take it down.'] : [el('b', { textContent: 'Public and permanent.' }), ' Nobody can edit or delete it, not even The ZAO.']));
    if (getting) room.replaceChildren(el('div', { class: 'preview busy' }, el('div', { class: 'getting', role: 'status' }, el('span', { class: 'spin' }), 'Getting your photo ready')));
    else if (draft) { const v = await photo.load(draft.hash); if (draft) room.replaceChildren(el('div', { class: 'preview' }, el('img', { src: v.url, width: v.width, height: v.height, alt: 'Your photo' }), round('shut', 'Remove photo', () => { draft = null; paint(); text.focus(); }))); }
    else room.replaceChildren();
    count();
  };
  file.onchange = async () => { const f = file.files[0]; file.value = ''; if (!f) return; getting = true; draft = null; paint(); try { draft = await photo.prepare(f); } catch (e) { toast('That photo did not work', e.message); } getting = false; if (!stale()) paint(); };
  const keepNote = el('p', { class: 'forever' });
  const faces = () => sheet('Add an emoji', (close) => [el('div', { class: 'grid' }, [...'🔥🎶👏😂💛🎧🎤🎹🥁🎸🎷🎺🙏💯✨🌍🕺💃😭😍🤔👀🙌💪🚀🎉❤🖤'].map((s) => el('button', { type: 'button', 'aria-label': s, textContent: s, onclick: () => { close(); put(s); } })))]);
  form.append(el('div', { class: 'bar' }, round('shut', 'Close', back), next), !to && casual.modes('base', true) || '', text, extra.box, room, el('div', { class: 'tools' }, photo.canPhoto() && round('photo', 'Add a photo', () => file.click()), round('face', 'Add an emoji', faces), extra.buttons, left), file, keepNote, hold);
  if (to) { const p = known.get(to) ?? (await read('get', [to]).catch(() => null)); if (stale()) return; if (!p) return go('#/write'); text.before(el('a', { class: 'quote', href: `#/p/${to}` }, seal(p.author), el('span', { textContent: isGone(p) ? `No. ${to}` : clean(p.text) || 'A photo' }))); }
  main.replaceChildren(form); text.oninput = count; paint(); text.focus();
  form.ondragover = (e) => e.preventDefault();
  if (photo.canPhoto()) text.onpaste = (e) => { const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith('image/')); if (f) { e.preventDefault(); const d = new DataTransfer(); d.items.add(f); file.files = d.files; file.onchange(); } };
  read('count').then((n) => { next.textContent = `No. ${n + 1n}`; next.title = 'If nobody writes before you'; }).catch(() => {});

  async function send() {
    const t = full(), pic = draft; if (busy) return;
    const bad = problem(t, Boolean(pic)); if (bad) return toast(bad);
    busy = true; count(); let id;
    try {
      if (!me() && !(await connect())) return;
      if (pic) await photo.hold(pic.hash, pic.blob, me());
      toast('Waiting for your wallet', 'Open it and confirm. It should show 0 ETH plus a small network fee.', { busy: true });
      ({ id } = await base.write('post', [t, to, pic ? '0x' + pic.hash : NONE], 'Posted', () => toast(base.chain.practice ? 'Writing it' : `Writing it on ${base.chain.name}`, '', { busy: true })));
    } catch (e) { console.error(e); if (pic && !e.sent) photo.drop(pic.hash); toast(e.sent ? 'Almost there' : 'Not written', why(e)); return; } finally { busy = false; if (form.isConnected) count(); }
    text.value = ''; extra.set(null); note('draft', ''); draft = null; scan = null; hush();
    if (pic) photo.send(pic.hash, pic.blob, id).then((ok) => { if (!ok) toast('Your words are written. The photo is not up yet', 'It is kept on this device and goes up next time you open Zocial here.'); });
    if (to) { go(`#/p/${to}`); toast(`Your answer is No. ${id}`); } else go(`#/done/${id}`);
  }
}
/** Press and hold for a second. A tap, a key press or a screen reader gets a plain question instead. */
function holdButton(done) {
  const fill = el('i'), dark = el('span', { class: 'dark', 'aria-hidden': 'true', textContent: 'Hold to write it for ever' });
  const b = el('button', { type: 'button', class: 'hold', 'aria-describedby': 'forever' }, el('span', { textContent: 'Hold to write it for ever' }), fill, dark);
  let start = 0, raf = 0, did = false;
  const at = (x) => { fill.style.inset = `0 ${100 - x * 100}% 0 0`; dark.style.clipPath = `inset(0 ${100 - x * 100}% 0 0)`; };
  const step = () => { const x = Math.min(1, (performance.now() - start) / 900); at(x); if (x < 1) { raf = requestAnimationFrame(step); return; } start = 0; did = true; navigator.vibrate?.(30); at(0); done(); };
  const stop = () => { cancelAnimationFrame(raf); start = 0; at(0); };
  b.onpointerdown = (e) => { did = false; if (b.disabled || e.button) return; b.setPointerCapture(e.pointerId); start = performance.now(); raf = requestAnimationFrame(step); };
  b.onpointerup = b.onpointercancel = stop; b.oncontextmenu = (e) => e.preventDefault();
  b.onclick = async () => { if (did) { did = false; return; } stop(); if (await sheet('Write it for ever?', (close) => [el('h2', { textContent: 'Write it for ever?' }), el('p', { textContent: 'It is public, and nobody can edit or delete the words.' }), btn('Write it', () => close(true), 'gold')])) done(); };
  at(0); return b;
}

// ---------- it is written ----------
async function donePage(r, stale) {
  let p; try { p = known.get(r.id) ?? (await read('get', [r.id])); } catch { return go(`#/p/${r.id}`); }
  if (stale()) return; if (!same(p.author, me())) return go(`#/p/${r.id}`);
  const pic = photoOf(p) && (await photo.load(photoOf(p)).catch(() => null)); if (stale()) return;
  main.className = 'done';
  main.replaceChildren(el('section', { class: `plate${pic ? ' pic' : ''}` }, pic ? el('img', { src: pic.url, width: pic.width, height: pic.height, alt: 'Your photo' }) : sealSvg(p.author, true, true), el('div', { class: 'hd' }, el('img', { src: 'zao-logo.png', alt: 'The ZAO', width: 46, height: 46 })), el('h1', { class: 'n', textContent: `No. ${p.id}` }), el('p', { class: 't', dir: 'auto', textContent: forPicture(p.text) }), el('div', { class: 'ft' }, seal(p.author), el('span', { class: 'grow', textContent: named(p.author) }), el('span', { textContent: `${where()}, ${day(p.time)}` }))),
    el('div', { class: 'two' }, el('button', { type: 'button', class: 'btn gold', onclick: () => picture(p, pic).catch((e) => { console.error(e); toast('The picture did not work', 'Take a screenshot instead.'); }) }, icon('send'), 'Share picture'), btn('Post it elsewhere', () => share({ id: p.id })), btn('See your post', () => go(`#/p/${p.id}`))));
}
const image = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
/** Draws the finished card as a picture, on this device. */
async function picture(p, pic) {
  const W = 1080, H = 1350, c = el('canvas', { width: W, height: H }), x = c.getContext('2d'), M = 72, show = 'Figtree, sans-serif';
  await Promise.all([document.fonts.load(`600 100px ${show}`), document.fonts.load('400 30px Figtree')]);
  x.fillStyle = '#14110a'; x.fillRect(0, 0, W, H);
  if (pic) { const i = await image(pic.url), h = 860, s = Math.max(W / i.width, h / i.height); x.save(); x.beginPath(); x.rect(0, 0, W, h); x.clip(); x.drawImage(i, (W - i.width * s) / 2, (h - i.height * s) / 2, i.width * s, i.height * s); x.restore(); }
  else { const svg = sealSvg(p.author, true, true); svg.setAttribute('width', 1400); svg.setAttribute('height', 1400); const u = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' })); x.drawImage(await image(u), -160, -430, 1400, 1400); URL.revokeObjectURL(u); }
  const g = x.createLinearGradient(0, 330, 0, 850); g.addColorStop(0, '#14110a00'); g.addColorStop(1, '#14110a'); x.fillStyle = g; x.fillRect(0, 330, W, H);
  x.save(); x.beginPath(); x.roundRect(M, M, 120, 120, 28); x.clip(); x.drawImage(await image('zao-logo.png'), M, M, 120, 120); x.restore();
  // Words: as big as fits.
  let size = 76, lines; const text = forPicture(p.text);
  for (; size >= 34; size -= 4) { x.font = `500 ${size}px ${show}`; lines = wrap(x, text, W - 2 * M); if (lines.length * size * 1.16 <= 430) break; }
  let y = H - 190 - lines.length * size * 1.16;
  x.fillStyle = '#fec107'; x.font = `600 170px ${show}`; x.fillText(`No. ${p.id}`, M - 6, y - 30, W - 2 * M);
  x.fillStyle = '#f5f5f5'; x.font = `500 ${size}px ${show}`; for (const l of lines) { y += size * 1.16; x.fillText(l, M, y); }
  x.fillStyle = '#57471a'; x.fillRect(M, H - 140, W - 2 * M, 2); x.fillStyle = '#d8cda9'; x.font = '400 30px Figtree'; x.fillText(named(p.author), M, H - 82); x.textAlign = 'right'; x.fillText(`${where()}, ${day(p.time)}`, W - M, H - 82);
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/png')), f = new File([blob], `zocial-${p.id}.png`, { type: 'image/png' });
  if (navigator.canShare?.({ files: [f] }) && !wide.matches) { try { await navigator.share({ files: [f] }); } catch { /* closed */ } return; }
  const u = URL.createObjectURL(blob); el('a', { href: u, download: f.name }).click(); setTimeout(() => URL.revokeObjectURL(u), 10_000); toast('Picture saved', 'Look in your downloads.');
}
function wrap(x, text, width) {
  const out = [];
  for (const para of text.split('\n')) { let line = ''; for (let w of para.split(' ')) { while (x.measureText(w).width > width) { let k = [...w].length; while (x.measureText([...w].slice(0, k).join('')).width > width) k--; if (line) { out.push(line); line = ''; } out.push([...w].slice(0, k).join('')); w = [...w].slice(k).join(''); } const t = line ? `${line} ${w}` : w; if (x.measureText(t).width > width) { out.push(line); line = w; } else line = t; } out.push(line); }
  return out;
}

// ---------- start ----------
async function show() {
  const at = ++view, r = route(location.hash), stale = () => at !== view;
  for (const f of tidy.splice(0)) f(); quickFor = null; $('.picker')?.remove();
  if (r.page !== 'find') looking = '';
  document.title = { post: `No. ${r.id} | Zocial`, person: `${named(r.address ?? '')} | Zocial`, find: 'Find | Zocial', saved: 'Saved | Zocial', casual: 'Casual | Zocial', small: 'Write | Zocial', story: 'New story | Zocial', friends: 'Friends list | Zocial', snap: 'Hypersnap | Zocial', cast: 'Post | Zocial', snapwrite: 'Write | Zocial', snapon: 'Hypersnap | Zocial', far: 'Farcaster | Zocial', fcast: 'Post | Zocial', farwrite: 'Write | Zocial', apps: 'Apps | Zocial', app: 'Apps | Zocial', appsvs: 'Side by side | Zocial', bsky: 'Bluesky | Zocial', bskypost: 'Post | Zocial', answers: 'Answers to you | Zocial', write: 'Write | Zocial', done: `No. ${r.id} | Zocial`, tip: 'Tip | Zocial', split: 'Your tips | Zocial', me: 'Edit your profile | Zocial' }[r.page] ?? 'Zocial: words on Base';
  frame(r);
  if (!base.cfg.address) { main.replaceChildren(tabs('latest'), none('Zocial is not on Base yet.', 'The feed opens as soon as it is.')); return; }
  await pages[r.page](r, stale);
}
async function start() {
  const json = async (f) => { const r = await fetch(f, { cache: 'no-store' }); if (!r.ok) throw new Error(f); return r.json(); };
  base.open(await json('config.json')); music.use(base.cfg.api); songs.use(base.cfg.songs); streams.quiet(base.chain.practice && !base.cfg.songs); watchDrops();
  if (base.chain.practice && base.cfg.snap) { NODES.Hypersnap = base.cfg.snap; NODES.Farcaster = base.cfg.far; }
  if (base.chain.practice && base.cfg.bsky) HOSTS.open = HOSTS.find = base.cfg.bsky;
  const hide = (h) => { for (const p of h.posts) hidden.posts.add(String(p)); for (const a of h.people) hidden.people.add(a.toLowerCase()); };
  await Promise.all([json('hidden.json').then(hide).catch(() => {}), photo.canPhoto() && Promise.race([json(`${base.cfg.api}/hidden`).then(hide).catch(() => {}), new Promise((r) => setTimeout(r, 2500))])]);
  if (base.chain.practice || base.chain.test) { $('#mode').hidden = false; $('#mode').textContent = base.chain.practice ? 'Practice mode. Nothing here goes on Base. It is wiped when practice closes.' : 'Test version, on Base Sepolia. Posts here use free test ETH.'; }
  base.onWallet(() => { mineOn.clear(); auto.forget(); fresh = false; const r = route(location.hash); if (!['write', 'small', 'story', 'snapwrite', 'farwrite'].includes(r.page) || (r.page === 'snapwrite' && !snapSide.self()) || (['small', 'story'].includes(r.page) && !casualSide.ready(me()))) show(); listen(); });
  base.onTap((name, text) => sheet(`Sign with ${name}`, (close) => [el('h2', { textContent: `Sign with ${name}` }), el('p', { textContent: text ?? 'Check that it says 0 ETH plus a small network fee, then confirm.' }), btn(`Open ${name}`, () => close(true), 'gold')]));
  const plainText = (from, to) => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.includes(from) && (from.includes(to) || !n.data.includes(to)) && !n.parentElement.closest('.nm, .ptop, .pform, .proof, .tp, .words, .says2, .quote, .t, textarea, .rank p')) n.data = n.data.replaceAll(from, to); };
  profile.onChange((k, p, before) => { const a = getAddress(k), proof = profile.proof(a), was = before?.name ? `${before.name} (${proof})` : proof, now = named(a); if (was !== now) plainText(was, now); for (const f of wearing) f(k); });
  startNames(base.chain.practice, (a, name) => { // put the name where the short address is, but never inside someone's words
    const from = short(a.length === 42 ? getAddress(a) : a), w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) if (n.data.includes(from) && !n.parentElement.closest('.nm, .ptop, .tp, .words, .says2, .quote, .t, textarea, .rank p')) n.data = n.data.replaceAll(from, name);
    profile.proved(a); for (const f of wearing) f(a);
    if (route(location.hash).page === 'person') document.title = document.title.replace(from, name);
  });
  base.askWallets(); base.again();
  if (base.chain.practice) base.add('practice', 'Practice wallet', { request: ({ method, params }) => base.client.request({ method, params }) });
  if (base.cfg.address) $('#contract').replaceChildren(base.chain.scan ? el('a', { href: `${base.chain.scan}/address/${base.cfg.address}`, target: '_blank', rel: 'noopener', textContent: 'See the contract' }) : '');
  addEventListener('hashchange', () => { hushOld(); scrollTo(0, 0); show(); });
  wide.addEventListener('change', () => { if (!FULL.includes(route(location.hash).page)) show(); }); // these look the same to the code at any width, and a redraw would lose what was typed
  setInterval(() => document.hidden || listen(), 60_000);
  await show(); listen(); photo.finishWaiting();
}
start().catch((e) => { console.error(e); main.textContent = 'Zocial could not start. Reload the page.'; });
