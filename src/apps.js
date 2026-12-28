// The apps for Farcaster and Hypersnap. castcaster.com keeps the list; this reads it. No screens in here.
import { clean } from './text.js';
export const FROM = 'https://castcaster.com', MOST = 3; // MOST: how many fit side by side
export const KINDS = [['all', 'All'], ['social', 'Social'], ['community', 'Community'], ['tools', 'Tools'], ['hypersnap', 'On Hypersnap'], ['saved', 'Saved']];
const line = (v, most) => clean(typeof v === 'string' ? v : '').replace(/\s+/g, ' ').slice(0, most), lines = (v) => (Array.isArray(v) ? v : []).map((x) => line(x, 400)).filter(Boolean).slice(0, 6);
const link = (v) => { try { const u = new URL(v, FROM + '/'); return u.protocol === 'https:' && !u.username ? u.href : ''; } catch { return ''; } };
/** The list as we use it. It comes from another site, so every part is checked, and an app without a name or a link is left out. */
export function listOf(raw) {
  const had = new Set();
  return (Array.isArray(raw) ? raw : []).slice(0, 200).map((a) => {
    const id = typeof a?.id === 'string' && /^[a-z0-9][a-z0-9-]{0,39}$/.test(a.id) ? a.id : '', name = line(a?.name, 40), url = link(a?.url || 'x:');
    if (!id || had.has(id) || !name || !url) return null; had.add(id);
    return { id, name, kind: ['social', 'community', 'tools'].includes(a.kind ?? a.category) ? a.kind ?? a.category : 'social', tag: line(a.tag, 80), good: line(a.good, 120), about: line(a.about ?? a.summary, 600), likes: lines(a.likes ?? a.pros), weighs: lines(a.weighs ?? a.cons), fit: line(a.fit, 400), url,
      source: /^https:/.test(a.source) ? link(a.source) : '', logo: a.logo ? link(a.logo) : '', ...(/^(apps\/[a-z0-9-]+\.(webp|png)|icon-192\.png)$/.test(a.pic) && { pic: a.pic }) };
  }).filter(Boolean);
}
/** Does the list say this app uses Hypersnap? The same rule castcaster.com has. */
export const onHypersnap = (a) => [a.tag, a.about, a.good, ...a.likes].join(' ').toLowerCase().includes('hypersnap');
/** saved: a test for an app's id. Every word typed has to be somewhere in what we know of the app. */
export function find(list, { words = '', kind = 'all', saved = () => false } = {}) {
  const w = clean(words).toLowerCase().split(/\s+/).filter(Boolean);
  return list.filter((a) => (kind === 'all' || (kind === 'saved' ? saved(a.id) : kind === 'hypersnap' ? onHypersnap(a) : a.kind === kind)) && w.every((x) => [a.name, a.tag, a.good, a.about, a.fit, ...a.likes, ...a.weighs].join(' ').toLowerCase().includes(x)));
}
