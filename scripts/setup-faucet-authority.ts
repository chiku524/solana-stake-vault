/**
 * Creates a dedicated mint-authority keypair for the demo faucet, hands the
 * demo mint's authority over to it, and funds it for transaction fees.
 *
 * The resulting secret key goes into the Vercel env var FAUCET_SECRET_KEY
 * (server-side only) so /api/faucet can mint demo tokens on request.
 *
 * Usage:
 *   ANCHOR_PROVIDER_URL=https://api.devnet.solana.com \
 *   ANCHOR_WALLET=<current mint authority keypair> \
 *   STAKE_MINT=<mint> \
 *   yarn ts-node scripts/setup-faucet-authority.ts
 */
import * as anchor from "@coral-xyz/anchor";
import { AuthorityType, getMint, setAuthority } from "@solana/spl-token";
import {
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import * as fs from "fs";
import * as path from "path";

const FUND_SOL = 0.15;

async function main() {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const payer = (provider.wallet as anchor.Wallet).payer;
  const mint = new PublicKey(requireEnv("STAKE_MINT"));

  const keyPath = path.join(__dirname, "..", "keys", "faucet-authority.json");
  let faucet: Keypair;
  if (fs.existsSync(keyPath)) {
    faucet = Keypair.fromSecretKey(
      Uint8Array.from(JSON.parse(fs.readFileSync(keyPath, "utf8")))
    );
    console.log("Reusing faucet authority:", faucet.publicKey.toBase58());
  } else {
    faucet = Keypair.generate();
    fs.mkdirSync(path.dirname(keyPath), { recursive: true });
    fs.writeFileSync(keyPath, JSON.stringify(Array.from(faucet.secretKey)));
    console.log("Created faucet authority:", faucet.publicKey.toBase58());
  }

  const current = await getMint(provider.connection, mint);
  console.log("Mint authority before:", current.mintAuthority?.toBase58());

  if (!current.mintAuthority?.equals(faucet.publicKey)) {
    await setAuthority(
      provider.connection,
      payer,
      mint,
      payer,
      AuthorityType.MintTokens,
      faucet.publicKey
    );
    console.log("Mint authority transferred.");
  }

  const balance = await provider.connection.getBalance(faucet.publicKey);
  const target = FUND_SOL * LAMPORTS_PER_SOL;
  if (balance < target) {
    const tx = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: payer.publicKey,
        toPubkey: faucet.publicKey,
        lamports: target - balance,
      })
    );
    await sendAndConfirmTransaction(provider.connection, tx, [payer]);
    console.log(`Funded faucet with ${FUND_SOL} SOL for fees.`);
  }

  const after = await getMint(provider.connection, mint);
  console.log("Mint authority after:", after.mintAuthority?.toBase58());
  console.log(
    "\nSet this in Vercel (server-side, NOT NEXT_PUBLIC):\nFAUCET_SECRET_KEY=" +
      JSON.stringify(Array.from(faucet.secretKey))
  );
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
