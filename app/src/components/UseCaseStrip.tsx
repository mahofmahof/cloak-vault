import { ArrowUpRight, Bot, Lock, Scale } from "lucide-react";

export type WorkspaceTab = "vault" | "otc" | "compliance";

const useCases = [
  {
    title: "Private Treasury",
    module: "cUSDT",
    icon: Lock,
    tab: "compliance",
    action: "Explore who can see balances",
    description: <>Balances are encrypted <code>euint64</code> values. Overspending transfers zero instead of reverting, so observers can’t probe the balance through failed transfers.</>,
  },
  {
    title: "Confidential AI Agent Budgets",
    module: "CloakAgentVault",
    icon: Bot,
    tab: "vault",
    action: "Explore agent budgets",
    description: <>Cap autonomous agents on-chain without exposing their remaining budget or payment sizes.</>,
  },
  {
    title: "Sealed-Bid OTC DarkPool",
    module: "SealedOTCDesk",
    icon: Scale,
    tab: "otc",
    action: "Explore sealed bids",
    description: <>Compare bids against an encrypted reserve price without decrypting either. Losing bids and the reserve stay hidden.</>,
  },
] as const;

export function UseCaseStrip({ onNavigate }: { onNavigate: (tab: WorkspaceTab) => void }) {
  return (
    <section className="use-case-strip" aria-labelledby="use-case-title">
      <h2 id="use-case-title">What CloakVault Solves</h2>
      <div className="use-case-grid">
        {useCases.map(({ title, module, icon: Icon, tab, action, description }) => (
          <button type="button" className="use-case-card" key={module} onClick={() => onNavigate(tab)}>
            <span className="use-case-module"><Icon size={15} aria-hidden="true" /> <code>{module}</code></span>
            <strong>{title}</strong>
            <span className="use-case-description">{description}</span>
            <span className="use-case-action">{action} <ArrowUpRight size={14} aria-hidden="true" /></span>
          </button>
        ))}
      </div>
    </section>
  );
}
