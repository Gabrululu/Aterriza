#![no_std]
//! The `dispute_resolver` of every Trustless Work escrow opened by one Aterriza market.
//!
//! Trustless Work does not let the resolver open a dispute, so the market (which
//! opens it) and the resolver must be two different addresses. This contract has
//! no logic of its own: only its market can call it, and all the rules (timeouts,
//! circle admin decisions) live in the market.

use soroban_sdk::{contract, contractclient, contractimpl, contracttype, Address, Env, Map};

/// The one Trustless Work function this contract calls.
#[contractclient(name = "TwClient")]
pub trait TrustlessWorkDispute {
    fn resolve_dispute(
        env: Env,
        dispute_resolver: Address,
        trustless_work_address: Address,
        distributions: Map<Address, i128>,
    );
}

#[contracttype]
enum Key {
    Market,
}

#[contract]
pub struct ResolverContract;

#[contractimpl]
impl ResolverContract {
    pub fn __constructor(env: Env, market: Address) {
        env.storage().instance().set(&Key::Market, &market);
    }

    /// Send the whole disputed balance of `escrow` to `to`.
    pub fn resolve(env: Env, escrow: Address, to: Address, amount: i128, tw_fee: Address) {
        let market: Address = env.storage().instance().get(&Key::Market).unwrap();
        market.require_auth();

        let mut distributions = Map::new(&env);
        distributions.set(to, amount);
        TwClient::new(&env, &escrow).resolve_dispute(
            &env.current_contract_address(),
            &tw_fee,
            &distributions,
        );
    }

    pub fn market(env: Env) -> Address {
        env.storage().instance().get(&Key::Market).unwrap()
    }
}
