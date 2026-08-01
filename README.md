# Solana Stake Vault

A small **Anchor** staking program on Solana with a public Next.js UI (Vercel-ready).

Lifecycle mirrors production staking designs:

1. `initialize_pool` — create pool PDA + vault ATA  
2. `bond` — lock SPL tokens into the vault  
3. `unbond` — start a slot-based unlock timer  
4. `claim_unbond` — withdraw after the delay  
5. `faucet` — mint demo tokens via the pool PDA (devnet demo only)  

**Live demo:** [solana-stake-vault.vercel.app](https://solana-stake-vault.vercel.app)

**On Solana devnet**

| | |
|---|---|
| Program | [`Zmh8GPDQi7Vh9xtQqfGtMXtr3oCbk41iKFoMeP7CxN2`](https://explorer.solana.com/address/Zmh8GPDQi7Vh9xtQqfGtMXtr3oCbk41iKFoMeP7CxN2?cluster=devnet) |
| Demo mint | `4n7pPGJcCtTaqk3UExCrJVbn4CGq7MweoCahoWzfhXhn` |
| Pool PDA | `7vwZN9HMKtAtdVdnqMVtxpKHRZZmz9LwgapMjAUNLAyJ` |

Connect Phantom/Solflare on **devnet**, hit **Get demo tokens**, then bond.

Staking uses a **demo SPL token**, not SOL — you only need a little devnet SOL for transaction fees. The **Get demo tokens** button calls `/api/faucet`, which mints 100 demo tokens (capped at 1,000 per wallet) using a dedicated mint-authority keypair held in the server-only `FAUCET_SECRET_KEY` env var.

The program also ships an on-chain `faucet` instruction that mints via the pool PDA (no server secret needed). To switch to it, deploy the current build and hand the mint authority to the pool PDA:

```bash
anchor deploy --provider.cluster devnet
STAKE_MINT=<mint> STAKE_PROGRAM_ID=<program> yarn ts-node scripts/enable-faucet.ts
```

## Layout

```
programs/stake_vault/   # Anchor / Rust program
tests/                  # Mocha + Anchor client tests
scripts/deploy-devnet.ts
web/                    # Next.js app (Vercel root)
```

## Prerequisites

- Rust, Solana CLI (~2.1), Anchor 0.31.x  
  (or Docker: `docker build -f Dockerfile.build -t stake-vault-anchor:0.31.1 .`)
- Node 20+
- A funded devnet wallet at `~/.config/solana/id.json`

## Build & deploy (devnet)

```bash
# from repo root
yarn install
solana config set --url devnet
solana airdrop 2

anchor build
anchor deploy --provider.cluster devnet

# create demo mint + initialize pool; writes web/.env.local
yarn ts-node scripts/deploy-devnet.ts
```

## Frontend

```bash
cd web
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000), connect Phantom/Solflare (devnet), then Bond / Unbond / Claim.

## Deploy to Vercel

1. Push this repo to GitHub.
2. Import the project in Vercel and set **Root Directory** to `web`.
3. Add env vars (from `web/.env.local` after `deploy-devnet.ts`):

   - `NEXT_PUBLIC_SOLANA_NETWORK=devnet`
   - `NEXT_PUBLIC_RPC_URL=https://api.devnet.solana.com`
   - `NEXT_PUBLIC_STAKE_PROGRAM_ID=…`
   - `NEXT_PUBLIC_STAKE_MINT=…`
   - `NEXT_PUBLIC_STAKE_POOL=…`
   - `NEXT_PUBLIC_STAKE_VAULT=…`

4. Deploy. The site is a live public demo against Solana **devnet**.

CLI alternative:

```bash
cd web
npx vercel --yes
npx vercel env add NEXT_PUBLIC_STAKE_MINT
# …repeat for other NEXT_PUBLIC_* vars
npx vercel --prod
```

## Program notes

- Pool PDA seeds: `["pool", mint]`
- Stake PDA seeds: `["stake", pool, owner]`
- Vault is an ATA owned by the pool PDA
- One pending unbond at a time per stake account (keeps the demo auditable)
- `init-if-needed` creates the stake account on first bond

## Tests

```bash
anchor test
```
