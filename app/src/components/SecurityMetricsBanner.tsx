const checks = [
  ["branchless_transfer_conservation", "Distinct accounts and no uint64 overflow"],
  ["branchless_transfer_no_underflow", "Insufficient balance selects zero"],
  ["branchless_transfer_self_write", "Counterexample: self-transfer can increase the balance"],
  ["agent_budget_non_exceedance", "Cumulative actual spend within one allocation"],
  ["agent_budget_monotonic", "Remaining allowance cannot increase on payment"],
  ["agent_overbudget_silent_zero", "Over-cap payment selects zero"],
  ["otc_single_settlement_idempotent", "No second payout; bid metadata still changes"],
  ["otc_reserve_price_soundness", "Match predicate, not proof of funding"],
  ["otc_losing_bid_no_state_change", "Balance values unchanged, not handles or metadata"],
];
export function SecurityMetricsBanner() {
  return <section className="card-surface telemetry-panel" aria-labelledby="verification-title">
    <span className="list-label">03 / ASSURANCE</span>
    <h2 id="verification-title">Formal verification &amp; audit scope</h2>
    <p className="telemetry-note">9 Lean 4 model theorems. 27 passing fork tests exercise transfer arithmetic, per-handle ACL, budget accounting, and the OTC match path. Neither is an independent audit or a KMS integration test.</p>
    <details className="assurance-details"><summary>View all 9 kernel-checked properties</summary>
      <ol>{checks.map(([name, scope]) => <li key={name}><code>{name}</code><span>{scope}</span></li>)}</ol>
    </details>
    <nav className="deployment-links" aria-label="Verification resources">
      <a className="proof-pill" href="https://github.com/mahofmahof/cloak-vault/tree/main/lean">Lean model</a>
      <a className="proof-pill" href="https://github.com/mahofmahof/cloak-vault/actions/workflows/ci.yml">Foundry &amp; CI</a>
      <a className="proof-pill" href="https://github.com/mahofmahof/cloak-vault/blob/main/SECURITY.md">Threat model</a>
    </nav>
  </section>;
}
