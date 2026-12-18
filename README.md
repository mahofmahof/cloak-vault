# CloakVault — Zama FHE Confidential Onchain Finance Suite on BNB Chain

> Built for the **BNB Chain Privacy Hackathon — Zama Track ($10,000)** on **BNB Smart Chain Testnet (Chain ID `97`)** using `@fhevm/solidity@0.14.9` (`ZamaBscConfig`).

Control **exactly what you reveal** when you pay, trade, or deploy autonomous AI agents on BNB Chain. Balances, agent spending caps, and OTC reserve prices execute homomorphically as Zama `euint64` ciphertexts with **branchless FHE execution** and **selective auditor disclosure**.

- **Live Web App:** [https://mahofmahof.github.io/cloak-vault/](https://mahofmahof.github.io/cloak-vault/) *(supports both **Live BSC Testnet** with MetaMask and **Instant Preview Mode** without a wallet)*
- **Deployed Contracts on BNB Smart Chain Testnet (Chain ID `97`):**
  - `ConfidentialStablecoin` (`cUSDT`): [`0x6ca6a1A8DCc56d0420b756B134c8563C7449c3DF`](https://testnet.bscscan.com/address/0x6ca6a1A8DCc56d0420b756B134c8563C7449c3DF)
  - `CloakAgentVault`: [`0x1F6C9e24cADAcce3955f7Bf28b601407b2849c42`](https://testnet.bscscan.com/address/0x1F6C9e24cADAcce3955f7Bf28b601407b2849c42)
  - `SealedOTCDesk`: [`0xd51f0ec55cbf5977E39e53Fd0acc47C07992F43D`](https://testnet.bscscan.com/address/0xd51f0ec55cbf5977E39e53Fd0acc47C07992F43D)
- **Zama Protocol Infrastructure (BSC Testnet `97`, Protocol ID `10001`):**
  - ACL: `0x9Adac873Ae2f737AF011f0778305Cff0B220ac36`
  - Coprocessor: `0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08`
  - KMSVerifier: `0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB`

---

## Live On-Chain Proof (BSC Testnet Chain ID `97`)

| Action | Contract | Verified BscScan TX |
| :--- | :--- | :--- |
| Encrypted `cUSDT` Faucet Mint (`euint64` handle) | `ConfidentialStablecoin` | [`0x10c2389f...180f8aea`](https://testnet.bscscan.com/tx/0x10c2389f5b23c958a69aa79e7849a94e469b83b1991938a3683b19cf180f8aea) |
| Encrypted Sealed-Bid OTC Offer Creation | `SealedOTCDesk` | [`0x86003444...8902276c`](https://testnet.bscscan.com/tx/0x86003444e59fdfc986a84bd53bd068cd30719fb5f778eeaf5c59b8928902276c) |

---

## System Architecture

```mermaid
flowchart LR
    U["User / DAO / AI Agent"] --> UI["CloakVault Web App (React + ethers v6)"]
    UI --> C1["ConfidentialStablecoin (cUSDT)"]
    UI --> C2["CloakAgentVault (Branchless Agent Budgets)"]
    UI --> C3["SealedOTCDesk (Homomorphic DarkPool)"]
    C1 & C2 & C3 --> CP["Zama Coprocessor (BSC-97 · Protocol 10001)"]
    C1 & C2 & C3 --> ACL["Zama ACL (FHE.allow / allowTransient)"]
    ACL --> KMS["Zama KMSVerifier (Selective Auditor Decryption)"]
```

### 3 Real FHE Smart Contracts (`@fhevm/solidity@0.14.9`)

1. **`ConfidentialStablecoin.sol` (`cUSDT`):**
   - Stores balances and allowances as encrypted `euint64` ciphertext handles.
   - **Branchless FHE Transfers:** Uses `FHE.le(amount, bal)` + `FHE.select(canSpend, amount, 0)` so observers cannot probe balances via revert side-channels.
   - **Selective Auditor Disclosure:** `grantAuditorView(address auditor)` invokes `FHE.allow(balance, auditor)`, letting users or DAOs grant read-only decryption rights without making balances public.
2. **`CloakAgentVault.sol` — Confidential AI Agent Budget & Payroll Vault:**
   - Treasury owners assign encrypted `euint64` spending caps to autonomous AI agents or contractors.
   - Agents execute confidential payouts via `FHE.le(requested, remainingBudget)` + `FHE.select` + transient permissions (`FHE.allowTransient`) without leaking remaining runway or payment amounts on-chain.
3. **`SealedOTCDesk.sol` — Homomorphic Sealed-Bid OTC DarkPool:**
   - Makers post encrypted block sizes and encrypted reserve prices (`euint64`).
   - Takers submit sealed bids evaluated homomorphically via `FHE.and(FHE.not(settled), FHE.ge(bidPrice, reservePrice))` — atomic confidential settlement with zero reserve-price or losing-bid leakage.

---

## How to Use (Step-by-Step)

### Option A — Live on BNB Smart Chain Testnet (Recommended)
1. **Get Testnet Gas (tBNB):** Claim free tBNB from the [BNB Chain Testnet Faucet](https://www.bnbchain.org/en/testnet-faucet).
2. **Connect Wallet:** Open [https://mahofmahof.github.io/cloak-vault/](https://mahofmahof.github.io/cloak-vault/), click **Connect Wallet**, and approve the automatic switch to **BNB Smart Chain Testnet (Chain ID `97`)**. The top badge turns green (`BSC-97 Coprocessor Live`) and syncs your live on-chain `euint64` handles.
3. **Mint Encrypted `cUSDT`:** Click **Mint 10,000 Encrypted cUSDT**. Your wallet signs a live `faucetMint()` transaction and your encrypted `euint64` balance handle updates on-chain.
4. **Test All 3 Confidential Flows:**
   - **Tab 1 — Agent Budget Vault:** Your connected wallet is auto-filled as the Agent Wallet for easy self-testing. Click **Set Encrypted Agent Cap** to seal an `euint64` spending limit, then execute a **Private Agent Payment** (try an amount over the cap — the transaction still succeeds with `0` transferred, proving branchless execution!).
   - **Tab 2 — Sealed-Bid OTC Desk:** Click **Post Encrypted OTC Offer** with a size and hidden reserve price, then submit a sealed counterparty bid below or above the reserve price.
   - **Tab 3 — Auditor Disclosure:** Enter any auditor EVM address and click **Grant Selective KMS View** to call `FHE.allow(balance, auditor)` on Zama's live BSC-97 ACL.
5. **Verify On-Chain:** Every action appends a clickable **BscScan TX link** and ciphertext handle inside the **FHE Execution Log** panel.

### Option B — Instant Preview (No Wallet Required)
Open [https://mahofmahof.github.io/cloak-vault/](https://mahofmahof.github.io/cloak-vault/) without connecting a wallet to interactively explore the encrypted handle transitions, branchless over-cap masking, sealed-bid OTC evaluation, and selective ACL disclosure flows locally.

---

## Privacy & Threat Model (Honest FHE Engineering)

FHE protects **state and values**, not L1 network metadata. CloakVault explicitly separates what is cryptographically hidden from what remains observable on a public EVM chain:

| Property | On-Chain Visibility | Mechanism / Production Mitigation |
| :--- | :--- | :--- |
| Token balances & transfer amounts | **Hidden** | Encrypted `euint64` handles; branchless `FHE.select` (no revert oracle) |
| Agent spending cap & remaining runway | **Hidden** | Encrypted `euint64` remaining/spent handles; over-cap calls settle `0` cleanly |
| OTC block size, reserve price & losing bids | **Hidden** | Homomorphic `FHE.ge` + `FHE.select`; losing bids reveal no distance to reserve |
| Call count, timing & sender/recipient addresses | **Public (L1 metadata)** | Standard EVM tx envelope; production deployments pair CloakVault with periodic dummy heartbeats, stealth recipient addresses, and batched payouts to flatten traffic analysis |
| Auditor balance decryption | **Opt-in only** | Explicitly scoped per-address via Zama ACL `FHE.allow(balance, auditor)` |

---

## Verification (Live BSC Testnet Fork — Zero Mocks)

```bash
forge test --fork-url https://bsc-testnet-rpc.publicnode.com -vv
```

All **4/4 live BSC Testnet fork tests PASS** against Zama's real deployed ACL, Coprocessor, and KMSVerifier on Chain ID `97`:
- `test_LiveBscTestnet_ProtocolIdAndFaucetMint` (`PASS`, `protocolId == 10001`)
- `test_LiveBscTestnet_AgentBudgetAndConfidentialPayment` (`PASS`)
- `test_LiveBscTestnet_SealedBidOTCDarkPool` (`PASS`)
- `test_AccessControl_UnauthorizedOperatorReverts` (`PASS`)

---

## Quick Start (Local Development)

```bash
# 1. Clone & install Solidity dependencies
git clone https://github.com/mahofmahof/cloak-vault.git
cd cloak-vault
npm install

# 2. Run live BSC Testnet fork tests (Foundry)
forge test --fork-url https://bsc-testnet-rpc.publicnode.com -vv

# 3. Run the web app locally
cd app
npm install
npm run dev
```

## License
MIT
