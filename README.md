# Zocial

Our own social app where every post is words written on Base, signed from your own wallet. Asked for by Zaal, 24 Dec 2026.

**State: moving to https://zocial.thezao.com/ (27 Dec 2026, its permanent address, waiting for its DNS record). The old address, zaodevz.github.io/zocial, will send people there once it opens.** Contract on Base: `0x81db723b6769aaf2380c45062580fc73ad050d99`.

| Part | What it is |
| --- | --- |
| `contract/Zocial.sol` | Keeps the words, the number, who answered whom, reactions, and the fingerprint of a photo. Two things can be written: `post` and `react`. No owner, no fee, no edit, no delete |
| `public/` | The whole site. `config.json` says which contract, database and photo folder it uses |
| `src/` | The app: `base.js` (Base and wallets), `photo.js`, `app.js` (the pages), `ui.js`, `text.js`, `device.js`, `seal.js` |
| `supabase/` | The database: photo files, what the app hides, and reports. The posts are not in it |
| `practice/` | CC0 sample photos for practice mode only |

## Try it

```
npm install
npm run build
npm run practice        # http://127.0.0.1:3420, pretend wallet, no money, wiped on close
npm test                # contract, database and text rules
node test/browser.mjs   # uses the practice site in a real Chrome
node test/app.mjs       # acts like a phone: install, wallet list, both wallets open
```

## How photos work

The photo is made smaller on the writer's device, which also removes the hidden place and camera data. Its fingerprint (sha256) goes on Base with the words. Then the file goes to our storage, which takes it only if a post on Base carries that same fingerprint. The app checks the fingerprint again before it shows a photo, so nobody can swap one.

To take a picture down, from a post or a profile, run one line in the database: `update photos set taken_down_at = now() where hash = '...'`. Our pages stop showing it. The function deletes the file itself the next time anyone opens Zocial, and `file_gone_at` then says when. That same file can never be sent again. A copy someone's browser or the network already holds can stay up to a day, and a picture that was saved again with small changes counts as a new one.

To hide something in the app, add a row to `hidden`: kind `post`, `person` (posts and profile) or `profile` (only the picture, name and words, with the wallet as the value).

Reports land in four tables, and nobody is told when one comes in, so look at them: `reports` for posts, `casual_reports` for casual posts, `casual_story_reports` for stories, `profile_reports` for profiles. When one is dealt with, set `handled_at`.

## Profiles

A person can put a picture, cover, name, words, links, a song and one post on their page (`#/me`). The wallet signs one free message, and it is kept in `profiles`, not on Base, so it can be changed and removed. The rules are in `supabase/functions/zocial/profile.mjs`. The wallet or its ENS name always shows beside a chosen name.

Some names are kept. Our own (ZAO, The ZAO, Zocial, ZAO CreatorZ) are for nobody. "Zaal", with BetterCallZaal, and "IMan Afrikah" are only for the wallets in the function's setting `PROTECTED_NAMES`, which is empty at first, so then nobody can use them. It holds whole wallet addresses: `{"Zaal":["0x..."],"IMan Afrikah":["0x..."]}`. Taking a wallet off the list does not remove a name it already saved: hide that profile. It stops exact names and close look-alikes, not every clever spelling, so the wallet beside the name is what counts.

## A song over a post

The Music button on every writing page opens the crate: every song on SONGCHAINN, most played first, each one playing as you flip to it. Then the song plays from the top and you tap when it hits. That is where it starts on your post.

It goes into the post as an ordinary SONGCHAINN link with the second at the end (`#t=72`), so nothing new is kept anywhere and it works on Base, in casual and on Hypersnap. In Zocial the post performs the song: words move with their own part of the sound, a photo breathes with the bass. After one tap for sound, scrolling mixes each post's song into the next (`src/decks.js`). People who ask their device for less motion get the song without the moving.

Every play of a SONGCHAINN song in Zocial counts as a stream: once per play, after 30 seconds heard (`src/streams.js`). Practice songs only count inside practice.

Try it with practice songs: `ZOCIAL_DROPS=1 npm run practice`. With the real ones, where plays do count: `ZOCIAL_SONGS=https://www.songchainn.com npm run practice`. Checks: `node test/drop.mjs`.

## Farcaster and Hypersnap, each by itself

They are two networks, and a post can be on one and not the other. Hypersnap (`#/snap`, lilac) can be read and written here. Farcaster (`#/far`, violet) is read from its public node, `snap.farcaster.xyz`. That node turns away a post sent from a web page (checked 28 Dec 2026), so writing, liking and answering open Farcaster with everything filled in. We cannot see whether someone then pressed post, so their words stay on their device until they press Start over.

A few old channels, like /music, sit under an address of their own: the short list is `OLD` in `src/snap.js`.

## Apps

`#/apps` shows the list Castcaster keeps: find one, save it, or put two or three side by side. `public/apps.json` and `public/apps/` are made by `node scripts/apps.mjs`, which reads their repository. Run it when their list changes. An app without a logo of its own gets a plain sign.

## Likes that do not ask each time

The first time you like someone, your wallet signs one free message: this device may like that person's posts for 90 days. After that a like is one tap. Under Your wallet, Likes, you can pick once for each new person, once for everyone, or every like on Base.

The device signs each like with its own key. The browser made that key and does not give it out, and all it can do is like. These likes are kept in our database with their signatures (`allowed` and `likes`), not on Base, so they cost nothing. The rules are in `supabase/functions/zocial/likes.mjs`. If the server does not answer, likes go on Base as before.

To put casual mode and the new feed online: merge to `main`, run the three `supabase/migrations/20261226*.sql` files in order of name, deploy the function, then publish the site, in that order. The publish script stops on any other branch.

### Stories

A story is part of casual: a photo, words, or both, for everyone or for friends, up to 20 at once. It ends after 24 hours. From then the database stops giving it out, and the next visit to Zocial by anyone deletes the row, the views, the hearts and the file. Photos sit in a closed folder (`stories`) and open only through an address that works for an hour. The writer sees who looked. Reports land in `casual_story_reports`. Rules: `supabase/functions/zocial/stories.mjs` and `supabase/migrations/20270102120000_stories.sql`. The idea of how they work comes from Fatline; no code was taken. Check it with `node test/stories-page.mjs <folder for pictures>`.

To put stories online: run `supabase/migrations/20270102120000_stories.sql`, deploy the function, then publish the site, in that order.

## Putting it online, in this order

1. `node scripts/launch.mjs` opens a page on this PC that launches the contract from your own wallet and fills in `public/config.json`. Then `node scripts/verify-source.mjs <address>`.
2. The Supabase project and its tables are done (free org "Zocial", project "zocial"). Put the contract address in `supabase/functions/zocial/index.ts`, then deploy that function.
3. The database address is already in `public/config.json` and in `connect-src`.
4. `sh scripts/publish.sh` puts `public/` online. Zocial must keep an address of its own: casual mode and Hypersnap keep a key in the browser, and sites on one address can use each other's. Then test one real post with a photo and one reaction.

## Known limits

- Anyone can post, so spam can only be hidden, not stopped.
- Search, Music, Most answered and New here look at the newest 300 posts.
- Following and Saved stay on one device. So does the approval to like without asking.
- If someone likes without asking, then writes a like on Base outside this app, it counts twice.
- A photo needs our storage to show. The words do not.
- The first real post (No. 1, with a photo) worked on 24 Dec 2026. Not every wallet and phone has been tried, and the contract has had no outside review.
