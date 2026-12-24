import { useState } from "react";

const phases = [
  ["Client Encrypt", "Use the SDK with a Zama encryptor to bind a ciphertext and input proof to the signer and target contract. The wallet demo forms below use plaintext helpers instead."],
  ["BSC Testnet TX", "Send the proof and input handle to chain 97. The sender, destination, transaction timing, and public metadata remain visible."],
  ["Zama Coprocessor", "Encrypted comparisons feed FHE.select to choose between a value and zero without branching on the plaintext comparison result."],
  ["ACL Permission", "Persistent permission is scoped to a handle. The vault and desk use transient grants for their call into the token."],
  ["User / Auditor Decrypt", "Eligible users can request decryption through compatible Zama infrastructure. The inspector only reads handles; it does not decrypt them."],
] as const;

export function FhePipelineBar() {
  const [active, setActive] = useState(0);
  return <section className="card-surface telemetry-panel" aria-labelledby="pipeline-title">
    <span className="list-label">01 / EXECUTION MODEL</span>
    <h2 id="pipeline-title">FHE lifecycle</h2>
    <div className="pipeline" role="group" aria-label="Lifecycle stages">
      {phases.map(([title], index) => <button key={title} type="button" className="stage" aria-pressed={active === index} onClick={() => setActive(index)}>
        <span>{String(index + 1).padStart(2, "0")}</span>{title}
      </button>)}
    </div>
    <p className="telemetry-note" aria-live="polite">{phases[active][1]}</p>
    <details className="assurance-details">
      <summary>View contract call boundaries</summary>
      <p className="telemetry-note">The vault and OTC desk call the cUSDT operator hook with a transient grant. The token then checks the source balance independently and grants the parties access to their resulting handles. Matching an OTC reserve does not imply the maker could fund the payout.</p>
    </details>
  </section>;
}
