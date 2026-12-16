// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ConfidentialStablecoin} from "../src/ConfidentialStablecoin.sol";
import {CloakAgentVault} from "../src/CloakAgentVault.sol";
import {SealedOTCDesk} from "../src/SealedOTCDesk.sol";

interface Vm {
    function startBroadcast() external;
    function stopBroadcast() external;
}

contract DeployCloakVault {
    Vm internal constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));

    function run() external returns (ConfidentialStablecoin token, CloakAgentVault vault, SealedOTCDesk desk) {
        vm.startBroadcast();
        token = new ConfidentialStablecoin();
        vault = new CloakAgentVault(address(token));
        desk = new SealedOTCDesk(address(token));
        token.setOperator(address(vault), true);
        token.setOperator(address(desk), true);
        vm.stopBroadcast();
    }
}
