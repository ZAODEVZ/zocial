// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface ITips {
    function tipWithPass(address tipper, address person, uint256 postId, uint256 amount, uint256 seenVersion) external;
}

/// A hostile dollar, for the tests only. In the middle of a payment it tips again, with its own pass, as often as it is let.
contract CallsBack {
    ITips public tips;
    address public tipper;
    uint256 public amount;
    uint256 public moved;

    function aim(ITips tips_, address tipper_, address, uint256 amount_) external {
        (tips, tipper, amount) = (tips_, tipper_, amount_);
    }

    function transferFrom(address, address to, uint256 paid) external returns (bool) {
        moved += paid;
        try tips.tipWithPass(tipper, to, 5, amount, 0) {} catch {}
        return true;
    }
}
