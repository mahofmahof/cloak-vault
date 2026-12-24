# CloakVault · Confidential Finance Suite

[![Verify & deploy](https://github.com/mahofmahof/cloak-vault/actions/workflows/ci.yml/badge.svg)](https://github.com/mahofmahof/cloak-vault/actions/workflows/ci.yml)
![BNB Smart Chain Testnet 97](https://img.shields.io/badge/BNB_Testnet-97-e8b931)
![Zama Protocol 10001](https://img.shields.io/badge/Zama_Protocol-10001-101827)

CloakVault is a Zama FHEVM reference suite for cUSDT transfers and disclosure, encrypted agent budgets, and sealed OTC reserve matching on **BNB Smart Chain Testnet (97)**. Built for the BNB Chain Privacy Hackathon, Zama Track.

**[Open the live dashboard](https://mahofmahof.github.io/cloak-vault/)** · [SDK](sdk/) · [Verification model](lean/) · [Threat model and disclosure](SECURITY.md)

> **Testnet only; not audited.** The live code has a self-transfer accounting defect and can mark an unfunded OTC offer settled. Do not use it with real funds. Browser demo forms use **public plaintext helper calldata**; use the SDK for client-encrypted writes.

## Network and deployments

| Contract | BSC Testnet address |
| --- | --- |
| `ConfidentialStablecoin` (`cUSDT`) | [`0x6ca6a1A8DCc56d0420b756B134c8563C7449c3DF`](https://testnet.bscscan.com/address/0x6ca6a1A8DCc56d0420b756B134c8563C7449c3DF) |
| `CloakAgentVault` | [`0x1F6C9e24cADAcce3955f7Bf28b601407b2849c42`](https://testnet.bscscan.com/address/0x1F6C9e24cADAcce3955f7Bf28b601407b2849c42) |
| `SealedOTCDesk` | [`0xd51f0ec55cbf5977E39e53Fd0acc47C07992F43D`](https://testnet.bscscan.com/address/0xd51f0ec55cbf5977E39e53Fd0acc47C07992F43D) |
| Zama ACL | [`0x9Adac873Ae2f737AF011f0778305Cff0B220ac36`](https://testnet.bscscan.com/address/0x9Adac873Ae2f737AF011f0778305Cff0B220ac36) |
| Zama Coprocessor | [`0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08`](https://testnet.bscscan.com/address/0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08) |
| Zama KMSVerifier | [`0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB`](https://testnet.bscscan.com/address/0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB) |

## Architecture

```mermaid
flowchart LR
  Client["Wallet + SDK encryptor"] -->|"handles + input proof"| TX["BSC Testnet 97"]
  Dashboard["Dashboard"] -->|"read bytes32 handles"| TX
  TX --> Token["cUSDT"]
  TX --> Vault["Agent Vault"]
  TX --> Desk["OTC Desk"]
  Vault -->|"transient grant + transfer"| Token
  Desk -->|"transient grant + payout"| Token
  Token --> Exec["Zama Coprocessor: compare / select / update"]
  Vault --> Exec
  Desk --> Exec
  Exec --> ACL["Per-handle ACL"]
  ACL --> KMS["Authorized user / auditor decryption"]
```

### SDK quickstart

```ts
import { CloakVaultClient } from "@cloakvault/sdk";
const client = await CloakVaultClient.connect({ signer, encrypt });
const handle = await client.balanceHandle(await signer.getAddress());
console.log(handle); // bytes32, not the decrypted balance
await (await client.transfer(recipient, 1_000_000n)).wait(); // 1 cUSDT in base units
```

See the [SDK guide](sdk/README.md) for building the package and supplying a compatible Zama encryptor. A successful receipt does not establish that any value moved.

## Verification

| Lean 4 theorem | What it establishes |
| --- | --- |
| `branchless_transfer_conservation` | Distinct-account balance sum is unchanged under the stated no-overflow bound. |
| `branchless_transfer_no_underflow` | Selected transfer does not exceed source balance; insufficient requests select zero. |
| `branchless_transfer_self_write` | The destination write wins on self-transfer; 10 becomes 13 for an affordable request of 3. |
| `agent_budget_non_exceedance` | Cumulative actual payments plus remaining budget equals the starting allowance for one allocation. |
| `agent_budget_monotonic` | Committed payments cannot increase remaining budget. |
| `agent_overbudget_silent_zero` | An over-cap request produces zero actual transfer in the arithmetic model. |
| `otc_single_settlement_idempotent` | After a match, subsequent bids pay zero and leave the settled value true; metadata still changes. |
| `otc_reserve_price_soundness` | For an accepted bid, the encrypted match condition is `!settled && bidPrice >= reservePrice`. |
| `otc_losing_bid_no_state_change` | Below-reserve bids preserve both balance values, not handle identities. |

Foundry: **27 passing tests**, including the four unchanged live-fork tests and two fuzz tests (256 cases each), at BSC Testnet block **150352000**. The expanded suite uses real Zama fork contracts and checks arithmetic by replaying executor events for known fixture inputs; it does not decrypt live user balances.

```sh
npm ci
forge test --fork-url https://bsc-testnet-rpc.publicnode.com --fork-block-number 150352000 -vv
(cd lean && lean CloakVaultProofs.lean)
(cd sdk && npm ci && npm run typecheck && npm test)
(cd app && npm ci && npm run build)
```

To run the dashboard locally, use `cd app && npm run dev`. The default Pages deployment publishes `app/dist` through the verification workflow on `main`.

## Try the dashboard

1. Open the dashboard without a wallet to try the sandbox. The handle inspector is separate and reads the live chain even in sandbox mode.
2. For a live demo, get testnet gas from the [BNB Chain Testnet Faucet](https://www.bnbchain.org/en/testnet-faucet), connect on chain 97, and mint cUSDT. Inspect the balance handle and open the mint transaction in BscScan.
3. Allocate a budget to an agent, then pay a **different** recipient from that agent wallet. For OTC, use a **different** bidder than the maker. Try below-reserve and at-reserve bids, and use the OTC offer ID to inspect the settlement handle.
4. Grant an auditor access to your current balance handle using the disclosure tab. The dashboard does not perform decryption.

Historical testnet transactions: [cUSDT faucet mint](https://testnet.bscscan.com/tx/0x10c2389f5b23c958a69aa79e7849a94e469b83b1991938a3683b19cf180f8aea) · [OTC offer creation](https://testnet.bscscan.com/tx/0x86003444e59fdfc986a84bd53bd068cd30719fb5f778eeaf5c59b8928902276c).

## License

[MIT](LICENSE) for repository code. Third-party dependencies retain their respective licenses.
