// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// Pretend USDC, for the tests only. It can block an address the way real USDC can.
contract TestDollar {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    mapping(address => bool) public blocked;
    bool public saysNo;

    function mint(address to, uint256 amount) external { balanceOf[to] += amount; }
    function block_(address who) external { blocked[who] = true; }
    function sayNo() external { saysNo = true; }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        if (saysNo) return false;
        require(!blocked[to], "blocked");
        allowance[from][msg.sender] -= amount;
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
        return true;
    }
}
