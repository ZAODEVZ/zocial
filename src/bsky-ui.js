// Bluesky inside Zocial, to read: what is popular, a topic, one person, one post with its answers. Liking and answering happen on Bluesky.
import * as bsky from './bsky.js';
import { typed } from './bsky-names.js';
import * as casual from './casual.js';
import { all, has, toggle } from './device.js';
import { $, btn, el, round, sheet, toast } from './ui.js';
const TOPICS = ['music', 'hiphop', 'web3'];

/** app: { main, go, logo, none, modes, says, back, show, sky, look, hidden } */
export function make(app) {
  const { main, go, none } = app, hidden = (c) => app.hidden(c.did, c.key);
  const bones = () => Array.from({ length: 3 }, () => el('article', { class: 'post2 cast bone' }, el('div', { class: 'by' }, el('span', { class: 'face' }), el('div', {}, el('i'))), el('i'), el('i')));
  const known = (t) => [...new Set([t, ...TOPICS, ...all('btopics')].filter(Boolean))].slice(0, 14);
  const pick = () => sheet('Find on Bluesky', (close) => {
    const inp = el('input', { autocapitalize: 'none', autocomplete: 'off', spellcheck: false, maxLength: 254, 'aria-label': 'A topic or a name', placeholder: '#topic or @name' }), err = el('p', { class: 'err', role: 'status' });
    const use = () => { const t = typed(inp.value); if (!t) { err.textContent = 'Type a topic like #music, or a name like @zaal.bsky.social.'; return inp.focus(); } close(); go(t.who ? `#/bsky/u/${t.who}` : `#/bsky/t/${t.topic}`); };
    inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); use(); } };
    return [el('h2', { textContent: 'Find on Bluesky' }), el('label', { class: 'field' }, inp), err, btn('Open it', use, 'white')];
  });
  const noAnswer = (again) => none('Bluesky did not answer.', 'It is run by other people, so this can happen. Try again in a moment.', btn('Try again', again, 'white'));

  async function read(r, stale) {
    casual.setMode('bsky'); const { topic, who } = r; if (topic && !TOPICS.includes(topic) && !has('btopics', topic)) toggle('btopics', topic);
    const get = (before) => (who ? bsky.by(who, before) : topic ? bsky.topic(topic) : bsky.popular(before));
    const box = el('section', { class: 'list2', 'aria-label': who ? 'Posts from one person on Bluesky' : topic ? `Posts about ${topic} on Bluesky` : 'Popular on Bluesky', 'aria-busy': 'true' }, bones());
    const chip = (label, href, on) => el('a', { href, 'aria-current': on ? 'page' : null, textContent: label });
    main.replaceChildren(el('header', { class: 'top' }, el('div', { class: 'bar' }, app.logo())), app.modes('bsky'), el('div', { class: 'saysrow' }, app.says('Read Bluesky here.', 'To like or answer, the post opens on Bluesky.')),
      el('nav', { class: 'chan', 'aria-label': 'What to read' }, chip('Popular', '#/bsky', !topic && !who), who && chip(who.startsWith('did:') ? 'One person' : `@${who}`, `#/bsky/u/${who}`, true), known(topic).map((t) => chip(`#${t}`, `#/bsky/t/${t}`, t === topic)), el('button', { type: 'button', class: 'other', textContent: 'Another', onclick: pick })), box);
    const row = $('.chan'), on = $('.chan [aria-current]'); row.scrollLeft = on.offsetLeft - row.offsetLeft - (row.clientWidth - on.offsetWidth) / 2;
    const seen = new Set(), more = el('div', { class: 'older' }, btn('Older posts', () => step())); let before, any = false, busy = false;
    const step = async () => {
      if (busy) return; busy = true; $('button', more).disabled = true;
      try {
        // A page can be all from people you hid, or posts we leave out: keep reading, up to four pages for one press.
        let fresh = [], got, shy = false, hid = '';
        for (let i = 0; i < 4 && !fresh.length; i++) { got = await get(before); if (stale()) return; shy ||= Boolean(got.shy); if (got.did && has('muted', `bsky:${got.did}`)) hid = got.did; fresh = got.posts.filter((c) => !seen.has(c.key) && !hidden(c)); for (const c of fresh) seen.add(c.key); const same = got.next === before; before = got.next; if (!before || same || shy || hid) { before = ''; break; } }
        if (!any) { box.replaceChildren(); box.removeAttribute('aria-busy'); if (who && fresh[0]?.handle) { const a = $('.chan [aria-current]'); if (a) a.textContent = `@${fresh[0].handle}`; } }
        more.remove(); any ||= fresh.length > 0; box.append(...fresh.map((c) => app.sky(c)));
        if (before) box.append(more);
        else if (topic && any) box.append(el('a', { class: 'askrow', href: bsky.topicPage(topic), target: '_blank', rel: 'noopener noreferrer' }, el('span', { class: 'askbox', textContent: `More about #${topic} on Bluesky` })));
        else if (!any) box.append(shy ? none('Only for people signed in to Bluesky.', 'This person asked apps like Zocial not to show their posts.', btn('Back to popular', () => go('#/bsky'), 'white')) : hid ? none('You hid this person.', 'Only on this device. They do not know.', btn('Show them again', () => { toggle('muted', `bsky:${hid}`); app.show(); }, 'white')) : none(who ? 'No posts to show.' : topic ? `Nothing about #${topic} yet.` : 'Nothing to show right now.', 'Try another topic or name.', btn('Another', pick, 'white')));
        app.look();
      } catch (e) {
        if (stale()) return; if (!e.gone) console.error(e);
        if (any) toast('Could not read more', 'Bluesky did not answer. Try again in a moment.');
        else { box.removeAttribute('aria-busy'); box.replaceChildren(who && e.gone ? none('Nobody has that name on Bluesky.', 'Check the spelling. Names look like zaal.bsky.social.', btn('Another', pick, 'white')) : noAnswer(app.show)); }
      } finally { busy = false; $('button', more).disabled = false; }
    };
    await step();
  }
  /** One post with its answers. */
  async function one(r, stale) {
    const box = el('section', { class: 'list2', 'aria-label': 'Post and answers', 'aria-busy': 'true' }, bones()); main.replaceChildren(el('header', { class: 'top' }, el('div', { class: 'bar' }, round('back', 'Back', app.back), el('h1', { textContent: 'Post' }))), box);
    try {
      const { post, answers } = await bsky.thread(r.sky); if (stale()) return; box.removeAttribute('aria-busy');
      if (!post) return box.replaceChildren(none('This post is not here.', 'Its writer deleted it, or it is one we do not show.', btn('Back to Bluesky', () => go('#/bsky'), 'white')));
      const l = answers.filter((c) => !hidden(c));
      box.replaceChildren(hidden(post) ? el('div', { class: 'hid' }, el('span', { textContent: 'This post is hidden here.' })) : app.sky(post), el('a', { class: 'askrow', href: post.page, target: '_blank', rel: 'noopener noreferrer' }, el('span', { class: 'askbox', textContent: 'Answer on Bluesky' })),
        el('h2', { class: 'h', textContent: l.length ? `${l.length} ${l.length === 1 ? 'answer' : 'answers'}` : post.answers ? 'No answers to show here' : 'No answers yet' }), ...l.map((c) => app.sky(c))); app.look();
    } catch (e) { if (stale()) return; console.error(e); box.removeAttribute('aria-busy'); box.replaceChildren(noAnswer(app.show)); }
  }
  return { read, one };
}
