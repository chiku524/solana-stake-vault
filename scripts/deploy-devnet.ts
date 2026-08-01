/**
 * One-shot helper: create a demo mint, initialize the stake pool on devnet,
 * and print env vars for the Next.js app.
 *
 * Usage (after `anchor build && anchor deploy --provider.cluster devnet`):
 *   ANCHOR_PROVIDER_URL=https://api.devnet.solana.com yarn ts-node scripts/deploy-devnet.ts
 */
import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import {
  createAssociatedTokenAccount,
  createMint,
  getAssociatedTokenAddressSync,
  mintTo,
} from "@solana/spl-token";
import { PublicKey } from "@solana/web3.js";
import { StakeVault } from "../target/types/stake_vault";
import * as fs from "fs";
import * as path from "path";

async function main() {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = anchor.workspace.StakeVault as Program<StakeVault>;
  const authority = (provider.wallet as anchor.Wallet).payer;

  console.log("Wallet:", authority.publicKey.toBase58());
  console.log("Program:", program.programId.toBase58());

  const mint = await createMint(
    provider.connection,
    authority,
    authority.publicKey,
    null,
    6
  );
  console.log("Mint:", mint.toBase58());

  const [pool] = PublicKey.findProgramAddressSync(
    [Buffer.from("pool"), mint.toBuffer()],
    program.programId
  );
  const vault = getAssociatedTokenAddressSync(mint, pool, true);

  // ~1 minute on Solana (~400ms/slot) → use 150 slots for demo UX
  const unbondDelaySlots = new anchor.BN(150);

  await program.methods
    .initializePool(unbondDelaySlots)
    .accounts({
      authority: authority.publicKey,
      mint,
    })
    .rpc();

  const ownerToken = await createAssociatedTokenAccount(
    provider.connection,
    authority,
    mint,
    authority.publicKey
  );
  await mintTo(
    provider.connection,
    authority,
    mint,
    ownerToken,
    authority,
    1_000_000_000 // 1000 tokens (6 decimals)
  );

  const env = [
    `NEXT_PUBLIC_SOLANA_NETWORK=devnet`,
    `NEXT_PUBLIC_RPC_URL=https://api.devnet.solana.com`,
    `NEXT_PUBLIC_STAKE_PROGRAM_ID=${program.programId.toBase58()}`,
    `NEXT_PUBLIC_STAKE_MINT=${mint.toBase58()}`,
    `NEXT_PUBLIC_STAKE_POOL=${pool.toBase58()}`,
    `NEXT_PUBLIC_STAKE_VAULT=${vault.toBase58()}`,
  ].join("\n");

  const webEnv = path.join(__dirname, "..", "web", ".env.local");
  fs.mkdirSync(path.dirname(webEnv), { recursive: true });
  fs.writeFileSync(webEnv, env + "\n");

  console.log("\nPool initialized.");
  console.log("Wrote", webEnv);
  console.log("\n" + env);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
