// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// Zsocial: short posts written on Base, by The ZAO.
/// The words are kept in this contract, so anyone can read the whole feed from any Base node.
/// No owner, no admin, no fee, holds no money. Nobody can edit or delete a post, including us.
contract Zsocial {
    uint256 public constant MAX_BYTES = 1120; // 280 characters of up to 4 bytes each
    uint256 public constant MAX_PAGE = 50;

    struct Stored {
        address author;
        uint40 time;
        uint56 replyTo; // 0 when it is not a reply
        string text;
    }

    struct Post {
        uint256 id;
        address author;
        uint256 time;
        uint256 replyTo;
        uint256 replies;
        string text;
    }

    event Posted(uint256 indexed id, address indexed author, uint256 indexed replyTo, string text);

    error Empty();
    error TooLong();
    error NoSuchPost();

    /// Number of posts. The first post is 1, so this is also the newest id.
    uint256 public count;

    mapping(uint256 => Stored) private _posts;
    mapping(address => uint256[]) private _byAuthor;
    mapping(uint256 => uint256[]) private _replies;

    /// Write a post. replyTo is 0, or the id of the post you are answering.
    function post(string calldata text, uint256 replyTo) external returns (uint256 id) {
        uint256 size = bytes(text).length;
        if (size == 0) revert Empty();
        if (size > MAX_BYTES) revert TooLong();
        if (replyTo > count) revert NoSuchPost();
        id = ++count;
        _posts[id] = Stored(msg.sender, uint40(block.timestamp), uint56(replyTo), text);
        _byAuthor[msg.sender].push(id);
        if (replyTo != 0) _replies[replyTo].push(id);
        emit Posted(id, msg.sender, replyTo, text);
    }

    function get(uint256 id) public view returns (Post memory) {
        if (id == 0 || id > count) revert NoSuchPost();
        Stored storage s = _posts[id];
        return Post(id, s.author, s.time, s.replyTo, _replies[id].length, s.text);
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
