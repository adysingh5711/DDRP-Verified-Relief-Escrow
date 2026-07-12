// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {DDRPEscrow} from "../src/DDRPEscrow.sol";
import {DisasterOracle} from "../src/DisasterOracle.sol";
import {MockUSDC} from "../src/MockUSDC.sol";

/// @notice Deploys the dev DisasterOracle (forwarder = deployer, until a real
/// CRE forwarder lands) and the escrow. Set USE_MOCK_USDC=true in .env if the
/// Circle Base Sepolia faucet is unavailable.
contract Deploy is Script {
    address constant BASE_SEPOLIA_USDC = 0x036CbD53842c5426634e7929541eC2318f3dCF7e;

    function run() external {
        uint256 deployerKey = vm.envUint("DEPLOYER_PRIVATE_KEY");
        address deployer = vm.addr(deployerKey);
        bool useMock = vm.envOr("USE_MOCK_USDC", false);

        vm.startBroadcast(deployerKey);

        DisasterOracle oracle = new DisasterOracle(deployer);
        DDRPEscrow escrow = new DDRPEscrow();

        address token = BASE_SEPOLIA_USDC;
        if (useMock) {
            MockUSDC mock = new MockUSDC();
            token = address(mock);
            console.log("MockUSDC deployed:", token);
        }

        vm.stopBroadcast();

        console.log("DisasterOracle deployed:", address(oracle));
        console.log("DDRPEscrow deployed:", address(escrow));
        console.log("Token in use:", token);
        console.log("Oracle forwarder (dev, = deployer):", deployer);
    }
}
