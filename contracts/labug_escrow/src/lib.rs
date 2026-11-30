#![no_std]

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, token, Address, BytesN,
    Env, IntoVal, Symbol, Vec,
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum EscrowError {
    AlreadyInitialized = 1,
    NotInitialized = 2,
    OrderAlreadyExists = 3,
    OrderNotFound = 4,
    InvalidAmount = 5,
    InvalidToken = 6,
    InvalidDeadline = 7,
    InvalidParties = 8,
    InvalidState = 9,
    EvidenceMismatch = 10,
    EvidenceNotRegistered = 11,
    DisputeWindowActive = 12,
    DisputeWindowExpired = 13,
    DeadlineNotReached = 14,
}

#[contracttype]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum OrderStatus {
    Funded = 1,
    EvidenceSubmitted = 2,
    Disputed = 3,
    Settled = 4,
    Refunded = 5,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct EscrowConfig {
    pub admin: Address,
    pub registry: Address,
    pub allowed_token: Address,
    pub dispute_window_secs: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RepairOrder {
    pub order_id: BytesN<32>,
    pub developer: Address,
    pub provider: Address,
    pub token: Address,
    pub amount: i128,
    pub scan_id_hash: BytesN<32>,
    pub bug_id_hash: BytesN<32>,
    pub repo_id: BytesN<32>,
    pub base_commit: BytesN<20>,
    pub repro_hash: BytesN<32>,
    pub deadline: u64,
    pub evidence_proof_hash: Option<BytesN<32>>,
    pub patch_hash: Option<BytesN<32>>,
    pub submitted_at: u64,
    pub status: OrderStatus,
}

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Config,
    Order(BytesN<32>),
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct OrderFundedEvent {
    #[topic]
    pub order_id: BytesN<32>,
    pub developer: Address,
    pub provider: Address,
    pub amount: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct EvidenceSubmittedEvent {
    #[topic]
    pub order_id: BytesN<32>,
    pub proof_hash: BytesN<32>,
    pub patch_hash: BytesN<32>,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct OrderSettledEvent {
    #[topic]
    pub order_id: BytesN<32>,
    pub provider: Address,
    pub amount: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct OrderDisputedEvent {
    #[topic]
    pub order_id: BytesN<32>,
    pub developer: Address,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct OrderRefundedEvent {
    #[topic]
    pub order_id: BytesN<32>,
    pub developer: Address,
    pub amount: i128,
}

#[contract]
pub struct LabugEscrow;

const TTL_THRESHOLD_LEDGERS: u32 = 17_280; // ~1 day
const TTL_EXTEND_LEDGERS: u32 = 518_400; // ~30 days

fn read_config(env: &Env) -> Result<EscrowConfig, EscrowError> {
    let config = env
        .storage()
        .instance()
        .get(&DataKey::Config)
        .ok_or(EscrowError::NotInitialized)?;
    env.storage()
        .instance()
        .extend_ttl(TTL_THRESHOLD_LEDGERS, TTL_EXTEND_LEDGERS);
    Ok(config)
}

fn read_order(env: &Env, order_id: &BytesN<32>) -> Result<RepairOrder, EscrowError> {
    let key = DataKey::Order(order_id.clone());
    let order = env
        .storage()
        .persistent()
        .get(&key)
        .ok_or(EscrowError::OrderNotFound)?;
    env.storage()
        .persistent()
        .extend_ttl(&key, TTL_THRESHOLD_LEDGERS, TTL_EXTEND_LEDGERS);
    Ok(order)
}

fn write_order(env: &Env, order: &RepairOrder) {
    let key = DataKey::Order(order.order_id.clone());
    env.storage().persistent().set(&key, order);
    env.storage()
        .persistent()
        .extend_ttl(&key, TTL_THRESHOLD_LEDGERS, TTL_EXTEND_LEDGERS);
}

#[contractimpl]
impl LabugEscrow {
    pub fn constructor(
        env: Env,
        admin: Address,
        registry: Address,
        allowed_token: Address,
        dispute_window_secs: u64,
    ) -> Result<(), EscrowError> {
        if env.storage().instance().has(&DataKey::Config) {
            return Err(EscrowError::AlreadyInitialized);
        }
        let config = EscrowConfig {
            admin,
            registry,
            allowed_token,
            dispute_window_secs,
        };
        env.storage().instance().set(&DataKey::Config, &config);
        Ok(())
    }

    #[allow(clippy::too_many_arguments)]
    pub fn create_and_fund(
        env: Env,
        order_id: BytesN<32>,
        developer: Address,
        provider: Address,
        token: Address,
        amount: i128,
        scan_id_hash: BytesN<32>,
        bug_id_hash: BytesN<32>,
        repo_id: BytesN<32>,
        base_commit: BytesN<20>,
        repro_hash: BytesN<32>,
        deadline: u64,
    ) -> Result<(), EscrowError> {
        developer.require_auth();

        let config = read_config(&env)?;
        if amount <= 0 {
            return Err(EscrowError::InvalidAmount);
        }
        if token != config.allowed_token {
            return Err(EscrowError::InvalidToken);
        }
        if developer == provider {
            return Err(EscrowError::InvalidParties);
        }
        if deadline <= env.ledger().timestamp() {
            return Err(EscrowError::InvalidDeadline);
        }
        let key = DataKey::Order(order_id.clone());
        if env.storage().persistent().has(&key) {
            return Err(EscrowError::OrderAlreadyExists);
        }

        let token_client = token::Client::new(&env, &token);
        token_client.transfer(&developer, &env.current_contract_address(), &amount);

        let order = RepairOrder {
            order_id: order_id.clone(),
            developer: developer.clone(),
            provider: provider.clone(),
            token,
            amount,
            scan_id_hash,
            bug_id_hash,
            repo_id,
            base_commit,
            repro_hash,
            deadline,
            evidence_proof_hash: None,
            patch_hash: None,
            submitted_at: 0,
            status: OrderStatus::Funded,
        };
        write_order(&env, &order);
        OrderFundedEvent {
            order_id,
            developer,
            provider,
            amount,
        }
        .publish(&env);
        Ok(())
    }

    pub fn submit_evidence(
        env: Env,
        order_id: BytesN<32>,
        proof_hash: BytesN<32>,
        patch_hash: BytesN<32>,
        repro_hash: BytesN<32>,
        repo_id: BytesN<32>,
        base_commit: BytesN<20>,
    ) -> Result<(), EscrowError> {
        let config = read_config(&env)?;
        let mut order = read_order(&env, &order_id)?;
        order.provider.require_auth();

        if order.status != OrderStatus::Funded {
            return Err(EscrowError::InvalidState);
        }
        if env.ledger().timestamp() > order.deadline {
            return Err(EscrowError::InvalidDeadline);
        }
        if order.repro_hash != repro_hash
            || order.repo_id != repo_id
            || order.base_commit != base_commit
        {
            return Err(EscrowError::EvidenceMismatch);
        }

        let args = Vec::from_array(
            &env,
            [
                proof_hash.clone().into_val(&env),
                repo_id.into_val(&env),
                base_commit.into_val(&env),
            ],
        );
        let registered = env.invoke_contract::<bool>(
            &config.registry,
            &Symbol::new(&env, "verify"),
            args,
        );
        if !registered {
            return Err(EscrowError::EvidenceNotRegistered);
        }

        order.evidence_proof_hash = Some(proof_hash.clone());
        order.patch_hash = Some(patch_hash.clone());
        order.submitted_at = env.ledger().timestamp();
        order.status = OrderStatus::EvidenceSubmitted;
        write_order(&env, &order);

        EvidenceSubmittedEvent {
            order_id,
            proof_hash,
            patch_hash,
        }
        .publish(&env);
        Ok(())
    }

    pub fn accept_and_settle(env: Env, order_id: BytesN<32>) -> Result<(), EscrowError> {
        let mut order = read_order(&env, &order_id)?;
        order.developer.require_auth();

        if order.status != OrderStatus::EvidenceSubmitted {
            return Err(EscrowError::InvalidState);
        }

        let token_client = token::Client::new(&env, &order.token);
        token_client.transfer(
            &env.current_contract_address(),
            &order.provider,
            &order.amount,
        );

        order.status = OrderStatus::Settled;
        write_order(&env, &order);
        OrderSettledEvent {
            order_id,
            provider: order.provider,
            amount: order.amount,
        }
        .publish(&env);
        Ok(())
    }

    pub fn settle_after_window(env: Env, order_id: BytesN<32>) -> Result<(), EscrowError> {
        let config = read_config(&env)?;
        let mut order = read_order(&env, &order_id)?;
        order.provider.require_auth();

        if order.status != OrderStatus::EvidenceSubmitted {
            return Err(EscrowError::InvalidState);
        }
        let window_end = order
            .submitted_at
            .saturating_add(config.dispute_window_secs);
        if env.ledger().timestamp() <= window_end {
            return Err(EscrowError::DisputeWindowActive);
        }

        let token_client = token::Client::new(&env, &order.token);
        token_client.transfer(
            &env.current_contract_address(),
            &order.provider,
            &order.amount,
        );

        order.status = OrderStatus::Settled;
        write_order(&env, &order);
        OrderSettledEvent {
            order_id,
            provider: order.provider,
            amount: order.amount,
        }
        .publish(&env);
        Ok(())
    }

    pub fn dispute(env: Env, order_id: BytesN<32>) -> Result<(), EscrowError> {
        let config = read_config(&env)?;
        let mut order = read_order(&env, &order_id)?;
        order.developer.require_auth();

        if order.status != OrderStatus::EvidenceSubmitted {
            return Err(EscrowError::InvalidState);
        }
        let window_end = order
            .submitted_at
            .saturating_add(config.dispute_window_secs);
        if env.ledger().timestamp() > window_end {
            return Err(EscrowError::DisputeWindowExpired);
        }

        order.status = OrderStatus::Disputed;
        write_order(&env, &order);
        OrderDisputedEvent {
            order_id,
            developer: order.developer,
        }
        .publish(&env);
        Ok(())
    }

    pub fn resolve_dispute(
        env: Env,
        order_id: BytesN<32>,
        release_to_provider: bool,
    ) -> Result<(), EscrowError> {
        let config = read_config(&env)?;
        config.admin.require_auth();

        let mut order = read_order(&env, &order_id)?;
        if order.status != OrderStatus::Disputed {
            return Err(EscrowError::InvalidState);
        }

        let token_client = token::Client::new(&env, &order.token);
        if release_to_provider {
            token_client.transfer(
                &env.current_contract_address(),
                &order.provider,
                &order.amount,
            );
            order.status = OrderStatus::Settled;
            write_order(&env, &order);
            OrderSettledEvent {
                order_id,
                provider: order.provider,
                amount: order.amount,
            }
            .publish(&env);
        } else {
            token_client.transfer(
                &env.current_contract_address(),
                &order.developer,
                &order.amount,
            );
            order.status = OrderStatus::Refunded;
            write_order(&env, &order);
            OrderRefundedEvent {
                order_id,
                developer: order.developer,
                amount: order.amount,
            }
            .publish(&env);
        }
        Ok(())
    }

    pub fn refund_failed(env: Env, order_id: BytesN<32>) -> Result<(), EscrowError> {
        let config = read_config(&env)?;
        config.admin.require_auth();

        let mut order = read_order(&env, &order_id)?;
        if order.status != OrderStatus::Funded {
            return Err(EscrowError::InvalidState);
        }

        let token_client = token::Client::new(&env, &order.token);
        token_client.transfer(
            &env.current_contract_address(),
            &order.developer,
            &order.amount,
        );

        order.status = OrderStatus::Refunded;
        write_order(&env, &order);
        OrderRefundedEvent {
            order_id,
            developer: order.developer,
            amount: order.amount,
        }
        .publish(&env);
        Ok(())
    }

    pub fn refund_expired(env: Env, order_id: BytesN<32>) -> Result<(), EscrowError> {
        let mut order = read_order(&env, &order_id)?;
        order.developer.require_auth();

        if order.status != OrderStatus::Funded {
            return Err(EscrowError::InvalidState);
        }
        if env.ledger().timestamp() <= order.deadline {
            return Err(EscrowError::DeadlineNotReached);
        }

        let token_client = token::Client::new(&env, &order.token);
        token_client.transfer(
            &env.current_contract_address(),
            &order.developer,
            &order.amount,
        );

        order.status = OrderStatus::Refunded;
        write_order(&env, &order);
        OrderRefundedEvent {
            order_id,
            developer: order.developer,
            amount: order.amount,
        }
        .publish(&env);
        Ok(())
    }

    pub fn get_order(env: Env, order_id: BytesN<32>) -> Option<RepairOrder> {
        env.storage().persistent().get(&DataKey::Order(order_id))
    }

    pub fn get_config(env: Env) -> Option<EscrowConfig> {
        env.storage().instance().get(&DataKey::Config)
    }
}

mod test;
