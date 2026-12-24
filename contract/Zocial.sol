// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// Zocial: short posts written on Base, by The ZAO.
/// The words are kept in this contract, so anyone can read the whole feed from any Base node.
/// A photo is not kept here, only its fingerprint (sha256), so nobody can swap a photo for another one.
/// No owner, no admin, no fee, holds no money. Nobody can edit or delete a post, including us.
contract Zocial {
    uint256 public constant MAX_BYTES = 1120; // 280 characters of up to 4 bytes each
    uint256 public constant MAX_PAGE = 50;
    uint256 public constant KINDS = 6; // reactions are numbered 1 to 6, the app decides what each one looks like

    struct Stored {
        address author;
        uint32 time;
        uint32 blockNumber;
        uint32 replyTo; // 0 when it is not a reply
        bytes32 photo; // 0 when there is no photo
        string text;
    }

    struct Post {
        uint256 id;
        address author;
        uint256 time;
        uint256 blockNumber;
        uint256 replyTo;
        uint256 replies;
        bytes32 photo;
        uint32[6] reactions;
        string text;
    }

    event Posted(uint256 indexed id, address indexed author, uint256 indexed replyTo, bytes32 photo, string text);
    event Reacted(uint256 indexed id, address indexed who, uint256 kind);

    error Empty();
    error TooLong();
    error NoSuchPost();
    error NoSuchReaction();

    /// Number of posts. The first post is 1, so this is also the newest id.
    uint256 public count;

    mapping(uint256 => Stored) private _posts;
    mapping(address => uint256[]) private _byAuthor;
    mapping(uint256 => uint256[]) private _replies;
    mapping(uint256 => uint32[6]) private _reactions;

    /// The reaction a wallet has on a post now: 0 for none, or 1 to 6.
    mapping(uint256 => mapping(address => uint256)) public reactionOf;

    /// Write a post. It needs words, a photo or both. replyTo is 0, or the id of the post you are answering.
    function post(string calldata text, uint256 replyTo, bytes32 photo) external returns (uint256 id) {
        uint256 size = bytes(text).length;
        if (size == 0 && photo == 0) revert Empty();
        if (size > MAX_BYTES) revert TooLong();
        if (replyTo > count) revert NoSuchPost();
        id = ++count;
        Stored storage s = _posts[id];
        s.author = msg.sender;
        s.time = uint32(block.timestamp);
        s.blockNumber = uint32(block.number);
        s.replyTo = uint32(replyTo);
        if (photo != 0) s.photo = photo;
        if (size != 0) s.text = text;
        _byAuthor[msg.sender].push(id);
        if (replyTo != 0) _replies[replyTo].push(id);
        emit Posted(id, msg.sender, replyTo, photo, text);
    }

    /// React to a post with 1 to 6, or 0 to take yours back. One per wallet per post, a new one replaces the old one.
    function react(uint256 id, uint256 kind) external {
        if (id == 0 || id > count) revert NoSuchPost();
        if (kind > KINDS) revert NoSuchReaction();
        uint256 old = reactionOf[id][msg.sender];
        if (old == kind) return;
        if (old != 0) --_reactions[id][old - 1];
        if (kind != 0) ++_reactions[id][kind - 1];
        reactionOf[id][msg.sender] = kind;
        emit Reacted(id, msg.sender, kind);
    }

    /// One wallet's reactions on several posts at once, in the same order.
    function reactionsOf(address who, uint256[] calldata ids) external view returns (uint256[] memory kinds) {
        kinds = new uint256[](ids.length);
        for (uint256 i; i < ids.length; ++i) kinds[i] = reactionOf[ids[i]][who];
    }

    function get(uint256 id) public view returns (Post memory) {
        if (id == 0 || id > count) revert NoSuchPost();
        Stored storage s = _posts[id];
        return Post(id, s.author, s.time, s.blockNumber, s.replyTo, _replies[id].length, s.photo, _reactions[id], s.text);
    }

    /// Several posts at once, in the order asked for.
    function getMany(uint256[] calldata ids) external view returns (Post[] memory page) {
        page = new Post[](ids.length);
        for (uint256 i; i < ids.length; ++i) page[i] = get(ids[i]);
    }

    /// Newest first. Start below `before`, or pass 0 to start at the newest.
    function latest(uint256 before, uint256 limit) external view returns (Post[] memory page) {
        uint256 end = before == 0 || before > count ? count : before - 1;
        uint256 n = _size(end, limit);
        page = new Post[](n);
        for (uint256 i; i < n; ++i) page[i] = get(end - i);
    }

    function countBy(address author) external view returns (uint256) {
        return _byAuthor[author].length;
    }

    /// One author's posts, newest first, after skipping `skip` of them.
    function byAuthor(address author, uint256 skip, uint256 limit) external view returns (Post[] memory page) {
        uint256[] storage ids = _byAuthor[author];
        uint256 left = skip >= ids.length ? 0 : ids.length - skip;
        uint256 n = _size(left, limit);
        page = new Post[](n);
        for (uint256 i; i < n; ++i) page[i] = get(ids[left - 1 - i]);
    }

    /// Replies to a post, oldest first, after skipping `skip` of them.
    function repliesTo(uint256 id, uint256 skip, uint256 limit) external view returns (Post[] memory page) {
        uint256[] storage ids = _replies[id];
        uint256 n = _size(skip >= ids.length ? 0 : ids.length - skip, limit);
        page = new Post[](n);
        for (uint256 i; i < n; ++i) page[i] = get(ids[skip + i]);
    }

    function _size(uint256 available, uint256 limit) private pure returns (uint256 n) {
        n = limit > MAX_PAGE ? MAX_PAGE : limit;
        if (n > available) n = available;
    }
}
