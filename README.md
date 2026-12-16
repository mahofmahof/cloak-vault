# CloakVault — Zama FHE Confidential Onchain Finance Suite on BNB Chain

> Built for the **BNB Chain Privacy Hackathon — Zama Track ($10,000)** on **BNB Smart Chain Testnet (Chain ID 97)** using `@fhevm/solidity@0.14.9` (`ZamaBscConfig`).

- **Live Web App:** https://mahofmahof.github.io/cloak-vault/
- **Deployed Contracts on BNB Smart Chain Testnet (Chain ID `97`):**
  - `ConfidentialStablecoin` (`cUSDT`): [`0x6ca6a1A8DCc56d0420b756B134c8563C7449c3DF`](https://testnet.bscscan.com/address/0x6ca6a1A8DCc56d0420b756B134c8563C7449c3DF)
  - `CloakAgentVault`: [`0x1F6C9e24cADAcce3955f7Bf28b601407b2849c42`](https://testnet.bscscan.com/address/0x1F6C9e24cADAcce3955f7Bf28b601407b2849c42)
  - `SealedOTCDesk`: [`0xd51f0ec55cbf5977E39e53Fd0acc47C07992F43D`](https://testnet.bscscan.com/address/0xd51f0ec55cbf5977E39e53Fd0acc47C07992F43D)
- **Zama Protocol Infrastructure (BSC Testnet 97, Protocol ID `10001`):**
  - ACL: `0x9Adac873Ae2f737AF011f0778305Cff0B220ac36`
  - Coprocessor: `0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08`
  - KMSVerifier: `0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB`

## Architecture (3 Real FHE Smart Contracts)
1. **`ConfidentialStablecoin.sol` (`cUSDT`):**
   - Stores balances & allowances as encrypted `euint64` ciphertext handles.
   - **Branchless FHE Transfers:** Uses `FHE.le(amount, bal)` + `FHE.select(canSpend, amount, 0)` so observers can never probe balance bounds via revert side-channels.
   - **Selective Auditor Disclosure:** `grantAuditorView(address auditor)` calls `FHE.allow(balance, auditor)` so users/DAOs choose *who* can decrypt their balance.
2. **`CloakAgentVault.sol` — Confidential AI Agent Budget & Payroll Vault:**
   - Treasury owners allocate encrypted `euint64` spending caps to autonomous AI agents or contractors.
   - Agents execute confidential payments (`FHE.le(requested, remainingBudget)` + `FHE.select` + transient ACL `FHE.allowTransient`) without leaking remaining runway or payment amounts on-chain.
3. **`SealedOTCDesk.sol` — Homomorphic Sealed-Bid OTC DarkPool:**
   - Makers post encrypted reserve prices and encrypted sizes (`euint64`).
   - Takers submit encrypted bids evaluated via `FHE.and(FHE.not(settled), FHE.ge(bidPrice, reservePrice))` — atomic confidential settlement with zero reserve-price or losing-bid leakage.

## Verification (Live BNB Smart Chain Testnet Fork — Zero Mocks)
```bash
forge test --fork-url https://bsc-testnet-rpc.publicnode.com -vv
```
All **4/4 live BSC Testnet fork tests PASS** against Zama's live deployed ACL, Coprocessor, and KMSVerifier on Chain ID `97`:
- `test_LiveBscTestnet_ProtocolIdAndFaucetMint` (`PASS`, `protocolId == 10001`)
- `test_LiveBscTestnet_AgentBudgetAndConfidentialPayment` (`PASS`)
- `test_LiveBscTestnet_SealedBidOTCDarkPool` (`PASS`)
- `test_AccessControl_UnauthorizedOperatorReverts` (`PASS`)

## Quick Start
```bash
# Build & test FHE contracts on live BSC Testnet fork
npm install
forge test --fork-url https://bsc-testnet-rpc.publicnode.com -vv

# Run web app locally
cd app
npm install
npm run dev
```
