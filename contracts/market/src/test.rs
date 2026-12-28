//! Tests run against the Trustless Work escrow wasm in `tw/tw_escrow.wasm`
//! (not committed; fetch it with `scripts/fetch-tw-wasm.ps1`).

extern crate std;

use super::*;
use ed25519_dalek::{Signer, SigningKey};
use aterriza_resolver::ResolverContract;
use soroban_sdk::{
    symbol_short,
    testutils::{Address as _, Ledger, MockAuth, MockAuthInvoke},
    token::{StellarAssetClient, TokenClient},
};

#[contract]
struct MockCredential;

#[contractimpl]
impl MockCredential {
    pub fn verify(env: Env, account: Address) {
        env.storage().instance().set(&account, &1u32);
    }
    pub fn level(env: Env, account: Address) -> u32 {
        env.storage().instance().get(&account).unwrap_or(0)
    }
    pub fn set_issuer(env: Env, new_issuer: Address) {
        env.storage().instance().set(&symbol_short!("issuer"), &new_issuer);
    }
    pub fn issuer(env: Env) -> Option<Address> {
        env.storage().instance().get(&symbol_short!("issuer"))
    }
}

fn setup_pair() -> SigningKey {
    SigningKey::from_bytes(&[9; 32])
}

fn sign(fx: &Fx, admin: &Address) -> BytesN<64> {
    let message = fx.market.activation_message(admin);
    let mut raw = std::vec![0u8; message.len() as usize];
    message.copy_into_slice(&mut raw);
    BytesN::from_array(&fx.env, &setup_pair().sign(&raw).to_bytes())
}

#[test]
fn the_activation_link_hands_over_the_event_once() {
    let fx = setup();
    let organizer = Address::generate(&fx.env);
    assert!(fx.market.setup_open());
    fx.market.activate(&organizer, &sign(&fx, &organizer));
    assert_eq!(fx.market.config().admin, organizer);
    assert_eq!(fx.credential.issuer(), Some(organizer.clone()));
    assert!(!fx.market.setup_open());
    let other = Address::generate(&fx.env);
    assert!(fx.market.try_activate(&other, &sign(&fx, &other)).is_err());
}

#[test]
fn a_signature_cannot_be_moved_to_another_account() {
    let fx = setup();
    let organizer = Address::generate(&fx.env);
    let thief = Address::generate(&fx.env);
    assert!(fx.market.try_activate(&thief, &sign(&fx, &organizer)).is_err());
    assert!(fx.market.setup_open());
    assert_eq!(fx.market.config().admin, fx.admin);
}

const STAKE: i128 = 100 * UNIT;
const AMOUNT: i128 = 10 * UNIT;
const RATE: u32 = 340; // S/ 3.40 per USDC
const FEE: i128 = AMOUNT * 30 / 10_000;
const PENALTY: i128 = AMOUNT * 100 / 10_000;

struct Fx {
    env: Env,
    market: MarketContractClient<'static>,
    credential: MockCredentialClient<'static>,
    token: TokenClient<'static>,
    admin: Address,
    user: Address,
    shop: Address,
    tw_fee: Address,
}

fn setup() -> Fx {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(1_000_000);

    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../tw/tw_escrow.wasm");
    let wasm =
        std::fs::read(path).expect("missing tw/tw_escrow.wasm: run scripts/fetch-tw-wasm.ps1");
    let tw_wasm_hash = env
        .deployer()
        .upload_contract_wasm(Bytes::from_slice(&env, &wasm));

    let admin = Address::generate(&env);
    let tw_fee = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(Address::generate(&env));
    let token = TokenClient::new(&env, &sac.address());
    let credential_id = env.register(MockCredential, ());

    let config = Config {
        admin: admin.clone(),
        token: sac.address(),
        tw_wasm_hash,
        tw_fee: tw_fee.clone(),
        credential: credential_id.clone(),
        min_stake: 50 * UNIT,
        penalty_bps: 100,
        order_max_basic: 20 * UNIT,
        day_max_basic: 30 * UNIT,
        order_max_verified: 100 * UNIT,
        day_max_verified: 300 * UNIT,
        accept_secs: 600,
        pay_secs: 900,
        confirm_secs: 3600,
    };
    let setup_key = BytesN::from_array(&env, &setup_pair().verifying_key().to_bytes());
    let market_id = env.register(MarketContract, (config, setup_key));
    let market = MarketContractClient::new(&env, &market_id);
    let resolver = env.register(ResolverContract, (market_id.clone(),));
    market.set_resolver(&resolver);

    let user = Address::generate(&env);
    let shop = Address::generate(&env);
    let mint = StellarAssetClient::new(&env, &sac.address());
    mint.mint(&user, &(1_000 * UNIT));
    mint.mint(&shop, &STAKE);

    market.join(
        &shop,
        &String::from_str(&env, "Bodega Gabi"),
        &String::from_str(&env, "Rimac"),
        &RATE,
        &(METHOD_YAPE | METHOD_CASH),
        &BytesN::from_array(&env, &[7; 32]),
        &STAKE,
    );
    market.set_active(&shop, &true);

    Fx {
        credential: MockCredentialClient::new(&env, &credential_id),
        env,
        market,
        token,
        admin,
        user,
        shop,
        tw_fee,
    }
}

impl Fx {
    fn sell(&self, amount: i128) -> u32 {
        self.market.sell(
            &self.user,
            &self.shop,
            &amount,
            &0,
            &METHOD_YAPE,
            &Bytes::from_slice(&self.env, b"ciphertext"),
        )
    }
    fn later(&self, secs: u64) {
        let now = self.env.ledger().timestamp();
        self.env.ledger().set_timestamp(now + secs);
    }
    fn escrow(&self, id: u32) -> Address {
        self.market.order(&id).escrow.unwrap()
    }
    fn bal(&self, who: &Address) -> i128 {
        self.token.balance(who)
    }
    /// Contract balance must always equal the stakes (no order is Open).
    fn assert_refunded(&self, id: u32) {
        assert_eq!(self.market.order(&id).status, Status::Refunded);
        assert_eq!(self.bal(&self.user), 1_000 * UNIT + PENALTY);
        let m = self.market.merchant(&self.shop);
        assert_eq!((m.stake, m.locked, m.failed), (STAKE - FEE - PENALTY, 0, 1));
        assert_eq!(self.bal(&self.market.address), m.stake);
        assert_eq!(self.bal(&self.escrow(id)), 0);
        assert_eq!(self.bal(&self.tw_fee), FEE);
    }
    fn assert_completed(&self, id: u32) {
        assert_eq!(self.market.order(&id).status, Status::Completed);
        assert_eq!(self.bal(&self.shop), AMOUNT - FEE);
        assert_eq!(self.bal(&self.tw_fee), FEE);
        assert_eq!(self.bal(&self.escrow(id)), 0);
        let m = self.market.merchant(&self.shop);
        assert_eq!((m.stake, m.locked, m.completed), (STAKE, 0, 1));
    }
}

#[test]
fn sale_goes_through_a_trustless_work_escrow() {
    let f = setup();
    let id = f.sell(AMOUNT);
    assert_eq!(f.market.order(&id).pen, 3400);
    assert_eq!(f.bal(&f.market.address), STAKE + AMOUNT);

    f.market.accept(&id);
    assert_eq!(f.bal(&f.escrow(id)), AMOUNT);
    assert_eq!(f.bal(&f.market.address), STAKE);

    f.market.mark_paid(&id);
    f.market.confirm(&id);
    f.assert_completed(id);
}

#[test]
fn shop_silence_refunds_without_anyone_signing() {
    let f = setup();
    let id = f.sell(AMOUNT);
    f.market.accept(&id);
    f.later(901);
    // No signatures at all: the market's own authority must be enough.
    f.env.set_auths(&[]);
    f.market.expire(&id);
    f.assert_refunded(id);
}

#[test]
fn admin_can_refund_a_dispute() {
    let f = setup();
    let id = f.sell(AMOUNT);
    f.market.accept(&id);
    f.market.mark_paid(&id);
    f.market.dispute(&id);
    f.market.resolve(&id, &false);
    f.assert_refunded(id);
}

#[test]
fn admin_can_pay_the_shop_in_a_dispute() {
    let f = setup();
    let id = f.sell(AMOUNT);
    f.market.accept(&id);
    f.market.mark_paid(&id);
    f.later(3601);
    f.market.expire(&id);
    assert_eq!(f.market.order(&id).status, Status::Disputed);
    f.market.resolve(&id, &true);
    f.assert_completed(id);
}

#[test]
fn dispute_opened_directly_on_the_escrow_does_not_block() {
    let f = setup();
    let id = f.sell(AMOUNT);
    f.market.accept(&id);
    tw::Client::new(&f.env, &f.escrow(id)).dispute_escrow(&f.shop);
    f.market.confirm(&id);
    f.assert_completed(id);
}

#[test]
fn extra_tokens_in_the_escrow_do_not_block_a_refund() {
    let f = setup();
    let id = f.sell(AMOUNT);
    f.market.accept(&id);
    f.token.transfer(&f.user, &f.escrow(id), &1);
    f.market.give_up(&id);
    assert_eq!(f.market.order(&id).status, Status::Refunded);
    assert_eq!(f.bal(&f.escrow(id)), 0);
}

#[test]
fn unaccepted_orders_refund_in_full_and_free_the_daily_limit() {
    let f = setup();
    let a = f.sell(20 * UNIT);
    f.market.cancel(&a);
    let b = f.sell(20 * UNIT);
    f.market.reject(&b);
    let c = f.sell(20 * UNIT);
    f.later(601);
    f.market.expire(&c);
    assert_eq!(f.bal(&f.user), 1_000 * UNIT);
    assert_eq!(f.bal(&f.tw_fee), 0);
}

#[test]
fn credential_raises_the_limits() {
    let f = setup();
    let data = Bytes::new(&f.env);
    let over = f
        .market
        .try_sell(&f.user, &f.shop, &(21 * UNIT), &0, &METHOD_CASH, &data);
    assert_eq!(over, Err(Ok(Error::OrderLimit.into())));
    f.sell(20 * UNIT);
    let day = f
        .market
        .try_sell(&f.user, &f.shop, &(11 * UNIT), &0, &METHOD_CASH, &data);
    assert_eq!(day, Err(Ok(Error::DailyLimit.into())));

    f.credential.verify(&f.user);
    f.sell(100 * UNIT);
}

#[test]
fn user_is_protected_from_a_rate_change() {
    let f = setup();
    f.market.set_rate(&f.shop, &300);
    let got = f.market.try_sell(
        &f.user,
        &f.shop,
        &AMOUNT,
        &3400,
        &METHOD_YAPE,
        &Bytes::new(&f.env),
    );
    assert_eq!(got, Err(Ok(Error::RateTooLow.into())));
}

#[test]
fn locked_stake_cannot_be_withdrawn() {
    let f = setup();
    let id = f.sell(AMOUNT);
    f.market.accept(&id);
    assert!(f.market.try_withdraw_stake(&f.shop, &STAKE).is_err());
    f.market.withdraw_stake(&f.shop, &(STAKE - FEE - PENALTY));
    assert!(!f.market.merchant(&f.shop).active);
    // The order in progress can still be refunded with compensation.
    f.market.give_up(&id);
    assert_eq!(f.market.merchant(&f.shop).stake, 0);
}

#[test]
fn steps_respect_status_and_deadlines() {
    let f = setup();
    let id = f.sell(AMOUNT);
    assert!(f.market.try_mark_paid(&id).is_err());
    assert!(f.market.try_confirm(&id).is_err());
    assert!(f.market.try_expire(&id).is_err());
    f.later(601);
    assert!(f.market.try_accept(&id).is_err());
    f.market.expire(&id);
    assert!(f.market.try_expire(&id).is_err());
    assert!(f.market.try_resolve(&id, &true).is_err());
}

#[test]
fn inactive_shops_get_no_orders() {
    let f = setup();
    f.market.set_active(&f.shop, &false);
    let got = f.market.try_sell(
        &f.user,
        &f.shop,
        &AMOUNT,
        &0,
        &METHOD_YAPE,
        &Bytes::new(&f.env),
    );
    assert_eq!(got, Err(Ok(Error::MerchantNotActive.into())));
}

#[test]
fn accept_needs_only_the_shop_signature() {
    let f = setup();
    let id = f.sell(AMOUNT);
    f.env.mock_auths(&[MockAuth {
        address: &f.shop,
        invoke: &MockAuthInvoke {
            contract: &f.market.address,
            fn_name: "accept",
            args: (id,).into_val(&f.env),
            sub_invokes: &[],
        },
    }]);
    f.market.accept(&id);
    assert_eq!(f.bal(&f.escrow(id)), AMOUNT);
}

#[test]
fn a_penalized_shop_can_top_up_and_be_activated_again() {
    let f = setup();
    let id = f.sell(AMOUNT);
    f.market.accept(&id);
    f.market.withdraw_stake(&f.shop, &(STAKE - 50 * UNIT));
    f.market.give_up(&id);
    assert!(!f.market.merchant(&f.shop).active);
    assert!(f.market.try_set_active(&f.shop, &true).is_err());

    f.market.add_stake(&f.shop, &f.shop, &(FEE + PENALTY));
    f.market.set_active(&f.shop, &true);
    assert_eq!(f.market.merchant(&f.shop).stake, 50 * UNIT);
}

#[test]
fn the_admin_can_sponsor_a_shop_that_has_no_usdc() {
    let f = setup();
    let env = &f.env;
    let shop = Address::generate(env);
    let mint = StellarAssetClient::new(env, &f.token.address);
    mint.mint(&f.admin, &STAKE);
    f.market.join(
        &shop,
        &String::from_str(env, "Bodega nueva"),
        &String::from_str(env, "Comas"),
        &RATE,
        &METHOD_CASH,
        &BytesN::from_array(env, &[9; 32]),
        &0,
    );
    assert_eq!(f.market.merchants().len(), 2);
    assert!(f.market.try_set_active(&shop, &true).is_err());
    let stranger = Address::generate(env);
    assert!(f.market.try_add_stake(&stranger, &shop, &UNIT).is_err());

    f.market.add_stake(&f.admin, &shop, &STAKE);
    f.market.set_active(&shop, &true);
    assert_eq!(f.market.merchant(&shop).backer, f.admin);
    // The shop cannot mix its own money in, nor take the sponsor's.
    mint.mint(&shop, &UNIT);
    assert!(f.market.try_add_stake(&shop, &shop, &UNIT).is_err());

    let data = Bytes::new(env);
    let id = f
        .market
        .sell(&f.user, &shop, &AMOUNT, &0, &METHOD_CASH, &data);
    f.market.accept(&id);
    f.market.give_up(&id);
    // The sponsor paid for the failure and takes back the rest.
    f.market.withdraw_stake(&shop, &(STAKE - FEE - PENALTY));
    assert_eq!(f.bal(&f.admin), STAKE - FEE - PENALTY);
    assert_eq!(f.bal(&shop), UNIT);
}

impl Fx {
    fn disputed(&self) -> u32 {
        let id = self.sell(AMOUNT);
        self.market.accept(&id);
        self.market.mark_paid(&id);
        self.market.dispute(&id);
        id
    }
    fn name_arbiters(&self) -> [Address; 3] {
        let a = [(); 3].map(|_| Address::generate(&self.env));
        self.market
            .set_arbiters(&soroban_sdk::Vec::from_array(&self.env, a.clone()));
        a
    }
}

#[test]
fn two_matching_votes_settle_a_dispute() {
    let f = setup();
    let [a, b, _] = f.name_arbiters();
    let id = f.disputed();
    f.market.vote(&id, &a, &false);
    assert_eq!(f.market.order(&id).status, Status::Disputed);
    f.market.vote(&id, &b, &false);
    f.assert_refunded(id);
}

#[test]
fn a_split_vote_waits_for_the_third_arbiter() {
    let f = setup();
    let [a, b, c] = f.name_arbiters();
    let id = f.disputed();
    f.market.vote(&id, &a, &false);
    f.market.vote(&id, &b, &true);
    assert_eq!(f.market.order(&id).status, Status::Disputed);
    f.market.vote(&id, &c, &true);
    f.assert_completed(id);
    assert!(f.market.try_vote(&id, &a, &true).is_err());
}

#[test]
fn one_arbiter_cannot_vote_twice_into_a_majority() {
    let f = setup();
    let [a, _, _] = f.name_arbiters();
    let id = f.disputed();
    f.market.vote(&id, &a, &true);
    f.market.vote(&id, &a, &true);
    assert_eq!(f.market.order(&id).status, Status::Disputed);
    assert_eq!(f.market.votes(&id).len(), 1);
}

#[test]
fn once_named_only_the_arbiters_decide() {
    let f = setup();
    let id = f.disputed();
    let [a, b, c] = f.name_arbiters();
    assert!(f.market.try_resolve(&id, &true).is_err());
    assert!(f.market.try_vote(&id, &f.admin, &true).is_err());
    assert!(f.market.try_vote(&id, &f.user, &false).is_err());
    let again = soroban_sdk::Vec::from_array(&f.env, [a, b, c]);
    assert!(f.market.try_set_arbiters(&again).is_err());
}

#[test]
fn arbiters_must_be_three_different_accounts_other_than_the_admin() {
    let f = setup();
    let x = Address::generate(&f.env);
    let y = Address::generate(&f.env);
    for bad in [
        soroban_sdk::vec![&f.env, x.clone(), y.clone()],
        soroban_sdk::vec![&f.env, x.clone(), y.clone(), x.clone()],
        soroban_sdk::vec![&f.env, x.clone(), y.clone(), f.admin.clone()],
    ] {
        assert!(f.market.try_set_arbiters(&bad).is_err());
    }
    assert!(f.market.arbiters().is_empty());
}

