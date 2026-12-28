# Tips that go to a person's Hearths

Zaal's idea, 24 Dec 2026: tip someone a dollar, and it goes to the communities they are part of. With 5 Hearths, each treasury gets 20 cents. The person picks the percentages.

**State:** written and tested. Not launched, not wired into the app, no outside review.

## How it works

1. The person picks Hearths and percentages once (`setSplit`). Up to 20 parts. They can keep a part for themselves, or clear the list. Until they pick, tips go to their own wallet.
2. The app shows the tipper who gets what (`preview`), and which split version that was.
3. The tipper sends `tip(person, postId, amount, version)`. USDC goes straight from their wallet to each Empire Builder treasury, in one transaction.

The contract never holds money. It has no owner, no admin and no fee. If one part cannot be paid, nothing moves. If the person changed the split after the tipper saw it, nothing moves.

## Check it

```
node contract/tips/build.mjs           # TipSplit.sol to TipSplit.json
node --test contract/tips/tips.test.mjs   # 12 tests on a small chain on this PC
node contract/tips/simulate-base.mjs   # dry run on live Base, real USDC and treasuries, sends nothing
```

Checked 26 Dec 2026 on live Base: 1 USDC to 5 real treasuries gave each 0.20. It used about 225,000 gas, near $0.002 that day. Launching uses about 905,000 gas, near $0.01.

## What the app must do

- **Offer only treasuries that exist.** The contract refuses an address with nothing on it, because money there could be stuck. DJ ZAO's treasury address was still empty on Base on 26 Dec.
- **Get the address from Empire Builder** (`GET /api/empires/{id}`, `empire_address`), not from the Hearth record. Sparkz has no address saved for ZABAL or ZABAL GAMEZ, though both work.
- Show the name of each Hearth in the split. The contract cannot tell a Hearth treasury from any other contract.
- Read `version(person)` right before the tip and pass it in.
- When reading tips for a post, use `tipped(postId, author)`. Ignore `Tipped` events where the person is not the post's author.

## Tips without signing each time

The tipper is whoever sends the transaction. A Base Account sub account with a spend limit should be able to send tips with no prompt. That is not tested yet. With MetaMask the tipper allows an amount of USDC once, but still confirms each tip.

## Before launch

- An outside review. It moves other people's money.
- `contract/tips/REVIEWED.md` with the reviewer, the date, the findings and the fingerprint from `REVIEW.md`. Without it the launch page stays shut.
- A yes from IMan, then a launch from their own wallet with USDC on Base: `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`. `node scripts/launch.mjs tips` opens the page, checks the code on Base and writes the address in `public/config.json`. Tips show in the app after the next publish.
