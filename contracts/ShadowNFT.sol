// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, eaddress, externalEaddress} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title Shadow NFT registry with encrypted shadow owner
/// @notice Users can create and mint NFTs while the contract owner manages encrypted shadow owners.
contract ShadowNFT is ZamaEthereumConfig {
    struct ShadowItem {
        string name;
        uint256 maxSupply;
        uint256 minted;
        address creator;
        eaddress shadowOwner;
        bool shadowOwnerSet;
    }

    ShadowItem[] private _items;
    mapping(uint256 => mapping(address => uint256)) private _balances;
    address private _owner;

    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);
    event ItemCreated(uint256 indexed itemId, address indexed creator, string name, uint256 maxSupply);
    event Minted(uint256 indexed itemId, address indexed minter, uint256 amount);
    event ShadowOwnerUpdated(uint256 indexed itemId);

    error NotOwner();
    error InvalidOwner();
    error InvalidItem();
    error EmptyName();
    error InvalidSupply();
    error InvalidAmount();
    error SoldOut();
    error ShadowOwnerNotSet();

    modifier onlyOwner() {
        if (msg.sender != _owner) {
            revert NotOwner();
        }
        _;
    }

    constructor() {
        _owner = msg.sender;
        emit OwnershipTransferred(address(0), msg.sender);
    }

    function owner() external view returns (address) {
        return _owner;
    }

    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) {
            revert InvalidOwner();
        }
        emit OwnershipTransferred(_owner, newOwner);
        _owner = newOwner;
    }

    function totalItems() external view returns (uint256) {
        return _items.length;
    }

    function createItem(string calldata name, uint256 maxSupply) external returns (uint256 itemId) {
        if (bytes(name).length == 0) {
            revert EmptyName();
        }
        if (maxSupply == 0) {
            revert InvalidSupply();
        }

        itemId = _items.length;
        ShadowItem storage item = _items.push();
        item.name = name;
        item.maxSupply = maxSupply;
        item.creator = msg.sender;

        emit ItemCreated(itemId, msg.sender, name, maxSupply);
    }

    function getItem(
        uint256 itemId
    )
        external
        view
        returns (string memory name, uint256 maxSupply, uint256 minted, address creator, bool shadowOwnerSet)
    {
        if (itemId >= _items.length) {
            revert InvalidItem();
        }
        ShadowItem storage item = _items[itemId];
        return (item.name, item.maxSupply, item.minted, item.creator, item.shadowOwnerSet);
    }

    function balanceOf(uint256 itemId, address account) external view returns (uint256) {
        if (itemId >= _items.length) {
            revert InvalidItem();
        }
        return _balances[itemId][account];
    }

    function getShadowOwner(uint256 itemId) external view returns (eaddress) {
        if (itemId >= _items.length) {
            revert InvalidItem();
        }
        return _items[itemId].shadowOwner;
    }

    function mint(uint256 itemId, uint256 amount) external {
        if (itemId >= _items.length) {
            revert InvalidItem();
        }
        if (amount == 0) {
            revert InvalidAmount();
        }

        ShadowItem storage item = _items[itemId];
        if (item.minted + amount > item.maxSupply) {
            revert SoldOut();
        }

        item.minted += amount;
        _balances[itemId][msg.sender] += amount;

        emit Minted(itemId, msg.sender, amount);
    }

    function setShadowOwner(uint256 itemId, externalEaddress encryptedOwner, bytes calldata inputProof) external onlyOwner {
        if (itemId >= _items.length) {
            revert InvalidItem();
        }

        eaddress resolved = FHE.fromExternal(encryptedOwner, inputProof);
        ShadowItem storage item = _items[itemId];
        item.shadowOwner = resolved;
        item.shadowOwnerSet = true;

        FHE.allowThis(resolved);
        FHE.allow(resolved, _owner);

        emit ShadowOwnerUpdated(itemId);
    }

    function grantShadowOwnerAccess(uint256 itemId) external onlyOwner {
        if (itemId >= _items.length) {
            revert InvalidItem();
        }
        ShadowItem storage item = _items[itemId];
        if (!item.shadowOwnerSet) {
            revert ShadowOwnerNotSet();
        }

        FHE.allow(item.shadowOwner, _owner);
    }
}
