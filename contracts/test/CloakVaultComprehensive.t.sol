// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, ebool, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {IACL} from "@fhevm/solidity/lib/Impl.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ConfidentialStablecoin} from "../src/ConfidentialStablecoin.sol";
import {CloakAgentVault} from "../src/CloakAgentVault.sol";
import {SealedOTCDesk} from "../src/SealedOTCDesk.sol";

interface TestVm {
    struct Log { bytes32[] topics; bytes data; address emitter; }
    function prank(address) external;
    function expectRevert(bytes4) external;
    function recordLogs() external;
    function getRecordedLogs() external returns (Log[] memory);
}

contract TransferHarness is ZamaBscConfig {
    function move(ConfidentialStablecoin token, address from, address to, uint64 amount) external returns (euint64) {
        euint64 input = FHE.asEuint64(amount);
        FHE.allowTransient(input, address(token));
        return token.operatorTransferEncrypted(from, to, input);
    }
}

/// Replay only the arithmetic emitted by the real fork coprocessor for known test inputs.
/// This is a reference interpreter, not KMS decryption or a mock of the fork contracts.
contract CloakVaultComprehensiveTest {
    TestVm private constant vm = TestVm(address(uint160(uint256(keccak256("hevm cheat code")))));
    IACL private constant acl = IACL(0x9Adac873Ae2f737AF011f0778305Cff0B220ac36);
    address private constant COPROCESSOR = 0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08;
    address private constant TREASURY = address(0xA11CE);
    address private constant AGENT = address(0xB0B);
    address private constant BUYER = address(0xCAFE);
    address private constant AUDITOR = address(0xAD17);
    address private constant OTHER = address(0xBEEF);

    ConfidentialStablecoin private token;
    CloakAgentVault private vault;
    SealedOTCDesk private desk;
    TransferHarness private harness;
    mapping(bytes32 => uint256) private known;
    mapping(bytes32 => bool) private seen;

    bytes32 private constant TRIVIAL = keccak256("TrivialEncrypt(address,uint256,uint8,bytes32)");
    bytes32 private constant SELECT = keccak256("FheIfThenElse(address,bytes32,bytes32,bytes32,bytes32)");
    bytes32 private constant NOT = keccak256("FheNot(address,bytes32,bytes32)");
    bytes32 private constant ADD = keccak256("FheAdd(address,bytes32,bytes32,bytes1,bytes32)");
    bytes32 private constant SUB = keccak256("FheSub(address,bytes32,bytes32,bytes1,bytes32)");
    bytes32 private constant LE = keccak256("FheLe(address,bytes32,bytes32,bytes1,bytes32)");
    bytes32 private constant GE = keccak256("FheGe(address,bytes32,bytes32,bytes1,bytes32)");
    bytes32 private constant AND = keccak256("FheBitAnd(address,bytes32,bytes32,bytes1,bytes32)");
    bytes32 private constant OR = keccak256("FheBitOr(address,bytes32,bytes32,bytes1,bytes32)");

    function setUp() public {
        require(block.chainid == 97 && COPROCESSOR.code.length != 0, "BSC Testnet fork required");
        token = new ConfidentialStablecoin();
        vault = new CloakAgentVault(address(token));
        desk = new SealedOTCDesk(address(token));
        harness = new TransferHarness();
        token.setOperator(address(vault), true);
        token.setOperator(address(desk), true);
        token.setOperator(address(harness), true);
        vm.recordLogs();
    }

    function _value(bytes32 handle) private view returns (uint256) {
        require(seen[handle], "handle missing from trace");
        return known[handle];
    }

    function _ops() private {
        TestVm.Log[] memory entries = vm.getRecordedLogs();
        for (uint256 i; i < entries.length; ++i) {
            TestVm.Log memory item = entries[i];
            if (item.emitter != COPROCESSOR) continue;
            bytes32 op = item.topics[0];
            bytes memory data = item.data;
            bytes32 out;
            uint256 value;
            if (op == TRIVIAL) {
                (value,, out) = abi.decode(data, (uint256, uint8, bytes32));
            } else if (op == SELECT) {
                (bytes32 cond, bytes32 yes, bytes32 no, bytes32 result) = abi.decode(data, (bytes32, bytes32, bytes32, bytes32));
                (out, value) = (result, _value(cond) == 1 ? _value(yes) : _value(no));
            } else if (op == NOT) {
                (bytes32 arg, bytes32 result) = abi.decode(data, (bytes32, bytes32));
                (out, value) = (result, _value(arg) == 0 ? 1 : 0);
            } else {
                (bytes32 lhs, bytes32 rhs, bytes1 scalar, bytes32 result) = abi.decode(data, (bytes32, bytes32, bytes1, bytes32));
                uint256 a = _value(lhs);
                uint256 b = scalar == 0 ? _value(rhs) : uint256(rhs);
                out = result;
                unchecked {
                    if (op == ADD) value = uint64(a + b);
                    else if (op == SUB) value = uint64(a - b);
                    else if (op == LE) value = a <= b ? 1 : 0;
                    else if (op == GE) value = a >= b ? 1 : 0;
                    else if (op == AND) value = a & b;
                    else if (op == OR) value = a | b;
                    else revert("unexpected coprocessor event");
                }
            }
            seen[out] = true;
            known[out] = value;
        }
    }

    function _balance(address account, uint256 expected) private view {
        require(_value(euint64.unwrap(token.confidentialBalanceOf(account))) == expected, "balance mismatch");
    }
    function _budget(uint256 rem, uint256 spent, uint32 count) private view {
        (euint64 r, euint64 s) = vault.getAgentBudgetHandles(TREASURY, AGENT);
        (bool active, uint32 c,) = vault.getAgentMeta(TREASURY, AGENT);
        require(_value(euint64.unwrap(r)) == rem && _value(euint64.unwrap(s)) == spent, "budget mismatch");
        require(active && c == count, "payment metadata mismatch");
    }
    function _settled(uint256 id, bool expected) private view {
        (,, ebool s) = desk.getOfferHandles(id);
        require(_value(ebool.unwrap(s)) == (expected ? 1 : 0), "settlement mismatch");
    }
    function _allocate(uint64 cap) private {
        vm.prank(TREASURY);
        vault.setAgentBudgetPlain(AGENT, cap, "Operator");
    }
    function _pay(uint64 amount) private {
        vm.prank(AGENT);
        vault.agentPayPlain(TREASURY, BUYER, amount);
    }
    function _offer(uint64 size, uint64 reserve) private returns (uint256) {
        vm.prank(TREASURY);
        return desk.createOfferPlain("BNB/cUSDT", size, reserve);
    }
    function _bid(uint256 id, address bidder, uint64 price) private {
        vm.prank(bidder);
        desk.submitSealedBidPlain(id, price);
    }

    function test_InsufficientTransferSilentlyMovesZero() public {
        token.mintPlaintext(TREASURY, 10);
        euint64 moved = harness.move(token, TREASURY, BUYER, 11);
        _ops();
        require(_value(euint64.unwrap(moved)) == 0, "nonzero transfer");
        _balance(TREASURY, 10);
        _balance(BUYER, 0);
    }
    function test_SufficientTransferMovesRequestedAmount() public {
        token.mintPlaintext(TREASURY, 10);
        euint64 moved = harness.move(token, TREASURY, BUYER, 7);
        _ops();
        require(_value(euint64.unwrap(moved)) == 7, "transfer amount mismatch");
        _balance(TREASURY, 3);
        _balance(BUYER, 7);
    }
    function test_KnownIssue_SelfTransferCreditOverwritesDebit() public {
        token.mintPlaintext(TREASURY, 10);
        harness.move(token, TREASURY, TREASURY, 3);
        _ops();
        _balance(TREASURY, 13);
    }
    function test_AuditorGrantIsSelectiveAndHandleScoped() public {
        token.mintPlaintext(TREASURY, 10);
        bytes32 first = euint64.unwrap(token.confidentialBalanceOf(TREASURY));
        require(acl.persistAllowed(first, TREASURY) && !acl.persistAllowed(first, AUDITOR), "initial ACL mismatch");
        vm.prank(TREASURY);
        token.grantAuditorView(AUDITOR);
        require(acl.persistAllowed(first, AUDITOR) && !acl.persistAllowed(first, OTHER), "selection mismatch");
        token.mintPlaintext(TREASURY, 1);
        bytes32 next = euint64.unwrap(token.confidentialBalanceOf(TREASURY));
        require(next != first && !acl.persistAllowed(next, AUDITOR), "grant unexpectedly carried forward");
    }
    function test_UnauthorizedHandleGrantReverts() public {
        token.mintPlaintext(TREASURY, 10);
        bytes32 h = euint64.unwrap(token.confidentialBalanceOf(TREASURY));
        vm.prank(OTHER);
        (bool ok,) = address(acl).call(abi.encodeCall(IACL.allow, (h, OTHER)));
        require(!ok && !acl.persistAllowed(h, OTHER), "unauthorized ACL grant");
    }
    function test_OnlyTokenOwnerCanSetOperator() public {
        vm.expectRevert(ConfidentialStablecoin.OnlyOwner.selector);
        vm.prank(OTHER);
        token.setOperator(OTHER, true);
    }
    function test_ZeroAuditorReverts() public {
        vm.expectRevert(ConfidentialStablecoin.ZeroAddress.selector);
        token.grantAuditorView(address(0));
    }
    function test_AllocationRegistersOneAgent() public {
        _allocate(50);
        _allocate(60);
        _ops();
        _budget(60, 0, 0);
        address[] memory agents = vault.getTreasuryAgents(TREASURY);
        require(agents.length == 1 && agents[0] == AGENT, "incorrect agent registry");
    }
    function test_PartialSpend() public {
        token.mintPlaintext(TREASURY, 100);
        _allocate(50);
        _pay(20);
        _ops();
        _budget(30, 20, 1);
        _balance(BUYER, 20);
    }
    function test_OverCapSilentlyMovesZeroAndCountsAttempt() public {
        token.mintPlaintext(TREASURY, 100);
        _allocate(50);
        _pay(51);
        _ops();
        _budget(50, 0, 1);
        _balance(BUYER, 0);
    }
    function test_UnfundedTreasuryDoesNotConsumeBudget() public {
        token.mintPlaintext(TREASURY, 1);
        _allocate(50);
        _pay(20);
        _ops();
        _budget(50, 0, 1);
        _balance(TREASURY, 1);
    }
    function test_CapReplacementPreservesLifetimeSpendAndCount() public {
        token.mintPlaintext(TREASURY, 100);
        _allocate(50);
        _pay(20);
        _allocate(5);
        _ops();
        _budget(5, 20, 1);
    }
    function test_UnauthorizedAgentReverts() public {
        _allocate(50);
        vm.expectRevert(CloakAgentVault.AgentInactive.selector);
        vm.prank(OTHER);
        vault.agentPayPlain(TREASURY, BUYER, 1);
    }
    function test_ZeroAgentReverts() public {
        vm.expectRevert(CloakAgentVault.ZeroAddress.selector);
        vault.setAgentBudgetPlain(address(0), 1, "");
    }
    function test_ZeroPaymentRecipientReverts() public {
        vm.expectRevert(CloakAgentVault.ZeroAddress.selector);
        vault.agentPayPlain(TREASURY, address(0), 1);
    }
    function test_OfferCreationPersistsMetaAndPermissions() public {
        uint256 id = _offer(10, 50);
        (address maker, string memory symbol, address last, uint32 count, bool open) = desk.getOfferMeta(id);
        require(id == 1 && desk.nextOfferId() == 2 && maker == TREASURY && open && count == 0 && last == address(0), "offer metadata");
        require(keccak256(bytes(symbol)) == keccak256("BNB/cUSDT"), "symbol");
        (euint64 size, euint64 reserve,) = desk.getOfferHandles(id);
        require(acl.persistAllowed(euint64.unwrap(size), TREASURY), "maker ACL missing");
        require(!acl.persistAllowed(euint64.unwrap(reserve), BUYER), "reserve bidder ACL leak");
        _ops();
        _settled(id, false);
    }
    function test_LosingBidLeavesValueBalancesAndSettlementUnchanged() public {
        token.mintPlaintext(TREASURY, 20);
        token.mintPlaintext(BUYER, 5);
        uint256 id = _offer(10, 50);
        _bid(id, BUYER, 49);
        _ops();
        _settled(id, false);
        _balance(TREASURY, 20);
        _balance(BUYER, 5);
    }
    function test_WinningAtReserveSettlesAndPaysOnce() public {
        token.mintPlaintext(TREASURY, 20);
        uint256 id = _offer(10, 50);
        _bid(id, BUYER, 50);
        _ops();
        _settled(id, true);
        _balance(TREASURY, 10);
        _balance(BUYER, 10);
    }
    function test_RepeatedWinningBidPaysZeroButChangesMeta() public {
        token.mintPlaintext(TREASURY, 20);
        uint256 id = _offer(10, 50);
        _bid(id, BUYER, 50);
        _bid(id, OTHER, 100);
        _ops();
        _settled(id, true);
        _balance(TREASURY, 10);
        _balance(BUYER, 10);
        _balance(OTHER, 0);
        (,, address last, uint32 count, bool open) = desk.getOfferMeta(id);
        require(last == OTHER && count == 2 && open, "expected bid bookkeeping");
    }
    function test_KnownIssue_UnfundedMatchMarksOfferSettled() public {
        token.mintPlaintext(TREASURY, 1);
        uint256 id = _offer(10, 50);
        _bid(id, BUYER, 50);
        _ops();
        _settled(id, true);
        _balance(BUYER, 0);
    }
    function test_ClosedOfferRejectsBids() public {
        uint256 id = _offer(10, 50);
        vm.prank(TREASURY);
        desk.closeOffer(id);
        vm.expectRevert(SealedOTCDesk.OfferNotOpen.selector);
        _bid(id, BUYER, 100);
    }
    function testFuzz_TransferMovesOnlyIfFunded(uint32 source, uint32 requested) public {
        token.mintPlaintext(TREASURY, source);
        harness.move(token, TREASURY, BUYER, requested);
        _ops();
        uint256 actual = requested <= source ? requested : 0;
        _balance(TREASURY, source - actual);
        _balance(BUYER, actual);
    }
    function testFuzz_ReserveThresholdAndBoundedPayout(uint32 size, uint32 reserve, uint32 price) public {
        token.mintPlaintext(TREASURY, size);
        uint256 id = _offer(size, reserve);
        _bid(id, BUYER, price);
        _ops();
        bool win = price >= reserve;
        _settled(id, win);
        _balance(TREASURY, win ? 0 : size);
        _balance(BUYER, win ? size : 0);
    }
}
