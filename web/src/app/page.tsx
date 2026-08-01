import { StakePanel } from "@/components/StakePanel";

export default function HomePage() {
  return (
    <main className="shell">
      <div className="backdrop" aria-hidden />
      <div className="content">
        <p className="brand">Stake Vault</p>
        <h1>Bond. Wait. Claim.</h1>
        <p className="subtitle">
          A small Anchor program on Solana with the staking lifecycle that
          matters — SPL custody, PDA vault authority, and a slot-based unbond
          delay.
        </p>
        <StakePanel />
        <section className="docs">
          <h3>Instructions</h3>
          <ol>
            <li>
              <code>initialize_pool</code> — create the pool PDA + vault ATA
            </li>
            <li>
              <code>bond</code> — transfer SPL tokens into the vault
            </li>
            <li>
              <code>unbond</code> — start the unlock timer (one pending unbond)
            </li>
            <li>
              <code>claim_unbond</code> — withdraw after the delay elapses
            </li>
          </ol>
          <p>
            Repo: <code>solana-stake-vault</code> · public demos target Solana
            devnet after <code>scripts/deploy-devnet.ts</code>.
          </p>
        </section>
      </div>
    </main>
  );
}
