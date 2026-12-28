#![no_std]
//! Aterriza market: one circle of neighborhood shops (bodegas) that buy USDC for soles.
//!
//! A user picks a shop and sells it USDC. The shop pays soles by Yape or in cash,
//! off-chain, and the user confirms. While the shop is paying, the USDC sits in a
//! Trustless Work single-release escrow owned by this contract.
//!
//! ```text
//! Open ──accept──▶ Accepted ──mark_paid──▶ Paid ──confirm──▶ Completed
//!  │                  │                      │
//!  │ cancel/reject/   │ give_up / expire     │ dispute / expire
//!  ▼ expire           ▼                      ▼
//! Refunded         Refunded               Disputed ──resolve──▶ Completed | Refunded
//! ```
//!
//! The circle admin approves shops. Disputes are settled by two of three
//! arbiters once the admin names them, and by the admin until then. Either way an
//! order's funds can only go to that order's user or shop, never anywhere else.

mod tw;

#[cfg(test)]
mod test;

use soroban_sdk::{
    auth::{ContractContext, InvokerContractAuthEntry, SubContractInvocation},
    contract, contractclient, contracterror, contractevent, contractimpl, contracttype,
    panic_with_error, symbol_short, token, vec, Address, Bytes, BytesN, ContractExecutable, Env,
    IntoVal, Map, String, Vec,
};
use soroban_sdk::xdr::ToXdr;

/// Trustless Work keeps 0.3% of every release and dispute resolution.
const TW_FEE_BPS: i128 = 30;
const BPS: i128 = 10_000;
/// One whole USDC (7 decimals).
const UNIT: i128 = 10_000_000;
const DAY: u64 = 86_400;
const MAX_DETAILS: u32 = 256;
const MAX_MERCHANTS: u32 = 100;
const ARBITERS: u32 = 3;
/// Matching votes that settle a dispute.
const QUORUM: u32 = 2;
const TTL_MIN: u32 = 30 * 17_280;
const TTL_MAX: u32 = 120 * 17_280;

pub const METHOD_YAPE: u32 = 1;
pub const METHOD_CASH: u32 = 2;

/// Contract that knows whether an account proved it is a unique person (level 1).
#[contractclient(name = "CredentialClient")]
pub trait Credential {
    fn level(env: Env, account: Address) -> u32;
    fn set_issuer(env: Env, new_issuer: Address);
}

#[contractclient(name = "ResolverClient")]
pub trait Resolver {
    fn resolve(env: Env, escrow: Address, to: Address, amount: i128, tw_fee: Address);
}

#[contracterror]
#[derive(Copy, Clone, Debug, PartialEq)]
#[repr(u32)]
pub enum Error {
    ResolverNotSet = 1,
    ResolverAlreadySet = 2,
    InvalidAmount = 3,
    InvalidMethod = 4,
    DetailsTooLong = 5,
    MerchantNotFound = 6,
    MerchantExists = 7,
    MerchantNotActive = 8,
    OwnOrder = 9,
    RateTooLow = 10,
    OrderLimit = 11,
    DailyLimit = 12,
    OrderNotFound = 13,
    WrongStatus = 14,
    DeadlinePassed = 15,
    DeadlineNotReached = 16,
    NotEnoughStake = 17,
    NotAllowedToStake = 18,
    CircleFull = 19,
    SetupUsed = 20,
    ArbitersSet = 21,
    InvalidArbiters = 22,
    NotArbiter = 23,
    PartyToOrder = 24,
    ArbitersDecide = 25,
}

#[contracttype]
#[derive(Clone)]
pub struct Config {
    pub admin: Address,
    /// USDC token contract.
    pub token: Address,
    /// Wasm hash of the Trustless Work single-release escrow.
    pub tw_wasm_hash: BytesN<32>,
    /// Account that receives the Trustless Work fee.
    pub tw_fee: Address,
    /// ZK credential contract.
    pub credential: Address,
    pub min_stake: i128,
    /// Extra compensation a shop owes when it fails an order, on top of the fee.
    pub penalty_bps: u32,
    /// Per-order and per-day maximums for level 0 (no credential) and level 1.
    pub order_max_basic: i128,
    pub day_max_basic: i128,
    pub order_max_verified: i128,
    pub day_max_verified: i128,
    pub accept_secs: u64,
    pub pay_secs: u64,
    pub confirm_secs: u64,
}

#[contracttype]
#[derive(Clone)]
pub struct Merchant {
    pub name: String,
    pub area: String,
    /// Soles céntimos the shop pays for 1 USDC.
    pub rate: u32,
    /// Bitmask of METHOD_YAPE and METHOD_CASH.
    pub methods: u32,
    /// X25519 public key users encrypt their payment details to.
    pub box_key: BytesN<32>,
    /// Set by the circle admin.
    pub active: bool,
    pub stake: i128,
    /// Who put up the stake and gets it back: the shop itself, or the circle
    /// admin sponsoring it.
    pub backer: Address,
    /// Part of the stake reserved by orders in progress.
    pub locked: i128,
    pub completed: u32,
    pub failed: u32,
}

#[contracttype]
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Status {
    Open,
    Accepted,
    Paid,
    Disputed,
    Completed,
    Refunded,
}

#[contracttype]
#[derive(Clone)]
pub struct Order {
    pub user: Address,
    pub merchant: Address,
    pub amount: i128,
    /// Soles céntimos the shop must pay.
    pub pen: i128,
    pub method: u32,
    /// Encrypted to the shop's `box_key` (for example the Yape number).
    pub details: Bytes,
    pub status: Status,
    /// When the current step times out.
    pub deadline: u64,
    pub day: u64,
    /// Trustless Work escrow, from acceptance on.
    pub escrow: Option<Address>,
}

#[contracttype]
enum Key {
    Config,
    Resolver,
    Count,
    Merchant(Address),
    Order(u32),
    Spent(Address, u64),
    Merchants,
    SetupKey,
    Arbiters,
    Votes(u32),
}

#[contractevent]
pub struct OrderChanged {
    #[topic]
    pub id: u32,
    pub status: Status,
}

#[contract]
pub struct MarketContract;

#[contractimpl]
impl MarketContract {
    /// `setup_key` is the public half of the key in the organizer's one-time
    /// activation link.
    pub fn __constructor(env: Env, config: Config, setup_key: BytesN<32>) {
        env.storage().instance().set(&Key::Config, &config);
        env.storage().instance().set(&Key::SetupKey, &setup_key);
    }

    /// Make `admin` the circle admin and credential issuer, once, from the app.
    /// `signature` is made with the link's key over `activation_message(admin)`,
    /// so someone watching the network cannot put their own address instead.
    /// The credential's issuer must be this market for the call to succeed.
    pub fn activate(env: Env, admin: Address, signature: BytesN<64>) {
        admin.require_auth();
        let Some(key) = env.storage().instance().get::<_, BytesN<32>>(&Key::SetupKey) else {
            panic_with_error!(&env, Error::SetupUsed);
        };
        let message = Self::activation_message(env.clone(), admin.clone());
        env.crypto().ed25519_verify(&key, &message, &signature);
        env.storage().instance().remove(&Key::SetupKey);

        let mut c = config(&env);
        c.admin = admin.clone();
        env.storage().instance().set(&Key::Config, &c);
        env.storage().instance().extend_ttl(TTL_MIN, TTL_MAX);
        CredentialClient::new(&env, &c.credential).set_issuer(&admin);
    }

    /// Whether the activation link can still be used.
    pub fn setup_open(env: Env) -> bool {
        env.storage().instance().has(&Key::SetupKey)
    }

    pub fn activation_message(env: Env, admin: Address) -> Bytes {
        let mut message = Bytes::from_slice(&env, b"aterriza:organizer:v1");
        message.append(&env.current_contract_address().to_xdr(&env));
        message.append(&admin.to_xdr(&env));
        message
    }

    /// One-time link to the resolver, which is deployed with this market's address.
    pub fn set_resolver(env: Env, resolver: Address) {
        config(&env).admin.require_auth();
        if env.storage().instance().has(&Key::Resolver) {
            panic_with_error!(&env, Error::ResolverAlreadySet);
        }
        env.storage().instance().set(&Key::Resolver, &resolver);
    }

    // ------------------------------------------------------------------ shops

    /// Hand the circle to another admin.
    pub fn set_admin(env: Env, admin: Address) {
        let mut c = config(&env);
        c.admin.require_auth();
        c.admin = admin;
        env.storage().instance().set(&Key::Config, &c);
    }

    /// Name the three accounts that settle disputes, once. After this the admin
    /// can no longer decide a dispute alone or replace them.
    pub fn set_arbiters(env: Env, arbiters: Vec<Address>) {
        let c = config(&env);
        c.admin.require_auth();
        if env.storage().instance().has(&Key::Arbiters) {
            panic_with_error!(&env, Error::ArbitersSet);
        }
        if arbiters.len() != ARBITERS {
            panic_with_error!(&env, Error::InvalidArbiters);
        }
        for (i, a) in arbiters.iter().enumerate() {
            if a == c.admin || arbiters.first_index_of(&a) != Some(i as u32) {
                panic_with_error!(&env, Error::InvalidArbiters);
            }
        }
        env.storage().instance().set(&Key::Arbiters, &arbiters);
        env.storage().instance().extend_ttl(TTL_MIN, TTL_MAX);
    }

    /// Apply to the circle. The stake can be zero here and come later, from the
    /// shop or from a sponsor. The admin still has to approve.
    pub fn join(
        env: Env,
        merchant: Address,
        name: String,
        area: String,
        rate: u32,
        methods: u32,
        box_key: BytesN<32>,
        stake: i128,
    ) {
        merchant.require_auth();
        let c = config(&env);
        if env
            .storage()
            .persistent()
            .has(&Key::Merchant(merchant.clone()))
        {
            panic_with_error!(&env, Error::MerchantExists);
        }
        if stake < 0 {
            panic_with_error!(&env, Error::InvalidAmount);
        }
        if methods == 0 || methods > (METHOD_YAPE | METHOD_CASH) || rate == 0 {
            panic_with_error!(&env, Error::InvalidMethod);
        }
        let key = Key::Merchants;
        let mut all: Vec<Address> = env.storage().instance().get(&key).unwrap_or(Vec::new(&env));
        if all.len() >= MAX_MERCHANTS {
            panic_with_error!(&env, Error::CircleFull);
        }
        all.push_back(merchant.clone());
        env.storage().instance().set(&key, &all);
        env.storage().instance().extend_ttl(TTL_MIN, TTL_MAX);
        if stake > 0 {
            token::Client::new(&env, &c.token).transfer(
                &merchant,
                env.current_contract_address(),
                &stake,
            );
        }
        let m = Merchant {
            name,
            area,
            rate,
            methods,
            box_key,
            active: false,
            stake,
            backer: merchant.clone(),
            locked: 0,
            completed: 0,
            failed: 0,
        };
        save_merchant(&env, &merchant, &m);
    }

    /// Only a shop with at least the minimum stake can be activated.
    pub fn set_active(env: Env, merchant: Address, active: bool) {
        let c = config(&env);
        c.admin.require_auth();
        let mut m = load_merchant(&env, &merchant);
        if active && m.stake < c.min_stake {
            panic_with_error!(&env, Error::NotEnoughStake);
        }
        m.active = active;
        save_merchant(&env, &merchant, &m);
    }

    pub fn set_rate(env: Env, merchant: Address, rate: u32) {
        merchant.require_auth();
        if rate == 0 {
            panic_with_error!(&env, Error::InvalidAmount);
        }
        let mut m = load_merchant(&env, &merchant);
        m.rate = rate;
        save_merchant(&env, &merchant, &m);
    }

    /// Put stake behind a shop: the shop itself, or the circle admin sponsoring
    /// it. The stake has a single owner; it can change only once it is empty. A
    /// shop that was deactivated still needs the admin to activate it again.
    pub fn add_stake(env: Env, funder: Address, merchant: Address, amount: i128) {
        funder.require_auth();
        let c = config(&env);
        if amount <= 0 {
            panic_with_error!(&env, Error::InvalidAmount);
        }
        let mut m = load_merchant(&env, &merchant);
        if funder != merchant && funder != c.admin {
            panic_with_error!(&env, Error::NotAllowedToStake);
        }
        if m.stake > 0 && funder != m.backer {
            panic_with_error!(&env, Error::NotAllowedToStake);
        }
        token::Client::new(&env, &c.token).transfer(
            &funder,
            env.current_contract_address(),
            &amount,
        );
        m.stake += amount;
        m.backer = funder;
        save_merchant(&env, &merchant, &m);
    }

    /// The stake's owner takes back what no order in progress is holding.
    pub fn withdraw_stake(env: Env, merchant: Address, amount: i128) {
        let c = config(&env);
        let mut m = load_merchant(&env, &merchant);
        m.backer.require_auth();
        if amount <= 0 || amount > m.stake - m.locked {
            panic_with_error!(&env, Error::NotEnoughStake);
        }
        m.stake -= amount;
        if m.stake < c.min_stake {
            m.active = false;
        }
        save_merchant(&env, &merchant, &m);
        token::Client::new(&env, &c.token).transfer(
            &env.current_contract_address(),
            &m.backer,
            &amount,
        );
    }

    /// Replace the key users encrypt their details to (new phone, new browser).
    pub fn set_box_key(env: Env, merchant: Address, box_key: BytesN<32>) {
        merchant.require_auth();
        let mut m = load_merchant(&env, &merchant);
        m.box_key = box_key;
        save_merchant(&env, &merchant, &m);
    }

    // ----------------------------------------------------------------- orders

    /// Sell `amount` USDC to a shop for at least `min_pen` céntimos.
    pub fn sell(
        env: Env,
        user: Address,
        merchant: Address,
        amount: i128,
        min_pen: i128,
        method: u32,
        details: Bytes,
    ) -> u32 {
        user.require_auth();
        let c = config(&env);
        // Without a resolver an accepted order could never be refunded.
        resolver(&env);
        let m = load_merchant(&env, &merchant);
        if !m.active {
            panic_with_error!(&env, Error::MerchantNotActive);
        }
        if user == merchant {
            panic_with_error!(&env, Error::OwnOrder);
        }
        if (method != METHOD_YAPE && method != METHOD_CASH) || m.methods & method == 0 {
            panic_with_error!(&env, Error::InvalidMethod);
        }
        if details.len() > MAX_DETAILS {
            panic_with_error!(&env, Error::DetailsTooLong);
        }

        let verified = CredentialClient::new(&env, &c.credential).level(&user) > 0;
        let (order_max, day_max) = if verified {
            (c.order_max_verified, c.day_max_verified)
        } else {
            (c.order_max_basic, c.day_max_basic)
        };
        if amount <= 0 {
            panic_with_error!(&env, Error::InvalidAmount);
        }
        if amount > order_max {
            panic_with_error!(&env, Error::OrderLimit);
        }
        let pen = amount * m.rate as i128 / UNIT;
        if pen <= 0 {
            panic_with_error!(&env, Error::InvalidAmount);
        }
        if pen < min_pen {
            panic_with_error!(&env, Error::RateTooLow);
        }

        let now = env.ledger().timestamp();
        let day = now / DAY;
        let spent_key = Key::Spent(user.clone(), day);
        let spent: i128 = env.storage().temporary().get(&spent_key).unwrap_or(0);
        if spent + amount > day_max {
            panic_with_error!(&env, Error::DailyLimit);
        }
        env.storage().temporary().set(&spent_key, &(spent + amount));
        env.storage()
            .temporary()
            .extend_ttl(&spent_key, 2 * 17_280, 2 * 17_280);

        token::Client::new(&env, &c.token).transfer(&user, env.current_contract_address(), &amount);

        let id: u32 = env.storage().instance().get(&Key::Count).unwrap_or(0) + 1;
        env.storage().instance().set(&Key::Count, &id);
        env.storage().instance().extend_ttl(TTL_MIN, TTL_MAX);
        let order = Order {
            user,
            merchant,
            amount,
            pen,
            method,
            details,
            status: Status::Open,
            deadline: now + c.accept_secs,
            day,
            escrow: None,
        };
        save_order(&env, id, &order);
        id
    }

    /// The shop takes the order: the USDC moves into a new Trustless Work escrow.
    pub fn accept(env: Env, id: u32) {
        let mut o = load_order(&env, id);
        o.merchant.require_auth();
        require_status(&env, &o, Status::Open);
        require_in_time(&env, &o);
        let c = config(&env);

        let mut m = load_merchant(&env, &o.merchant);
        if !m.active {
            panic_with_error!(&env, Error::MerchantNotActive);
        }
        let reserve = compensation(&c, o.amount);
        if m.stake - m.locked < reserve {
            panic_with_error!(&env, Error::NotEnoughStake);
        }
        m.locked += reserve;
        save_merchant(&env, &o.merchant, &m);

        o.escrow = Some(open_escrow(&env, &c, id, &o));
        o.status = Status::Accepted;
        o.deadline = env.ledger().timestamp() + c.pay_secs;
        save_order(&env, id, &o);
    }

    /// The user takes the order back before any shop accepted it.
    pub fn cancel(env: Env, id: u32) {
        let o = load_order(&env, id);
        o.user.require_auth();
        require_status(&env, &o, Status::Open);
        refund_open(&env, id, o);
    }

    /// The shop declines an order it has not accepted.
    pub fn reject(env: Env, id: u32) {
        let o = load_order(&env, id);
        o.merchant.require_auth();
        require_status(&env, &o, Status::Open);
        refund_open(&env, id, o);
    }

    /// The shop says it already paid the soles.
    pub fn mark_paid(env: Env, id: u32) {
        let mut o = load_order(&env, id);
        o.merchant.require_auth();
        require_status(&env, &o, Status::Accepted);
        require_in_time(&env, &o);
        o.status = Status::Paid;
        o.deadline = env.ledger().timestamp() + config(&env).confirm_secs;
        save_order(&env, id, &o);
    }

    /// The user got the soles: release the escrow to the shop.
    pub fn confirm(env: Env, id: u32) {
        let o = load_order(&env, id);
        o.user.require_auth();
        if o.status != Status::Accepted && o.status != Status::Paid && o.status != Status::Disputed
        {
            panic_with_error!(&env, Error::WrongStatus);
        }
        pay_merchant(&env, id, o);
    }

    /// The shop accepted but cannot pay: refund the user, with compensation.
    pub fn give_up(env: Env, id: u32) {
        let o = load_order(&env, id);
        o.merchant.require_auth();
        if o.status != Status::Accepted && o.status != Status::Paid && o.status != Status::Disputed
        {
            panic_with_error!(&env, Error::WrongStatus);
        }
        refund_escrowed(&env, id, o);
    }

    /// The user says the soles did not arrive.
    pub fn dispute(env: Env, id: u32) {
        let mut o = load_order(&env, id);
        o.user.require_auth();
        require_status(&env, &o, Status::Paid);
        o.status = Status::Disputed;
        save_order(&env, id, &o);
    }

    /// Anyone can move an order whose current step ran out of time.
    ///
    /// Silence before payment refunds the user. After the shop says it paid,
    /// silence is not proof either way, so the circle admin decides.
    pub fn expire(env: Env, id: u32) {
        let mut o = load_order(&env, id);
        if env.ledger().timestamp() <= o.deadline {
            panic_with_error!(&env, Error::DeadlineNotReached);
        }
        match o.status {
            Status::Open => refund_open(&env, id, o),
            Status::Accepted => refund_escrowed(&env, id, o),
            Status::Paid => {
                o.status = Status::Disputed;
                save_order(&env, id, &o);
            }
            _ => panic_with_error!(&env, Error::WrongStatus),
        }
    }

    /// Circle admin decision on a disputed order, while there are no arbiters.
    pub fn resolve(env: Env, id: u32, pay_shop: bool) {
        config(&env).admin.require_auth();
        if env.storage().instance().has(&Key::Arbiters) {
            panic_with_error!(&env, Error::ArbitersDecide);
        }
        let o = load_order(&env, id);
        require_status(&env, &o, Status::Disputed);
        settle(&env, id, o, pay_shop);
    }

    /// An arbiter's decision on a disputed order. It can be changed until a
    /// second arbiter agrees, which settles the order.
    pub fn vote(env: Env, id: u32, arbiter: Address, pay_shop: bool) {
        arbiter.require_auth();
        if !Self::arbiters(env.clone()).contains(&arbiter) {
            panic_with_error!(&env, Error::NotArbiter);
        }
        let o = load_order(&env, id);
        require_status(&env, &o, Status::Disputed);
        if arbiter == o.user || arbiter == o.merchant {
            panic_with_error!(&env, Error::PartyToOrder);
        }
        let mut votes = Self::votes(env.clone(), id);
        votes.set(arbiter, pay_shop);
        let key = Key::Votes(id);
        env.storage().persistent().set(&key, &votes);
        env.storage()
            .persistent()
            .extend_ttl(&key, TTL_MIN, TTL_MAX);
        let agree = votes.values().iter().filter(|v| *v == pay_shop).count() as u32;
        if agree >= QUORUM {
            settle(&env, id, o, pay_shop);
        }
    }

    /// Empty until the admin names the arbiters.
    pub fn arbiters(env: Env) -> Vec<Address> {
        env.storage()
            .instance()
            .get(&Key::Arbiters)
            .unwrap_or(Vec::new(&env))
    }

    /// Each arbiter's decision so far: `true` pays the shop.
    pub fn votes(env: Env, id: u32) -> Map<Address, bool> {
        env.storage()
            .persistent()
            .get(&Key::Votes(id))
            .unwrap_or(Map::new(&env))
    }

    // ------------------------------------------------------------------ reads

    pub fn config(env: Env) -> Config {
        config(&env)
    }

    pub fn merchant(env: Env, merchant: Address) -> Merchant {
        load_merchant(&env, &merchant)
    }

    /// Every shop that applied to the circle.
    pub fn merchants(env: Env) -> Vec<Address> {
        env.storage()
            .instance()
            .get(&Key::Merchants)
            .unwrap_or(Vec::new(&env))
    }

    pub fn order(env: Env, id: u32) -> Order {
        load_order(&env, id)
    }

    pub fn order_count(env: Env) -> u32 {
        env.storage().instance().get(&Key::Count).unwrap_or(0)
    }
}

// --------------------------------------------------------------------- escrow

fn open_escrow(env: &Env, c: &Config, id: u32, o: &Order) -> Address {
    let me = env.current_contract_address();
    let mut salt = [0u8; 32];
    salt[28..].copy_from_slice(&id.to_be_bytes());
    let escrow = env
        .deployer()
        .with_current_contract(BytesN::from_array(env, &salt))
        .deploy_contract(ContractExecutable::Wasm(c.tw_wasm_hash.clone()), ());

    let text = |s: &str| String::from_str(env, s);
    let props = tw::Escrow {
        engagement_id: order_ref(env, id),
        title: text("Aterriza order"),
        description: text("USDC held while the shop pays soles"),
        roles: tw::Roles {
            approver: me.clone(),
            service_provider: me.clone(),
            platform: me.clone(),
            release_signer: me.clone(),
            dispute_resolver: resolver(env),
            receiver: o.merchant.clone(),
        },
        amount: o.amount,
        platform_fee: 0,
        milestones: vec![
            env,
            tw::Milestone {
                description: text("soles delivered to the user"),
                status: text("pending"),
                evidence: text(""),
                approved: false,
            },
        ],
        flags: tw::Flags {
            disputed: false,
            released: false,
            resolved: false,
        },
        trustline: tw::Trustline {
            address: c.token.clone(),
        },
        receiver_memo: 0,
    };
    let client = tw::Client::new(env, &escrow);
    let stored = client.initialize_escrow(&props);

    // fund_escrow moves our tokens from inside the escrow: authorize that call.
    env.authorize_as_current_contract(vec![
        env,
        InvokerContractAuthEntry::Contract(SubContractInvocation {
            context: ContractContext {
                contract: c.token.clone(),
                fn_name: symbol_short!("transfer"),
                args: (me.clone(), escrow.clone(), o.amount).into_val(env),
            },
            sub_invocations: vec![env],
        }),
    ]);
    client.fund_escrow(&me, &stored, &o.amount);
    escrow
}

/// Send the whole escrow balance to `to` through the dispute path.
fn resolve_escrow(env: &Env, c: &Config, escrow: &Address, to: &Address) {
    let client = tw::Client::new(env, escrow);
    // The shop is the escrow's receiver and may have opened the dispute itself.
    if !client.get_escrow().flags.disputed {
        client.dispute_escrow(&env.current_contract_address());
    }
    let balance = token::Client::new(env, &c.token).balance(escrow);
    ResolverClient::new(env, &resolver(env)).resolve(escrow, to, &balance, &c.tw_fee);
}

fn settle(env: &Env, id: u32, o: Order, pay_shop: bool) {
    if pay_shop {
        pay_merchant(env, id, o);
    } else {
        refund_escrowed(env, id, o);
    }
}

fn pay_merchant(env: &Env, id: u32, mut o: Order) {
    let c = config(env);
    let me = env.current_contract_address();
    let escrow = o.escrow.clone().unwrap();
    let client = tw::Client::new(env, &escrow);
    if client.get_escrow().flags.disputed {
        resolve_escrow(env, &c, &escrow, &o.merchant);
    } else {
        client.approve_milestone(&0, &me);
        client.release_funds(&me, &c.tw_fee);
    }

    let mut m = load_merchant(env, &o.merchant);
    m.locked -= compensation(&c, o.amount);
    m.completed += 1;
    save_merchant(env, &o.merchant, &m);
    o.status = Status::Completed;
    save_order(env, id, &o);
}

/// Refund an accepted order. The shop's stake covers the Trustless Work fee and
/// the penalty, so the user never gets back less than they put in.
fn refund_escrowed(env: &Env, id: u32, mut o: Order) {
    let c = config(env);
    let escrow = o.escrow.clone().unwrap();
    resolve_escrow(env, &c, &escrow, &o.user);

    let comp = compensation(&c, o.amount);
    let mut m = load_merchant(env, &o.merchant);
    m.locked -= comp;
    m.stake -= comp;
    m.failed += 1;
    if m.stake < c.min_stake {
        m.active = false;
    }
    save_merchant(env, &o.merchant, &m);
    token::Client::new(env, &c.token).transfer(&env.current_contract_address(), &o.user, &comp);

    release_quota(env, &o);
    o.status = Status::Refunded;
    save_order(env, id, &o);
}

fn refund_open(env: &Env, id: u32, mut o: Order) {
    let c = config(env);
    token::Client::new(env, &c.token).transfer(&env.current_contract_address(), &o.user, &o.amount);
    release_quota(env, &o);
    o.status = Status::Refunded;
    save_order(env, id, &o);
}

// -------------------------------------------------------------------- helpers

/// What a failed order costs the shop: the fee the user would lose plus the penalty.
fn compensation(c: &Config, amount: i128) -> i128 {
    amount * TW_FEE_BPS / BPS + amount * c.penalty_bps as i128 / BPS
}

fn release_quota(env: &Env, o: &Order) {
    let key = Key::Spent(o.user.clone(), o.day);
    if let Some(spent) = env.storage().temporary().get::<_, i128>(&key) {
        env.storage()
            .temporary()
            .set(&key, &(spent - o.amount).max(0));
    }
}

/// "order-<id>"
fn order_ref(env: &Env, id: u32) -> String {
    let mut buf = *b"order-0000000000";
    let mut n = id;
    for slot in buf[6..].iter_mut().rev() {
        *slot = b'0' + (n % 10) as u8;
        n /= 10;
    }
    String::from_bytes(env, &buf)
}

fn config(env: &Env) -> Config {
    env.storage().instance().get(&Key::Config).unwrap()
}

fn resolver(env: &Env) -> Address {
    match env.storage().instance().get(&Key::Resolver) {
        Some(a) => a,
        None => panic_with_error!(env, Error::ResolverNotSet),
    }
}

fn require_status(env: &Env, o: &Order, status: Status) {
    if o.status != status {
        panic_with_error!(env, Error::WrongStatus);
    }
}

fn require_in_time(env: &Env, o: &Order) {
    if env.ledger().timestamp() > o.deadline {
        panic_with_error!(env, Error::DeadlinePassed);
    }
}

fn load_merchant(env: &Env, merchant: &Address) -> Merchant {
    match env
        .storage()
        .persistent()
        .get(&Key::Merchant(merchant.clone()))
    {
        Some(m) => m,
        None => panic_with_error!(env, Error::MerchantNotFound),
    }
}

fn save_merchant(env: &Env, merchant: &Address, m: &Merchant) {
    let key = Key::Merchant(merchant.clone());
    env.storage().persistent().set(&key, m);
    env.storage()
        .persistent()
        .extend_ttl(&key, TTL_MIN, TTL_MAX);
}

fn load_order(env: &Env, id: u32) -> Order {
    match env.storage().persistent().get(&Key::Order(id)) {
        Some(o) => o,
        None => panic_with_error!(env, Error::OrderNotFound),
    }
}

fn save_order(env: &Env, id: u32, o: &Order) {
    let key = Key::Order(id);
    env.storage().persistent().set(&key, o);
    env.storage()
        .persistent()
        .extend_ttl(&key, TTL_MIN, TTL_MAX);
    OrderChanged {
        id,
        status: o.status,
    }
    .publish(env);
}
