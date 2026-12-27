// A pretend Bluesky for the practice site. Nothing leaves this computer. It has the posts that must not be shown too, so a check can see they are not.
export function makeBsky({ now }) {
  let down = false; const did = (c) => `did:plc:${c.repeat(24)}`, time = (min) => new Date((now - min * 60) * 1000).toISOString();
  const who = { mara: ['a', 'Mara Keys', []], tunde: ['b', 'Tunde Drums', []], quiet: ['c', 'Quiet One', ['!no-unauthenticated']], loud: ['d', 'Loud One', []] };
  const author = (k) => ({ did: did(who[k][0]), handle: `${k}.example.com`, displayName: who[k][1], labels: who[k][2].map((val) => ({ val })) });
  const post = (n, k, text, min, more = {}) => ({ uri: `at://${did(who[k][0])}/app.bsky.feed.post/post${n}`, author: author(k), record: { text, createdAt: time(min), ...more.record }, indexedAt: time(min), likeCount: more.likes ?? 0, replyCount: more.answers ?? 0, labels: (more.labels ?? []).map((val) => ({ val })), ...(more.embed && { embed: more.embed }) });
  const link = { $type: 'app.bsky.embed.external#view', external: { uri: 'https://a.example/song', title: 'A song' } };
  const l = [post(1, 'mara', 'First take, no edits <b>x</b> #music', 10, { likes: 1200, answers: 2 }), post(2, 'tunde', 'New drum pack is up. I spent two weeks on the snare alone, and it still is not the snare in my head. #music', 25, { likes: 1, embed: link }), post(3, 'quiet', 'Not for strangers #music', 5), post(4, 'loud', 'A labelled one #music', 6, { labels: ['porn'] }), post(5, 'loud', 'From the future', -600)];
  const answers = [post(6, 'tunde', 'That last note.', 4), post(7, 'quiet', 'Hidden answer', 3)], older = [post(8, 'mara', 'An older one', 900)];
  return { set: (how) => { down = how === 'down'; }, handle(path, q) {
    if (down) return [503, { error: 'Down' }]; const what = path.split('/').pop(), feed = (x) => x.map((p) => ({ post: p }));
    if (what === 'app.bsky.feed.getFeed') return [200, q.get('cursor') ? { feed: feed(older) } : { feed: feed(l), cursor: 'more' }];
    if (what === 'app.bsky.feed.searchPosts') return [200, { posts: l.filter((p) => p.record.text.toLowerCase().includes(q.get('q'))) }];
    if (what === 'app.bsky.feed.getAuthorFeed') { const a = q.get('actor'), k = Object.keys(who).find((x) => [`${x}.example.com`, did(who[x][0])].includes(a)); if (!k) return [400, { error: 'InvalidRequest', message: 'Profile not found' }]; return [200, { feed: [...feed(l.filter((p) => p.author.handle === `${k}.example.com`)), { post: l[1], reason: { $type: 'app.bsky.feed.defs#reasonRepost' } }] }]; }
    if (what === 'app.bsky.feed.getPostThread') { const p = [...l, ...older, ...answers].find((x) => x.uri === q.get('uri')); return p ? [200, { thread: { post: p, replies: p === l[0] ? answers.map((x) => ({ post: x })) : [] } }] : [400, { error: 'NotFound' }]; }
    return [404, {}];
  } };
}
