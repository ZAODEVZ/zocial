// A person's own page: picture, cover, name, a few words, place, links, a song and one post to keep on top (IMan, 27 Dec 2026).
// Not on Base, so it can be changed and removed. The wallet signs one free message that shows every value. The app and the server
// both use this file, so they can never disagree about what was signed or what is allowed.
//   GET  /profiles?who=0x..,0x..   what people chose, by wallet     GET /profiles?q=name   people by name
//   GET  /profile?who=0x..         one of them, with the number of its last change
//   POST /profile                  a signed change, with any new pictures in the same request
//   POST /profile-report           {"who": "0x..", "reason": "spam"}
export const NAME = 30, BIO = 160, PLACE = 40, LINKS = 4, LINK = 200, FRESH = 15 * 60_000, SITE = 'https://zocial.songchainn.com';
export const FACE_BYTES = 200_000, COVER_BYTES = 400_000, MOST = 50;
export const EMPTY = Object.freeze({ name: '', bio: '', place: '', links: Object.freeze([]), song: '', pin: 0, face: '', cover: '' });
const WALLET = /^0x[0-9a-f]{40}$/, HASH = /^[0-9a-f]{64}$/, KEYS = Object.keys(EMPTY);

// ---------- words ----------
// Marks nobody can see: control and format characters, blank letters, and picture selectors that stand alone.
const UNSEEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Co}\p{Cn}\u115F\u1160\u2800\u3164\uFFA0\u034F\u17B4\u17B5\u180B-\u180F]|(?<!\p{Extended_Pictographic})[\uFE00-\uFE0F]/gu;
/** One plain line, with nothing hidden in it. */
export const tidy = (s) => String(s ?? '').normalize('NFC').replace(/[\t\r\n\u2028\u2029]/g, ' ').replace(UNSEEN, '').replace(/\s+/gu, ' ').trim();
const LATIN = /[A-Za-z\u00C0-\u01BF\u01C4-\u024F\u1E00-\u1EFF]/u;
const TWINS = 'авеёікмнорстухѕјһԁԛԝАВЕЁІКМНОРСТУХЅЈԌԚԜαιονρυκγχωΑΒΕΖΗΙΚΜΝΟΡΤΥΧՕօսոց'; // letters of other alphabets that pass for ours
const SCRIPTS = ['Cyrillic', 'Greek', 'Armenian', 'Arabic', 'Hebrew', 'Devanagari', 'Bengali', 'Tamil', 'Telugu', 'Gujarati', 'Gurmukhi', 'Kannada', 'Malayalam', 'Sinhala', 'Thai', 'Lao', 'Khmer', 'Myanmar', 'Georgian', 'Ethiopic'].map((s) => new RegExp(`\\p{Script=${s}}`, 'u'));
const EAST = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u30FC]/u;
/** Why these letters cannot be used, or ''. One alphabet at a time, and never only letters that pass for others. */
function letters(s) {
  const l = [...s].filter((c) => /\p{L}/u.test(c)), used = new Set();
  for (const c of l) { const k = LATIN.test(c) ? 'us' : EAST.test(c) ? 'east' : SCRIPTS.findIndex((x) => x.test(c)); if (k === -1) return 'Some of those letters look like other letters. Use plain ones.'; used.add(k); }
  if (used.size > 1 && !(used.size === 2 && used.has('us') && used.has('east'))) return 'Keep to one alphabet. Mixed letters can look like someone else.';
  return l.length && !used.has('us') && l.every((c) => TWINS.includes(c)) ? 'Those letters look like other letters. Use plain ones.' : '';
}
/** Why this name cannot be used, or ''. */
export function badName(n) {
  if (!n) return '';
  if ([...n].length > NAME) return `That name is too long. The most is ${NAME} letters.`;
  if (/0x|…|\.\./i.test(n) || /(?<![\p{L}\p{N}])o\s?x\s?(?=[0-9a-f]*\d)[0-9a-f]{3,}/iu.test(n) || /[0-9a-f]{16}/i.test(n.replace(/[ ._-]/g, '')) || /\.\p{L}{2,}/u.test(n) || /[ ._-]eth$/i.test(n)) return 'A name cannot look like a wallet address or a web address.';
  if (/^no[. ]*\d+$/i.test(n)) return 'That looks like a post number. Pick another name.';
  if (!/[\p{L}\p{N}]/u.test(n)) return 'A name needs at least one letter or number.';
  if (/[A-Za-z\u00C0-\u024F]\p{M}/u.test(n)) return 'Use plain letters in your name.';
  if ([...n].some((c) => !/[\p{L}\p{M}\p{Nd} .'’&!_-]/u.test(c) && !(/\p{Emoji_Presentation}/u.test(c) && c !== '✅')) || n.normalize('NFKC') !== n) return 'Use letters, numbers and simple signs in your name.';
  return letters(n);
}
// ---------- names that belong to somebody ----------
// A person's name is only for the exact wallets on the server's own list (PROTECTED_NAMES, empty until someone fills it in).
// Our own names are for nobody. Look-alikes, spaces, dots, capitals and extra letters make no difference.
const PEOPLE = { Zaal: ['zaal', 'bettercallzaal'], 'IMan Afrikah': ['imanafrikah'] }, OURS = ['zao', 'thezao', 'zocial', 'zaocreatorz'], NOBODY = ['you', 'me', 'none'];
const SAME = { 0: 'o', 1: 'i', l: 'i', 2: 'z', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', ł: 'i', ı: 'i', ø: 'o', đ: 'd', ħ: 'h', æ: 'ae', ƶ: 'z', з: 'z', а: 'a', л: 'i', о: 'o', и: 'i', м: 'm', н: 'n', е: 'e', р: 'r', к: 'k', х: 'h', ф: 'f', т: 't', с: 's', ц: 'c', ζ: 'z', α: 'a', λ: 'i', ο: 'o', ι: 'i', μ: 'm', ν: 'n' };
const fold = (s) => [...s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()].map((c) => SAME[c] ?? c).join('').replace(/[^\p{L}\p{N}]/gu, '').replace(/rn/g, 'm').replace(/vv/g, 'w');
const pattern = (w) => fold(w).replace(/(.)\1*/g, (run, c) => `${c}{${run.length},}`), AROUND = `(?:${['the', 'real', 'its', 'im', 'iam', 'mr', 'official', 'team', 'support', 'help', 'admin', 'dao', 'devz', 'hq', 'eth', 'app', 'stock', 'music', 'wallet', 'tips', 'xyz'].map(fold).join('|')})`;
const rule = (w) => (w.length > 5 ? new RegExp(pattern(w), 'u') : new RegExp(`^${AROUND}*${pattern(w)}${AROUND}*$`, 'u'));
const GUARDED = [...Object.entries(PEOPLE).flatMap(([who, l]) => l.map((w) => ({ who, is: rule(w) }))), ...OURS.map((w) => ({ who: '', is: rule(w) }))];
/** Every word of a name, and every run of words read as one, so "Z a a l" and "Zaal Official" are seen too. */
function runs(n) {
  const out = new Set(), cut = (s) => s.split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
  for (const l of [cut(n), cut(n.replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2').replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2'))]) for (let i = 0; i < l.length; i++) for (let j = i, w = ''; j < l.length; j++) { w += l[j]; out.add(fold(w)); out.add(fold(w.replace(/^\d+|\d+$/g, ''))); }
  return [...out];
}
/** Why this wallet cannot use this name, or ''. mine: the people's names this wallet is on the list for. */
export function notYours(name, mine = []) {
  if (!name) return '';
  if (NOBODY.some((w) => fold(w) === fold(name))) return 'That name would confuse people. Pick another one.';
  const l = runs(name), hit = GUARDED.filter((g) => l.some((w) => g.is.test(w)));
  if (hit.some((g) => !g.who)) return 'That name is kept for The ZAO. Pick another one.';
  const other = hit.find((g) => !mine.includes(g.who)); return other ? `That name is kept for ${other.who}. Pick another one.` : '';
}
/** Reads the server's list, {"IMan Afrikah": ["0x..."]}, and gives the names one wallet may use. Anything odd in it opens nothing. */
export function namesFrom(text) {
  let l = null; try { l = JSON.parse(text || '{}'); } catch { console.error('PROTECTED_NAMES is not readable, so nobody is on the list'); }
  const ok = Object.keys(PEOPLE).map((who) => [who, Array.isArray(l?.[who]) ? l[who].map((w) => String(w).toLowerCase()).filter((w) => WALLET.test(w)) : []]);
  return (wallet) => ok.filter(([, w]) => w.includes(wallet)).map(([who]) => who);
}
function badWords(s, most, what) {
  if ([...s].length > most) return `${what} is too long. The most is ${most} letters.`;
  if (/\p{M}{4,}/u.test(s)) return `Use plain letters in ${what.toLowerCase()}.`;
  for (const w of s.split(/[^\p{L}\p{M}]+/u)) if (w && LATIN.test(w) && letters(w)) return `${what} has letters that look like other letters. Use plain ones.`;
  return '';
}
/** A web address we are willing to show as a link, written the one right way, or ''. */
export function fitLink(v) {
  const s = tidy(v); if (!s || /\s/.test(s) || s.length > LINK) return '';
  let u; try { u = new URL(/^[a-z][a-z\d+.-]*:/i.test(s) ? s : `https://${s}`); } catch { return ''; }
  // No sign-in parts, odd ports, bare numbers, or names spelled with look-alike letters (those turn into xn--).
  if (u.protocol !== 'https:' || u.username || u.password || u.port || !/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,24}$/.test(u.hostname) || /(^|\.)xn--/.test(u.hostname) || u.href.length > LINK) return '';
  return u.href;
}
/** A song on the sites Zocial plays. */
export function fitSong(v) {
  const s = fitLink(v); if (!s) return '';
  const u = new URL(s), n = u.pathname.split('/').filter(Boolean);
  if (/^(www\.)?audius\.co$/.test(u.hostname)) return n.length === 2 && !/^(playlists?|albums?)$/i.test(n[1]) ? s : '';
  return /^(www\.)?songchainn\.(com|xyz)$/.test(u.hostname) && n.length === 2 ? s : '';
}
/** Puts what someone typed in order: { values } ready to sign, or { error, at } that says what is wrong and where. */
export function fit(v) {
  const no = (at, error) => ({ at, error }), pic = (h) => (h === '' || HASH.test(h));
  if (!v || typeof v !== 'object' || !KEYS.every((k) => (k === 'links' ? Array.isArray(v.links) : typeof v[k] === (k === 'pin' ? 'number' : 'string')))) return no('', 'That profile is not complete.');
  if (KEYS.some((k) => typeof v[k] === 'string' && v[k].length > 2000) || v.links.length > 20) return no('', 'That is too long.');
  const name = tidy(v.name), bio = tidy(v.bio), place = tidy(v.place), typed = v.links.map(tidy).filter(Boolean), links = [...new Set(typed.map(fitLink))], song = fitSong(v.song);
  let e;
  if ((e = badName(name))) return no('name', e);
  if ((e = badWords(bio, BIO, 'About you'))) return no('bio', e);
  if ((e = badWords(place, PLACE, 'Where you are'))) return no('place', e);
  if (links.includes('')) return no('links', 'A link has to be a full web address that starts with https.');
  if (links.length > LINKS) return no('links', `The most is ${LINKS} links.`);
  if (v.song && !song) return no('song', 'Pick a song from Audius or SONGCHAINN.');
  if (!Number.isSafeInteger(v.pin) || v.pin < 0 || v.pin >= 1e15) return no('pin', 'Which post?');
  if (!pic(v.face) || !pic(v.cover)) return no('face', 'That picture is not complete.');
  return { values: { name, bio, place, links, song, pin: v.pin, face: v.face, cover: v.cover } };
}
export const isEmpty = (v) => KEYS.every((k) => (k === 'links' ? !v.links.length : !v[k]));

// ---------- what the wallet signs ----------
const foot = ({ contract, who, at, n }) => `Site: ${SITE}
Wallet: ${who}
Contract: ${contract.toLowerCase()}
Time: ${new Date(at).toISOString()}
Change number: ${n}`;
export const saveText = (a) => { const v = a.values; return `Zocial: save my profile

Name: ${v.name || 'none'}
About me: ${v.bio || 'none'}
Where I am: ${v.place || 'none'}
Links: ${v.links.join(' ') || 'none'}
Song: ${v.song || 'none'}
Post on top: ${v.pin ? `No. ${v.pin}` : 'none'}
Picture: ${v.face || 'none'}
Cover: ${v.cover || 'none'}

This is free and moves no money. It is not on Base, so I can change it or remove it.

${foot(a)}`; };
export const removeText = (a) => `Zocial: remove my profile

My name, words, links and pictures come off my page. My posts stay.
This is free and moves no money.

${foot(a)}`;

// ---------- the server ----------
export const REASONS = ['illegal', 'private', 'hate', 'spam', 'stolen'];
const no = (status, error) => ({ status, body: { error } }), yes = (body, status = 200) => ({ status, body });
const from64 = (s) => { try { return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); } catch { return null; } };
/** True when a JPEG still carries notes such as the place, the camera or a comment. */
export function hasNotes(b) {
  for (let i = 2; i + 3 < b.length && b[i] === 0xff;) { const m = b[i + 1]; if (m === 0xff) { i++; continue; } if (m === 0xda || m === 0xd9) return false; if (m === 0xe1 || m === 0xed || m === 0xfe) return true; i += 2 + b[i + 2] * 256 + b[i + 3]; }
  return false;
}
/**
 * deps: contract, now(), signed(who, text, signature), canLike(who) is it a wallet in use, authorOf(post),
 * profileOf(who) gives { n, hidden, profile }, profiles([who]) gives { who: profile }, profileFind(words) gives { who: profile },
 * profileSave({ who, n, at, signature, values }) gives 'ok', 'old' or 'slow' (values null: removed), profileReport(who, reason) gives false when there is none,
 * namesOf(who) gives the protected names this wallet may use,
 * find(hash), profilePicture(hash, bytes) keeps a file, profileTidy([hash]) lets go of files that nothing shows any more.
 * jpegSize and fingerprint come from core.mjs.
 */
export async function save(a, deps, { jpegSize, fingerprint }) {
  const now = deps.now();
  if (!a || !WALLET.test(a.who) || !Number.isSafeInteger(a.at) || !Number.isSafeInteger(a.n) || a.n < 1 || !/^0x([0-9a-f]{2}){1,5000}$/i.test(a.signature)) return no(400, 'That is not complete.');
  const remove = a.values === null, fitted = remove ? null : fit(a.values);
  if (fitted?.error) return no(400, fitted.error);
  const values = fitted?.values ?? null;
  // What was signed has to be exactly what is saved, so nothing is quietly mended here.
  if (values && JSON.stringify(KEYS.map((k) => a.values[k])) !== JSON.stringify(KEYS.map((k) => values[k]))) return no(400, 'Those words have something hidden in them.');
  if (values && isEmpty(values)) return no(400, 'Fill in something first.');
  if (values) { const e = notYours(values.name, deps.namesOf(a.who)); if (e) return no(403, e); }
  if (Math.abs(now - a.at) > FRESH) return no(400, 'That took too long, or the clock on this device is wrong. Save again.');
  if (!(await deps.signed(a.who, (remove ? removeText : saveText)({ ...a, values, contract: deps.contract }), a.signature))) return no(403, 'Your wallet did not sign that.');
  const had = await deps.profileOf(a.who);
  if (a.n < had.n || a.n > had.n + 1) return no(409, 'Your profile was changed somewhere else. Open it again first.'); // the same number once more is only right for the very same change
  const files = [];
  if (values) {
    if (had.hidden) return no(403, 'The ZAO hid this profile. You can still remove it.');
    if (!(await deps.canLike(a.who))) return no(403, 'This wallet has not been used on Base yet.');
    if (values.pin && (await deps.authorOf(values.pin))?.toLowerCase() !== a.who) return no(403, 'You can only keep your own post on top.');
    for (const [k, most, wide, tall] of [['face', FACE_BYTES, 800, 800], ['cover', COVER_BYTES, 1600, 800]]) {
      const hash = values[k]; if (!hash) continue;
      const known = await deps.find(hash); if (known?.down) return no(410, 'That picture was taken down.');
      const sent = a.pictures?.[k];
      if (!sent) { if (known) continue; return no(400, 'That picture did not arrive. Pick it again.'); }
      const bytes = typeof sent === 'string' && sent.length < most * 1.4 ? from64(sent) : null, size = bytes && jpegSize(bytes);
      if (!bytes || bytes.length > most) return no(413, 'That picture is too big.');
      if (!size?.width || !size.height || size.width > wide || size.height > tall || hasNotes(bytes)) return no(415, 'That is not a picture we can take.');
      if ((await fingerprint(bytes)) !== hash) return no(403, 'That is not the picture that was signed.');
      files.push([hash, bytes]);
    }
  }
  for (const [hash, bytes] of files) await deps.profilePicture(hash, bytes);
  const done = await deps.profileSave({ who: a.who, n: a.n, at: a.at, signature: a.signature, values });
  const loose = [had.profile?.face, had.profile?.cover, ...files.map(([h]) => h)].filter(Boolean);
  if (loose.length) await deps.profileTidy([...new Set(loose)]).catch((e) => console.error('pictures not tidied', e)); // the profile itself is saved
  if (done === 'slow') return no(429, 'That is a lot of changes. Try again in an hour.');
  if (done === 'old') return no(409, 'Your profile was changed somewhere else. Open it again first.');
  return yes({ ok: true, n: a.n }, 201);
}
export async function one(who, deps) { return WALLET.test(who ?? '') ? yes({ ...(await deps.profileOf(who)), may: deps.namesOf(who) }) : no(400, 'Whose profile?'); }
export async function many(q, deps) {
  if (q.has('q')) { const w = tidy(q.get('q')).replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim().slice(0, NAME); return yes({ profiles: [...w].length > 1 ? await deps.profileFind(w) : {} }); }
  const who = [...new Set((q.get('who') ?? '').split(','))];
  return who.length <= MOST && who.every((w) => WALLET.test(w)) ? yes({ profiles: await deps.profiles(who) }) : no(400, 'Whose profiles?');
}
export async function report(a, deps) {
  if (!a || !WALLET.test(a.who) || !REASONS.includes(a.reason)) return no(400, 'Pick a reason.');
  return (await deps.profileReport(a.who, a.reason)) ? yes({ ok: true }, 201) : no(404, 'There is no such profile.');
}
