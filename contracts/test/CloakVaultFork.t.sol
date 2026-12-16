// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ebool, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ConfidentialStablecoin} from "../src/ConfidentialStablecoin.sol";
import {CloakAgentVault} from "../src/CloakAgentVault.sol";
import {SealedOTCDesk} from "../src/SealedOTCDesk.sol";

interface Vm {
    function prank(address) external;
    function expectRevert(bytes4) external;
}

/// @title CloakVaultForkTest
/// @notice Live BNB Smart Chain Testnet (Chain ID 97) fork tests executing real Zama Protocol
///         FHE Coprocessor, ACL, and KMSVerifier calls (zero mocks).
contract CloakVaultForkTest {
    Vm internal constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));

    ConfidentialStablecoin internal token;
    CloakAgentVault internal vault;
    SealedOTCDesk internal desk;

    address internal treasury = address(0xA11CE);
    address internal agent = address(0xB0B);
    address internal vendor = address(0xCAFE);
    address internal auditor = address(0xAD17);
    address internal taker = address(0x7A4E);

    function setUp() public {
        token = new ConfidentialStablecoin();
        vault = new CloakAgentVault(address(token));
        desk = new SealedOTCDesk(address(token));

        token.setOperator(address(vault), true);
        token.setOperator(address(desk), true);
    }

    function test_LiveBscTestnet_ProtocolIdAndFaucetMint() public {
        // Zama Testnet protocol ID on BNB Testnet (97) is 10001
        require(token.confidentialProtocolId() == 10001, "unexpected protocol id");

        vm.prank(treasury);
        token.faucetMint();

        euint64 bal = token.confidentialBalanceOf(treasury);
        require(euint64.unwrap(bal) != bytes32(0), "encrypted handle must be non-zero");

        vm.prank(treasury);
        token.grantAuditorView(auditor);
        require(token.balanceAuditors(treasury, auditor), "auditor view not recorded");
    }

    function test_LiveBscTestnet_AgentBudgetAndConfidentialPayment() public {
        vm.prank(treasury);
        token.faucetMint(); // 10,000 cUSDT encrypted

        vm.prank(treasury);
        vault.setAgentBudgetPlain(agent, 2_500 * 1_000_000, "Arbitrage Bot #1");

        (bool active, uint32 count, string memory label) = vault.getAgentMeta(treasury, agent);
        require(active && count == 0, "agent policy not active");
        require(keccak256(bytes(label)) == keccak256(bytes("Arbitrage Bot #1")), "label mismatch");

        // Agent spends 400 cUSDT confidentially under FHE
        vm.prank(agent);
        vault.agentPayPlain(treasury, vendor, 400 * 1_000_000);

        (, uint32 countAfter,) = vault.getAgentMeta(treasury, agent);
        require(countAfter == 1, "payment count must increment");

        euint64 vendorBal = token.confidentialBalanceOf(vendor);
        require(euint64.unwrap(vendorBal) != bytes32(0), "vendor encrypted balance missing");

        (euint64 rem, euint64 spent) = vault.getAgentBudgetHandles(treasury, agent);
        require(euint64.unwrap(rem) != bytes32(0), "remaining budget handle missing");
        require(euint64.unwrap(spent) != bytes32(0), "spent handle missing");

        // Selective compliance disclosure
        vm.prank(treasury);
        vault.grantBudgetAuditView(agent, auditor);

        // Revocation blocks future spends
        vm.prank(treasury);
        vault.revokeAgent(agent);
        vm.prank(agent);
        vm.expectRevert(CloakAgentVault.AgentInactive.selector);
        vault.agentPayPlain(treasury, vendor, 100 * 1_000_000);
    }

    function test_LiveBscTestnet_SealedBidOTCDarkPool() public {
        vm.prank(treasury);
        token.faucetMint();

        vm.prank(treasury);
        uint256 offerId = desk.createOfferPlain("BNB/cUSDT", 1_000 * 1_000_000, 620 * 1_000_000);
        require(offerId == 1, "unexpected offer id");

        // Losing bid (below encrypted reserve) — executes branchlessly without revert
        vm.prank(taker);
        desk.submitSealedBidPlain(offerId, 590 * 1_000_000);

        // Winning bid (above encrypted reserve) — settles encryptedly
        vm.prank(taker);
        desk.submitSealedBidPlain(offerId, 635 * 1_000_000);

        (address maker,, address lastBidder, uint32 bidCount, bool open) = desk.getOfferMeta(offerId);
        require(maker == treasury && lastBidder == taker && bidCount == 2 && open, "offer meta mismatch");

        (euint64 encSize, euint64 encReserve, ebool settled) = desk.getOfferHandles(offerId);
        require(euint64.unwrap(encSize) != bytes32(0), "size handle zero");
        require(euint64.unwrap(encReserve) != bytes32(0), "reserve handle zero");
        require(ebool.unwrap(settled) != bytes32(0), "settled handle zero");

        // Only maker can close
        vm.prank(taker);
        vm.expectRevert(SealedOTCDesk.OnlyMaker.selector);
        desk.closeOffer(offerId);

        vm.prank(treasury);
        desk.closeOffer(offerId);
    }

    function test_AccessControl_UnauthorizedOperatorReverts() public {
        vm.prank(taker);
        vm.expectRevert(ConfidentialStablecoin.OnlyAuthorizedOperator.selector);
        token.operatorTransferEncrypted(treasury, taker, euint64.wrap(bytes32(uint256(1))));
    }
}
