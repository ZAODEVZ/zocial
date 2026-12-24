# Zocial

Our own social app where every post is words written on Base, signed from your own wallet. Asked for by Zaal, 24 Dec 2026.

**State: live at https://zaodevz.github.io/zocial/ (24 Dec 2026).** Contract on Base: `0x81db723b6769aaf2380c45062580fc73ad050d99`. The first real post with a wallet has not been made yet.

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

To take a photo down, in the database: delete the file from the `photos` bucket, then `update photos set taken_down_at = now() where hash = '...'`. It can never be sent again. To hide a post or person in the app: add a row to `hidden`. Reports are in `reports`.

## Putting it online, in this order

1. `node scripts/launch.mjs` opens a page on this PC that launches the contract from your own wallet and fills in `public/config.json`. Then `node scripts/verify-source.mjs <address>`.
2. The Supabase project and its tables are done (free org "Zocial", project "zocial"). Put the contract address in `supabase/functions/zocial/index.ts`, then deploy that function.
3. The database address is already in `public/config.json` and in `connect-src`.
4. `sh scripts/publish.sh` puts `public/` online. Then test one real post with a photo and one reaction.

## Known limits

- Anyone can post, so spam can only be hidden, not stopped.
- Search, Music, Most answered and New here look at the newest 300 posts.
- Following and Saved stay on one device.
- A photo needs our storage to show. The words do not.
- Base Account and MetaMask on a phone open correctly in tests, but no real person has signed with them on a real phone or Safari yet. The contract has had no outside review.
