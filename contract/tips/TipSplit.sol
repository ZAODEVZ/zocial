// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IERC20 {
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

/// Zocial tips: a tip goes to the treasuries of the Hearths a person is part of, by the percentages that person picked.
/// USDC moves straight from the tipper to each treasury in one transaction. This contract never holds money.
/// No owner, no admin, no fee. Only you can change where your tips go.
/// A tipper can also open a pass: one device may tip for them without asking each time, up to a limit, until a time.
contract TipSplit {
    uint256 public constant WHOLE = 10_000; // 100.00%
    uint256 public constant MAX_PARTS = 20;
    uint256 public constant MAX_PASS = 100_000_000; // 100 USDC, the most one pass can ever spend
    uint256 public constant MAX_PASS_TIME = 90 days;

    IERC20 public immutable usdc;

    struct Part {
        address to; // a Hearth's treasury, or the person themselves
        uint16 share; // out of 10,000, so 2,000 is 20%
    }

    struct Pass {
        uint96 left; // USDC this device may still tip
        uint96 mostPerTip;
        uint64 until; // the last second it works. Zero means there is no pass
    }

    mapping(address => Part[]) private _parts;

    /// Kept by tipper and device together, so nobody can block or take over somebody else's device.
    /// The number in the middle goes up when a tipper closes all of them at once.
    mapping(address => mapping(uint256 => mapping(address => Pass))) private _passes;
    mapping(address => uint256) private _round;

    /// Goes up each time a person changes their split. Zero means they never picked one.
    mapping(address => uint256) public version;

    /// USDC tipped to a person on one post, all tips together. Keyed by both, so a tip
    /// that names the wrong person for a post cannot change the real author's total.
    mapping(uint256 => mapping(address => uint256)) public tipped;

    event SplitChanged(address indexed person, uint256 version, Part[] parts);
    event Tipped(address indexed person, address indexed from, uint256 indexed postId, uint256 amount);
    event PassOpened(address indexed tipper, address indexed device, uint256 limit, uint256 mostPerTip, uint256 until);
    event PassClosed(address indexed tipper, address indexed device);
    event AllPassesClosed(address indexed tipper);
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
    error BadDevice();
    error BadPass();
    error PassStillOpen();
    error NoPass();
    error PassOver();
    error OverPerTip();
    error OverLimit();
    error GasNotSent();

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
        _tip(msg.sender, person, postId, amount, seenVersion);
    }

    /// Let one device tip for you without asking each time: up to limit in all, up to mostPerTip at once, until a time.
    /// Whoever holds the device can spend that much of your USDC on tips to anyone, and nothing more.
    /// ETH sent along goes straight on to the device for network fees. To change a pass, close it first.
    function openPass(address device, uint256 limit, uint256 mostPerTip, uint256 until) external payable {
        if (device == address(0) || device == msg.sender || device.code.length != 0) revert BadDevice();
        if (limit == 0 || limit > MAX_PASS || mostPerTip == 0 || mostPerTip > limit) revert BadPass();
        if (until <= block.timestamp || until > block.timestamp + MAX_PASS_TIME) revert BadPass();
        Pass storage pass = _pass(msg.sender, device);
        if (pass.until >= block.timestamp) revert PassStillOpen();
        (pass.left, pass.mostPerTip, pass.until) = (uint96(limit), uint96(mostPerTip), uint64(until));
        emit PassOpened(msg.sender, device, limit, mostPerTip, until);
        if (msg.value != 0) {
            (bool ok, ) = device.call{value: msg.value}("");
            if (!ok) revert GasNotSent();
        }
    }

    /// Close a pass. It stops working in the same moment.
    function closePass(address device) external {
        if (_pass(msg.sender, device).until == 0) revert NoPass();
        delete _passes[msg.sender][_round[msg.sender]][device];
        emit PassClosed(msg.sender, device);
    }

    /// Close every pass you ever opened, also for a device that is lost or that you do not remember.
    function closeAllPasses() external {
        ++_round[msg.sender];
        emit AllPassesClosed(msg.sender);
    }

    /// What a device may still do for a tipper. All zero when there is no pass.
    function passOf(address tipper, address device) external view returns (Pass memory) {
        return _pass(tipper, device);
    }

    /// The device sends this. The USDC comes from the tipper who opened the pass, and the tip is theirs.
    function tipWithPass(address tipper, address person, uint256 postId, uint256 amount, uint256 seenVersion) external {
        Pass storage pass = _pass(tipper, msg.sender);
        if (pass.until == 0) revert NoPass();
        if (block.timestamp > pass.until) revert PassOver();
        if (amount > pass.mostPerTip) revert OverPerTip();
        if (amount > pass.left) revert OverLimit();
        pass.left -= uint96(amount); // before any money moves
        _tip(tipper, person, postId, amount, seenVersion);
    }

    function _pass(address tipper, address device) private view returns (Pass storage) {
        return _passes[tipper][_round[tipper]][device];
    }

    function _tip(address from, address person, uint256 postId, uint256 amount, uint256 seenVersion) private {
        // Money sent to this contract could never come out again.
        if (person == address(0) || person == address(this)) revert NoPerson();
        if (amount == 0) revert NoAmount();
        if (version[person] != seenVersion) revert SplitHasChanged();
        (address[] memory to, uint256[] memory amounts) = preview(person, amount);
        if (postId != 0) tipped[postId][person] += amount;
        emit Tipped(person, from, postId, amount);
        for (uint256 i; i < to.length; ++i) {
            if (amounts[i] == 0) continue;
            if (!usdc.transferFrom(from, to[i], amounts[i])) revert NotPaid();
            emit Paid(to[i], person, from, amounts[i]);
        }
    }
}
