extern crate std;

use super::*;
use ed25519_dalek::{Signer, SigningKey};
use soroban_sdk::testutils::{Address as _, Ledger};
use soroban_sdk::token::{StellarAssetClient, TokenClient};

const T0: u64 = 1_000_000;
const DAY: u64 = 86_400;

struct Fixture<'a> {
    env: Env,
    client: PrizeContractClient<'a>,
    token: TokenClient<'a>,
    organizer: Address,
    key: SigningKey,
}

fn setup<'a>() -> Fixture<'a> {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(T0);

    let issuer = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(issuer);
    let token_addr = sac.address();
    let organizer = Address::generate(&env);
    StellarAssetClient::new(&env, &token_addr).mint(&organizer, &1_000_0000000);

    let contract_id = env.register(PrizeContract, ());
    let client = PrizeContractClient::new(&env, &contract_id);
    let token = TokenClient::new(&env, &token_addr);
    let key = SigningKey::from_bytes(&[7u8; 32]);

    Fixture { env, client, token, organizer, key }
}

fn pubkey(f: &Fixture) -> BytesN<32> {
    BytesN::from_array(&f.env, &f.key.verifying_key().to_bytes())
}

fn sign(f: &Fixture, key: &SigningKey, id: u32, to: &Address) -> BytesN<64> {
    let m = f.client.claim_message(&id, to);
    let mut msg = std::vec![0u8; m.len() as usize];
    m.copy_into_slice(&mut msg);
    BytesN::from_array(&f.env, &key.sign(&msg).to_bytes())
}

fn create(f: &Fixture, amount: i128) -> u32 {
    f.client.create(
        &f.organizer,
        &f.token.address,
        &amount,
        &pubkey(f),
        &(T0 + 7 * DAY),
    )
}

#[test]
fn create_locks_funds() {
    let f = setup();
    let id = create(&f, 25_0000000);
    assert_eq!(id, 0);
    assert_eq!(f.token.balance(&f.organizer), 975_0000000);
    assert_eq!(f.token.balance(&f.client.address), 25_0000000);

    let p = f.client.get(&id);
    assert_eq!(p.amount, 25_0000000);
    assert_eq!(p.status, Status::Open);
    assert_eq!(p.organizer, f.organizer);
}

#[test]
fn ids_increment() {
    let f = setup();
    assert_eq!(create(&f, 1_0000000), 0);
    assert_eq!(create(&f, 1_0000000), 1);
    assert_eq!(create(&f, 1_0000000), 2);
}

#[test]
fn claim_pays_the_signed_destination() {
    let f = setup();
    let id = create(&f, 25_0000000);
    let winner = Address::generate(&f.env);
    let sig = sign(&f, &f.key, id, &winner);

    f.client.claim(&id, &winner, &sig);

    assert_eq!(f.token.balance(&winner), 25_0000000);
    assert_eq!(f.token.balance(&f.client.address), 0);
    assert_eq!(f.client.get(&id).status, Status::Claimed);
}

#[test]
fn relayer_cannot_redirect_funds() {
    let f = setup();
    let id = create(&f, 25_0000000);
    let winner = Address::generate(&f.env);
    let thief = Address::generate(&f.env);
    // Signature was made for `winner`, but a relayer submits it for `thief`.
    let sig = sign(&f, &f.key, id, &winner);

    let res = f.client.try_claim(&id, &thief, &sig);
    assert!(res.is_err());
    assert_eq!(f.token.balance(&thief), 0);
    assert_eq!(f.client.get(&id).status, Status::Open);
}

#[test]
fn wrong_key_cannot_claim() {
    let f = setup();
    let id = create(&f, 25_0000000);
    let winner = Address::generate(&f.env);
    let other = SigningKey::from_bytes(&[9u8; 32]);
    let sig = sign(&f, &other, id, &winner);

    assert!(f.client.try_claim(&id, &winner, &sig).is_err());
    assert_eq!(f.token.balance(&winner), 0);
}

#[test]
fn signature_is_bound_to_the_prize_id() {
    let f = setup();
    let a = create(&f, 5_0000000);
    let b = create(&f, 5_0000000);
    let winner = Address::generate(&f.env);
    let sig_for_a = sign(&f, &f.key, a, &winner);

    assert!(f.client.try_claim(&b, &winner, &sig_for_a).is_err());
    f.client.claim(&a, &winner, &sig_for_a);
}

#[test]
fn cannot_claim_twice() {
    let f = setup();
    let id = create(&f, 25_0000000);
    let winner = Address::generate(&f.env);
    let sig = sign(&f, &f.key, id, &winner);
    f.client.claim(&id, &winner, &sig);

    assert_eq!(f.client.try_claim(&id, &winner, &sig), Err(Ok(Error::NotOpen)));
    assert_eq!(f.token.balance(&winner), 25_0000000);
}

#[test]
fn cannot_claim_after_expiry() {
    let f = setup();
    let id = create(&f, 25_0000000);
    let winner = Address::generate(&f.env);
    let sig = sign(&f, &f.key, id, &winner);

    f.env.ledger().set_timestamp(T0 + 7 * DAY);
    assert_eq!(f.client.try_claim(&id, &winner, &sig), Err(Ok(Error::Expired)));
}

#[test]
fn reclaim_only_after_expiry() {
    let f = setup();
    let id = create(&f, 25_0000000);

    assert_eq!(f.client.try_reclaim(&id), Err(Ok(Error::NotExpired)));

    f.env.ledger().set_timestamp(T0 + 7 * DAY);
    f.client.reclaim(&id);
    assert_eq!(f.token.balance(&f.organizer), 1_000_0000000);
    assert_eq!(f.client.get(&id).status, Status::Reclaimed);
}

#[test]
fn reclaim_twice_fails() {
    let f = setup();
    let id = create(&f, 25_0000000);
    f.env.ledger().set_timestamp(T0 + 7 * DAY);
    f.client.reclaim(&id);
    assert_eq!(f.client.try_reclaim(&id), Err(Ok(Error::NotOpen)));
}

#[test]
fn cannot_reclaim_a_claimed_prize() {
    let f = setup();
    let id = create(&f, 25_0000000);
    let winner = Address::generate(&f.env);
    let sig = sign(&f, &f.key, id, &winner);
    f.client.claim(&id, &winner, &sig);

    f.env.ledger().set_timestamp(T0 + 8 * DAY);
    assert_eq!(f.client.try_reclaim(&id), Err(Ok(Error::NotOpen)));
}

#[test]
fn rejects_bad_amount_and_expiry() {
    let f = setup();
    let key = pubkey(&f);
    let tok = f.token.address.clone();

    assert_eq!(
        f.client.try_create(&f.organizer, &tok, &0, &key, &(T0 + DAY)),
        Err(Ok(Error::InvalidAmount))
    );
    assert_eq!(
        f.client.try_create(&f.organizer, &tok, &-5, &key, &(T0 + DAY)),
        Err(Ok(Error::InvalidAmount))
    );
    assert_eq!(
        f.client.try_create(&f.organizer, &tok, &1_0000000, &key, &T0),
        Err(Ok(Error::InvalidExpiry))
    );
}

#[test]
fn unknown_prize_is_not_found() {
    let f = setup();
    assert_eq!(f.client.try_get(&42), Err(Ok(Error::NotFound)));
}

/// Off-chain clients (see scripts/prize.mjs) build the claim message from the
/// ScVal XDR of each address. This pins that encoding so the two stay in sync.
#[test]
fn address_encoding_matches_client() {
    let env = Env::default();
    let zero_account = Address::from_str(
        &env,
        "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
    );
    let xdr = zero_account.to_xdr(&env);
    let mut got = std::vec![0u8; xdr.len() as usize];
    xdr.copy_into_slice(&mut got);

    let mut want = std::vec![0, 0, 0, 0x12];
    want.extend_from_slice(&[0u8; 8 + 32]);
    assert_eq!(got, want);
}

#[test]
fn a_batch_creates_one_prize_per_link_key() {
    let f = setup();
    let keys = soroban_sdk::vec![&f.env, pubkey(&f), pubkey(&f), pubkey(&f)];
    let ids = f.client.create_batch(
        &f.organizer,
        &f.token.address,
        &10_0000000,
        &keys,
        &(T0 + 7 * DAY),
    );
    assert_eq!(ids, soroban_sdk::vec![&f.env, 0, 1, 2]);
    assert_eq!(f.token.balance(&f.client.address), 30_0000000);
    assert_eq!(f.client.get(&2).amount, 10_0000000);

    let empty = soroban_sdk::vec![&f.env];
    assert!(f
        .client
        .try_create_batch(&f.organizer, &f.token.address, &1, &empty, &(T0 + DAY))
        .is_err());
}
