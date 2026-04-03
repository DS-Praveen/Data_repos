// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

/**
 * @title EnergyToken (ETK)
 * @notice ERC-20 token representing tradeable energy credits (1 ETK = 1 Wh).
 *         Only the owner (deployer / market contract) can mint.
 *         Anyone can burn their own tokens.
 */
contract EnergyToken is ERC20, Ownable {
    uint8 private constant _DECIMALS = 18;

    /// @notice Addresses authorized to mint (owner + market contract).
    mapping(address => bool) public minters;

    event MinterAdded(address indexed account);
    event MinterRemoved(address indexed account);

    modifier onlyMinter() {
        require(minters[msg.sender] || msg.sender == owner(), "EnergyToken: caller is not a minter");
        _;
    }

    constructor(uint256 initialSupply) ERC20("EnergyToken", "ETK") Ownable(msg.sender) {
        if (initialSupply > 0) {
            _mint(msg.sender, initialSupply * 10 ** _DECIMALS);
        }
        minters[msg.sender] = true;
    }

    function decimals() public pure override returns (uint8) {
        return _DECIMALS;
    }

    // ── Minter management ────────────────────────────────────────────

    function addMinter(address account) external onlyOwner {
        minters[account] = true;
        emit MinterAdded(account);
    }

    function removeMinter(address account) external onlyOwner {
        minters[account] = false;
        emit MinterRemoved(account);
    }

    // ── Mint / Burn ──────────────────────────────────────────────────

    function mint(address to, uint256 amount) external onlyMinter {
        _mint(to, amount);
    }

    function burn(uint256 amount) external {
        _burn(msg.sender, amount);
    }
}
