# Zsocial

Our own social app where every post is words written on Base, signed from your own wallet. Asked for by Zaal, 24 Dec 2026.

**State: built and tested on one PC. Not on Base yet, not online yet.**

- `contract/Zsocial.sol` keeps the words on Base. One write function, `post`. No owner, no fee, no edit, no delete.
- `public/` is the whole site. No server and no keys. It reads the feed straight from the contract.
- `public/config.json` says which chain and contract the site uses.
- `public/hidden.json` hides posts or people in our app only. The words stay on Base.

## Try it

```
npm install
npm run build
npm run practice     # http://127.0.0.1:3420, pretend wallet, no money, wiped on close
npm test             # contract and text rules
node test/browser.mjs   # uses the practice site in a real Chrome
```

## Known limits

- Anyone can post, so spam can only be hidden, not stopped.
- Not tested with a real wallet yet, and the contract has had no outside review.
