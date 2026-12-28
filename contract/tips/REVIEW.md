# Tip splitter: brief for an outside reviewer

One small contract, about 192 lines: `TipSplit.sol`. Solidity 0.8.28, no libraries, Base, USDC only. Not launched. It cannot be changed after launch.

## What it does

1. A person picks up to 20 addresses and a share for each (`setSplit`). Shares add up to 10,000. Each address must have code on Base, or be the person
2. Someone tips them (`tip`). USDC goes from the tipper straight to each address, in one transaction
3. If they never picked, the whole tip goes to their own wallet

No owner, no fee, no upgrade, no way to take money out. The tipper first approves the contract for USDC.

## The pass: tipping without signing each time

1. A tipper names a device key, a limit, the most for one tip, and an end time (`openPass`). ETH sent along goes to the device for network fees
2. Until then, the device can send tips that the tipper pays (`tipWithPass`). Each tip lowers what is left
3. The tipper closes one pass (`closePass`), or all of them without knowing the devices (`closeAllPasses`)

The key sits in the browser's storage. **Whoever steals it can send the rest of the limit to themselves**, by tipping an address they own. That is known. The limit is there to keep it small.

**The ceiling is per pass.** One pass holds 100 USDC at most, for 90 days at most, so several devices add up. The real total ceiling is the USDC approval the tipper gave. The app offers 5, 10 or 20 dollars, at most 5 at once, and approves exactly that.

## What must always be true

- In `tip`, only `msg.sender` pays, and never more than `amount`
- In `tipWithPass`, only the tipper who opened the pass for `msg.sender` pays, never more than what is left, never more than the most for one tip, and never after the end time or after closing
- A device can do nothing else with the tipper's money: not open, extend or raise a pass
- The parts add up to the tip exactly, and match `preview`
- Every part is paid, or nothing moves
- If the split changed after the tipper saw it, nothing moves (`seenVersion`)
- Nobody can change another person's split
- No USDC stays in the contract after a tip

## Please try to break

1. **Taking from someone's approval.** An approval stays after a tip if it was larger. Can anyone but its owner use it?
2. **Order of steps in `tip`.** The total and event come before the transfers, with no reentrancy guard. We rely on USDC having no callbacks
3. **Changing the split mid-tip,** including back to the same list. The version goes up each time
4. **Rounding,** for tiny amounts and 20 parts. Parts that round to 0 are skipped, and the remainder goes to the first part
5. **The code check.** It proves an address has code, not that it is a Hearth treasury or can move USDC out

6. **The pass.** Use one after it ended or was closed, spend more than its limit, reopen it, use another tipper's, or bring an old one back after `closeAllPasses`
7. **The ETH in `openPass`.** It goes to the device with a plain call. Devices with code are refused, and an address could get code later
8. **The key in the browser.** `src/pass.js` makes, keeps and uses it. Any script that runs on zocial.thezao.com could read it

## Known, and accepted unless you disagree

- A stolen device key can spend the rest of its pass, as above
- A signed tip uses the same approval as the pass. The app sets aside what the pass still needs. Another app would not
- When a pass is turned off, a few cents of ETH can stay on the device

- If USDC blocks one treasury, every tip to that split fails until the person changes it
- A wallet with delegated code (EIP-7702) passes the code check
- `postId` is not checked on chain. `tipped` can be raised for free by tipping yourself, so never rank people by it without care
- USDC is upgradeable by Circle, and we trust it to return true only when it paid
- USDC sent straight to the contract, not through `tip`, is lost

**Fixed while writing this:** a tip to the contract's own address went through and got stuck. It is refused now, with a test.

## Run it

Node 24, from the root of the Zocial repo:

```
npm ci
node contract/tips/build.mjs              # compiles, rewrites TipSplit.json
node --test contract/tips/tips.test.mjs contract/tips/pass.test.mjs   # 23 tests, nothing leaves your computer
node --test test/pass.test.mjs            # the app's side of the pass, against the real contract
node test/pass-browser.mjs <folder>       # the same in a real Chrome, with pictures
node contract/tips/simulate-base.mjs      # dry run on live Base, sends nothing
node contract/tips/attack.mjs             # random splits, tips and passes against a model, and hostile dollars
```

The tests use a stand-in dollar (`TestDollar.sol`). The dry run uses real USDC and five real treasuries.

## What we checked ourselves, 28 Dec 2026

This is our own check. It does not replace yours.

- About 2,900 random steps in three runs, with 219 pass tips: every balance, preview, split, version, total and pass matched a separate model, and nothing stayed in the contract
- The same runs against three copies we broke on purpose (limit not lowered, end time not checked, a live pass can be opened again): all three were caught
- Two open passes and an approval that covers one: the approval is the ceiling
- Dry run on live Base: open a pass, tip with it, go over the limit, close all
- A dollar that answers false, reverts or answers nothing: the tip is refused and the total does not move
- A dollar that calls back into `tip` can only make a tip of its own, paid by itself. Real USDC makes no such call
- Live Base: USDC is not paused, blocks its own address, and blocks none of the five treasuries

## What we need back

Each finding with how bad it is and how to repeat it, and a plain answer: is it safe to launch with tips of up to 500 dollars each? That limit is in the app, not in the contract.

## The exact build

Your answer is about this build only. Fingerprint (sha256 of what gets sent to Base, USDC address included, as lower case text starting with 0x):

`b9b4d84adae623c99f43243191af688044c0fca3265cdd68eb3b8db66bc275c6`

The launch page stays shut until `contract/tips/REVIEWED.md` has this fingerprint, who reviewed it, when, and what they found.
