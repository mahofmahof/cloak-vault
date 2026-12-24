import { useEffect, useState } from "react";
import { Contract, isAddress, isHexString, JsonRpcProvider, ZeroHash } from "ethers";
import { ArrowUpRight } from "lucide-react";
import { BSC_TESTNET_EXPLORER, BSC_TESTNET_RPC, DEPLOYED_ADDRESSES, ZAMA_BSC_TESTNET, TOKEN_ABI, VAULT_ABI, DESK_ABI } from "../lib/contracts";

const contracts = [
  ["cUSDT", DEPLOYED_ADDRESSES.token], ["Agent Vault", DEPLOYED_ADDRESSES.vault],
  ["OTC Desk", DEPLOYED_ADDRESSES.desk], ["Zama ACL", ZAMA_BSC_TESTNET.acl],
  ["Coprocessor", ZAMA_BSC_TESTNET.coprocessor], ["KMSVerifier", ZAMA_BSC_TESTNET.kmsVerifier],
];
interface Props { account: string; agent: string; offer: string; revision: string }
interface Row { label: string; handle: string }
interface Snapshot { key: string; block: number; rows: Row[]; issues: string[] }

export function CiphertextInspector({ account, agent, offer, revision }: Props) {
  const [inspectionAccount, setInspectionAccount] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const owner = inspectionAccount || account;
  const key = JSON.stringify([owner, agent, offer, revision, refresh]);

  useEffect(() => {
    let cancelled = false;
    const rpc = new JsonRpcProvider(BSC_TESTNET_RPC);
    const read = async () => {
      const network = await rpc.getNetwork();
      if (network.chainId !== 97n) throw new Error("Unexpected network");
      const block = await rpc.getBlockNumber();
      const token = new Contract(DEPLOYED_ADDRESSES.token, TOKEN_ABI, rpc);
      const vault = new Contract(DEPLOYED_ADDRESSES.vault, VAULT_ABI, rpc);
      const desk = new Contract(DEPLOYED_ADDRESSES.desk, DESK_ABI, rpc);
      const overrides = { blockTag: block };
      const tasks: { name: string; read: Promise<Row[]> }[] = [];
      const issues: string[] = [];
      if (isAddress(owner)) {
        tasks.push({ name: "cUSDT", read: token.confidentialBalanceOf(owner, overrides).then((handle: string) => [{ label: "cUSDT balance", handle }]) });
        if (isAddress(agent)) tasks.push({ name: "Agent Vault", read: vault.getAgentBudgetHandles(owner, agent, overrides).then(([remaining, spent]: string[]) => [
          { label: "Remaining budget", handle: remaining }, { label: "Lifetime spend", handle: spent },
        ]) });
        else issues.push("Enter a valid Agent Wallet in the vault form to inspect a policy.");
      } else issues.push("Enter an account address or connect a wallet to read balance and budget handles.");
      if (/^[0-9]{1,78}$/.test(offer) && BigInt(offer) > 0n && BigInt(offer) < 1n << 256n) {
        tasks.push({ name: "OTC Desk", read: desk.getOfferHandles(BigInt(offer), overrides).then(([size, reserve, settled]: string[]) => [
          { label: "OTC size", handle: size }, { label: "OTC reserve", handle: reserve }, { label: "OTC settled", handle: settled },
        ]) });
      } else issues.push("Enter a positive uint256 Offer ID in the OTC form.");
      const results = await Promise.allSettled(tasks.map(task => task.read));
      if (cancelled) return;
      const rows = results.flatMap((result, index) => {
        if (result.status === "fulfilled" && result.value.every(row => isHexString(row.handle, 32))) return result.value;
        issues.push(`${tasks[index].name} read failed; retry or open BscScan.`);
        return [];
      });
      setSnapshot({ key, block, rows, issues });
    };
    void read().catch(() => {
      if (!cancelled) setSnapshot({ key, block: 0, rows: [], issues: ["Chain 97 RPC unavailable. Retry the read or use BscScan."] });
    });
    return () => { cancelled = true; rpc.destroy(); };
  }, [owner, agent, offer, key]);

  const fresh = snapshot?.key === key ? snapshot : undefined;
  return <section className="card-surface telemetry-panel" aria-labelledby="inspector-title">
    <span className="list-label">02 / ON-CHAIN TELEMETRY</span>
    <h2 id="inspector-title">Ciphertext handle inspector</h2>
    <p className="telemetry-note">Live <code>bytes32</code> references from chain 97. Select the agent and offer in the transaction forms.</p>
    <div className="inspector-controls">
      <label className="field"><span>Account / treasury address</span><input placeholder={account || "0x… (optional for OTC reads)"} value={inspectionAccount} onChange={event => setInspectionAccount(event.target.value.trim())} /></label>
      <button className="btn btn-outline" type="button" onClick={() => setRefresh(value => value + 1)}>Refresh</button>
    </div>
    <div aria-live="polite" className="telemetry-note">
      {!fresh ? "Reading chain 97…" : <>{fresh.block > 0 && <div>Snapshot at block <a href={`${BSC_TESTNET_EXPLORER}/block/${fresh.block}`} target="_blank" rel="noreferrer">{fresh.block.toLocaleString()}</a></div>}{fresh.issues.map(issue => <div key={issue}>{issue}</div>)}</>}
    </div>
    <dl className="handle-list">{fresh?.rows.map(({ label, handle }) => <div key={label}><dt>{label}{handle === ZeroHash ? " · uninitialized" : ""}</dt><dd><code>{handle}</code></dd></div>)}</dl>
    <nav className="deployment-links" aria-label="BscScan contract links">
      {contracts.map(([label, address]) => <a className="proof-pill" key={label} href={`${BSC_TESTNET_EXPLORER}/address/${address}`} target="_blank" rel="noreferrer">{label}<ArrowUpRight size={13} /></a>)}
    </nav>
  </section>;
}
