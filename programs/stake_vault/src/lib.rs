use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::AssociatedToken,
    token::{self, Mint, MintTo, Token, TokenAccount, Transfer},
};

declare_id!("Zmh8GPDQi7Vh9xtQqfGtMXtr3oCbk41iKFoMeP7CxN2");

/// Demo faucet: tokens minted per request (100 with 6 decimals).
pub const FAUCET_AMOUNT: u64 = 100_000_000;
/// Demo faucet: refuse to top up wallets already holding this much.
pub const FAUCET_MAX_BALANCE: u64 = 1_000_000_000;

/// Minimal SPL staking vault: bond → unbond (time-locked) → claim.
/// Mirrors the Bond / Unbond / ClaimUnbond flow from a custom L1 staking design.
#[program]
pub mod stake_vault {
    use super::*;

    pub fn initialize_pool(ctx: Context<InitializePool>, unbond_delay_slots: u64) -> Result<()> {
        require!(unbond_delay_slots > 0, StakeError::InvalidDelay);

        let pool = &mut ctx.accounts.pool;
        pool.authority = ctx.accounts.authority.key();
        pool.mint = ctx.accounts.mint.key();
        pool.vault = ctx.accounts.vault.key();
        pool.total_staked = 0;
        pool.unbond_delay_slots = unbond_delay_slots;
        pool.bump = ctx.bumps.pool;

        msg!(
            "Stake pool initialized mint={} delay_slots={}",
            pool.mint,
            pool.unbond_delay_slots
        );
        Ok(())
    }

    /// Mints demo tokens to the caller so anyone can try the staking flow.
    /// Only works while the pool PDA holds the mint authority (devnet demo).
    pub fn faucet(ctx: Context<Faucet>) -> Result<()> {
        require!(
            ctx.accounts.recipient_token.amount < FAUCET_MAX_BALANCE,
            StakeError::FaucetLimitReached
        );

        let mint_key = ctx.accounts.pool.mint;
        let seeds = &[b"pool".as_ref(), mint_key.as_ref(), &[ctx.accounts.pool.bump]];
        let signer = &[&seeds[..]];

        let cpi_accounts = MintTo {
            mint: ctx.accounts.mint.to_account_info(),
            to: ctx.accounts.recipient_token.to_account_info(),
            authority: ctx.accounts.pool.to_account_info(),
        };
        token::mint_to(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                cpi_accounts,
                signer,
            ),
            FAUCET_AMOUNT,
        )?;

        msg!("Faucet minted {} to {}", FAUCET_AMOUNT, ctx.accounts.recipient.key());
        Ok(())
    }

    pub fn bond(ctx: Context<Bond>, amount: u64) -> Result<()> {
        require!(amount > 0, StakeError::InvalidAmount);

        let stake = &mut ctx.accounts.stake_account;
        if stake.owner == Pubkey::default() {
            stake.owner = ctx.accounts.owner.key();
            stake.pool = ctx.accounts.pool.key();
            stake.amount = 0;
            stake.unbonding_amount = 0;
            stake.unbond_complete_slot = 0;
            stake.bump = ctx.bumps.stake_account;
        }

        require_keys_eq!(stake.owner, ctx.accounts.owner.key(), StakeError::Unauthorized);

        let cpi_accounts = Transfer {
            from: ctx.accounts.owner_token.to_account_info(),
            to: ctx.accounts.vault.to_account_info(),
            authority: ctx.accounts.owner.to_account_info(),
        };
        token::transfer(
            CpiContext::new(ctx.accounts.token_program.to_account_info(), cpi_accounts),
            amount,
        )?;

        stake.amount = stake
            .amount
            .checked_add(amount)
            .ok_or(StakeError::Overflow)?;
        ctx.accounts.pool.total_staked = ctx
            .accounts
            .pool
            .total_staked
            .checked_add(amount)
            .ok_or(StakeError::Overflow)?;

        msg!("Bonded {} tokens; staked={}", amount, stake.amount);
        Ok(())
    }

    pub fn unbond(ctx: Context<Unbond>, amount: u64) -> Result<()> {
        require!(amount > 0, StakeError::InvalidAmount);

        let stake = &mut ctx.accounts.stake_account;
        require_keys_eq!(stake.owner, ctx.accounts.owner.key(), StakeError::Unauthorized);
        require!(stake.amount >= amount, StakeError::InsufficientStake);
        require!(
            stake.unbonding_amount == 0,
            StakeError::UnbondInProgress
        );

        stake.amount = stake
            .amount
            .checked_sub(amount)
            .ok_or(StakeError::Overflow)?;
        stake.unbonding_amount = amount;
        stake.unbond_complete_slot = Clock::get()?
            .slot
            .checked_add(ctx.accounts.pool.unbond_delay_slots)
            .ok_or(StakeError::Overflow)?;

        ctx.accounts.pool.total_staked = ctx
            .accounts
            .pool
            .total_staked
            .checked_sub(amount)
            .ok_or(StakeError::Overflow)?;

        msg!(
            "Unbond started amount={} unlock_slot={}",
            amount,
            stake.unbond_complete_slot
        );
        Ok(())
    }

    pub fn claim_unbond(ctx: Context<ClaimUnbond>) -> Result<()> {
        let stake = &mut ctx.accounts.stake_account;
        require_keys_eq!(stake.owner, ctx.accounts.owner.key(), StakeError::Unauthorized);
        require!(stake.unbonding_amount > 0, StakeError::NothingToClaim);
        require!(
            Clock::get()?.slot >= stake.unbond_complete_slot,
            StakeError::UnbondNotReady
        );

        let amount = stake.unbonding_amount;
        stake.unbonding_amount = 0;
        stake.unbond_complete_slot = 0;

        let mint_key = ctx.accounts.pool.mint;
        let seeds = &[b"pool".as_ref(), mint_key.as_ref(), &[ctx.accounts.pool.bump]];
        let signer = &[&seeds[..]];

        let cpi_accounts = Transfer {
            from: ctx.accounts.vault.to_account_info(),
            to: ctx.accounts.owner_token.to_account_info(),
            authority: ctx.accounts.pool.to_account_info(),
        };
        token::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                cpi_accounts,
                signer,
            ),
            amount,
        )?;

        msg!("Claimed {} unbonded tokens", amount);
        Ok(())
    }
}

#[account]
pub struct StakePool {
    pub authority: Pubkey,
    pub mint: Pubkey,
    pub vault: Pubkey,
    pub total_staked: u64,
    pub unbond_delay_slots: u64,
    pub bump: u8,
}

impl StakePool {
    pub const LEN: usize = 8 + 32 + 32 + 32 + 8 + 8 + 1;
}

#[account]
pub struct StakeAccount {
    pub owner: Pubkey,
    pub pool: Pubkey,
    pub amount: u64,
    pub unbonding_amount: u64,
    pub unbond_complete_slot: u64,
    pub bump: u8,
}

impl StakeAccount {
    pub const LEN: usize = 8 + 32 + 32 + 8 + 8 + 8 + 1;
}

#[derive(Accounts)]
pub struct InitializePool<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,

    pub mint: Account<'info, Mint>,

    #[account(
        init,
        payer = authority,
        space = StakePool::LEN,
        seeds = [b"pool", mint.key().as_ref()],
        bump
    )]
    pub pool: Account<'info, StakePool>,

    #[account(
        init,
        payer = authority,
        associated_token::mint = mint,
        associated_token::authority = pool
    )]
    pub vault: Account<'info, TokenAccount>,

    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
}

#[derive(Accounts)]
pub struct Faucet<'info> {
    #[account(mut)]
    pub recipient: Signer<'info>,

    #[account(
        seeds = [b"pool", pool.mint.as_ref()],
        bump = pool.bump,
        has_one = mint
    )]
    pub pool: Account<'info, StakePool>,

    #[account(mut)]
    pub mint: Account<'info, Mint>,

    #[account(
        init_if_needed,
        payer = recipient,
        associated_token::mint = mint,
        associated_token::authority = recipient
    )]
    pub recipient_token: Account<'info, TokenAccount>,

    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
}

#[derive(Accounts)]
pub struct Bond<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,

    #[account(
        mut,
        seeds = [b"pool", pool.mint.as_ref()],
        bump = pool.bump,
        has_one = mint,
        has_one = vault
    )]
    pub pool: Account<'info, StakePool>,

    pub mint: Account<'info, Mint>,

    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = pool
    )]
    pub vault: Account<'info, TokenAccount>,

    #[account(
        init_if_needed,
        payer = owner,
        space = StakeAccount::LEN,
        seeds = [b"stake", pool.key().as_ref(), owner.key().as_ref()],
        bump
    )]
    pub stake_account: Account<'info, StakeAccount>,

    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = owner
    )]
    pub owner_token: Account<'info, TokenAccount>,

    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct Unbond<'info> {
    pub owner: Signer<'info>,

    #[account(
        mut,
        seeds = [b"pool", pool.mint.as_ref()],
        bump = pool.bump
    )]
    pub pool: Account<'info, StakePool>,

    #[account(
        mut,
        seeds = [b"stake", pool.key().as_ref(), owner.key().as_ref()],
        bump = stake_account.bump,
        has_one = owner,
        has_one = pool
    )]
    pub stake_account: Account<'info, StakeAccount>,
}

#[derive(Accounts)]
pub struct ClaimUnbond<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,

    #[account(
        mut,
        seeds = [b"pool", pool.mint.as_ref()],
        bump = pool.bump,
        has_one = mint,
        has_one = vault
    )]
    pub pool: Account<'info, StakePool>,

    pub mint: Account<'info, Mint>,

    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = pool
    )]
    pub vault: Account<'info, TokenAccount>,

    #[account(
        mut,
        seeds = [b"stake", pool.key().as_ref(), owner.key().as_ref()],
        bump = stake_account.bump,
        has_one = owner,
        has_one = pool
    )]
    pub stake_account: Account<'info, StakeAccount>,

    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = owner
    )]
    pub owner_token: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
}

#[error_code]
pub enum StakeError {
    #[msg("Amount must be greater than zero")]
    InvalidAmount,
    #[msg("Unbond delay must be greater than zero")]
    InvalidDelay,
    #[msg("Insufficient staked balance")]
    InsufficientStake,
    #[msg("An unbond is already in progress")]
    UnbondInProgress,
    #[msg("Nothing to claim")]
    NothingToClaim,
    #[msg("Unbond delay has not elapsed")]
    UnbondNotReady,
    #[msg("Unauthorized")]
    Unauthorized,
    #[msg("Faucet limit reached — you already hold enough demo tokens")]
    FaucetLimitReached,
    #[msg("Arithmetic overflow")]
    Overflow,
}
