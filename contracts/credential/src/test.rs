//! The proof in `fixture.rs` is real: made by `zk/fixture.mjs` with snarkjs.

extern crate std;

use super::*;
use crate::fixture as f;
use soroban_sdk::{testutils::Address as _, String};

fn hex<const N: usize>(env: &Env, s: &str) -> BytesN<N> {
    let mut out = [0u8; N];
    for (i, byte) in out.iter_mut().enumerate() {
        *byte = u8::from_str_radix(&s[2 * i..2 * i + 2], 16).unwrap();
    }
    BytesN::from_array(env, &out)
}

struct Fx {
    env: Env,
    client: CredentialContractClient<'static>,
    account: Address,
    proof: Proof,
    root: BytesN<32>,
    nullifier: BytesN<32>,
}

fn setup() -> Fx {
    let env = Env::default();
    env.mock_all_auths();
    let address = |s| Address::from_string(&String::from_str(&env, s));
    let id = address(f::CONTRACT);
    env.register_at(&id, CredentialContract, (Address::generate(&env),));
    let client = CredentialContractClient::new(&env, &id);
    let root = hex(&env, f::ROOT);
    client.publish(&root, &soroban_sdk::vec![&env, root.clone()]);
    Fx {
        account: address(f::ACCOUNT),
        proof: Proof {
            a: hex(&env, f::PROOF_A),
            b: hex(&env, f::PROOF_B),
            c: hex(&env, f::PROOF_C),
        },
        nullifier: hex(&env, f::NULLIFIER),
        root,
        client,
        env,
    }
}

#[test]
fn a_real_proof_verifies_once() {
    let t = setup();
    assert_eq!(t.client.level(&t.account), 0);
    t.client.verify(&t.account, &t.proof, &t.root, &t.nullifier);
    let cpu = t.env.cost_estimate().resources().instructions;
    std::println!("verify instructions: {cpu}");
    assert_eq!(t.client.level(&t.account), 1);

    let again = t
        .client
        .try_verify(&t.account, &t.proof, &t.root, &t.nullifier);
    assert_eq!(again, Err(Ok(Error::NullifierUsed.into())));
}

#[test]
fn a_proof_cannot_be_used_by_another_account() {
    let t = setup();
    let thief = Address::generate(&t.env);
    let got = t.client.try_verify(&thief, &t.proof, &t.root, &t.nullifier);
    assert_eq!(got, Err(Ok(Error::InvalidProof.into())));
}

#[test]
fn a_changed_nullifier_is_rejected() {
    let t = setup();
    let mut other = t.nullifier.to_array();
    other[31] ^= 1;
    let other = BytesN::from_array(&t.env, &other);
    let got = t.client.try_verify(&t.account, &t.proof, &t.root, &other);
    assert_eq!(got, Err(Ok(Error::InvalidProof.into())));

    let alias = hex(&t.env, f::NULLIFIER_ALIAS);
    let got = t.client.try_verify(&t.account, &t.proof, &t.root, &alias);
    assert_eq!(got, Err(Ok(Error::InvalidNullifier.into())));
}

#[test]
fn the_root_must_come_from_the_issuer() {
    let t = setup();
    let unknown = BytesN::from_array(&t.env, &[5; 32]);
    let got = t
        .client
        .try_verify(&t.account, &t.proof, &unknown, &t.nullifier);
    assert_eq!(got, Err(Ok(Error::UnknownRoot.into())));
}

#[test]
fn verifying_needs_the_account_signature() {
    let t = setup();
    t.env.set_auths(&[]);
    assert!(t
        .client
        .try_verify(&t.account, &t.proof, &t.root, &t.nullifier)
        .is_err());
}
