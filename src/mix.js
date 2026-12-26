// The order of the home feed. Posts by time, and between them songs and battles, so it never reads as one long list of the same thing.
/** Nobody gets more than two in a row. The third waits until someone else has spoken. */
export function takeTurns(posts, who) {
  const out = [], wait = [];
  const fits = (p) => !(out.length > 1 && who(out.at(-1)) === who(p) && who(out.at(-2)) === who(p));
  for (const p of posts) { if (fits(p)) out.push(p); else { wait.push(p); continue; } while (wait.length && fits(wait[0])) out.push(wait.shift()); }
  return [...out, ...wait];
}
/** Songs in a new order each day, one artist after another, the same for everybody that day. It opens with one of the four artists people play most. songs: the most played first. */
export function forToday(songs, day = Math.floor(Date.now() / 864e5)) {
  const by = new Map(); for (const s of songs) by.set(s.artist, [...(by.get(s.artist) ?? []), s]);
  const rows = [...by.values()], out = []; if (rows.length) rows.unshift(...rows.splice(day % Math.min(4, rows.length), 1));
  for (let i = 0; out.length < songs.length; i++) for (let r = 0; r < rows.length; r++) { const row = rows[r]; if (i < row.length) out.push(row[(i + day) % row.length]); }
  return out;
}
/** A song after every third post and a battle after every fifth. When the posts run out, what is left follows. song: whether to open with one. */
export function mix(posts, songs, battles, { song = false } = {}) {
  const out = [], s = [...songs], b = [...battles]; if (song && s.length) out.push(s.shift());
  posts.forEach((p, i) => { out.push(p); if (i % 3 === 1 && s.length) out.push(s.shift()); if (i % 5 === 3 && b.length) out.push(b.shift()); });
  while (s.length || b.length) { out.push(...s.splice(0, 2)); if (b.length) out.push(b.shift()); }
  return out;
}
