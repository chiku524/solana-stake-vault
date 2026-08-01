"use client";

import { useMemo, ReactNode } from "react";
import {
  ConnectionProvider,
  WalletProvider as SolanaWalletProvider,
} from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { PhantomWalletAdapter } from "@solana/wallet-adapter-phantom";
import { SolflareWalletAdapter } from "@solana/wallet-adapter-solflare";
import { RPC_URL } from "@/lib/config";

import "@solana/wallet-adapter-react-ui/styles.css";

export function WalletProvider({ children }: { children: ReactNode }) {
  const wallets = useMemo(
    () => [new PhantomWalletAdapter(), new SolflareWalletAdapter()],
    []
  );

  // Cast around @types/react mismatch between wallet-adapter and Next 14.
  const Conn = ConnectionProvider as unknown as (props: {
    endpoint: string;
    children?: ReactNode;
  }) => JSX.Element;
  const Modal = WalletModalProvider as unknown as (props: {
    children?: ReactNode;
  }) => JSX.Element;

  return (
    <Conn endpoint={RPC_URL}>
      <SolanaWalletProvider wallets={wallets} autoConnect>
        <Modal>{children}</Modal>
      </SolanaWalletProvider>
    </Conn>
  );
}
