# Security policy and threat model

**Supported scope:** the BNB Smart Chain Testnet (97) reference deployment and the current `main` client code. This is not audited, not mainnet-ready, and must not custody real funds. Testnet cUSDT has open minting and no backing. The deployed addresses are historical fixtures, not security endorsements.

## Observable and trusted boundaries

- Observers can see transaction senders, recipients, timing, calldata, events, handle references, labels, offer and bid metadata, and transaction ordering. The browser wallet demo uses public plaintext helper calldata. Client-encrypted SDK calls protect input values subject to the configured Zama system and client security, not participant identities or marketplace activity.
- Confidential execution depends on the BSC host chain, Zama coprocessor, access-control contract, KMS and relayer infrastructure, and the wallet/client that submits the input proof. The app's RPC code check and the SDK's protocol ID check confirm configuration signals, not contract authenticity or service health on their own. An untrusted RPC can misreport reads; verify the deployment and endpoint independently.
- Token operators are trusted: the owner can authorize contracts to initiate transfers without token allowances. Wallet keys, hosted frontends, RPC credentials and relayer settings are operational trust boundaries. Do not put secrets into `VITE_*` config or submit sensitive real data to testnet.

## Branchless arithmetic

Balance and budget checks use `FHE.le` and `FHE.select`, so insufficiency selects zero instead of reverting based on the encrypted comparison. OTC matching also selects a payout or zero without directly branching on reserve or settled plaintext. Receipt success is not proof of value movement. Invalid proofs, authorization failures, zero addresses, closed offers, counter overflow, or infrastructure failures can still revert. This does not establish constant-time execution, hide transaction metadata, or make the app MEV-resistant.

## Transient versus persistent ACL

`FHE.allowTransient` grants access to an intermediate handle for cross-contract use in the same transaction. It should not be treated as persistent decryption permission. `FHE.allowThis` preserves access for the contract across transactions. User and auditor grants via `FHE.allow` are for the particular handle; a grant to an old balance or budget does not extend automatically to newly produced handles. A `balanceAuditors` flag records a grant call, not current-handle eligibility. The contract has no method to claw back disclosed values or roll back a persistent grant to a historical handle. Check the actual current handle and ACL before relying on disclosure.

## Known deployment limitations

- **Self-transfer accounting:** on an aliased transfer, the destination write overwrites the sender debit, increasing the stored balance for ordinary positive affordable amounts. Supply conservation is verified only for non-aliasing transfers within the arithmetic bound. Do not treat these deployments as sound tokens. A future audited deployment should fix the transition rather than changing the model to hide it.
- **Agent accounting:** reallocation resets remaining budget, but lifetime spend and attempt count persist. A zero-value attempt increments the count. Lifetime encrypted spend uses modular `uint64` arithmetic and is not a global lifetime limit.
- **OTC:** no funding reservation or two-sided asset exchange. A reserve match may mark an unfunded offer settled even if the token transfers nothing. Further bids may update metadata and handles, but cannot trigger another positive payout for that offer. A maker can bid on their own offer; aliased token accounting still has the limitation above.
- **Assurance limits:** Lean proves claims over a model, not correspondence to compiled bytecode. Fork tests exercise real on-chain ACL and executor calls and replay arithmetic for known fixture inputs. They do not exercise off-chain KMS/user decryption or verify cryptographic primitives.

## Responsible disclosure

Use GitHub private vulnerability reporting on `mahofmahof/cloak-vault` if available. If private reporting is unavailable, open an issue asking for a private contact without including details. Include the affected version, chain, expected and observed behavior, and a safe reproduction using local fixtures. Never include passwords, credentials, proof-signing material, or user data. Please coordinate before publishing details.
