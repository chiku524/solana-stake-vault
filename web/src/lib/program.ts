import { AnchorProvider, BN, Idl, Program } from "@coral-xyz/anchor";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { Connection, PublicKey, SystemProgram } from "@solana/web3.js";
import { STAKE_VAULT_IDL } from "./idl";
import { getMint, getPool, getProgramId, getVault } from "./config";

export type StakePoolAccount = {
  authority: PublicKey;
  mint: PublicKey;
  vault: PublicKey;
  totalStaked: BN;
  unbondDelaySlots: BN;
  bump: number;
};

export type StakeAccountData = {
  owner: PublicKey;
  pool: PublicKey;
  amount: BN;
  unbondingAmount: BN;
  unbondCompleteSlot: BN;
  bump: number;
};

type StakeAccounts = {
  stakePool: {
    fetchNullable: (addr: PublicKey) => Promise<StakePoolAccount | null>;
  };
  stakeAccount: {
    fetchNullable: (addr: PublicKey) => Promise<StakeAccountData | null>;
  };
};

export function getStakePda(pool: PublicKey, owner: PublicKey, programId: PublicKey) {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("stake"), pool.toBuffer(), owner.toBuffer()],
    programId
  );
}

export function getProgram(provider: AnchorProvider) {
  const idl = {
    ...STAKE_VAULT_IDL,
    address: getProgramId().toBase58(),
  } as unknown as Idl;
  return new Program(idl, provider);
}

function accountsOf(program: Program): StakeAccounts {
  return program.account as unknown as StakeAccounts;
}

export async function fetchPool(_connection: Connection, program: Program) {
  const pool = getPool();
  if (!pool) return null;
  return accountsOf(program).stakePool.fetchNullable(pool);
}

export async function fetchStake(
  _connection: Connection,
  program: Program,
  owner: PublicKey
) {
  const pool = getPool();
  if (!pool) return null;
  const [stakePda] = getStakePda(pool, owner, program.programId);
  return accountsOf(program).stakeAccount.fetchNullable(stakePda);
}

export function bondAccounts(owner: PublicKey) {
  const mint = getMint()!;
  const pool = getPool()!;
  const vault = getVault()!;
  const programId = getProgramId();
  const [stakeAccount] = getStakePda(pool, owner, programId);
  const ownerToken = getAssociatedTokenAddressSync(mint, owner);

  return {
    owner,
    pool,
    mint,
    vault,
    stakeAccount,
    ownerToken,
    systemProgram: SystemProgram.programId,
    tokenProgram: TOKEN_PROGRAM_ID,
    associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
  };
}

export function unbondAccounts(owner: PublicKey) {
  const pool = getPool()!;
  const programId = getProgramId();
  const [stakeAccount] = getStakePda(pool, owner, programId);
  return { owner, pool, stakeAccount };
}

export function claimAccounts(owner: PublicKey) {
  const mint = getMint()!;
  const pool = getPool()!;
  const vault = getVault()!;
  const programId = getProgramId();
  const [stakeAccount] = getStakePda(pool, owner, programId);
  const ownerToken = getAssociatedTokenAddressSync(mint, owner);
  return {
    owner,
    pool,
    mint,
    vault,
    stakeAccount,
    ownerToken,
    tokenProgram: TOKEN_PROGRAM_ID,
  };
}
