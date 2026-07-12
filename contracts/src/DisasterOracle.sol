// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Tiny consumer contract a Chainlink CRE workflow (or its labeled
/// simulation) writes disaster declarations into. The forwarder is the only
/// privileged address in the whole protocol, and it can only flip these two
/// mappings — it can never move funds. Per-commitment oracle references
/// (DDRPEscrow.Commitment.oracle) mean a new forwarder just means a new
/// oracle deploy, never touching escrow/subgraph/frontend.
contract DisasterOracle {
    address public immutable creForwarder;

    mapping(bytes32 => bool) public isActive;
    mapping(bytes32 => bytes32) public declarationHash;

    event DeclarationSet(bytes32 indexed regionId, bool active, bytes32 recordHash);

    error NotForwarder();

    constructor(address _forwarder) {
        creForwarder = _forwarder;
    }

    function setDeclaration(bytes32 regionId, bool active, bytes32 recordHash) external {
        if (msg.sender != creForwarder) revert NotForwarder();
        isActive[regionId] = active;
        declarationHash[regionId] = recordHash;
        emit DeclarationSet(regionId, active, recordHash);
    }
}
