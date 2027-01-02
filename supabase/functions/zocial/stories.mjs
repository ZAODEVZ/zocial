// Stories: part of casual mode. A photo, words, or both, for everyone or for friends, gone after 24 hours.
// The same device key signs them, see casual.mjs. Who may see one is decided in the database (casual_story_open), never in the app.
export const WORDS = 280, AT_ONCE = 20, PHOTO = 500_000, STORY_TO = ['everyone', 'friends'];
const isId = (n) => Number.isSafeInteger(n) && n > 0;
const no = (status, error) => ({ status, body: { error } }), yes = (body = { ok: true }, status = 200) => ({ status, body });
const GONE = 'That story is gone.';

/** The photo comes inside the signed request, so the device signs the picture too. */
function bytesOf(s) { try { return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); } catch { return null; } }

/** What the device may ask for. clean and jpegSize come from the files that already have them. */
export const storyAsks = (clean) => ({
  async story({ who, at, body }, deps, { jpegSize }) {
    if (typeof body.text !== 'string' || !STORY_TO.includes(body.to) || !(body.photo === undefined || typeof body.photo === 'string')) return no(400, 'That story is not complete.');
    const text = clean(body.text); let bytes = null;
    if ([...text].length > WORDS) return no(400, `That is too long. The most is ${WORDS} characters.`);
    if (body.photo !== undefined) {
      bytes = bytesOf(body.photo); const size = bytes && jpegSize(bytes);
      if (!size || !size.width || !size.height || size.width > 4096 || size.height > 4096) return no(415, 'That is not a photo we can take.');
      if (bytes.length > PHOTO) return no(413, 'That photo is too big.');
    }
    if (!text && !bytes) return no(400, 'Add a photo or some words first.');
    const id = await deps.storyWrite({ who, text, to: body.to, at, bytes });
    if (id === 'slow') return no(429, 'That is a lot at once. Try again in a while.');
    if (id === 'full') return no(429, `You have ${AT_ONCE} stories up. Delete one, or wait for the first to end.`);
    return id ? yes({ id }, 201) : no(409, 'That one is already up.');
  },
  async stories({ who }, deps) { return yes({ stories: await deps.storyList(who) }); },
  async look({ who, body }, deps) {
    if (!isId(body.id) || !(body.heart === undefined || typeof body.heart === 'boolean')) return no(400, 'Which story?');
    return (await deps.storyLook(who, body.id, body.heart ?? null)) ? yes() : no(404, GONE);
  },
  async viewers({ who, body }, deps) { return isId(body.id) ? yes({ viewers: await deps.storyViewers(who, body.id) }) : no(400, 'Which story?'); },
  async unstory({ who, body }, deps) { return isId(body.id) ? ((await deps.storyRemove(who, body.id)) ? yes() : no(404, GONE)) : no(400, 'Which story?'); },
});
/** Anyone, with no wallet: only what is for everyone. */
export const openStories = async (deps) => yes({ stories: await deps.storyList(null) });
