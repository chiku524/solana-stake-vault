"use client";

import { useCallback, useEffect, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { WalletReadyState, type WalletName } from "@solana/wallet-adapter-base";

export function ConnectWallet() {
  const {
    wallets,
    wallet,
    select,
    connect,
    connected,
    connecting,
    disconnect,
    publicKey,
  } = useWallet();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<WalletName | null>(null);
  const [copied, setCopied] = useState(false);

  const installed = wallets.filter(
    (w) => w.readyState === WalletReadyState.Installed
  );
  const available = installed.length > 0 ? installed : wallets;

  useEffect(() => {
    if (!pending || !wallet || connected || connecting) return;
    if (wallet.adapter.name !== pending) return;
    connect()
      .catch(() => undefined)
      .finally(() => setPending(null));
  }, [pending, wallet, connected, connecting, connect]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const choose = useCallback(
    (name: WalletName) => {
      setPending(name);
      select(name);
      setOpen(false);
    },
    [select]
  );

  const copyAddress = useCallback(async () => {
    if (!publicKey) return;
    await navigator.clipboard.writeText(publicKey.toBase58());
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }, [publicKey]);

  if (connected && publicKey) {
    const address = publicKey.toBase58();
    return (
      <div className="wallet-chip">
        <button onClick={copyAddress} title="Copy address">
          {copied ? "Copied" : `${address.slice(0, 4)}…${address.slice(-4)}`}
        </button>
        <button className="chip-ghost" onClick={() => disconnect()}>
          Disconnect
        </button>
      </div>
    );
  }

  return (
    <>
      <button
        className="connect-button"
        onClick={() => setOpen(true)}
        disabled={connecting}
      >
        {connecting ? "Connecting…" : "Connect wallet"}
      </button>

      {open && (
        <div
          className="wallet-modal-backdrop"
          role="presentation"
          onClick={() => setOpen(false)}
        >
          <div
            className="wallet-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="wallet-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="wallet-modal-close"
              onClick={() => setOpen(false)}
              aria-label="Close"
            >
              ×
            </button>

            <h3 id="wallet-modal-title">Choose a wallet</h3>
            <p className="wallet-modal-sub">
              Connect on Solana devnet to bond, unbond, and claim.
            </p>

            <ul className="wallet-options">
              {available.map((w) => (
                <li key={w.adapter.name}>
                  <button onClick={() => choose(w.adapter.name)}>
                    {w.adapter.icon && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={w.adapter.icon} alt="" width={24} height={24} />
                    )}
                    <span className="wallet-name">{w.adapter.name}</span>
                    <span className="wallet-state">
                      {w.readyState === WalletReadyState.Installed
                        ? "Detected"
                        : "Install"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>

            {installed.length === 0 && (
              <p className="wallet-modal-hint">
                No wallet detected. Install{" "}
                <a
                  href="https://phantom.app/download"
                  target="_blank"
                  rel="noreferrer"
                >
                  Phantom
                </a>{" "}
                or{" "}
                <a
                  href="https://solflare.com/download"
                  target="_blank"
                  rel="noreferrer"
                >
                  Solflare
                </a>
                , then switch it to devnet.
              </p>
            )}
          </div>
        </div>
      )}
    </>
  );
}
