// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IERC20 {
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

/// Zocial tips: a tip goes to the treasuries of the Hearths a person is part of, by the percentages that person picked.
/// USDC moves straight from the tipper to each treasury in one transaction. This contract never holds money.
/// No owner, no admin, no fee. Only you can change where your tips go.
contract TipSplit {
    uint256 public constant WHOLE = 10_000; // 100.00%
    uint256 public constant MAX_PARTS = 20;

    IERC20 public immutable usdc;

    struct Part {
        address to; // a Hearth's treasury, or the person themselves
        uint16 share; // out of 10,000, so 2,000 is 20%
    }

    mapping(address => Part[]) private _parts;

    /// Goes up each time a person changes their split. Zero means they never picked one.
    mapping(address => uint256) public version;

    /// USDC tipped to a person on one post, all tips together. Keyed by both, so a tip
    /// that names the wrong person for a post cannot change the real author's total.
    mapping(uint256 => mapping(address => uint256)) public tipped;

    event SplitChanged(address indexed person, uint256 version, Part[] parts);
    event Tipped(address indexed person, address indexed from, uint256 indexed postId, uint256 amount);
    event Paid(address indexed to, address indexed person, address indexed from, uint256 amount);

    error TooManyParts();
    error EmptyShare();
    error SameTwice();
    error NotATreasury(address to);
    error NotWhole();
    error SplitHasChanged();
    error NoAmount();
    error NoPerson();
    error NotPaid();

    constructor(IERC20 usdc_) {
        usdc = usdc_;
    }

    /// Pick where your tips go. The shares must add up to 10,000. An empty list sends tips to your own wallet again.
    /// Each address must already be a contract on this chain, or be you. A treasury that is
    /// promised but not made yet is refused, because money sent there could be stuck.
    function setSplit(Part[] calldata parts) external {
        uint256 n = parts.length;
        if (n > MAX_PARTS) revert TooManyParts();
        delete _parts[msg.sender];
        uint256 sum;
        for (uint256 i; i < n; ++i) {
            address to = parts[i].to;
            if (parts[i].share == 0) revert EmptyShare();
            if (to == address(this) || to == address(usdc) || (to != msg.sender && to.code.length == 0)) revert NotATreasury(to);
            for (uint256 k; k < i; ++k) if (parts[k].to == to) revert SameTwice();
            sum += parts[i].share;
            _parts[msg.sender].push(parts[i]);
        }
        if (n != 0 && sum != WHOLE) revert NotWhole();
        emit SplitChanged(msg.sender, ++version[msg.sender], parts);
    }

    /// Where a person's tips go now. Empty means their own wallet.
    function splitOf(address person) external view returns (Part[] memory) {
        return _parts[person];
    }

    /// Exactly who gets what for a tip of this size, to show before anyone pays.
    /// Cents that do not divide evenly go to the first in the list, so the parts always add up to the tip.
    function preview(address person, uint256 amount) public view returns (address[] memory to, uint256[] memory amounts) {
        Part[] memory parts = _parts[person];
        uint256 n = parts.length;
        if (n == 0) {
            to = new address[](1);
            amounts = new uint256[](1);
            (to[0], amounts[0]) = (person, amount);
            return (to, amounts);
        }
        to = new address[](n);
        amounts = new uint256[](n);
        uint256 left = amount;
        for (uint256 i; i < n; ++i) {
            to[i] = parts[i].to;
            amounts[i] = amount * parts[i].share / WHOLE;
            left -= amounts[i];
        }
        amounts[0] += left;
    }

    /// Tip a person in USDC (6 decimals, so 1 dollar is 1,000,000). postId is 0 when it is not about a post.
    /// seenVersion is the split version the tipper was shown. If the person changed it since, nothing moves.
    /// The tipper first allows this contract to move that much USDC. Every part is paid, or none is.
    function tip(address person, uint256 postId, uint256 amount, uint256 seenVersion) external {
        // Money sent to this contract could never come out again.
        if (person == address(0) || person == address(this)) revert NoPerson();
        if (amount == 0) revert NoAmount();
        if (version[person] != seenVersion) revert SplitHasChanged();
        (address[] memory to, uint256[] memory amounts) = preview(person, amount);
        if (postId != 0) tipped[postId][person] += amount;
        emit Tipped(person, msg.sender, postId, amount);
        for (uint256 i; i < to.length; ++i) {
            if (amounts[i] == 0) continue;
            if (!usdc.transferFrom(msg.sender, to[i], amounts[i])) revert NotPaid();
            emit Paid(to[i], person, msg.sender, amounts[i]);
        }
    }
}
