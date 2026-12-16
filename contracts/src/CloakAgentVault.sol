// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ConfidentialStablecoin} from "./ConfidentialStablecoin.sol";

/// @title CloakAgentVault
/// @notice Confidential AI Agent Budget & Payroll Vault powered by Zama FHE on BNB Chain Testnet.
///         Treasury owners allocate encrypted spending budgets (`euint64`) to autonomous agents
///         or contractors. Agents spend up to their hidden cap without revealing remaining runway
///         or payment amounts on-chain.
contract CloakAgentVault is ZamaBscConfig {
    ConfidentialStablecoin public immutable token;

    struct AgentPolicy {
        address treasury;
        euint64 remainingBudget;
        euint64 totalSpent;
        uint32 paymentCount;
        bool active;
        string label;
    }

    // treasury => agent => policy
    mapping(address => mapping(address => AgentPolicy)) private _policies;
    mapping(address => address[]) private _treasuryAgents;

    event AgentBudgetSet(address indexed treasury, address indexed agent, string label);
    event AgentPaymentExecuted(
        address indexed treasury,
        address indexed agent,
        address indexed recipient,
        uint32 paymentIndex
    );
    event AgentRevoked(address indexed treasury, address indexed agent);
    event BudgetAuditorGranted(address indexed treasury, address indexed agent, address indexed auditor);

    error ZeroAddress();
    error AgentInactive();

    constructor(address _token) {
        if (_token == address(0)) revert ZeroAddress();
        token = ConfidentialStablecoin(_token);
    }

    /// @notice Allocates an FHE-encrypted spending budget to an AI agent or contractor.
    function setAgentBudget(
        address agent,
        externalEuint64 encryptedBudget,
        bytes calldata inputProof,
        string calldata label
    ) external {
        if (agent == address(0)) revert ZeroAddress();
        euint64 budget = FHE.fromExternal(encryptedBudget, inputProof);
        _savePolicy(msg.sender, agent, budget, label);
    }

    /// @notice Convenience plaintext-to-FHE budget allocation for 1-click testnet demos.
    function setAgentBudgetPlain(
        address agent,
        uint64 budgetAmount,
        string calldata label
    ) external {
        if (agent == address(0)) revert ZeroAddress();
        euint64 budget = FHE.asEuint64(budgetAmount);
        _savePolicy(msg.sender, agent, budget, label);
    }

    function _savePolicy(
        address treasury,
        address agent,
        euint64 budget,
        string calldata label
    ) internal {
        AgentPolicy storage p = _policies[treasury][agent];
        if (p.treasury == address(0)) {
            _treasuryAgents[treasury].push(agent);
        }
        p.treasury = treasury;
        p.remainingBudget = budget;
        if (!FHE.isInitialized(p.totalSpent)) {
            p.totalSpent = FHE.asEuint64(0);
            FHE.allowThis(p.totalSpent);
            FHE.allow(p.totalSpent, treasury);
            FHE.allow(p.totalSpent, agent);
        }
        p.active = true;
        p.label = label;

        FHE.allowThis(budget);
        FHE.allow(budget, treasury);
        FHE.allow(budget, agent);

        emit AgentBudgetSet(treasury, agent, label);
    }

    /// @notice Agent executes a confidential payment out of `treasury`'s encrypted cUSDT balance,
    ///         enforcing `amount <= remainingBudget` homomorphically via `FHE.select`.
    function agentPay(
        address treasury,
        address recipient,
        externalEuint64 encryptedAmount,
        bytes calldata inputProof
    ) external {
        if (recipient == address(0)) revert ZeroAddress();
        euint64 amount = FHE.fromExternal(encryptedAmount, inputProof);
        _executeAgentPayment(treasury, msg.sender, recipient, amount);
    }

    /// @notice Convenience plaintext-to-FHE agent payment for instant testnet verification.
    function agentPayPlain(
        address treasury,
        address recipient,
        uint64 amount
    ) external {
        if (recipient == address(0)) revert ZeroAddress();
        _executeAgentPayment(treasury, msg.sender, recipient, FHE.asEuint64(amount));
    }

    function _executeAgentPayment(
        address treasury,
        address agent,
        address recipient,
        euint64 requestedAmount
    ) internal {
        AgentPolicy storage p = _policies[treasury][agent];
        if (!p.active) revert AgentInactive();

        // Homomorphically verify requestedAmount <= remainingBudget without leaking budget bounds
        ebool withinCap = FHE.le(requestedAmount, p.remainingBudget);
        euint64 spendAmount = FHE.select(withinCap, requestedAmount, FHE.asEuint64(0));

        FHE.allowTransient(spendAmount, address(token));
        euint64 actualTransferred = token.operatorTransferEncrypted(treasury, recipient, spendAmount);

        p.remainingBudget = FHE.sub(p.remainingBudget, actualTransferred);
        p.totalSpent = FHE.add(p.totalSpent, actualTransferred);
        p.paymentCount += 1;

        FHE.allowThis(p.remainingBudget);
        FHE.allow(p.remainingBudget, treasury);
        FHE.allow(p.remainingBudget, agent);
        FHE.allowThis(p.totalSpent);
        FHE.allow(p.totalSpent, treasury);
        FHE.allow(p.totalSpent, agent);

        emit AgentPaymentExecuted(treasury, agent, recipient, p.paymentCount);
    }

    /// @notice Revokes an agent's spending authority immediately.
    function revokeAgent(address agent) external {
        _policies[msg.sender][agent].active = false;
        emit AgentRevoked(msg.sender, agent);
    }

    /// @notice Selective disclosure: lets treasury owner grant an auditor decryption access to an agent's budget.
    function grantBudgetAuditView(address agent, address auditor) external {
        if (auditor == address(0)) revert ZeroAddress();
        AgentPolicy storage p = _policies[msg.sender][agent];
        if (FHE.isInitialized(p.remainingBudget)) {
            FHE.allow(p.remainingBudget, auditor);
        }
        if (FHE.isInitialized(p.totalSpent)) {
            FHE.allow(p.totalSpent, auditor);
        }
        emit BudgetAuditorGranted(msg.sender, agent, auditor);
    }

    function getAgentMeta(address treasury, address agent)
        external
        view
        returns (bool active, uint32 paymentCount, string memory label)
    {
        AgentPolicy storage p = _policies[treasury][agent];
        return (p.active, p.paymentCount, p.label);
    }

    function getAgentBudgetHandles(address treasury, address agent)
        external
        view
        returns (euint64 remainingBudget, euint64 totalSpent)
    {
        AgentPolicy storage p = _policies[treasury][agent];
        return (p.remainingBudget, p.totalSpent);
    }

    function getTreasuryAgents(address treasury) external view returns (address[] memory) {
        return _treasuryAgents[treasury];
    }
}
