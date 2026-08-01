"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AnchorProvider, BN } from "@coral-xyz/anchor";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { ConnectWallet } from "./ConnectWallet";
import {
  createAssociatedTokenAccountInstruction,
  getAccount,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { LAMPORTS_PER_SOL, PublicKey, Transaction } from "@solana/web3.js";
import {
  DECIMALS,
  getMint,
  getPool,
  isConfigured,
  NETWORK,
} from "@/lib/config";
import {
  bondAccounts,
  claimAccounts,
  fetchPool,
  fetchStake,
  getProgram,
  StakeAccountData,
  StakePoolAccount,
  unbondAccounts,
} from "@/lib/program";

function uiAmount(raw: BN | number | bigint, decimals = DECIMALS): string {
  const n = typeof raw === "number" ? raw : Number(raw.toString());
  return (n / 10 ** decimals).toLocaleString(undefined, {
    maximumFractionDigits: decimals,
  });
}

const readOnlyWallet = {
  publicKey: PublicKey.default,
  signTransaction: async () => {
    throw new Error("Read-only");
  },
  signAllTransactions: async () => {
    throw new Error("Read-only");
  },
} as never;

function toRaw(amount: string): BN {
  const cleaned = amount.trim();
  if (!cleaned || Number.isNaN(Number(cleaned))) {
    throw new Error("Enter a valid amount");
  }
  const [whole, frac = ""] = cleaned.split(".");
  const padded = (frac + "0".repeat(DECIMALS)).slice(0, DECIMALS);
  return new BN(whole + padded);
}

export function StakePanel() {
  const { connection } = useConnection();
  const wallet = useWallet();
  const [amount, setAmount] = useState("10");
  const [pool, setPool] = useState<StakePoolAccount | null>(null);
  const [stake, setStake] = useState<StakeAccountData | null>(null);
  const [tokenBalance, setTokenBalance] = useState<bigint>(0n);
  const [solBalance, setSolBalance] = useState<number | null>(null);
  const [slot, setSlot] = useState<number>(0);
  const [status, setStatus] = useState<string>("");
  const [busy, setBusy] = useState(false);

  const configured = isConfigured();
  const mint = useMemo(() => getMint(), []);
  const poolKey = useMemo(() => getPool(), []);

  const provider = useMemo(() => {
    if (!wallet.publicKey || !wallet.signTransaction) return null;
    return new AnchorProvider(connection, wallet as never, {
      commitment: "confirmed",
    });
  }, [connection, wallet]);

  // Read-only provider so pool stats render before a wallet connects.
  const readProvider = useMemo(
    () =>
      new AnchorProvider(connection, readOnlyWallet, {
        commitment: "confirmed",
      }),
    [connection]
  );

  const refresh = useCallback(async () => {
    if (!configured || !mint) return;
    const program = getProgram(provider ?? readProvider);

    const [poolAcc, currentSlot] = await Promise.all([
      fetchPool(connection, program),
      connection.getSlot("confirmed"),
    ]);
    setPool(poolAcc);
    setSlot(currentSlot);

    if (!wallet.publicKey) {
      setStake(null);
      setSolBalance(null);
      setTokenBalance(0n);
      return;
    }

    const [stakeAcc, lamports] = await Promise.all([
      fetchStake(connection, program, wallet.publicKey),
      connection.getBalance(wallet.publicKey),
    ]);
    setStake(stakeAcc);
    setSolBalance(lamports / LAMPORTS_PER_SOL);

    try {
      const ata = getAssociatedTokenAddressSync(mint, wallet.publicKey);
      const acc = await getAccount(connection, ata);
      setTokenBalance(acc.amount);
    } catch {
      setTokenBalance(0n);
    }
  }, [configured, connection, mint, provider, readProvider, wallet.publicKey]);

  useEffect(() => {
    refresh().catch(console.error);
    const id = setInterval(() => refresh().catch(console.error), 8_000);
    return () => clearInterval(id);
  }, [refresh]);

  async function ensureAta(owner: PublicKey) {
    if (!mint || !wallet.publicKey || !wallet.sendTransaction) return;
    const ata = getAssociatedTokenAddressSync(mint, owner);
    const info = await connection.getAccountInfo(ata);
    if (info) return ata;
    const tx = new Transaction().add(
      createAssociatedTokenAccountInstruction(wallet.publicKey, ata, owner, mint)
    );
    const sig = await wallet.sendTransaction(tx, connection);
    await connection.confirmTransaction(sig, "confirmed");
    return ata;
  }

  async function run(action: () => Promise<string>, label: string) {
    setBusy(true);
    setStatus(`${label}…`);
    try {
      const sig = await action();
      setStatus(`${label} confirmed: ${sig.slice(0, 8)}…`);
      await refresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setStatus(message);
      console.error(err);
    } finally {
      setBusy(false);
    }
  }

  const canClaim =
    !!stake &&
    stake.unbondingAmount.gt(new BN(0)) &&
    slot >= stake.unbondCompleteSlot.toNumber();

  const slotsRemaining =
    stake && stake.unbondingAmount.gt(new BN(0))
      ? Math.max(0, stake.unbondCompleteSlot.toNumber() - slot)
      : 0;

  if (!configured) {
    return (
      <section className="panel">
        <h2>Deploy first</h2>
        <p>
          The program ID is wired, but this site still needs a live pool on{" "}
          <strong>{NETWORK}</strong>. After deploying the Anchor program, run:
        </p>
        <pre>{`solana airdrop 2
anchor build && anchor deploy --provider.cluster devnet
yarn ts-node scripts/deploy-devnet.ts`}</pre>
        <p>
          That writes <code>web/.env.local</code>. On Vercel, add the same{" "}
          <code>NEXT_PUBLIC_*</code> variables from that file.
        </p>
      </section>
    );
  }

  return (
    <section className="panel">
      <header className="panel-head">
        <div>
          <p className="eyebrow">Solana · {NETWORK}</p>
          <h2>Stake Vault</h2>
          <p className="lede">
            Bond SPL tokens, start a time-locked unbond, then claim — the same
            bond / unbond / claim lifecycle as production staking designs, in
            Anchor.
          </p>
        </div>
        <ConnectWallet />
      </header>

      <dl className="stats">
        <div>
          <dt>Pool total staked</dt>
          <dd>{pool ? uiAmount(pool.totalStaked) : "—"}</dd>
        </div>
        <div>
          <dt>Your stake</dt>
          <dd>{stake ? uiAmount(stake.amount) : "0"}</dd>
        </div>
        <div>
          <dt>Unbonding</dt>
          <dd>{stake ? uiAmount(stake.unbondingAmount) : "0"}</dd>
        </div>
        <div>
          <dt>Your demo tokens</dt>
          <dd>{uiAmount(tokenBalance)}</dd>
        </div>
      </dl>

      {wallet.publicKey && (
        <p className="wallet-line">
          <span>
            {wallet.publicKey.toBase58().slice(0, 4)}…
            {wallet.publicKey.toBase58().slice(-4)}
          </span>
          <span>
            {solBalance === null
              ? "· loading SOL"
              : `· ${solBalance.toFixed(3)} SOL`}
          </span>
        </p>
      )}

      {stake && stake.unbondingAmount.gt(new BN(0)) && (
        <p className="notice">
          {canClaim
            ? "Unbond delay elapsed — you can claim."
            : `Unbond unlocks in ~${slotsRemaining} slots.`}
        </p>
      )}

      {wallet.publicKey && tokenBalance === 0n && (
        <p className="notice">
          Staking uses a demo SPL token (not SOL). Grab some free tokens below to
          try bonding.
        </p>
      )}

      <div className="controls">
        <label>
          Amount
          <input
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            inputMode="decimal"
            disabled={busy || !wallet.publicKey}
          />
        </label>
        <div className="actions">
          <button
            disabled={busy || !wallet.publicKey}
            onClick={() =>
              run(async () => {
                if (!provider || !wallet.publicKey) throw new Error("Connect wallet");
                await ensureAta(wallet.publicKey);
                const program = getProgram(provider);
                const raw = toRaw(amount);
                const sig = await program.methods
                  .bond(raw)
                  .accounts(bondAccounts(wallet.publicKey))
                  .rpc();
                return sig;
              }, "Bond")
            }
          >
            Bond
          </button>
          <button
            disabled={busy || !wallet.publicKey}
            onClick={() =>
              run(async () => {
                if (!provider || !wallet.publicKey) throw new Error("Connect wallet");
                const program = getProgram(provider);
                const raw = toRaw(amount);
                return program.methods
                  .unbond(raw)
                  .accounts(unbondAccounts(wallet.publicKey))
                  .rpc();
              }, "Unbond")
            }
          >
            Unbond
          </button>
          <button
            disabled={busy || !wallet.publicKey || !canClaim}
            onClick={() =>
              run(async () => {
                if (!provider || !wallet.publicKey) throw new Error("Connect wallet");
                await ensureAta(wallet.publicKey);
                const program = getProgram(provider);
                return program.methods
                  .claimUnbond()
                  .accounts(claimAccounts(wallet.publicKey))
                  .rpc();
              }, "Claim")
            }
          >
            Claim
          </button>
          <button
            className="ghost"
            disabled={busy || !wallet.publicKey}
            onClick={() =>
              run(async () => {
                if (!wallet.publicKey) throw new Error("Connect wallet");
                const res = await fetch("/api/faucet", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    recipient: wallet.publicKey.toBase58(),
                  }),
                });
                const data = (await res.json()) as {
                  signature?: string;
                  error?: string;
                };
                if (!res.ok || !data.signature) {
                  throw new Error(data.error || "Faucet request failed");
                }
                return data.signature;
              }, "Requesting demo tokens")
            }
          >
            Get demo tokens
          </button>
        </div>
      </div>

      {status && <p className="status">{status}</p>}

      <footer className="meta">
        <span>Pool {poolKey?.toBase58().slice(0, 8)}…</span>
        <span>Mint {mint?.toBase58().slice(0, 8)}…</span>
        <a
          href={`https://explorer.solana.com/address/${poolKey?.toBase58()}?cluster=${NETWORK}`}
          target="_blank"
          rel="noreferrer"
        >
          Explorer
        </a>
      </footer>
    </section>
  );
}
