/**
 * Hands the demo mint's authority to the pool PDA so the on-chain `faucet`
 * instruction can mint demo tokens to any connected wallet.
 *
 * Usage:
 *   ANCHOR_PROVIDER_URL=https://api.devnet.solana.com \
 *   ANCHOR_WALLET=<mint authority keypair> \
 *   yarn ts-node scripts/enable-faucet.ts
 */
import * as anchor from "@coral-xyz/anchor";
import { AuthorityType, getMint, setAuthority } from "@solana/spl-token";
import { PublicKey } from "@solana/web3.js";

async function main() {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const authority = (provider.wallet as anchor.Wallet).payer;

  const mint = new PublicKey(requireEnv("STAKE_MINT"));
  const programId = new PublicKey(requireEnv("STAKE_PROGRAM_ID"));

  const [pool] = PublicKey.findProgramAddressSync(
    [Buffer.from("pool"), mint.toBuffer()],
    programId
  );

  const before = await getMint(provider.connection, mint);
  console.log("Mint:", mint.toBase58());
  console.log("Current mint authority:", before.mintAuthority?.toBase58());
  console.log("Pool PDA:", pool.toBase58());

  if (before.mintAuthority?.equals(pool)) {
    console.log("Already delegated to the pool PDA — nothing to do.");
    return;
  }

  await setAuthority(
    provider.connection,
    authority,
    mint,
    authority,
    AuthorityType.MintTokens,
    pool
  );

  const after = await getMint(provider.connection, mint);
  console.log("New mint authority:", after.mintAuthority?.toBase58());
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing env var ${name}`);
  return value;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
