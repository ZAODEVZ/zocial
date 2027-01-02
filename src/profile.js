// What people chose to show about themselves: read from our server, a few at a time, and put wherever a wallet is shown.
// A chosen name is never shown alone. The short address, or the name the wallet proved with ENS, always stands beside it.
// When the server does not answer, every page looks as it did before there were profiles.
import * as rules from '../supabase/functions/zocial/profile.mjs';
import { cfg, signText } from './base.js';
import { named as proof } from './names.js';
import * as photo from './photo.js';
import { el, seals, someone } from './ui.js';
export { proof };
export const works = () => Boolean(cfg?.api && cfg.photos) && !missing;
const got = new Map(), when = new Map(), OLD = 5 * 60_000, waiting = new Set(), low = (a) => String(a).toLowerCase(), REST = 60_000;
let missing = false, quietTill = 0, soon = null, told = () => {};
export const onChange = (f) => { told = f; };

const ask = async (path, body) => {
  const r = await fetch(`${cfg.api}/${path}`, { signal: AbortSignal.timeout(body ? 45_000 : 12_000), ...(body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
  const said = await r.json().catch(() => null);
  if (r.ok && said) return said;
  throw Object.assign(new Error(r.status === 404 && !body ? 'Profiles are not open yet.' : said?.error || 'That did not answer. Try again in a moment.'), { status: r.status });
};
/** Only what passes the same rules as on the server is ever shown. */
const safe = (p) => { const f = p && rules.fit({ ...rules.EMPTY, ...p }); return f?.values && !rules.isEmpty(f.values) ? f.values : null; };
function keep(who, p) { const k = low(who), now = safe(p), before = got.get(k); got.set(k, now); when.set(k, Date.now()); if (JSON.stringify(before ?? null) !== JSON.stringify(now)) { paint(k); told(k, now, before ?? null); } }
async function run() {
  soon = null; const now = [...waiting].slice(0, rules.MOST); for (const k of now) waiting.delete(k);
  if (waiting.size) soon = setTimeout(run, 30);
  try { const { profiles } = await ask(`profiles?who=${now.join()}`); for (const k of now) keep(k, profiles[k]); }
  catch (e) { if (e.status === 404) missing = true; quietTill = Date.now() + REST; } // an older server, or none: names and pictures stay as they were
}
/** What this wallet put on its page, or null. Asks the first time, and paints it in when it comes. */
export function of(a) {
  const k = low(a);
  // Somebody can change their page while this one is open, so what we have is asked for again after a few minutes.
  if (!(Date.now() - when.get(k) < OLD) && works() && /^0x[0-9a-f]{40}$/.test(k) && Date.now() > quietTill && !waiting.has(k)) { waiting.add(k); soon ??= setTimeout(run, 30); }
  return got.get(k) ?? null;
}
/** The same with the number of its last change: { n, hidden, profile }. Always asks, and throws when the server is down. */
export async function mine(a) { const r = await ask(`profile?who=${low(a)}`); keep(a, r.profile); return { n: r.n, hidden: Boolean(r.hidden), profile: got.get(low(a)), may: Array.isArray(r.may) ? r.may : [] }; }
/** People whose chosen name has these words in it. */
export async function search(words) { if (!works()) return []; const { profiles } = await ask(`profiles?q=${encodeURIComponent(words)}`); for (const [k, p] of Object.entries(profiles)) keep(k, p); return Object.keys(profiles).filter((k) => got.get(k)); }

/** The chosen name alone. Only for places where the wallet is shown right next to it. */
export const called = (a) => of(a)?.name || proof(a);
/** For a line of text: the chosen name with its proof behind it. */
export const named = (a) => { const n = of(a)?.name; return n ? `${n} (${proof(a)})` : proof(a); };
const fillTag = (n) => { const k = n.dataset.name, name = of(k)?.name, p = proof(n.address ?? k); n.replaceChildren(el('b', { textContent: name || p }), ...(name ? [el('small', { class: 'proof', textContent: p })] : [])); return n; };
/** For the page: the chosen name, and the proof beside it. */
export const tag = (a) => { const n = el('span', { class: 'nm', 'data-name': low(a) }); n.address = a; return fillTag(n); };
seals.dress = (n, a) => {
  const face = of(a)?.face; if ((n.face ?? '') === (face ?? '')) return; n.face = face ?? '';
  if (!face) return n.replaceChildren(someone(a));
  photo.load(face).then(({ url }) => { if (n.face === face) n.replaceChildren(el('img', { src: url, alt: '' })); }, () => { n.face = ''; }); // the wallet's own pattern stays when it does not load
};
/** The name this wallet proved came in: put it beside the chosen one. */
export const proved = (a) => paint(low(a));
function paint(k) {
  for (const n of document.querySelectorAll(`.seal[data-who="${k}"]`)) seals.dress(n, k);
  for (const n of document.querySelectorAll(`[data-name="${k}"]`)) fillTag(n);
}

/** One signed change. values null takes the profile away. pictures: { face, cover } as files that are new. */
export async function save(who, n, values, pictures = {}, signed = () => {}) {
  const a = { who: low(who), n: n + 1, at: Date.now(), values };
  const signature = await signText((values ? rules.saveText : rules.removeText)({ ...a, contract: cfg.address })); signed();
  const send = {}; for (const [k, blob] of Object.entries(pictures)) if (blob && values?.[k]) send[k] = await base64(blob);
  const body = { ...a, signature, pictures: send };
  // The answer can get lost on a bad line. The very same change may be sent again, and it still counts once.
  for (let i = 0; ; i++) { try { await ask('profile', body); break; } catch (e) { if (i === 2 || (e.status && e.status < 500)) throw e; await new Promise((r) => setTimeout(r, 1500 * (i + 1))); } }
  keep(who, values); return a.n;
}
const base64 = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
export const report = (who, reason) => ask('profile-report', { who: low(who), reason }).then(() => true);
