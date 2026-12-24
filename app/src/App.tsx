import { useEffect, useRef, useState } from "react";
import { BrowserProvider, Contract, JsonRpcProvider, parseUnits } from "ethers";
import {
  Activity,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  Coins,
  KeyRound,
  Lock,
  Play,
  RotateCcw,
  Scale,
  Shield,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Wallet,
} from "lucide-react";
import {
  BSC_TESTNET_CHAIN_ID,
  BSC_TESTNET_EXPLORER,
  BSC_TESTNET_HEX,
  BSC_TESTNET_RPC,
  DEPLOYED_ADDRESSES,
  DESK_ABI,
  TOKEN_ABI,
  VAULT_ABI,
  ZAMA_BSC_TESTNET,
} from "./lib/contracts";

import { FhePipelineBar } from "./components/FhePipelineBar";
import { CiphertextInspector } from "./components/CiphertextInspector";
import { SecurityMetricsBanner } from "./components/SecurityMetricsBanner";

import { UseCaseStrip, type WorkspaceTab } from "./components/UseCaseStrip";

interface LogEntry {
  id: number;
  time: string;
  tag: "FHE" | "ACL" | "OTC" | "NET";
  title: string;
  detail: string;
  txHash?: string;
}

interface SimState {
  balance: number;
  balanceHandle: string;
  agentCap: number;
  agentSpent: number;
  agentPayments: number;
  agentActive: boolean;
  agentLabel: string;
  agentRemHandle: string;
  agentSpentHandle: string;
  auditors: string[];
  offerSymbol: string;
  offerSize: number;
  offerReserve: number;
  offerSettled: boolean;
  offerBids: number;
  offerSizeHandle: string;
  offerReserveHandle: string;
  offerSettledHandle: string;
}

declare global {
  interface Window {
    ethereum?: {
      on?: (event: string, cb: () => void) => void;
      removeListener?: (event: string, cb: () => void) => void;
      request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
    };
  }
}

const shortAddr = (a: string) => (a && a.length > 10 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a || "—");
const shortHandle = (h: string) =>
  h && h !== "0x0000000000000000000000000000000000000000000000000000000000000000"
    ? `${h.slice(0, 12)}…${h.slice(-8)}`
    : "0x0000…0000 (uninitialized)";

function fakeHandle(seed: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < seed.length; i++) {
    h1 = Math.imul(h1 ^ seed.charCodeAt(i), 0x01000193);
    h2 = Math.imul(h2 ^ (seed.charCodeAt(i) + i), 0x85ebca6b);
  }
  const part = (n: number) => (n >>> 0).toString(16).padStart(8, "0");
  return `0x${part(h1)}${part(h2)}${part(h1 ^ 0x5a3c9f11)}${part(h2 ^ 0x7e21b40d)}00000000000000610500`;
}

// These transitions model the sandbox only; they never make wallet or RPC calls.
function mintSandbox(s: SimState, seed: string): SimState {
  return { ...s, balance: s.balance + 10000, balanceHandle: fakeHandle(`bal-${seed}`) };
}

function paySandbox(s: SimState, amount: number, seed: string) {
  const within = amount <= s.agentCap - s.agentSpent && amount <= s.balance;
  const actual = within ? amount : 0;
  return {
    within,
    next: {
      ...s,
      balance: s.balance - actual,
      balanceHandle: fakeHandle(`bal-${seed}`),
      agentSpent: s.agentSpent + actual,
      agentPayments: s.agentPayments + 1,
      agentRemHandle: fakeHandle(`rem-${seed}`),
      agentSpentHandle: fakeHandle(`spent-${seed}`),
    },
  };
}

function bidSandbox(s: SimState, bid: number, seed: string) {
  const matched = !s.offerSettled && bid >= s.offerReserve;
  return {
    matched,
    next: {
      ...s,
      offerSettled: s.offerSettled || matched,
      offerBids: s.offerBids + 1,
      offerSettledHandle: fakeHandle(`settled-${seed}`),
    },
  };
}

const judgeStages = [
  { step: 1, title: "Mint Encrypted cUSDT", detail: "Minted 10,000 cUSDT. On the public chain, the balance is visible only as an opaque euint64 handle.", tab: "vault", ms: 2500 },
  { step: 2, title: "AI Agent Within-Cap Payment", detail: "The agent pays 400 cUSDT within its 2,500 cUSDT cap. The encrypted FHE.le check returns true.", tab: "vault", ms: 2500 },
  { step: 3, title: "Branchless Over-Budget Defense", detail: "The agent tries 9,999 cUSDT. FHE.select transfers 0 without reverting, so a failed transaction can’t give away the cap.", tab: "vault", ms: 2500 },
  { step: 4, title: "Homomorphic OTC DarkPool", detail: "A sealed 600 bid falls below the encrypted 620 reserve. No price is revealed on-chain, and the offer stays open.", tab: "otc", ms: 1250 },
  { step: 4, title: "Homomorphic OTC DarkPool", detail: "A sealed 635 bid clears the 620 reserve and marks the offer filled in the same operation. Authorized View reveals the final sandbox values.", tab: "otc", ms: 3750 },
] as const;

type JudgeRun = { phase: number; frames: SimState[] };

function createJudgeRun(s: SimState): JudgeRun {
  const seed = `judge-${Date.now()}`;
  const minted = mintSandbox({
    ...s,
    balance: 0,
    agentCap: 2500,
    agentSpent: 0,
    agentPayments: 0,
    agentActive: true,
    agentLabel: "Judge Demo Agent",
    agentRemHandle: fakeHandle(`rem-${seed}`),
    agentSpentHandle: fakeHandle(`spent-${seed}`),
    offerSymbol: "BNB / cUSDT",
    offerSize: 1000,
    offerReserve: 620,
    offerSettled: false,
    offerBids: 0,
    offerSizeHandle: fakeHandle(`otc-size-${seed}`),
    offerReserveHandle: fakeHandle(`otc-res-${seed}`),
    offerSettledHandle: fakeHandle(`otc-open-${seed}`),
  }, seed);
  const paid = paySandbox(minted, 400, `${seed}-paid`).next;
  const blocked = paySandbox(paid, 9999, `${seed}-blocked`).next;
  const losing = bidSandbox(blocked, 600, `${seed}-losing`).next;
  const winning = bidSandbox(losing, 635, `${seed}-winning`).next;
  return { phase: 0, frames: [minted, paid, blocked, losing, winning] };
}

function goToRegion(region: HTMLElement | null) {
  region?.focus({ preventScroll: true });
  region?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "start" });
}

export default function App() {
  const [account, setAccount] = useState<string>("");
  const [chainId, setChainId] = useState<number | null>(null);
  const [privacyLens, setPrivacyLens] = useState<"public" | "owner">("public");
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("vault");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [zamaAlive, setZamaAlive] = useState<boolean | null>(null);

  const [judgeRun, setJudgeRun] = useState<JudgeRun | null>(null);
  const workspaceRef = useRef<HTMLElement>(null);
  const judgeRef = useRef<HTMLElement>(null);

  // Inputs
  const [agentAddr, setAgentAddr] = useState("0x000000000000000000000000000000000000b0b1");
  const [agentLabel, setAgentLabel] = useState("Arbitrage Agent #1");
  const [agentBudget, setAgentBudget] = useState("2500");
  const [paymentTreasury, setPaymentTreasury] = useState("");
  const [payRecipient, setPayRecipient] = useState("0x000000000000000000000000000000000000cafe");
  const [payAmount, setPayAmount] = useState("400");
  const [auditorAddr, setAuditorAddr] = useState("0x000000000000000000000000000000000000ad17");
  const [otcSymbol, setOtcSymbol] = useState("BNB / cUSDT");
  const [otcSize, setOtcSize] = useState("1000");
  const [otcReserve, setOtcReserve] = useState("620");
  const [otcOfferId, setOtcOfferId] = useState("1");
  const [otcBidPrice, setOtcBidPrice] = useState("635");

  // Interactive Sandbox State (also reflects live on-chain handles when wallet + contracts are active)
  const [sandboxSim, setSim] = useState<SimState>({
    balance: 10000,
    balanceHandle: fakeHandle("init-bal-10000"),
    agentCap: 2500,
    agentSpent: 400,
    agentPayments: 1,
    agentActive: true,
    agentLabel: "Arbitrage Agent #1",
    agentRemHandle: fakeHandle("rem-2100"),
    agentSpentHandle: fakeHandle("spent-400"),
    auditors: ["0x000000000000000000000000000000000000ad17"],
    offerSymbol: "BNB / cUSDT",
    offerSize: 1000,
    offerReserve: 620,
    offerSettled: false,
    offerBids: 1,
    offerSizeHandle: fakeHandle("otc-size-1000"),
    offerReserveHandle: fakeHandle("otc-res-620"),
    offerSettledHandle: fakeHandle("otc-settled-false"),
  });

  const [logs, setLogs] = useState<LogEntry[]>(() => {
    const defaults: LogEntry[] = [];
    try {
      const saved = localStorage.getItem("cloakvault_tx_logs_v1");
      if (saved) {
        const parsed = JSON.parse(saved) as LogEntry[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return defaults;
  });

  const addLog = (tag: LogEntry["tag"], title: string, detail: string, txHash?: string) => {
    setLogs((prev) => {
      const next = [
        { id: Date.now() + Math.random(), time: new Date().toLocaleTimeString(), tag, title, detail, txHash },
        ...prev.slice(0, 19),
      ];
      try {
        localStorage.setItem("cloakvault_tx_logs_v1", JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  useEffect(() => {
    const rpc = new JsonRpcProvider(BSC_TESTNET_RPC);
    rpc
      .getCode(ZAMA_BSC_TESTNET.coprocessor)
      .then((code) => setZamaAlive(code.length > 10))
      .catch(() => setZamaAlive(false));
    return () => rpc.destroy();
  }, []);

  const liveMode = Boolean(account && DEPLOYED_ADDRESSES.token && DEPLOYED_ADDRESSES.vault && DEPLOYED_ADDRESSES.desk);

  const judgeStage = judgeRun ? judgeStages[judgeRun.phase] : undefined;
  const judgeRunning = Boolean(judgeStage && !liveMode);
  const sim = judgeRunning && judgeRun ? judgeRun.frames[judgeRun.phase] : sandboxSim;

  useEffect(() => {
    if (liveMode || !judgeStage || !judgeRun) return;
    const timer = window.setTimeout(() => {
      const phase = judgeRun.phase + 1;
      const next = judgeStages[phase];
      if (next && next.tab !== judgeStage.tab) setActiveTab(next.tab);
      if (phase === judgeStages.length - 1) setPrivacyLens("owner");
      if (!next) setSim(judgeRun.frames[judgeRun.phase]);
      setJudgeRun({ ...judgeRun, phase });
    }, judgeStage.ms);
    return () => window.clearTimeout(timer);
  }, [judgeRun, judgeStage, liveMode]);

  const startJudgeDemo = () => {
    if (liveMode || busy || judgeRunning) return;
    setError(null);
    setActiveTab("vault");
    setPrivacyLens("public");
    setJudgeRun(createJudgeRun(sandboxSim));
    goToRegion(judgeRef.current);
  };

  const stopJudgeDemo = () => {
    setJudgeRun(null);
    setPrivacyLens("public");
    judgeRef.current?.focus({ preventScroll: true });
  };

  const navigateWorkspace = (tab: WorkspaceTab) => {
    setActiveTab(tab);
    goToRegion(workspaceRef.current);
  };

  useEffect(() => {
    const wallet = window.ethereum;
    const invalidate = () => {
      setChainId(null);
      setError("Wallet account or network changed. Reconnect before sending another transaction.");
    };
    wallet?.on?.("accountsChanged", invalidate);
    wallet?.on?.("chainChanged", invalidate);
    return () => {
      wallet?.removeListener?.("accountsChanged", invalidate);
      wallet?.removeListener?.("chainChanged", invalidate);
    };
  }, []);

  const connectWallet = async () => {
    setError(null);
    if (!window.ethereum) {
      setError("No browser wallet found. You can still test every FHE flow below in Interactive Sandbox Mode.");
      return;
    }
    try {
      const provider = new BrowserProvider(window.ethereum);
      await provider.send("eth_requestAccounts", []);
      const signer = await provider.getSigner();
      const addr = await signer.getAddress();
      const net = await provider.getNetwork();
      setJudgeRun(null);
      setAccount(addr);
      setAgentAddr((prev) =>
        prev.toLowerCase() === "0x000000000000000000000000000000000000b0b1" ? addr : prev,
      );
      setChainId(Number(net.chainId));
      if (Number(net.chainId) !== BSC_TESTNET_CHAIN_ID) {
        try {
          await window.ethereum.request({
            method: "wallet_switchEthereumChain",
            params: [{ chainId: BSC_TESTNET_HEX }],
          });
          setChainId(BSC_TESTNET_CHAIN_ID);
        } catch {
          await window.ethereum.request({
            method: "wallet_addEthereumChain",
            params: [
              {
                chainId: BSC_TESTNET_HEX,
                chainName: "BNB Smart Chain Testnet",
                nativeCurrency: { name: "tBNB", symbol: "tBNB", decimals: 18 },
                rpcUrls: [BSC_TESTNET_RPC],
                blockExplorerUrls: [BSC_TESTNET_EXPLORER],
              },
            ],
          });
          setChainId(BSC_TESTNET_CHAIN_ID);
        }
      }
      const chain = await window.ethereum.request({ method: "eth_chainId" });
      if (chain !== BSC_TESTNET_HEX) throw new Error("Switch your wallet to BSC Testnet (97).");
      setChainId(BSC_TESTNET_CHAIN_ID);
      setError(null);
      addLog("NET", "Wallet Connected", `${shortAddr(addr)} connected to BNB Testnet (Chain 97)`);
    } catch (e: unknown) {
      setError((e as Error).message || "Wallet connection cancelled");
    }
  };

  const getSigner = async () => {
    const provider = new BrowserProvider(window.ethereum!);
    const signer = await provider.getSigner();
    if ((await provider.getNetwork()).chainId !== 97n || (await signer.getAddress()) !== account) {
      throw new Error("Reconnect the wallet on BSC Testnet (97) before submitting.");
    }
    return signer;
  };

  const handleFaucet = async () => {
    setError(null);
    setBusy("faucet");
    try {
      if (liveMode) {
        const signer = await getSigner();
        const tok = new Contract(DEPLOYED_ADDRESSES.token, TOKEN_ABI, signer);
        const tx = await tok.faucetMint();
        await tx.wait();
        const handle = (await tok.confidentialBalanceOf(account)) as string;
        setSim((s) => ({ ...s, balance: s.balance + 10000, balanceHandle: handle }));
        addLog("FHE", "Minted 10,000 Encrypted cUSDT", `New handle ${shortHandle(handle)}`, tx.hash);
      } else {
        const next = mintSandbox(sim, String(Date.now()));
        setSim(next);
        addLog("FHE", "Minted 10,000 Encrypted cUSDT (Sandbox)", `FHE.add -> euint64 handle ${shortHandle(next.balanceHandle)}`);
      }
    } catch (e: unknown) {
      setError((e as Error).message || "Mint failed");
    } finally {
      setBusy(null);
    }
  };

  const handleSetBudget = async () => {
    const cap = Number(agentBudget);
    if (!Number.isFinite(cap) || cap <= 0) {
      setError("Enter a positive cUSDT budget cap.");
      return;
    }
    setError(null);
    setBusy("budget");
    try {
      if (liveMode) {
        const signer = await getSigner();
        const vlt = new Contract(DEPLOYED_ADDRESSES.vault, VAULT_ABI, signer);
        const tx = await vlt.setAgentBudgetPlain(agentAddr, parseUnits(agentBudget, 6), agentLabel);
        await tx.wait();
        const [rem, spent] = await vlt.getAgentBudgetHandles(account, agentAddr);
        setSim((s) => ({
          ...s,
          agentCap: cap,
          agentSpent: 0,
          agentActive: true,
          agentLabel,
          agentRemHandle: rem,
          agentSpentHandle: spent,
        }));
        addLog("FHE", "Encrypted Agent Budget Set", `${agentLabel} cap sealed on-chain`, tx.hash);
      } else {
        const remH = fakeHandle(`cap-${cap}-${Date.now()}`);
        setSim((s) => ({
          ...s,
          agentCap: cap,
          agentSpent: 0,
          agentActive: true,
          agentLabel,
          agentRemHandle: remH,
          agentSpentHandle: fakeHandle(`spent-0-${Date.now()}`),
        }));
        addLog("FHE", "Allocated Encrypted Agent Cap", `${agentLabel} -> euint64 ${shortHandle(remH)}`);
      }
    } catch (e: unknown) {
      setError((e as Error).message || "Failed to set budget");
    } finally {
      setBusy(null);
    }
  };

  const handleAgentPay = async () => {
    const amt = Number(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError("Enter a positive payment amount.");
      return;
    }
    setError(null);
    setBusy("pay");
    try {
      if (liveMode) {
        const signer = await getSigner();
        const vlt = new Contract(DEPLOYED_ADDRESSES.vault, VAULT_ABI, signer);
        const treasury = paymentTreasury.trim() || account;
        if (treasury.toLowerCase() === payRecipient.trim().toLowerCase()) throw new Error("Choose a recipient other than the treasury. The deployed token is not safe for self-transfers.");
        const tx = await vlt.agentPayPlain(treasury, payRecipient.trim(), parseUnits(payAmount, 6));
        await tx.wait();
        addLog("FHE", "Branchless Agent Payment Confirmed", `Recipient ${shortAddr(payRecipient)}`, tx.hash);
      } else {
        const { within, next } = paySandbox(sim, amt, String(Date.now()));
        setSim(next);
        addLog(
          "FHE",
          within ? "Branchless Agent Payment Settled" : "Over-Cap Attempt Masked (0 Transferred, No Revert)",
          `FHE.select(FHE.le(req, cap), req, 0) -> no balance or cap bound leaked on-chain.`,
        );
      }
    } catch (e: unknown) {
      setError((e as Error).message || "Payment failed");
    } finally {
      setBusy(null);
    }
  };

  const handleCreateOffer = async () => {
    const sz = Number(otcSize);
    const res = Number(otcReserve);
    if (!Number.isFinite(sz) || sz <= 0 || !Number.isFinite(res) || res <= 0) {
      setError("Enter valid positive size and reserve price.");
      return;
    }
    setError(null);
    setBusy("offer");
    try {
      if (liveMode) {
        const signer = await getSigner();
        const dsk = new Contract(DEPLOYED_ADDRESSES.desk, DESK_ABI, signer);
        const tx = await dsk.createOfferPlain(otcSymbol, parseUnits(otcSize, 6), parseUnits(otcReserve, 6));
        const receipt = await tx.wait();
        for (const event of receipt?.logs ?? []) {
          if (event.address.toLowerCase() !== DEPLOYED_ADDRESSES.desk.toLowerCase()) continue;
          const parsed = dsk.interface.parseLog(event);
          if (parsed?.name === "OfferCreated") setOtcOfferId(String(parsed.args[0]));
        }
        addLog("OTC", "Sealed OTC Offer Created", `${otcSymbol} size & reserve encrypted on-chain`, tx.hash);
      } else {
        setSim((s) => ({
          ...s,
          offerSymbol: otcSymbol,
          offerSize: sz,
          offerReserve: res,
          offerSettled: false,
          offerBids: 0,
          offerSizeHandle: fakeHandle(`sz-${sz}-${Date.now()}`),
          offerReserveHandle: fakeHandle(`res-${res}-${Date.now()}`),
          offerSettledHandle: fakeHandle(`set-false-${Date.now()}`),
        }));
        addLog("OTC", "Sealed OTC Offer Posted", `${otcSymbol} encrypted size & reserve handles committed`);
      }
    } catch (e: unknown) {
      setError((e as Error).message || "Create offer failed");
    } finally {
      setBusy(null);
    }
  };

  const handleSealedBid = async () => {
    const bid = Number(otcBidPrice);
    if (!Number.isFinite(bid) || bid <= 0) {
      setError("Enter a valid positive bid price.");
      return;
    }
    setError(null);
    setBusy("bid");
    try {
      if (liveMode) {
        const signer = await getSigner();
        const dsk = new Contract(DEPLOYED_ADDRESSES.desk, DESK_ABI, signer);
        const id = BigInt(otcOfferId);
        const [maker] = await dsk.getOfferMeta(id);
        if (maker.toLowerCase() === account.toLowerCase()) throw new Error("Use a bidder wallet different from the maker.");
        const tx = await dsk.submitSealedBidPlain(id, parseUnits(otcBidPrice, 6));
        await tx.wait();
        addLog("OTC", "Sealed Bid Evaluated Under FHE", `Offer #${otcOfferId} evaluated branchlessly`, tx.hash);
      } else {
        const { matched, next } = bidSandbox(sim, bid, String(Date.now()));
        setSim(next);
        addLog(
          "OTC",
          matched ? "Homomorphic Match Cleared (FHE.ge == true)" : "Sealed Bid Evaluated (No Leakage)",
          "FHE.and(FHE.not(settled), FHE.ge(bid, reserve)) executed without revealing reserve price.",
        );
      }
    } catch (e: unknown) {
      setError((e as Error).message || "Bid failed");
    } finally {
      setBusy(null);
    }
  };

  const handleGrantAuditor = async () => {
    if (!auditorAddr.startsWith("0x") || auditorAddr.length !== 42) {
      setError("Enter a valid 42-character EVM address (0x...).");
      return;
    }
    setError(null);
    setBusy("auditor");
    try {
      if (liveMode) {
        const signer = await getSigner();
        const tok = new Contract(DEPLOYED_ADDRESSES.token, TOKEN_ABI, signer);
        const tx = await tok.grantAuditorView(auditorAddr);
        await tx.wait();
        addLog("ACL", "Selective Disclosure Granted", `FHE.allow(balance, ${shortAddr(auditorAddr)})`, tx.hash);
      } else {
        setSim((s) => ({
          ...s,
          auditors: s.auditors.includes(auditorAddr) ? s.auditors : [auditorAddr, ...s.auditors],
        }));
        addLog("ACL", "Selective Disclosure Granted", `Zama ACL updated for ${shortAddr(auditorAddr)}`);
      }
    } catch (e: unknown) {
      setError((e as Error).message || "ACL update failed");
    } finally {
      setBusy(null);
    }
  };

  const blocked = Boolean(busy || judgeRunning || (liveMode && chainId !== BSC_TESTNET_CHAIN_ID));
  const remainingAgentBudget = Math.max(0, sim.agentCap - sim.agentSpent);

  return (
    <div className="page">
      {/* TOP NAVIGATION */}
      <header className="nav">
        <div className="nav-brand">
          <div className="logo-mark">
            <Shield size={18} strokeWidth={2.2} />
          </div>
          <span className="brand-title">CLOAKVAULT</span>
          <span className="chain-chip">BNB · ZAMA FHE</span>
        </div>

        <div className="nav-right">
          <span className={`status-dot-pill ${zamaAlive ? "live" : "checking"}`}>
            <span className="dot" />
            {zamaAlive === null ? "Checking BSC-97" : zamaAlive ? "BSC-97 Coprocessor detected" : "BSC-97 RPC unavailable"}
          </span>
          <button className="btn btn-gold" onClick={connectWallet}>
            <Wallet size={16} />
            {account ? `${shortAddr(account)} (${chainId ?? "reconnect"})` : "Connect Wallet"}
          </button>
        </div>
      </header>

      {/* EDITORIAL HERO WITH BESPOKE NANO BANANA ARTWORK */}
      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow">
            <Sparkles size={14} /> BNB CHAIN PRIVACY HACKATHON · ZAMA FHE PROTOCOL
          </div>
          <h1>
            Confidential Onchain Finance,
            <span className="gold-text"> Without Blind Trust.</span>
          </h1>
          <p className="lead">
            Keep treasury balances, AI agent budgets, and OTC prices private on BNB Chain.
            Zama FHE lets smart contracts compare and move encrypted amounts without seeing them.
          </p>

          <div className="hero-actions">
            <button className="btn btn-gold" onClick={handleFaucet} disabled={blocked}>
              <Coins size={16} />
              {busy === "faucet" ? "Encrypting..." : "Mint 10,000 Encrypted cUSDT"}
            </button>
            {!liveMode && <button
              className="btn btn-outline btn-judge"
              onClick={startJudgeDemo}
              disabled={judgeRunning || Boolean(busy)}
            >
              <Play size={16} aria-hidden="true" /> Run 15s Judge Demo
            </button>}
          </div>
          {!liveMode && <p className="hero-demo-note">No wallet or gas required.</p>}

          <div className="hero-proof-strip" aria-label="Engineering verification">
            <span><ShieldCheck size={14} /> 9 Lean 4 Kernel Proofs</span>
            <span><CheckCircle2 size={14} /> 27/27 Live BSC-97 Fork Tests</span>
            <span><Lock size={14} /> Branchless <code>FHE.select</code></span>
            <span><code>@cloakvault/sdk</code> · Protocol ID {ZAMA_BSC_TESTNET.protocolId}</span>
          </div>
        </div>

        <div className="hero-visual">
          <img
            src="./cloak-vault-hero.jpg"
            alt="CloakVault cryptographic obsidian and gold FHE vault mechanism"
            className="hero-img"
          />
          {!liveMode && <div className="hero-float-card">
            <div className="float-label">
              {privacyLens === "public" ? (
                <>
                  <Lock size={13} /> SANDBOX HANDLE SIMULATION
                </>
              ) : (
                <>
                  <KeyRound size={13} /> SANDBOX PLAINTEXT PREVIEW
                </>
              )}
            </div>
            <div className="float-value">
              {privacyLens === "public"
                ? shortHandle(sim.balanceHandle)
                : `${sim.balance.toLocaleString()} cUSDT`}
            </div>
            <div className="float-sub">
              {liveMode ? "Live BNB Testnet Contract State" : "Interactive FHE Sandbox · Zero Gas Needed"}
            </div>
          </div>}
        </div>
      </section>

      <UseCaseStrip onNavigate={navigateWorkspace} />

      {error && (
        <div className="alert-error" role="alert">
          <span>{error}</span>
          <button className="btn-dismiss" onClick={() => setError(null)}>
            Dismiss
          </button>
        </div>
      )}

      {!liveMode && <section className="sandbox-overview" ref={judgeRef} tabIndex={-1} aria-label="Sandbox privacy preview">
        <div className="judge-announcement" role="status" aria-atomic="true">
          {judgeRun && <div className="judge-banner">
            <span className="judge-pill">{judgeStage ? `Step ${judgeStage.step}/4` : "4/4 complete"} · Sandbox</span>
            <div className="judge-message">
              <strong>{judgeStage?.title ?? "Judge demo complete"}</strong>
              <p>{judgeStage?.detail ?? "The over-budget attempt moved zero funds, and the sealed OTC offer is filled. Switch views to compare the same state."}</p>
            </div>
            {judgeRunning ? (
              <button type="button" className="btn btn-outline" onClick={stopJudgeDemo}>Stop &amp; Reset</button>
            ) : (
              <button type="button" className="btn btn-outline" onClick={startJudgeDemo} disabled={Boolean(busy)}><RotateCcw size={15} /> Replay demo</button>
            )}
          </div>}
        </div>
        <div className="privacy-heading">
          <h2 id="privacy-lens-title">Privacy Lens</h2>
          <span>Simulated data · same state, two views</span>
        </div>
        <div className="privacy-lens" role="group" aria-labelledby="privacy-lens-title">
          <button type="button" aria-pressed={privacyLens === "public"} aria-controls="sandbox-metrics" onClick={() => setPrivacyLens("public")}>
            <Lock size={17} aria-hidden="true" />
            <span><strong>Public Chain View (Ciphertext)</strong><small>What explorers &amp; MEV bots see on BSC-97</small></span>
          </button>
          <button type="button" aria-pressed={privacyLens === "owner"} aria-controls="sandbox-metrics" onClick={() => setPrivacyLens("owner")}>
            <KeyRound size={17} aria-hidden="true" />
            <span><strong>Authorized View (Decrypted)</strong><small>What the owner / permitted auditor sees</small></span>
          </button>
        </div>

        {/* BENTO METRICS ROW */}
        <section className="bento-row" id="sandbox-metrics" aria-label="Simulated metrics">
          <div className="bento-card">
            <div className="bento-head">
              <span>YOUR cUSDT VAULT</span>
              <Lock size={15} className="ic-gold" />
            </div>
            <div className="bento-num">
              {privacyLens === "public" ? shortHandle(sim.balanceHandle) : `${sim.balance.toLocaleString()} cUSDT`}
            </div>
            <div className="bento-foot">
              {privacyLens === "public" ? "Ciphertext handle (euint64)" : "Simulated plaintext"}
            </div>
          </div>

          <div className="bento-card">
            <div className="bento-head">
              <span>ACTIVE AGENT RUNWAY</span>
              <Bot size={15} className="ic-emerald" />
            </div>
            <div className="bento-num">
              {privacyLens === "public"
                ? shortHandle(sim.agentRemHandle)
                : `${remainingAgentBudget.toLocaleString()} / ${sim.agentCap.toLocaleString()} cUSDT`}
            </div>
            <div className="bento-foot">
              {sim.agentLabel} · {sim.agentPayments} private payment attempt(s)
            </div>
          </div>

          <div className="bento-card">
            <div className="bento-head">
              <span>SEALED OTC RESERVE</span>
              <Scale size={15} className="ic-gold" />
            </div>
            <div className="bento-num">
              {privacyLens === "public"
                ? shortHandle(sim.offerReserveHandle)
                : `$${sim.offerReserve} (${sim.offerSettled ? "FILLED" : "OPEN"})`}
            </div>
            <div className="bento-foot">
              {sim.offerSymbol} · {sim.offerBids} sealed bid(s) evaluated
            </div>
          </div>
        </section>
      </section>}

      <FhePipelineBar />
      <p className="mode-notice" role="status">{liveMode ? "Live wallet demo · Amounts entered below are public transaction calldata. Use the SDK for client-encrypted inputs." : "Interactive sandbox · Simulated balances and handles. The inspector below always reads the live chain."}</p>
      {/* INTERACTIVE WORKSPACE */}
      <section className="workspace" ref={workspaceRef} tabIndex={-1} aria-label="Interactive workspace">
        <div className="workspace-main">
          <div className="tab-bar" role="tablist">
            <button
              role="tab"
              aria-selected={activeTab === "vault"}
              className={`tab-btn ${activeTab === "vault" ? "active" : ""}`}
              onClick={() => setActiveTab("vault")}
            >
              <Bot size={16} /> Agent Budget Vault
            </button>
            <button
              role="tab"
              aria-selected={activeTab === "otc"}
              className={`tab-btn ${activeTab === "otc" ? "active" : ""}`}
              onClick={() => setActiveTab("otc")}
            >
              <Scale size={16} /> Sealed-Bid OTC Desk
            </button>
            <button
              role="tab"
              aria-selected={activeTab === "compliance"}
              className={`tab-btn ${activeTab === "compliance" ? "active" : ""}`}
              onClick={() => setActiveTab("compliance")}
            >
              <UserCheck size={16} /> Auditor Disclosure
            </button>
          </div>

          <div className="card-surface">
            {activeTab === "vault" && (
              <div className="flow-stack">
                <div className="section-title">
                  <h2>Confidential AI Agent Budgets</h2>
                  <p>
                    Assign an encrypted <code>euint64</code> spending cap to an autonomous agent. Payments
                    over the hidden limit transfer <code>0</code> via branchless <code>FHE.select</code> —
                    without reverting on that encrypted check. Invalid inputs and permissions can still revert.
                  </p>
                </div>

                <div className="form-grid">
                  <label className="field">
                    <span>Agent Wallet</span>
                    <input value={agentAddr} onChange={(e) => setAgentAddr(e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Agent Name</span>
                    <input value={agentLabel} onChange={(e) => setAgentLabel(e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Encrypted Cap (cUSDT)</span>
                    <input
                      type="number"
                      min="1"
                      value={agentBudget}
                      onChange={(e) => setAgentBudget(e.target.value)}
                    />
                  </label>
                </div>

                <button className="btn btn-gold" onClick={handleSetBudget} disabled={blocked}>
                  <Lock size={15} /> {busy === "budget" ? "Encrypting Cap..." : "Set Encrypted Agent Cap"}
                </button>

                <div className="divider" />

                <h3>Execute Private Agent Payment</h3>
                <div className="form-grid">
                  {liveMode && <label className="field"><span>Treasury (defaults to connected wallet)</span><input value={paymentTreasury} onChange={e => setPaymentTreasury(e.target.value)} placeholder={account} /></label>}
                  <label className="field">
                    <span>Recipient Address</span>
                    <input value={payRecipient} onChange={(e) => setPayRecipient(e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Payment Amount (cUSDT)</span>
                    <input
                      type="number"
                      min="1"
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                    />
                  </label>
                </div>

                <button className="btn btn-outline" onClick={handleAgentPay} disabled={blocked}>
                  <Activity size={15} /> {busy === "pay" ? "Evaluating FHE.le..." : "Send Branchless Confidential Payment"}
                </button>
              </div>
            )}

            {activeTab === "otc" && (
              <div className="flow-stack">
                <div className="section-title">
                  <h2>Homomorphic Sealed-Bid OTC DarkPool</h2>
                  <p>
                    Post an institutional OTC block with encrypted size and encrypted reserve price. Takers
                    submit sealed bids evaluated via <code>FHE.ge(bidPrice, reservePrice)</code>. This demo does not escrow assets or hide participant metadata.
                  </p>
                </div>

                <div className="form-grid">
                  <label className="field">
                    <span>Market Pair</span>
                    <input value={otcSymbol} onChange={(e) => setOtcSymbol(e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Encrypted Size (cUSDT)</span>
                    <input type="number" value={otcSize} onChange={(e) => setOtcSize(e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Encrypted Reserve ($)</span>
                    <input type="number" value={otcReserve} onChange={(e) => setOtcReserve(e.target.value)} />
                  </label>
                </div>

                <button className="btn btn-gold" onClick={handleCreateOffer} disabled={blocked}>
                  <Lock size={15} /> {busy === "offer" ? "Sealing Offer..." : "Post Encrypted OTC Offer"}
                </button>

                <div className="divider" />

                <h3>Submit Sealed Counterparty Bid</h3>
                <div className="form-grid">
                  <label className="field">
                    <span>Offer ID</span>
                    <input value={otcOfferId} onChange={(e) => setOtcOfferId(e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Your Sealed Bid Price ($)</span>
                    <input type="number" value={otcBidPrice} onChange={(e) => setOtcBidPrice(e.target.value)} />
                  </label>
                </div>

                <button className="btn btn-outline" onClick={handleSealedBid} disabled={blocked}>
                  <Scale size={15} /> {busy === "bid" ? "Matching Under FHE..." : "Evaluate Sealed Bid (FHE.ge)"}
                </button>
              </div>
            )}

            {activeTab === "compliance" && (
              <div className="flow-stack">
                <div className="section-title">
                  <h2>Selective Compliance Disclosure (Zama ACL)</h2>
                  <p>
                    Grant a specific regulator, DAO multisig, or accountant KMS decryption rights to your
                    encrypted <code>euint64</code> balance handle via <code>FHE.allow(balance, auditor)</code> —
                    for the current handle only; future handles require a new grant.
                  </p>
                </div>

                <label className="field">
                  <span>Authorized Auditor Address</span>
                  <input value={auditorAddr} onChange={(e) => setAuditorAddr(e.target.value)} />
                </label>

                <button className="btn btn-gold" onClick={handleGrantAuditor} disabled={blocked}>
                  <UserCheck size={15} /> {busy === "auditor" ? "Updating ACL..." : "Grant Selective KMS View"}
                </button>

                {!liveMode && <div className="auditor-list">
                  <span className="list-label">APPROVED VIEWERS (ACL)</span>
                  {sim.auditors.map((a) => (
                    <div key={a} className="auditor-row">
                      <code>{shortAddr(a)}</code>
                      <span className="pill-tiny">FHE.allow ACTIVE</span>
                    </div>
                  ))}
                </div>}
              </div>
            )}
          </div>
        </div>

        {/* LIVE FHE TELEMETRY SIDEBAR */}
        <aside className="card-surface log-aside">
          <div className="aside-head">
            <h2>FHE Execution Log</h2>
            <span className="muted-sm">BSC Testnet · ID 97</span>
          </div>
          <div className="log-stack">
            {logs.map((l) => (
              <div key={l.id} className="log-card">
                <div className="log-meta">
                  <span className={`tag tag-${l.tag.toLowerCase()}`}>{l.tag}</span>
                  <span className="muted-sm">{l.time}</span>
                </div>
                <div className="log-title">{l.title}</div>
                <div className="log-detail">{l.detail}</div>
                {l.txHash && (
                  <a
                    href={`${BSC_TESTNET_EXPLORER}/tx/${l.txHash}`}
                    target="_blank"
                    rel="noreferrer"
                    className="tx-anchor"
                  >
                    TX <code>{shortAddr(l.txHash)}</code> · BscScan <ArrowUpRight size={13} />
                  </a>
                )}
              </div>
            ))}
          </div>
        </aside>
      </section>

      <CiphertextInspector account={account} agent={agentAddr} offer={otcOfferId} revision={logs[0]?.txHash ?? ""} />
      <SecurityMetricsBanner />

      {/* LIVE BSC TESTNET DEPLOYMENTS FOOTER */}
      <footer className="card-surface contracts-footer">
        <div className="contracts-head">
          <div>
            <span className="list-label">LIVE ON-CHAIN DEPLOYMENTS · BNB SMART CHAIN TESTNET (97)</span>
            <h2>Verified Zama FHE Contracts</h2>
          </div>
          <div className="contracts-proof-links">
            <a
              href={`${BSC_TESTNET_EXPLORER}/tx/0x10c2389f5b23c958a69aa79e7849a94e469b83b1991938a3683b19cf180f8aea`}
              target="_blank"
              rel="noreferrer"
              className="proof-pill"
            >
              Live FHE Mint TX <ArrowUpRight size={13} />
            </a>
            <a
              href={`${BSC_TESTNET_EXPLORER}/tx/0x86003444e59fdfc986a84bd53bd068cd30719fb5f778eeaf5c59b8928902276c`}
              target="_blank"
              rel="noreferrer"
              className="proof-pill"
            >
              Live OTC Offer TX <ArrowUpRight size={13} />
            </a>
          </div>
        </div>
        <div className="contracts-grid">
          {[
            { label: "ConfidentialStablecoin (cUSDT)", addr: DEPLOYED_ADDRESSES.token },
            { label: "CloakAgentVault", addr: DEPLOYED_ADDRESSES.vault },
            { label: "SealedOTCDesk", addr: DEPLOYED_ADDRESSES.desk },
            { label: "Zama BSC-97 Coprocessor", addr: ZAMA_BSC_TESTNET.coprocessor },
          ].map((c) => (
            <a
              key={c.label}
              href={`${BSC_TESTNET_EXPLORER}/address/${c.addr}`}
              target="_blank"
              rel="noreferrer"
              className="contract-tile"
            >
              <span className="contract-name">{c.label}</span>
              <span className="contract-addr">
                <code>{shortAddr(c.addr)}</code>
                <ArrowUpRight size={14} />
              </span>
            </a>
          ))}
        </div>
      </footer>
    </div>
  );
}
