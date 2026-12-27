#![no_std]
//! "This account belongs to a real person the issuer registered, and that person
//! has no other verified account here", proven without saying who.
//!
//! The issuer (the event organizer) adds `Poseidon(secret)` of each person it
//! checked in to an off-chain Merkle tree and publishes the root. The person
//! proves in zero knowledge that their secret is in the tree. The Groth16 proof
//! is verified here with the network's BN254 host functions: no external
//! verification service takes part.
//!
//! Limits of what this proves: the issuer is trusted to register real people,
//! once each. The circuit is in `zk/circuits/human.circom`.

mod vk;

#[cfg(test)]
mod fixture;
#[cfg(test)]
mod test;

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype,
    crypto::bn254::{Bn254Fr, Bn254G1Affine, Bn254G2Affine},
    panic_with_error, vec,
    xdr::ToXdr,
    Address, Bytes, BytesN, Env, Vec, U256,
};

/// BN254 scalar field modulus, big-endian.
const FIELD: [u8; 32] = [
    0x30, 0x64, 0x4e, 0x72, 0xe1, 0x31, 0xa0, 0x29, 0xb8, 0x50, 0x45, 0xb6, 0x81, 0x81, 0x58, 0x5d,
    0x28, 0x33, 0xe8, 0x48, 0x79, 0xb9, 0x70, 0x91, 0x43, 0xe1, 0xf5, 0x93, 0xf0, 0x00, 0x00, 0x01,
];
/// The member list lives in one ledger entry, which bounds its size.
const MAX_MEMBERS: u32 = 500;
const TTL_MIN: u32 = 30 * 17_280;
const TTL_MAX: u32 = 120 * 17_280;

#[contracterror]
#[derive(Copy, Clone, Debug, PartialEq)]
#[repr(u32)]
pub enum Error {
    UnknownRoot = 1,
    NullifierUsed = 2,
    InvalidNullifier = 3,
    InvalidProof = 4,
    TooManyMembers = 5,
}

#[contracttype]
#[derive(Clone)]
pub struct Proof {
    pub a: BytesN<64>,
    pub b: BytesN<128>,
    pub c: BytesN<64>,
}

#[contracttype]
enum Key {
    Issuer,
    Root(BytesN<32>),
    Nullifier(BytesN<32>),
    Level(Address),
    Leaves,
}

#[contractevent]
pub struct RootPublished {
    pub root: BytesN<32>,
}

#[contractevent]
pub struct Verified {
    #[topic]
    pub account: Address,
}

#[contract]
pub struct CredentialContract;

#[contractimpl]
impl CredentialContract {
    pub fn __constructor(env: Env, issuer: Address) {
        env.storage().instance().set(&Key::Issuer, &issuer);
    }

    /// Publish the registered identities and their tree root. The list is what a
    /// person needs to build their proof without any server; the contract does
    /// not recompute the root, because the issuer is trusted for both.
    ///
    /// Earlier roots stay valid, so a proof made before a new registration still
    /// works. There is no revocation: deploy a new credential per event.
    pub fn publish(env: Env, root: BytesN<32>, members: Vec<BytesN<32>>) {
        issuer(&env).require_auth();
        if members.len() > MAX_MEMBERS {
            panic_with_error!(&env, Error::TooManyMembers);
        }
        let store = env.storage().persistent();
        let key = Key::Root(root.clone());
        store.set(&key, &true);
        store.extend_ttl(&key, TTL_MIN, TTL_MAX);
        store.set(&Key::Leaves, &members);
        store.extend_ttl(&Key::Leaves, TTL_MIN, TTL_MAX);
        env.storage().instance().extend_ttl(TTL_MIN, TTL_MAX);
        RootPublished { root }.publish(&env);
    }

    pub fn set_issuer(env: Env, new_issuer: Address) {
        issuer(&env).require_auth();
        env.storage().instance().set(&Key::Issuer, &new_issuer);
    }

    pub fn issuer(env: Env) -> Address {
        issuer(&env)
    }

    pub fn members(env: Env) -> Vec<BytesN<32>> {
        env.storage()
            .persistent()
            .get(&Key::Leaves)
            .unwrap_or(Vec::new(&env))
    }

    /// Give `account` level 1 against a proof bound to it.
    pub fn verify(
        env: Env,
        account: Address,
        proof: Proof,
        root: BytesN<32>,
        nullifier: BytesN<32>,
    ) {
        account.require_auth();
        let store = env.storage().persistent();
        if !store.has(&Key::Root(root.clone())) {
            panic_with_error!(&env, Error::UnknownRoot);
        }
        // x and x + r are the same field element: accept only the canonical one,
        // or the same person could verify twice.
        if nullifier.to_array() >= FIELD {
            panic_with_error!(&env, Error::InvalidNullifier);
        }
        let used = Key::Nullifier(nullifier.clone());
        if store.has(&used) {
            panic_with_error!(&env, Error::NullifierUsed);
        }

        let public = [
            root,
            nullifier,
            address_field(&env, &env.current_contract_address()),
            address_field(&env, &account),
        ];
        if !groth16(&env, &proof, &public) {
            panic_with_error!(&env, Error::InvalidProof);
        }

        store.set(&used, &true);
        store.extend_ttl(&used, TTL_MIN, TTL_MAX);
        let level = Key::Level(account.clone());
        store.set(&level, &1u32);
        store.extend_ttl(&level, TTL_MIN, TTL_MAX);
        Verified { account }.publish(&env);
    }

    pub fn level(env: Env, account: Address) -> u32 {
        env.storage()
            .persistent()
            .get(&Key::Level(account))
            .unwrap_or(0)
    }
}

fn issuer(env: &Env) -> Address {
    env.storage().instance().get(&Key::Issuer).unwrap()
}

/// sha256 of the address XDR, truncated to 31 bytes so it fits the field.
fn address_field(env: &Env, address: &Address) -> BytesN<32> {
    let digest = env.crypto().sha256(&address.clone().to_xdr(env)).to_array();
    let mut out = [0u8; 32];
    out[1..].copy_from_slice(&digest[..31]);
    BytesN::from_array(env, &out)
}

/// e(-A, B) · e(alpha, beta) · e(vk_x, gamma) · e(C, delta) == 1
fn groth16(env: &Env, proof: &Proof, public: &[BytesN<32>; 4]) -> bool {
    let bn254 = env.crypto().bn254();
    let g1 = |b: &[u8; 64]| Bn254G1Affine::from_array(env, b);
    let g2 = |b: &[u8; 128]| Bn254G2Affine::from_array(env, b);

    let mut vk_x = g1(&vk::IC[0]);
    for (signal, ic) in public.iter().zip(vk::IC.iter().skip(1)) {
        let scalar = Bn254Fr::from(U256::from_be_bytes(env, &Bytes::from(signal.clone())));
        vk_x = bn254.g1_add(&vk_x, &bn254.g1_mul(&g1(ic), &scalar));
    }

    bn254.pairing_check(
        vec![
            env,
            -Bn254G1Affine::from_bytes(proof.a.clone()),
            g1(&vk::ALPHA),
            vk_x,
            Bn254G1Affine::from_bytes(proof.c.clone()),
        ],
        vec![
            env,
            Bn254G2Affine::from_bytes(proof.b.clone()),
            g2(&vk::BETA),
            g2(&vk::GAMMA),
            g2(&vk::DELTA),
        ],
    )
}
