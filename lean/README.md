# CloakVault Lean 4 model

```sh
cd lean
lean --version                   # pinned to 4.30.0 through Elan
lean CloakVaultProofs.lean
```

The file prints `#print axioms` for each of the nine published theorems. Lean's standard foundational axioms may appear; the file introduces no axioms and contains no admitted proofs. The model concerns plaintext-equivalent arithmetic and committed transitions, not encryption security, Solidity bytecode equivalence, gas, or Zama infrastructure correctness.

| Solidity source | Model | Scope |
| --- | --- | --- |
| `ConfidentialStablecoin._transferBranchless` | `amountSelected`, `transfer`, `selfBalance` | `le` → `select` → modular `sub/add`. Uninitialized balance enters as zero. For distinct accounts the arithmetic sum is conserved if the two old balances sum to less than `2^64`. The two reads precede both writes; the credit write wins on aliasing. `selfBalance 10 3 = 13` disproves unconditional self-transfer idempotence. |
| `CloakAgentVault._savePolicy`, `_executeAgentPayment` | `savePolicy`, `actualPayment`, `agentPayment`, `paymentEpoch`, `executePayment` | Allocation replaces the remaining budget, retains initialized lifetime spend and count, and activates the policy. The cap comparison runs before token balance gating. Only actual transferred value changes the amounts; every committed payment increments the count. Per-allocation proofs exclude reallocation and do not claim a cap on the modular lifetime counter. |
| `SealedOTCDesk._evaluateBid` | `didFill`, `payout`, `bidState`, `evaluateBid` | Open offers match only once. `settled` records a match even if the token then transfers zero for lack of funds. Later bids on open offers still increment the count and set `lastBidder`; losing bids preserve balance **values**, not handle identities or permission logs. |

For the arithmetic model, amounts and balances are unsigned 64-bit inputs and `paymentCount`/`bidCount` have a checked `uint32` increment. Public guards, successful operator authorization and input verification are preconditions of the core transitions. ACL policy, events, encrypted handle identity and asynchronous decryptability are out of scope.
