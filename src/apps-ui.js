// The Apps page: other ways into Farcaster and Hypersnap. Look for one, open it, or put two or three side by side.
import { find, KINDS, listOf, MOST } from './apps.js';
import { has, toggle } from './device.js';
import { $, btn, el, icon, toast } from './ui.js';
const away = { target: '_blank', rel: 'noopener noreferrer' }, STAND = { meowdy: 'term', castline: 'term', snapdiff: 'pair', forkcaster: 'out' }; // for apps without a logo of their own
/** The way in from Find. */
export const card = () => el('a', { class: 'appsin', href: '#/apps' }, el('span', { class: 'pile', 'aria-hidden': 'true' }, ['farcaster', 'tabbycats', 'homiehouse'].map((id) => el('img', { src: `apps/${id}.webp`, alt: '', width: 44, height: 44 }))), el('span', {}, el('b', { textContent: 'Apps' }), el('small', { textContent: 'More ways into Farcaster and Hypersnap' })), icon('up'));

/** app: { main, go, head, none, share, show } */
export function make(app) {
  const { main, go, none } = app; let all = null, words = '', kind = 'all'; const picked = []; // ids, in the order they were picked
  const load = async () => { if (!all) { const r = await fetch('apps.json'); if (!r.ok) throw new Error('apps.json'); all = listOf(await r.json()); } return all; };
  const saved = (id) => has('apps', id), pic = (a, c = '') => el('span', { class: `apic ${c}`, 'aria-hidden': 'true' }, a.pic ? el('img', { src: a.pic, alt: '', width: 56, height: 56, decoding: 'async' }) : icon(STAND[a.id] ?? 'talk'));
  const bones = () => Array.from({ length: 6 }, () => el('div', { class: 'aapp bone' }, el('span', { class: 'apic' }), el('span', {}, el('i'), el('i'))));
  const sorry = (e) => { console.error(e); main.replaceChildren(app.head('Apps'), none('The list did not load.', 'Check your connection and try again.', btn('Try again', app.show, 'white'))); };
  const save = (a) => { const b = el('button', { type: 'button', class: 'icon keepit', onclick: () => { const on = toggle('apps', a.id); say(); toast(on ? 'Saved on this device' : 'Not saved any more'); } }, icon('keep')), say = () => { b.setAttribute('aria-pressed', String(saved(a.id))); b.setAttribute('aria-label', `Save ${a.name}`); }; say(); return b; };

  // ---------- picking some to put side by side ----------
  const pick = (a) => { const i = picked.indexOf(a.id); if (i >= 0) picked.splice(i, 1); else if (picked.length >= MOST) return toast(`${MOST} at most`, 'Take one out first.'); else picked.push(a.id); paintTray(); };
  const picker = (a, wordy) => { const b = el('button', { type: 'button', class: wordy ? 'btn' : 'addit', 'data-pick': a.id, onclick: () => pick(a) }); b.wordy = wordy; b.app = a.name; return b; };
  function paintTray() {
    for (const b of main.querySelectorAll('[data-pick]')) { const on = picked.includes(b.dataset.pick); b.setAttribute('aria-pressed', String(on)); if (b.wordy) b.textContent = on ? 'Picked' : 'Compare'; else b.replaceChildren(icon(on ? 'check' : 'plus')); b.setAttribute('aria-label', `Compare ${b.app}`); }
    const t = $('.tray', main); if (!t) return; t.hidden = !picked.length; const l = picked.map((id) => all.find((a) => a.id === id)).filter(Boolean);
    t.replaceChildren(el('span', { class: 'pile' }, l.map((a) => el('button', { type: 'button', 'aria-label': `Take ${a.name} out`, onclick: () => pick(a) }, pic(a)))), el('span', { class: 'grow', role: 'status', textContent: l.length < 2 ? 'Pick one more' : `${l.length} picked` }), l.length > 1 ? el('a', { class: 'btn', href: `#/apps/vs/${picked.join('+')}`, textContent: 'Side by side' }) : '');
  }
  const tray = () => el('div', { class: 'tray', role: 'group', 'aria-label': 'Picked to compare', hidden: true });

  // ---------- the list ----------
  async function list(r, stale) {
    const box = el('section', { class: 'apps', 'aria-label': 'Apps', 'aria-busy': 'true' }, bones()), say = el('p', { class: 'sr', role: 'status' });
    const inp = el('input', { type: 'search', value: words, placeholder: 'Feeds, audio, iPhone', 'aria-label': 'Find an app', enterKeyHint: 'search', maxLength: 60, autocomplete: 'off' });
    const row = el('div', { class: 'chan', role: 'group', 'aria-label': 'Kind of app' }, KINDS.map(([k, t]) => el('button', { type: 'button', class: 'other', 'data-kind': k, textContent: t, onclick: () => { kind = k; paint(); } })));
    main.replaceChildren(app.head('Apps'), el('p', { class: 'says' }, el('b', { textContent: 'More ways into Farcaster and Hypersnap.' }), ' The list is by ', el('a', { href: 'https://castcaster.com', ...away, textContent: 'Castcaster' }), '. Tap plus on two or three to compare them.'),
      el('form', { class: 'find', role: 'search', onsubmit: (e) => { e.preventDefault(); inp.blur(); } }, icon('find'), inp), row, say, box, tray());
    try { await load(); } catch (e) { return stale() || sorry(e); } if (stale()) return; box.removeAttribute('aria-busy');
    const nodes = new Map(all.map((a, i) => { const n = el('div', { class: 'aapp' }, el('a', { href: `#/apps/${a.id}` }, pic(a), el('span', {}, el('b', { textContent: a.name }), el('small', { textContent: a.good }))), picker(a)); n.style.setProperty('--i', i); return [a.id, n]; }));
    const everything = () => { kind = 'all'; words = inp.value = ''; paint(); };
    function paint() {
      for (const b of row.children) b.setAttribute('aria-pressed', String(b.dataset.kind === kind)); const l = find(all, { words, kind, saved });
      say.textContent = `${l.length} ${l.length === 1 ? 'app' : 'apps'}`;
      box.replaceChildren(...(l.length ? l.map((a) => nodes.get(a.id)) : [kind === 'saved' && !words ? none('No apps saved yet.', 'Open an app and tap the bookmark to keep it here. Only on this device.', btn('See all', everything, 'white')) : none('No app like that.', 'Try another word.', btn('See all', everything, 'white'))]));
      paintTray();
    }
    inp.oninput = () => { words = inp.value; paint(); }; paint();
  }

  // ---------- one app ----------
  const points = (title, l, c) => l.length > 0 && el('section', { class: `points ${c}` }, el('h2', { textContent: title }), el('ul', {}, l.map((t) => el('li', {}, icon(c === 'good' ? 'check' : 'flag'), el('span', { textContent: t })))));
  async function one(r, stale) {
    main.replaceChildren(app.head('Apps'), el('div', { class: 'aone' }, bones()[0])); try { await load(); } catch (e) { return stale() || sorry(e); } if (stale()) return;
    const a = all.find((x) => x.id === r.app); if (!a) return main.replaceChildren(app.head('Apps'), none('That app is not on the list.', 'It may have been taken off.', btn('See all apps', () => go('#/apps'), 'white')));
    document.title = `${a.name} | Zocial`;
    main.replaceChildren(app.head('Apps', save(a)), el('article', { class: 'aone' },
      el('div', { class: 'atop' }, pic(a, 'big'), el('div', {}, el('h1', { textContent: a.name }), el('p', { textContent: a.tag }))), el('p', { class: 'about', textContent: a.about }),
      el('div', { class: 'does2' }, el('a', { class: 'btn white', href: a.url, ...away }, `Open ${a.name}`, icon('up')), picker(a, true)),
      points('What people like', a.likes, 'good'), points('Things to weigh', a.weighs, 'weigh'), a.fit && el('section', { class: 'points' }, el('h2', { textContent: 'On Hypersnap' }), el('p', { textContent: a.fit })),
      el('p', { class: 'hush2' }, 'Apps change. Check for yourself before you connect a wallet.', a.source && a.source !== a.url && el('a', { href: a.source, ...away, textContent: 'Where this comes from' }))), tray()); paintTray();
  }

  // ---------- side by side ----------
  async function versus(r, stale) {
    main.replaceChildren(app.head('Side by side')); try { await load(); } catch (e) { return stale() || sorry(e); } if (stale()) return;
    const l = r.apps.map((id) => all.find((a) => a.id === id)).filter(Boolean);
    if (l.length < 2) return main.replaceChildren(app.head('Side by side'), none('Pick two apps first.', 'Tap the plus next to an app, then one more.', btn('See all apps', () => go('#/apps'), 'white')));
    picked.splice(0, MOST, ...l.map((a) => a.id));
    const line = (title, f) => el('section', {}, el('h2', { textContent: title }), el('div', { class: 'cells' }, l.map((a) => el('div', { class: 'cell' }, el('p', { class: 'whose' }, pic(a), a.name), f(a)))));
    const words1 = (k) => (a) => el('p', { textContent: a[k] }), dots = (k) => (a) => el('ul', {}, a[k].map((t) => el('li', { textContent: t })));
    main.replaceChildren(app.head('Side by side', el('button', { type: 'button', class: 'icon', 'aria-label': 'Share', onclick: () => app.share({ words: `${l.map((a) => a.name).join(' or ')}?`, url: location.href }) }, icon('send'))),
      el('div', { class: 'versus', 'data-n': l.length },
        el('div', { class: 'cells heads2' }, l.map((a) => el('div', { class: 'cell' }, el('a', { href: `#/apps/${a.id}` }, pic(a, 'big'), el('b', { textContent: a.name })), el('a', { class: 'btn', href: a.url, ...away, 'aria-label': `Open ${a.name}` }, 'Open', icon('up'))))),
        line('Good for', words1('good')), line('What it is', words1('about')), line('What people like', dots('likes')), line('Things to weigh', dots('weighs')), line('On Hypersnap', words1('fit'))));
  }
  return { list, one, versus };
}
