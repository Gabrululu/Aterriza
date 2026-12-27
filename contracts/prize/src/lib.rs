#![no_std]
//! Aterriza prize escrow.
//!
//! An organizer locks a token amount for a single winner and gets back a
//! prize id. The winner receives a link that carries a one-time ed25519
//! secret key. To claim, the winner signs `(contract, prize id, destination)`
//! with that key and anyone (a relayer, the winner's passkey wallet, a CCTP
//! forwarder) submits `claim`. Because the destination is part of the signed
//! message, whoever relays the transaction cannot redirect the funds.
//!
//! If nobody claims before `expires_at`, the organizer can take the funds
//! back with `reclaim`.
//!
//! There is no admin and no upgrade path: the contract can never move funds
//! except through `claim` (valid signature, before expiry) and `reclaim`
//! (organizer, after expiry).

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, token,
    xdr::ToXdr, Address, Bytes, BytesN, Env, Vec,
};

/// Domain separator so a claim signature can never be replayed in another context.
const DOMAIN: &[u8] = b"aterriza:claim:v1";

/// Ledgers close roughly every 5 seconds.
const SECONDS_PER_LEDGER: u64 = 5;
/// Keep the entry alive for 7 days past expiry so reclaim stays possible.
const GRACE_LEDGERS: u32 = 7 * 17_280;
/// Refresh threshold: extend when less than one day of TTL is left.
const BUMP_THRESHOLD: u32 = 17_280;

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    NextId,
    Prize(u32),
}

#[contracttype]
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Status {
    Open,
    Claimed,
    Reclaimed,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Prize {
    pub organizer: Address,
    pub token: Address,
    pub amount: i128,
    /// ed25519 public key whose private half lives only in the winner's link.
    pub claim_key: BytesN<32>,
    pub expires_at: u64,
    pub status: Status,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    InvalidAmount = 1,
    InvalidExpiry = 2,
    NotFound = 3,
    NotOpen = 4,
    Expired = 5,
    NotExpired = 6,
    BadBatch = 7,
}

/// Largest batch that fits comfortably in one transaction.
const MAX_BATCH: u32 = 20;

#[contractevent]
pub struct Created {
    #[topic]
    pub id: u32,
    pub organizer: Address,
    pub token: Address,
    pub amount: i128,
    pub expires_at: u64,
}

#[contractevent]
pub struct Claimed {
    #[topic]
    pub id: u32,
    pub to: Address,
    pub amount: i128,
}

#[contractevent]
pub struct Reclaimed {
    #[topic]
    pub id: u32,
    pub organizer: Address,
    pub amount: i128,
}

#[contract]
pub struct PrizeContract;

#[contractimpl]
impl PrizeContract {
    /// Lock `amount` of `token` from `organizer` for whoever holds the secret
    /// key matching `claim_key`. Returns the new prize id.
    pub fn create(
        env: Env,
        organizer: Address,
        token: Address,
        amount: i128,
        claim_key: BytesN<32>,
        expires_at: u64,
    ) -> Result<u32, Error> {
        organizer.require_auth();
        Self::check(&env, amount, expires_at)?;
        token::Client::new(&env, &token).transfer(
            &organizer,
            env.current_contract_address(),
            &amount,
        );
        Ok(Self::open(&env, organizer, token, amount, claim_key, expires_at))
    }

    /// The same prize for several winners with one signature: one link key each.
    pub fn create_batch(
        env: Env,
        organizer: Address,
        token: Address,
        amount: i128,
        claim_keys: Vec<BytesN<32>>,
        expires_at: u64,
    ) -> Result<Vec<u32>, Error> {
        organizer.require_auth();
        Self::check(&env, amount, expires_at)?;
        if claim_keys.is_empty() || claim_keys.len() > MAX_BATCH {
            return Err(Error::BadBatch);
        }
        let total = amount
            .checked_mul(claim_keys.len() as i128)
            .ok_or(Error::InvalidAmount)?;
        token::Client::new(&env, &token).transfer(
            &organizer,
            env.current_contract_address(),
            &total,
        );

        let mut ids = Vec::new(&env);
        for claim_key in claim_keys.iter() {
            ids.push_back(Self::open(
                &env,
                organizer.clone(),
                token.clone(),
                amount,
                claim_key,
                expires_at,
            ));
        }
        Ok(ids)
    }

    /// Pay the prize to `to`. `signature` must be an ed25519 signature, made
    /// with the key in the winner's link, over `claim_message(id, to)`.
    /// No auth is required from `to`, so a relayer can pay the fees.
    pub fn claim(
        env: Env,
        id: u32,
        to: Address,
        signature: BytesN<64>,
    ) -> Result<(), Error> {
        let mut prize = Self::load(&env, id)?;
        if prize.status != Status::Open {
            return Err(Error::NotOpen);
        }
        if env.ledger().timestamp() >= prize.expires_at {
            return Err(Error::Expired);
        }

        let message = Self::claim_message(env.clone(), id, to.clone());
        // Traps the whole transaction when the signature is invalid.
        env.crypto().ed25519_verify(&prize.claim_key, &message, &signature);

        prize.status = Status::Claimed;
        Self::save(&env, id, &prize);

        token::Client::new(&env, &prize.token).transfer(
            &env.current_contract_address(),
            &to,
            &prize.amount,
        );

        Claimed { id, to, amount: prize.amount }.publish(&env);
        Ok(())
    }

    /// After expiry, the organizer takes back an unclaimed prize.
    pub fn reclaim(env: Env, id: u32) -> Result<(), Error> {
        let mut prize = Self::load(&env, id)?;
        prize.organizer.require_auth();
        if prize.status != Status::Open {
            return Err(Error::NotOpen);
        }
        if env.ledger().timestamp() < prize.expires_at {
            return Err(Error::NotExpired);
        }

        prize.status = Status::Reclaimed;
        Self::save(&env, id, &prize);

        token::Client::new(&env, &prize.token).transfer(
            &env.current_contract_address(),
            &prize.organizer,
            &prize.amount,
        );

        Reclaimed { id, organizer: prize.organizer, amount: prize.amount }.publish(&env);
        Ok(())
    }

    pub fn get(env: Env, id: u32) -> Result<Prize, Error> {
        Self::load(&env, id)
    }

    /// The exact bytes the winner must sign. Exposed so clients and tests
    /// build the message with the same code the contract verifies.
    pub fn claim_message(env: Env, id: u32, to: Address) -> Bytes {
        let mut m = Bytes::from_slice(&env, DOMAIN);
        m.append(&env.current_contract_address().to_xdr(&env));
        m.extend_from_array(&id.to_be_bytes());
        m.append(&to.to_xdr(&env));
        m
    }
}

impl PrizeContract {
    fn load(env: &Env, id: u32) -> Result<Prize, Error> {
        env.storage()
            .persistent()
            .get(&DataKey::Prize(id))
            .ok_or(Error::NotFound)
    }

    fn check(env: &Env, amount: i128, expires_at: u64) -> Result<(), Error> {
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }
        if expires_at <= env.ledger().timestamp() {
            return Err(Error::InvalidExpiry);
        }
        Ok(())
    }

    /// Record a prize whose funds are already in this contract.
    fn open(
        env: &Env,
        organizer: Address,
        token: Address,
        amount: i128,
        claim_key: BytesN<32>,
        expires_at: u64,
    ) -> u32 {
        let id: u32 = env.storage().instance().get(&DataKey::NextId).unwrap_or(0);
        env.storage().instance().set(&DataKey::NextId, &(id + 1));
        let prize = Prize {
            organizer: organizer.clone(),
            token: token.clone(),
            amount,
            claim_key,
            expires_at,
            status: Status::Open,
        };
        Self::save(env, id, &prize);
        Created {
            id,
            organizer,
            token,
            amount,
            expires_at,
        }
        .publish(env);
        id
    }

    fn save(env: &Env, id: u32, prize: &Prize) {
        let key = DataKey::Prize(id);
        env.storage().persistent().set(&key, prize);

        let now = env.ledger().timestamp();
        let secs_left = prize.expires_at.saturating_sub(now);
        let ledgers_left = (secs_left / SECONDS_PER_LEDGER).min(u32::MAX as u64) as u32;
        let extend_to = ledgers_left
            .saturating_add(GRACE_LEDGERS)
            .min(env.storage().max_ttl());
        env.storage()
            .persistent()
            .extend_ttl(&key, BUMP_THRESHOLD.min(extend_to), extend_to);
    }
}

#[cfg(test)]
mod test;
