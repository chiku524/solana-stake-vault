import { PublicKey, clusterApiUrl } from "@solana/web3.js";

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing env var ${name}`);
  }
  return value;
}

export const NETWORK =
  (process.env.NEXT_PUBLIC_SOLANA_NETWORK as "devnet" | "mainnet-beta" | "localnet") ||
  "devnet";

export const RPC_URL =
  process.env.NEXT_PUBLIC_RPC_URL ||
  (NETWORK === "localnet" ? "http://127.0.0.1:8899" : clusterApiUrl(NETWORK));

export function getProgramId(): PublicKey {
  return new PublicKey(
    process.env.NEXT_PUBLIC_STAKE_PROGRAM_ID ||
      "Zmh8GPDQi7Vh9xtQqfGtMXtr3oCbk41iKFoMeP7CxN2"
  );
}

export function getMint(): PublicKey | null {
  const raw = process.env.NEXT_PUBLIC_STAKE_MINT;
  return raw ? new PublicKey(raw) : null;
}

export function getPool(): PublicKey | null {
  const raw = process.env.NEXT_PUBLIC_STAKE_POOL;
  return raw ? new PublicKey(raw) : null;
}

export function getVault(): PublicKey | null {
  const raw = process.env.NEXT_PUBLIC_STAKE_VAULT;
  return raw ? new PublicKey(raw) : null;
}

export const DECIMALS = 6;

export function isConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_STAKE_MINT &&
      process.env.NEXT_PUBLIC_STAKE_POOL &&
      process.env.NEXT_PUBLIC_STAKE_VAULT
  );
}

/** For server/build checks that need strict config. */
export function assertConfigured() {
  required("NEXT_PUBLIC_STAKE_MINT");
  required("NEXT_PUBLIC_STAKE_POOL");
  required("NEXT_PUBLIC_STAKE_VAULT");
}
