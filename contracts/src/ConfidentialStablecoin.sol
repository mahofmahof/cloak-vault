// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title ConfidentialStablecoin (cUSDT)
/// @notice FHE-encrypted confidential stablecoin on BNB Smart Chain Testnet (Zama Protocol).
///         All balances and transfers are stored and evaluated as encrypted `euint64` handles.
///         Uses branchless `FHE.select` transfers to prevent balance-bound leakage via reverts,
///         and supports selective auditor disclosure via `FHE.allow`.
contract ConfidentialStablecoin is ZamaBscConfig {
    string public constant name = "Confidential USDT";
    string public constant symbol = "cUSDT";
    uint8 public constant decimals = 6;
    uint64 public constant FAUCET_AMOUNT = 10_000 * 1_000_000; // 10,000 cUSDT (6 decimals)

    address public immutable owner;
    uint64 public totalMintedPublic;

    mapping(address => euint64) private _balances;
    mapping(address => mapping(address => euint64)) private _allowances;
    mapping(address => bool) public authorizedOperators;
    mapping(address => mapping(address => bool)) public balanceAuditors;

    event ConfidentialTransfer(address indexed from, address indexed to);
    event ConfidentialApproval(address indexed owner, address indexed spender);
    event AuditorViewGranted(address indexed account, address indexed auditor);
    event OperatorUpdated(address indexed operator, bool enabled);
    event FaucetMinted(address indexed to, uint64 publicAmount);

    error OnlyOwner();
    error OnlyAuthorizedOperator();
    error ZeroAddress();

    modifier onlyOwner() {
        if (msg.sender != owner) revert OnlyOwner();
        _;
    }

    constructor() {
        owner = msg.sender;
    }

    /// @notice Authorizes CloakVault protocol contracts (AgentVault, SealedOTCDesk) to execute
    ///         atomic encrypted transfers using transient ACL permissions.
    function setOperator(address operator, bool enabled) external onlyOwner {
        if (operator == address(0)) revert ZeroAddress();
        authorizedOperators[operator] = enabled;
        emit OperatorUpdated(operator, enabled);
    }

    /// @notice Testnet faucet: mints 10,000 cUSDT as an encrypted `euint64` handle to caller.
    function faucetMint() external {
        _mintEncrypted(msg.sender, FAUCET_AMOUNT);
    }

    /// @notice Mints an arbitrary testnet amount to `to` (open on testnet for judge demos).
    function mintPlaintext(address to, uint64 amount) external {
        if (to == address(0)) revert ZeroAddress();
        _mintEncrypted(to, amount);
    }

    function _mintEncrypted(address to, uint64 amount) internal {
        euint64 encAmount = FHE.asEuint64(amount);
        euint64 nextBal = FHE.isInitialized(_balances[to])
            ? FHE.add(_balances[to], encAmount)
            : encAmount;
        _balances[to] = nextBal;
        FHE.allowThis(nextBal);
        FHE.allow(nextBal, to);
        totalMintedPublic += amount;
        emit FaucetMinted(to, amount);
        emit ConfidentialTransfer(address(0), to);
    }

    /// @notice Returns the encrypted balance handle (`euint64`) of `account`.
    ///         Only `account` (and explicitly granted auditors) can decrypt via Zama KMS/Relayer.
    function confidentialBalanceOf(address account) external view returns (euint64) {
        return _balances[account];
    }

    /// @notice Returns the encrypted allowance handle (`euint64`).
    function confidentialAllowance(address holder, address spender) external view returns (euint64) {
        return _allowances[holder][spender];
    }

    /// @notice Selective disclosure: grants `auditor` KMS decryption rights to caller's current balance handle.
    function grantAuditorView(address auditor) external {
        if (auditor == address(0)) revert ZeroAddress();
        euint64 bal = _balances[msg.sender];
        if (FHE.isInitialized(bal)) {
            FHE.allow(bal, auditor);
        }
        balanceAuditors[msg.sender][auditor] = true;
        emit AuditorViewGranted(msg.sender, auditor);
    }

    /// @notice Confidential transfer using client-encrypted input + Zama ZKPoK `inputProof`.
    function confidentialTransfer(
        address to,
        externalEuint64 encryptedAmount,
        bytes calldata inputProof
    ) external returns (euint64 transferred) {
        if (to == address(0)) revert ZeroAddress();
        euint64 amount = FHE.fromExternal(encryptedAmount, inputProof);
        return _transferBranchless(msg.sender, to, amount);
    }

    /// @notice Approves `spender` with a client-encrypted `euint64` allowance.
    function confidentialApprove(
        address spender,
        externalEuint64 encryptedAmount,
        bytes calldata inputProof
    ) external returns (bool) {
        if (spender == address(0)) revert ZeroAddress();
        euint64 amount = FHE.fromExternal(encryptedAmount, inputProof);
        _allowances[msg.sender][spender] = amount;
        FHE.allowThis(amount);
        FHE.allow(amount, msg.sender);
        FHE.allow(amount, spender);
        emit ConfidentialApproval(msg.sender, spender);
        return true;
    }

    /// @notice Authorized protocol hook (AgentVault / SealedOTCDesk) for atomic encrypted transfers.
    function operatorTransferEncrypted(
        address from,
        address to,
        euint64 amount
    ) external returns (euint64 transferred) {
        if (!authorizedOperators[msg.sender]) revert OnlyAuthorizedOperator();
        if (to == address(0)) revert ZeroAddress();
        transferred = _transferBranchless(from, to, amount);
        FHE.allowTransient(transferred, msg.sender);
    }

    /// @dev Branchless FHE transfer: never reverts on insufficient balance (transfers 0 instead)
    ///      so observers cannot binary-search a user's encrypted balance via revert side-channels.
    function _transferBranchless(
        address from,
        address to,
        euint64 amount
    ) internal returns (euint64 transferred) {
        euint64 fromBal = FHE.isInitialized(_balances[from])
            ? _balances[from]
            : FHE.asEuint64(0);
        ebool canSpend = FHE.le(amount, fromBal);
        transferred = FHE.select(canSpend, amount, FHE.asEuint64(0));

        euint64 newFrom = FHE.sub(fromBal, transferred);
        euint64 toBal = FHE.isInitialized(_balances[to])
            ? _balances[to]
            : FHE.asEuint64(0);
        euint64 newTo = FHE.add(toBal, transferred);

        _balances[from] = newFrom;
        _balances[to] = newTo;

        FHE.allowThis(newFrom);
        FHE.allow(newFrom, from);
        FHE.allowThis(newTo);
        FHE.allow(newTo, to);
        FHE.allowThis(transferred);
        FHE.allow(transferred, from);
        FHE.allow(transferred, to);

        emit ConfidentialTransfer(from, to);
    }
}
