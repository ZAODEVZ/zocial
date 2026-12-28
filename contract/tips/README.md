# Tips that go to a person's Hearths

Zaal's idea, 24 Dec 2026: tip someone a dollar, and it goes to the communities they are part of. With 5 Hearths, each treasury gets 20 cents. The person picks the percentages.

**State:** written and tested. The app is ready for it on the `tips-launch` branch. Not launched, no outside review.

## How it works

1. The person picks Hearths and percentages once (`setSplit`). Up to 20 parts. They can keep a part for themselves, or clear the list. Until they pick, tips go to their own wallet.
2. The app shows the tipper who gets what (`preview`), and which split version that was.
3. The tipper sends `tip(person, postId, amount, version)`. USDC goes straight from their wallet to each Empire Builder treasury, in one transaction.

The contract never holds money. It has no owner, no admin and no fee. If one part cannot be paid, nothing moves. If the person changed the split after the tipper saw it, nothing moves.

## Check it

```
node contract/tips/build.mjs           # TipSplit.sol to TipSplit.json
node --test contract/tips/*.test.mjs   # 23 tests on a small chain on this PC
node contract/tips/simulate-base.mjs   # dry run on live Base, real USDC and treasuries, sends nothing
```

Checked 26 Dec 2026 on live Base: 1 USDC to 5 real treasuries gave each 0.20. It used about 225,000 gas, near $0.002 that day. With the pass (28 Dec) launching uses about 1,313,000 gas, and a tip with a pass to 5 treasuries about 153,000 in the dry run.

## What the app must do

- **Offer only treasuries that exist.** The contract refuses an address with nothing on it, because money there could be stuck. DJ ZAO's treasury address was still empty on Base on 26 Dec.
- **Get the address from Empire Builder** (`GET /api/empires/{id}`, `empire_address`), not from the Hearth record. Sparkz has no address saved for ZABAL or ZABAL GAMEZ, though both work.
- Show the name of each Hearth in the split. The contract cannot tell a Hearth treasury from any other contract.
- Read `version(person)` right before the tip and pass it in.
- When reading tips for a post, use `tipped(postId, author)`. Ignore `Tipped` events where the person is not the post's author.

## Tips without signing each time

A pass, for any wallet. Off until the tipper turns it on, under Your tips.

- They pick 5, 10 or 20 dollars, and 1, 7 or 30 days. The wallet asks twice: allow exactly that much USDC, then open the pass
- The browser makes a small key, which stays in that browser. Its tips go at once. The wallet is not asked
- When the pass is over, empty, out of fee money, or the tip is above 5 dollars, the wallet is asked as before, and the page says why
- Turning it off needs only the wallet: close, take back the approval, then bring back what is left for fees
- For a lost phone, one button closes every pass

Whoever has the browser can spend the rest of the pass. The page says so before it is turned on. It works only on the address in `home` in `public/config.json`, never on a shared address like github.io.

## Before launch

- An outside review. It moves other people's money.
- `contract/tips/REVIEWED.md` with the reviewer, the date, the findings and the fingerprint from `REVIEW.md`. Without it the launch page stays shut.
- A yes from IMan, then a launch from their own wallet with USDC on Base: `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`. `node scripts/launch.mjs tips` opens the page, checks the code on Base and writes the address in `public/config.json`. Tips show in the app after the next publish.
