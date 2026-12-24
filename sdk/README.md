# `@cloakvault/sdk`

Ethers v6 client for BNB Smart Chain Testnet 97 and Zama protocol ID 10001. This package is built from the repository; no registry publication is implied.

```sh
cd sdk && npm ci && npm run typecheck && npm test
npm pack
```

Install the packed tarball alongside `ethers` in the consuming project. Read-only usage:

```ts
import { CloakVaultClient } from "@cloakvault/sdk";
const client = await CloakVaultClient.connect();
const handle = await client.balanceHandle("0x6ca6a1A8DCc56d0420b756B134c8563C7449c3DF");
console.log(handle); // bytes32 reference, not a balance or ciphertext payload
```

Confidential writes require a connected signer and a compatible BSC Testnet Zama encryptor. Inject your initialized Zama relayer instance; the SDK does not bootstrap relayer credentials, substitute a service, or fall back to plaintext calldata.

```ts
import { CloakVaultClient, type EncryptUint64 } from "@cloakvault/sdk";
const encrypt: EncryptUint64 = async ({ contractAddress, userAddress, values }) => {
  const input = zama.createEncryptedInput(contractAddress, userAddress);
  for (const value of values) input.add64(value);
  return input.encrypt();
};
const client = await CloakVaultClient.connect({ signer, encrypt });
await (await client.setAgentBudget(agentAddress, 2_500_000_000n, "Treasury agent")).wait();
```

| Workflow | Methods |
| --- | --- |
| cUSDT | `balanceHandle`, `transfer`, `grantAuditorView` |
| Budgets | `setAgentBudget`, `agentPay`, `budgetHandles`, `grantBudgetAuditView`, `revokeAgent` |
| OTC | `createOffer`, `submitSealedBid`, `offerHandles`, `closeOffer` |

Amounts are `bigint` base units (cUSDT uses 6 decimals; agree on a reserve-price scale with your counterparties). Encrypt each ordered batch once with a single proof for the signer and exact contract. Read-only connections need no wallet. A receipt confirms transaction execution, not that the selected amount was nonzero. Disclosures apply to the granted handle only, and reads do not perform KMS decryption. Do not use the current deployments with real funds; see the repository threat model.
