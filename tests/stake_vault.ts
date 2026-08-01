import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import {
  createMint,
  createAssociatedTokenAccount,
  mintTo,
  getAccount,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { Keypair, PublicKey } from "@solana/web3.js";
import { expect } from "chai";
import { StakeVault } from "../target/types/stake_vault";

describe("stake_vault", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = anchor.workspace.StakeVault as Program<StakeVault>;
  const authority = (provider.wallet as anchor.Wallet).payer;

  let mint: PublicKey;
  let pool: PublicKey;
  let vault: PublicKey;
  let ownerToken: PublicKey;

  const unbondDelaySlots = new anchor.BN(2);
  const bondAmount = new anchor.BN(1_000_000);

  before(async () => {
    mint = await createMint(
      provider.connection,
      authority,
      authority.publicKey,
      null,
      6
    );

    [pool] = PublicKey.findProgramAddressSync(
      [Buffer.from("pool"), mint.toBuffer()],
      program.programId
    );

    vault = getAssociatedTokenAddressSync(mint, pool, true);
    ownerToken = await createAssociatedTokenAccount(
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
      10_000_000
    );
  });

  it("initializes the stake pool", async () => {
    await program.methods
      .initializePool(unbondDelaySlots)
      .accounts({
        authority: authority.publicKey,
        mint,
      })
      .rpc();

    const poolAccount = await program.account.stakePool.fetch(pool);
    expect(poolAccount.mint.toBase58()).to.equal(mint.toBase58());
    expect(poolAccount.totalStaked.toNumber()).to.equal(0);
    expect(poolAccount.unbondDelaySlots.toNumber()).to.equal(2);
  });

  it("bonds tokens into the vault", async () => {
    await program.methods
      .bond(bondAmount)
      .accounts({
        owner: authority.publicKey,
        pool,
        mint,
        ownerToken,
      })
      .rpc();

    const [stakeAccount] = PublicKey.findProgramAddressSync(
      [Buffer.from("stake"), pool.toBuffer(), authority.publicKey.toBuffer()],
      program.programId
    );

    const stake = await program.account.stakeAccount.fetch(stakeAccount);
    const poolAccount = await program.account.stakePool.fetch(pool);
    const vaultAccount = await getAccount(provider.connection, vault);

    expect(stake.amount.toNumber()).to.equal(bondAmount.toNumber());
    expect(poolAccount.totalStaked.toNumber()).to.equal(bondAmount.toNumber());
    expect(Number(vaultAccount.amount)).to.equal(bondAmount.toNumber());
  });

  it("starts an unbond", async () => {
    await program.methods
      .unbond(bondAmount)
      .accounts({
        owner: authority.publicKey,
        pool,
      })
      .rpc();

    const [stakeAccount] = PublicKey.findProgramAddressSync(
      [Buffer.from("stake"), pool.toBuffer(), authority.publicKey.toBuffer()],
      program.programId
    );

    const stake = await program.account.stakeAccount.fetch(stakeAccount);
    expect(stake.amount.toNumber()).to.equal(0);
    expect(stake.unbondingAmount.toNumber()).to.equal(bondAmount.toNumber());
    expect(stake.unbondCompleteSlot.toNumber()).to.be.greaterThan(0);
  });

  it("claims after the unbond delay", async () => {
    for (let i = 0; i < 5; i++) {
      await provider.connection
        .requestAirdrop(Keypair.generate().publicKey, 1)
        .catch(() => undefined);
      await new Promise((r) => setTimeout(r, 400));
    }

    const before = await getAccount(provider.connection, ownerToken);

    await program.methods
      .claimUnbond()
      .accounts({
        owner: authority.publicKey,
        pool,
        mint,
        ownerToken,
      })
      .rpc();

    const [stakeAccount] = PublicKey.findProgramAddressSync(
      [Buffer.from("stake"), pool.toBuffer(), authority.publicKey.toBuffer()],
      program.programId
    );

    const stake = await program.account.stakeAccount.fetch(stakeAccount);
    const after = await getAccount(provider.connection, ownerToken);

    expect(stake.unbondingAmount.toNumber()).to.equal(0);
    expect(Number(after.amount)).to.equal(
      Number(before.amount) + bondAmount.toNumber()
    );
  });
});
