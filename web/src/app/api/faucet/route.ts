import { NextResponse } from "next/server";
import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import {
  createAssociatedTokenAccountInstruction,
  createMintToInstruction,
  getAccount,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";

const FAUCET_AMOUNT = 100_000_000; // 100 tokens at 6 decimals
const MAX_BALANCE = 1_000_000_000; // stop topping up past 1000 tokens

export const dynamic = "force-dynamic";

function loadFaucetKeypair(): Keypair {
  const raw = process.env.FAUCET_SECRET_KEY;
  if (!raw) throw new Error("Faucet is not configured");
  const parsed = JSON.parse(raw) as number[];
  return Keypair.fromSecretKey(Uint8Array.from(parsed));
}

export async function POST(request: Request) {
  try {
    const { recipient } = (await request.json()) as { recipient?: string };
    if (!recipient) {
      return NextResponse.json({ error: "Missing recipient" }, { status: 400 });
    }

    const owner = new PublicKey(recipient);
    const mint = new PublicKey(process.env.NEXT_PUBLIC_STAKE_MINT!);
    const rpc =
      process.env.NEXT_PUBLIC_RPC_URL || "https://api.devnet.solana.com";

    const connection = new Connection(rpc, "confirmed");
    const faucet = loadFaucetKeypair();
    const ata = getAssociatedTokenAddressSync(mint, owner);

    const tx = new Transaction();

    let existingBalance = 0n;
    try {
      const account = await getAccount(connection, ata);
      existingBalance = account.amount;
    } catch {
      tx.add(
        createAssociatedTokenAccountInstruction(
          faucet.publicKey,
          ata,
          owner,
          mint
        )
      );
    }

    if (existingBalance >= BigInt(MAX_BALANCE)) {
      return NextResponse.json(
        { error: "You already hold plenty of demo tokens" },
        { status: 429 }
      );
    }

    tx.add(
      createMintToInstruction(mint, ata, faucet.publicKey, FAUCET_AMOUNT)
    );

    const signature = await sendAndConfirmTransaction(connection, tx, [faucet], {
      commitment: "confirmed",
    });

    return NextResponse.json({ signature, amount: FAUCET_AMOUNT });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
