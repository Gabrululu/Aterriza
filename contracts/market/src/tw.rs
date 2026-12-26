//! Interface of the Trustless Work single-release escrow, as far as the market uses it.
//! Field names must match the deployed contract: they are the XDR map keys.
//! Source: github.com/Trustless-Work/trustlesswork-smart-contract-stellar

use soroban_sdk::{contractclient, contracttype, Address, Env, String, Vec};

#[contracttype]
#[derive(Clone)]
pub struct Escrow {
    pub engagement_id: String,
    pub title: String,
    pub roles: Roles,
    pub description: String,
    pub amount: i128,
    pub platform_fee: u32,
    pub milestones: Vec<Milestone>,
    pub flags: Flags,
    pub trustline: Trustline,
    pub receiver_memo: u32,
}

#[contracttype]
#[derive(Clone)]
pub struct Milestone {
    pub description: String,
    pub status: String,
    pub evidence: String,
    pub approved: bool,
}

#[contracttype]
#[derive(Clone)]
pub struct Roles {
    pub approver: Address,
    pub service_provider: Address,
    pub platform: Address,
    pub release_signer: Address,
    pub dispute_resolver: Address,
    pub receiver: Address,
}

#[contracttype]
#[derive(Clone)]
pub struct Flags {
    pub disputed: bool,
    pub released: bool,
    pub resolved: bool,
}

#[contracttype]
#[derive(Clone)]
pub struct Trustline {
    pub address: Address,
}

#[allow(dead_code)] // only the generated client is used
#[contractclient(name = "Client")]
pub trait TrustlessWorkEscrow {
    fn initialize_escrow(env: Env, escrow_properties: Escrow) -> Escrow;
    fn fund_escrow(env: Env, signer: Address, expected_escrow: Escrow, amount: i128);
    fn approve_milestone(env: Env, milestone_index: u32, approver: Address);
    fn release_funds(env: Env, release_signer: Address, trustless_work_address: Address);
    fn dispute_escrow(env: Env, signer: Address);
    fn get_escrow(env: Env) -> Escrow;
}
