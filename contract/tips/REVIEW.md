# Tip splitter: brief for an outside reviewer

One small contract, about 120 lines: `TipSplit.sol`. Solidity 0.8.28, no libraries, Base, USDC only. Not launched. It cannot be changed after launch.

## What it does

1. A person picks up to 20 addresses and a share for each (`setSplit`). Shares add up to 10,000. Each address must have code on Base, or be the person
2. Someone tips them (`tip`). USDC goes from the tipper straight to each address, in one transaction
3. If they never picked, the whole tip goes to their own wallet

No owner, no fee, no upgrade, no way to take money out. The tipper first approves the contract for USDC.

## What must always be true

- Only `msg.sender` pays, and never more than `amount`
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

## Known, and accepted unless you disagree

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
node --test contract/tips/tips.test.mjs   # 12 tests, nothing leaves your computer
node contract/tips/simulate-base.mjs      # dry run on live Base, sends nothing
```

The tests use a stand-in dollar (`TestDollar.sol`). The dry run uses real USDC and five real treasuries.

## What we need back

Each finding with how bad it is and how to repeat it, and a plain answer: is it safe to launch with tips of up to 500 dollars each? That limit is in the app, not in the contract.
