// Main Farcaster inside Zocial, read straight from its public node. That node takes nothing from a web page, so writing, liking and
// answering happen on Farcaster itself: we open it with everything filled in. Violet means Farcaster, lilac means Hypersnap.
import { adder, withAdded } from './attach.js';
import * as casual from './casual.js';
import { has, note, toggle } from './device.js';
import * as snap from './snap.js';
import { bytes, clean, pieces } from './text.js';
import { $, btn, el, icon, round, toast } from './ui.js';
const MOST = 1024, NET = 'Farcaster', away = { target: '_blank', rel: 'noopener noreferrer' };

/** app: { main, go, logo, none, modes, says, back, show, cast, look, hidden, snap } */
export function make(app) {
  const { main, go, none } = app, last = () => (snap.isChannel(note('snapch')) ? note('snapch') : 'zao');
  const noAnswer = () => none('Farcaster did not answer.', 'Its public computer may be busy. Try again in a moment.', btn('Try again', app.show, 'white'));

  async function read(r, stale) {
    casual.setMode('far'); const s = app.snap(), ch = r.channel ?? last(); note('snapch', ch); if (!s.known('').includes(ch) && !has('schannels', ch)) toggle('schannels', ch);
    const box = el('section', { class: 'list2', 'aria-label': `Posts in ${ch} on Farcaster`, 'aria-busy': 'true' }, s.bones());
    main.replaceChildren(el('header', { class: 'top' }, el('div', { class: 'bar' }, app.logo())), app.modes('far'), el('div', { class: 'saysrow' }, app.says('The main Farcaster network.', 'Read it here. To post, like or answer, Farcaster opens.')),
      el('nav', { class: 'chan', 'aria-label': 'Channels' }, s.known(ch).map((c) => el('a', { href: `#/far/${c}`, 'aria-current': c === ch ? 'page' : null, textContent: `/${c}` })), el('button', { type: 'button', class: 'other', textContent: 'Another', onclick: () => s.pickChannel((c) => go(`#/far/${c}`)) })), box);
    const row = $('.chan'), on = $('.chan [aria-current]'); row.scrollLeft = on.offsetLeft - row.offsetLeft - (row.clientWidth - on.offsetWidth) / 2;
    try {
      const list = (await snap.channel(ch, NET, { size: 40 })).filter((c) => !app.hidden(c)); if (stale()) return; box.removeAttribute('aria-busy');
      box.replaceChildren(...(list.length ? list.map((c) => app.cast(c)) : [none(`Nothing in /${ch} on Farcaster.`, 'Check the name, or look for it on Hypersnap.', btn('Look on Hypersnap', () => go(`#/snap/${ch}`), 'white'))])); app.look();
    } catch (e) { if (stale()) return; console.error(e); box.removeAttribute('aria-busy'); box.replaceChildren(noAnswer()); }
  }
  /** One post with its answers. */
  async function one(r, stale) {
    const box = el('section', { class: 'list2', 'aria-label': 'Post and answers', 'aria-busy': 'true' }, app.snap().bones()); main.replaceChildren(el('header', { class: 'top' }, el('div', { class: 'bar' }, round('back', 'Back', app.back), el('h1', { textContent: 'Post' }))), box);
    try {
      const at = { ...snap.keyParts(r.cast), net: NET }, [c, l] = await Promise.all([snap.one(r.cast, NET), snap.answersTo(at).catch(() => null)]); if (stale()) return; box.removeAttribute('aria-busy');
      if (!c) return box.replaceChildren(none('This post is gone.', 'Its writer deleted it, or it never reached Farcaster.', btn('Back to Farcaster', () => go('#/far'), 'white')));
      const back = (l ?? []).filter((x) => !app.hidden(x));
      box.replaceChildren(app.hidden(c) ? el('div', { class: 'hid' }, el('span', { textContent: 'This post is hidden here.' })) : app.cast(c), el('a', { class: 'askrow', href: snap.pageOf(c), ...away }, el('span', { class: 'askbox', textContent: 'Answer on Farcaster' })),
        el('h2', { class: 'h', textContent: !l ? 'The answers did not load' : back.length ? `${back.length} ${back.length === 1 ? 'answer' : 'answers'}` : 'No answers yet' }), ...back.map((x) => app.cast(x))); app.look();
    } catch (e) { if (stale()) return; console.error(e); box.removeAttribute('aria-busy'); box.replaceChildren(noAnswer()); }
  }
  /** Write here, post there. The words stay on this device until the person starts over, as we cannot see whether they pressed post. */
  function write() {
    casual.setMode('far'); let ch = last(); const s = app.snap();
    const t = el('textarea', { 'aria-label': 'Your post on Farcaster', placeholder: 'What do you want to say?', value: note('fardraft') }), count = el('span', { class: 'count', role: 'status' }), err = el('p', { class: 'err' });
    const send = el('a', { class: 'act', ...away, onclick: (e) => { if (send.getAttribute('aria-disabled')) return e.preventDefault(); toast('Now press post on Farcaster', 'Your words stay here in case you need them again.'); } }, 'Open Farcaster to post', icon('out'));
    const pick = el('button', { type: 'button', class: 'cto', onclick: () => s.pickChannel((c) => { ch = c; note('snapch', c); check(); }) }), over = el('button', { type: 'button', class: 'plain2', textContent: 'Start over', onclick: () => { t.value = ''; check(); t.focus(); } });
    const extra = adder(() => check());
    const check = () => {
      note('fardraft', t.value); pick.replaceChildren(icon('talk'), `/${ch}`); pick.setAttribute('aria-label', `Channel: ${ch}`); over.hidden = !t.value;
      let words = clean(withAdded(t.value, extra.now())); const n = bytes(words), links = [...new Set(pieces(words).filter((x) => x.url).map((x) => x.text))].slice(0, 2);
      for (const l of [...links].reverse()) if (words.endsWith(l)) words = words.slice(0, -l.length).trimEnd(); // a link at the end shows as a card there, so it is not said twice
      count.textContent = n > MOST ? 'Too long' : n > 320 ? 'A long post' : n > 260 ? `${320 - n} left` : ''; count.classList.toggle('bad', n > MOST); err.textContent = n > MOST ? 'Cut some words and you can post it.' : '';
      if (n > 0 && n <= MOST) { send.removeAttribute('aria-disabled'); send.setAttribute('href', snap.penOf(words, links, ch)); } else { send.setAttribute('aria-disabled', 'true'); send.removeAttribute('href'); }
    };
    main.replaceChildren(el('div', { class: 'pen' }, el('div', { class: 'bar' }, round('shut', 'Close', () => go('#/far')), count), app.modes('far', true), t, extra.box, err, el('div', { class: 'row' }, extra.buttons, pick, over),
      el('p', { class: 'fine' }, el('b', { textContent: 'You post it on Farcaster.' }), ' It opens with your words in it, and you press post there.'), send));
    t.oninput = check; check(); t.focus({ preventScroll: true });
  }
  return { read, one, write };
}
